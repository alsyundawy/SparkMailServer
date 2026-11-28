/*
 * handlers_ip_blocklists.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"net/http"
	"strings"
	"time"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/gateway"
	"mail-hostname/backend/internal/threatintel"
)

const (
	settingKeyIPBlocklists     = "firewall_ip_blocklists"
	settingKeyIPBlocklistCache = "firewall_ip_blocklist_cache"
)

type cachedThreatCIDRsPayload struct {
	IPv4CIDRs []string `json:"ipv4_cidrs"`
	IPv6CIDRs []string `json:"ipv6_cidrs"`
}

func (s *Server) ipBlocklistService() *gateway.IPBlocklistService {
	if s.IPBlocklistSvc != nil {
		return s.IPBlocklistSvc
	}
	s.ipBlocklistOnce.Do(func() {
		if s.IPBlocklistSvc == nil {
			s.IPBlocklistSvc = gateway.NewIPBlocklistService()
		}
	})
	return s.IPBlocklistSvc
}

func (s *Server) loadIPBlocklistConfig(ctx context.Context) gateway.IPBlocklistConfig {
	cfg := gateway.DefaultIPBlocklistConfig()
	_ = s.loadJSONSetting(ctx, settingKeyIPBlocklists, &cfg)
	if cfg.FeedResults == nil {
		cfg.FeedResults = []gateway.IPBlocklistFeedSyncResult{}
	}
	return cfg
}

func (s *Server) loadWAFPolicyForAgent(ctx context.Context) (string, []string) {
	wafCfg := struct {
		WAFMode        string   `json:"waf_mode"`
		ActiveProfiles []string `json:"active_profiles"`
	}{WAFMode: "On", ActiveProfiles: []string{"owasp-crs", "sparkmail-webmail", "sparkmail-admin"}}
	_ = s.loadJSONSetting(ctx, settingKeyWAFConfig, &wafCfg)
	if wafCfg.WAFMode == "" {
		wafCfg.WAFMode = "On"
	}
	if len(wafCfg.ActiveProfiles) == 0 {
		wafCfg.ActiveProfiles = []string{"owasp-crs", "sparkmail-webmail", "sparkmail-admin"}
	}
	return wafCfg.WAFMode, wafCfg.ActiveProfiles
}

func (s *Server) pushThreatIPBlocklistsToAgent(ctx context.Context, cfg gateway.IPBlocklistConfig, v4, v6 []string) (*agentv1.SyncThreatIPBlocklistsResponse, error) {
	if s.Agent == nil {
		return nil, nil
	}
	rpc, err := s.Agent.Service()
	if err != nil {
		return nil, err
	}
	applyFW := cfg.Enabled && cfg.ApplyFirewall
	applyWAF := cfg.Enabled && cfg.ApplyWAF
	if !applyFW && !applyWAF {
		v4 = nil
		v6 = nil
	}
	wafMode, profiles := s.loadWAFPolicyForAgent(ctx)
	return rpc.SyncThreatIPBlocklists(ctx, &agentv1.SyncThreatIPBlocklistsRequest{
		ApplyFirewall:  applyFW,
		ApplyWaf:       applyWAF,
		WafMode:        wafMode,
		ActiveProfiles: profiles,
		Ipv4Cidrs:      v4,
		Ipv6Cidrs:      v6,
	})
}

func (s *Server) handleFirewallThreatBlocklists(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	switch r.Method {
	case http.MethodPut:
		var req struct {
			Enabled       bool     `json:"enabled"`
			ApplyFirewall bool     `json:"apply_firewall"`
			ApplyWAF      bool     `json:"apply_waf"`
			EnabledFeeds  []string `json:"enabled_feeds"`
			AutoSyncHours int      `json:"auto_sync_hours"`
		}
		if err := decodeJSONBody(w, r, &req, 32768); err != nil {
			respondError(w, http.StatusBadRequest, "invalid IP blocklist policy payload")
			return
		}
		cfg := s.loadIPBlocklistConfig(r.Context())
		cfg.Enabled = req.Enabled
		cfg.ApplyFirewall = req.ApplyFirewall
		cfg.ApplyWAF = req.ApplyWAF
		cfg.EnabledFeeds = gateway.SanitizeEnabledIPFeeds(req.EnabledFeeds)
		if req.AutoSyncHours >= 1 && req.AutoSyncHours <= 168 {
			cfg.AutoSyncHours = req.AutoSyncHours
		}
		if err := s.saveJSONSetting(r.Context(), settingKeyIPBlocklists, cfg); err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		var cached cachedThreatCIDRsPayload
		_ = s.loadJSONSetting(r.Context(), settingKeyIPBlocklistCache, &cached)
		if _, err := s.pushThreatIPBlocklistsToAgent(r.Context(), cfg, cached.IPv4CIDRs, cached.IPv6CIDRs); err != nil {
			cfg.LastError = err.Error()
			_ = s.saveJSONSetting(r.Context(), settingKeyIPBlocklists, cfg)
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "firewall.blocklists_policy",
			ResourceType: "firewall", ResourceID: "ip_blocklists", IPAddress: clientIPFromCtx(r.Context()),
			Detail: map[string]any{
				"enabled":        cfg.Enabled,
				"apply_firewall": cfg.ApplyFirewall,
				"apply_waf":      cfg.ApplyWAF,
				"enabled_feeds":  cfg.EnabledFeeds,
			},
		})
		respondJSON(w, http.StatusOK, map[string]any{"ok": true, "settings": cfg})

	case http.MethodPost:
		cfg := s.loadIPBlocklistConfig(r.Context())
		var req struct {
			ApplyFirewall *bool    `json:"apply_firewall"`
			ApplyWAF      *bool    `json:"apply_waf"`
			EnabledFeeds  []string `json:"enabled_feeds"`
			Enabled       *bool    `json:"enabled"`
		}
		if r.ContentLength > 0 {
			if err := decodeJSONBody(w, r, &req, 32768); err != nil {
				respondError(w, http.StatusBadRequest, "invalid blocklist sync payload")
				return
			}
			if req.Enabled != nil {
				cfg.Enabled = *req.Enabled
			} else {
				cfg.Enabled = true
			}
			if req.ApplyFirewall != nil {
				cfg.ApplyFirewall = *req.ApplyFirewall
			}
			if req.ApplyWAF != nil {
				cfg.ApplyWAF = *req.ApplyWAF
			}
			if len(req.EnabledFeeds) > 0 {
				cfg.EnabledFeeds = gateway.SanitizeEnabledIPFeeds(req.EnabledFeeds)
			}
		} else {
			cfg.Enabled = true
		}

		if len(cfg.EnabledFeeds) == 0 {
			respondError(w, http.StatusBadRequest, "select at least one IP threat intelligence blocklist")
			return
		}

		syncCtx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
		defer cancel()

		v4, v6, results, fErr := s.ipBlocklistService().FetchAndMergeSelected(syncCtx, cfg.EnabledFeeds)
		if fErr != nil {
			cfg.LastError = fErr.Error()
			_ = s.saveJSONSetting(r.Context(), settingKeyIPBlocklists, cfg)
			respondError(w, http.StatusBadRequest, fErr.Error())
			return
		}

		_ = s.saveJSONSetting(r.Context(), settingKeyIPBlocklistCache, cachedThreatCIDRsPayload{
			IPv4CIDRs: v4,
			IPv6CIDRs: v6,
		})

		cfg.TotalIPv4 = len(v4)
		cfg.TotalIPv6 = len(v6)
		cfg.TotalCoalesced = len(v4) + len(v6)
		cfg.FeedResults = results
		now := time.Now().UTC()
		cfg.LastSyncedAt = &now
		cfg.LastError = ""

		if _, aErr := s.pushThreatIPBlocklistsToAgent(syncCtx, cfg, v4, v6); aErr != nil {
			cfg.LastError = aErr.Error()
			_ = s.saveJSONSetting(r.Context(), settingKeyIPBlocklists, cfg)
			respondError(w, http.StatusBadRequest, aErr.Error())
			return
		}
		if err := s.saveJSONSetting(r.Context(), settingKeyIPBlocklists, cfg); err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "firewall.blocklists_sync",
			ResourceType: "firewall", ResourceID: "ip_blocklists", IPAddress: clientIPFromCtx(r.Context()),
			Detail: map[string]any{
				"feeds":      cfg.EnabledFeeds,
				"ipv4_count": len(v4),
				"ipv6_count": len(v6),
				"firewall":   cfg.ApplyFirewall,
				"coraza_waf": cfg.ApplyWAF,
			},
		})
		respondJSON(w, http.StatusOK, map[string]any{
			"ok":       true,
			"settings": cfg,
		})

	default:
		cfg := s.loadIPBlocklistConfig(r.Context())
		wafMode, _ := s.loadWAFPolicyForAgent(r.Context())
		respondJSON(w, http.StatusOK, map[string]any{
			"catalog":  threatintel.CatalogIPBlocklists10,
			"settings": cfg,
			"waf_mode": strings.TrimSpace(wafMode),
		})
	}
}

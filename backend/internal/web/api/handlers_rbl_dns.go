/*
 * handlers_rbl_dns.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/drivers"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/netfetch"
	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/gateway"
	"github.com/alsyundawy/SparkMailServer/backend/internal/mail"
	"github.com/alsyundawy/SparkMailServer/backend/internal/policyd"
	"github.com/alsyundawy/SparkMailServer/backend/internal/threatintel"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

func (s *Server) threatService() *gateway.ThreatService {
	if s.ThreatSvc == nil {
		s.ThreatSvc = gateway.NewThreatService()
	}
	return s.ThreatSvc
}

func persistRBLReportRows(ctx context.Context, s *Server, serverIP string, results []threatintel.RBLZoneResult) {
	if s.DB == nil || len(results) == 0 {
		return
	}
	now := time.Now().UTC()
	for _, r := range results {
		codes := strings.Join(r.ReturnCodes, ",")
		_, _ = s.DB.Exec(ctx,
			`INSERT INTO rbl_monitor_checks (id, ip_address, rbl_zone, listed, return_code, reason, latency_ms, is_error_code, checked_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			uuid.NewString(), serverIP, r.Provider, r.Listed, codes, r.Detail, r.LatencyMS, r.IsErrorCode, now,
		)
	}
}

func (s *Server) runAndPersistRBLCheck(ctx context.Context, explicitIP string) (threatintel.RBLReport, error) {
	cfg, _ := policyd.LoadSettings(ctx, s.DB)
	if s.Agent != nil {
		if rpc, err := s.Agent.Service(); err == nil {
			res, rErr := rpc.CheckRBLStatusDetailed(ctx, &agentv1.CheckRBLStatusDetailedRequest{
				ServerIp: strings.TrimSpace(explicitIP),
				DqsKey:   cfg.SpamhausDQSKey,
				Zones:    threatintel.DefaultServerRBLZones,
			})
			if rErr == nil {
				rep := threatintel.RBLReport{
					ServerIP:   res.GetServerIp(),
					Clean:      res.GetClean(),
					ErrorCount: int(res.GetErrorCount()),
					CheckedAt:  time.Now().UTC(),
					Results:    make([]threatintel.RBLZoneResult, 0, len(res.GetResults())),
				}
				for _, item := range res.GetResults() {
					rep.Results = append(rep.Results, threatintel.RBLZoneResult{
						Provider:      item.GetProvider(),
						EffectiveZone: item.GetEffectiveZone(),
						Listed:        item.GetListed(),
						IsErrorCode:   item.GetIsErrorCode(),
						ReturnCodes:   item.GetReturnCodes(),
						Detail:        item.GetDetail(),
						LatencyMS:     item.GetLatencyMs(),
					})
				}
				persistRBLReportRows(ctx, s, rep.ServerIP, rep.Results)
				return rep, nil
			}
		}
	}

	targetIP := strings.TrimSpace(explicitIP)
	if targetIP == "" {
		detected, err := threatintel.DetectOutboundPublicIP()
		if err != nil {
			return threatintel.RBLReport{}, err
		}
		targetIP = detected
	}
	rep, err := drivers.CheckRBLStatusWithOptions(ctx, targetIP, cfg.SpamhausDQSKey, threatintel.DefaultServerRBLZones)
	if err != nil {
		return threatintel.RBLReport{}, err
	}
	persistRBLReportRows(ctx, s, rep.ServerIP, rep.Results)
	return rep, nil
}

func (s *Server) latestRBLSummaryFromDB(ctx context.Context) (serverIP string, clean bool, listedProviders []string, results []map[string]any, lastChecked string) {
	clean = true
	results = make([]map[string]any, 0)
	if s.DB == nil {
		return "", true, nil, results, ""
	}
	rows, err := s.DB.Query(ctx,
		`SELECT ip_address, rbl_zone, listed, return_code, reason, latency_ms, is_error_code, checked_at
		 FROM rbl_monitor_checks ORDER BY checked_at DESC LIMIT 28`,
	)
	if err != nil {
		return "", true, nil, results, ""
	}
	defer func() { _ = rows.Close() }()

	seen := make(map[string]bool)
	for rows.Next() {
		var ip, zone, code, reason, ts string
		var listed, isErr bool
		var lat int64
		if rows.Scan(&ip, &zone, &listed, &code, &reason, &lat, &isErr, &ts) == nil {
			if serverIP == "" {
				serverIP = ip
				lastChecked = ts
			}
			if !seen[zone] {
				seen[zone] = true
				if listed {
					clean = false
					listedProviders = append(listedProviders, zone)
				}
				results = append(results, map[string]any{
					"provider":      zone,
					"listed":        listed,
					"return_code":   code,
					"detail":        reason,
					"latency_ms":    lat,
					"is_error_code": isErr,
					"checked_at":    ts,
				})
			}
		}
	}
	if rErr := rows.Err(); rErr != nil {
		return "", true, nil, results, ""
	}
	return serverIP, clean, listedProviders, results, lastChecked
}

func (s *Server) handleGetRBLStatus(w http.ResponseWriter, r *http.Request) {
	ip, clean, listed, results, lastChecked := s.latestRBLSummaryFromDB(r.Context())
	respondJSON(w, http.StatusOK, map[string]any{
		"server_ip":        ip,
		"clean":            clean,
		"listed_providers": listed,
		"last_checked":     lastChecked,
		"results":          results,
		"providers":        threatintel.DefaultServerRBLZones,
	})
}

func (s *Server) handleRunRBLCheck(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		ServerIP string `json:"server_ip"`
	}
	_ = decodeJSONBody(w, r, &req, 4096)

	rep, err := s.runAndPersistRBLCheck(r.Context(), req.ServerIP)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "security.rbl_check",
		ResourceType: "rbl_monitor", ResourceID: rep.ServerIP, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{"clean": rep.Clean, "errors": rep.ErrorCount},
	})
	respondJSON(w, http.StatusOK, rep)
}

func (s *Server) syncPostscreenToAgent(ctx context.Context) error {
	if s.Agent == nil {
		return nil
	}
	rpc, err := s.Agent.Service()
	if err != nil {
		return err
	}
	cfg, _ := policyd.LoadSettings(ctx, s.DB)
	entries, err := gateway.ListPostscreenAccess(ctx, s.DB)
	if err != nil {
		return err
	}
	_, err = rpc.SyncPostscreenPolicy(ctx, &agentv1.SyncPostscreenPolicyRequest{
		Enabled:           cfg.PostscreenEnabled,
		SpamhausDqsKey:    cfg.SpamhausDQSKey,
		AccessCidrContent: gateway.RenderPostscreenAccessCIDR(entries),
	})
	return err
}

func (s *Server) handlePostscreenAccess(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	switch r.Method {
	case http.MethodPost:
		var req struct {
			CIDR    string `json:"cidr"`
			Action  string `json:"action"`
			Note    string `json:"note"`
			Enabled *bool  `json:"enabled"`
		}
		if err := decodeJSONBody(w, r, &req, 16384); err != nil {
			respondError(w, http.StatusBadRequest, "invalid postscreen rule payload")
			return
		}
		enabled := true
		if req.Enabled != nil {
			enabled = *req.Enabled
		}
		entry, err := gateway.UpsertPostscreenAccess(r.Context(), s.DB, req.CIDR, req.Action, "manual", req.Note, enabled)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		_ = s.syncPostscreenToAgent(r.Context())
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "postscreen.upsert",
			ResourceType: "postscreen_access", ResourceID: entry.CIDR, IPAddress: clientIPFromCtx(r.Context()),
		})
		respondJSON(w, http.StatusCreated, map[string]any{"entry": entry})
	case http.MethodDelete:
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		if id == "" {
			respondError(w, http.StatusBadRequest, "id query parameter required")
			return
		}
		if err := gateway.DeletePostscreenAccess(r.Context(), s.DB, id); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		_ = s.syncPostscreenToAgent(r.Context())
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
	default:
		cfg, _ := policyd.LoadSettings(r.Context(), s.DB)
		entries, err := gateway.ListPostscreenAccess(r.Context(), s.DB)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]any{
			"enabled":          cfg.PostscreenEnabled,
			"spamhaus_dqs_set": cfg.SpamhausDQSKey != "",
			"entries":          entries,
		})
	}
}

func (s *Server) handleRPZThreatIntel(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	switch r.Method {
	case http.MethodPut:
		var cfg gateway.RPZThreatConfig
		if err := decodeJSONBody(w, r, &cfg, 131072); err != nil {
			respondError(w, http.StatusBadRequest, "invalid RPZ settings JSON")
			return
		}
		prev, _ := gateway.LoadRPZThreatConfig(r.Context(), s.DB)
		cfg.LastSOASerial = prev.LastSOASerial
		cfg.LastRuleCount = prev.LastRuleCount
		cfg.LastSyncedAt = prev.LastSyncedAt
		if err := gateway.SaveRPZThreatConfig(r.Context(), s.DB, cfg); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		if !cfg.Enabled && s.Agent != nil {
			if rpc, err := s.Agent.Service(); err == nil {
				_, _ = rpc.SyncUnboundHardenedRPZ(r.Context(), &agentv1.SyncUnboundHardenedRPZRequest{
					RpzEnabled:        false,
					RespipEnabled:     cfg.RespipEnabled,
					DnsCookiesEnabled: cfg.DNSCookiesEnabled,
					AggressiveNsec:    cfg.AggressiveNSEC,
					AutoTuneThreads:   cfg.AutoTuneThreads,
					PreviousSoaSerial: cfg.LastSOASerial,
				})
			}
		}
		respondJSON(w, http.StatusOK, map[string]any{"ok": true, "settings": cfg})
	case http.MethodPost:
		cfg, _ := gateway.LoadRPZThreatConfig(r.Context(), s.DB)
		syncCtx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
		defer cancel()
		feedRes, uniqTotal, err := s.threatService().SyncSelectedFeeds(syncCtx, s.DB, cfg.ActiveFeeds, cfg.CustomWhitelist)
		if err != nil {
			cfg.LastError = err.Error()
			_ = gateway.SaveRPZThreatConfig(r.Context(), s.DB, cfg)
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		blocked := s.threatService().Scanner.ExportMergedRPZDomains(cfg.ActiveFeeds)
		if cfg.Enabled && s.Agent != nil && len(blocked) > 0 {
			if rpc, rErr := s.Agent.Service(); rErr == nil {
				rpzRes, sErr := rpc.SyncUnboundHardenedRPZ(syncCtx, &agentv1.SyncUnboundHardenedRPZRequest{
					RpzEnabled:        true,
					RespipEnabled:     cfg.RespipEnabled,
					DnsCookiesEnabled: cfg.DNSCookiesEnabled,
					AggressiveNsec:    cfg.AggressiveNSEC,
					AutoTuneThreads:   cfg.AutoTuneThreads,
					BlockedDomains:    blocked,
					PreviousSoaSerial: cfg.LastSOASerial,
				})
				if sErr == nil {
					cfg.LastSOASerial = rpzRes.GetSoaSerial()
					cfg.LastRuleCount = int(rpzRes.GetRuleCount())
				} else {
					cfg.LastError = sErr.Error()
				}
			}
		} else {
			cfg.LastRuleCount = uniqTotal
			cfg.LastError = ""
		}
		now := time.Now().UTC()
		cfg.LastSyncedAt = &now
		_ = gateway.SaveRPZThreatConfig(r.Context(), s.DB, cfg)
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "dnscache.rpz_sync",
			ResourceType: "dnscache_rpz", ResourceID: "default", IPAddress: clientIPFromCtx(r.Context()),
			Detail: map[string]any{"unique_domains": uniqTotal, "soa_serial": cfg.LastSOASerial},
		})
		respondJSON(w, http.StatusOK, map[string]any{
			"ok":             true,
			"unique_domains": uniqTotal,
			"feeds":          feedRes,
			"settings":       cfg,
		})
	default:
		cfg, _ := gateway.LoadRPZThreatConfig(r.Context(), s.DB)
		respondJSON(w, http.StatusOK, map[string]any{
			"settings":       cfg,
			"catalog":        threatintel.Catalog54,
			"loaded_domains": s.threatService().Scanner.TotalUniqueDomains(),
		})
	}
}

func (s *Server) handleThreatIntelDomainCheck(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Input string `json:"input"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil {
		respondError(w, http.StatusBadRequest, "invalid threat-intel check payload")
		return
	}
	hit, normDom, feeds, err := s.threatService().Scanner.Match(req.Input)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{
		"normalized_domain": normDom,
		"blocked":           hit,
		"matched_feeds":     feeds,
		"loaded_domains":    s.threatService().Scanner.TotalUniqueDomains(),
	})
}

func (s *Server) handleGeoACLRules(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	switch r.Method {
	case http.MethodPost:
		var req struct {
			CountryCode string   `json:"country_code"`
			Label       string   `json:"label"`
			TargetScope string   `json:"target_scope"` // admin_panel | ssh | postscreen
			Action      string   `json:"action"`       // allow | deny
			CustomCIDRs []string `json:"custom_cidrs"`
		}
		if err := decodeJSONBody(w, r, &req, 131072); err != nil {
			respondError(w, http.StatusBadRequest, "invalid geo ACL payload")
			return
		}
		code, err := threatintel.ValidateGeoCode(req.CountryCode)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		scope, err := threatintel.ValidateGeoTargetScope(req.TargetScope)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		act := strings.ToLower(strings.TrimSpace(req.Action))
		if act != "allow" && act != "deny" {
			act = "allow"
		}

		var cidrs []string
		if len(req.CustomCIDRs) > 0 {
			cidrs, _ = threatintel.ParseCIDRsStrict(strings.Join(req.CustomCIDRs, "\n"))
		} else if code == "RFC1918" {
			cidrs = threatintel.BaselineRFC1918AndLoopback()
		} else {
			urls, uErr := threatintel.CountryCIDRSourceURLs(code)
			if uErr != nil {
				respondError(w, http.StatusBadRequest, uErr.Error())
				return
			}
			client := netfetch.NewSSRFSafeClient(15 * time.Second)
			var rawBuf strings.Builder
			for _, u := range urls {
				httpReq, _ := http.NewRequestWithContext(r.Context(), http.MethodGet, u, nil)
				resp, dErr := client.Do(httpReq) // #nosec G704 -- fixed official Geo CIDR URLs validated by SSRF-safe client
				if dErr == nil {
					if resp.StatusCode == http.StatusOK {
						body, _ := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
						rawBuf.Write(body)
						rawBuf.WriteByte('\n')
					}
					_ = resp.Body.Close()
				}
			}
			cidrs, _ = threatintel.ParseCIDRsStrict(rawBuf.String())
		}
		if len(cidrs) == 0 {
			respondError(w, http.StatusBadRequest, "zero valid CIDRs resolved for "+code)
			return
		}
		if len(cidrs) > 5000 {
			cidrs = cidrs[:5000]
		}
		cidrJSON, _ := json.Marshal(cidrs)
		label := strings.TrimSpace(req.Label)
		if label == "" {
			label = code + " (" + scope + ")"
		}
		ruleID := uuid.NewString()
		_, err = s.DB.Exec(r.Context(),
			`INSERT INTO geo_acl_rules (id, country_code, label, target_scope, action, cidr_count, cidrs_json, enabled, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, ?)
			 ON CONFLICT(country_code, target_scope) DO UPDATE SET
				label = excluded.label, action = excluded.action, cidr_count = excluded.cidr_count,
				cidrs_json = excluded.cidrs_json, enabled = TRUE, updated_at = excluded.updated_at`,
			ruleID, code, label, scope, act, len(cidrs), string(cidrJSON), time.Now().UTC(),
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}

		if scope == "postscreen" {
			psAct := "permit"
			if act == "deny" {
				psAct = "drop"
			}
			for _, c := range cidrs {
				_, _ = gateway.UpsertPostscreenAccess(r.Context(), s.DB, c, psAct, "geo_acl", code, true)
			}
			_ = s.syncPostscreenToAgent(r.Context())
		} else if s.Agent != nil {
			if rpc, rErr := s.Agent.Service(); rErr == nil {
				_, _ = rpc.SyncGeoFirewall(r.Context(), &agentv1.SyncGeoFirewallRequest{
					TargetScope: scope, Action: act, Cidrs: cidrs,
				})
			}
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "firewall.geo_acl",
			ResourceType: "geo_acl", ResourceID: code + ":" + scope, IPAddress: clientIPFromCtx(r.Context()),
			Detail: map[string]any{"cidr_count": len(cidrs), "action": act},
		})
		respondJSON(w, http.StatusCreated, map[string]any{
			"country_code": code, "target_scope": scope, "action": act, "cidr_count": len(cidrs),
		})
	case http.MethodDelete:
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		if id == "" {
			respondError(w, http.StatusBadRequest, "id query parameter required")
			return
		}
		_, err := s.DB.Exec(r.Context(), `DELETE FROM geo_acl_rules WHERE id = ?`, id)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
	default:
		rows, err := s.DB.Query(r.Context(),
			`SELECT id, country_code, label, target_scope, action, cidr_count, enabled, updated_at
			 FROM geo_acl_rules ORDER BY updated_at DESC`,
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		defer func() { _ = rows.Close() }()
		out := make([]map[string]any, 0)
		for rows.Next() {
			var id, cc, lbl, sc, act, ts string
			var cnt int
			var en bool
			if rows.Scan(&id, &cc, &lbl, &sc, &act, &cnt, &en, &ts) == nil {
				out = append(out, map[string]any{
					"id": id, "country_code": cc, "label": lbl, "target_scope": sc,
					"action": act, "cidr_count": cnt, "enabled": en, "updated_at": ts,
				})
			}
		}
		if rErr := rows.Err(); rErr != nil {
			respondError(w, http.StatusInternalServerError, rErr.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]any{"rules": out})
	}
}

func (s *Server) handleDomainDeliverability(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var orgID, domName, sel, stagedSel, rsaPub, edPub, bimiSVG, bimiVMC string
	var bimiEnabled bool
	err := s.DB.QueryRow(r.Context(),
		`SELECT org_id, domain_name, dkim_selector, staged_dkim_selector, dkim_rsa_public, dkim_ed25519_public,
			bimi_enabled, bimi_svg_url, bimi_vmc_url
		 FROM domains WHERE id = ?`, id,
	).Scan(&orgID, &domName, &sel, &stagedSel, &rsaPub, &edPub, &bimiEnabled, &bimiSVG, &bimiVMC)
	if err != nil {
		respondError(w, http.StatusNotFound, "domain not found")
		return
	}
	if !actor.CanReadDomain(orgID, id) {
		respondError(w, http.StatusForbidden, "forbidden domain access")
		return
	}
	pubIP, _ := threatintel.DetectOutboundPublicIP()
	auditCtx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	rep := mail.RunDeliverabilityAudit(auditCtx, mail.NewUnboundDNSAuditResolver("127.0.0.1:53"), mail.DeliverabilityAuditInput{
		Domain:         domName,
		MailHost:       "mail." + domName,
		ExpectedIP:     pubIP,
		ActiveSelector: sel,
		StagedSelector: stagedSel,
		BIMIEnabled:    bimiEnabled,
		BIMISVGURL:     bimiSVG,
		BIMIVMCURL:     bimiVMC,
	})
	records := mail.GenerateMailDNSRecords(domName, "mail."+domName, sel, rsaPub, edPub, pubIP)
	if bimiRec, bErr := mail.BuildBIMIDNSRecord(domName, bimiSVG, bimiVMC); bErr == nil && bimiEnabled && bimiSVG != "" {
		records = append(records, bimiRec)
	}
	respondJSON(w, http.StatusOK, map[string]any{
		"audit":       rep,
		"dns_records": records,
	})
}

func (s *Server) handleDomainBIMI(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var orgID, domName string
	if err := s.DB.QueryRow(r.Context(), `SELECT org_id, domain_name FROM domains WHERE id = ?`, id).Scan(&orgID, &domName); err != nil {
		respondError(w, http.StatusNotFound, "domain not found")
		return
	}
	if !actor.CanWriteDomain(orgID, id) {
		respondError(w, http.StatusForbidden, "forbidden")
		return
	}
	var req struct {
		BIMIEnabled bool   `json:"bimi_enabled"`
		BIMISVGURL  string `json:"bimi_svg_url"`
		BIMIVMCURL  string `json:"bimi_vmc_url"`
	}
	if err := decodeJSONBody(w, r, &req, 8192); err != nil {
		respondError(w, http.StatusBadRequest, "invalid BIMI payload")
		return
	}
	rec, err := mail.BuildBIMIDNSRecord(domName, req.BIMISVGURL, req.BIMIVMCURL)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	_, err = s.DB.Exec(r.Context(),
		`UPDATE domains SET bimi_enabled = ?, bimi_svg_url = ?, bimi_vmc_url = ? WHERE id = ?`,
		req.BIMIEnabled, strings.TrimSpace(req.BIMISVGURL), strings.TrimSpace(req.BIMIVMCURL), id,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"ok": true, "bimi_record": rec})
}

func (s *Server) handleDomainDKIMRollover(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var orgID, domName, curSel, stagedSel, stagedRSA, stagedEd, mtaMode string
	err := s.DB.QueryRow(r.Context(),
		`SELECT org_id, domain_name, dkim_selector, staged_dkim_selector, staged_dkim_rsa_public, staged_dkim_ed25519_public, mta_sts_mode
		 FROM domains WHERE id = ?`, id,
	).Scan(&orgID, &domName, &curSel, &stagedSel, &stagedRSA, &stagedEd, &mtaMode)
	if err != nil {
		respondError(w, http.StatusNotFound, "domain not found")
		return
	}
	if !actor.CanWriteDomain(orgID, id) {
		respondError(w, http.StatusForbidden, "forbidden")
		return
	}

	var req struct {
		Action      string `json:"action"` // "stage" | "activate"
		NewSelector string `json:"new_selector"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil {
		respondError(w, http.StatusBadRequest, "invalid DKIM rollover payload")
		return
	}
	if strings.EqualFold(req.Action, "activate") {
		if stagedSel == "" {
			respondError(w, http.StatusBadRequest, "no staged DKIM selector ready to activate")
			return
		}
		_, uErr := s.DB.Exec(r.Context(),
			`UPDATE domains SET dkim_selector = ?, dkim_rsa_public = ?, dkim_ed25519_public = ?,
				staged_dkim_selector = '', staged_dkim_rsa_public = '', staged_dkim_ed25519_public = ''
			 WHERE id = ?`,
			stagedSel, stagedRSA, stagedEd, id,
		)
		if uErr != nil {
			respondError(w, http.StatusInternalServerError, uErr.Error())
			return
		}
		// Sync Rspamd selector map cleanly across all domains
		domSelMap := map[string]string{domName: stagedSel}
		func() {
			rows, qErr := s.DB.Query(r.Context(), `SELECT domain_name, dkim_selector FROM domains`)
			if qErr != nil {
				return
			}
			defer func() { _ = rows.Close() }()
			for rows.Next() {
				var dn, ds string
				if rows.Scan(&dn, &ds) == nil {
					domSelMap[dn] = ds
				}
			}
			_ = rows.Err()
		}()
		_ = drivers.SyncRspamdDKIMSelectorMap(r.Context(), "", "", domSelMap, s.Agent == nil)
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "dkim.rollover_activate",
			ResourceType: "domain", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
			Detail: map[string]string{"old_selector": curSel, "active_selector": stagedSel},
		})
		respondJSON(w, http.StatusOK, map[string]any{"ok": true, "active_selector": stagedSel})
		return
	}

	newSel := strings.TrimSpace(req.NewSelector)
	if newSel == "" {
		newSel = "s" + time.Now().UTC().Format("20060102")
	}
	if newSel == curSel {
		respondError(w, http.StatusBadRequest, "new selector must differ from current selector")
		return
	}
	var rsaTXT, edTXT string
	if s.Agent != nil {
		if rpc, aErr := s.Agent.Service(); aErr == nil {
			pRes, pErr := rpc.ProvisionMailDomain(r.Context(), &agentv1.ProvisionMailDomainRequest{
				DomainName: domName, DkimSelector: newSel, MtaStsMode: mtaMode,
			})
			if pErr == nil {
				rsaTXT = pRes.GetDkimRsaDnsRecord()
				edTXT = pRes.GetDkimEd25519DnsRecord()
			}
		}
	}
	if rsaTXT == "" {
		// Deterministic dev/offline fallback when agent isn't running
		rsaTXT = "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA..."
		edTXT = "v=DKIM1; k=ed25519; p=MCowBQYDK2VwAyEA..."
	}
	_, uErr := s.DB.Exec(r.Context(),
		`UPDATE domains SET staged_dkim_selector = ?, staged_dkim_rsa_public = ?, staged_dkim_ed25519_public = ? WHERE id = ?`,
		newSel, rsaTXT, edTXT, id,
	)
	if uErr != nil {
		respondError(w, http.StatusInternalServerError, uErr.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{
		"ok":                  true,
		"staged_selector":     newSel,
		"staged_dkim_rsa":     rsaTXT,
		"staged_dkim_ed25519": edTXT,
		"publish_record_host": newSel + "._domainkey." + domName,
	})
}

func (s *Server) handleTLSRPTReports(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		raw, err := io.ReadAll(io.LimitReader(r.Body, 8*1024*1024))
		if err != nil {
			respondError(w, http.StatusBadRequest, "failed reading TLSRPT payload")
			return
		}
		items, pErr := mail.ParseTLSRPTReport(raw)
		if pErr != nil {
			respondError(w, http.StatusBadRequest, pErr.Error())
			return
		}
		for _, it := range items {
			var domID any
			var foundID string
			if s.DB.QueryRow(r.Context(), `SELECT id FROM domains WHERE lower(domain_name) = ?`, it.PolicyDomain).Scan(&foundID) == nil {
				domID = foundID
			}
			detJSON, _ := json.Marshal(it.FailureDetails)
			_, _ = s.DB.Exec(r.Context(),
				`INSERT INTO tlsrpt_reports (id, domain_id, org_name, policy_type, policy_domain, successful_count, failure_count, failure_details_json, report_date, raw_report_id)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				uuid.NewString(), domID, it.OrgName, it.PolicyType, it.PolicyDomain, it.SuccessfulCount, it.FailureCount, string(detJSON), it.ReportDate, it.ReportID,
			)
		}
		respondJSON(w, http.StatusCreated, map[string]any{"ingested": len(items), "summaries": items})
		return
	}

	rows, err := s.DB.Query(r.Context(),
		`SELECT id, org_name, policy_type, policy_domain, successful_count, failure_count, failure_details_json, report_date, raw_report_id, created_at
		 FROM tlsrpt_reports ORDER BY created_at DESC LIMIT 100`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var id, org, pt, dom, detJSON, rDate, rID, ts string
		var okCnt, failCnt int64
		if rows.Scan(&id, &org, &pt, &dom, &okCnt, &failCnt, &detJSON, &rDate, &rID, &ts) == nil {
			var details []mail.TLSRPTFailureDetail
			_ = json.Unmarshal([]byte(detJSON), &details)
			out = append(out, map[string]any{
				"id": id, "org_name": org, "policy_type": pt, "policy_domain": dom,
				"successful_count": okCnt, "failure_count": failCnt,
				"failure_details": details, "report_date": rDate, "report_id": rID, "created_at": ts,
			})
		}
	}
	if rErr := rows.Err(); rErr != nil {
		respondError(w, http.StatusInternalServerError, rErr.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"reports": out})
}

/*
 * handlers_policyd_amavis.go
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

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/policyd"
	"github.com/go-chi/chi/v5"
)

func (s *Server) handleAdminServices(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodPost {
		unit := strings.TrimSpace(chi.URLParam(r, "unit"))
		var req struct {
			Action   string `json:"action"`
			LogLines uint32 `json:"log_lines"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid service control payload")
			return
		}
		if s.Agent == nil {
			respondError(w, http.StatusServiceUnavailable, "privileged agent unavailable")
			return
		}
		rpc, err := s.Agent.Service()
		if err != nil {
			respondError(w, http.StatusServiceUnavailable, err.Error())
			return
		}
		res, err := rpc.ManageServiceUnit(r.Context(), &agentv1.ManageServiceUnitRequest{
			Unit: unit, Action: req.Action, LogLines: req.LogLines,
		})
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "service." + strings.ToLower(strings.TrimSpace(req.Action)),
			ResourceType: "service", ResourceID: unit, IPAddress: clientIPFromCtx(r.Context()),
		})
		respondJSON(w, http.StatusOK, res)
		return
	}

	if s.Agent == nil {
		respondJSON(w, http.StatusOK, map[string]any{"services": []any{}})
		return
	}
	rpc, err := s.Agent.Service()
	if err != nil {
		respondJSON(w, http.StatusOK, map[string]any{"services": []any{}})
		return
	}
	det, dErr := rpc.GetDetailedTelemetry(r.Context(), &agentv1.GetDetailedTelemetryRequest{})
	if dErr != nil {
		respondJSON(w, http.StatusOK, map[string]any{"services": []any{}})
		return
	}
	services := make([]map[string]any, 0, len(det.GetServices()))
	for _, svc := range det.GetServices() {
		services = append(services, map[string]any{
			"unit":         svc.GetUnit(),
			"display_name": svc.GetDisplayName(),
			"active_state": svc.GetActiveState(),
			"sub_state":    svc.GetSubState(),
			"main_pid":     svc.GetMainPid(),
			"memory_bytes": svc.GetMemoryBytes(),
		})
	}
	respondJSON(w, http.StatusOK, map[string]any{
		"hostname": det.GetHostname(),
		"services": services,
	})
}

func (s *Server) handleGatewayPolicyd(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodPut {
		var cfg policyd.PolicySettings
		if err := decodeJSONBody(w, r, &cfg, 65536); err != nil {
			respondError(w, http.StatusBadRequest, "invalid policyd settings payload")
			return
		}
		if err := policyd.SaveSettings(r.Context(), s.DB, cfg); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "policyd.update",
			ResourceType: "policyd_settings", ResourceID: "default", IPAddress: clientIPFromCtx(r.Context()),
		})
		respondJSON(w, http.StatusOK, map[string]any{"ok": true, "settings": cfg})
		return
	}

	cfg, _ := policyd.LoadSettings(r.Context(), s.DB)
	events := make([]map[string]any, 0)
	rows, err := s.DB.Query(r.Context(),
		`SELECT id, client_address, ip_prefix, sender, recipient, sasl_username, stage, verdict, score, reason, dry_run, latency_ms, created_at
		 FROM policyd_events ORDER BY created_at DESC LIMIT 50`,
	)
	if err == nil {
		defer func() { _ = rows.Close() }()
		for rows.Next() {
			var id, ip, pfx, snd, rcp, sasl, stg, vrd, rsn, ts string
			var score float64
			var dry bool
			var lat int64
			if rows.Scan(&id, &ip, &pfx, &snd, &rcp, &sasl, &stg, &vrd, &score, &rsn, &dry, &lat, &ts) == nil {
				events = append(events, map[string]any{
					"id": id, "client_address": ip, "ip_prefix": pfx, "sender": snd, "recipient": rcp,
					"sasl_username": sasl, "stage": stg, "verdict": vrd, "score": score, "reason": rsn,
					"dry_run": dry, "latency_ms": lat, "created_at": ts,
				})
			}
		}
		if rErr := rows.Err(); rErr != nil {
			respondError(w, http.StatusInternalServerError, rErr.Error())
			return
		}
	}

	var totalEv, rejectedEv, deferredEv, activeTriplets int64
	_ = s.DB.QueryRow(r.Context(), `SELECT COUNT(*) FROM policyd_events`).Scan(&totalEv)
	_ = s.DB.QueryRow(r.Context(), `SELECT COUNT(*) FROM policyd_events WHERE verdict = 'REJECT'`).Scan(&rejectedEv)
	_ = s.DB.QueryRow(r.Context(), `SELECT COUNT(*) FROM policyd_events WHERE verdict LIKE 'DEFER%'`).Scan(&deferredEv)
	_ = s.DB.QueryRow(r.Context(), `SELECT COUNT(*) FROM policyd_greylist`).Scan(&activeTriplets)

	respondJSON(w, http.StatusOK, map[string]any{
		"settings": cfg,
		"events":   events,
		"summary": map[string]int64{
			"total_events":    totalEv,
			"rejected_count":  rejectedEv,
			"deferred_count":  deferredEv,
			"greylist_tuples": activeTriplets,
		},
	})
}

type noopDNSResolver struct{}

func (noopDNSResolver) LookupIP(context.Context, string) ([]string, error)   { return nil, nil }
func (noopDNSResolver) LookupAddr(context.Context, string) ([]string, error) { return nil, nil }
func (noopDNSResolver) LookupMX(context.Context, string) ([]string, error)   { return nil, nil }

func (s *Server) handlePolicydSimulate(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ClientAddress string `json:"client_address"`
		ClientName    string `json:"client_name"`
		HeloName      string `json:"helo_name"`
		Sender        string `json:"sender"`
		Recipient     string `json:"recipient"`
		SASLUsername  string `json:"sasl_username"`
		Size          int64  `json:"size"`
		LiveDNS       bool   `json:"live_dns"`
	}
	if err := decodeJSONBody(w, r, &req, 32768); err != nil {
		respondError(w, http.StatusBadRequest, "invalid simulation payload")
		return
	}
	var resolver policyd.DNSResolver = noopDNSResolver{}
	if req.LiveDNS {
		resolver = policyd.NewUnboundResolver("127.0.0.1:53")
	}
	evalCtx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	eng := policyd.NewEngine(s.DB, resolver)
	dec := eng.Evaluate(evalCtx, policyd.PolicyRequest{
		Request:       "smtpd_access_policy",
		ProtocolState: "RCPT",
		ClientAddress: req.ClientAddress,
		ClientName:    req.ClientName,
		HeloName:      req.HeloName,
		Sender:        req.Sender,
		Recipient:     req.Recipient,
		SASLUsername:  req.SASLUsername,
		Size:          req.Size,
	})
	respondJSON(w, http.StatusOK, dec)
}

func clampInt32(v int) int32 {
	if v < 0 {
		return 0
	}
	if v > 1000000 {
		return 1000000
	}
	return int32(v) // #nosec G115 -- clamped safely to [0, 1000000]
}

func (s *Server) handleGatewayAmavis(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodPut {
		var pol policyd.AmavisPolicy
		if err := decodeJSONBody(w, r, &pol, 32768); err != nil {
			respondError(w, http.StatusBadRequest, "invalid amavis policy payload")
			return
		}
		if err := policyd.SaveAmavisPolicy(r.Context(), s.DB, pol); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		synced := false
		if s.Agent != nil {
			if rpc, err := s.Agent.Service(); err == nil {
				var primaryDom string
				_ = s.DB.QueryRow(r.Context(), `SELECT domain_name FROM domains ORDER BY created_at ASC LIMIT 1`).Scan(&primaryDom)
				if primaryDom == "" {
					primaryDom = "sparkmail.local"
				}
				host := "mail." + primaryDom
				if _, sErr := rpc.SyncAmavisConfig(r.Context(), &agentv1.SyncAmavisConfigRequest{
					Hostname:      host,
					DomainName:    primaryDom,
					Enabled:       pol.Enabled,
					SpamTagLevel:  pol.SpamTagLevel,
					SpamTag2Level: pol.SpamTag2Level,
					SpamKillLevel: pol.SpamKillLevel,
					AvScanEnabled: pol.AVScanEnabled,
					DkimVerify:    pol.DKIMVerify,
					MaxLevels:     clampInt32(pol.MaxLevels),
					MaxFiles:      clampInt32(pol.MaxFiles),
				}); sErr == nil {
					synced = true
				}
			}
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "amavis.update",
			ResourceType: "amavis_policies", ResourceID: "default", IPAddress: clientIPFromCtx(r.Context()),
		})
		respondJSON(w, http.StatusOK, map[string]any{"ok": true, "policy": pol, "synced": synced})
		return
	}

	pol, _ := policyd.LoadAmavisPolicy(r.Context(), s.DB)
	respondJSON(w, http.StatusOK, map[string]any{"policy": pol})
}

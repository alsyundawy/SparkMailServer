/*
 * handlers_noc_sla.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"math"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/drivers"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/web/workers"
)

const monthlySLAMinutes = 30.0 * 24.0 * 60.0

type slaTargetRow struct {
	ID            string  `json:"id"`
	ServiceName   string  `json:"service_name"`
	DisplayName   string  `json:"display_name"`
	CheckKind     string  `json:"check_kind"`
	Endpoint      string  `json:"target_endpoint"`
	TargetSLOPct  float64 `json:"target_slo_pct"`
	LatencyBudget int     `json:"latency_budget_ms"`
	Enabled       bool    `json:"enabled"`
}

func (s *Server) computeWindowAvailability(ctx context.Context, serviceName string, since time.Time) (uptimePct float64, totalProbes int, avgLatencyMS float64) {
	var total, healthy int
	var sumLat sql.NullFloat64
	query := `SELECT COUNT(*), COALESCE(SUM(CASE WHEN healthy = TRUE THEN 1 ELSE 0 END), 0), AVG(latency_ms)
		FROM noc_probe_history WHERE checked_at >= ?`
	args := []any{since}
	if serviceName != "" {
		query += ` AND service_name = ?`
		args = append(args, serviceName)
	}
	if err := s.DB.QueryRow(ctx, query, args...).Scan(&total, &healthy, &sumLat); err != nil || total == 0 {
		return 100.0, 0, 0
	}
	avgLat := 0.0
	if sumLat.Valid {
		avgLat = math.Round(sumLat.Float64*100) / 100
	}
	pct := math.Round((float64(healthy)/float64(total))*100000) / 1000
	return pct, total, avgLat
}

func (s *Server) listSLATargetRows(ctx context.Context) []slaTargetRow {
	workers.EnsureDefaultSLATargets(ctx, s.DB)
	rows, err := s.DB.Query(ctx,
		`SELECT id, service_name, display_name, check_kind, target_endpoint, target_slo_pct, latency_budget_ms, enabled
		 FROM sla_targets ORDER BY service_name ASC`,
	)
	if err != nil {
		return nil
	}
	defer func() { _ = rows.Close() }()
	out := make([]slaTargetRow, 0, 8)
	for rows.Next() {
		var item slaTargetRow
		if rows.Scan(&item.ID, &item.ServiceName, &item.DisplayName, &item.CheckKind, &item.Endpoint, &item.TargetSLOPct, &item.LatencyBudget, &item.Enabled) == nil {
			out = append(out, item)
		}
	}
	_ = rows.Err()
	return out
}

func (s *Server) fetchLiveServicesForNOC(ctx context.Context) []map[string]any {
	services := make([]map[string]any, 0)
	if s.Agent != nil {
		if rpc, err := s.Agent.Service(); err == nil {
			if det, dErr := rpc.GetDetailedTelemetry(ctx, &agentv1.GetDetailedTelemetryRequest{}); dErr == nil {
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
			}
		}
	}
	return services
}

func (s *Server) handleGetNOCSLA(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	now := time.Now().UTC()
	since24h := now.Add(-24 * time.Hour)
	since7d := now.Add(-7 * 24 * time.Hour)
	since30d := now.Add(-30 * 24 * time.Hour)

	targets := s.listSLATargetRows(ctx)
	overall24h, totalProbes24h, avgLat24h := s.computeWindowAvailability(ctx, "", since24h)
	overall7d, _, _ := s.computeWindowAvailability(ctx, "", since7d)
	overall30d, totalProbes30d, _ := s.computeWindowAvailability(ctx, "", since30d)

	services := s.fetchLiveServicesForNOC(ctx)
	svcStateByUnit := make(map[string]string, len(services))
	activeDaemons := 0
	for _, svc := range services {
		u, _ := svc["unit"].(string)
		st, _ := svc["active_state"].(string)
		svcStateByUnit[u] = st
		if st == "active" {
			activeDaemons++
		}
	}

	targetSLOSum := 0.0
	breakdown := make([]map[string]any, 0, len(targets))
	for _, t := range targets {
		targetSLOSum += t.TargetSLOPct
		u24, _, l24 := s.computeWindowAvailability(ctx, t.ServiceName, since24h)
		u30, p30, _ := s.computeWindowAvailability(ctx, t.ServiceName, since30d)
		state := svcStateByUnit[t.ServiceName]
		if state == "" {
			if u24 >= t.TargetSLOPct {
				state = "healthy"
			} else {
				state = "degraded"
			}
		}
		breakdown = append(breakdown, map[string]any{
			"id":                t.ID,
			"service_name":      t.ServiceName,
			"display_name":      t.DisplayName,
			"check_kind":        t.CheckKind,
			"target_endpoint":   t.Endpoint,
			"target_slo_pct":    t.TargetSLOPct,
			"latency_budget_ms": t.LatencyBudget,
			"enabled":           t.Enabled,
			"uptime_24h_pct":    u24,
			"uptime_30d_pct":    u30,
			"probes_30d":        p30,
			"avg_latency_ms":    l24,
			"live_state":        state,
		})
	}

	avgTargetSLO := 99.95
	if len(targets) > 0 {
		avgTargetSLO = math.Round((targetSLOSum/float64(len(targets)))*100) / 100
	}

	// Calculate monthly error budget & MTTR from noc_incidents in last 30d
	var openIncidents, resolvedIncidents int
	var mttrSumMin, incidentDowntimeMin float64
	if incRows, incErr := s.DB.Query(ctx,
		`SELECT status, severity, started_at, resolved_at FROM noc_incidents WHERE started_at >= ?`,
		since30d,
	); incErr == nil {
		defer func() { _ = incRows.Close() }()
		for incRows.Next() {
			var st, sev string
			var started time.Time
			var resolved sql.NullTime
			if incRows.Scan(&st, &sev, &started, &resolved) == nil {
				endTime := now
				if resolved.Valid {
					endTime = resolved.Time
					resolvedIncidents++
					mttrSumMin += math.Max(0, endTime.Sub(started).Minutes())
				} else if st != "maintenance" {
					openIncidents++
				}
				if sev == "critical" || sev == "major" || st == "open" {
					dur := math.Max(0, endTime.Sub(started).Minutes())
					if sev != "maintenance" {
						incidentDowntimeMin += dur
					}
				}
			}
		}
		_ = incRows.Err()
	}

	probeDowntimeMin := 0.0
	if totalProbes30d > 0 {
		probeDowntimeMin = monthlySLAMinutes * ((100.0 - overall30d) / 100.0)
	}
	budgetTotalMin := math.Round(monthlySLAMinutes*((100.0-avgTargetSLO)/100.0)*100) / 100
	consumedMin := math.Round(math.Max(probeDowntimeMin, incidentDowntimeMin)*100) / 100
	remainingMin := math.Round(math.Max(0, budgetTotalMin-consumedMin)*100) / 100
	remainingPct := 100.0
	if budgetTotalMin > 0 {
		remainingPct = math.Round((remainingMin/budgetTotalMin)*1000) / 10
	}
	mttrMin := 0.0
	if resolvedIncidents > 0 {
		mttrMin = math.Round((mttrSumMin/float64(resolvedIncidents))*100) / 100
	}

	respondJSON(w, http.StatusOK, map[string]any{
		"summary": map[string]any{
			"target_slo_pct":             avgTargetSLO,
			"availability_24h_pct":       overall24h,
			"availability_7d_pct":        overall7d,
			"availability_30d_pct":       overall30d,
			"probes_24h":                 totalProbes24h,
			"avg_latency_ms":             avgLat24h,
			"active_daemons":             activeDaemons,
			"total_daemons":              len(services),
			"open_incidents":             openIncidents,
			"resolved_incidents_30d":     resolvedIncidents,
			"mttr_minutes":               mttrMin,
			"error_budget_total_min":     budgetTotalMin,
			"error_budget_consumed_min":  consumedMin,
			"error_budget_remaining_min": remainingMin,
			"error_budget_remaining_pct": remainingPct,
			"computed_at":                now.Format(time.RFC3339),
		},
		"targets":  breakdown,
		"services": services,
	})
}

func (s *Server) handleGetNOCProbes(w http.ResponseWriter, r *http.Request) {
	serviceFilter := strings.TrimSpace(r.URL.Query().Get("service"))
	query := `SELECT id, service_name, probe_kind, target, healthy, latency_ms, status_detail, checked_at FROM noc_probe_history`
	var args []any
	if serviceFilter != "" {
		query += ` WHERE service_name = ?`
		args = append(args, serviceFilter)
	}
	query += ` ORDER BY checked_at DESC LIMIT 120`

	rows, err := s.DB.Query(r.Context(), query, args...)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()

	items := make([]map[string]any, 0)
	for rows.Next() {
		var id, svc, kind, tgt, detail string
		var healthy bool
		var lat int
		var checked time.Time
		if rows.Scan(&id, &svc, &kind, &tgt, &healthy, &lat, &detail, &checked) == nil {
			items = append(items, map[string]any{
				"id":            id,
				"service_name":  svc,
				"probe_kind":    kind,
				"target":        tgt,
				"healthy":       healthy,
				"latency_ms":    lat,
				"status_detail": detail,
				"checked_at":    checked.UTC().Format(time.RFC3339),
			})
		}
	}
	if rErr := rows.Err(); rErr != nil {
		respondError(w, http.StatusInternalServerError, rErr.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"probes": items})
}

func (s *Server) handleNOCProbeNow(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	// When Agent is connected cleanly, probe live daemon states alongside local SLA targets.
	services := s.fetchLiveServicesForNOC(ctx)
	if len(services) > 0 {
		workers.EnsureDefaultSLATargets(ctx, s.DB)
		now := time.Now().UTC()
		for _, svc := range services {
			unit, _ := svc["unit"].(string)
			state, _ := svc["active_state"].(string)
			healthy := state == "active"
			_, _ = s.DB.Exec(ctx,
				`INSERT INTO noc_probe_history (id, service_name, probe_kind, target, healthy, latency_ms, status_detail, checked_at)
				 VALUES (?, ?, 'daemon', ?, ?, 1, ?, ?)`,
				uuid.NewString(), unit, unit, healthy, state, now,
			)
		}
	} else {
		_ = workers.SampleNOCSLAProbes(ctx, s.DB)
	}
	respondJSON(w, http.StatusOK, map[string]any{"ok": true, "probed_at": time.Now().UTC().Format(time.RFC3339)})
}

func (s *Server) handleUpdateSLATarget(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var req struct {
		TargetSLOPct  float64 `json:"target_slo_pct"`
		LatencyBudget int     `json:"latency_budget_ms"`
		Enabled       *bool   `json:"enabled"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil {
		respondError(w, http.StatusBadRequest, "invalid SLA target payload")
		return
	}
	if req.TargetSLOPct < 50.0 || req.TargetSLOPct > 100.0 {
		respondError(w, http.StatusBadRequest, "target_slo_pct must be between 50.0 and 100.0")
		return
	}
	if req.LatencyBudget < 5 || req.LatencyBudget > 30000 {
		req.LatencyBudget = 250
	}
	enabled := true
	if req.Enabled != nil {
		enabled = *req.Enabled
	}
	res, err := s.DB.Exec(r.Context(),
		`UPDATE sla_targets SET target_slo_pct = ?, latency_budget_ms = ?, enabled = ?, updated_at = ? WHERE id = ?`,
		req.TargetSLOPct, req.LatencyBudget, enabled, time.Now().UTC(), id,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		respondError(w, http.StatusNotFound, "SLA target not found")
		return
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "noc.sla_target_update",
		ResourceType: "sla_target", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{"target_slo_pct": req.TargetSLOPct, "latency_budget_ms": req.LatencyBudget},
	})
	respondJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleNOCIncidents(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	if r.Method == http.MethodGet {
		rows, err := s.DB.Query(ctx,
			`SELECT id, service_name, title, severity, status, root_cause, resolution_note, started_at, resolved_at, created_by
			 FROM noc_incidents ORDER BY started_at DESC LIMIT 100`,
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		defer func() { _ = rows.Close() }()
		out := make([]map[string]any, 0)
		for rows.Next() {
			var id, svc, title, sev, st, rc, note, createdBy string
			var started time.Time
			var resolved sql.NullTime
			if rows.Scan(&id, &svc, &title, &sev, &st, &rc, &note, &started, &resolved, &createdBy) == nil {
				resAt := ""
				durMin := 0.0
				if resolved.Valid {
					resAt = resolved.Time.UTC().Format(time.RFC3339)
					durMin = math.Round(resolved.Time.Sub(started).Minutes()*10) / 10
				}
				out = append(out, map[string]any{
					"id": id, "service_name": svc, "title": title, "severity": sev, "status": st,
					"root_cause": rc, "resolution_note": note, "started_at": started.UTC().Format(time.RFC3339),
					"resolved_at": resAt, "duration_min": durMin, "created_by": createdBy,
				})
			}
		}
		if rErr := rows.Err(); rErr != nil {
			respondError(w, http.StatusInternalServerError, rErr.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]any{"incidents": out})
		return
	}

	actor, _ := actorFromCtx(ctx)
	var req struct {
		ServiceName    string `json:"service_name"`
		Title          string `json:"title"`
		Severity       string `json:"severity"`
		Status         string `json:"status"`
		RootCause      string `json:"root_cause"`
		ResolutionNote string `json:"resolution_note"`
	}
	if err := decodeJSONBody(w, r, &req, 16384); err != nil {
		respondError(w, http.StatusBadRequest, "invalid incident payload")
		return
	}
	title := strings.TrimSpace(req.Title)
	svc := strings.TrimSpace(req.ServiceName)
	if title == "" || svc == "" {
		respondError(w, http.StatusBadRequest, "service_name and title are required")
		return
	}
	sev := strings.ToLower(strings.TrimSpace(req.Severity))
	switch sev {
	case "critical", "major", "warning", "maintenance":
	default:
		sev = "warning"
	}
	st := strings.ToLower(strings.TrimSpace(req.Status))
	switch st {
	case "open", "acknowledged", "resolved", "maintenance":
	default:
		st = "open"
	}
	id := uuid.NewString()
	now := time.Now().UTC()
	var resolvedAt any
	if st == "resolved" {
		resolvedAt = now
	}
	_, err := s.DB.Exec(ctx,
		`INSERT INTO noc_incidents (id, service_name, title, severity, status, root_cause, resolution_note, started_at, resolved_at, created_by)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		id, svc, title, sev, st, strings.TrimSpace(req.RootCause), strings.TrimSpace(req.ResolutionNote), now, resolvedAt, actor.Email,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	_, _ = s.Repo.AppendAuditLog(ctx, core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "noc.incident_create",
		ResourceType: "noc_incident", ResourceID: id, IPAddress: clientIPFromCtx(ctx),
		Detail: map[string]string{"service": svc, "severity": sev, "title": title},
	})
	respondJSON(w, http.StatusCreated, map[string]any{"id": id, "status": st})
}

func (s *Server) handleNOCIncidentUpdate(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var req struct {
		Status         string `json:"status"`
		RootCause      string `json:"root_cause"`
		ResolutionNote string `json:"resolution_note"`
	}
	if err := decodeJSONBody(w, r, &req, 16384); err != nil {
		respondError(w, http.StatusBadRequest, "invalid incident update")
		return
	}
	st := strings.ToLower(strings.TrimSpace(req.Status))
	switch st {
	case "open", "acknowledged", "resolved", "maintenance":
	default:
		respondError(w, http.StatusBadRequest, "invalid incident status")
		return
	}
	var resolvedVal any
	if st == "resolved" {
		resolvedVal = time.Now().UTC()
	}
	res, err := s.DB.Exec(r.Context(),
		`UPDATE noc_incidents SET status = ?, root_cause = ?, resolution_note = ?, resolved_at = ? WHERE id = ?`,
		st, strings.TrimSpace(req.RootCause), strings.TrimSpace(req.ResolutionNote), resolvedVal, id,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		respondError(w, http.StatusNotFound, "incident not found")
		return
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "noc.incident_update",
		ResourceType: "noc_incident", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]string{"status": st},
	})
	respondJSON(w, http.StatusOK, map[string]any{"ok": true, "status": st})
}

func (s *Server) handleNetworkDiagnosticTool(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		Tool       string `json:"tool"`
		Target     string `json:"target"`
		Port       uint32 `json:"port"`
		RecordType string `json:"record_type"`
	}
	if err := decodeJSONBody(w, r, &req, 8192); err != nil {
		respondError(w, http.StatusBadRequest, "invalid diagnostic payload")
		return
	}
	tool := strings.ToLower(strings.TrimSpace(req.Tool))
	target := strings.TrimSpace(req.Target)
	if tool == "" || target == "" {
		respondError(w, http.StatusBadRequest, "tool and target are required")
		return
	}
	// Strip accidental scheme/port cleanly only if user pasted hostname/URL
	if strings.Contains(target, "://") {
		if h, _, err := net.SplitHostPort(strings.TrimPrefix(strings.TrimPrefix(target, "https://"), "http://")); err == nil && h != "" {
			target = h
		}
	}

	var jsonOut string
	var runErr error
	if s.Agent != nil {
		if rpc, aErr := s.Agent.Service(); aErr == nil {
			resp, rErr := rpc.RunDiagnosticTool(r.Context(), &agentv1.RunDiagnosticToolRequest{
				Tool: tool, Target: target, Port: req.Port, RecordType: req.RecordType,
			})
			if rErr == nil && resp.GetSuccess() {
				jsonOut = resp.GetJsonResult()
			} else if rErr != nil {
				runErr = rErr
			}
		}
	}
	if jsonOut == "" && runErr == nil {
		jsonOut, runErr = drivers.RunDiagnosticTool(r.Context(), tool, target, req.Port, req.RecordType)
	}
	if runErr != nil {
		respondError(w, http.StatusBadRequest, runErr.Error())
		return
	}

	var parsed map[string]any
	if uErr := json.Unmarshal([]byte(jsonOut), &parsed); uErr != nil {
		parsed = map[string]any{"raw": jsonOut}
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "noc.diagnostic_tool",
		ResourceType: "network_tool", ResourceID: tool, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{"tool": tool, "target": target, "port": req.Port, "record_type": req.RecordType},
	})
	respondJSON(w, http.StatusOK, map[string]any{"ok": true, "result": parsed})
}

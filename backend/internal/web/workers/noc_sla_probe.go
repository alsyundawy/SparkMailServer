/*
 * noc_sla_probe.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package workers

import (
	"context"
	"net"
	"time"

	"github.com/google/uuid"
	"mail-hostname/backend/internal/web/store"
)

type defaultSLATargetSpec struct {
	ServiceName   string
	DisplayName   string
	CheckKind     string
	Endpoint      string
	TargetSLOPct  float64
	LatencyBudget int
}

var coreSLATargets = []defaultSLATargetSpec{
	{ServiceName: "sparkmail-mta", DisplayName: "SparkMail Postfix MTA", CheckKind: "tcp", Endpoint: "127.0.0.1:25", TargetSLOPct: 99.95, LatencyBudget: 250},
	{ServiceName: "sparkmail-store", DisplayName: "SparkMail Dovecot IMAP", CheckKind: "tcp", Endpoint: "127.0.0.1:143", TargetSLOPct: 99.95, LatencyBudget: 150},
	{ServiceName: "sparkmail-web", DisplayName: "SparkMail Web Control", CheckKind: "tcp", Endpoint: "127.0.0.1:19440", TargetSLOPct: 99.99, LatencyBudget: 120},
	{ServiceName: "sparkmail-proxy", DisplayName: "SparkMail Nginx Edge", CheckKind: "tcp", Endpoint: "127.0.0.1:443", TargetSLOPct: 99.99, LatencyBudget: 80},
	{ServiceName: "sparkmail-policyd", DisplayName: "SparkMail Unified Policyd", CheckKind: "tcp", Endpoint: "127.0.0.1:10031", TargetSLOPct: 99.95, LatencyBudget: 100},
	{ServiceName: "sparkmail-antispam", DisplayName: "SparkMail Rspamd Filter", CheckKind: "tcp", Endpoint: "127.0.0.1:11334", TargetSLOPct: 99.90, LatencyBudget: 200},
	{ServiceName: "sparkmail-dnscache", DisplayName: "SparkMail Unbound DNSCache", CheckKind: "tcp", Endpoint: "127.0.0.1:53", TargetSLOPct: 99.99, LatencyBudget: 50},
}

// EnsureDefaultSLATargets seeds core service SLA targets idempotently across SQLite WAL and PostgreSQL.
func EnsureDefaultSLATargets(ctx context.Context, db *store.Store) {
	if db == nil {
		return
	}
	now := time.Now().UTC()
	for _, spec := range coreSLATargets {
		_, _ = db.Exec(ctx,
			`INSERT INTO sla_targets (id, service_name, display_name, check_kind, target_endpoint, target_slo_pct, latency_budget_ms, enabled, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(service_name) DO NOTHING`,
			uuid.NewString(), spec.ServiceName, spec.DisplayName, spec.CheckKind, spec.Endpoint,
			spec.TargetSLOPct, spec.LatencyBudget, true, now,
		)
	}
}

// SampleNOCSLAProbes executes low-overhead loopback health checks against enabled SLA targets and records latency.
func SampleNOCSLAProbes(ctx context.Context, db *store.Store) error {
	if db == nil {
		return nil
	}
	EnsureDefaultSLATargets(ctx, db)

	rows, err := db.Query(ctx,
		`SELECT service_name, check_kind, target_endpoint FROM sla_targets WHERE enabled = TRUE`,
	)
	if err != nil {
		return err
	}
	type probeTarget struct {
		svc, kind, endpoint string
	}
	var targets []probeTarget
	for rows.Next() {
		var t probeTarget
		if rows.Scan(&t.svc, &t.kind, &t.endpoint) == nil {
			targets = append(targets, t)
		}
	}
	_ = rows.Close()
	if rErr := rows.Err(); rErr != nil {
		return rErr
	}

	now := time.Now().UTC()
	for _, t := range targets {
		if t.endpoint == "" {
			continue
		}
		start := time.Now()
		d := net.Dialer{Timeout: 800 * time.Millisecond}
		conn, dErr := d.DialContext(ctx, "tcp", t.endpoint)
		latMS := int(time.Since(start).Milliseconds())
		healthy := dErr == nil
		detail := "ok"
		if conn != nil {
			_ = conn.Close()
		}
		if dErr != nil {
			detail = dErr.Error()
		}
		_, _ = db.Exec(ctx,
			`INSERT INTO noc_probe_history (id, service_name, probe_kind, target, healthy, latency_ms, status_detail, checked_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			uuid.NewString(), t.svc, t.kind, t.endpoint, healthy, latMS, detail, now,
		)
	}

	cutoff := now.Add(-90 * 24 * time.Hour)
	_, _ = db.Exec(ctx, `DELETE FROM noc_probe_history WHERE checked_at < ?`, cutoff)
	return nil
}

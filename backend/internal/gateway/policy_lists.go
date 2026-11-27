/*
 * policy_lists.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"context"
	"fmt"
	"strings"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
	"github.com/google/uuid"
)

type ThrottlePolicy struct {
	ID            string `json:"id"`
	ScopeAddr     string `json:"scope_addr"`
	MsgsPerMinute int    `json:"msgs_per_minute"`
	MsgsPerHour   int    `json:"msgs_per_hour"`
	BurstLimit    int    `json:"burst_limit"`
	Enabled       bool   `json:"enabled"`
}

func UpsertThrottlePolicy(ctx context.Context, db *store.Store, domainID string, pol ThrottlePolicy) error {
	if strings.TrimSpace(pol.ScopeAddr) == "" {
		return fmt.Errorf("scope_addr is required")
	}
	if pol.ID == "" {
		pol.ID = uuid.NewString()
	}
	var domVal any
	if domainID != "" {
		domVal = domainID
	}
	_, err := db.Exec(ctx,
		`INSERT INTO throttle_policies (id, domain_id, scope_addr, msgs_per_minute, msgs_per_hour, burst_limit, enabled)
		 VALUES (?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(scope_addr) DO UPDATE SET
			msgs_per_minute = excluded.msgs_per_minute,
			msgs_per_hour = excluded.msgs_per_hour,
			burst_limit = excluded.burst_limit,
			enabled = excluded.enabled`,
		pol.ID, domVal, strings.ToLower(strings.TrimSpace(pol.ScopeAddr)), pol.MsgsPerMinute, pol.MsgsPerHour, pol.BurstLimit, pol.Enabled,
	)
	return err
}

func UpsertPolicyListEntry(ctx context.Context, db *store.Store, domainID, listKind, pattern, note string) error {
	kind := strings.ToLower(strings.TrimSpace(listKind))
	if kind != "whitelist" && kind != "blacklist" {
		return fmt.Errorf("list_kind must be whitelist or blacklist")
	}
	pat := strings.ToLower(strings.TrimSpace(pattern))
	if pat == "" || strings.ContainsAny(pat, "\r\n\x00") {
		return fmt.Errorf("invalid policy pattern %q", pattern)
	}
	var domVal any
	if domainID != "" {
		domVal = domainID
	}
	_, err := db.Exec(ctx,
		`INSERT INTO blacklist_whitelist_entries (id, domain_id, list_kind, pattern, note)
		 VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT(list_kind, pattern) DO UPDATE SET note = excluded.note`,
		uuid.NewString(), domVal, kind, pat, note,
	)
	return err
}

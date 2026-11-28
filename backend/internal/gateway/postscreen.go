/*
 * postscreen.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"context"
	"fmt"
	"net/netip"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
	"github.com/google/uuid"
)

// PostscreenAccessEntry represents one CIDR rule in /etc/postfix/postscreen_access.cidr.
type PostscreenAccessEntry struct {
	ID        string    `json:"id"`
	CIDR      string    `json:"cidr"`
	Action    string    `json:"action"` // permit | reject | drop | dunNo
	Source    string    `json:"source"` // manual | geo_acl
	Note      string    `json:"note"`
	Enabled   bool      `json:"enabled"`
	CreatedAt time.Time `json:"created_at"`
}

// ValidatePostscreenEntry normalizes CIDR/IP and enforces safe permit/reject/drop actions (CWE-20).
func ValidatePostscreenEntry(cidrOrIP, action string) (string, string, error) {
	raw := strings.TrimSpace(cidrOrIP)
	if raw == "" {
		return "", "", fmt.Errorf("cidr or IP cannot be empty")
	}
	if !strings.Contains(raw, "/") {
		addr, err := netip.ParseAddr(raw)
		if err != nil {
			return "", "", fmt.Errorf("invalid IP address %q", raw)
		}
		if addr.Is4() {
			raw += "/32"
		} else {
			raw += "/128"
		}
	}
	pfx, err := netip.ParsePrefix(raw)
	if err != nil {
		return "", "", fmt.Errorf("invalid CIDR prefix %q: %w", cidrOrIP, err)
	}
	act := strings.ToLower(strings.TrimSpace(action))
	switch act {
	case "permit", "reject", "drop", "dunno":
	default:
		return "", "", fmt.Errorf("invalid postscreen_access action %q (allowed: permit, reject, drop, dunno)", action)
	}
	return pfx.Masked().String(), act, nil
}

// ListPostscreenAccess lists all persisted postscreen_access CIDR entries ordered by source & CIDR.
func ListPostscreenAccess(ctx context.Context, db *store.Store) ([]PostscreenAccessEntry, error) {
	if db == nil {
		return nil, nil
	}
	rows, err := db.Query(ctx,
		`SELECT id, cidr, action, source, note, enabled, created_at
		 FROM postscreen_access_entries ORDER BY source ASC, cidr ASC`,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []PostscreenAccessEntry
	for rows.Next() {
		var e PostscreenAccessEntry
		if sErr := rows.Scan(&e.ID, &e.CIDR, &e.Action, &e.Source, &e.Note, &e.Enabled, &e.CreatedAt); sErr == nil {
			out = append(out, e)
		}
	}
	return out, rows.Err()
}

// UpsertPostscreenAccess creates or updates a validated CIDR rule in postscreen_access_entries.
func UpsertPostscreenAccess(ctx context.Context, db *store.Store, cidrOrIP, action, source, note string, enabled bool) (*PostscreenAccessEntry, error) {
	cidr, act, err := ValidatePostscreenEntry(cidrOrIP, action)
	if err != nil {
		return nil, err
	}
	src := strings.TrimSpace(source)
	if src == "" {
		src = "manual"
	}
	entry := &PostscreenAccessEntry{
		ID:        uuid.NewString(),
		CIDR:      cidr,
		Action:    act,
		Source:    src,
		Note:      strings.TrimSpace(note),
		Enabled:   enabled,
		CreatedAt: time.Now().UTC(),
	}
	_, err = db.Exec(ctx,
		`INSERT INTO postscreen_access_entries (id, cidr, action, source, note, enabled, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(cidr) DO UPDATE SET
			action = excluded.action,
			source = excluded.source,
			note = excluded.note,
			enabled = excluded.enabled`,
		entry.ID, entry.CIDR, entry.Action, entry.Source, entry.Note, entry.Enabled, entry.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return entry, nil
}

// DeletePostscreenAccess removes one rule by ID cleanly.
func DeletePostscreenAccess(ctx context.Context, db *store.Store, id string) error {
	_, err := db.Exec(ctx, `DELETE FROM postscreen_access_entries WHERE id = ?`, strings.TrimSpace(id))
	return err
}

// RenderPostscreenAccessCIDR formats enabled entries into clean Postfix /etc/postfix/postscreen_access.cidr content.
func RenderPostscreenAccessCIDR(entries []PostscreenAccessEntry) string {
	var b strings.Builder
	b.WriteString("# Managed by SparkMailServer — Postfix postscreen_access_list\n")
	b.WriteString("# Loopback & local infrastructure safety defaults\n")
	b.WriteString("127.0.0.0/8\tpermit\n")
	b.WriteString("::1/128\tpermit\n")
	for _, e := range entries {
		if !e.Enabled {
			continue
		}
		normCIDR, act, err := ValidatePostscreenEntry(e.CIDR, e.Action)
		if err != nil {
			continue
		}
		if e.Note != "" {
			cleanNote := strings.NewReplacer("\r", " ", "\n", " ").Replace(e.Note)
			fmt.Fprintf(&b, "# %s\n", cleanNote)
		}
		fmt.Fprintf(&b, "%s\t%s\n", normCIDR, act)
	}
	return b.String()
}

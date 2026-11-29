/*
 * accounting.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package policyd

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"mail-hostname/backend/internal/web/store"
)

func matchPolicyPattern(pattern, target string) bool {
	p := strings.ToLower(strings.TrimSpace(pattern))
	t := strings.ToLower(strings.TrimSpace(target))
	if p == "" || t == "" {
		return false
	}
	if p == t {
		return true
	}
	if strings.HasPrefix(p, "@") {
		return strings.HasSuffix(t, p)
	}
	return false
}

func evaluateAccessEntry(kind, pat, note, ip, sender, rcpt string) (string, string, bool) {
	if !matchPolicyPattern(pat, ip) && !matchPolicyPattern(pat, sender) && !matchPolicyPattern(pat, rcpt) {
		return "", "", false
	}
	if strings.EqualFold(kind, "whitelist") {
		return "whitelist", "cbpolicyd_whitelist:" + pat, true
	}
	if strings.EqualFold(kind, "blacklist") {
		msg := "cbpolicyd_blacklist:" + pat
		if strings.TrimSpace(note) != "" {
			msg += " (" + note + ")"
		}
		return "blacklist", msg, true
	}
	return "", "", false
}

// CheckPolicyAccessLists checks cbpolicyd/control-plane blacklist & whitelist entries.
func CheckPolicyAccessLists(ctx context.Context, db *store.Store, req PolicyRequest) (verdict string, reason string) {
	if db == nil {
		return "", ""
	}
	rows, err := db.Query(ctx, `SELECT list_kind, pattern, note FROM blacklist_whitelist_entries ORDER BY list_kind DESC`)
	if err != nil {
		return "", ""
	}
	defer func() { _ = rows.Close() }()

	sender := NormalizeEmailAddress(req.Sender)
	rcpt := NormalizeEmailAddress(req.Recipient)
	ip := strings.TrimSpace(req.ClientAddress)

	for rows.Next() {
		var kind, pat, note string
		if sErr := rows.Scan(&kind, &pat, &note); sErr != nil {
			continue
		}
		if v, r, matched := evaluateAccessEntry(kind, pat, note, ip, sender, rcpt); matched {
			return v, r
		}
	}
	_ = rows.Err()
	return "", ""
}

// CheckAndIncrementQuota enforces cbpolicyd rolling-window message & byte volume accounting.
func CheckAndIncrementQuota(
	ctx context.Context,
	db *store.Store,
	scopeKey string,
	msgBytes int64,
	cfg PolicySettings,
	now time.Time,
) (exceeded bool, curMsgs int, curBytes int64, reason string, err error) {
	if !cfg.AccountingEnabled || db == nil || strings.TrimSpace(scopeKey) == "" {
		return false, 0, 0, "", nil
	}
	maxMsgs := cfg.MaxMsgsPerWindow
	maxBytes := cfg.MaxBytesPerWindow

	// Check optional per-scope throttle_policies override cleanly
	var overrideMsgsPerHour int
	var enabled bool
	if tErr := db.QueryRow(ctx,
		`SELECT msgs_per_hour, enabled FROM throttle_policies WHERE scope_addr = ? LIMIT 1`,
		strings.ToLower(strings.TrimSpace(scopeKey)),
	).Scan(&overrideMsgsPerHour, &enabled); tErr == nil && enabled && overrideMsgsPerHour > 0 {
		maxMsgs = overrideMsgsPerHour
	}

	window := time.Duration(cfg.WindowSeconds) * time.Second
	var winStart time.Time
	var msgCount int
	var bytesTotal int64

	scanErr := db.QueryRow(ctx,
		`SELECT window_start, msg_count, bytes_total FROM policyd_accounting WHERE scope_key = ?`,
		scopeKey,
	).Scan(&winStart, &msgCount, &bytesTotal)

	if scanErr == sql.ErrNoRows || (scanErr == nil && now.Sub(winStart) >= window) {
		msgCount = 1
		bytesTotal = max(msgBytes, 0)
		_, err = db.Exec(ctx,
			`INSERT INTO policyd_accounting (scope_key, window_start, msg_count, bytes_total, updated_at)
			 VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT(scope_key) DO UPDATE SET
				window_start = excluded.window_start,
				msg_count = excluded.msg_count,
				bytes_total = excluded.bytes_total,
				updated_at = excluded.updated_at`,
			scopeKey, now.UTC(), msgCount, bytesTotal, now.UTC(),
		)
		return false, msgCount, bytesTotal, "", err
	}
	if scanErr != nil {
		return false, 0, 0, "", scanErr
	}

	nextMsgs := msgCount + 1
	nextBytes := bytesTotal + max(msgBytes, 0)
	if nextMsgs > maxMsgs {
		return true, msgCount, bytesTotal, fmt.Sprintf("message quota exceeded (%d/%d per %ds)", msgCount, maxMsgs, cfg.WindowSeconds), nil
	}
	if nextBytes > maxBytes {
		return true, msgCount, bytesTotal, fmt.Sprintf("byte quota exceeded (%d/%d bytes per %ds)", bytesTotal, maxBytes, cfg.WindowSeconds), nil
	}

	_, err = db.Exec(ctx,
		`UPDATE policyd_accounting SET msg_count = ?, bytes_total = ?, updated_at = ? WHERE scope_key = ?`,
		nextMsgs, nextBytes, now.UTC(), scopeKey,
	)
	return false, nextMsgs, nextBytes, "", err
}

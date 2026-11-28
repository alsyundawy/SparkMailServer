/*
 * threading.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"context"
	"database/sql"
	"slices"
	"strings"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

// NormalizeSubject strips localized Reply/Forward prefixes (`Re:`, `Fwd:`, `Balas:`, `Teruskan:`).
func NormalizeSubject(subj string) string {
	s := strings.TrimSpace(subj)
	for {
		lower := strings.ToLower(s)
		trimmed := false
		for _, p := range []string{"re:", "fwd:", "fw:", "balas:", "bl:", "tr:"} {
			if strings.HasPrefix(lower, p) {
				s = strings.TrimSpace(s[len(p):])
				trimmed = true
				break
			}
		}
		if !trimmed {
			break
		}
	}
	return s
}

// ResolveThreadID groups messages deterministically via References/In-Reply-To headers or normalized subject.
func ResolveThreadID(ctx context.Context, db *store.Store, accountID, inReplyTo string, references []string, subject string) string {
	candidates := append([]string(nil), references...)
	if inReplyTo != "" {
		candidates = append(candidates, inReplyTo)
	}
	for _, rawRef := range slices.Backward(candidates) {
		ref := strings.Trim(strings.TrimSpace(rawRef), "<>")
		if ref == "" {
			continue
		}
		var threadID string
		err := db.QueryRow(ctx,
			`SELECT thread_id FROM messages WHERE account_id = ? AND rfc_message_id = ? LIMIT 1`,
			accountID, ref,
		).Scan(&threadID)
		if err == nil && threadID != "" {
			return threadID
		}
	}

	norm := NormalizeSubject(subject)
	if norm != "" {
		var threadID string
		err := db.QueryRow(ctx,
			`SELECT id FROM threads WHERE account_id = ? AND subject_normalized = ? ORDER BY last_message_at DESC LIMIT 1`,
			accountID, norm,
		).Scan(&threadID)
		if err == nil && threadID != "" {
			return threadID
		}
		if err != sql.ErrNoRows {
			return ""
		}
	}
	return ""
}

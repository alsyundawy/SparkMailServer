/*
 * hsm_worker.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"context"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

// MigrateColdMessagesToTier transitions older hot messages into cold storage tier metadata cleanly (SMS-503).
func MigrateColdMessagesToTier(ctx context.Context, db *store.Store, olderThanDays int, targetTier string) (int64, error) {
	if olderThanDays <= 0 {
		olderThanDays = 365
	}
	if targetTier == "" {
		targetTier = "cold_s3"
	}
	cutoff := time.Now().UTC().Add(-time.Duration(olderThanDays) * 24 * time.Hour)
	res, err := db.Exec(ctx,
		`UPDATE messages SET storage_tier = ? WHERE storage_tier = 'hot' AND received_at < ?`,
		targetTier, cutoff,
	)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

type retentionTarget struct {
	ID   string
	Days int
}

func loadRetentionTargets(ctx context.Context, db *store.Store) ([]retentionTarget, error) {
	rows, err := db.Query(ctx,
		`SELECT mb.id, mb.retention_days
		 FROM mailboxes mb
		 JOIN accounts a ON a.id = mb.account_id
		 WHERE mb.retention_days > 0 AND a.litigation_hold = ?`,
		false,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var targets []retentionTarget
	for rows.Next() {
		var t retentionTarget
		if err := rows.Scan(&t.ID, &t.Days); err != nil {
			return nil, err
		}
		targets = append(targets, t)
	}
	return targets, rows.Err()
}

// EnforceFolderRetention purges messages past folder retention_days ONLY when account litigation_hold = FALSE.
func EnforceFolderRetention(ctx context.Context, db *store.Store, now time.Time) (int64, error) {
	targets, err := loadRetentionTargets(ctx, db)
	if err != nil {
		return 0, err
	}

	var deleted int64
	for _, t := range targets {
		cutoff := now.UTC().Add(-time.Duration(t.Days) * 24 * time.Hour)
		res, dErr := db.Exec(ctx,
			`DELETE FROM messages WHERE mailbox_id = ? AND received_at < ?
			 AND account_id IN (SELECT id FROM accounts WHERE litigation_hold = ?)`,
			t.ID, cutoff, false,
		)
		if dErr != nil {
			return deleted, dErr
		}
		n, _ := res.RowsAffected()
		deleted += n
	}
	return deleted, nil
}

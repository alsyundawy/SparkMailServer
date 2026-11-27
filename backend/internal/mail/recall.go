/*
 * recall.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"context"
	"fmt"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

// RecallInternalUnreadMessage retracts unread internal organization messages within the recall window (`SMS-705`).
func RecallInternalUnreadMessage(ctx context.Context, db *store.Store, senderAccountID, rfcMessageID string, maxWindow time.Duration) (int64, error) {
	if maxWindow <= 0 {
		maxWindow = 15 * time.Minute
	}
	var sentAt time.Time
	err := db.QueryRow(ctx,
		`SELECT received_at FROM messages WHERE account_id = ? AND rfc_message_id = ? LIMIT 1`,
		senderAccountID, rfcMessageID,
	).Scan(&sentAt)
	if err != nil {
		return 0, fmt.Errorf("sender message not eligible for recall: %w", err)
	}
	if time.Since(sentAt) > maxWindow {
		return 0, fmt.Errorf("recall window (%v) expired", maxWindow)
	}
	res, err := db.Exec(ctx,
		`DELETE FROM messages WHERE rfc_message_id = ? AND account_id != ? AND is_seen = ?`,
		rfcMessageID, senderAccountID, false,
	)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

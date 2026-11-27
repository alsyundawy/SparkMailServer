/*
 * presence_hub.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package collab

import (
	"context"
	"time"

	"github.com/google/uuid"
)

type PresencePeer struct {
	AccountID string    `json:"account_id"`
	Email     string    `json:"email"`
	Activity  string    `json:"activity"`
	ExpiresAt time.Time `json:"expires_at"`
}

func (s *Service) TouchPresence(ctx context.Context, sharedInboxID, threadID, accountID, activity string) error {
	if activity != "typing" {
		activity = "viewing"
	}
	now := time.Now().UTC()
	exp := now.Add(30 * time.Second)
	_, err := s.DB.Exec(ctx,
		`INSERT INTO presence_indicators (id, shared_inbox_id, thread_id, account_id, activity, expires_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(thread_id, account_id) DO UPDATE SET
			activity = excluded.activity, expires_at = excluded.expires_at, updated_at = excluded.updated_at`,
		uuid.NewString(), sharedInboxID, threadID, accountID, activity, exp, now,
	)
	return err
}

func (s *Service) ListActivePresence(ctx context.Context, threadID string, now time.Time) ([]PresencePeer, error) {
	rows, err := s.DB.Query(ctx,
		`SELECT p.account_id, a.email, p.activity, p.expires_at
		 FROM presence_indicators p
		 JOIN accounts a ON a.id = p.account_id
		 WHERE p.thread_id = ? AND p.expires_at > ?`,
		threadID, now.UTC(),
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var peers []PresencePeer
	for rows.Next() {
		var peer PresencePeer
		if err := rows.Scan(&peer.AccountID, &peer.Email, &peer.Activity, &peer.ExpiresAt); err != nil {
			return nil, err
		}
		peers = append(peers, peer)
	}
	return peers, rows.Err()
}

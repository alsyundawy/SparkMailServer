/*
 * quarantine.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"context"
	"encoding/json"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
	"github.com/google/uuid"
)

type QuarantineRecord struct {
	ID        string    `json:"id"`
	QID       string    `json:"qid"`
	Sender    string    `json:"sender"`
	Recipient string    `json:"recipient"`
	Subject   string    `json:"subject"`
	Score     float64   `json:"score"`
	Symbols   []string  `json:"symbols"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"created_at"`
}

// RecordQuarantineInput captures quarantined spool metadata safely without oversized parameter lists.
type RecordQuarantineInput struct {
	DomainID  string
	QID       string
	Sender    string
	Recipient string
	Subject   string
	Score     float64
	Symbols   []string
	SpoolPath string
}

func RecordQuarantineItem(ctx context.Context, db *store.Store, in RecordQuarantineInput) error {
	symJSON, _ := json.Marshal(in.Symbols)
	var domVal any
	if in.DomainID != "" {
		domVal = in.DomainID
	}
	_, err := db.Exec(ctx,
		`INSERT INTO quarantine_items (id, domain_id, qid, sender, recipient, subject, score, symbols_json, spool_path, status)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'quarantined')
		 ON CONFLICT(qid) DO UPDATE SET status = 'quarantined', score = excluded.score`,
		uuid.NewString(), domVal, in.QID, in.Sender, in.Recipient, in.Subject, in.Score, string(symJSON), in.SpoolPath,
	)
	return err
}

func ListQuarantineItems(ctx context.Context, db *store.Store, domainID string, limit int) ([]QuarantineRecord, error) {
	if limit <= 0 || limit > 250 {
		limit = 50
	}
	query := `SELECT id, qid, sender, recipient, subject, score, symbols_json, status, created_at
		FROM quarantine_items WHERE (? = '' OR domain_id = ?) ORDER BY created_at DESC LIMIT ?`
	rows, err := db.Query(ctx, query, domainID, domainID, limit)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var out []QuarantineRecord
	for rows.Next() {
		var rec QuarantineRecord
		var symJSON string
		if err := rows.Scan(&rec.ID, &rec.QID, &rec.Sender, &rec.Recipient, &rec.Subject, &rec.Score, &symJSON, &rec.Status, &rec.CreatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal([]byte(symJSON), &rec.Symbols)
		out = append(out, rec)
	}
	return out, rows.Err()
}

func UpdateQuarantineStatus(ctx context.Context, db *store.Store, qid, newStatus string) error {
	_, err := db.Exec(ctx, `UPDATE quarantine_items SET status = ? WHERE qid = ?`, newStatus, qid)
	return err
}

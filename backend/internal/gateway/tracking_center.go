/*
 * tracking_center.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"context"
	"regexp"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
	"github.com/google/uuid"
)

type TrackingEvent struct {
	ID        string    `json:"id"`
	QueueID   string    `json:"queue_id"`
	Sender    string    `json:"sender"`
	Recipient string    `json:"recipient"`
	Status    string    `json:"status"`
	RelayHost string    `json:"relay_host"`
	DSNCode   string    `json:"dsn_code"`
	Detail    string    `json:"detail"`
	CreatedAt time.Time `json:"created_at"`
}

var (
	postfixQIDLineRegex = regexp.MustCompile(`\bpostfix/(?:smtp|qmgr|lmtp|cleanup)\[\d+\]:\s+([A-Z0-9]{6,20}):\s+(.*)`)
	kvExtractRegex      = regexp.MustCompile(`(from|to|status|dsn|relay)=<?([^>,\s]+)>?`)
)

// ParsePostfixLogLine extracts structured delivery tracking telemetry cleanly from a Postfix log line.
func ParsePostfixLogLine(line string) (TrackingEvent, bool) {
	m := postfixQIDLineRegex.FindStringSubmatch(line)
	if len(m) < 3 {
		return TrackingEvent{}, false
	}
	ev := TrackingEvent{
		ID:        uuid.NewString(),
		QueueID:   m[1],
		Detail:    strings.TrimSpace(m[2]),
		CreatedAt: time.Now().UTC(),
	}
	for _, kv := range kvExtractRegex.FindAllStringSubmatch(m[2], -1) {
		switch kv[1] {
		case "from":
			ev.Sender = strings.ToLower(kv[2])
		case "to":
			ev.Recipient = strings.ToLower(kv[2])
		case "status":
			ev.Status = strings.ToLower(kv[2])
		case "dsn":
			ev.DSNCode = kv[2]
		case "relay":
			ev.RelayHost = kv[2]
		}
	}
	if ev.Status == "" {
		return ev, false
	}
	return ev, true
}

func RecordTrackingEvent(ctx context.Context, db *store.Store, domainID string, ev TrackingEvent) error {
	if ev.ID == "" {
		ev.ID = uuid.NewString()
	}
	if ev.CreatedAt.IsZero() {
		ev.CreatedAt = time.Now().UTC()
	}
	var domVal any
	if domainID != "" {
		domVal = domainID
	}
	_, err := db.Exec(ctx,
		`INSERT INTO mail_tracking_events (id, domain_id, queue_id, sender, recipient, status, relay_host, dsn_code, detail, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		ev.ID, domVal, ev.QueueID, ev.Sender, ev.Recipient, ev.Status, ev.RelayHost, ev.DSNCode, ev.Detail, ev.CreatedAt,
	)
	return err
}

func SearchTrackingEvents(ctx context.Context, db *store.Store, query string, statusFilter string, limit int) ([]TrackingEvent, error) {
	if limit <= 0 || limit > 250 {
		limit = 50
	}
	pat := "%" + strings.ToLower(strings.TrimSpace(query)) + "%"
	stFilter := strings.ToLower(strings.TrimSpace(statusFilter))

	rows, err := db.Query(ctx,
		`SELECT id, queue_id, sender, recipient, status, relay_host, dsn_code, detail, created_at
		 FROM mail_tracking_events
		 WHERE (? = '' OR status = ?)
		   AND (? = '%%' OR lower(sender) LIKE ? OR lower(recipient) LIKE ? OR lower(queue_id) LIKE ?)
		 ORDER BY created_at DESC LIMIT ?`,
		stFilter, stFilter, pat, pat, pat, pat, limit,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var out []TrackingEvent
	for rows.Next() {
		var e TrackingEvent
		if err := rows.Scan(&e.ID, &e.QueueID, &e.Sender, &e.Recipient, &e.Status, &e.RelayHost, &e.DSNCode, &e.Detail, &e.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

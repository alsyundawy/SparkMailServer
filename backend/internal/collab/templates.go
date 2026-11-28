/*
 * templates.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package collab

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

// RenderSafeCannedTemplate substitutes strictly allowlisted placeholders (`{{customer_name}}`, `{{ticket_id}}`, `{{agent_name}}`)
// WITHOUT invoking Go html/text templates, preventing Server-Side Template Injection (`{{.Secret}}`) (CWE-94).
func RenderSafeCannedTemplate(tpl string, vars map[string]string) string {
	allowedKeys := []string{"customer_name", "ticket_id", "agent_name", "company_name"}
	out := tpl
	for _, k := range allowedKeys {
		if val, ok := vars[k]; ok {
			out = strings.ReplaceAll(out, "{{"+k+"}}", val)
		}
	}
	return out
}

type SharedDraft struct {
	ID           string   `json:"id"`
	SharedInbox  string   `json:"shared_inbox_id"`
	ThreadID     string   `json:"thread_id"`
	AuthorID     string   `json:"author_id"`
	Subject      string   `json:"subject"`
	ToAddrs      []string `json:"to_addrs"`
	BodyHTML     string   `json:"body_html"`
	Version      int      `json:"version"`
	ReviewStatus string   `json:"review_status"`
}

func (s *Service) UpsertSharedDraftOptimistic(ctx context.Context, draft SharedDraft, expectedVersion int) (*SharedDraft, error) {
	if draft.ID == "" {
		draft.ID = uuid.NewString()
	}
	if draft.ReviewStatus == "" {
		draft.ReviewStatus = "draft"
	}
	toJSON, _ := json.Marshal(draft.ToAddrs)
	now := time.Now().UTC()

	var curVer int
	err := s.DB.QueryRow(ctx, `SELECT version FROM shared_drafts WHERE id = ?`, draft.ID).Scan(&curVer)
	if errors.Is(err, sql.ErrNoRows) {
		draft.Version = 1
		_, err = s.DB.Exec(ctx,
			`INSERT INTO shared_drafts (id, shared_inbox_id, thread_id, author_id, subject, to_addrs_json, body_html, version, review_status, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
			draft.ID, draft.SharedInbox, draft.ThreadID, draft.AuthorID, draft.Subject, string(toJSON), draft.BodyHTML, draft.ReviewStatus, now,
		)
		return &draft, err
	}
	if err != nil {
		return nil, err
	}
	if expectedVersion > 0 && curVer != expectedVersion {
		return nil, fmt.Errorf("optimistic lock conflict on shared draft %s (current=%d expected=%d)", draft.ID, curVer, expectedVersion)
	}
	draft.Version = curVer + 1
	_, err = s.DB.Exec(ctx,
		`UPDATE shared_drafts SET subject = ?, to_addrs_json = ?, body_html = ?, version = ?, review_status = ?, updated_at = ?
		 WHERE id = ? AND version = ?`,
		draft.Subject, string(toJSON), draft.BodyHTML, draft.Version, draft.ReviewStatus, now, draft.ID, curVer,
	)
	return &draft, err
}

type SLAMetrics struct {
	SharedInboxID     string `json:"shared_inbox_id"`
	TotalThreads      int    `json:"total_threads"`
	ResolvedThreads   int    `json:"resolved_threads"`
	OpenThreads       int    `json:"open_threads"`
	UnassignedThreads int    `json:"unassigned_threads"`
}

func (s *Service) ComputeSLAMetrics(ctx context.Context, sharedInboxID string) (*SLAMetrics, error) {
	rows, err := s.DB.Query(ctx, `SELECT state FROM assignments WHERE shared_inbox_id = ?`, sharedInboxID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	m := &SLAMetrics{SharedInboxID: sharedInboxID}
	for rows.Next() {
		var st string
		if err := rows.Scan(&st); err != nil {
			return nil, err
		}
		m.TotalThreads++
		switch st {
		case "resolved", "closed":
			m.ResolvedThreads++
		case "unassigned":
			m.UnassignedThreads++
		default:
			m.OpenThreads++
		}
	}
	return m, rows.Err()
}

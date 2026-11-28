/*
 * comments.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package collab

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

type InternalComment struct {
	ID        string    `json:"id"`
	ThreadID  string    `json:"thread_id"`
	AuthorID  string    `json:"author_id"`
	Body      string    `json:"body"`
	Mentions  []string  `json:"mentions"`
	CreatedAt time.Time `json:"created_at"`
}

func (s *Service) AddInternalComment(ctx context.Context, sharedInboxID, threadID, authorID, body string, mentions []string) (*InternalComment, error) {
	if strings.TrimSpace(body) == "" {
		return nil, errors.New("comment body cannot be empty")
	}
	mJSON, _ := json.Marshal(mentions)
	c := &InternalComment{
		ID:        uuid.NewString(),
		ThreadID:  threadID,
		AuthorID:  authorID,
		Body:      body,
		Mentions:  mentions,
		CreatedAt: time.Now().UTC(),
	}
	_, err := s.DB.Exec(ctx,
		`INSERT INTO internal_comments (id, shared_inbox_id, thread_id, author_id, body, mentions_json, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		c.ID, sharedInboxID, threadID, authorID, c.Body, string(mJSON), c.CreatedAt,
	)
	return c, err
}

func (s *Service) ListInternalComments(ctx context.Context, threadID string) ([]InternalComment, error) {
	rows, err := s.DB.Query(ctx,
		`SELECT id, thread_id, author_id, body, mentions_json, created_at
		 FROM internal_comments WHERE thread_id = ? ORDER BY created_at ASC`,
		threadID,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []InternalComment
	for rows.Next() {
		var c InternalComment
		var mJSON string
		if err := rows.Scan(&c.ID, &c.ThreadID, &c.AuthorID, &c.Body, &mJSON, &c.CreatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal([]byte(mJSON), &c.Mentions)
		out = append(out, c)
	}
	return out, rows.Err()
}

// BuildOutboundReplyMIME formats external SMTP reply payload STRICTLY from draft/subject without querying `internal_comments`.
func BuildOutboundReplyMIME(fromAddr, toAddr, subject, bodyText string) string {
	clean := func(s string) string { return strings.NewReplacer("\r", "", "\n", "").Replace(s) }
	return fmt.Sprintf("From: %s\r\nTo: %s\r\nSubject: %s\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n%s\r\n",
		clean(fromAddr), clean(toAddr), clean(subject), bodyText)
}

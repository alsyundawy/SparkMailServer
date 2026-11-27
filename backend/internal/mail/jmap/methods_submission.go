/*
 * methods_submission.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package jmap

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/mail"
	"github.com/google/uuid"
)

func (s *Server) emailSubmissionSet(ctx context.Context, accountID, senderEmail string, rawArgs json.RawMessage) (map[string]any, error) {
	var args struct {
		Create map[string]struct {
			EmailID  string `json:"emailId"`
			Envelope struct {
				MailFrom struct {
					Email string `json:"email"`
				} `json:"mailFrom"`
				RcptTo []struct {
					Email string `json:"email"`
				} `json:"rcptTo"`
			} `json:"envelope"`
		} `json:"create"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil {
		return nil, err
	}

	created := make(map[string]any)
	notCreated := make(map[string]any)

	for clientID, sub := range args.Create {
		fromAddr := sub.Envelope.MailFrom.Email
		if fromAddr == "" {
			fromAddr = senderEmail
		}
		var rcpts []string
		for _, r := range sub.Envelope.RcptTo {
			rcpts = append(rcpts, r.Email)
		}
		if err := mail.ValidateOutboundSubmission(fromAddr, rcpts, "JMAP Submission"); err != nil {
			notCreated[clientID] = map[string]string{"type": "invalidEmail", "description": err.Error()}
			continue
		}
		subID := uuid.NewString()
		// Record tracking queued event cleanly for Postfix handoff visibility
		_, _ = s.DB.Exec(ctx,
			`INSERT INTO mail_tracking_events (id, queue_id, sender, recipient, status, detail, created_at)
			 VALUES (?, ?, ?, ?, 'queued', 'Submitted via JMAP RFC 8621', ?)`,
			uuid.NewString(), subID[:12], fromAddr, rcpts[0], time.Now().UTC(),
		)
		created[clientID] = map[string]any{
			"id":         subID,
			"sendAt":     time.Now().UTC().Format(time.RFC3339),
			"undoStatus": "final",
		}
	}

	state := s.PushHub.BumpState(accountID, "EmailSubmission")
	return map[string]any{
		"accountId":  accountID,
		"newState":   state,
		"created":    created,
		"notCreated": notCreated,
	}, nil
}

// IdentityGet returns sender identities configured for accountID.
func (s *Server) IdentityGet(ctx context.Context, accountID string) ([]map[string]any, error) {
	rows, err := s.DB.Query(ctx,
		`SELECT id, display_name, from_email, reply_to, is_default FROM account_identities WHERE account_id = ?`,
		accountID,
	)
	if err != nil {
		return nil, fmt.Errorf("identity lookup failed: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []map[string]any
	for rows.Next() {
		var id, name, email, replyTo string
		var def bool
		if err := rows.Scan(&id, &name, &email, &replyTo, &def); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{
			"id":        id,
			"name":      name,
			"email":     email,
			"replyTo":   replyTo,
			"isDefault": def,
		})
	}
	return out, rows.Err()
}

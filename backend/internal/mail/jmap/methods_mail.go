/*
 * methods_mail.go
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
	"strings"
	"time"
)

func (s *Server) mailboxGet(ctx context.Context, accountID string, _ json.RawMessage) (map[string]any, error) {
	rows, err := s.DB.Query(ctx,
		`SELECT id, name, role, parent_id, uid_validity, next_uid FROM mailboxes WHERE account_id = ? ORDER BY name ASC`,
		accountID,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var list []map[string]any
	for rows.Next() {
		var id, name, role, parent string
		var uidVal, nextUID int64
		if err := rows.Scan(&id, &name, &role, &parent, &uidVal, &nextUID); err != nil {
			return nil, err
		}
		list = append(list, map[string]any{
			"id":          id,
			"name":        name,
			"role":        role,
			"parentId":    parent,
			"totalEmails": nextUID - 1,
		})
	}
	return map[string]any{
		"accountId": accountID,
		"state":     s.PushHub.CurrentState(accountID),
		"list":      list,
		"notFound":  []string{},
	}, rows.Err()
}

func (s *Server) threadGet(ctx context.Context, accountID string, rawArgs json.RawMessage) (map[string]any, error) {
	var args struct {
		IDs []string `json:"ids"`
	}
	_ = json.Unmarshal(rawArgs, &args)

	rows, err := s.DB.Query(ctx,
		`SELECT id, subject_normalized, last_message_at, message_count, unread_count
		 FROM threads WHERE account_id = ? ORDER BY last_message_at DESC LIMIT 100`,
		accountID,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	filterSet := make(map[string]bool, len(args.IDs))
	for _, id := range args.IDs {
		filterSet[id] = true
	}

	var list []map[string]any
	for rows.Next() {
		var id, subj string
		var lastAt time.Time
		var msgCount, unread int
		if err := rows.Scan(&id, &subj, &lastAt, &msgCount, &unread); err != nil {
			return nil, err
		}
		if len(filterSet) > 0 && !filterSet[id] {
			continue
		}
		list = append(list, map[string]any{
			"id":            id,
			"subject":       subj,
			"lastMessageAt": lastAt.UTC().Format(time.RFC3339),
			"messageCount":  msgCount,
			"unreadCount":   unread,
		})
	}
	return map[string]any{
		"accountId": accountID,
		"state":     s.PushHub.CurrentState(accountID),
		"list":      list,
		"notFound":  []string{},
	}, rows.Err()
}

func (s *Server) emailQuery(ctx context.Context, accountID string, rawArgs json.RawMessage) (map[string]any, error) {
	var args struct {
		Filter struct {
			InMailbox string `json:"inMailbox"`
			Text      string `json:"text"`
		} `json:"filter"`
		Limit int `json:"limit"`
	}
	_ = json.Unmarshal(rawArgs, &args)
	if args.Limit <= 0 || args.Limit > 250 {
		args.Limit = 50
	}

	clauses := []string{"account_id = ?"}
	qArgs := []any{accountID}
	if args.Filter.InMailbox != "" {
		clauses = append(clauses, "mailbox_id = ?")
		qArgs = append(qArgs, args.Filter.InMailbox)
	}
	if strings.TrimSpace(args.Filter.Text) != "" {
		clauses = append(clauses, "(lower(subject) LIKE ? OR lower(from_addr) LIKE ?)")
		pat := "%" + strings.ToLower(strings.TrimSpace(args.Filter.Text)) + "%"
		qArgs = append(qArgs, pat, pat)
	}

	query := fmt.Sprintf(`SELECT id FROM messages WHERE %s ORDER BY received_at DESC LIMIT %d`,
		strings.Join(clauses, " AND "), args.Limit)
	rows, err := s.DB.Query(ctx, query, qArgs...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return map[string]any{
		"accountId":           accountID,
		"queryState":          s.PushHub.CurrentState(accountID),
		"canCalculateChanges": false,
		"position":            0,
		"ids":                 ids,
	}, rows.Err()
}

func (s *Server) emailGet(ctx context.Context, accountID string, rawArgs json.RawMessage) (map[string]any, error) {
	var args struct {
		IDs []string `json:"ids"`
	}
	_ = json.Unmarshal(rawArgs, &args)

	rows, err := s.DB.Query(ctx,
		`SELECT id, mailbox_id, thread_id, from_addr, to_addrs_json, subject, snippet, size_bytes, is_seen, is_flagged, received_at
		 FROM messages WHERE account_id = ? ORDER BY received_at DESC LIMIT 100`,
		accountID,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	wanted := make(map[string]bool, len(args.IDs))
	for _, id := range args.IDs {
		wanted[id] = true
	}

	var list []map[string]any
	for rows.Next() {
		var id, mboxID, threadID, fromAddr, toJSON, subject, snippet string
		var sizeBytes int64
		var isSeen, isFlagged bool
		var recvAt time.Time
		if err := rows.Scan(&id, &mboxID, &threadID, &fromAddr, &toJSON, &subject, &snippet, &sizeBytes, &isSeen, &isFlagged, &recvAt); err != nil {
			return nil, err
		}
		if len(wanted) > 0 && !wanted[id] {
			continue
		}
		var toAddrs []string
		_ = json.Unmarshal([]byte(toJSON), &toAddrs)
		keywords := map[string]bool{}
		if isSeen {
			keywords["$seen"] = true
		}
		if isFlagged {
			keywords["$flagged"] = true
		}
		list = append(list, map[string]any{
			"id":         id,
			"mailboxIds": map[string]bool{mboxID: true},
			"threadId":   threadID,
			"from":       []map[string]string{{"email": fromAddr}},
			"to":         toAddrs,
			"subject":    subject,
			"preview":    snippet,
			"size":       sizeBytes,
			"keywords":   keywords,
			"receivedAt": recvAt.UTC().Format(time.RFC3339),
		})
	}
	return map[string]any{
		"accountId": accountID,
		"state":     s.PushHub.CurrentState(accountID),
		"list":      list,
		"notFound":  []string{},
	}, rows.Err()
}

func (s *Server) emailSet(ctx context.Context, accountID string, rawArgs json.RawMessage) (map[string]any, error) {
	var args struct {
		Update  map[string]map[string]any `json:"update"`
		Destroy []string                  `json:"destroy"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil {
		return nil, err
	}

	updated := make(map[string]any)
	for msgID, patch := range args.Update {
		if kwRaw, ok := patch["keywords"].(map[string]any); ok {
			seen, _ := kwRaw["$seen"].(bool)
			flagged, _ := kwRaw["$flagged"].(bool)
			if _, err := s.DB.Exec(ctx,
				`UPDATE messages SET is_seen = ?, is_flagged = ? WHERE id = ? AND account_id = ?`,
				seen, flagged, msgID, accountID,
			); err != nil {
				return nil, err
			}
			updated[msgID] = nil
		}
	}

	var destroyed []string
	for _, msgID := range args.Destroy {
		if _, err := s.DB.Exec(ctx, `DELETE FROM messages WHERE id = ? AND account_id = ?`, msgID, accountID); err == nil {
			destroyed = append(destroyed, msgID)
		}
	}

	newState := s.PushHub.BumpState(accountID, "Email")
	return map[string]any{
		"accountId": accountID,
		"oldState":  newState,
		"newState":  newState,
		"updated":   updated,
		"destroyed": destroyed,
	}, nil
}

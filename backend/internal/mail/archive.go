/*
 * archive.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"archive/zip"
	"bytes"
	"context"
	"fmt"
	"strings"
	"time"

	"mail-hostname/backend/internal/web/store"
)

type EDiscoveryMatch struct {
	MessageID  string    `json:"message_id"`
	AccountID  string    `json:"account_id"`
	FromAddr   string    `json:"from_addr"`
	Subject    string    `json:"subject"`
	Snippet    string    `json:"snippet"`
	BlobSHA256 string    `json:"blob_sha256"`
	ReceivedAt time.Time `json:"received_at"`
}

// SearchEDiscovery queries across archived/retained messages for compliance officers (Auditor / Global Admin).
func SearchEDiscovery(ctx context.Context, db *store.Store, domainID, queryText string, limit int) ([]EDiscoveryMatch, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	pat := "%" + strings.ToLower(strings.TrimSpace(queryText)) + "%"
	sqlStr := fmt.Sprintf(`SELECT m.id, m.account_id, m.from_addr, m.subject, m.snippet, m.blob_sha256, m.received_at
		FROM messages m
		JOIN accounts a ON a.id = m.account_id
		WHERE (? = '' OR a.domain_id = ?)
		  AND (lower(m.subject) LIKE ? OR lower(m.body_text) LIKE ? OR lower(m.from_addr) LIKE ?)
		ORDER BY m.received_at DESC LIMIT %d`, limit)

	rows, err := db.Query(ctx, sqlStr, domainID, domainID, pat, pat, pat)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var matches []EDiscoveryMatch
	for rows.Next() {
		var m EDiscoveryMatch
		if err := rows.Scan(&m.MessageID, &m.AccountID, &m.FromAddr, &m.Subject, &m.Snippet, &m.BlobSHA256, &m.ReceivedAt); err != nil {
			return nil, err
		}
		matches = append(matches, m)
	}
	return matches, rows.Err()
}

// ExportMessagesZIP packages selected messages cleanly into an encrypted-transport-ready ZIP bundle.
func ExportMessagesZIP(items []EDiscoveryMatch) ([]byte, error) {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for i, item := range items {
		name := fmt.Sprintf("msg_%04d_%s.eml", i+1, item.MessageID)
		w, err := zw.Create(name)
		if err != nil {
			_ = zw.Close()
			return nil, err
		}
		eml := fmt.Sprintf("From: %s\r\nSubject: %s\r\nDate: %s\r\nX-SparkMail-Blob: %s\r\n\r\n%s\r\n",
			stripHeaderCRLF(item.FromAddr), stripHeaderCRLF(item.Subject), item.ReceivedAt.Format(time.RFC1123Z), stripHeaderCRLF(item.BlobSHA256), item.Snippet)
		if _, err := w.Write([]byte(eml)); err != nil {
			_ = zw.Close()
			return nil, err
		}
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func stripHeaderCRLF(s string) string {
	return strings.Map(func(r rune) rune {
		if r == '\r' || r == '\n' {
			return ' '
		}
		return r
	}, s)
}

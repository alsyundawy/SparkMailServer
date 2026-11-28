/*
 * indexer.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package search

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

type QueryAST struct {
	From          string
	To            string
	Tag           string
	HasAttachment *bool
	After         *time.Time
	Before        *time.Time
	Keywords      []string
}

type SearchHit struct {
	MessageID     string    `json:"message_id"`
	ThreadID      string    `json:"thread_id"`
	FromAddr      string    `json:"from_addr"`
	Subject       string    `json:"subject"`
	Snippet       string    `json:"snippet"`
	HasAttachment bool      `json:"has_attachment"`
	ReceivedAt    time.Time `json:"received_at"`
}

func applySearchTokenFilter(ast *QueryAST, tok string) bool {
	k, v, hasColon := strings.Cut(tok, ":")
	if !hasColon || v == "" {
		return false
	}
	val := strings.Trim(v, `"'`)
	switch strings.ToLower(k) {
	case "from":
		ast.From = strings.ToLower(val)
		return true
	case "to":
		ast.To = strings.ToLower(val)
		return true
	case "tag":
		ast.Tag = strings.ToLower(val)
		return true
	case "has":
		if strings.EqualFold(val, "attachment") || strings.EqualFold(val, "attachments") {
			t := true
			ast.HasAttachment = &t
			return true
		}
	case "after":
		if tm, err := time.Parse("2006-01-02", val); err == nil {
			ast.After = &tm
			return true
		}
	case "before":
		if tm, err := time.Parse("2006-01-02", val); err == nil {
			ast.Before = &tm
			return true
		}
	default:
		return false
	}
	return false
}

// ParseSearchQuery converts `from:alice to:bob has:attachment after:2026-01-01 invoice` into a structured AST.
func ParseSearchQuery(raw string) QueryAST {
	var ast QueryAST
	for tok := range strings.FieldsSeq(raw) {
		if applySearchTokenFilter(&ast, tok) {
			continue
		}
		cleanKW := strings.NewReplacer(`"`, "", `'`, "", `*`, "", `-`, " ").Replace(tok)
		if trimmed := strings.TrimSpace(cleanKW); trimmed != "" {
			ast.Keywords = append(ast.Keywords, trimmed)
		}
	}
	return ast
}

type Service struct {
	DB       *store.Store
	External ExternalSearchClient
}

func NewService(db *store.Store) *Service {
	return &Service{DB: db}
}

// IndexMessageInput captures normalized full-text message attributes cleanly.
type IndexMessageInput struct {
	MessageID   string
	AccountID   string
	FromAddr    string
	ToAddrsJSON string
	Subject     string
	BodyText    string
}

func (s *Service) IndexMessage(ctx context.Context, in IndexMessageInput) error {
	if s.DB.Dialect == store.DialectSQLite {
		_, err := s.DB.Exec(ctx,
			`INSERT INTO messages_fts (message_id, account_id, from_addr, to_addrs_json, subject, body_text)
			 VALUES (?, ?, ?, ?, ?, ?)`,
			in.MessageID, in.AccountID, in.FromAddr, in.ToAddrsJSON, in.Subject, in.BodyText,
		)
		return err
	}
	return nil // PostgreSQL maintains STORED TSVECTOR search_tsv automatically via generated column
}

// SearchMessages executes fast indexed mail search across PostgreSQL GIN TSVECTOR or SQLite FTS5.
func (s *Service) SearchMessages(ctx context.Context, accountID, rawQuery string, limit int) ([]SearchHit, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	ast := ParseSearchQuery(rawQuery)

	if s.DB.Dialect == store.DialectPostgres {
		query, args := BuildPostgresSearchSQL(accountID, ast, limit)
		return s.scanSearchRows(ctx, query, args...)
	}

	var clauses []string
	var args []any

	if len(ast.Keywords) > 0 {
		ftsExpr := buildSQLiteFTSExpr(ast.Keywords)
		clauses = append(clauses, `m.id IN (SELECT message_id FROM messages_fts WHERE account_id = ? AND messages_fts MATCH ?)`)
		args = append(args, accountID, ftsExpr)
	} else {
		clauses = append(clauses, `m.account_id = ?`)
		args = append(args, accountID)
	}

	if ast.From != "" {
		clauses = append(clauses, `lower(m.from_addr) LIKE ?`)
		args = append(args, "%"+ast.From+"%")
	}
	if ast.To != "" {
		clauses = append(clauses, `lower(m.to_addrs_json) LIKE ?`)
		args = append(args, "%"+ast.To+"%")
	}
	if ast.HasAttachment != nil {
		clauses = append(clauses, `m.has_attachment = ?`)
		args = append(args, *ast.HasAttachment)
	}
	if ast.After != nil {
		clauses = append(clauses, `m.received_at >= ?`)
		args = append(args, ast.After.UTC())
	}
	if ast.Before != nil {
		clauses = append(clauses, `m.received_at <= ?`)
		args = append(args, ast.Before.UTC())
	}

	query := fmt.Sprintf(`SELECT m.id, m.thread_id, m.from_addr, m.subject, m.snippet, m.has_attachment, m.received_at
		FROM messages m WHERE %s ORDER BY m.received_at DESC LIMIT %d`,
		strings.Join(clauses, " AND "), limit)

	return s.scanSearchRows(ctx, query, args...)
}

func (s *Service) scanSearchRows(ctx context.Context, query string, args ...any) ([]SearchHit, error) {
	rows, err := s.DB.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var hits []SearchHit
	for rows.Next() {
		var h SearchHit
		if err := rows.Scan(&h.MessageID, &h.ThreadID, &h.FromAddr, &h.Subject, &h.Snippet, &h.HasAttachment, &h.ReceivedAt); err != nil {
			return nil, err
		}
		hits = append(hits, h)
	}
	return hits, rows.Err()
}

func buildSQLiteFTSExpr(keywords []string) string {
	terms := make([]string, 0, len(keywords))
	for _, kw := range keywords {
		escaped := strings.ReplaceAll(kw, `"`, "")
		if escaped != "" {
			terms = append(terms, `"`+escaped+`"*`)
		}
	}
	return strings.Join(terms, " AND ")
}

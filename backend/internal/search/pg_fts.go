/*
 * pg_fts.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package search

import (
	"fmt"
	"strings"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

// BuildPostgresSearchSQL compiles a GIN `search_tsv @@ plainto_tsquery('simple', ...)` statement with operator filters.
func BuildPostgresSearchSQL(accountID string, ast QueryAST, limit int) (string, []any) {
	clauses := []string{"m.account_id = ?"}
	args := []any{accountID}

	if len(ast.Keywords) > 0 {
		clauses = append(clauses, "m.search_tsv @@ plainto_tsquery('simple', ?)")
		args = append(args, strings.Join(ast.Keywords, " "))
	}
	if ast.From != "" {
		clauses = append(clauses, "lower(m.from_addr) LIKE ?")
		args = append(args, "%"+ast.From+"%")
	}
	if ast.To != "" {
		clauses = append(clauses, "lower(m.to_addrs_json) LIKE ?")
		args = append(args, "%"+ast.To+"%")
	}
	if ast.HasAttachment != nil {
		clauses = append(clauses, "m.has_attachment = ?")
		args = append(args, *ast.HasAttachment)
	}
	if ast.After != nil {
		clauses = append(clauses, "m.received_at >= ?")
		args = append(args, ast.After.UTC())
	}
	if ast.Before != nil {
		clauses = append(clauses, "m.received_at <= ?")
		args = append(args, ast.Before.UTC())
	}

	raw := fmt.Sprintf(`SELECT m.id, m.thread_id, m.from_addr, m.subject, m.snippet, m.has_attachment, m.received_at
		FROM messages m WHERE %s ORDER BY m.received_at DESC LIMIT %d`,
		strings.Join(clauses, " AND "), limit)

	return store.RebindQuery(store.DialectPostgres, raw), args
}

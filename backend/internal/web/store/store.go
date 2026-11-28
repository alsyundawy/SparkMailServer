/*
 * store.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

// Dialect selects PostgreSQL 17/18 (pgx/v5) or SQLite WAL (modernc.org/sqlite).
type Dialect string

const (
	DialectSQLite   Dialect = "sqlite"
	DialectPostgres Dialect = "postgres"
)

// Store provides dual-backend database access with SQL dialect placeholder rebinding.
type Store struct {
	DB      *sql.DB
	Dialect Dialect
	DSN     string
}

// Open opens either a PostgreSQL 17/18 pool (postgres:// / postgresql://) or an embedded SQLite WAL database.
func Open(ctx context.Context, dsn string) (*Store, error) {
	trimmed := strings.TrimSpace(dsn)
	if trimmed == "" {
		return nil, errors.New("database DSN cannot be empty")
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(lower, "postgres://") || strings.HasPrefix(lower, "postgresql://") {
		return openPostgres(ctx, trimmed)
	}
	return openSQLite(ctx, trimmed)
}

// Rebind converts '?' positional bind markers into '$1, $2, ...' when running against PostgreSQL, preserving string literals.
func (s *Store) Rebind(query string) string {
	return RebindQuery(s.Dialect, query)
}

// RebindQuery converts SQL '?' placeholders to PostgreSQL '$N' parameters safely outside single-quoted literals.
func RebindQuery(dialect Dialect, query string) string {
	if dialect != DialectPostgres {
		return query
	}
	var b strings.Builder
	b.Grow(len(query) + 16)
	argIdx := 1
	inSingleQuote := false
	for i := range len(query) {
		ch := query[i]
		if ch == '\'' {
			inSingleQuote = !inSingleQuote
			b.WriteByte(ch)
			continue
		}
		if ch == '?' && !inSingleQuote {
			fmt.Fprintf(&b, "$%d", argIdx)
			argIdx++
			continue
		}
		b.WriteByte(ch)
	}
	return b.String()
}

// Exec executes a dialect-rebound statement cleanly.
func (s *Store) Exec(ctx context.Context, query string, args ...any) (sql.Result, error) {
	return s.DB.ExecContext(ctx, s.Rebind(query), args...)
}

// Query runs a dialect-rebound SELECT returning multiple rows cleanly.
func (s *Store) Query(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	return s.DB.QueryContext(ctx, s.Rebind(query), args...)
}

// QueryRow runs a dialect-rebound single-row SELECT cleanly.
func (s *Store) QueryRow(ctx context.Context, query string, args ...any) *sql.Row {
	return s.DB.QueryRowContext(ctx, s.Rebind(query), args...)
}

// Close closes the underlying database pool gracefully.
func (s *Store) Close() error {
	if s == nil || s.DB == nil {
		return nil
	}
	return s.DB.Close()
}

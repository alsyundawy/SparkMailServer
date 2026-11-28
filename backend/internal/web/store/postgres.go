/*
 * postgres.go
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
	"net/url"
	"strings"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib" // PostgreSQL 17/18 pgx stdlib driver
)

// ValidatePostgresDSN checks PostgreSQL URI syntax without opening a socket.
func ValidatePostgresDSN(dsn string) error {
	parsed, err := url.Parse(strings.TrimSpace(dsn))
	if err != nil {
		return fmt.Errorf("invalid postgres DSN: %w", err)
	}
	if parsed.Scheme != "postgres" && parsed.Scheme != "postgresql" {
		return fmt.Errorf("invalid postgres URI scheme %q", parsed.Scheme)
	}
	if parsed.Hostname() == "" {
		return errors.New("postgres DSN missing hostname")
	}
	if strings.Trim(parsed.Path, "/") == "" {
		return errors.New("postgres DSN missing database name")
	}
	return nil
}

func openPostgres(ctx context.Context, dsn string) (*Store, error) {
	if err := ValidatePostgresDSN(dsn); err != nil {
		return nil, err
	}
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		return nil, fmt.Errorf("failed opening postgres connection pool: %w", err)
	}
	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(5)
	db.SetConnMaxLifetime(30 * time.Minute)
	if err := db.PingContext(ctx); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("postgres connectivity check failed: %w", err)
	}
	return &Store{DB: db, Dialect: DialectPostgres, DSN: dsn}, nil
}

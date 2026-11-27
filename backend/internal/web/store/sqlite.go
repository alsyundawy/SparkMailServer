/*
 * sqlite.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package store

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	_ "modernc.org/sqlite" // Pure Go SQLite WAL driver
)

func openSQLite(ctx context.Context, pathOrDSN string) (*Store, error) {
	dsn := strings.TrimSpace(pathOrDSN)
	if !strings.HasPrefix(dsn, "file:") && dsn != ":memory:" {
		clean := filepath.Clean(dsn)
		if err := os.MkdirAll(filepath.Dir(clean), 0750); err != nil {
			return nil, fmt.Errorf("failed creating sqlite parent directory: %w", err)
		}
		dsn = clean
	}

	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("failed opening sqlite store: %w", err)
	}
	// Single-writer connection discipline avoids SQLITE_BUSY under WAL mode
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)

	pragmas := []string{
		"PRAGMA journal_mode=WAL;",
		"PRAGMA synchronous=NORMAL;",
		"PRAGMA foreign_keys=ON;",
		"PRAGMA busy_timeout=5000;",
	}
	for _, p := range pragmas {
		if _, err := db.ExecContext(ctx, p); err != nil {
			_ = db.Close()
			return nil, fmt.Errorf("sqlite pragma %q failed: %w", p, err)
		}
	}

	return &Store{DB: db, Dialect: DialectSQLite, DSN: dsn}, nil
}

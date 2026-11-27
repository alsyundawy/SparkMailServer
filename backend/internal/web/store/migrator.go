/*
 * migrator.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package store

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io/fs"
	"sort"
	"strings"

	"github.com/alsyundawy/SparkMailServer/backend/migrations"
)

type migrationPair struct {
	Version string
	UpSQL   string
	DownSQL string
	SHA256  string
}

func loadMigrationPairs(dialect Dialect, overrideFS fs.FS) ([]migrationPair, error) {
	sourceFS := overrideFS
	if sourceFS == nil {
		sourceFS = migrations.FS
	}
	subDir := string(dialect)
	entries, err := fs.ReadDir(sourceFS, subDir)
	if err != nil {
		return nil, fmt.Errorf("failed reading migrations for %s: %w", dialect, err)
	}

	byVersion := make(map[string]*migrationPair)
	for _, ent := range entries {
		if ent.IsDir() || !strings.HasSuffix(ent.Name(), ".sql") {
			continue
		}
		name := ent.Name()
		rawBytes, rErr := fs.ReadFile(sourceFS, subDir+"/"+name)
		if rErr != nil {
			return nil, rErr
		}
		switch {
		case strings.HasSuffix(name, ".up.sql"):
			ver := strings.TrimSuffix(name, ".up.sql")
			p := ensureMigrationPair(byVersion, ver)
			p.UpSQL = string(rawBytes)
			sum := sha256.Sum256(rawBytes)
			p.SHA256 = hex.EncodeToString(sum[:])
		case strings.HasSuffix(name, ".down.sql"):
			ver := strings.TrimSuffix(name, ".down.sql")
			p := ensureMigrationPair(byVersion, ver)
			p.DownSQL = string(rawBytes)
		}
	}

	versions := make([]string, 0, len(byVersion))
	for v := range byVersion {
		versions = append(versions, v)
	}
	sort.Strings(versions)

	out := make([]migrationPair, 0, len(versions))
	for _, v := range versions {
		out = append(out, *byVersion[v])
	}
	return out, nil
}

func ensureMigrationPair(m map[string]*migrationPair, ver string) *migrationPair {
	if p, ok := m[ver]; ok {
		return p
	}
	p := &migrationPair{Version: ver}
	m[ver] = p
	return p
}

func (s *Store) ensureSchemaMigrationsTable(ctx context.Context) error {
	ddl := `CREATE TABLE IF NOT EXISTS schema_migrations (
		version TEXT PRIMARY KEY,
		sha256 TEXT NOT NULL,
		applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
	);`
	if s.Dialect == DialectPostgres {
		ddl = `CREATE TABLE IF NOT EXISTS schema_migrations (
			version TEXT PRIMARY KEY,
			sha256 TEXT NOT NULL,
			applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
		);`
	}
	_, err := s.DB.ExecContext(ctx, ddl)
	return err
}

// MigrateUp applies embedded migrations with SHA-256 drift verification (aborts on tampered SQL per SMS-AUD-07).
func (s *Store) MigrateUp(ctx context.Context) error {
	return s.MigrateUpFromFS(ctx, nil)
}

// MigrateUpFromFS runs embedded or override migrations cleanly with SHA-256 checksum drift checks.
func (s *Store) MigrateUpFromFS(ctx context.Context, overrideFS fs.FS) error {
	if err := s.ensureSchemaMigrationsTable(ctx); err != nil {
		return err
	}
	pairs, err := loadMigrationPairs(s.Dialect, overrideFS)
	if err != nil {
		return err
	}

	applied, err := s.loadAppliedMigrationHashes(ctx)
	if err != nil {
		return err
	}

	for _, p := range pairs {
		if existingSum, ok := applied[p.Version]; ok {
			if existingSum != p.SHA256 {
				return fmt.Errorf("SMS-AUD-07 security violation: migration %s checksum drift detected (recorded=%s current=%s)",
					p.Version, existingSum, p.SHA256)
			}
			continue
		}

		tx, err := s.DB.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, p.UpSQL); err != nil {
			_ = tx.Rollback()
			return fmt.Errorf("migration %s failed: %w", p.Version, err)
		}
		ins := s.Rebind("INSERT INTO schema_migrations (version, sha256) VALUES (?, ?)")
		if _, err := tx.ExecContext(ctx, ins, p.Version, p.SHA256); err != nil {
			_ = tx.Rollback()
			return fmt.Errorf("recording migration %s failed: %w", p.Version, err)
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) loadAppliedMigrationHashes(ctx context.Context) (map[string]string, error) {
	applied := make(map[string]string)
	rows, err := s.DB.QueryContext(ctx, "SELECT version, sha256 FROM schema_migrations")
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var ver, sum string
		if err := rows.Scan(&ver, &sum); err != nil {
			return nil, err
		}
		applied[ver] = sum
	}
	return applied, rows.Err()
}

// MigrateDown reverts all applied migrations in reverse version order (verification gate for paired *.down.sql).
func (s *Store) MigrateDown(ctx context.Context, overrideFS fs.FS) error {
	pairs, err := loadMigrationPairs(s.Dialect, overrideFS)
	if err != nil {
		return err
	}
	for i := len(pairs) - 1; i >= 0; i-- {
		p := pairs[i]
		if strings.TrimSpace(p.DownSQL) == "" {
			return fmt.Errorf("migration %s missing paired down migration SQL", p.Version)
		}
		tx, err := s.DB.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, p.DownSQL); err != nil {
			_ = tx.Rollback()
			return fmt.Errorf("down-migration %s failed: %w", p.Version, err)
		}
		del := s.Rebind("DELETE FROM schema_migrations WHERE version = ?")
		if _, err := tx.ExecContext(ctx, del, p.Version); err != nil {
			_ = tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}

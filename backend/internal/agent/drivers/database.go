/*
 * database.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

const (
	mariadbBinPath = "/usr/bin/mariadb"
	psqlBinPath    = "/usr/bin/psql"
)

var dbIdentRegex = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9_]{1,62}$`)

func escapeSQLLiteral(s string) string {
	return strings.ReplaceAll(s, `'`, `''`)
}

// BuildDatabaseProvisionScript returns stdin-safe DDL without placing credentials on CLI args (CWE-214, SMS-AUD-08).
func BuildDatabaseProvisionScript(engine, dbName, dbUser, dbPassword string) (bin string, args []string, stdin []byte, err error) {
	if !dbIdentRegex.MatchString(dbName) || !dbIdentRegex.MatchString(dbUser) {
		return "", nil, nil, fmt.Errorf("invalid database or user identifier")
	}
	if strings.ContainsAny(dbPassword, "\x00\r\n") || strings.TrimSpace(dbPassword) == "" {
		return "", nil, nil, fmt.Errorf("invalid database password")
	}

	switch strings.ToLower(strings.TrimSpace(engine)) {
	case "mariadb", "mysql":
		sql := fmt.Sprintf(
			"CREATE DATABASE IF NOT EXISTS `%s` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n"+
				"CREATE USER IF NOT EXISTS '%s'@'localhost' IDENTIFIED BY '%s';\n"+
				"GRANT ALL PRIVILEGES ON `%s`.* TO '%s'@'localhost';\n"+
				"FLUSH PRIVILEGES;\n",
			dbName, dbUser, escapeSQLLiteral(dbPassword), dbName, dbUser,
		)
		return mariadbBinPath, []string{"--batch"}, []byte(sql), nil
	case "postgresql", "postgres":
		sql := fmt.Sprintf(
			"DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '%s') THEN CREATE ROLE \"%s\" WITH LOGIN PASSWORD '%s'; END IF; END $$;\n"+
				"SELECT 'CREATE DATABASE \"%s\" OWNER \"%s\" ENCODING ''UTF8'' TEMPLATE template0;' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '%s')\\gexec\n",
			dbUser, dbUser, escapeSQLLiteral(dbPassword), dbName, dbUser, dbName,
		)
		return psqlBinPath, []string{"-U", "postgres", "-v", "ON_ERROR_STOP=1"}, []byte(sql), nil
	default:
		return "", nil, nil, fmt.Errorf("unsupported database engine %q", engine)
	}
}

// CreateDatabase provisions a database cleanly passing DDL via stdin (never -e or -c cmdline secrets).
func CreateDatabase(ctx context.Context, engine, dbName, dbUser, dbPassword string) error {
	bin, args, stdin, err := BuildDatabaseProvisionScript(engine, dbName, dbUser, dbPassword)
	if err != nil {
		return err
	}
	_, err = execsafe.RunDirectWithInput(ctx, 30*time.Second, stdin, bin, args...)
	return err
}

// DeleteDatabase drops a database and role cleanly via stdin SQL.
func DeleteDatabase(ctx context.Context, engine, dbName, dbUser string) error {
	if !dbIdentRegex.MatchString(dbName) || !dbIdentRegex.MatchString(dbUser) {
		return fmt.Errorf("invalid database or user identifier")
	}
	switch strings.ToLower(strings.TrimSpace(engine)) {
	case "mariadb", "mysql":
		sql := fmt.Sprintf("DROP DATABASE IF EXISTS `%s`;\nDROP USER IF EXISTS '%s'@'localhost';\nFLUSH PRIVILEGES;\n", dbName, dbUser)
		_, err := execsafe.RunDirectWithInput(ctx, 30*time.Second, []byte(sql), mariadbBinPath, "--batch")
		return err
	case "postgresql", "postgres":
		sql := fmt.Sprintf("DROP DATABASE IF EXISTS \"%s\";\nDROP ROLE IF EXISTS \"%s\";\n", dbName, dbUser)
		_, err := execsafe.RunDirectWithInput(ctx, 30*time.Second, []byte(sql), psqlBinPath, "-U", "postgres", "-v", "ON_ERROR_STOP=1")
		return err
	default:
		return fmt.Errorf("unsupported database engine %q", engine)
	}
}

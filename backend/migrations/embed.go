/*
 * embed.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package migrations

import "embed"

// FS holds dual-backend versioned SQLite and PostgreSQL schema migrations.
//
//go:embed sqlite/*.sql postgres/*.sql
var FS embed.FS

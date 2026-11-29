/*
 * store_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package store

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
)

func TestSQLite34TablesUpDownUpAndChecksumDrift(t *testing.T) {
	ctx := context.Background()
	dbPath := filepath.Join(t.TempDir(), "sparkmail.db")
	st, err := Open(ctx, dbPath)
	if err != nil {
		t.Fatalf("Open sqlite failed: %v", err)
	}
	defer func() { _ = st.Close() }()

	if err := st.MigrateUp(ctx); err != nil {
		t.Fatalf("MigrateUp failed: %v", err)
	}

	requiredTables := []string{
		"organizations", "domains", "domain_aliases", "classes_of_service", "accounts",
		"account_identities", "roles_permissions", "auth_devices", "user_sessions",
		"aliases", "distribution_lists", "distribution_list_members", "mailboxes", "threads",
		"messages", "messages_fts", "attachments", "sieve_scripts", "vacations",
		"shared_inboxes", "shared_inbox_members", "assignments", "internal_comments",
		"presence_indicators", "shared_drafts", "team_templates", "auto_assignment_rules",
		"calendars", "calendar_events", "address_books", "contacts", "tasks",
		"briefcase_files", "briefcase_versions", "briefcase_share_links",
		"gateway_rule_objects", "gateway_rules", "transport_maps", "quarantine_items",
		"mail_tracking_events", "throttle_policies", "blacklist_whitelist_entries",
		"audit_logs", "backup_jobs", "cluster_nodes", "telemetry_snapshots", "blob_objects",
		"rbl_monitor_checks", "postscreen_access_entries", "dnscache_rpz_settings",
		"geo_acl_rules", "tlsrpt_reports", "imap_sync_jobs",
		"outbound_suppression_list", "ip_pool_routes", "gateway_security_prefs",
		"mta_global_settings", "mta_stats_timeseries",
		"mail_dns_zones", "mail_dns_records", "sla_targets", "noc_probe_history",
		"noc_incidents", "view_mail_tokens", "migration_bundles",
		"backup_destinations", "backup_schedules",
	}
	for _, tbl := range requiredTables {
		var name string
		err := st.QueryRow(ctx, "SELECT name FROM sqlite_master WHERE type='table' AND name = ?", tbl).Scan(&name)
		if err != nil || name != tbl {
			t.Fatalf("expected migrated table %q to exist in sqlite_master, err=%v", tbl, err)
		}
	}

	// Verify FTS5 virtual table works on SQLite WAL
	if _, err := st.Exec(ctx, `INSERT INTO messages_fts (message_id, account_id, from_addr, to_addrs_json, subject, body_text) VALUES (?, ?, ?, ?, ?, ?)`,
		"msg-1", "acc-1", "alice@example.com", "[\"bob@example.com\"]", "Invoice October", "Please find invoice attached"); err != nil {
		t.Fatalf("FTS5 insert failed: %v", err)
	}
	var hitID string
	if err := st.QueryRow(ctx, `SELECT message_id FROM messages_fts WHERE messages_fts MATCH ?`, "Invoice").Scan(&hitID); err != nil || hitID != "msg-1" {
		t.Fatalf("FTS5 match query failed: hitID=%q err=%v", hitID, err)
	}

	// Verify down-migration + re-up parity
	if err := st.MigrateDown(ctx, nil); err != nil {
		t.Fatalf("MigrateDown failed: %v", err)
	}
	if err := st.MigrateUp(ctx); err != nil {
		t.Fatalf("re-MigrateUp after down failed: %v", err)
	}

	// Verify SMS-AUD-07 SHA-256 drift abort
	tamperedFS := fstest.MapFS{
		"sqlite/001_init.up.sql":             &fstest.MapFile{Data: []byte("CREATE TABLE tampered(x INT);")},
		"sqlite/001_init.down.sql":           &fstest.MapFile{Data: []byte("DROP TABLE tampered;")},
		"sqlite/002_sparkmail_core.up.sql":   &fstest.MapFile{Data: []byte("-- ok")},
		"sqlite/002_sparkmail_core.down.sql": &fstest.MapFile{Data: []byte("-- ok")},
	}
	if err := st.MigrateUpFromFS(ctx, tamperedFS); err == nil || !strings.Contains(err.Error(), "checksum drift") {
		t.Fatalf("expected SMS-AUD-07 checksum drift abort, got err=%v", err)
	}
}

func TestPostgresRebindAndDSNValidation(t *testing.T) {
	q := RebindQuery(DialectPostgres, "SELECT * FROM accounts WHERE email = ? AND status != '?' AND org_id = ?")
	want := "SELECT * FROM accounts WHERE email = $1 AND status != '?' AND org_id = $2"
	if q != want {
		t.Fatalf("RebindQuery mismatch:\n got: %s\nwant: %s", q, want)
	}

	if err := ValidatePostgresDSN("postgres://spark:secret@127.0.0.1:5432/sparkmail?sslmode=disable"); err != nil {
		t.Fatalf("expected valid postgres DSN, got: %v", err)
	}
	if err := ValidatePostgresDSN("mysql://127.0.0.1/db"); err == nil {
		t.Fatalf("expected invalid scheme error")
	}
}

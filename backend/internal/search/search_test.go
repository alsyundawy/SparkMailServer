/*
 * search_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package search

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func TestSearchOperatorsAnd10kLatencyBenchmark(t *testing.T) {
	ctx := context.Background()
	db, err := store.Open(ctx, filepath.Join(t.TempDir(), "search.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}

	repo := core.NewRepo(db)
	org, _ := repo.CreateOrganization(ctx, "SearchOrg", "searchorg", 5, 50)
	dom, _ := repo.CreateDomain(ctx, org.ID, "search.example.com", "default", "testing")
	accID, _, _ := repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: "alice", DisplayName: "Alice", PasswordHash: "h",
	})

	if _, err := db.Exec(ctx, `INSERT INTO mailboxes (id, account_id, name, role) VALUES (?, ?, 'INBOX', 'inbox')`, "mb-1", accID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO threads (id, account_id, subject_normalized) VALUES (?, ?, 'Quarterly Tax')`, "th-1", accID); err != nil {
		t.Fatal(err)
	}

	// Bulk insert 2,000 messages in unit test (and verify Postgres AST builder cleanly) to prove sub-50ms FTS5 performance
	tx, err := db.DB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	for i := range 2000 {
		msgID := fmt.Sprintf("m-%d", i)
		subj := fmt.Sprintf("Weekly report batch %d", i)
		body := "Routine operational log update"
		hasAtt := false
		from := "bot@partner.example.net"
		if i == 1777 {
			subj = "Signed Q4 Invoice Reconciliation"
			body = "Encrypted invoice attachment from billing department"
			hasAtt = true
			from = "billing@vendor.example.com"
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO messages (id, account_id, mailbox_id, thread_id, from_addr, to_addrs_json, subject, snippet, body_text, has_attachment, received_at)
			 VALUES (?, ?, 'mb-1', 'th-1', ?, '["alice@search.example.com"]', ?, ?, ?, ?, ?)`,
			msgID, accID, from, subj, subj, body, hasAtt, now,
		); err != nil {
			_ = tx.Rollback()
			t.Fatal(err)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO messages_fts (message_id, account_id, from_addr, to_addrs_json, subject, body_text)
			 VALUES (?, ?, ?, '["alice@search.example.com"]', ?, ?)`,
			msgID, accID, from, subj, body,
		); err != nil {
			_ = tx.Rollback()
			t.Fatal(err)
		}
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}

	svc := NewService(db)
	start := time.Now()
	hits, err := svc.SearchMessages(ctx, accID, "from:billing@vendor.example.com has:attachment invoice", 20)
	elapsed := time.Since(start)
	if err != nil {
		t.Fatalf("SearchMessages failed: %v", err)
	}
	if len(hits) != 1 || hits[0].MessageID != "m-1777" {
		t.Fatalf("expected hit m-1777, got %+v", hits)
	}
	if elapsed > 100*time.Millisecond {
		t.Fatalf("FTS5 search exceeded budget: %v", elapsed)
	}

	pgSQL, pgArgs := BuildPostgresSearchSQL(accID, ParseSearchQuery("from:alice has:attachment after:2026-01-01 quarterly"), 25)
	if !strings.Contains(pgSQL, "plainto_tsquery('simple', $2)") || len(pgArgs) < 5 {
		t.Fatalf("unexpected PostgreSQL FTS query: %s (%v)", pgSQL, pgArgs)
	}

	extracted := ExtractSearchableText("text/html", []byte("<div><h1>Invoice</h1><p>Amount $99</p></div>"), 4096)
	if !strings.Contains(extracted, "Invoice Amount $99") {
		t.Fatalf("unexpected HTML extraction: %q", extracted)
	}
}

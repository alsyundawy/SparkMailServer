/*
 * jmap_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package jmap

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func TestJMAPSessionMailboxEmailQuerySetAndSubmission(t *testing.T) {
	ctx := context.Background()
	db, err := store.Open(ctx, filepath.Join(t.TempDir(), "jmap.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}

	repo := core.NewRepo(db)
	org, _ := repo.CreateOrganization(ctx, "JMAPOrg", "jmaporg", 5, 50)
	dom, _ := repo.CreateDomain(ctx, org.ID, "jmap.example.com", "default", "testing")
	accID, accEmail, _ := repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: "alice", DisplayName: "Alice", PasswordHash: "h",
	})
	_, _ = db.Exec(ctx, `INSERT INTO mailboxes (id, account_id, name, role, next_uid) VALUES ('mb-inbox', ?, 'INBOX', 'inbox', 2)`, accID)
	_, _ = db.Exec(ctx, `INSERT INTO threads (id, account_id, subject_normalized, message_count, unread_count) VALUES ('th-1', ?, 'Welcome', 1, 1)`, accID)
	_, _ = db.Exec(ctx, `INSERT INTO messages (id, account_id, mailbox_id, thread_id, from_addr, to_addrs_json, subject, snippet, size_bytes) VALUES ('m-1', ?, 'mb-inbox', 'th-1', 'ceo@jmap.example.com', '["alice@jmap.example.com"]', 'Welcome', 'Hello team', 512)`, accID)

	srv := NewServer(db, "https://mail.jmap.example.com")

	sessRec := httptest.NewRecorder()
	srv.HandleSession(accID, accEmail).ServeHTTP(sessRec, httptest.NewRequest(http.MethodGet, "/.well-known/jmap", nil))
	if sessRec.Code != http.StatusOK || !bytes.Contains(sessRec.Body.Bytes(), []byte("urn:ietf:params:jmap:mail")) {
		t.Fatalf("unexpected JMAP session response: %d %s", sessRec.Code, sessRec.Body.String())
	}

	reqBody := `{
		"using": ["urn:ietf:params:jmap:core","urn:ietf:params:jmap:mail","urn:ietf:params:jmap:submission"],
		"methodCalls": [
			["Mailbox/get", {}, "c0"],
			["Email/query", {"filter": {"text": "Welcome"}}, "c1"],
			["Email/get", {"ids": ["m-1"]}, "c2"],
			["Email/set", {"update": {"m-1": {"keywords": {"$seen": true, "$flagged": false}}}}, "c3"],
			["EmailSubmission/set", {"create": {"sub1": {"emailId": "m-1", "envelope": {"mailFrom": {"email": "alice@jmap.example.com"}, "rcptTo": [{"email": "bob@jmap.example.com"}]}}}}, "c4"]
		]
	}`
	apiRec := httptest.NewRecorder()
	srv.HandleAPI(accID, accEmail).ServeHTTP(apiRec, httptest.NewRequest(http.MethodPost, "/jmap", bytes.NewBufferString(reqBody)))
	if apiRec.Code != http.StatusOK {
		t.Fatalf("expected JMAP HTTP 200, got %d: %s", apiRec.Code, apiRec.Body.String())
	}

	var resp ResponseEnvelope
	if err := json.Unmarshal(apiRec.Body.Bytes(), &resp); err != nil || len(resp.MethodResponses) != 5 {
		t.Fatalf("unexpected JMAP batch response: err=%v body=%s", err, apiRec.Body.String())
	}
	var seen bool
	_ = db.QueryRow(ctx, `SELECT is_seen FROM messages WHERE id = 'm-1'`).Scan(&seen)
	if !seen {
		t.Fatalf("expected Email/set to mark m-1 as seen")
	}
}

/*
 * collab_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package collab

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func TestSharedInboxCommentIsolationDraftLockUnsnoozeAndAntiSSTI(t *testing.T) {
	ctx := context.Background()
	db, err := store.Open(ctx, filepath.Join(t.TempDir(), "collab.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}

	repo := core.NewRepo(db)
	org, _ := repo.CreateOrganization(ctx, "CollabOrg", "collaborg", 5, 50)
	dom, _ := repo.CreateDomain(ctx, org.ID, "support.example.com", "default", "testing")
	accID, _, _ := repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: "agent1", DisplayName: "Agent One", PasswordHash: "h", Role: core.RoleInboxManager,
	})
	_, _ = db.Exec(ctx, `INSERT INTO threads (id, account_id, subject_normalized) VALUES ('th-sup-1', ?, 'Refund Request')`, accID)

	svc := NewService(db)
	si, err := svc.CreateSharedInbox(ctx, dom.ID, "support@support.example.com", "Support Desk", 30, 240)
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.AddMember(ctx, si.ID, accID, "manager"); err != nil {
		t.Fatal(err)
	}
	pastSnooze := time.Now().UTC().Add(-5 * time.Minute)
	if err := svc.AssignThread(ctx, si.ID, "th-sup-1", accID, "waiting", &pastSnooze); err != nil {
		t.Fatal(err)
	}
	reopened, err := svc.UnsnoozeExpiredAssignments(ctx, time.Now().UTC())
	if err != nil || reopened != 1 {
		t.Fatalf("expected 1 unsnoozed thread, got %d err=%v", reopened, err)
	}

	// Private comment MUST never leak into outbound MIME reply
	secretNote := "INTERNAL_SECRET_VIP_DISCOUNT_DO_NOT_SEND_TO_CUSTOMER"
	if _, err := svc.AddInternalComment(ctx, si.ID, "th-sup-1", accID, secretNote, []string{"@billing"}); err != nil {
		t.Fatal(err)
	}
	comments, err := svc.ListInternalComments(ctx, "th-sup-1")
	if err != nil || len(comments) != 1 {
		t.Fatal(err)
	}
	rawMIME := BuildOutboundReplyMIME("support@support.example.com", "customer@gmail.com", "Re: Refund Request", "Your refund has been approved.")
	if strings.Contains(rawMIME, secretNote) {
		t.Fatalf("security violation: internal_comments leaked into outbound MIME")
	}

	// Optimistic draft lock catches stale concurrent edit
	d1, err := svc.UpsertSharedDraftOptimistic(ctx, SharedDraft{
		SharedInbox: si.ID, ThreadID: "th-sup-1", AuthorID: accID, Subject: "Re: Refund Request", BodyHTML: "<p>v1</p>",
	}, 0)
	if err != nil || d1.Version != 1 {
		t.Fatalf("expected v1 draft, got %+v err=%v", d1, err)
	}
	if _, err := svc.UpsertSharedDraftOptimistic(ctx, SharedDraft{
		ID: d1.ID, SharedInbox: si.ID, ThreadID: "th-sup-1", AuthorID: accID, Subject: "Re: Refund", BodyHTML: "<p>v2</p>",
	}, 1); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.UpsertSharedDraftOptimistic(ctx, SharedDraft{
		ID: d1.ID, SharedInbox: si.ID, ThreadID: "th-sup-1", AuthorID: accID, Subject: "Stale", BodyHTML: "<p>stale</p>",
	}, 1); err == nil {
		t.Fatalf("expected stale draft version 1 edit to be rejected")
	}

	// Anti-SSTI template safety check
	rendered := RenderSafeCannedTemplate("Hi {{customer_name}}, secret check {{.Secret}} ticket {{ticket_id}}", map[string]string{
		"customer_name": "Budi",
		"ticket_id":     "TCK-42",
	})
	if rendered != "Hi Budi, secret check {{.Secret}} ticket TCK-42" {
		t.Fatalf("unexpected template rendering: %q", rendered)
	}

	_ = svc.TouchPresence(ctx, si.ID, "th-sup-1", accID, "typing")
	peers, err := svc.ListActivePresence(ctx, "th-sup-1", time.Now().UTC())
	if err != nil || len(peers) != 1 || peers[0].Activity != "typing" {
		t.Fatalf("unexpected active presence: %+v err=%v", peers, err)
	}
	sla, err := svc.ComputeSLAMetrics(ctx, si.ID)
	if err != nil || sla.OpenThreads != 1 {
		t.Fatalf("unexpected SLA metrics: %+v err=%v", sla, err)
	}
}

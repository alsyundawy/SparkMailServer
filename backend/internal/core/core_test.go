/*
 * core_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package core

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func setupCoreTestRepo(t *testing.T) *Repo {
	t.Helper()
	ctx := context.Background()
	st, err := store.Open(ctx, filepath.Join(t.TempDir(), "core.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if err := st.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}
	return NewRepo(st)
}

func TestCOSInheritanceAliasesRBACAndAuditChain(t *testing.T) {
	ctx := context.Background()
	r := setupCoreTestRepo(t)

	orgA, err := r.CreateOrganization(ctx, "Org Alpha", "org-alpha", 10, 500)
	if err != nil {
		t.Fatal(err)
	}
	orgB, err := r.CreateOrganization(ctx, "Org Beta", "org-beta", 10, 500)
	if err != nil {
		t.Fatal(err)
	}

	domA, err := r.CreateDomain(ctx, orgA.ID, "alpha.example.com", "default", "enforce")
	if err != nil {
		t.Fatal(err)
	}
	domB, err := r.CreateDomain(ctx, orgB.ID, "beta.example.com", "default", "testing")
	if err != nil {
		t.Fatal(err)
	}

	cos, err := r.CreateCOSProfile(ctx, COSProfile{
		OrgID: orgA.ID, Name: "Enterprise", QuotaMB: 10240, MaxSendHour: 600,
		IMAPEnabled: true, JMAPEnabled: true, DAVEnabled: true, EASEnabled: true, SieveEnabled: true, SMIMEEnabled: true, IsDefault: true,
	})
	if err != nil {
		t.Fatal(err)
	}

	aliceID, aliceEmail, err := r.CreateAccount(ctx, AccountInput{
		OrgID: orgA.ID, DomainID: domA.ID, COSID: cos.ID, LocalPart: "alice", DisplayName: "Alice", PasswordHash: "h1", Role: RoleDomainAdmin, QuotaOverride: 20480,
	})
	if err != nil {
		t.Fatal(err)
	}
	bobID, bobEmail, err := r.CreateAccount(ctx, AccountInput{
		OrgID: orgA.ID, DomainID: domA.ID, COSID: cos.ID, LocalPart: "bob", DisplayName: "Bob", PasswordHash: "h2", Role: RoleUser,
	})
	if err != nil {
		t.Fatal(err)
	}
	_, _, err = r.CreateAccount(ctx, AccountInput{
		OrgID: orgA.ID, DomainID: domA.ID, COSID: cos.ID, LocalPart: "room101", DisplayName: "Room 101", PasswordHash: "h3", Role: RoleUser, IsResource: true, ResourceType: "room",
	})
	if err != nil {
		t.Fatal(err)
	}
	charlieID, _, err := r.CreateAccount(ctx, AccountInput{
		OrgID: orgB.ID, DomainID: domB.ID, LocalPart: "charlie", DisplayName: "Charlie", PasswordHash: "h4", Role: RoleDomainAdmin,
	})
	if err != nil {
		t.Fatal(err)
	}

	// 1. COS Inheritance + Account Override
	alicePol, err := r.ResolveEffectiveMailboxPolicy(ctx, aliceID)
	if err != nil || alicePol.QuotaMB != 20480 || alicePol.MaxSendHour != 600 {
		t.Fatalf("unexpected Alice policy: %+v err=%v", alicePol, err)
	}
	bobPol, err := r.ResolveEffectiveMailboxPolicy(ctx, bobID)
	if err != nil || bobPol.QuotaMB != 10240 || !bobPol.EASEnabled {
		t.Fatalf("unexpected Bob inherited policy: %+v err=%v", bobPol, err)
	}

	// 2. Alias cycle rejection
	if _, err := r.UpsertAliasWithCycleCheck(ctx, AliasUpsertInput{
		DomainID: domA.ID, SourceLocalPart: "a", Destinations: []string{"b@alpha.example.com"}, Active: true,
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := r.UpsertAliasWithCycleCheck(ctx, AliasUpsertInput{
		DomainID: domA.ID, SourceLocalPart: "b", Destinations: []string{"a@alpha.example.com"}, Active: true,
	}); err == nil {
		t.Fatalf("expected transitive alias cycle a->b->a to be rejected")
	}

	// 3. Dynamic DL excludes resource account (room101)
	dl, err := r.CreateDistributionList(ctx, DistributionList{
		DomainID: domA.ID, Address: "all@alpha.example.com", DLType: "dynamic",
		DynamicFilter: DynamicDLFilter{DomainID: domA.ID}, Active: true,
	}, "secret")
	if err != nil {
		t.Fatal(err)
	}
	recips, err := r.ExpandDistributionListRecipients(ctx, dl.ID)
	if err != nil || len(recips) != 2 || recips[0] != aliceEmail || recips[1] != bobEmail {
		t.Fatalf("expected [alice, bob] without room101 resource, got %v err=%v", recips, err)
	}

	// 4. RBAC anti-IDOR isolation across orgs/domains
	aliceActor, err := r.LoadActorIdentity(ctx, aliceID)
	if err != nil {
		t.Fatal(err)
	}
	if !aliceActor.CanWriteDomain(orgA.ID, domA.ID) {
		t.Fatalf("alice domain_admin should write her own domain")
	}
	if aliceActor.CanReadDomain(orgB.ID, domB.ID) || aliceActor.CanAccessAccount(charlieID, orgB.ID, domB.ID, false) {
		t.Fatalf("alice leaked cross-tenant access to Org B / Charlie")
	}

	// 5. Litigation Hold blocks hard purge even past grace period
	if _, err := r.Store.Exec(ctx, `UPDATE accounts SET litigation_hold = ? WHERE id = ?`, true, bobID); err != nil {
		t.Fatal(err)
	}
	oldTime := time.Now().Add(-60 * 24 * time.Hour)
	if err := r.SoftDeleteAccount(ctx, bobID, oldTime); err != nil {
		t.Fatal(err)
	}
	purged, err := r.PurgeExpiredDeletedAccounts(ctx, time.Now().Add(-30*24*time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if len(purged) != 0 {
		t.Fatalf("litigation_hold account must NOT be purged, got purged=%v", purged)
	}

	// 6. SHA-256 hash-chained audit logs & tamper detection
	if _, err := r.AppendAuditLog(ctx, AuditEventInput{
		ActorID: aliceID, ActorEmail: aliceEmail, Action: "domain.create", ResourceType: "domain",
		ResourceID: domA.ID, IPAddress: "127.0.0.1", Detail: map[string]string{"name": "alpha.example.com"},
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := r.AppendAuditLog(ctx, AuditEventInput{
		ActorID: aliceID, ActorEmail: aliceEmail, Action: "mailbox.create", ResourceType: "account",
		ResourceID: bobID, IPAddress: "127.0.0.1",
	}); err != nil {
		t.Fatal(err)
	}
	cnt, ok, _, err := r.VerifyAuditLogChain(ctx)
	if err != nil || !ok || cnt != 2 {
		t.Fatalf("expected valid 2-entry audit chain, got cnt=%d ok=%v err=%v", cnt, ok, err)
	}
	if _, err := r.Store.Exec(ctx, `UPDATE audit_logs SET action = 'tampered' WHERE seq_num = 1`); err != nil {
		t.Fatal(err)
	}
	_, validAfterTamper, brokenSeq, err := r.VerifyAuditLogChain(ctx)
	if err != nil || validAfterTamper || brokenSeq != 1 {
		t.Fatalf("expected audit tamper detection at seq 1, got valid=%v brokenSeq=%d err=%v", validAfterTamper, brokenSeq, err)
	}
}

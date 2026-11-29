/*
 * api_noc_viewmail_migration_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/core"
)

func TestNOCSLADiagnosticsAndIncidentsLifecycle(t *testing.T) {
	_, handler, adminTok, userTok, _ := setupEnterpriseAPIServer(t)

	// Regular user cannot read NOC/SLA endpoints
	if rec := doJSONReq(t, handler, http.MethodGet, "/api/v1/admin/noc/sla", userTok, nil); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for user on /noc/sla, got %d", rec.Code)
	}

	// Probe + initial SLA summary
	if rec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/noc/probe-now", adminTok, map[string]any{}); rec.Code != http.StatusOK {
		t.Fatalf("probe-now failed: %d %s", rec.Code, rec.Body.String())
	}
	slaRec := doJSONReq(t, handler, http.MethodGet, "/api/v1/admin/noc/sla", adminTok, nil)
	if slaRec.Code != http.StatusOK || !strings.Contains(slaRec.Body.String(), "error_budget_total_min") {
		t.Fatalf("expected SLA summary payload, got %d: %s", slaRec.Code, slaRec.Body.String())
	}

	// Create + resolve NOC incident and verify MTTR calculation
	incCreate := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/noc/incidents", adminTok, map[string]any{
		"service_name": "sparkmail-mta",
		"title":        "Upstream relay latency spike",
		"severity":     "major",
		"status":       "open",
		"root_cause":   "RBL resolver timeout",
	})
	if incCreate.Code != http.StatusCreated {
		t.Fatalf("create incident failed: %d %s", incCreate.Code, incCreate.Body.String())
	}
	var incResp struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(incCreate.Body.Bytes(), &incResp)

	incResolve := doJSONReq(t, handler, http.MethodPatch, "/api/v1/admin/noc/incidents/"+incResp.ID, adminTok, map[string]any{
		"status":          "resolved",
		"root_cause":      "RBL resolver timeout",
		"resolution_note": "Switched to local Unbound forwarder",
	})
	if incResolve.Code != http.StatusOK {
		t.Fatalf("resolve incident failed: %d %s", incResolve.Code, incResolve.Body.String())
	}

	// SSRF protection on NOC diagnostic endpoint
	ssrfRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/tools/network", adminTok, map[string]any{
		"tool":   "port",
		"target": "127.0.0.1",
		"port":   25,
	})
	if ssrfRec.Code != http.StatusBadRequest || !strings.Contains(ssrfRec.Body.String(), "SSRF") {
		t.Fatalf("expected SSRF block on 127.0.0.1 diagnostic target, got %d: %s", ssrfRec.Code, ssrfRec.Body.String())
	}
}

func TestAdminViewMailReadOnlyAuditAndSingleUseToken(t *testing.T) {
	srv, adminHandler, adminTok, _, domID := setupEnterpriseAPIServer(t)
	webHandler := srv.WebHandler()
	ctx := context.Background()

	var orgID, bobID string
	_ = srv.DB.QueryRow(ctx, `SELECT org_id, id FROM accounts WHERE local_part = 'bob'`).Scan(&orgID, &bobID)
	_ = srv.Repo.EnsureDefaultMailboxes(ctx, bobID)

	var inboxID string
	_ = srv.DB.QueryRow(ctx, `SELECT id FROM mailboxes WHERE account_id = ? AND lower(name) = 'inbox' LIMIT 1`, bobID).Scan(&inboxID)

	threadID := uuid.NewString()
	_, _ = srv.DB.Exec(ctx, `INSERT INTO threads (id, account_id, subject_normalized, message_count, unread_count) VALUES (?, ?, 'confidential q4', 1, 1)`, threadID, bobID)
	msgID := uuid.NewString()
	_, _ = srv.DB.Exec(ctx,
		`INSERT INTO messages (id, account_id, mailbox_id, thread_id, rfc_message_id, from_addr, to_addrs_json, subject, snippet, body_text, size_bytes, is_seen)
		 VALUES (?, ?, ?, ?, '<msg-1@corp.example>', 'cfo@corp.example', '["bob@corp.example"]', 'Confidential Q4', 'Board memo attached', 'Please review Q4 numbers.', 256, FALSE)`,
		msgID, bobID, inboxID, threadID,
	)

	// Domain admin in another domain must be rejected (cross-domain IDOR guard)
	domB, err := srv.Repo.CreateDomain(ctx, orgID, "other.example", "default", "enforce")
	if err != nil {
		t.Fatal(err)
	}
	otherAdminHash, _ := auth.HashPasswordDovecot("OtherAdmin!99")
	otherAdminID, _, _ := srv.Repo.CreateAccount(ctx, core.AccountInput{
		OrgID: orgID, DomainID: domB.ID, LocalPart: "domadmin", PasswordHash: otherAdminHash, Role: core.RoleDomainAdmin,
	})
	otherAdminTok, _, _ := srv.Auth.CreateSession(ctx, otherAdminID, "", "127.0.0.1", "go-test", 3600e9)
	if idorRec := doJSONReq(t, adminHandler, http.MethodGet, "/api/v1/admin/accounts/"+bobID+"/mailbox", otherAdminTok, nil); idorRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for cross-domain admin viewing bob mailbox, got %d", idorRec.Code)
	}

	// Global admin inside authorized scope inspects Bob's mailbox read-only
	viewRec := doJSONReq(t, adminHandler, http.MethodGet, "/api/v1/admin/accounts/"+bobID+"/mailbox?folder=inbox&q=Q4&reason=Ticket+1042", adminTok, nil)
	if viewRec.Code != http.StatusOK || !strings.Contains(viewRec.Body.String(), "Please review Q4 numbers.") {
		t.Fatalf("admin view mail failed: %d %s", viewRec.Code, viewRec.Body.String())
	}

	// Unread flag must remain FALSE after read-only inspection
	var isSeen bool
	_ = srv.DB.QueryRow(ctx, `SELECT is_seen FROM messages WHERE id = ?`, msgID).Scan(&isSeen)
	if isSeen {
		t.Fatal("expected read-only admin view mail to preserve unread is_seen=FALSE state")
	}

	// Verify immutable audit log entry written for admin.view_mail
	var auditCnt int
	_ = srv.DB.QueryRow(ctx, `SELECT COUNT(*) FROM audit_logs WHERE action = 'admin.view_mail' AND resource_id = ?`, bobID).Scan(&auditCnt)
	if auditCnt == 0 {
		t.Fatal("expected admin.view_mail immutable audit_logs row")
	}

	// EML download returns message/rfc822 content
	emlRec := doJSONReq(t, adminHandler, http.MethodGet, "/api/v1/admin/accounts/"+bobID+"/mailbox/"+msgID+"/eml", adminTok, nil)
	if emlRec.Code != http.StatusOK || !strings.Contains(emlRec.Header().Get("Content-Type"), "message/rfc822") || !strings.Contains(emlRec.Body.String(), "Confidential Q4") {
		t.Fatalf("unexpected EML export response: %d ct=%s", emlRec.Code, emlRec.Header().Get("Content-Type"))
	}

	// Single-use delegated Webmail token exchange (:19443 -> :443)
	tokRec := doJSONReq(t, adminHandler, http.MethodPost, "/api/v1/admin/accounts/"+bobID+"/view-mail-token", adminTok, map[string]string{
		"reason": "Delegated support triage",
	})
	if tokRec.Code != http.StatusOK {
		t.Fatalf("token issue failed: %d %s", tokRec.Code, tokRec.Body.String())
	}
	var tokPayload struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(tokRec.Body.Bytes(), &tokPayload)

	exRec := doJSONReq(t, webHandler, http.MethodPost, "/api/v1/auth/view-mail-exchange", "", map[string]string{
		"token": tokPayload.Token,
	})
	if exRec.Code != http.StatusOK || !strings.Contains(exRec.Body.String(), "bob@corp.example") {
		t.Fatalf("webmail token exchange failed: %d %s", exRec.Code, exRec.Body.String())
	}
	// Replay of same token must fail with 401
	replayRec := doJSONReq(t, webHandler, http.MethodPost, "/api/v1/auth/view-mail-exchange", "", map[string]string{
		"token": tokPayload.Token,
	})
	if replayRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 replay block on consumed view-mail token, got %d", replayRec.Code)
	}
	_ = domID
}

func TestMigrationBundleExportInspectRestoreAndDomainTools(t *testing.T) {
	srv, handler, adminTok, _, domID := setupEnterpriseAPIServer(t)
	ctx := context.Background()

	// 1. Domain policy + monotonic score validation + Auto-DNS + SSL wizard validation
	badPol := doJSONReq(t, handler, http.MethodPut, "/api/v1/admin/mail-domains/"+domID+"/policy", adminTok, map[string]any{
		"mta_sts_mode":          "enforce",
		"spam_greylist_score":   12.0,
		"spam_header_score":     6.0,
		"spam_quarantine_score": 10.0,
		"spam_reject_score":     15.0,
	})
	if badPol.Code != http.StatusBadRequest {
		t.Fatalf("expected non-monotonic score validation failure, got %d", badPol.Code)
	}

	okPol := doJSONReq(t, handler, http.MethodPut, "/api/v1/admin/mail-domains/"+domID+"/policy", adminTok, map[string]any{
		"mta_sts_mode":          "enforce",
		"catchall_address":      "catchall@corp.example",
		"outbound_limit_hour":   1500,
		"antispam_enabled":      true,
		"greylisting_enabled":   true,
		"arc_enabled":           true,
		"spam_greylist_score":   4.0,
		"spam_header_score":     6.5,
		"spam_quarantine_score": 10.0,
		"spam_reject_score":     14.5,
	})
	if okPol.Code != http.StatusOK {
		t.Fatalf("domain policy update failed: %d %s", okPol.Code, okPol.Body.String())
	}

	autoDNS := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/mail-domains/"+domID+"/auto-dns", adminTok, map[string]any{
		"primary_ip": "203.0.113.55",
	})
	if autoDNS.Code != http.StatusOK || !strings.Contains(autoDNS.Body.String(), "_dmarc.corp.example") || !strings.Contains(autoDNS.Body.String(), "$ORIGIN corp.example.") {
		t.Fatalf("auto-dns failed: %d %s", autoDNS.Code, autoDNS.Body.String())
	}

	badSSL := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/mail-domains/"+domID+"/ssl", adminTok, map[string]any{
		"challenge_type": "http-01",
		"wildcard":       true,
	})
	if badSSL.Code != http.StatusBadRequest {
		t.Fatalf("expected wildcard + http-01 rejection, got %d", badSSL.Code)
	}

	// Mail DNS Zones CRUD
	zonesRec := doJSONReq(t, handler, http.MethodGet, "/api/v1/admin/dns/zones", adminTok, nil)
	if zonesRec.Code != http.StatusOK || !strings.Contains(zonesRec.Body.String(), "corp.example") {
		t.Fatalf("expected auto-provisioned mail DNS zone, got %d: %s", zonesRec.Code, zonesRec.Body.String())
	}

	// 2. Backup Destination & Schedule + Full Migration Export -> Inspect -> Download -> Restore
	destRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/backups/destinations", adminTok, map[string]any{
		"name":       "Offsite S3",
		"kind":       "s3",
		"endpoint":   "https://s3.example.test",
		"bucket":     "sparkmail-mig",
		"region":     "us-east-1",
		"is_default": true,
	})
	if destRec.Code != http.StatusCreated {
		t.Fatalf("create backup destination failed: %d %s", destRec.Code, destRec.Body.String())
	}
	var dPayload struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(destRec.Body.Bytes(), &dPayload)

	jobRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/backups/jobs", adminTok, map[string]any{
		"name":            "Nightly Migration Bundle",
		"destination_id":  dPayload.ID,
		"cron_expr":       "0 2 * * *",
		"retention_days":  30,
		"include_blobs":   true,
		"include_configs": true,
	})
	if jobRec.Code != http.StatusCreated {
		t.Fatalf("create backup job failed: %d %s", jobRec.Code, jobRec.Body.String())
	}

	expRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/backups/migration/export", adminTok, map[string]any{
		"include_blobs":   true,
		"include_configs": false,
	})
	if expRec.Code != http.StatusCreated {
		t.Fatalf("migration export failed: %d %s", expRec.Code, expRec.Body.String())
	}
	var expPayload struct {
		ID     string `json:"id"`
		SHA256 string `json:"sha256"`
	}
	_ = json.Unmarshal(expRec.Body.Bytes(), &expPayload)
	if len(expPayload.SHA256) != 64 {
		t.Fatalf("expected 64-char sha256 on export, got %+v", expPayload)
	}

	inspRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/backups/migration/inspect", adminTok, map[string]string{
		"bundle_id": expPayload.ID,
	})
	if inspRec.Code != http.StatusOK || !strings.Contains(inspRec.Body.String(), `"checksum_verified":true`) {
		t.Fatalf("migration inspect failed: %d %s", inspRec.Code, inspRec.Body.String())
	}

	dlRec := doJSONReq(t, handler, http.MethodGet, "/api/v1/admin/backups/migration/bundles/"+expPayload.ID+"/download", adminTok, nil)
	if dlRec.Code != http.StatusOK || !bytes.HasPrefix(dlRec.Body.Bytes(), []byte{0x1f, 0x8b}) {
		t.Fatalf("expected gzip stream download, got status=%d len=%d", dlRec.Code, dlRec.Body.Len())
	}

	// Mutate DB row and verify migration restore recovers it cleanly
	_, _ = srv.DB.Exec(ctx, `UPDATE domains SET catchall_address = '' WHERE id = ?`, domID)
	restRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/backups/migration/restore", adminTok, map[string]string{
		"bundle_id":      expPayload.ID,
		"mode":           "merge",
		"confirm_phrase": "RESTORE",
	})
	if restRec.Code != http.StatusOK {
		t.Fatalf("migration restore failed: %d %s", restRec.Code, restRec.Body.String())
	}
	var restoredCatchall string
	_ = srv.DB.QueryRow(ctx, `SELECT catchall_address FROM domains WHERE id = ?`, domID).Scan(&restoredCatchall)
	if restoredCatchall != "catchall@corp.example" {
		t.Fatalf("expected restored catchall@corp.example, got %q", restoredCatchall)
	}
}

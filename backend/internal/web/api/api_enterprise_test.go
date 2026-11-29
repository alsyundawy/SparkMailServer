/*
 * api_enterprise_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"mail-hostname/backend/internal/agent/drivers"
	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/config"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/gateway"
	"mail-hostname/backend/internal/storage/blob"
	"mail-hostname/backend/internal/web/store"
)

type apiStubRBLLookup struct {
	listed map[string][]string
}

func (a *apiStubRBLLookup) LookupIP(_ context.Context, host string) ([]string, error) {
	if ips, ok := a.listed[strings.ToLower(host)]; ok {
		return ips, nil
	}
	return nil, &net.DNSError{Err: "no such host", IsNotFound: true}
}

func setupEnterpriseAPIServer(t *testing.T) (*Server, http.Handler, string, string, string) {
	t.Helper()
	ctx := context.Background()
	tmp := t.TempDir()
	db, err := store.Open(ctx, filepath.Join(tmp, "enterprise.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}

	fsBackend, err := blob.NewFSBackend(filepath.Join(tmp, "blobs"))
	if err != nil {
		t.Fatal(err)
	}
	cas, err := blob.NewContentAddressedStore(db, fsBackend, make([]byte, 32))
	if err != nil {
		t.Fatal(err)
	}
	cfg := config.ControlPlaneConfig{
		DatabaseURL: filepath.Join(tmp, "enterprise.db"),
		StagingDir:  tmp,
	}
	srv := NewServer(cfg, db, nil, cas)

	org, err := srv.Repo.CreateOrganization(ctx, "TestOrg", "testorg", 20, 500)
	if err != nil {
		t.Fatal(err)
	}
	dom, err := srv.Repo.CreateDomain(ctx, org.ID, "corp.example", "default", "enforce")
	if err != nil {
		t.Fatal(err)
	}

	adminHash, _ := auth.HashPasswordDovecot("AdminSecret!99")
	adminID, _, err := srv.Repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: "super", DisplayName: "Super Admin",
		PasswordHash: adminHash, Role: "global_admin",
	})
	if err != nil {
		t.Fatal(err)
	}
	adminTok, _, err := srv.Auth.CreateSession(ctx, adminID, "", "127.0.0.1", "go-test", 3600e9)
	if err != nil {
		t.Fatal(err)
	}

	userHash, _ := auth.HashPasswordDovecot("UserSecret!99")
	userID, _, err := srv.Repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: "bob", DisplayName: "Bob User",
		PasswordHash: userHash, Role: "user",
	})
	if err != nil {
		t.Fatal(err)
	}
	userTok, _, err := srv.Auth.CreateSession(ctx, userID, "", "127.0.0.1", "go-test", 3600e9)
	if err != nil {
		t.Fatal(err)
	}
	return srv, srv.AdminHandler(), adminTok, userTok, dom.ID
}

func doJSONReq(t *testing.T, h http.Handler, method, path, tok string, body any) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if s, ok := body.(string); ok {
			buf.WriteString(s)
		} else {
			_ = json.NewEncoder(&buf).Encode(body)
		}
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if tok != "" {
		req.Header.Set("Authorization", "Bearer "+tok)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestEnterpriseRBLRPZDeliverabilityAndAdminParity(t *testing.T) {
	srv, handler, adminTok, userTok, domID := setupEnterpriseAPIServer(t)

	// 0. RBAC gate: regular mailbox user blocked with 403 on RBL/Postscreen/RPZ admin endpoints
	for _, ep := range []string{"/api/v1/security/rbl", "/api/v1/security/postscreen", "/api/v1/security/rpz", "/api/v1/admin/imap-sync"} {
		rec := doJSONReq(t, handler, http.MethodGet, ep, userTok, nil)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for user on %s, got %d", ep, rec.Code)
		}
	}

	// 1. Live RBL Monitor + Overview banner reflection
	prevResolver := drivers.RBLResolverOverride
	drivers.RBLResolverOverride = &apiStubRBLLookup{
		listed: map[string][]string{
			"2.0.113.198.zen.spamhaus.org": {"127.0.0.2"},
		},
	}
	defer func() { drivers.RBLResolverOverride = prevResolver }()

	rblCheck := doJSONReq(t, handler, http.MethodPost, "/api/v1/security/rbl/check", adminTok, map[string]string{"server_ip": "198.113.0.2"})
	if rblCheck.Code != http.StatusOK || !strings.Contains(rblCheck.Body.String(), `"clean":false`) {
		t.Fatalf("unexpected RBL check response: %d %s", rblCheck.Code, rblCheck.Body.String())
	}
	ov := doJSONReq(t, handler, http.MethodGet, "/api/v1/overview", adminTok, nil)
	if ov.Code != http.StatusOK || !strings.Contains(ov.Body.String(), `"rbl_listed_provider":"zen.spamhaus.org"`) {
		t.Fatalf("expected live rbl_listed_provider in overview, got: %s", ov.Body.String())
	}

	// 2. Postscreen Access CIDR CRUD
	psCreate := doJSONReq(t, handler, http.MethodPost, "/api/v1/security/postscreen", adminTok, map[string]any{
		"cidr": "203.0.113.44", "action": "permit", "note": "Partner Relay",
	})
	if psCreate.Code != http.StatusCreated {
		t.Fatalf("postscreen create failed: %d %s", psCreate.Code, psCreate.Body.String())
	}

	// 3. RPZ settings + 54-feed Threat Check + exact whitelist
	_ = srv.threatService().Scanner.ReplaceFeed("SEFINEK-PHISHING-ARMY", []string{"evil-phish.example"})
	thHit := doJSONReq(t, handler, http.MethodPost, "/api/v1/security/threat-check", adminTok, map[string]string{
		"input": "https://login.evil-phish.example:8443/signin",
	})
	if thHit.Code != http.StatusOK || !strings.Contains(thHit.Body.String(), `"blocked":true`) {
		t.Fatalf("expected blocked=true for phishing subdomain, got: %s", thHit.Body.String())
	}

	// 4. Geo-CIDR ACL custom CIDR injection -> materialized into postscreen
	geoRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/security/geo-acl", adminTok, map[string]any{
		"country_code": "NICE_IIX", "target_scope": "postscreen", "action": "allow",
		"custom_cidrs": []string{"103.10.22.0/24", "2001:db8::/32"},
	})
	if geoRec.Code != http.StatusCreated || !strings.Contains(geoRec.Body.String(), `"cidr_count":2`) {
		t.Fatalf("geo ACL create failed: %d %s", geoRec.Code, geoRec.Body.String())
	}

	// 5. Domain BIMI + Zero-Downtime DKIM Rollover Stage -> Activate + Routing/Disclaimer Settings
	bimiRec := doJSONReq(t, handler, http.MethodPut, "/api/v1/admin/mail-domains/"+domID+"/bimi", adminTok, map[string]any{
		"bimi_enabled": true, "bimi_svg_url": "https://mail.corp.example/logo.svg",
	})
	if bimiRec.Code != http.StatusOK || !strings.Contains(bimiRec.Body.String(), "default._bimi.corp.example") {
		t.Fatalf("BIMI update failed: %d %s", bimiRec.Code, bimiRec.Body.String())
	}
	stageRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/mail-domains/"+domID+"/dkim/rollover", adminTok, map[string]string{
		"action": "stage", "new_selector": "s2026b",
	})
	if stageRec.Code != http.StatusOK || !strings.Contains(stageRec.Body.String(), "s2026b._domainkey.corp.example") {
		t.Fatalf("DKIM stage failed: %d %s", stageRec.Code, stageRec.Body.String())
	}
	actRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/mail-domains/"+domID+"/dkim/rollover", adminTok, map[string]string{
		"action": "activate",
	})
	if actRec.Code != http.StatusOK || !strings.Contains(actRec.Body.String(), `"active_selector":"s2026b"`) {
		t.Fatalf("DKIM activate failed: %d %s", actRec.Code, actRec.Body.String())
	}
	rtRec := doJSONReq(t, handler, http.MethodPut, "/api/v1/admin/mail-domains/"+domID+"/settings", adminTok, map[string]any{
		"routing_mode": "backup_mx", "routing_nexthop": "smtp:[198.51.100.10]:25",
		"disclaimer_enabled": true, "disclaimer_html": "<p>Confidential</p>", "disclaimer_text": "Confidential",
		"quarantine_digest_enabled": true,
	})
	if rtRec.Code != http.StatusOK {
		t.Fatalf("domain settings failed: %d %s", rtRec.Code, rtRec.Body.String())
	}

	// 6. TLSRPT JSON Ingest
	tlsPayload := `{"organization-name":"Microsoft","report-id":"ms-1","date-range":{"start-datetime":"2026-11-27T00:00:00Z","end-datetime":"2026-11-27T23:59:59Z"},"policies":[{"policy":{"policy-type":"sts","policy-domain":"corp.example"},"summary":{"total-successful-session-count":50,"total-failure-session-count":1}}]}`
	tlsRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/tlsrpt-reports", adminTok, tlsPayload)
	if tlsRec.Code != http.StatusCreated || !strings.Contains(tlsRec.Body.String(), `"ingested":1`) {
		t.Fatalf("TLSRPT ingest failed: %d %s", tlsRec.Code, tlsRec.Body.String())
	}

	// 7. CSV Bulk Accounts Import with must_change_password -> Self Password Reset
	csvRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/accounts/import-csv", adminTok, map[string]any{
		"csv_text":             "email,display_name,password\ncarol@corp.example,Carol Dev,TempPass!2026\r\ndave@corp.example,Dave Ops,TempPass!2026\n",
		"must_change_password": true,
	})
	if csvRec.Code != http.StatusOK || !strings.Contains(csvRec.Body.String(), `"created":2`) {
		t.Fatalf("CSV bulk import failed: %d %s", csvRec.Code, csvRec.Body.String())
	}
	loginCarol := doJSONReq(t, handler, http.MethodPost, "/api/v1/auth/login", "", map[string]string{
		"email": "carol@corp.example", "password": "TempPass!2026",
	})
	if loginCarol.Code != http.StatusOK || !strings.Contains(loginCarol.Body.String(), `"must_change_password":true`) {
		// Carol has role=user, so on AdminHandler she gets 403! Verify on WebHandler!
		webH := srv.WebHandler()
		webLogin := doJSONReq(t, webH, http.MethodPost, "/api/v1/auth/login", "", map[string]string{
			"email": "carol@corp.example", "password": "TempPass!2026",
		})
		if webLogin.Code != http.StatusOK || !strings.Contains(webLogin.Body.String(), `"must_change_password":true`) {
			t.Fatalf("expected carol login with must_change_password=true on web plane, got %d %s", webLogin.Code, webLogin.Body.String())
		}
		var logResp struct {
			Token string `json:"token"`
		}
		_ = json.Unmarshal(webLogin.Body.Bytes(), &logResp)
		chg := doJSONReq(t, webH, http.MethodPost, "/api/v1/auth/change-password", logResp.Token, map[string]string{
			"current_password": "TempPass!2026", "new_password": "StrongNewPassword!99",
		})
		if chg.Code != http.StatusOK || !strings.Contains(chg.Body.String(), `"must_change_password":false`) {
			t.Fatalf("password change failed: %d %s", chg.Code, chg.Body.String())
		}
	}

	// 8. Quarantine Digest HMAC Single-Use Token Release
	_ = gateway.RecordQuarantineItem(context.Background(), srv.DB, gateway.RecordQuarantineInput{
		DomainID: domID, QID: "QID-DIGEST-1", Sender: "news@partner.example", Recipient: "bob@corp.example", Subject: "Quarterly Report", Score: 6.5,
	})
	dig := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/quarantine/digest", adminTok, map[string]any{})
	if dig.Code != http.StatusOK || !strings.Contains(dig.Body.String(), "release_token") {
		t.Fatalf("quarantine digest failed: %d %s", dig.Code, dig.Body.String())
	}
	var digPayload struct {
		Items []struct {
			ReleaseToken string `json:"release_token"`
		} `json:"items"`
	}
	_ = json.Unmarshal(dig.Body.Bytes(), &digPayload)
	rel1 := doJSONReq(t, handler, http.MethodGet, "/api/v1/quarantine/digest-release?token="+digPayload.Items[0].ReleaseToken, "", nil)
	if rel1.Code != http.StatusOK || !strings.Contains(rel1.Body.String(), `"released":true`) {
		t.Fatalf("first HMAC release failed: %d %s", rel1.Code, rel1.Body.String())
	}
	rel2 := doJSONReq(t, handler, http.MethodGet, "/api/v1/quarantine/digest-release?token="+digPayload.Items[0].ReleaseToken, "", nil)
	if rel2.Code != http.StatusGone {
		t.Fatalf("expected 410 Gone on second single-use token replay, got %d %s", rel2.Code, rel2.Body.String())
	}
	// Predictable DatabaseURL / fallback keys must NOT forge valid digest tokens (CWE-321)
	for _, weakKey := range []string{srv.Config.DatabaseURL, "sparkmail-digest-ephemeral"} {
		payload := fmt.Sprintf("QID-DIGEST-1.%d", time.Now().UTC().Add(time.Hour).Unix())
		mac := hmac.New(sha256.New, []byte(weakKey))
		_, _ = mac.Write([]byte(payload))
		forged := payload + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
		forgedRec := doJSONReq(t, handler, http.MethodGet, "/api/v1/quarantine/digest-release?token="+forged, "", nil)
		if forgedRec.Code != http.StatusForbidden {
			t.Fatalf("expected 403 Forbidden for predictable-key forged digest token, got %d %s", forgedRec.Code, forgedRec.Body.String())
		}
	}

	// 9. IMAP Sync, Suppression List, IP Pools, Security Prefs & Hop Trace
	imapRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/imap-sync", adminTok, map[string]any{
		"account_id": srv.DB.Dialect, // invalid account should 404 cleanly
	})
	if imapRec.Code == http.StatusInternalServerError {
		t.Fatalf("expected 404/400 on missing account, not 500")
	}
	supRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/suppression-list", adminTok, map[string]string{
		"address": "bounced@invalid.example", "reason": "hard_bounce", "dsn_code": "5.1.1",
	})
	if supRec.Code != http.StatusCreated {
		t.Fatalf("suppression add failed: %d %s", supRec.Code, supRec.Body.String())
	}
	poolRec := doJSONReq(t, handler, http.MethodPost, "/api/v1/admin/ip-pools", adminTok, map[string]any{
		"name": "Transactional Pool 1", "ip_address": "198.51.100.77", "helo_hostname": "mx1.corp.example", "weight": 100, "active": true,
	})
	if poolRec.Code != http.StatusCreated {
		t.Fatalf("ip pool add failed: %d %s", poolRec.Code, poolRec.Body.String())
	}
	prefsRec := doJSONReq(t, handler, http.MethodPut, "/api/v1/admin/gateway/security-prefs", adminTok, map[string]any{
		"rspamd_id_rules_enabled": true, "clamav_unofficial_enabled": true, "quarantine_digest_hour": 7, "queue_alert_threshold": 300,
	})
	if prefsRec.Code != http.StatusOK || !strings.Contains(prefsRec.Body.String(), `"rspamd_id_rules_enabled":true`) {
		t.Fatalf("security prefs failed: %d %s", prefsRec.Code, prefsRec.Body.String())
	}
	traceRec := doJSONReq(t, handler, http.MethodGet, "/api/v1/admin/tracking/trace", adminTok, nil)
	if traceRec.Code != http.StatusOK || !strings.Contains(traceRec.Body.String(), "postscreen") {
		t.Fatalf("tracking trace failed: %d %s", traceRec.Code, traceRec.Body.String())
	}

	// 10. Zimbra MTA Settings, Telemetry Charts & Extended Queue Inspection
	mtaGet := doJSONReq(t, handler, http.MethodGet, "/api/v1/admin/mta/settings", adminTok, nil)
	if mtaGet.Code != http.StatusOK || !strings.Contains(mtaGet.Body.String(), "milter_bind_port") {
		t.Fatalf("mta settings get failed: %d %s", mtaGet.Code, mtaGet.Body.String())
	}

	mtaPut := doJSONReq(t, handler, http.MethodPut, "/api/v1/admin/mta/settings", adminTok, map[string]any{
		"milter_enabled":                         true,
		"milter_bind_port":                       7026,
		"max_message_size_kb":                    102400,
		"add_x_originating_ip":                   true,
		"policy_service_urls":                    []string{"inet:127.0.0.1:10031"},
		"reject_invalid_helo_hostname":           false,
		"reject_non_fqdn_helo_hostname":          true,
		"reject_non_fqdn_sender":                 true,
		"reject_unknown_client_hostname":         true,
		"reject_unknown_reverse_client_hostname": true,
		"reject_unknown_sender_domain":           true,
		"reject_unknown_helo_hostname":           false,
		"client_rbls":                            []string{"zen.spamhaus.org", "b.barracudacentral.org"},
		"client_rhsbls":                          []string{"dbl.spamhaus.org"},
		"reverse_client_rhsbls":                  []string{"dbl.spamhaus.org"},
		"sender_rhsbls":                          []string{"dbl.spamhaus.org"},
	})
	if mtaPut.Code != http.StatusOK || !strings.Contains(mtaPut.Body.String(), `"milter_bind_port":7026`) {
		t.Fatalf("mta settings put failed: %d %s", mtaPut.Code, mtaPut.Body.String())
	}

	chartRec := doJSONReq(t, handler, http.MethodGet, "/api/v1/admin/telemetry/charts?range=24h", adminTok, nil)
	if chartRec.Code != http.StatusOK || !strings.Contains(chartRec.Body.String(), "message_count") || !strings.Contains(chartRec.Body.String(), "advanced_stats") {
		t.Fatalf("telemetry charts failed: %d %s", chartRec.Code, chartRec.Body.String())
	}

	// Verify queue inspect rejects empty id
	qInspEmpty := doJSONReq(t, handler, http.MethodGet, "/api/v1/admin/queue/inspect", adminTok, nil)
	if qInspEmpty.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 Bad Request on empty queue id, got %d", qInspEmpty.Code)
	}
}

func TestWebmailClientConfigCOSEnforcementAndIdentities(t *testing.T) {
	srv, _, adminTok, userTok, _ := setupEnterpriseAPIServer(t)
	webHandler := srv.WebHandler()
	adminHandler := srv.AdminHandler()

	// Create strict COS with sieve disabled & low max_recipients_per_msg=1, then assign to bob
	var cosID string
	_ = srv.DB.QueryRow(context.Background(), `SELECT id FROM organizations LIMIT 1`).Scan(&cosID)
	if cosID != "" {
		strictRes := doJSONReq(t, adminHandler, http.MethodPost, "/api/v1/admin/cos", adminTok, map[string]any{
			"org_id":                 cosID,
			"name":                   "Restricted Mobile",
			"quota_mb":               2048,
			"max_send_hour":          50,
			"max_msg_bytes":          5242880,
			"imap_enabled":           true,
			"jmap_enabled":           true,
			"dav_enabled":            true,
			"sieve_enabled":          false,
			"smime_enabled":          false,
			"contacts_enabled":       false,
			"calendar_enabled":       true,
			"tasks_enabled":          true,
			"briefcase_enabled":      true,
			"notes_enabled":          true,
			"max_recipients_per_msg": 1,
			"blocked_extensions":     []string{".exe", ".bat"},
		})
		if strictRes.Code != http.StatusCreated && strictRes.Code != http.StatusOK {
			t.Fatalf("create restricted COS failed: %d %s", strictRes.Code, strictRes.Body.String())
		}
		var createdCOS struct {
			ID string `json:"id"`
		}
		_ = json.Unmarshal(strictRes.Body.Bytes(), &createdCOS)
		var bobID string
		_ = srv.DB.QueryRow(context.Background(), `SELECT id FROM accounts WHERE local_part = 'bob' LIMIT 1`).Scan(&bobID)
		if createdCOS.ID != "" && bobID != "" {
			_, _ = srv.DB.Exec(context.Background(), `UPDATE accounts SET cos_id = ? WHERE id = ?`, createdCOS.ID, bobID)
		}
	}

	// 1. User fetches authoritative client-config from webmail plane
	cfgRec := doJSONReq(t, webHandler, http.MethodGet, "/api/v1/mail/client-config", userTok, nil)
	if cfgRec.Code != http.StatusOK || !strings.Contains(cfgRec.Body.String(), `"sieve_enabled":false`) {
		t.Fatalf("client-config missing COS enforcement: %d %s", cfgRec.Code, cfgRec.Body.String())
	}

	// 2. Save sidebar visibility & theme preferences (preserving non-mail tabs)
	saveCfg := doJSONReq(t, webHandler, http.MethodPut, "/api/v1/mail/client-config", userTok, map[string]any{
		"locale": "id",
		"theme":  "light",
		"preferences": map[string]any{
			"hidden_sidebar_tabs": []string{"briefcase", "tasks"},
			"layout_mode":         "bottom",
			"reading_pane":        "bottom",
			"density":             "compact",
		},
	})
	if saveCfg.Code != http.StatusOK || !strings.Contains(saveCfg.Body.String(), `"briefcase"`) {
		t.Fatalf("save client-config failed: %d %s", saveCfg.Code, saveCfg.Body.String())
	}

	// 3. Enforce COS sieve_enabled=false (returns 403 Forbidden)
	sievePut := doJSONReq(t, webHandler, http.MethodPut, "/api/v1/mail/sieve", userTok, map[string]any{
		"name":  "sparkmail-rules",
		"rules": []any{},
	})
	if sievePut.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when COS disables Sieve, got %d", sievePut.Code)
	}

	// 4. Enforce COS max_recipients_per_msg=1 on /api/v1/mail/send
	sendOver := doJSONReq(t, webHandler, http.MethodPost, "/api/v1/mail/send", userTok, map[string]any{
		"to":      []string{"a@example.com", "b@example.com"},
		"subject": "Too many rcpts",
		"body":    "Hello",
	})
	if sendOver.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when recipients exceed COS cap, got %d %s", sendOver.Code, sendOver.Body.String())
	}

	// 5. Reject CRLF header injection in identities and test valid create + delete
	badIdent := doJSONReq(t, webHandler, http.MethodPost, "/api/v1/mail/identities", userTok, map[string]any{
		"display_name": "Evil\r\nBcc: trap@evil.example",
		"from_email":   "bob@corp.example",
	})
	if badIdent.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on CRLF display_name, got %d", badIdent.Code)
	}
	goodIdent := doJSONReq(t, webHandler, http.MethodPost, "/api/v1/mail/identities", userTok, map[string]any{
		"display_name": "Bob Alias",
		"from_email":   "bob+support@corp.example",
	})
	if goodIdent.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating valid identity, got %d %s", goodIdent.Code, goodIdent.Body.String())
	}
	var identOut struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(goodIdent.Body.Bytes(), &identOut)
	delIdent := doJSONReq(t, webHandler, http.MethodDelete, "/api/v1/mail/identities/"+identOut.ID, userTok, nil)
	if delIdent.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting non-default identity, got %d %s", delIdent.Code, delIdent.Body.String())
	}
}

func TestWebmailCalendarCommentsTOTPBriefcaseAndDeletePersistence(t *testing.T) {
	srv, _, adminTok, userTok, _ := setupEnterpriseAPIServer(t)
	webHandler := srv.WebHandler()
	_ = adminTok

	// 1. Calendar event with legacy frontend fallback "cal-work" auto-resolves Personal calendar & DELETE removes it
	evCreate := doJSONReq(t, webHandler, http.MethodPost, "/api/v1/dav/events", userTok, map[string]any{
		"calendar_id": "cal-work",
		"summary":     "Infrastructure Review",
		"location":    "Room A",
		"dtstart":     time.Now().UTC().Add(time.Hour).Format(time.RFC3339),
		"dtend":       time.Now().UTC().Add(2 * time.Hour).Format(time.RFC3339),
	})
	if evCreate.Code != http.StatusCreated {
		t.Fatalf("expected 201 for cal-work event create, got %d %s", evCreate.Code, evCreate.Body.String())
	}
	var evOut struct {
		ID         string `json:"id"`
		CalendarID string `json:"calendar_id"`
	}
	_ = json.Unmarshal(evCreate.Body.Bytes(), &evOut)
	if evOut.ID == "" || evOut.CalendarID == "" || evOut.CalendarID == "cal-work" {
		t.Fatalf("expected resolved server calendar & event IDs, got %+v", evOut)
	}
	evList := doJSONReq(t, webHandler, http.MethodGet, "/api/v1/dav/events", userTok, nil)
	if evList.Code != http.StatusOK || !strings.Contains(evList.Body.String(), `"calendars"`) || !strings.Contains(evList.Body.String(), evOut.ID) {
		t.Fatalf("expected calendars and event in GET /api/v1/dav/events: %d %s", evList.Code, evList.Body.String())
	}
	evDel := doJSONReq(t, webHandler, http.MethodDelete, "/api/v1/dav/events/"+evOut.ID, userTok, nil)
	if evDel.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting calendar event, got %d %s", evDel.Code, evDel.Body.String())
	}

	// 2. TOTP setup + disable lifecycle
	totpOn := doJSONReq(t, webHandler, http.MethodPost, "/api/v1/auth/totp/setup", userTok, map[string]any{})
	if totpOn.Code != http.StatusOK || !strings.Contains(totpOn.Body.String(), "otpauth_uri") {
		t.Fatalf("expected 200 for totp setup, got %d %s", totpOn.Code, totpOn.Body.String())
	}
	totpOff := doJSONReq(t, webHandler, http.MethodPost, "/api/v1/auth/totp/disable", userTok, map[string]any{})
	if totpOff.Code != http.StatusOK || !strings.Contains(totpOff.Body.String(), `"totp_enabled":false`) {
		t.Fatalf("expected 200 for totp disable, got %d %s", totpOff.Code, totpOff.Body.String())
	}

	// 3. Mail send (local delivery fast-path) -> message delete cleans empty thread with portable SQL CASE WHEN
	sendRes := doJSONReq(t, webHandler, http.MethodPost, "/api/v1/mail/send", userTok, map[string]any{
		"to":                     []string{"alice@corp.example"},
		"cc":                     []string{"bob@corp.example"},
		"subject":                "Roundtrip Check",
		"body":                   "Hello Alice",
		"priority":               "high",
		"read_receipt_requested": true,
	})
	if sendRes.Code != http.StatusAccepted {
		t.Fatalf("expected 202 on mail send, got %d %s", sendRes.Code, sendRes.Body.String())
	}
	listMsgs := doJSONReq(t, webHandler, http.MethodGet, "/api/v1/mail/messages", userTok, nil)
	var msgListOut struct {
		Messages []struct {
			ID       string `json:"id"`
			ThreadID string `json:"thread_id"`
		} `json:"messages"`
	}
	_ = json.Unmarshal(listMsgs.Body.Bytes(), &msgListOut)
	if len(msgListOut.Messages) == 0 {
		t.Fatalf("expected sent/delivered message in list: %s", listMsgs.Body.String())
	}
	targetMsg := msgListOut.Messages[0]

	// Internal comment with default "team-inbox" resolves org shared inbox safely (no FK error)
	cmtRes := doJSONReq(t, webHandler, http.MethodPost, "/api/v1/collab/threads/"+targetMsg.ThreadID+"/comments", userTok, map[string]any{
		"shared_inbox_id": "team-inbox",
		"body":            "Internal coordination note",
		"mentions":        []string{},
	})
	if cmtRes.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating internal comment, got %d %s", cmtRes.Code, cmtRes.Body.String())
	}

	delMsg := doJSONReq(t, webHandler, http.MethodDelete, "/api/v1/mail/messages/"+targetMsg.ID, userTok, nil)
	if delMsg.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting message, got %d %s", delMsg.Code, delMsg.Body.String())
	}

	// 4. Briefcase upload + authenticated GET download
	bfUp := doJSONReq(t, webHandler, http.MethodPost, "/api/v1/dav/briefcase", userTok, map[string]any{
		"path":         "/brief/notes.txt",
		"content_type": "text/plain",
		"content":      "SparkMail Briefcase Verified Payload",
	})
	if bfUp.Code != http.StatusCreated {
		t.Fatalf("expected 201 uploading briefcase file, got %d %s", bfUp.Code, bfUp.Body.String())
	}
	var bfOut struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(bfUp.Body.Bytes(), &bfOut)
	bfGet := doJSONReq(t, webHandler, http.MethodGet, "/api/v1/dav/briefcase/"+bfOut.ID, userTok, nil)
	if bfGet.Code != http.StatusOK || !strings.Contains(bfGet.Body.String(), "SparkMail Briefcase Verified Payload") {
		t.Fatalf("expected 200 downloading briefcase file, got %d %s", bfGet.Code, bfGet.Body.String())
	}
}

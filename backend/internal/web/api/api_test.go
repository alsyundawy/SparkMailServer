/*
 * api_test.go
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
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/config"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/storage/blob"
	"mail-hostname/backend/internal/web/store"
)

func TestFullHTTPAPIRBACEndpointsAuditAndWSOrigin(t *testing.T) {
	ctx := context.Background()
	tmp := t.TempDir()
	db, err := store.Open(ctx, filepath.Join(tmp, "api.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}

	fs, _ := blob.NewFSBackend(filepath.Join(tmp, "blobs"))
	cas, _ := blob.NewContentAddressedStore(db, fs, bytes.Repeat([]byte{0x77}, 32))
	cfg := config.DefaultConfig()
	srv := NewServer(cfg, db, nil, cas)

	orgA, _ := srv.Repo.CreateOrganization(ctx, "Org Alpha", "org-a", 10, 100)
	orgB, _ := srv.Repo.CreateOrganization(ctx, "Org Beta", "org-b", 10, 100)
	domA, _ := srv.Repo.CreateDomain(ctx, orgA.ID, "a.example.com", "default", "testing")
	domB, _ := srv.Repo.CreateDomain(ctx, orgB.ID, "b.example.com", "default", "testing")
	hash, _ := auth.HashPasswordDovecot("AdminSecret#2026")
	_, gEmail, _ := srv.Repo.CreateAccount(ctx, core.AccountInput{
		OrgID: orgA.ID, DomainID: domA.ID, LocalPart: "super", DisplayName: "Super", PasswordHash: hash, Role: core.RoleGlobalAdmin,
	})
	_, bEmail, _ := srv.Repo.CreateAccount(ctx, core.AccountInput{
		OrgID: orgB.ID, DomainID: domB.ID, LocalPart: "domb", DisplayName: "DomB", PasswordHash: hash, Role: core.RoleDomainAdmin,
	})

	handler := srv.Handler()

	// 1. Login Global Admin
	loginRec := httptest.NewRecorder()
	loginReq := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"`+gEmail+`","password":"AdminSecret#2026"}`))
	handler.ServeHTTP(loginRec, loginReq)
	if loginRec.Code != http.StatusOK {
		t.Fatalf("expected HTTP 200 login, got %d: %s", loginRec.Code, loginRec.Body.String())
	}
	var loginPayload struct {
		Token     string `json:"token"`
		CSRFToken string `json:"csrf_token"`
	}
	_ = json.Unmarshal(loginRec.Body.Bytes(), &loginPayload)
	if loginPayload.Token == "" || loginPayload.CSRFToken == "" {
		t.Fatalf("missing session or csrf token from login response")
	}

	// 2. Login Domain B Admin & verify Anti-IDOR blocks deleting Domain A
	loginBRec := httptest.NewRecorder()
	handler.ServeHTTP(loginBRec, httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"`+bEmail+`","password":"AdminSecret#2026"}`)))
	var loginBPayload struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(loginBRec.Body.Bytes(), &loginBPayload)

	idorReq := httptest.NewRequest(http.MethodDelete, "/api/v1/admin/mail-domains/"+domA.ID, nil)
	idorReq.Header.Set("Authorization", "Bearer "+loginBPayload.Token)
	idorRec := httptest.NewRecorder()
	handler.ServeHTTP(idorRec, idorReq)
	if idorRec.Code != http.StatusForbidden {
		t.Fatalf("expected HTTP 403 anti-IDOR block on cross-domain deletion, got %d: %s", idorRec.Code, idorRec.Body.String())
	}

	// 3. Create COS, Shared Inbox, Briefcase Upload & Audit Chain Verification
	authedReq := func(method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
		req.Header.Set("Authorization", "Bearer "+loginPayload.Token)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec
	}

	anonSessRec := httptest.NewRecorder()
	handler.ServeHTTP(anonSessRec, httptest.NewRequest(http.MethodGet, "/api/v1/auth/session", nil))
	if anonSessRec.Code != http.StatusOK || !strings.Contains(anonSessRec.Body.String(), `"authenticated":false`) {
		t.Fatalf("expected anonymous /api/v1/auth/session to return 200 authenticated=false, got: %d %s", anonSessRec.Code, anonSessRec.Body.String())
	}

	if rec := authedReq(http.MethodPatch, "/api/user/v1/profile/preferences", `{"locale":"id","theme":"light"}`); rec.Code != http.StatusOK {
		t.Fatalf("profile preferences update failed: %d %s", rec.Code, rec.Body.String())
	}
	if sessRec := authedReq(http.MethodGet, "/api/v1/auth/session", ""); sessRec.Code != http.StatusOK ||
		!strings.Contains(sessRec.Body.String(), `"authenticated":true`) ||
		!strings.Contains(sessRec.Body.String(), `"locale":"id"`) {
		t.Fatalf("expected authenticated /api/v1/auth/session with updated locale, got: %d %s", sessRec.Code, sessRec.Body.String())
	}
	if meRec := authedReq(http.MethodGet, "/api/v1/auth/me", ""); meRec.Code != http.StatusOK || !strings.Contains(meRec.Body.String(), `"locale":"id"`) {
		t.Fatalf("expected locale id persisted in /api/v1/auth/me, got: %d %s", meRec.Code, meRec.Body.String())
	}
	if rec := authedReq(http.MethodGet, "/api/v1/overview", ""); rec.Code != http.StatusOK ||
		!strings.Contains(rec.Body.String(), `"domains_total":`) {
		t.Fatalf("overview failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := authedReq(http.MethodGet, "/api/v1/admin/quarantine", ""); rec.Code != http.StatusOK ||
		!strings.Contains(rec.Body.String(), `"items":[]`) {
		t.Fatalf("expected non-nil empty quarantine slice, got: %d %s", rec.Code, rec.Body.String())
	}

	// Browser Cookie + CSRF + Fetch Metadata enforcement check
	var sessionCookie *http.Cookie
	for _, c := range loginRec.Result().Cookies() {
		if c.Name == "sms_session" {
			sessionCookie = c
		}
	}
	if sessionCookie == nil || sessionCookie.Value == "" || !sessionCookie.HttpOnly || !sessionCookie.Secure {
		t.Fatalf("expected hardened HttpOnly+Secure sms_session cookie on login")
	}
	crossReq := httptest.NewRequest(http.MethodPatch, "/api/user/v1/profile/preferences", bytes.NewBufferString(`{"locale":"en"}`))
	crossReq.AddCookie(sessionCookie)
	crossReq.Header.Set("Sec-Fetch-Site", "cross-site")
	crossReq.Header.Set("X-CSRF-Token", loginPayload.CSRFToken)
	crossRec := httptest.NewRecorder()
	handler.ServeHTTP(crossRec, crossReq)
	if crossRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 cross-site Fetch Metadata block, got %d", crossRec.Code)
	}
	sameReq := httptest.NewRequest(http.MethodPatch, "/api/user/v1/profile/preferences", bytes.NewBufferString(`{"locale":"en"}`))
	sameReq.AddCookie(sessionCookie)
	sameReq.Header.Set("Sec-Fetch-Site", "same-origin")
	sameReq.Header.Set("X-CSRF-Token", loginPayload.CSRFToken)
	sameRec := httptest.NewRecorder()
	handler.ServeHTTP(sameRec, sameReq)
	if sameRec.Code != http.StatusOK {
		t.Fatalf("expected 200 same-origin cookie+CSRF update, got %d: %s", sameRec.Code, sameRec.Body.String())
	}

	if rec := authedReq(http.MethodPost, "/api/v1/admin/cos", `{"name":"Gold","quota_mb":10240}`); rec.Code != http.StatusCreated {
		t.Fatalf("COS creation failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := authedReq(http.MethodPost, "/api/v1/collab/shared-inboxes", `{"address":"support@a.example.com","display_name":"Support"}`); rec.Code != http.StatusCreated {
		t.Fatalf("shared inbox creation failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := authedReq(http.MethodPost, "/api/v1/dav/briefcase", `{"path":"/hello.txt","content_type":"text/plain","content":"SparkMail"}`); rec.Code != http.StatusCreated {
		t.Fatalf("briefcase upload failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := authedReq(http.MethodGet, "/api/v1/dav/briefcase", ""); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "hello.txt") {
		t.Fatalf("briefcase GET list failed: %d %s", rec.Code, rec.Body.String())
	}
	verifyRec := authedReq(http.MethodGet, "/api/v1/admin/audit-logs/verify", "")
	if verifyRec.Code != http.StatusOK || !strings.Contains(verifyRec.Body.String(), `"chain_valid":true`) {
		t.Fatalf("audit verify endpoint failed: %d %s", verifyRec.Code, verifyRec.Body.String())
	}

	// 4. WebSocket CSWSH Origin Guard & Strict CORS CWE-942 Verification
	wsReq := httptest.NewRequest(http.MethodGet, "/ws/presence", nil)
	wsReq.Host = "mail.example.com"
	wsReq.Header.Set("Origin", "https://evil-attacker.example")
	wsReq.Header.Set("Authorization", "Bearer "+loginPayload.Token)
	wsRec := httptest.NewRecorder()
	handler.ServeHTTP(wsRec, wsReq)
	if wsRec.Code != http.StatusForbidden {
		t.Fatalf("expected HTTP 403 CSWSH Origin rejection, got %d", wsRec.Code)
	}
	termWSReq := httptest.NewRequest(http.MethodGet, "/api/v1/terminal/ws", nil)
	termWSReq.Host = "mail.example.com:19443"
	termWSReq.Header.Set("Origin", "https://evil-attacker.example")
	termWSReq.Header.Set("Authorization", "Bearer "+loginPayload.Token)
	termWSRec := httptest.NewRecorder()
	handler.ServeHTTP(termWSRec, termWSReq)
	if termWSRec.Code != http.StatusForbidden {
		t.Fatalf("expected HTTP 403 terminal CSWSH Origin rejection, got %d", termWSRec.Code)
	}
	if gotACAO := termWSRec.Header().Get("Access-Control-Allow-Origin"); gotACAO != "" {
		t.Fatalf("expected untrusted HTTPS origin not to receive CORS allow-origin header, got %q", gotACAO)
	}
	sameHostReq := httptest.NewRequest(http.MethodGet, "/api/v1/overview", nil)
	sameHostReq.Host = "mail.example.com:19443"
	sameHostReq.Header.Set("Origin", "https://mail.example.com")
	sameHostReq.Header.Set("Authorization", "Bearer "+loginPayload.Token)
	sameHostRec := httptest.NewRecorder()
	handler.ServeHTTP(sameHostRec, sameHostReq)
	if sameHostRec.Header().Get("Access-Control-Allow-Origin") != "https://mail.example.com" {
		t.Fatalf("expected same-hostname HTTPS origin CORS header, got %q", sameHostRec.Header().Get("Access-Control-Allow-Origin"))
	}

	// 5. Strict Webmail (:80/:443) vs Admin (:19443) listener plane isolation
	webReq := func(method, target string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, target, nil)
		req.Header.Set("Authorization", "Bearer "+loginPayload.Token)
		rec := httptest.NewRecorder()
		srv.WebHandler().ServeHTTP(rec, req)
		return rec
	}
	admReq := func(method, target string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, target, nil)
		req.Header.Set("Authorization", "Bearer "+loginPayload.Token)
		rec := httptest.NewRecorder()
		srv.AdminHandler().ServeHTTP(rec, req)
		return rec
	}
	if rec := webReq(http.MethodGet, "/api/v1/overview"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected webmail plane to block /api/v1/overview with 403, got %d", rec.Code)
	}
	if rec := webReq(http.MethodGet, "/api/v1/admin/mail-domains"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected webmail plane to block admin domains with 403, got %d", rec.Code)
	}
	if rec := webReq(http.MethodGet, "/api/v1/mail/folders"); rec.Code != http.StatusOK {
		t.Fatalf("expected webmail plane to allow /api/v1/mail/folders, got %d", rec.Code)
	}
	if rec := admReq(http.MethodGet, "/api/v1/mail/folders"); rec.Code != http.StatusForbidden {
		t.Fatalf("expected admin plane to block /api/v1/mail/folders with 403, got %d", rec.Code)
	}
	if rec := admReq(http.MethodGet, "/api/v1/overview"); rec.Code != http.StatusOK {
		t.Fatalf("expected admin plane to allow /api/v1/overview, got %d", rec.Code)
	}

	// 6. Local-part single-match login + default folder seeding + org/domain IDs + Policyd/Amavis endpoints
	lpLoginRec := httptest.NewRecorder()
	handler.ServeHTTP(lpLoginRec, httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"super","password":"AdminSecret#2026"}`)))
	if lpLoginRec.Code != http.StatusOK {
		t.Fatalf("expected unambiguous local-part login to succeed, got %d: %s", lpLoginRec.Code, lpLoginRec.Body.String())
	}
	var lpResp struct {
		User struct {
			OrgID    string `json:"org_id"`
			DomainID string `json:"domain_id"`
			Email    string `json:"email"`
		} `json:"user"`
	}
	_ = json.Unmarshal(lpLoginRec.Body.Bytes(), &lpResp)
	if lpResp.User.OrgID != orgA.ID || lpResp.User.DomainID != domA.ID || lpResp.User.Email != gEmail {
		t.Fatalf("expected populated org_id/domain_id/email in login response, got: %+v", lpResp.User)
	}
	foldersRec := webReq(http.MethodGet, "/api/v1/mail/folders")
	if foldersRec.Code != http.StatusOK || !strings.Contains(foldersRec.Body.String(), `"INBOX"`) || !strings.Contains(foldersRec.Body.String(), `"Sent"`) {
		t.Fatalf("expected seeded INBOX/Sent folders on login, got %d: %s", foldersRec.Code, foldersRec.Body.String())
	}

	if rec := admReq(http.MethodGet, "/api/v1/admin/gateway/policyd"); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"defer_threshold"`) {
		t.Fatalf("expected policyd GET settings 200, got %d: %s", rec.Code, rec.Body.String())
	}
	simReq := httptest.NewRequest(http.MethodPost, "/api/v1/admin/gateway/policyd/simulate", bytes.NewBufferString(`{"client_address":"192.0.2.50","sender":"sender@example.org","recipient":"`+gEmail+`"}`))
	simReq.Header.Set("Authorization", "Bearer "+loginPayload.Token)
	simReq.Header.Set("Content-Type", "application/json")
	simRec := httptest.NewRecorder()
	srv.AdminHandler().ServeHTTP(simRec, simReq)
	if simRec.Code != http.StatusOK || !strings.Contains(simRec.Body.String(), `"verdict"`) {
		t.Fatalf("expected policyd simulate 200, got %d: %s", simRec.Code, simRec.Body.String())
	}
	if rec := admReq(http.MethodGet, "/api/v1/admin/gateway/amavis"); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"spam_tag2_level"`) {
		t.Fatalf("expected amavis GET policy 200, got %d: %s", rec.Code, rec.Body.String())
	}
	amaPut := httptest.NewRequest(http.MethodPut, "/api/v1/admin/gateway/amavis", bytes.NewBufferString(`{"enabled":true,"spam_tag_level":2.0,"spam_tag2_level":5.5,"spam_kill_level":8.0,"virus_quarantine_enabled":true,"banned_files_quarantine":true,"av_scan_enabled":true,"dkim_verify":true,"max_levels":14,"max_files":1500,"inet_socket_ports":"10024,10027","reinject_port":10028}`))
	amaPut.Header.Set("Authorization", "Bearer "+loginPayload.Token)
	amaPut.Header.Set("Content-Type", "application/json")
	amaPutRec := httptest.NewRecorder()
	srv.AdminHandler().ServeHTTP(amaPutRec, amaPut)
	if amaPutRec.Code != http.StatusOK {
		t.Fatalf("expected amavis PUT 200, got %d: %s", amaPutRec.Code, amaPutRec.Body.String())
	}

	// 7. Standard role="user" accounts can use WebHandler (:443) and are denied on AdminHandler (:19443)
	_, uEmail, _ := srv.Repo.CreateAccount(ctx, core.AccountInput{
		OrgID: orgA.ID, DomainID: domA.ID, LocalPart: "alice", DisplayName: "Alice", PasswordHash: hash, Role: core.RoleUser,
	})
	admUserLogin := httptest.NewRecorder()
	srv.AdminHandler().ServeHTTP(admUserLogin, httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"`+uEmail+`","password":"AdminSecret#2026"}`)))
	if admUserLogin.Code != http.StatusForbidden {
		t.Fatalf("expected HTTP 403 blocking role=user login on AdminHandler, got %d: %s", admUserLogin.Code, admUserLogin.Body.String())
	}
	webUserLogin := httptest.NewRecorder()
	srv.WebHandler().ServeHTTP(webUserLogin, httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"`+uEmail+`","password":"AdminSecret#2026"}`)))
	if webUserLogin.Code != http.StatusOK {
		t.Fatalf("expected HTTP 200 role=user login on WebHandler, got %d: %s", webUserLogin.Code, webUserLogin.Body.String())
	}
	var userTok struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(webUserLogin.Body.Bytes(), &userTok)
	admUserSessReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/session", nil)
	admUserSessReq.Header.Set("Authorization", "Bearer "+userTok.Token)
	admUserSessRec := httptest.NewRecorder()
	srv.AdminHandler().ServeHTTP(admUserSessRec, admUserSessReq)
	if !strings.Contains(admUserSessRec.Body.String(), `"authenticated":false`) {
		t.Fatalf("expected AdminHandler session check to deny role=user cookie/token, got: %s", admUserSessRec.Body.String())
	}
}

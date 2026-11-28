/*
 * api_modules_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestValidateWSOriginPorts(t *testing.T) {
	req19443 := httptest.NewRequest(http.MethodGet, "/api/v1/terminal/ws", nil)
	req19443.Host = "172.16.204.147:19443"
	req19443.Header.Set("Origin", "https://172.16.204.147:19443")
	if !ValidateWSOrigin(req19443) {
		t.Fatal("expected exact :19443 host and origin to validate cleanly")
	}

	reqMismatchedPort := httptest.NewRequest(http.MethodGet, "/api/v1/terminal/ws", nil)
	reqMismatchedPort.Host = "172.16.204.147"
	reqMismatchedPort.Header.Set("Origin", "https://172.16.204.147:19443")
	if ValidateWSOrigin(reqMismatchedPort) {
		t.Fatal("expected port mismatch when nginx omits :19443 to fail validation")
	}

	reqDefaultHTTPS := httptest.NewRequest(http.MethodGet, "/ws/presence", nil)
	reqDefaultHTTPS.Host = "mail.example.com"
	reqDefaultHTTPS.Header.Set("X-Forwarded-Proto", "https")
	reqDefaultHTTPS.Header.Set("Origin", "https://mail.example.com:443")
	if !ValidateWSOrigin(reqDefaultHTTPS) {
		t.Fatal("expected https default port 443 normalization to succeed")
	}

	reqEvil := httptest.NewRequest(http.MethodGet, "/api/v1/terminal/ws", nil)
	reqEvil.Host = "mail.example.com:19443"
	reqEvil.Header.Set("Origin", "https://evil.example:19443")
	if ValidateWSOrigin(reqEvil) {
		t.Fatal("expected foreign CSWSH origin to be blocked")
	}
}

func TestAdminModulesAndIntegratedWebmailAPIs(t *testing.T) {
	srv, _, adminTok, userTok, domID := setupEnterpriseAPIServer(t)
	h := srv.Handler()
	ctx := context.Background()

	var adminID, userID string
	_ = srv.DB.QueryRow(ctx, `SELECT id FROM accounts WHERE email = 'super@corp.example'`).Scan(&adminID)
	_ = srv.DB.QueryRow(ctx, `SELECT id FROM accounts WHERE email = 'bob@corp.example'`).Scan(&userID)

	// 1. White-label branding (reject SVG, accept safe brand update, public readable)
	badBrand := doJSONReq(t, h, http.MethodPut, "/api/v1/admin/branding", adminTok, map[string]any{
		"brand_name":    "ModCorp Mail",
		"accent_color":  "#0EA5E9",
		"logo_data_url": "data:image/svg+xml;base64,PHN2Zy8+",
	})
	if badBrand.Code != http.StatusBadRequest {
		t.Fatalf("expected SVG branding upload rejected 400, got %d (%s)", badBrand.Code, badBrand.Body.String())
	}
	okBrand := doJSONReq(t, h, http.MethodPut, "/api/v1/admin/branding", adminTok, map[string]any{
		"brand_name":     "ModCorp Mail",
		"login_subtitle": "Corporate Unified Messaging",
		"accent_color":   "#0EA5E9",
		"support_url":    "https://help.modcorp.example.com",
		"logo_data_url":  "data:image/png;base64,iVBORw0KGgo=",
	})
	if okBrand.Code != http.StatusOK {
		t.Fatalf("expected branding save 200, got %d (%s)", okBrand.Code, okBrand.Body.String())
	}
	pubBrand := doJSONReq(t, h, http.MethodGet, "/api/v1/branding", "", nil)
	if pubBrand.Code != http.StatusOK || !strings.Contains(pubBrand.Body.String(), "ModCorp Mail") {
		t.Fatalf("expected public branding payload, got %d %s", pubBrand.Code, pubBrand.Body.String())
	}

	// 2. Delegated Admins promote/demote + last-global_admin protection
	lastDemote := doJSONReq(t, h, http.MethodPut, "/api/v1/admin/delegated-admins/"+adminID, adminTok, map[string]any{
		"role": "user",
	})
	if lastDemote.Code != http.StatusConflict {
		t.Fatalf("expected conflict preventing last global_admin demotion, got %d", lastDemote.Code)
	}
	promoteUser := doJSONReq(t, h, http.MethodPut, "/api/v1/admin/delegated-admins/"+userID, adminTok, map[string]any{
		"role": "auditor", "domain_id": domID,
	})
	if promoteUser.Code != http.StatusOK {
		t.Fatalf("expected delegated admin update 200, got %d %s", promoteUser.Code, promoteUser.Body.String())
	}
	_ = doJSONReq(t, h, http.MethodPut, "/api/v1/admin/delegated-admins/"+userID, adminTok, map[string]any{"role": "user"})

	// 3. SSO Wizard config (reject metadata SSRF test, persist secret redacted)
	ssrfTest := doJSONReq(t, h, http.MethodPost, "/api/v1/admin/sso/test", adminTok, map[string]any{
		"provider": "oidc", "endpoint": "https://169.254.169.254/latest",
	})
	if ssrfTest.Code != http.StatusBadRequest {
		t.Fatalf("expected metadata endpoint blocked 400, got %d", ssrfTest.Code)
	}
	saveSSO := doJSONReq(t, h, http.MethodPut, "/api/v1/admin/sso", adminTok, map[string]any{
		"provider": "oidc", "enabled": true, "issuer_url": "https://sso.corp.example",
		"client_id": "spark-client", "client_secret": "super-secret-value", "enforce_pkce_s256": true,
	})
	if saveSSO.Code != http.StatusOK || strings.Contains(saveSSO.Body.String(), "super-secret-value") || !strings.Contains(saveSSO.Body.String(), `"client_secret_set":true`) {
		t.Fatalf("expected redacted SSO save response, got %d %s", saveSSO.Code, saveSSO.Body.String())
	}

	// 4. HSM Storage policy + migration
	hsmPut := doJSONReq(t, h, http.MethodPut, "/api/v1/admin/hsm/policy", adminTok, map[string]any{
		"enabled": true, "cold_after_days": 180, "compression_algo": "zstd", "dedup_enabled": true,
		"s3_endpoint": "https://s3.corp.local", "s3_bucket": "sparkmail-cold", "s3_region": "ap-southeast-3",
	})
	if hsmPut.Code != http.StatusOK {
		t.Fatalf("expected HSM save 200, got %d %s", hsmPut.Code, hsmPut.Body.String())
	}
	hsmMig := doJSONReq(t, h, http.MethodPost, "/api/v1/admin/hsm/migrate", adminTok, map[string]any{})
	if hsmMig.Code != http.StatusOK {
		t.Fatalf("expected HSM migrate 200, got %d %s", hsmMig.Code, hsmMig.Body.String())
	}

	// 5. Transport Maps CRUD + validation
	trAdd := doJSONReq(t, h, http.MethodPost, "/api/v1/admin/transport-maps", adminTok, map[string]any{
		"pattern": "partner.example.org", "nexthop": "smtp:[10.10.2.5]:25", "tls_policy": "dane-only", "backup_mx": false,
	})
	if trAdd.Code != http.StatusOK {
		t.Fatalf("expected transport map add 200, got %d %s", trAdd.Code, trAdd.Body.String())
	}
	var trRes struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(trAdd.Body.Bytes(), &trRes)
	if trDel := doJSONReq(t, h, http.MethodDelete, "/api/v1/admin/transport-maps/"+trRes.ID, adminTok, nil); trDel.Code != http.StatusOK {
		t.Fatalf("expected transport delete 200, got %d", trDel.Code)
	}

	// 6. Mobile Devices (EAS) register + wipe
	devReg := doJSONReq(t, h, http.MethodPost, "/api/v1/admin/mobile-devices", adminTok, map[string]any{
		"action": "register", "account_id": userID, "device_id": "POCO-X6-EAS", "device_type": "Xiaomi POCO", "user_agent": "Nine/4.9",
	})
	if devReg.Code != http.StatusCreated {
		t.Fatalf("expected device register 201, got %d %s", devReg.Code, devReg.Body.String())
	}
	var devOut struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(devReg.Body.Bytes(), &devOut)
	if wipe := doJSONReq(t, h, http.MethodPost, "/api/v1/admin/mobile-devices", adminTok, map[string]any{"action": "wipe", "id": devOut.ID}); wipe.Code != http.StatusOK {
		t.Fatalf("expected device wipe 200, got %d", wipe.Code)
	}

	// 7. Gateway Rules simulation + Firewall WAF matrix
	sim := doJSONReq(t, h, http.MethodPost, "/api/v1/admin/gateway/rules/simulate", adminTok, map[string]any{
		"direction": "inbound", "sender": "bad@outside.example", "recipients": []string{"bob@corp.example"},
		"subject": "Invoice", "attachments": []string{"invoice.exe"},
	})
	if sim.Code != http.StatusOK || !strings.Contains(sim.Body.String(), `"Disposition":"block"`) {
		t.Fatalf("expected default executable rule block in simulation, got %d %s", sim.Code, sim.Body.String())
	}
	fw := doJSONReq(t, h, http.MethodGet, "/api/v1/security/firewall", adminTok, nil)
	if fw.Code != http.StatusOK || !strings.Contains(fw.Body.String(), "19443") {
		t.Fatalf("expected firewall matrix 200, got %d", fw.Code)
	}

	// 8. End-user RBAC guard against admin modules
	if unauth := doJSONReq(t, h, http.MethodPut, "/api/v1/admin/sso", userTok, map[string]any{}); unauth.Code != http.StatusForbidden {
		t.Fatalf("expected user forbidden 403 on admin SSO PUT, got %d", unauth.Code)
	}

	// 9. Integrated Webmail: send mail -> Delivered to Bob Inbox + Super Sent + Contacts GAL + Tasks/Notes
	sentRR := doJSONReq(t, h, http.MethodPost, "/api/v1/mail/send", adminTok, map[string]any{
		"to": []string{"bob@corp.example"}, "subject": "Cluster Integration Check", "body": "Sent via integrated SparkMailServer transport.",
	})
	if sentRR.Code != http.StatusAccepted {
		t.Fatalf("expected mail send 202, got %d %s", sentRR.Code, sentRR.Body.String())
	}
	bobMsgs := doJSONReq(t, h, http.MethodGet, "/api/v1/mail/messages", userTok, nil)
	if bobMsgs.Code != http.StatusOK || !strings.Contains(bobMsgs.Body.String(), "Cluster Integration Check") {
		t.Fatalf("expected local delivery into Bob webmail messages, got %d %s", bobMsgs.Code, bobMsgs.Body.String())
	}
	galResp := doJSONReq(t, h, http.MethodGet, "/api/v1/dav/contacts", userTok, nil)
	if galResp.Code != http.StatusOK || !strings.Contains(galResp.Body.String(), "super@corp.example") {
		t.Fatalf("expected Corporate GAL contacts to expose domain colleagues, got %d %s", galResp.Code, galResp.Body.String())
	}
	taskRR := doJSONReq(t, h, http.MethodPost, "/api/v1/dav/tasks", userTok, map[string]any{
		"kind": "task", "title": "Verify DKIM Rotation", "due_date": "2026-12-05", "priority": 1, "category": "Ops",
	})
	if taskRR.Code != http.StatusOK {
		t.Fatalf("expected task create 200, got %d %s", taskRR.Code, taskRR.Body.String())
	}
	noteRR := doJSONReq(t, h, http.MethodPost, "/api/v1/dav/tasks", userTok, map[string]any{
		"kind": "note", "title": "On-call Runbook", "content": "Check Unbound 127.0.0.1:53 first.", "color": "#D97706", "pinned": true,
	})
	if noteRR.Code != http.StatusOK {
		t.Fatalf("expected sticky note create 200, got %d %s", noteRR.Code, noteRR.Body.String())
	}
	listTasks := doJSONReq(t, h, http.MethodGet, "/api/v1/dav/tasks", userTok, nil)
	if listTasks.Code != http.StatusOK || !strings.Contains(listTasks.Body.String(), "Verify DKIM Rotation") || !strings.Contains(listTasks.Body.String(), "On-call Runbook") {
		t.Fatalf("expected persisted tasks & sticky notes, got %d %s", listTasks.Code, listTasks.Body.String())
	}
}

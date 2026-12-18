/*
 * bare_login_test.go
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
	"testing"

	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/config"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/storage/blob"
	"mail-hostname/backend/internal/web/store"
)

func TestGlobalBareUsernameLoginAcrossPlanesAndDomains(t *testing.T) {
	ctx := context.Background()
	tmp := t.TempDir()
	db, err := store.Open(ctx, filepath.Join(tmp, "bare_api.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}

	fs, _ := blob.NewFSBackend(filepath.Join(tmp, "blobs"))
	cas, _ := blob.NewContentAddressedStore(db, fs, bytes.Repeat([]byte{0x55}, 32))
	srv := NewServer(config.DefaultConfig(), db, nil, cas)

	org, err := srv.Repo.CreateOrganization(ctx, "BareOrg", "bare-org", 10, 100)
	if err != nil {
		t.Fatal(err)
	}
	domA, err := srv.Repo.CreateDomain(ctx, org.ID, "dom-a.example.com", "default", "testing")
	if err != nil {
		t.Fatal(err)
	}
	domB, err := srv.Repo.CreateDomain(ctx, org.ID, "dom-b.example.com", "default", "testing")
	if err != nil {
		t.Fatal(err)
	}

	adminHash, _ := auth.HashPasswordDovecot("AdminBare#2026")
	userAHash, _ := auth.HashPasswordDovecot("UserAlpha#2026")
	userBHash, _ := auth.HashPasswordDovecot("UserBeta#2026")

	if _, _, err := srv.Repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: domA.ID, LocalPart: "superadmin", DisplayName: "Super", PasswordHash: adminHash, Role: core.RoleGlobalAdmin,
	}); err != nil {
		t.Fatal(err)
	}
	if _, _, err := srv.Repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: domA.ID, LocalPart: "staff", DisplayName: "Staff A", PasswordHash: userAHash, Role: core.RoleUser,
	}); err != nil {
		t.Fatal(err)
	}
	if _, _, err := srv.Repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: domB.ID, LocalPart: "staff", DisplayName: "Staff B", PasswordHash: userBHash, Role: core.RoleUser,
	}); err != nil {
		t.Fatal(err)
	}

	webH := srv.WebHandler()
	adminH := srv.AdminHandler()

	postLogin := func(h http.Handler, host, ident, password string) (int, string) {
		rec := httptest.NewRecorder()
		body, _ := json.Marshal(map[string]string{"email": ident, "password": password})
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewReader(body))
		req.Host = host
		req.Header.Set("Content-Type", "application/json")
		h.ServeHTTP(rec, req)
		var out struct {
			User struct {
				Email string `json:"email"`
			} `json:"user"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return rec.Code, out.User.Email
	}

	// 1. Bare global admin works on both :19443 admin plane and :443 webmail plane
	if code, email := postLogin(adminH, "127.0.0.1:19443", "superadmin", "AdminBare#2026"); code != http.StatusOK || email != "superadmin@dom-a.example.com" {
		t.Fatalf("expected 200 superadmin@dom-a.example.com on admin plane, got code=%d email=%q", code, email)
	}
	if code, email := postLogin(webH, "mail.dom-b.example.com", "superadmin", "AdminBare#2026"); code != http.StatusOK || email != "superadmin@dom-a.example.com" {
		t.Fatalf("expected 200 bare superadmin globally on any domain host, got code=%d email=%q", code, email)
	}

	// 2. Colliding bare username works across domains both via Host and via shared IP
	if code, email := postLogin(webH, "mail.dom-b.example.com:443", "staff", "UserBeta#2026"); code != http.StatusOK || email != "staff@dom-b.example.com" {
		t.Fatalf("expected 200 staff@dom-b.example.com via host match, got code=%d email=%q", code, email)
	}
	if code, email := postLogin(webH, "127.0.0.1:443", "staff", "UserAlpha#2026"); code != http.StatusOK || email != "staff@dom-a.example.com" {
		t.Fatalf("expected 200 staff@dom-a.example.com via global shared host, got code=%d email=%q", code, email)
	}

	// 3. Bare RoleUser on admin plane still returns 403 Forbidden (wrong pass -> 401)
	if code, _ := postLogin(adminH, "127.0.0.1:19443", "staff", "UserBeta#2026"); code != http.StatusForbidden {
		t.Fatalf("expected 403 for bare user on admin plane, got %d", code)
	}
	if code, _ := postLogin(adminH, "127.0.0.1:19443", "staff", "WrongPass#2026"); code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for wrong bare user password, got %d", code)
	}
}

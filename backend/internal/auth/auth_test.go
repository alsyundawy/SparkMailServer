/*
 * auth_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package auth

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"fmt"
	"math/big"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func TestPasswordArgon2idTOTPAppPassProxyAndSAML(t *testing.T) {
	ctx := context.Background()
	db, err := store.Open(ctx, filepath.Join(t.TempDir(), "auth.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}

	repo := core.NewRepo(db)
	mgr := NewManager(db, repo)
	org, _ := repo.CreateOrganization(ctx, "AuthOrg", "authorg", 5, 50)
	dom, _ := repo.CreateDomain(ctx, org.ID, "auth.example.com", "default", "enforce")

	// 1. Argon2id Dovecot parity
	hash, err := HashPasswordDovecot("SuperSecret#2026")
	if err != nil || !strings.HasPrefix(hash, "{ARGON2ID}$argon2id$v=19$m=65536,t=3,p=1$") {
		t.Fatalf("unexpected Dovecot Argon2id hash: %s err=%v", hash, err)
	}
	if ok, _ := VerifyPassword("SuperSecret#2026", hash); !ok {
		t.Fatalf("expected valid password verification")
	}
	if ok, _ := VerifyPassword("WrongPassword", hash); ok {
		t.Fatalf("wrong password verified true")
	}

	adminID, _, _ := repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: "admin", DisplayName: "Admin", PasswordHash: hash, Role: core.RoleDomainAdmin,
	})
	userID, _, _ := repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: "alice", DisplayName: "Alice", PasswordHash: hash, Role: core.RoleUser,
	})

	// 2. TrustedProxyResolver anti-spoofing (SMS-AUD-09)
	res := NewTrustedProxyResolver([]string{"127.0.0.1/32"})
	spoofReq := httptest.NewRequest("GET", "/", nil)
	spoofReq.RemoteAddr = "198.51.100.22:5555"
	spoofReq.Header.Set("X-Forwarded-For", "127.0.0.1")
	if got := res.ClientIP(spoofReq); got != "198.51.100.22" {
		t.Fatalf("untrusted X-Forwarded-For spoof accepted: got %s", got)
	}
	proxyReq := httptest.NewRequest("GET", "/", nil)
	proxyReq.RemoteAddr = "127.0.0.1:4444"
	proxyReq.Header.Set("X-Forwarded-For", "203.0.113.9")
	if got := res.ClientIP(proxyReq); got != "203.0.113.9" {
		t.Fatalf("trusted loopback proxy XFF ignored: got %s", got)
	}

	// 3. RFC 6238 TOTP
	sec, uri, err := GenerateTOTPSecret("SparkMailServer", "alice@auth.example.com")
	if err != nil || !strings.Contains(uri, "otpauth://totp/") {
		t.Fatalf("GenerateTOTPSecret error: %v %s", err, uri)
	}
	now := time.Now().UTC()
	code, err := ComputeTOTPCode(sec, now)
	if err != nil || !VerifyTOTPCode(sec, code, now) || VerifyTOTPCode(sec, "000000", now) && code != "000000" {
		t.Fatalf("TOTP verification failed")
	}

	// 4. Scoped App Passwords (caldav scope rejected on imap)
	_, appTok, err := mgr.IssueScopedAppPassword(ctx, userID, "iPhone Calendar", []string{"caldav"})
	if err != nil {
		t.Fatal(err)
	}
	if ok, _ := mgr.VerifyScopedAppPassword(ctx, userID, appTok, "caldav"); !ok {
		t.Fatalf("expected caldav scope to verify")
	}
	if ok, _ := mgr.VerifyScopedAppPassword(ctx, userID, appTok, "imap"); ok {
		t.Fatalf("caldav-only token leaked imap permission")
	}

	// 5. Impersonation + Audit
	adminActor, err := repo.LoadActorIdentity(ctx, adminID)
	if err != nil {
		t.Fatal(err)
	}
	impTok, impSess, err := mgr.ImpersonateAccount(ctx, *adminActor, userID, "Support ticket #42", "203.0.113.9", "TestAgent")
	if err != nil || impSess.ImpersonatorID != adminID {
		t.Fatalf("ImpersonateAccount failed: %v %+v", err, impSess)
	}
	if _, _, err := mgr.ValidateSession(ctx, impTok); err != nil {
		t.Fatalf("ValidateSession failed: %v", err)
	}

	// 6. OIDC PKCE & Signed SAML anti-replay (SMS-AUD-08)
	authURL, _, verifier, _, err := StartOIDCPKCEFlow(OIDCConfig{ClientID: "c1", RedirectURI: "https://mail.example.com/cb"}, "https://idp.example.com/authorize")
	if err != nil || !strings.Contains(authURL, "code_challenge_method=S256") {
		t.Fatalf("StartOIDCPKCEFlow failed: %v %s", err, authURL)
	}
	sum := sha256.Sum256([]byte(verifier))
	if !VerifyPKCEVerifier(verifier, base64.RawURLEncoding.EncodeToString(sum[:])) {
		t.Fatalf("PKCE verifier mismatch")
	}

	priv, _ := rsa.GenerateKey(rand.Reader, 2048)
	tpl := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: "IdP"},
		NotBefore:    now.Add(-time.Hour),
		NotAfter:     now.Add(24 * time.Hour),
	}
	der, _ := x509.CreateCertificate(rand.Reader, tpl, tpl, &priv.PublicKey, priv)
	cert, _ := x509.ParseCertificate(der)
	val, err := NewSAMLValidator("https://idp.example.com", cert)
	if err != nil {
		t.Fatal(err)
	}
	xmlBody := []byte(fmt.Sprintf(
		`<Response ID="r1"><Assertion ID="a-999"><Issuer>https://idp.example.com</Issuer><Subject><NameID>alice@auth.example.com</NameID></Subject><Conditions NotBefore="%s" NotOnOrAfter="%s"/></Assertion></Response>`,
		now.Add(-time.Minute).Format(time.RFC3339), now.Add(5*time.Minute).Format(time.RFC3339),
	))
	d := sha256.Sum256(xmlBody)
	sigBytes, _ := rsa.SignPKCS1v15(rand.Reader, priv, crypto.SHA256, d[:])
	sigB64 := base64.StdEncoding.EncodeToString(sigBytes)

	if email, err := val.ValidateSignedAssertion(xmlBody, sigB64, now); err != nil || email != "alice@auth.example.com" {
		t.Fatalf("valid SAML assertion failed: %v %s", err, email)
	}
	if _, err := val.ValidateSignedAssertion(xmlBody, sigB64, now); err == nil {
		t.Fatalf("expected SAML assertion replay to be blocked")
	}
}

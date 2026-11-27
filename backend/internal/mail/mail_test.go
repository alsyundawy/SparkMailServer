/*
 * mail_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"math/big"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/mail/sieve"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func TestMIMEParserThreadingDNSAndProvisions(t *testing.T) {
	rawEML := "From: Alice <alice@example.com>\r\n" +
		"To: bob@example.com\r\n" +
		"Subject: Re: Balas: Fwd: Contract Draft\r\n" +
		"Message-ID: <msg-2@example.com>\r\n" +
		"In-Reply-To: <msg-1@example.com>\r\n" +
		"References: <msg-0@example.com> <msg-1@example.com>\r\n" +
		"Content-Type: text/plain; charset=utf-8\r\n\r\n" +
		"Hello Bob, please review section 3.\r\n"

	parsed, err := ParseRawRFC5322([]byte(rawEML))
	if err != nil {
		t.Fatal(err)
	}
	if parsed.MessageID != "msg-2@example.com" || len(parsed.References) != 2 || !strings.Contains(parsed.TextBody, "section 3") {
		t.Fatalf("unexpected MIME parse result: %+v", parsed)
	}
	if norm := NormalizeSubject(parsed.Subject); norm != "Contract Draft" {
		t.Fatalf("NormalizeSubject got %q, want %q", norm, "Contract Draft")
	}

	dnsRecs := GenerateMailDNSRecords("example.com", "mail.example.com", "default", "v=DKIM1; k=rsa; p=AAA", "v=DKIM1; k=ed25519; p=BBB", "203.0.113.10")
	if len(dnsRecs) < 12 {
		t.Fatalf("expected >= 12 DNS records, got %d", len(dnsRecs))
	}

	xmlOut := RenderOutlookAutodiscoverXML("alice@example.com", "mail.example.com")
	if !strings.Contains(xmlOut, "<Port>993</Port>") || !strings.Contains(xmlOut, "alice@example.com") {
		t.Fatalf("unexpected autodiscover XML: %s", xmlOut)
	}
	mcOut := RenderAppleMobileConfig("alice@example.com", "Alice", "mail.example.com")
	if !strings.Contains(mcOut, "com.apple.mail.managed") {
		t.Fatalf("unexpected mobileconfig XML")
	}
	tbOut := RenderThunderbirdAutoconfigXML("example.com", "mail.example.com", "Example")
	if !strings.Contains(tbOut, `<emailProvider id="example.com">`) {
		t.Fatalf("unexpected thunderbird XML")
	}
}

func TestDMARCXXEGuardSMIMEHSMAndEDiscovery(t *testing.T) {
	xxePayload := `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><feedback/>`
	if _, err := ParseDMARCAggregateXML([]byte(xxePayload)); err == nil || !strings.Contains(err.Error(), "DOCTYPE") {
		t.Fatalf("expected XXE DOCTYPE rejection, got err=%v", err)
	}

	validRUA := `<feedback>
		<report_metadata><org_name>google.com</org_name><report_id>rep-123</report_id><date_range><begin>1700000000</begin><end>1700086400</end></date_range></report_metadata>
		<policy_published><domain>example.com</domain></policy_published>
		<record><row><source_ip>203.0.113.5</source_ip><count>12</count><policy_evaluated><disposition>none</disposition><dkim>pass</dkim><spf>pass</spf></policy_evaluated></row></record>
	</feedback>`
	sum, err := ParseDMARCAggregateXML([]byte(validRUA))
	if err != nil || sum.TotalCount != 12 || sum.SPFPass != 12 || sum.DKIMPass != 12 {
		t.Fatalf("unexpected DMARC parse: %+v err=%v", sum, err)
	}

	priv, _ := rsa.GenerateKey(rand.Reader, 2048)
	now := time.Now().UTC()
	tpl := &x509.Certificate{
		SerialNumber:   big.NewInt(77),
		Subject:        pkix.Name{CommonName: "Alice S/MIME"},
		EmailAddresses: []string{"alice@example.com"},
		NotBefore:      now.Add(-time.Hour),
		NotAfter:       now.Add(24 * time.Hour),
	}
	der, _ := x509.CreateCertificate(rand.Reader, tpl, tpl, &priv.PublicKey, priv)
	pemData := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	smInfo, err := InspectSMIMECertificatePEM(pemData, "alice@example.com")
	if err != nil || smInfo.Expired {
		t.Fatalf("InspectSMIMECertificatePEM failed: %v %+v", err, smInfo)
	}

	ctx := context.Background()
	db, err := store.Open(ctx, filepath.Join(t.TempDir(), "mail.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}
	repo := core.NewRepo(db)
	org, _ := repo.CreateOrganization(ctx, "MailOrg", "mailorg", 5, 50)
	dom, _ := repo.CreateDomain(ctx, org.ID, "example.com", "default", "testing")
	accID, _, _ := repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: "alice", DisplayName: "Alice", PasswordHash: "h", LitigationHold: true,
	})
	_, _ = db.Exec(ctx, `INSERT INTO mailboxes (id, account_id, name, role, retention_days) VALUES ('mb-1', ?, 'INBOX', 'inbox', 7)`, accID)
	_, _ = db.Exec(ctx, `INSERT INTO threads (id, account_id, subject_normalized) VALUES ('th-1', ?, 'Audit Trial')`, accID)
	oldRecv := now.Add(-400 * 24 * time.Hour)
	_, _ = db.Exec(ctx, `INSERT INTO messages (id, account_id, mailbox_id, thread_id, from_addr, subject, snippet, blob_sha256, received_at) VALUES ('m-1', ?, 'mb-1', 'th-1', 'cfo@example.com', 'Audit Trail', 'Retained memo', 'sha123', ?)`, accID, oldRecv)

	// HSM moves old message to cold_s3
	moved, err := MigrateColdMessagesToTier(ctx, db, 365, "cold_s3")
	if err != nil || moved != 1 {
		t.Fatalf("expected 1 message tiered to cold_s3, got %d err=%v", moved, err)
	}
	// Litigation hold prevents retention purge
	purged, err := EnforceFolderRetention(ctx, db, now)
	if err != nil || purged != 0 {
		t.Fatalf("expected litigation hold to block retention purge, got purged=%d err=%v", purged, err)
	}
	// eDiscovery searches & exports ZIP cleanly
	hits, err := SearchEDiscovery(ctx, db, dom.ID, "Audit", 10)
	if err != nil || len(hits) != 1 {
		t.Fatalf("SearchEDiscovery failed: hits=%v err=%v", hits, err)
	}
	zipBytes, err := ExportMessagesZIP(hits)
	if err != nil {
		t.Fatal(err)
	}
	zr, err := zip.NewReader(bytes.NewReader(zipBytes), int64(len(zipBytes)))
	if err != nil || len(zr.File) != 1 {
		t.Fatalf("invalid eDiscovery ZIP export: err=%v files=%d", err, len(zr.File))
	}

	sieveText, err := sieve.CompileVisualRulesToSieve([]sieve.FilterRuleAST{
		{Name: "Billing", MatchAll: true, Conditions: []sieve.FilterCondition{{Header: "From", Operator: "contains", Value: "billing@"}}, Action: "fileinto", ActionArg: "Finance", Stop: true},
	})
	if err != nil || !strings.Contains(sieveText, `fileinto "Finance";`) {
		t.Fatalf("unexpected compiled visual Sieve: err=%v\n%s", err, sieveText)
	}
}

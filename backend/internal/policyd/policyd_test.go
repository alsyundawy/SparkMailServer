/*
 * policyd_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package policyd

import (
	"bufio"
	"context"
	"net"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

type mockResolver struct {
	listedHosts map[string]bool
	mxDomains   map[string]bool
}

func (m *mockResolver) LookupIP(_ context.Context, host string) ([]string, error) {
	if m.listedHosts[strings.ToLower(host)] {
		return []string{"127.0.0.2"}, nil
	}
	if strings.HasSuffix(host, ".example.org") || m.mxDomains[host] {
		return []string{"93.184.216.34"}, nil
	}
	return nil, &net.DNSError{Err: "no such host", IsNotFound: true}
}

func (m *mockResolver) LookupAddr(_ context.Context, _ string) ([]string, error) {
	return []string{"mail.example.org."}, nil
}

func (m *mockResolver) LookupMX(_ context.Context, domain string) ([]string, error) {
	if m.mxDomains[strings.ToLower(domain)] {
		return []string{"mx." + domain}, nil
	}
	return nil, &net.DNSError{Err: "no mx", IsNotFound: true}
}

func openTestDB(t *testing.T) *store.Store {
	t.Helper()
	ctx := context.Background()
	db, err := store.Open(ctx, filepath.Join(t.TempDir(), "policyd.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}
	return db
}

func TestGreyfixNormalizationAndVERPFolding(t *testing.T) {
	if got := NormalizeClientPrefix("203.0.113.188", 24, 64); got != "203.0.113.0/24" {
		t.Fatalf("unexpected IPv4 prefix: %s", got)
	}
	if got := NormalizeClientPrefix("2001:db8:abcd:1234::99", 24, 64); got != "2001:db8:abcd:1234::/64" {
		t.Fatalf("unexpected IPv6 prefix: %s", got)
	}
	v1 := NormalizeVERPSender("prvs=1a2b3c4d=bounces+998877@mailer.example.org", true)
	v2 := NormalizeVERPSender("prvs=ffeeddcc=bounces+112233@mailer.example.org", true)
	if v1 != v2 || !strings.Contains(v1, "bounces") {
		t.Fatalf("expected VERP bounces to fold identically, got %q vs %q", v1, v2)
	}
}

func TestUnified5EnginePipelineAndWireProtocol(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()

	res := &mockResolver{
		listedHosts: map[string]bool{
			"2.0.113.198.zen.spamhaus.org":       true,
			"2.0.113.198.bl.spamcop.net":         true,
			"2.0.113.198.b.barracudacentral.org": true,
		},
		mxDomains: map[string]bool{"clean.example.org": true, "spammer.example.net": true},
	}

	now := time.Date(2026, 11, 28, 10, 0, 0, 0, time.UTC)
	eng := NewEngine(db, res)
	eng.NowFunc = func() time.Time { return now }

	// 1. policyd-weight multi-DNSBL hit triggers immediate REJECT
	bad := eng.Evaluate(ctx, PolicyRequest{
		ProtocolState: "RCPT",
		ClientAddress: "198.113.0.2",
		ClientName:    "unknown",
		HeloName:      "[198.113.0.2]",
		Sender:        "bot@spammer.example.net",
		Recipient:     "alice@example.com",
	})
	if bad.Verdict != "REJECT" || !strings.HasPrefix(bad.Action, "REJECT 550") {
		t.Fatalf("expected policyd-weight REJECT on multi-DNSBL, got: %+v", bad)
	}

	// 2. Clean sender enters postgrey + Greyfix greylist on first sighting (with IP pool rotation)
	req1 := PolicyRequest{
		ProtocolState: "RCPT",
		ClientAddress: "198.51.100.12",
		ClientName:    "mail1.clean.example.org",
		HeloName:      "mail1.clean.example.org",
		Sender:        "prvs=0011aa=news+10001@clean.example.org",
		Recipient:     "bob@example.com",
		Size:          4096,
	}
	d1 := eng.Evaluate(ctx, req1)
	if !strings.HasPrefix(d1.Action, "DEFER_IF_PERMIT") || d1.Stage != "postgrey_greyfix" {
		t.Fatalf("expected initial greylist defer, got: %+v", d1)
	}

	// Retry 6 minutes later from DIFFERENT IP in same /24 pool + rotated VERP token
	now = now.Add(6 * time.Minute)
	req2 := req1
	req2.ClientAddress = "198.51.100.99"
	req2.Sender = "prvs=2233bb=news+99999@clean.example.org"
	d2 := eng.Evaluate(ctx, req2)
	if d2.Verdict != "DUNNO" || !strings.Contains(d2.Action, "X-SparkMail-Policyd") {
		t.Fatalf("expected subnet/VERP retry pass, got: %+v", d2)
	}

	// 3. cbpolicyd SASL accounting limit enforcement
	cfg := DefaultSettings()
	cfg.MaxMsgsPerWindow = 2
	if err := SaveSettings(ctx, db, cfg); err != nil {
		t.Fatal(err)
	}
	for i := range 2 {
		okDec := eng.Evaluate(ctx, PolicyRequest{
			ProtocolState: "RCPT",
			ClientAddress: "192.0.2.50",
			SASLUsername:  "sender@example.com",
			Sender:        "sender@example.com",
			Recipient:     "peer@example.com",
			Size:          1024,
		})
		if okDec.Verdict != "DUNNO" {
			t.Fatalf("expected SASL call %d to bypass greylist, got %+v", i, okDec)
		}
	}
	quotaHit := eng.Evaluate(ctx, PolicyRequest{
		ProtocolState: "RCPT",
		ClientAddress: "192.0.2.50",
		SASLUsername:  "sender@example.com",
		Sender:        "sender@example.com",
		Recipient:     "peer@example.com",
		Size:          1024,
	})
	if quotaHit.Stage != "cbpolicyd_quota" || !strings.HasPrefix(quotaHit.Action, "DEFER_IF_PERMIT") {
		t.Fatalf("expected cbpolicyd quota limit enforcement, got %+v", quotaHit)
	}

	// 4. Postfix wire protocol via net.Pipe()
	cConn, sConn := net.Pipe()
	srv := &Server{Engine: eng}
	srvCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	go srv.HandleConn(srvCtx, sConn)

	_, err := cConn.Write([]byte("request=smtpd_access_policy\nprotocol_state=RCPT\nclient_address=198.113.0.2\nsender=x@spammer.example.net\nrecipient=a@b.com\n\n"))
	if err != nil {
		t.Fatal(err)
	}
	line, err := bufio.NewReader(cConn).ReadString('\n')
	if err != nil || !strings.HasPrefix(line, "action=REJECT ") {
		t.Fatalf("expected Postfix wire REJECT, got %q (err=%v)", line, err)
	}
	_ = cConn.Close()
}

func TestSpamhausRateLimitIgnoredAndDQSAndThreatCheck(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()

	// Configure DQS key + enable ThreatIntel penalty
	cfg := DefaultSettings()
	cfg.SpamhausDQSKey = "dqskey1234"
	cfg.ThreatIntelEnabled = true
	cfg.ThreatIntelPenalty = 6.0
	if err := SaveSettings(ctx, db, cfg); err != nil {
		t.Fatal(err)
	}

	res := &mockResolver{
		mxDomains: map[string]bool{"good.example.org": true, "phish.example.net": true},
	}
	eng := NewEngine(db, &dqsRateLimitMockResolver{base: res})
	eng.ThreatCheck = func(_ context.Context, dom string) (bool, string) {
		return dom == "phish.example.net", "SEFINEK-PHISHING-ARMY"
	}

	// Clean sender receives Spamhaus 127.255.255.254 diagnostic IP (open resolver / rate limit) -> MUST NOT trigger DNSBL REJECT
	clean := eng.Evaluate(ctx, PolicyRequest{
		ProtocolState: "RCPT",
		ClientAddress: "203.0.113.50",
		ClientName:    "mail.good.example.org",
		HeloName:      "mail.good.example.org",
		Sender:        "hello@good.example.org",
		Recipient:     "alice@example.com",
	})
	if clean.Score > 0.5 || clean.Verdict == "REJECT" {
		t.Fatalf("expected 127.255.255.254 diagnostic response not to penalize sender, got %+v", clean)
	}

	// Threat-intel phishing sender domain triggers DEFER/REJECT penalty
	phish := eng.Evaluate(ctx, PolicyRequest{
		ProtocolState: "RCPT",
		ClientAddress: "203.0.113.51",
		ClientName:    "mail.phish.example.net",
		HeloName:      "mail.phish.example.net",
		Sender:        "alert@phish.example.net",
		Recipient:     "alice@example.com",
	})
	if phish.Score < 5.0 || phish.Verdict == "DUNNO" {
		t.Fatalf("expected ThreatIntel phishing score penalty, got %+v", phish)
	}
}

type dqsRateLimitMockResolver struct {
	base *mockResolver
}

func (d *dqsRateLimitMockResolver) LookupIP(ctx context.Context, host string) ([]string, error) {
	if strings.Contains(strings.ToLower(host), "dqskey1234.zen.dq.spamhaus.net") {
		return []string{"127.255.255.254"}, nil
	}
	return d.base.LookupIP(ctx, host)
}

func (d *dqsRateLimitMockResolver) LookupAddr(ctx context.Context, ip string) ([]string, error) {
	return d.base.LookupAddr(ctx, ip)
}

func (d *dqsRateLimitMockResolver) LookupMX(ctx context.Context, dom string) ([]string, error) {
	return d.base.LookupMX(ctx, dom)
}

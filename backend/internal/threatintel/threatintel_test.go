/*
 * threatintel_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package threatintel

import (
	"context"
	"net"
	"strings"
	"testing"
)

type stubLookup struct {
	answers map[string][]string
}

func (s *stubLookup) LookupIP(_ context.Context, host string) ([]string, error) {
	if ips, ok := s.answers[strings.ToLower(host)]; ok {
		return ips, nil
	}
	return nil, &net.DNSError{Err: "no such host", IsNotFound: true}
}

func TestSpamhausDQSAndDiagnosticCodeClassification(t *testing.T) {
	if got := ResolveDNSBLZone("zen.spamhaus.org", "abc1234567"); got != "abc1234567.zen.dq.spamhaus.net" {
		t.Fatalf("unexpected DQS rewrite: %s", got)
	}
	if err := ValidateDQSKey("invalid key with space"); err == nil {
		t.Fatalf("expected invalid DQS key error")
	}

	// Rate-limit / public-resolver diagnostic codes MUST NOT flag clean IPs as listed
	for _, code := range []string{"127.255.255.252", "127.255.255.254", "127.255.255.255"} {
		listed, isErr, codes, detail := ClassifyDNSBLResponseIPs("zen.spamhaus.org", []string{code})
		if listed || !isErr || len(codes) != 1 || !strings.Contains(detail, code) {
			t.Fatalf("expected error classification without listing for %s, got listed=%v isErr=%v detail=%q", code, listed, isErr, detail)
		}
	}

	listed, isErr, _, detail := ClassifyDNSBLResponseIPs("zen.spamhaus.org", []string{"127.0.0.4"})
	if !listed || isErr || !strings.Contains(detail, "XBL") {
		t.Fatalf("expected SBL/XBL listing, got listed=%v isErr=%v detail=%q", listed, isErr, detail)
	}
}

func TestCheckIPAcrossRBLsConcurrent(t *testing.T) {
	lookup := &stubLookup{
		answers: map[string][]string{
			"2.0.113.198.mykey9999.zen.dq.spamhaus.net": {"127.0.0.2"},
			"2.0.113.198.bl.spamcop.net":                {"127.255.255.254"}, // diagnostic, not listed
		},
	}
	rep, err := CheckIPAcrossRBLs(context.Background(), lookup, "198.113.0.2", "mykey9999", DefaultServerRBLZones)
	if err != nil {
		t.Fatalf("CheckIPAcrossRBLs failed: %v", err)
	}
	if rep.Clean || len(rep.Results) != 7 || rep.ErrorCount != 1 {
		t.Fatalf("unexpected RBL report: clean=%v results=%d errCount=%d", rep.Clean, len(rep.Results), rep.ErrorCount)
	}
}

func Test54FeedsScannerWhitelistAndGeoCIDRParser(t *testing.T) {
	if len(Catalog54) != 54 {
		t.Fatalf("expected exact 54 curated threat feeds, got %d", len(Catalog54))
	}

	dom, err := NormalizeDomainOrURL("https://sub.Gambling-Site.COM:8443/login?ref=1#top")
	if err != nil || dom != "sub.gambling-site.com" {
		t.Fatalf("unexpected normalization: %q err=%v", dom, err)
	}
	if _, err := NormalizeDomainOrURL("com"); err == nil {
		t.Fatalf("expected single-label TLD to be rejected")
	}

	// Cloudflare HTML challenge guard
	if _, err := ParseFeedReader(strings.NewReader("<html><title>Attention Required! | Cloudflare</title></html>"), FormatExact, 100); err == nil {
		t.Fatalf("expected HTML/Cloudflare challenge payload rejection")
	}

	// Parse multi-format feed + exact-match whitelist subtraction
	rawHosts := "# comment\n0.0.0.0 evil.example\n0.0.0.0 partner.evil.example\n0.0.0.0 localhost\n"
	parsed, err := ParseFeedReader(strings.NewReader(rawHosts), FormatHosts, 100)
	if err != nil || len(parsed) != 2 {
		t.Fatalf("unexpected parsed hosts: %v err=%v", parsed, err)
	}
	filtered := SubtractWhitelistExact(parsed, []string{"partner.evil.example"})
	if len(filtered) != 1 || filtered[0] != "evil.example" {
		t.Fatalf("unexpected exact-match whitelist result: %v", filtered)
	}

	sc := NewScanner()
	if err := sc.ReplaceFeed("SEFINEK-PHISHING-ARMY", []string{"phish.bad.example"}); err != nil {
		t.Fatal(err)
	}
	sc.SetWhitelist([]string{"safe.phish.bad.example"})

	if hit, _, feeds, mErr := sc.Match("login.phish.bad.example"); mErr != nil || !hit || len(feeds) != 1 {
		t.Fatalf("expected hierarchical subdomain hit, got hit=%v feeds=%v err=%v", hit, feeds, mErr)
	}
	if hit, _, _, mErr := sc.Match("safe.phish.bad.example"); mErr != nil || hit {
		t.Fatalf("expected exact-match whitelist bypass, got hit=%v err=%v", hit, mErr)
	}

	// NICE MikroTik + plain CIDR parsing
	niceRaw := "/ip firewall address-list\nadd list=nice address=103.10.22.0/24 comment=IIX\n2001:db8:abcd::/48\nbad-cidr-value\n"
	cidrs, rejected := ParseCIDRsStrict(niceRaw)
	if len(cidrs) != 2 || rejected != 1 {
		t.Fatalf("unexpected CIDR parse result: cidrs=%v rejected=%d", cidrs, rejected)
	}
}

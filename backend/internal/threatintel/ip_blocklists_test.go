/*
 * ip_blocklists_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package threatintel

import (
	"net/netip"
	"slices"
	"strings"
	"testing"
)

func TestCatalogIPBlocklists10ExactFeeds(t *testing.T) {
	if len(CatalogIPBlocklists10) != 10 {
		t.Fatalf("expected 10 IP blocklists, got %d", len(CatalogIPBlocklists10))
	}
	wantURLs := map[string]string{
		"bdsatib":   "https://www.binarydefense.com/banlist.txt",
		"blocklist": "https://lists.blocklist.de/lists/all.txt",
		"bfblocker": "https://danger.rulez.sk/projects/bruteforceblocker/blist.php",
		"cnisarmy":  "https://cinsscore.com/list/ci-badguys.txt",
		"feodoc2":   "https://feodotracker.abuse.ch/downloads/ipblocklist_recommended.txt",
		"firehol1":  "https://iplists.firehol.org/files/firehol_level1.netset",
		"greensnow": "https://blocklist.greensnow.co/greensnow.txt",
		"ipsum":     "https://raw.githubusercontent.com/stamparm/ipsum/master/levels/3.txt",
		"spamhaus":  "https://www.spamhaus.org/drop/drop.txt",
		"spamhaus6": "https://www.spamhaus.org/drop/dropv6.txt",
	}
	for id, u := range wantURLs {
		spec, ok := LookupIPBlocklistSpec(id)
		if !ok {
			t.Fatalf("missing feed ID %q", id)
		}
		if spec.URL != u {
			t.Fatalf("feed %q URL mismatch: got %q want %q", id, spec.URL, u)
		}
	}
	if len(AllowedIPBlocklistHTTPURLs()) != 0 {
		t.Fatalf("expected all curated IP blocklists to enforce HTTPS transport")
	}
}

func TestParseIPBlocklistFormatsAndAntiLockout(t *testing.T) {
	// Spamhaus DROP + DROPv6 (semicolon SBL comments)
	spamhausSample := "; Spamhaus DROP\n1.10.16.0/20 ; SBL256894\n192.168.1.0/24 ; should-never-drop\n"
	p1, err := ParseIPBlocklistReader(strings.NewReader(spamhausSample), IPFormatSpamhaus, 100)
	if err != nil || len(p1) != 1 || p1[0].String() != "1.10.16.0/20" {
		t.Fatalf("spamhaus parse failed: %v err=%v", p1, err)
	}

	dropv6Sample := "2a01:4f8::/32 ; SBL999999\n::1/128 ; loopback\nfe80::/10 ; linklocal\n"
	p6, err := ParseIPBlocklistReader(strings.NewReader(dropv6Sample), IPFormatSpamhaus, 100)
	if err != nil || len(p6) != 1 || p6[0].String() != "2a01:4f8::/32" {
		t.Fatalf("spamhaus6 parse failed: %v err=%v", p6, err)
	}

	// IPsum format (<ip>\t<score>)
	ipsumSample := "# IPsum level 3\n45.155.205.9\t7\n10.0.0.5\t5\n45.155.205.10\t3\n"
	pi, err := ParseIPBlocklistReader(strings.NewReader(ipsumSample), IPFormatIPsum, 100)
	if err != nil || len(pi) != 2 {
		t.Fatalf("ipsum parse failed: %v err=%v", pi, err)
	}

	// FireHOL level1 bogon/private strip + Cloudflare HTML rejection
	fireholSample := "# firehol_level1\n0.0.0.0/8\n127.0.0.0/8\n169.254.0.0/16\n172.16.0.0/12\n1.10.16.5\n185.220.101.0/24\n"
	pf, err := ParseIPBlocklistReader(strings.NewReader(fireholSample), IPFormatPlain, 100)
	if err != nil || len(pf) != 2 {
		t.Fatalf("firehol parse failed: %v err=%v", pf, err)
	}

	if _, err := ParseIPBlocklistReader(strings.NewReader("<!DOCTYPE html><html>cf-browser-verification</html>"), IPFormatPlain, 100); err == nil {
		t.Fatalf("expected HTML challenge rejection")
	}

	// Coalesce covered sub-prefixes cleanly
	all := []netip.Prefix{
		netip.MustParsePrefix("1.10.16.5/32"),
		netip.MustParsePrefix("1.10.16.0/20"),
		netip.MustParsePrefix("45.155.205.9/32"),
		netip.MustParsePrefix("2a01:4f8::1/128"),
		netip.MustParsePrefix("2a01:4f8::/32"),
	}
	v4, v6 := MergeAndSplitIPPrefixes(all)
	if !slices.Equal(v4, []string{"1.10.16.0/20", "45.155.205.9/32"}) {
		t.Fatalf("unexpected coalesced v4: %v", v4)
	}
	if !slices.Equal(v6, []string{"2a01:4f8::/32"}) {
		t.Fatalf("unexpected coalesced v6: %v", v6)
	}
}

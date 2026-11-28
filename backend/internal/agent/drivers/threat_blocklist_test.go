/*
 * threat_blocklist_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/config"
)

func TestSyncThreatIPBlocklistsFirewallAndCoraza(t *testing.T) {
	tmp := t.TempDir()
	nftPath := filepath.Join(tmp, "threat-blocklist.nft")
	corazaDir := filepath.Join(tmp, "coraza")
	profile := config.DistroProfile{ID: "debian12", FirewallEngine: "nftables"}

	res, err := SyncThreatIPBlocklistsWithPaths(context.Background(), profile, &agentv1.SyncThreatIPBlocklistsRequest{
		ApplyFirewall:  true,
		ApplyWaf:       true,
		WafMode:        "On",
		ActiveProfiles: []string{"owasp-crs", "sparkmail-admin"},
		Ipv4Cidrs:      []string{"1.10.16.0/20", "45.155.205.9/32", "1.10.16.5/32"},
		Ipv6Cidrs:      []string{"2a01:4f8::/32"},
	}, ThreatBlocklistPaths{
		NFTablesScriptPath: nftPath,
		CorazaDir:          corazaDir,
		SkipSystemApply:    true,
	})
	if err != nil {
		t.Fatalf("SyncThreatIPBlocklistsWithPaths failed: %v", err)
	}
	if !res.GetSuccess() || res.GetFirewallV4Count() != 2 || res.GetFirewallV6Count() != 1 || res.GetWafEntryCount() != 3 {
		t.Fatalf("unexpected counts: %+v", res)
	}

	nftRaw, err := os.ReadFile(nftPath)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(nftRaw), "add element inet sparkmail sparkmail_threat_v4 { 1.10.16.0/20, 45.155.205.9/32 }") {
		t.Fatalf("unexpected nft script:\n%s", string(nftRaw))
	}

	corazaConf, err := os.ReadFile(filepath.Join(corazaDir, "sparkmail-coraza.conf"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(corazaConf), "SecRuleEngine On") || !strings.Contains(string(corazaConf), "sparkmail-threat-ip.conf") {
		t.Fatalf("unexpected coraza config:\n%s", string(corazaConf))
	}

	threatConf, err := os.ReadFile(filepath.Join(corazaDir, "sparkmail-threat-ip.conf"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(threatConf), "@ipMatchFromFile") || !strings.Contains(string(threatConf), "deny,status:403") {
		t.Fatalf("unexpected threat-ip coraza conf:\n%s", string(threatConf))
	}

	// Reject private/loopback self-lockout CIDR across RPC boundary
	_, badErr := SyncThreatIPBlocklistsWithPaths(context.Background(), profile, &agentv1.SyncThreatIPBlocklistsRequest{
		ApplyFirewall: true,
		Ipv4Cidrs:     []string{"127.0.0.1/32"},
	}, ThreatBlocklistPaths{
		NFTablesScriptPath: nftPath,
		CorazaDir:          corazaDir,
		SkipSystemApply:    true,
	})
	if badErr == nil {
		t.Fatalf("expected private/loopback CIDR rejection")
	}
}

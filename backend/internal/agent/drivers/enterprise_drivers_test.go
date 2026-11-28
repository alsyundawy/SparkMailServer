/*
 * enterprise_drivers_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	agentv1 "mail-hostname/backend/gen/agent/v1"
)

func TestPostscreenAndBareNewlineMitigation(t *testing.T) {
	dirs, err := RenderPostscreenMainCFDirectives(true, "dqskey88", "/etc/postfix/postscreen_access.cidr")
	if err != nil {
		t.Fatal(err)
	}
	joined := strings.Join(dirs, "\n")
	for _, want := range []string{
		"smtpd_forbid_bare_newline = yes",
		"smtpd_forbid_bare_newline_exclusions = $mynetworks",
		"postscreen_greet_wait = 2s",
		"dqskey88.zen.dq.spamhaus.net=127.0.0.[2..11]*2",
		"cidr:/etc/postfix/postscreen_access.cidr",
	} {
		if !strings.Contains(joined, want) {
			t.Fatalf("missing directive %q in:\n%s", want, joined)
		}
	}

	masterIn := "smtp inet n - y - - smtpd\n127.0.0.1:10028 inet n - n - - smtpd\n"
	masterOut := ReconcilePostscreenMasterCF(masterIn, true)
	if !strings.Contains(masterOut, "postscreen") || !strings.Contains(masterOut, "smtpd     pass") || !strings.Contains(masterOut, "127.0.0.1:10028") {
		t.Fatalf("unexpected postscreen master.cf output:\n%s", masterOut)
	}

	tmpDir := t.TempDir()
	if err := SyncPostscreenPolicyWithPaths(context.Background(), filepath.Join(tmpDir, "master.cf"), filepath.Join(tmpDir, "postscreen_access.cidr"), &agentv1.SyncPostscreenPolicyRequest{
		Enabled:        true,
		SpamhausDqsKey: "dqskey88",
	}, true); err != nil {
		t.Fatal(err)
	}
}

func TestUnboundV276HardeningAndRPZZeroDataLoss(t *testing.T) {
	cfg := RenderUnboundHardenedConfig(UnboundHardenedOptions{
		RespipEnabled:     true,
		DNSCookiesEnabled: true,
		AggressiveNSEC:    true,
		AutoTuneThreads:   true,
		CPUCores:          4,
		MemoryMB:          4096,
	})
	for _, want := range []string{
		`module-config: "respip validator iterator"`,
		"harden-below-nxdomain: yes",
		"harden-algo-downgrade: yes",
		"aggressive-nsec: yes",
		"answer-cookie: yes",
		"edns-buffer-size: 1232",
		"so-reuseport: yes",
		"num-threads: 4",
		"msg-cache-slabs: 4",
	} {
		if !strings.Contains(cfg, want) {
			t.Fatalf("missing Unbound v2.7.6 directive %q", want)
		}
	}
	if HasPublicUnboundForwarder(cfg) {
		t.Fatalf("direct recursive config must not flag external forwarders")
	}
	if !HasPublicUnboundForwarder("forward-zone:\n  name: \".\"\n  forward-addr: 8.8.8.8\n") {
		t.Fatalf("expected external forwarder detection")
	}

	now := time.Date(2026, 11, 28, 12, 0, 0, 0, time.UTC)
	zone, serial, count := RenderRPZZoneFile([]string{"malware.bad.example", "com", "invalid domain"}, 2026112805, now)
	if serial != 2026112806 || count != 1 || !strings.Contains(zone, "*.malware.bad.example CNAME .") {
		t.Fatalf("unexpected RPZ zone output: serial=%d count=%d\n%s", serial, count, zone)
	}

	// Zero data-loss refusal when rpz_enabled=true and blocked_domains empty
	tmpDir := t.TempDir()
	_, err := SyncUnboundRPZWithPaths(context.Background(), filepath.Join(tmpDir, "unbound.conf"), filepath.Join(tmpDir, "10-rpz.conf"), filepath.Join(tmpDir, "blocklist.rpz"), &agentv1.SyncUnboundHardenedRPZRequest{
		RpzEnabled: true,
	}, true)
	if err == nil || !strings.Contains(err.Error(), "zero data-loss guard") {
		t.Fatalf("expected zero data-loss guard error, got: %v", err)
	}
}

func TestDoveadmFolderParserQueueBulkAndChrony(t *testing.T) {
	folders := ParseDoveadmMailboxStatus("Trash messages=42 vsize=1048576\nINBOX messages=120 vsize=5242880\n")
	if len(folders) != 2 || folders[0].Folder != "INBOX" || folders[1].SizeBytes != 1048576 {
		t.Fatalf("unexpected parsed folders: %+v", folders)
	}

	items := []*agentv1.PostfixQueueItem{
		{QueueId: "ABC12345", Sender: "spammer@bad.example"},
		{QueueId: "DEF67890", Sender: "alice@good.example"},
	}
	ids, flag, err := FilterQueueIDsForBulkAction(items, "delete_by_domain", "bad.example")
	if err != nil || flag != "-d" || len(ids) != 1 || ids[0] != "ABC12345" {
		t.Fatalf("unexpected bulk queue filter: ids=%v flag=%s err=%v", ids, flag, err)
	}

	ms, ok := ParseChronyDriftMS("System time     : 0.000421518 seconds fast of NTP time\n")
	if !ok || ms < 0.4 || ms > 0.5 {
		t.Fatalf("unexpected chrony drift parse: ms=%f ok=%v", ms, ok)
	}

	// Test RenderMTAMainCFDirectives
	mtaReq := &agentv1.SyncMTAGlobalSettingsRequest{
		MilterEnabled:                      true,
		MilterBindPort:                     7026,
		MaxMessageSizeKb:                   51200,
		RejectInvalidHeloHostname:          true,
		RejectNonFqdnHeloHostname:          true,
		RejectNonFqdnSender:                true,
		RejectUnknownClientHostname:        true,
		RejectUnknownReverseClientHostname: true,
		RejectUnknownSenderDomain:          true,
		RejectUnknownHeloHostname:          true,
		ClientRbls:                         []string{"zen.spamhaus.org", "bl.spamcop.net"},
		ClientRhsbls:                       []string{"dbl.spamhaus.org"},
		ReverseClientRhsbls:                []string{"dbl.spamhaus.org"},
		SenderRhsbls:                       []string{"dbl.spamhaus.org"},
		PolicyServiceUrls:                  []string{"inet:127.0.0.1:10031"},
	}
	mtaDirectives, err := RenderMTAMainCFDirectives(mtaReq)
	if err != nil {
		t.Fatalf("RenderMTAMainCFDirectives failed: %v", err)
	}
	joinedMTA := strings.Join(mtaDirectives, "\n")
	for _, want := range []string{
		"smtpd_milters = inet:127.0.0.1:7026",
		"message_size_limit = 52428800",
		"reject_rbl_client zen.spamhaus.org",
		"reject_rhsbl_client dbl.spamhaus.org",
		"reject_unknown_client_hostname",
		"reject_invalid_helo_hostname",
		"reject_non_fqdn_sender",
		"check_policy_service inet:127.0.0.1:10031",
	} {
		if !strings.Contains(joinedMTA, want) {
			t.Fatalf("missing expected MTA directive %q in:\n%s", want, joinedMTA)
		}
	}

	// Test bulk requeue_all
	requeueIDs, reqFlag, rErr := FilterQueueIDsForBulkAction(items, "requeue_all", "")
	if rErr != nil || reqFlag != "-r" || len(requeueIDs) != 2 {
		t.Fatalf("unexpected bulk requeue_all: ids=%v flag=%s err=%v", requeueIDs, reqFlag, rErr)
	}
}

/*
 * gateway_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"context"
	"net"
	"path/filepath"
	"testing"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func TestRuleEngineMilterWireProtocolAndTracking(t *testing.T) {
	rules := []GatewayRule{
		{
			ID:         "r-header",
			Priority:   10,
			Direction:  "inbound",
			Name:       "Tag Priority Client",
			Who:        RuleObjectDefinition{SenderPatterns: []string{"@vip.example.com"}},
			ActionKind: "modify_header",
			ActionParams: map[string]string{
				"header_name":  "X-SparkMail-VIP",
				"header_value": "true",
			},
			Enabled: true,
		},
		{
			ID:         "r-exe",
			Priority:   20,
			Direction:  "inbound",
			Name:       "Block Executables",
			What:       RuleObjectDefinition{BlockedExtensions: []string{".exe", ".scr"}},
			ActionKind: "block",
			Enabled:    true,
		},
	}

	dec := EvaluateRules(rules, MessageEnvelope{
		Direction:   "inbound",
		Sender:      "alice@vip.example.com",
		Recipients:  []string{"bob@local.example.com"},
		Attachments: []string{"payroll.pdf"},
	})
	if dec.Disposition != "accept" || dec.AddedHeaders["X-SparkMail-VIP"] != "true" {
		t.Fatalf("unexpected rule decision: %+v", dec)
	}

	blk := EvaluateRules(rules, MessageEnvelope{
		Direction:   "inbound",
		Sender:      "attacker@evil.example",
		Recipients:  []string{"bob@local.example.com"},
		Attachments: []string{"invoice.exe"},
	})
	if blk.Disposition != "block" {
		t.Fatalf("expected .exe attachment to be blocked, got %+v", blk)
	}

	// Real Milter v2 binary stream test over net.Pipe()
	cConn, sConn := net.Pipe()
	srv := &MilterServer{LoadRules: func() []GatewayRule { return rules }}
	go srv.HandleConn(sConn)
	defer func() { _ = cConn.Close() }()

	_ = WriteMilterPacket(cConn, smficOptNeg, make([]byte, 12))
	if cmd, _, err := ReadMilterPacket(cConn); err != nil || cmd != smficOptNeg {
		t.Fatalf("expected SMFIC_OPTNEG ack, got cmd=%c err=%v", cmd, err)
	}
	_ = WriteMilterPacket(cConn, smficMail, []byte("<alice@vip.example.com>\x00"))
	_, _, _ = ReadMilterPacket(cConn)
	_ = WriteMilterPacket(cConn, smficHeader, []byte("Subject\x00Hello\x00"))
	_, _, _ = ReadMilterPacket(cConn)

	start := time.Now()
	_ = WriteMilterPacket(cConn, smficBodyEOB, nil)
	cmd1, _, err := ReadMilterPacket(cConn)
	if err != nil || cmd1 != smfirAddHeader {
		t.Fatalf("expected SMFIR_ADDHEADER on VIP message, got cmd=%c err=%v", cmd1, err)
	}
	cmd2, _, err := ReadMilterPacket(cConn)
	if err != nil || cmd2 != smfirAccept {
		t.Fatalf("expected SMFIR_ACCEPT, got cmd=%c err=%v", cmd2, err)
	}
	if elapsed := time.Since(start); elapsed > 35*time.Millisecond {
		t.Fatalf("milter latency exceeded 35ms SLA: %v", elapsed)
	}
	_ = WriteMilterPacket(cConn, smficQuit, nil)

	// Tracking center parser + DB persistence + Cluster HMAC
	ctx := context.Background()
	db, err := store.Open(ctx, filepath.Join(t.TempDir(), "gw.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}
	ev, ok := ParsePostfixLogLine("Nov 27 12:00:01 mx postfix/smtp[421]: 9A1B2C3D4E: to=<bob@example.com>, relay=mx.example.com[1.2.3.4]:25, dsn=2.0.0, status=sent (250 2.0.0 Ok)")
	if !ok || ev.QueueID != "9A1B2C3D4E" || ev.Status != "sent" {
		t.Fatalf("ParsePostfixLogLine failed: ok=%v ev=%+v", ok, ev)
	}
	if err := RecordTrackingEvent(ctx, db, "", ev); err != nil {
		t.Fatal(err)
	}
	found, err := SearchTrackingEvents(ctx, db, "9A1B2C3D4E", "sent", 10)
	if err != nil || len(found) != 1 {
		t.Fatalf("SearchTrackingEvents failed: found=%v err=%v", found, err)
	}

	secret := []byte("0123456789abcdef0123456789abcdef")
	now := time.Now().UTC()
	sig := SignClusterPayload(secret, now.Unix(), []byte("sync-payload"))
	if err := VerifyClusterPayload(secret, now.Unix(), []byte("sync-payload"), sig, now); err != nil {
		t.Fatalf("VerifyClusterPayload failed: %v", err)
	}
}

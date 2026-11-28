/*
 * threat_postscreen_test.go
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
	"strings"
	"testing"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func openGatewayTestDB(t *testing.T) *store.Store {
	t.Helper()
	ctx := context.Background()
	st, err := store.Open(ctx, filepath.Join(t.TempDir(), "gw.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if err := st.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}
	return st
}

func TestPostscreenAccessRepoAndCIDRRender(t *testing.T) {
	st := openGatewayTestDB(t)
	ctx := context.Background()

	if _, err := UpsertPostscreenAccess(ctx, st, "bad-cidr", "permit", "manual", "bad", true); err == nil {
		t.Fatalf("expected invalid CIDR error")
	}
	entry, err := UpsertPostscreenAccess(ctx, st, "203.0.113.10", "permit", "manual", "Partner MX", true)
	if err != nil || entry.CIDR != "203.0.113.10/32" {
		t.Fatalf("unexpected UpsertPostscreenAccess result: entry=%+v err=%v", entry, err)
	}
	if _, err := UpsertPostscreenAccess(ctx, st, "198.51.100.0/24", "drop", "manual", "Spam block", true); err != nil {
		t.Fatal(err)
	}

	list, err := ListPostscreenAccess(ctx, st)
	if err != nil || len(list) != 2 {
		t.Fatalf("expected 2 postscreen entries, got %d err=%v", len(list), err)
	}
	rendered := RenderPostscreenAccessCIDR(list)
	if !strings.Contains(rendered, "203.0.113.10/32\tpermit") || !strings.Contains(rendered, "198.51.100.0/24\tdrop") {
		t.Fatalf("unexpected rendered postscreen_access.cidr:\n%s", rendered)
	}
}

func TestRPZConfigPersistenceAndWhitelistValidation(t *testing.T) {
	st := openGatewayTestDB(t)
	ctx := context.Background()

	cfg := DefaultRPZThreatConfig()
	cfg.Enabled = true
	cfg.ActiveFeeds = append(cfg.ActiveFeeds, "SEFINEK-PHISHING-ARMY", "NON_EXISTENT_FEED")
	cfg.CustomWhitelist = []string{"https://partner.example.com/portal"}
	if err := SaveRPZThreatConfig(ctx, st, cfg); err != nil {
		t.Fatal(err)
	}

	loaded, err := LoadRPZThreatConfig(ctx, st)
	if err != nil {
		t.Fatal(err)
	}
	if !loaded.Enabled || len(loaded.CustomWhitelist) != 1 || loaded.CustomWhitelist[0] != "partner.example.com" {
		t.Fatalf("unexpected loaded RPZ config: %+v", loaded)
	}
}

func TestMilterDLRerstrictionAndPreDKIMDisclaimer(t *testing.T) {
	st := openGatewayTestDB(t)
	ctx := context.Background()

	_, _ = st.Exec(ctx, `INSERT INTO organizations (id, name, slug) VALUES ('org-1', 'Org1', 'org1')`)
	_, _ = st.Exec(ctx, `INSERT INTO domains (id, org_id, domain_name, disclaimer_enabled, disclaimer_html, disclaimer_text, disclaimer_exclusions_json)
		VALUES ('dom-1', 'org-1', 'corp.example', TRUE, '<p>Legal Notice for {{domain}}</p>', 'Legal Notice for {{domain}}', '["vip@corp.example"]')`)
	_, _ = st.Exec(ctx, `INSERT INTO distribution_lists (id, domain_id, address, moderation_mode, active)
		VALUES ('dl-1', 'dom-1', 'staff@corp.example', 'members_only', TRUE)`)
	_, _ = st.Exec(ctx, `INSERT INTO distribution_list_members (id, dl_id, member_email, member_role)
		VALUES ('dlm-1', 'dl-1', 'alice@corp.example', 'member')`)

	if dec := CheckDBDLRestriction(ctx, st, "outsider@evil.example", "staff@corp.example"); dec.Allowed || dec.Code != "550 5.7.1" {
		t.Fatalf("expected non-member blocked from members_only DL, got %+v", dec)
	}
	if dec := CheckDBDLRestriction(ctx, st, "alice@corp.example", "staff@corp.example"); !dec.Allowed {
		t.Fatalf("expected DL member allowed, got %+v", dec)
	}

	if exSpec := ResolveDBDomainDisclaimer(ctx, st, "vip@corp.example"); exSpec.Enabled {
		t.Fatalf("expected excluded VIP sender not to get disclaimer")
	}
	spec := ResolveDBDomainDisclaimer(ctx, st, "bob@corp.example")
	if !spec.Enabled || !strings.Contains(spec.HTML, "corp.example") {
		t.Fatalf("expected domain disclaimer spec, got %+v", spec)
	}
	if _, changed := InjectDisclaimer([]byte("signed"), "multipart/signed; protocol=\"application/pkcs7-signature\"", spec); changed {
		t.Fatalf("S/MIME signed payload must not be altered")
	}

	srv := NewDBMilterServer(st)
	cConn, sConn := net.Pipe()
	go srv.HandleConn(sConn)
	defer func() { _ = cConn.Close() }()

	_ = WriteMilterPacket(cConn, smficOptNeg, make([]byte, 12))
	_, _, _ = ReadMilterPacket(cConn)
	_ = WriteMilterPacket(cConn, smficMail, []byte("<bob@corp.example>\x00"))
	_, _, _ = ReadMilterPacket(cConn)
	_ = WriteMilterPacket(cConn, smficHeader, []byte("Content-Type\x00text/html\x00"))
	_, _, _ = ReadMilterPacket(cConn)
	_ = WriteMilterPacket(cConn, smficBody, []byte("<html><body><p>Hi</p></body></html>"))
	_, _, _ = ReadMilterPacket(cConn)
	_ = WriteMilterPacket(cConn, smficBodyEOB, nil)
	cmd1, bodyOut, _ := ReadMilterPacket(cConn)
	if cmd1 != smfirReplBody || !strings.Contains(string(bodyOut), "sparkmail-disclaimer") {
		t.Fatalf("expected SMFIR_REPLBODY with pre-DKIM disclaimer, got cmd=%c body=%q", cmd1, string(bodyOut))
	}
	cmd2, _, _ := ReadMilterPacket(cConn)
	if cmd2 != smfirAccept {
		t.Fatalf("expected SMFIR_ACCEPT, got %c", cmd2)
	}
	_ = WriteMilterPacket(cConn, smficQuit, nil)
}

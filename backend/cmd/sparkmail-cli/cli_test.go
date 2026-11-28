package main

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"mail-hostname/backend/internal/agent/drivers"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/web/store"
)

func TestCLIBootstrapAndAuditVerify(t *testing.T) {
	tmp := t.TempDir()
	dbPath := filepath.Join(tmp, "cli.db")
	var out bytes.Buffer
	if err := runCLI([]string{"--db", dbPath, "prov", "bootstrap-admin", "Acme", "acme.example.com", "admin@acme.example.com", "Secret#2026"}, &out); err != nil {
		t.Fatalf("bootstrap-admin CLI failed: %v", err)
	}
	if !strings.Contains(out.String(), "admin@acme.example.com") {
		t.Fatalf("expected JSON email output, got: %s", out.String())
	}

	out.Reset()
	if err := runCLI([]string{"--db", dbPath, "audit"}, &out); err != nil {
		t.Fatalf("audit verify CLI failed: %v", err)
	}
	if !strings.Contains(out.String(), `"chain_valid":true`) {
		t.Fatalf("expected valid audit chain from CLI, got: %s", out.String())
	}

	// Verify map synchronization writes non-empty Dovecot users + Postfix maps + default folders
	ctx := context.Background()
	db, err := store.Open(ctx, dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	repo := core.NewRepo(db)
	paths := drivers.MailMapPaths{
		DovecotUsersFile:   filepath.Join(tmp, "dovecot_users"),
		PostfixVirtualFile: filepath.Join(tmp, "virtual"),
		PostfixDomainsFile: filepath.Join(tmp, "vdomains"),
		PostfixMailboxMap:  filepath.Join(tmp, "vmaps"),
		VmailBaseDir:       filepath.Join(tmp, "vmail"),
		DKIMKeyDir:         filepath.Join(tmp, "dkim"),
		MTASTSDir:          filepath.Join(tmp, "mta-sts"),
		SkipExternalReload: true,
	}
	res, err := syncRepoMapsToHost(ctx, repo, paths)
	if err != nil {
		t.Fatalf("syncRepoMapsToHost failed: %v", err)
	}
	if res["domains_synced"] != 1 || res["mailboxes_synced"] != 1 {
		t.Fatalf("unexpected sync counts: %+v", res)
	}
	rawUsers, rErr := os.ReadFile(paths.DovecotUsersFile)
	if rErr != nil || !strings.Contains(string(rawUsers), "admin@acme.example.com:{ARGON2ID}") {
		t.Fatalf("expected populated dovecot users file, err=%v raw=%q", rErr, string(rawUsers))
	}

	for _, unit := range []string{"policyd", "amavis", "dnscache"} {
		if _, uErr := resolveServiceUnitArg(unit); uErr != nil {
			t.Fatalf("expected unit %q to resolve, got err: %v", unit, uErr)
		}
	}

	out.Reset()
	if err := runCLI([]string{"--db", dbPath, "domain", "list"}, &out); err != nil {
		t.Fatalf("domain list CLI failed: %v", err)
	}
	if !strings.Contains(out.String(), "acme.example.com") {
		t.Fatalf("expected domain list output, got: %s", out.String())
	}

	out.Reset()
	if err := runCLI([]string{"--db", dbPath, "account", "list"}, &out); err != nil {
		t.Fatalf("account list CLI failed: %v", err)
	}
	if !strings.Contains(out.String(), "admin@acme.example.com") {
		t.Fatalf("expected account list output, got: %s", out.String())
	}

	out.Reset()
	if err := runCLI([]string{"version"}, &out); err != nil {
		t.Fatalf("version CLI failed: %v", err)
	}
	if !strings.Contains(out.String(), Version) {
		t.Fatalf("expected version %q, got: %s", Version, out.String())
	}
}

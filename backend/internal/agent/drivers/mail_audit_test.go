/*
 * mail_audit_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/config"
)

func testMailMapPaths(t *testing.T) MailMapPaths {
	t.Helper()
	base := t.TempDir()
	return MailMapPaths{
		DovecotUsersFile:   filepath.Join(base, "dovecot/users"),
		PostfixVirtualFile: filepath.Join(base, "postfix/virtual"),
		PostfixDomainsFile: filepath.Join(base, "postfix/virtual_mailbox_domains"),
		PostfixMailboxMap:  filepath.Join(base, "postfix/virtual_mailbox_maps"),
		VmailBaseDir:       filepath.Join(base, "vmail"),
		DKIMKeyDir:         filepath.Join(base, "dkim"),
		MTASTSDir:          filepath.Join(base, "mta-sts"),
		SkipExternalReload: true,
	}
}

func TestSMSAud01FailClosedAndAtomicSync(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("POSIX permissions required")
	}
	paths := testMailMapPaths(t)
	ctx := context.Background()

	if err := SyncMailboxWithPaths(ctx, paths, MailboxSyncConfig{
		DomainName:   "example.com",
		LocalPart:    "alice",
		PasswordHash: "{ARGON2ID}$argon2id$v=19$m=65536,t=3,p=1$salt$hash",
		QuotaMB:      2048,
		Active:       true,
	}); err != nil {
		t.Fatalf("initial SyncMailboxWithPaths failed: %v", err)
	}

	// Simulate chmod 0000 read denial (when running non-root) or read permission block
	if os.Geteuid() != 0 {
		if err := os.Chmod(paths.DovecotUsersFile, 0000); err != nil {
			t.Fatalf("chmod failed: %v", err)
		}
		defer func() { _ = os.Chmod(paths.DovecotUsersFile, 0640) }()

		err := SyncMailboxWithPaths(ctx, paths, MailboxSyncConfig{
			DomainName:   "example.com",
			LocalPart:    "bob",
			PasswordHash: "{ARGON2ID}$argon2id$v=19$m=65536,t=3,p=1$salt$hash2",
			QuotaMB:      1024,
			Active:       true,
		})
		if err == nil {
			t.Fatalf("expected fail-closed error when dovecot/users is unreadable (chmod 0000)")
		}
		_ = os.Chmod(paths.DovecotUsersFile, 0640)
		raw, _ := os.ReadFile(paths.DovecotUsersFile)
		if !strings.Contains(string(raw), "alice@example.com") {
			t.Fatalf("existing alice mailbox must survive fail-closed abort, got: %s", string(raw))
		}
	}
}

func TestSMSAud02DomainDeletePreservesSiblings(t *testing.T) {
	paths := testMailMapPaths(t)
	ctx := context.Background()

	for _, dom := range []string{"mail.com", "sub.mail.com", "gmail.com"} {
		if _, err := ProvisionMailDomain(ctx, paths, dom, "default", "enforce"); err != nil {
			t.Fatalf("ProvisionMailDomain(%s) failed: %v", dom, err)
		}
		if err := SyncMailboxWithPaths(ctx, paths, MailboxSyncConfig{
			DomainName:   dom,
			LocalPart:    "admin",
			PasswordHash: "{ARGON2ID}test",
			QuotaMB:      1024,
			Active:       true,
		}); err != nil {
			t.Fatalf("SyncMailbox(%s) failed: %v", dom, err)
		}
	}

	if err := DeleteMailDomainResourcesWithPaths(ctx, paths, "mail.com"); err != nil {
		t.Fatalf("DeleteMailDomainResourcesWithPaths failed: %v", err)
	}

	usersRaw, err := os.ReadFile(paths.DovecotUsersFile)
	if err != nil {
		t.Fatalf("failed reading users file: %v", err)
	}
	usersStr := string(usersRaw)
	if strings.Contains(usersStr, "admin@mail.com") {
		t.Fatalf("admin@mail.com should have been deleted")
	}
	if !strings.Contains(usersStr, "admin@sub.mail.com") || !strings.Contains(usersStr, "admin@gmail.com") {
		t.Fatalf("sibling domains destroyed by domain deletion: %s", usersStr)
	}

	domainsRaw, err := os.ReadFile(paths.PostfixDomainsFile)
	if err != nil {
		t.Fatalf("failed reading domains file: %v", err)
	}
	domainsStr := string(domainsRaw)
	if !strings.Contains(domainsStr, "sub.mail.com OK") || !strings.Contains(domainsStr, "gmail.com OK") {
		t.Fatalf("sibling domains missing from virtual_mailbox_domains: %s", domainsStr)
	}
}

func TestSMSAud04ConfigEditorValidationRollbackAndEscapeGuard(t *testing.T) {
	tmp := t.TempDir()
	rootDir := filepath.Join(tmp, "postfix")
	backupDir := filepath.Join(tmp, "backups")
	if err := os.MkdirAll(rootDir, 0750); err != nil {
		t.Fatal(err)
	}
	mainCF := filepath.Join(rootDir, "main.cf")
	original := "myhostname = mail.example.com\n"
	if err := os.WriteFile(mainCF, []byte(original), 0644); err != nil {
		t.Fatal(err)
	}

	profile := config.ResolveDistroProfile("debian", "13")
	if _, err := ResolveSafeConfigTarget(rootDir, "main.cf", "../../etc/shadow"); err == nil {
		t.Fatalf("expected path escape ../../etc/shadow to be rejected")
	}

	failingValidator := func(_ context.Context, _ string, targetPath string) error {
		raw, _ := os.ReadFile(targetPath)
		if strings.Contains(string(raw), "BROKEN_DIRECTIVE") {
			return errors.New("postconf syntax check failed")
		}
		return nil
	}

	_, err := WriteServiceConfigValidated(context.Background(), ServiceConfigWriteInput{
		RootDirOverride:    rootDir,
		BackupRootOverride: backupDir,
		Profile:            profile,
		Service:            "postfix",
		SubPath:            "main.cf",
		Content:            "BROKEN_DIRECTIVE = true\n",
		Validator:          failingValidator,
	})
	if err == nil {
		t.Fatalf("expected broken config write to fail and trigger rollback")
	}
	afterRaw, _ := os.ReadFile(mainCF)
	if string(afterRaw) != original {
		t.Fatalf("rollback failed to restore original main.cf; got %q want %q", string(afterRaw), original)
	}
}

func TestSMSAud06PostureFloorsAndHeaders(t *testing.T) {
	badResp := EvaluateSecurityPostureFacts(PostureObservedFacts{
		UnboundVersion:   "1.19.0",
		CorazaVersion:    "3.6.0",
		ResticVersion:    "0.16.4",
		DovecotVersion:   "2.3.21",
		PostfixVersion:   "3.8.0",
		RspamdVersion:    "3.9.0",
		DovecotMainConf:  "ssl = no\n",
		PostfixMasterCF:  "127.0.0.1:10025 inet n - n - - smtpd\n",
		RspamdWorkerConf: "bind_socket = \"0.0.0.0:11334\";",
		StagingDirPath:   "/tmp/sparkmail",
	})
	if len(badResp.GetWarnings()) < 8 {
		t.Fatalf("expected floor & hardening warnings for outdated/insecure facts, got %v", badResp.GetWarnings())
	}

	goodResp := EvaluateSecurityPostureFacts(PostureObservedFacts{
		CrowdSecActive:          true,
		BouncerActive:           true,
		PolicydActive:           true,
		AmavisActive:            true,
		CorazaInstalled:         true,
		CorazaVersion:           "3.8.1",
		UnboundVersion:          "1.26.2",
		DovecotVersion:          "2.4.5",
		PostfixVersion:          "3.11.8",
		RspamdVersion:           "4.3.1",
		ResticVersion:           "0.20.0",
		ClamavVersion:           "1.5.5",
		NginxVersion:            "1.30.8",
		OpensslVersion:          "3.5.9",
		AmavisVersion:           "2.15.0",
		DovecotMainConf:         "dovecot_config_version = 2.4.0\ndovecot_storage_version = 2.4.0\n",
		PostfixMasterCF:         "127.0.0.1:10025 inet n - n - - smtpd\n  -o receive_override_options=no_milters,no_header_body_checks\n",
		RspamdWorkerConf:        "bind_socket = \"127.0.0.1:11334\";",
		StagingDirPath:          "/var/sparkmail/tmp",
		SELinuxOrAppArmorActive: true,
	})
	if len(goodResp.GetWarnings()) != 0 {
		t.Fatalf("expected zero warnings on hardened baseline, got %v", goodResp.GetWarnings())
	}

	amavisCfg := RenderAmavisConfig(&agentv1.SyncAmavisConfigRequest{
		Hostname:      "mail.example.com",
		DomainName:    "example.com",
		Enabled:       true,
		SpamTagLevel:  2.0,
		SpamTag2Level: 6.2,
		SpamKillLevel: 8.5,
		AvScanEnabled: true,
		DkimVerify:    true,
	})
	if !strings.Contains(amavisCfg, "$forward_method = 'smtp:[127.0.0.1]:10028';") || !strings.Contains(amavisCfg, "ClamAV-clamd") {
		t.Fatalf("unexpected rendered amavisd.conf: %s", amavisCfg)
	}
}

func TestSMSAud08DatabaseScriptUsesStdinNeverCLIArgs(t *testing.T) {
	secret := "S3cr3t!P@ssw0rd"
	for _, engine := range []string{"mariadb", "postgresql"} {
		_, args, stdin, err := BuildDatabaseProvisionScript(engine, "sparkmail_db", "sparkmail_usr", secret)
		if err != nil {
			t.Fatalf("BuildDatabaseProvisionScript(%s) failed: %v", engine, err)
		}
		joinedArgs := strings.Join(args, " ")
		if strings.Contains(joinedArgs, secret) {
			t.Fatalf("secret leaked onto CLI args for %s: %s", engine, joinedArgs)
		}
		if !strings.Contains(string(stdin), secret) {
			t.Fatalf("expected SQL secret to be piped cleanly via stdin for %s", engine)
		}
	}
}

func TestRenderNginxAndTransportMaps(t *testing.T) {
	vhost, err := RenderNginxVhostConfig(&agentv1.SyncVirtualHostRequest{
		DomainName:     "mail.example.com",
		ProxyPort:      12080,
		SslEnabled:     true,
		ForceHttps:     true,
		WafMode:        "enforcing",
		EnableEasProxy: true,
	})
	if err != nil {
		t.Fatalf("RenderNginxVhostConfig failed: %v", err)
	}
	if !strings.Contains(vhost, "coraza on;") || !strings.Contains(vhost, "proxy_read_timeout 3600s;") || !strings.Contains(vhost, "listen 19443 ssl;") {
		t.Fatalf("missing Coraza, ActiveSync timeout, or isolated 19443 admin listener in rendered nginx vhost")
	}

	localLines, err := BuildUnboundLocalData("example.com", []*agentv1.DNSRecord{
		{Name: "example.com", Type: "MX", Content: "mail.example.com", Priority: 10, Ttl: 300},
		{Name: "example.com", Type: "TXT", Content: "v=spf1 mx -all", Ttl: 300},
	})
	if err != nil || len(localLines) != 3 {
		t.Fatalf("BuildUnboundLocalData unexpected result: lines=%+v err=%v", localLines, err)
	}
}

func TestBareUsernamePasswdAliasLifecycle(t *testing.T) {
	paths := testMailMapPaths(t)
	ctx := context.Background()

	sync := func(dom, lp string) {
		if err := SyncMailboxWithPaths(ctx, paths, MailboxSyncConfig{
			DomainName:   dom,
			LocalPart:    lp,
			PasswordHash: "{ARGON2ID}$argon2id$v=19$m=65536,t=3,p=1$salt$" + dom + lp,
			QuotaMB:      1024,
			Active:       true,
		}); err != nil {
			t.Fatalf("SyncMailbox(%s@%s) failed: %v", lp, dom, err)
		}
	}

	sync("a.example.com", "alice")
	sync("a.example.com", "bob")
	sync("b.example.com", "bob")

	raw, err := os.ReadFile(paths.DovecotUsersFile)
	if err != nil {
		t.Fatal(err)
	}
	s := string(raw)
	if !strings.Contains(s, "alice:{ARGON2ID}") || !strings.Contains(s, "user=alice@a.example.com") {
		t.Fatalf("expected unique bare alias for alice, got:\n%s", s)
	}
	if strings.Contains(s, "\nbob:{ARGON2ID}") {
		t.Fatalf("expected ambiguous bare alias for bob to be suppressed, got:\n%s", s)
	}

	if err := DeleteMailDomainResourcesWithPaths(ctx, paths, "a.example.com"); err != nil {
		t.Fatal(err)
	}
	afterRaw, err := os.ReadFile(paths.DovecotUsersFile)
	if err != nil {
		t.Fatal(err)
	}
	after := string(afterRaw)
	if strings.Contains(after, "alice@a.example.com") || strings.Contains(after, "alice:") || strings.Contains(after, "bob@a.example.com") {
		t.Fatalf("expected deleted domain canonical and alias entries removed, got:\n%s", after)
	}
	if !strings.Contains(after, "bob@b.example.com:{ARGON2ID}") || !strings.Contains(after, "bob:{ARGON2ID}") || !strings.Contains(after, "user=bob@b.example.com") {
		t.Fatalf("expected bob@b.example.com to promote bare bob alias cleanly after a.example.com deletion, got:\n%s", after)
	}
}

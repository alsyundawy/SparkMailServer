/*
 * amavis_driver.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"fmt"
	"os"
	"os/user"
	"strconv"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

const amavisConfPath = "/etc/amavis/amavisd.conf"

func sanitizeAmavisScalar(v, fallback string) string {
	clean := strings.TrimSpace(v)
	if clean == "" || strings.ContainsAny(clean, "'\";\r\n\x00$`\\") {
		return fallback
	}
	return clean
}

// RenderAmavisConfig renders hardened loop-free amavisd-new 2.15 configuration integrated with ClamAV & Postfix.
func RenderAmavisConfig(req *agentv1.SyncAmavisConfigRequest) string {
	host := sanitizeAmavisScalar(req.GetHostname(), "mail.sparkmail.local")
	dom := sanitizeAmavisScalar(req.GetDomainName(), "sparkmail.local")
	tagLvl := req.GetSpamTagLevel()
	if tagLvl == 0 {
		tagLvl = 2.0
	}
	tag2Lvl := req.GetSpamTag2Level()
	if tag2Lvl <= 0 {
		tag2Lvl = 6.2
	}
	killLvl := req.GetSpamKillLevel()
	if killLvl < tag2Lvl {
		killLvl = 8.5
	}
	maxLvls := req.GetMaxLevels()
	if maxLvls <= 0 {
		maxLvls = 14
	}
	maxFiles := req.GetMaxFiles()
	if maxFiles <= 0 {
		maxFiles = 1500
	}

	var b strings.Builder
	b.WriteString("use strict;\n# Managed by SparkMailServer sparkmail-amavis (amavisd-new 2.15.0)\n")
	b.WriteString("$daemon_user  = 'amavis';\n$daemon_group = 'amavis';\n")
	b.WriteString("$MYHOME   = '/var/lib/amavis';\n")
	b.WriteString("$TEMPBASE = '/var/lib/amavis/tmp';\n")
	b.WriteString("$QUARANTINEDIR = '/var/lib/amavis/quarantine';\n")
	b.WriteString("$pid_file  = '/run/amavis/amavisd.pid';\n")
	b.WriteString("$lock_file = '/run/amavis/amavisd.lock';\n")
	b.WriteString("$helpers_home = \"$MYHOME/var\";\n")
	fmt.Fprintf(&b, "$mydomain = '%s';\n$myhostname = '%s';\n", dom, host)
	b.WriteString("$max_servers = 4;\n")
	b.WriteString("$inet_socket_bind = '127.0.0.1';\n")
	b.WriteString("$inet_socket_port = [10024, 10027];\n")
	b.WriteString("$forward_method = 'smtp:[127.0.0.1]:10028';\n")
	b.WriteString("$notify_method  = 'smtp:[127.0.0.1]:10025';\n")
	fmt.Fprintf(&b, "$MAXLEVELS = %d;\n$MAXFILES  = %d;\n", maxLvls, maxFiles)
	fmt.Fprintf(&b, "$sa_tag_level_deflt  = %.2f;\n$sa_tag2_level_deflt = %.2f;\n$sa_kill_level_deflt = %.2f;\n", tagLvl, tag2Lvl, killLvl)
	b.WriteString("$sa_spam_subject_tag = '[SPAM] ';\n")
	b.WriteString("$final_virus_destiny  = D_DISCARD;\n")
	b.WriteString("$final_banned_destiny = D_BOUNCE;\n")
	b.WriteString("$final_spam_destiny   = D_DISCARD;\n")
	b.WriteString("$virus_quarantine_to  = 'virus-quarantine';\n")
	b.WriteString("$spam_quarantine_to   = 'spam-quarantine';\n")
	if req.GetDkimVerify() {
		b.WriteString("$enable_dkim_verification = 1;\n")
	} else {
		b.WriteString("$enable_dkim_verification = 0;\n")
	}
	b.WriteString("$interface_policy{'10027'} = 'ORIGINATING';\n")
	b.WriteString("$policy_bank{'ORIGINATING'} = {\n  originating => 1,\n  bypass_spam_checks_maps => [1],\n  bypass_header_checks_maps => [1],\n};\n")
	if req.GetAvScanEnabled() {
		b.WriteString("@av_scanners = (\n  ['ClamAV-clamd', \\&ask_daemon, [\"CONTSCAN {}\\n\", '/run/clamav/clamd.ctl'], qr/\\bOK$/m, qr/\\bFOUND$/m, qr/^.*?: (?!Infected Archive)(.*) FOUND$/m],\n  ['ClamAV-clamd-tcp', \\&ask_daemon, [\"CONTSCAN {}\\n\", '127.0.0.1:3310'], qr/\\bOK$/m, qr/\\bFOUND$/m, qr/^.*?: (?!Infected Archive)(.*) FOUND$/m],\n);\n")
	} else {
		b.WriteString("@av_scanners = ();\n")
	}
	b.WriteString("@av_scanners_backup = ();\n1; # insure a defined return value\n")
	return b.String()
}

// SyncAmavisConfig writes /etc/amavis/amavisd.conf safely and reloads sparkmail-amavis.
func SyncAmavisConfig(ctx context.Context, req *agentv1.SyncAmavisConfigRequest, skipReload bool) error {
	if req == nil {
		return fmt.Errorf("sync amavis config request is nil")
	}
	rendered := RenderAmavisConfig(req)
	if err := WriteAtomic(amavisConfPath, rendered, 0640); err != nil {
		return err
	}
	if os.Geteuid() == 0 {
		if grp, err := user.LookupGroup("amavis"); err == nil {
			if gid, pErr := strconv.Atoi(grp.Gid); pErr == nil && gid >= 0 {
				_ = os.Chown(amavisConfPath, 0, gid)
			}
		}
	}
	if !skipReload {
		bin := firstAllowedBinary("/opt/sparkmail/amavis/sbin/amavisd", "/usr/sbin/amavisd-new")
		if _, err := os.Stat(bin); err == nil {
			if _, vErr := execsafe.RunDirectCombined(ctx, 15*time.Second, bin, "-c", amavisConfPath, "test-config"); vErr != nil {
				return fmt.Errorf("amavisd validation failed: %w", vErr)
			}
		}
		_, _ = execsafe.RunDirect(ctx, 15*time.Second, systemctlBin, "restart", "sparkmail-amavis")
	}
	return nil
}

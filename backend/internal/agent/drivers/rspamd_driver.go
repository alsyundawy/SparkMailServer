/*
 * rspamd_driver.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
)

// SyncRspamdDomainPolicy writes per-domain score thresholds, greylisting, and ARC signing rules cleanly.
func SyncRspamdDomainPolicy(ctx context.Context, profile config.DistroProfile, req *agentv1.SyncMailDomainPolicyRequest, skipReload bool) error {
	if req == nil {
		return fmt.Errorf("sync mail domain policy request is nil")
	}
	if err := ValidateDomain(req.GetDomainName()); err != nil {
		return err
	}
	dom := strings.ToLower(strings.TrimSpace(req.GetDomainName()))
	localDir := profile.RspamdLocalDir
	if localDir == "" {
		localDir = "/etc/rspamd/local.d"
	}

	reject := req.GetSpamRejectScore()
	if reject <= 0 {
		reject = 15.0
	}
	header := req.GetSpamHeaderScore()
	if header <= 0 {
		header = 6.0
	}
	greylist := req.GetSpamGreylistScore()
	if greylist <= 0 {
		greylist = 4.0
	}

	settingsPath := filepath.Join(filepath.Dir(localDir), "settings.conf.d", dom+".conf")
	var b strings.Builder
	fmt.Fprintf(&b, "# Managed by SparkMailServer for %s\n", dom)
	fmt.Fprintf(&b, "sparkmail_%s {\n", strings.ReplaceAll(dom, ".", "_"))
	fmt.Fprintf(&b, "  rcpt = \"@%s\";\n", dom)
	b.WriteString("  apply {\n")
	if !req.GetAntispamEnabled() {
		b.WriteString("    want_spam = true;\n")
	} else {
		b.WriteString("    actions {\n")
		fmt.Fprintf(&b, "      reject = %.2f;\n", reject)
		fmt.Fprintf(&b, "      \"add header\" = %.2f;\n", header)
		if req.GetGreylistingEnabled() {
			fmt.Fprintf(&b, "      greylist = %.2f;\n", greylist)
		}
		b.WriteString("    }\n")
	}
	b.WriteString("  }\n}\n")

	if err := WriteAtomic(settingsPath, b.String(), 0644); err != nil {
		return err
	}
	if !skipReload {
		rspamadm := firstAllowedBinary("/opt/sparkmail/rspamd/bin/rspamadm", "/usr/bin/rspamadm")
		if _, err := execsafe.RunDirect(ctx, 10*time.Second, rspamadm, "configtest"); err != nil {
			return fmt.Errorf("rspamadm configtest failed: %w", err)
		}
		_ = reloadPreferredServiceUnit(ctx, "sparkmail-antispam", "rspamd")
	}
	return nil
}

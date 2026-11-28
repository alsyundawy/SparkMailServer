/*
 * postscreen_driver.go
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
	"path/filepath"
	"regexp"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
	"github.com/alsyundawy/SparkMailServer/backend/internal/threatintel"
)

const defaultPostscreenAccessPath = "/etc/postfix/postscreen_access.cidr"

var smtpInetMasterRegexp = regexp.MustCompile(`(?m)^smtp\s+inet\s+.*smtpd\s*$`)

// RenderPostscreenMainCFDirectives computes Postfix main.cf directives for CVE-2023-51764 + Postscreen + Spamhaus DQS.
func RenderPostscreenMainCFDirectives(enabled bool, dqsKey, accessCIDRPath string) ([]string, error) {
	if err := threatintel.ValidateDQSKey(dqsKey); err != nil {
		return nil, err
	}
	if strings.TrimSpace(accessCIDRPath) == "" {
		accessCIDRPath = defaultPostscreenAccessPath
	}

	// Explicit CVE-2023-51764 SMTP Smuggling mitigation enforced unconditionally (ZPG-SEC-01)
	directives := []string{
		"smtpd_forbid_bare_newline = yes",
		"smtpd_forbid_bare_newline_exclusions = $mynetworks",
	}
	if !enabled {
		directives = append(directives,
			"postscreen_greet_action = ignore",
			"postscreen_dnsbl_action = ignore",
			"postscreen_denylist_action = ignore",
			"postscreen_dnsbl_sites =",
		)
		return directives, nil
	}

	zenSite := threatintel.ResolveDNSBLZone("zen.spamhaus.org", dqsKey) + "=127.0.0.[2..11]*2"
	sites := strings.Join([]string{
		zenSite,
		"bl.spamcop.net*1",
		"b.barracudacentral.org*2",
		"psbl.surriel.com*1",
	}, ", ")

	directives = append(directives,
		"postscreen_greet_wait = 2s",
		"postscreen_greet_action = enforce",
		"postscreen_bare_newline_enable = yes",
		"postscreen_bare_newline_action = enforce",
		"postscreen_pipelining_enable = yes",
		"postscreen_non_smtp_command_enable = yes",
		"postscreen_dnsbl_threshold = 3",
		"postscreen_dnsbl_max_ttl = 5m",
		"postscreen_dnsbl_action = enforce",
		"postscreen_denylist_action = drop",
		"postscreen_access_list = permit_mynetworks, cidr:"+accessCIDRPath,
		"postscreen_dnsbl_sites = "+sites,
	)
	return directives, nil
}

// ReconcilePostscreenMasterCF ensures Postfix master.cf switches incoming port 25 between postscreen and direct smtpd cleanly.
func ReconcilePostscreenMasterCF(masterCF string, enablePostscreen bool) string {
	const blockStart = "# BEGIN SPARKMAIL POSTSCREEN"
	const blockEnd = "# END SPARKMAIL POSTSCREEN"

	lines := strings.Split(masterCF, "\n")
	var kept []string
	skipping := false
	for _, line := range lines {
		if strings.TrimSpace(line) == blockStart {
			skipping = true
			continue
		}
		if strings.TrimSpace(line) == blockEnd {
			skipping = false
			continue
		}
		if !skipping {
			kept = append(kept, line)
		}
	}
	cleaned := strings.TrimSpace(strings.Join(kept, "\n"))
	if !enablePostscreen {
		// Restore uncommented stock smtpd listener if previously commented out
		cleaned = strings.ReplaceAll(cleaned, "#sparkmail-replaced# smtp ", "smtp ")
		if cleaned == "" {
			return "smtp      inet  n       -       n       -       -       smtpd\n"
		}
		return cleaned + "\n"
	}

	cleaned = smtpInetMasterRegexp.ReplaceAllStringFunc(cleaned, func(match string) string {
		return "#sparkmail-replaced# " + match
	})

	block := strings.Join([]string{
		blockStart,
		"smtp      inet  n       -       n       -       1       postscreen",
		"smtpd     pass  -       -       n       -       -       smtpd",
		"dnsblog   unix  -       -       n       -       0       dnsblog",
		"tlsproxy  unix  -       -       n       -       0       tlsproxy",
		blockEnd,
	}, "\n")
	if cleaned == "" {
		return block + "\n"
	}
	return cleaned + "\n\n" + block + "\n"
}

// SyncPostscreenPolicyWithPaths writes postscreen_access.cidr, updates master.cf & main.cf, validates and reloads Postfix.
func SyncPostscreenPolicyWithPaths(ctx context.Context, masterCFPath, accessCIDRPath string, req *agentv1.SyncPostscreenPolicyRequest, skipReload bool) error {
	if req == nil {
		return fmt.Errorf("sync postscreen request is nil")
	}
	directives, err := RenderPostscreenMainCFDirectives(req.GetEnabled(), req.GetSpamhausDqsKey(), accessCIDRPath)
	if err != nil {
		return err
	}
	cidrContent := strings.TrimSpace(req.GetAccessCidrContent())
	if cidrContent == "" {
		cidrContent = "# Managed by SparkMailServer\n127.0.0.0/8\tpermit\n::1/128\tpermit\n"
	} else if !strings.HasSuffix(cidrContent, "\n") {
		cidrContent += "\n"
	}
	if err := WriteAtomic(filepath.Clean(accessCIDRPath), cidrContent, 0644); err != nil {
		return err
	}

	if masterCFPath != "" {
		rawMaster, readErr := os.ReadFile(filepath.Clean(masterCFPath)) // #nosec G304 -- fixed Postfix master.cf path
		if readErr == nil {
			updatedMaster := ReconcilePostscreenMasterCF(string(rawMaster), req.GetEnabled())
			if err := WriteAtomic(filepath.Clean(masterCFPath), updatedMaster, 0644); err != nil {
				return err
			}
		}
	}

	if !skipReload {
		postconf := firstAllowedBinary("/opt/sparkmail/postfix/sbin/postconf", "/usr/sbin/postconf")
		args := append([]string{"-e"}, directives...)
		if _, err := execsafe.RunDirect(ctx, 10*time.Second, postconf, args...); err != nil {
			return fmt.Errorf("postconf postscreen apply failed: %w", err)
		}
		postfix := firstAllowedBinary("/opt/sparkmail/postfix/sbin/postfix", "/usr/sbin/postfix")
		if _, err := execsafe.RunDirect(ctx, 10*time.Second, postfix, "check"); err != nil {
			return fmt.Errorf("postfix check failed after postscreen update: %w", err)
		}
		_ = reloadPreferredServiceUnit(ctx, "sparkmail-mta", "postfix")
	}
	return nil
}

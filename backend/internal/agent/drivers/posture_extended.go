/*
 * posture_extended.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

// ExtendedPostureReport exposes deeper Zimbra/Unbound/NTP/SMTP-smuggling posture checks cleanly.
type ExtendedPostureReport struct {
	BareNewlineMitigated    bool     `json:"bare_newline_mitigated"`
	PostscreenActive        bool     `json:"postscreen_active"`
	UnboundPublicForwarders bool     `json:"unbound_public_forwarders"`
	UnboundRPZEnabled       bool     `json:"unbound_rpz_enabled"`
	NTPDriftMS              float64  `json:"ntp_drift_ms"`
	NTPSynchronized         bool     `json:"ntp_synchronized"`
	NofileLimitsConfigured  bool     `json:"nofile_limits_configured"`
	Warnings                []string `json:"warnings"`
}

// HasPublicUnboundForwarder checks Unbound config for external forwarders (8.8.8.8 / 1.1.1.1 / 9.9.9.9) prohibited on mail DNS caches.
func HasPublicUnboundForwarder(conf string) bool {
	inForward := false
	for raw := range strings.SplitSeq(conf, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		lower := strings.ToLower(line)
		if strings.HasPrefix(lower, "forward-zone:") {
			inForward = true
			continue
		}
		if strings.HasPrefix(lower, "server:") || strings.HasPrefix(lower, "remote-control:") || strings.HasPrefix(lower, "rpz:") {
			inForward = false
			continue
		}
		if inForward && strings.HasPrefix(lower, "forward-addr:") {
			addr := strings.TrimSpace(strings.TrimPrefix(lower, "forward-addr:"))
			if addr != "127.0.0.1" && addr != "::1" {
				return true
			}
		}
	}
	return false
}

// HasPostfixBareNewlineMitigation verifies smtpd_forbid_bare_newline is active (`yes` or `normalize`) against CVE-2023-51764.
func HasPostfixBareNewlineMitigation(val string) bool {
	v := strings.ToLower(strings.TrimSpace(val))
	return v == "yes" || v == "normalize"
}

var chronySystemTimeRegex = regexp.MustCompile(`System time\s*:\s*([0-9.]+)\s*seconds\s*(fast|slow)`)

// ParseChronyDriftMS parses `chronyc tracking` output to absolute clock skew in milliseconds.
func ParseChronyDriftMS(output string) (ms float64, ok bool) {
	m := chronySystemTimeRegex.FindStringSubmatch(output)
	if len(m) < 2 {
		return 0, false
	}
	secs, err := strconv.ParseFloat(m[1], 64)
	if err != nil {
		return 0, false
	}
	return math.Abs(secs * 1000.0), true
}

// CollectExtendedPostureChecks evaluates SMTP Smuggling, Postscreen, Unbound anti-forwarder, NTP skew, and file limits.
func CollectExtendedPostureChecks(ctx context.Context) ExtendedPostureReport {
	rep := ExtendedPostureReport{NTPSynchronized: true}
	postconf := firstAllowedBinary("/opt/sparkmail/postfix/sbin/postconf", "/usr/sbin/postconf")
	if out, err := execsafe.RunDirect(ctx, 5*time.Second, postconf, "-h", "smtpd_forbid_bare_newline"); err == nil {
		rep.BareNewlineMitigated = HasPostfixBareNewlineMitigation(out)
		if !rep.BareNewlineMitigated {
			rep.Warnings = append(rep.Warnings, "Postfix smtpd_forbid_bare_newline is not enforced (CVE-2023-51764 risk)")
		}
	}
	if out, err := execsafe.RunDirect(ctx, 5*time.Second, postconf, "-h", "postscreen_dnsbl_sites"); err == nil && strings.TrimSpace(out) != "" {
		rep.PostscreenActive = true
	}

	if unboundRaw, err := os.ReadFile("/etc/sparkmail/unbound/unbound.conf"); err == nil {
		if HasPublicUnboundForwarder(string(unboundRaw)) {
			rep.UnboundPublicForwarders = true
			rep.Warnings = append(rep.Warnings, "sparkmail-dnscache has external forward-zone; direct recursive DNS required for reliable RBL queries")
		}
	}
	if rpzRaw, err := os.ReadFile(filepath.Clean(defaultUnboundRPZConfPath)); err == nil && strings.Contains(string(rpzRaw), "zonefile:") {
		rep.UnboundRPZEnabled = true
	}

	chronyc := firstAllowedBinary("/usr/bin/chronyc", "/bin/chronyc")
	if out, err := execsafe.RunDirect(ctx, 5*time.Second, chronyc, "tracking"); err == nil {
		if drift, ok := ParseChronyDriftMS(out); ok {
			rep.NTPDriftMS = drift
			if drift > 500.0 {
				rep.NTPSynchronized = false
				rep.Warnings = append(rep.Warnings, "NTP clock drift exceeds 500ms; TOTP/DKIM/TLS verification at risk")
			}
		}
	}

	if _, err := os.Stat("/etc/security/limits.d/99-sparkmail.conf"); err == nil {
		rep.NofileLimitsConfigured = true
	}
	return rep
}

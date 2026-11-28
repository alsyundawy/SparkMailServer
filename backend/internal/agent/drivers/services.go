/*
 * services.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
)

const systemctlBin = "/usr/bin/systemctl"

var allowedServiceUnits = map[string]string{
	"sparkmail-dnscache":        "SparkMail Unbound DNSCache",
	"sparkmail-mta":             "SparkMail Postfix MTA",
	"sparkmail-store":           "SparkMail Dovecot Store",
	"sparkmail-antispam":        "SparkMail Rspamd Antispam",
	"sparkmail-antivirus":       "SparkMail ClamAV Scanner",
	"sparkmail-amavis":          "SparkMail Amavisd-New Filter",
	"sparkmail-policyd":         "SparkMail Unified Policyd",
	"sparkmail-cache":           "SparkMail Redis/Valkey Cache",
	"sparkmail-proxy":           "SparkMail Nginx Coraza Proxy",
	"sparkmail-agent":           "SparkMail Privileged Agent",
	"sparkmail-web":             "SparkMail Web & Admin Plane",
	"sparkmail-worker":          "SparkMail Milter & Worker",
	"sparkmail-eas":             "SparkMail ActiveSync Bridge",
	"postfix":                   "Postfix MTA",
	"dovecot":                   "Dovecot IMAP/Sieve",
	"rspamd":                    "Rspamd Antispam",
	"clamav-daemon":             "ClamAV Scanner",
	"clamd@scan":                "ClamAV Scanner",
	"nginx":                     "Nginx Coraza Edge",
	"unbound":                   "Unbound DNSCache",
	"mariadb":                   "MariaDB",
	"postgresql":                "PostgreSQL",
	"redis-server":              "Redis Cache",
	"redis":                     "Redis Cache",
	"valkey":                    "Valkey Cache",
	"crowdsec":                  "CrowdSec Engine",
	"crowdsec-firewall-bouncer": "CrowdSec Bouncer",
	"nftables":                  "nftables Firewall",
	"firewalld":                 "firewalld",
	"sparkmail-eas-bridge":      "SparkMail EAS Bridge",
}

// ResolveDistroServiceUnit maps logical service names to Zimbra-style sparkmail-* or distro systemd unit names (SMS-104).
func ResolveDistroServiceUnit(profile config.DistroProfile, logicalUnit string) (string, error) {
	u := strings.ToLower(strings.TrimSpace(logicalUnit))
	switch u {
	case "dnscache", "unbound":
		return "sparkmail-dnscache", nil
	case "mta":
		return "sparkmail-mta", nil
	case "store", "imap":
		return "sparkmail-store", nil
	case "antispam":
		return "sparkmail-antispam", nil
	case "antivirus":
		return "sparkmail-antivirus", nil
	case "amavis", "amavisd", "amavisd-new":
		return "sparkmail-amavis", nil
	case "policyd":
		return "sparkmail-policyd", nil
	case "proxy":
		return "sparkmail-proxy", nil
	case "cache":
		return "sparkmail-cache", nil
	case "eas":
		return "sparkmail-eas", nil
	case "redis":
		return profile.RedisServiceUnit, nil
	case "firewall":
		return profile.FirewallEngine, nil
	case "clamav":
		if profile.Family == config.FamilyEL {
			return "clamd@scan", nil
		}
		return "clamav-daemon", nil
	}
	if _, ok := allowedServiceUnits[u]; !ok {
		return "", fmt.Errorf("service unit %q is not in allowlist", logicalUnit)
	}
	return u, nil
}

func reloadPreferredServiceUnit(ctx context.Context, units ...string) error {
	var lastErr error
	for _, u := range units {
		if _, ok := allowedServiceUnits[u]; !ok {
			continue
		}
		if _, err := execsafe.RunDirect(ctx, 10*time.Second, systemctlBin, actionReload, u); err == nil {
			return nil
		} else {
			lastErr = err
		}
	}
	return lastErr
}

func isSystemdUnitActive(ctx context.Context, unit string) bool {
	if _, ok := allowedServiceUnits[unit]; !ok {
		return false
	}
	out, err := execsafe.RunDirect(ctx, 5*time.Second, systemctlBin, "is-active", unit)
	return err == nil && strings.TrimSpace(out) == "active"
}

// QuerySystemdUnitStatus queries live status, main PID, and memory consumption for an allowlisted unit.
func QuerySystemdUnitStatus(ctx context.Context, unit string) (*agentv1.ServiceUnitStatus, error) {
	displayName, ok := allowedServiceUnits[unit]
	if !ok {
		return nil, fmt.Errorf("service unit %q is not in allowlist", unit)
	}
	status := &agentv1.ServiceUnitStatus{
		Unit:        unit,
		DisplayName: displayName,
		ActiveState: "inactive",
		SubState:    "dead",
	}
	out, err := execsafe.RunDirect(ctx, 5*time.Second, systemctlBin, "show", unit,
		"--property=ActiveState,SubState,MainPID,MemoryCurrent", "--no-pager")
	if err != nil {
		return status, nil
	}
	for line := range strings.SplitSeq(out, "\n") {
		kv := strings.SplitN(strings.TrimSpace(line), "=", 2)
		if len(kv) != 2 {
			continue
		}
		switch kv[0] {
		case "ActiveState":
			status.ActiveState = kv[1]
		case "SubState":
			status.SubState = kv[1]
		case "MainPID":
			if pid, pErr := strconv.ParseUint(kv[1], 10, 32); pErr == nil {
				status.MainPid = uint32(pid)
			}
		case "MemoryCurrent":
			if mem, mErr := strconv.ParseUint(kv[1], 10, 64); mErr == nil {
				status.MemoryBytes = mem
			}
		}
	}
	return status, nil
}

// ManageServiceUnit performs start/stop/restart/reload/status/logs safely via allowlisted systemd binaries.
func ManageServiceUnit(ctx context.Context, profile config.DistroProfile, logicalUnit, action string, logLines uint32) (*agentv1.ManageServiceUnitResponse, error) {
	unit, err := ResolveDistroServiceUnit(profile, logicalUnit)
	if err != nil {
		return nil, err
	}
	act := strings.ToLower(strings.TrimSpace(action))
	resp := &agentv1.ManageServiceUnitResponse{Success: true}

	switch act {
	case "status":
		st, sErr := QuerySystemdUnitStatus(ctx, unit)
		if sErr != nil {
			return nil, sErr
		}
		resp.Status = st
		return resp, nil
	case "start", "stop", "restart", actionReload:
		if _, err := execsafe.RunDirect(ctx, 20*time.Second, systemctlBin, act, unit); err != nil {
			return nil, fmt.Errorf("systemctl %s %s failed: %w", act, unit, err)
		}
		st, _ := QuerySystemdUnitStatus(ctx, unit)
		resp.Status = st
		resp.Message = fmt.Sprintf("%s %sed cleanly", unit, act)
		return resp, nil
	case "logs":
		lines := logLines
		if lines == 0 || lines > 500 {
			lines = 100
		}
		out, lErr := execsafe.RunDirect(ctx, 10*time.Second, "/usr/bin/journalctl",
			"-u", unit, "-n", strconv.FormatUint(uint64(lines), 10), "--no-pager", "-o", "short-iso")
		if lErr != nil {
			return nil, fmt.Errorf("journalctl read failed for %s: %w", unit, lErr)
		}
		for l := range strings.SplitSeq(strings.TrimSpace(out), "\n") {
			if strings.TrimSpace(l) != "" {
				resp.LogLines = append(resp.LogLines, l)
			}
		}
		return resp, nil
	default:
		return nil, fmt.Errorf("unsupported service action %q", action)
	}
}

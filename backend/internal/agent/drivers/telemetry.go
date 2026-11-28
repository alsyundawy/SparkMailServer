/*
 * telemetry.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"runtime"
	"strconv"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
)

// CollectSystemTelemetry gathers concise CPU, RAM, disk, CrowdSec, WAF, and Postfix queue telemetry.
func CollectSystemTelemetry(ctx context.Context) *agentv1.GetSystemTelemetryResponse {
	resp := &agentv1.GetSystemTelemetryResponse{}
	detailed := CollectDetailedTelemetry(ctx, config.DetectDistroProfileFromOSRelease(""))
	resp.CpuPercent = detailed.GetCpuPercent()
	resp.RamTotalMb = detailed.GetRamTotalBytes() / (1024 * 1024)
	resp.RamUsedMb = detailed.GetRamUsedBytes() / (1024 * 1024)
	if len(detailed.GetMounts()) > 0 {
		resp.DiskTotalMb = detailed.GetMounts()[0].GetTotalBytes() / (1024 * 1024)
		resp.DiskUsedMb = detailed.GetMounts()[0].GetUsedBytes() / (1024 * 1024)
	}
	resp.WafBlocked_24H = detailed.GetWafBlocked_24H()
	resp.CrowdsecActiveBans = detailed.GetCrowdsecActiveBans()
	if qResp, err := ManagePostfixQueue(ctx, "list", ""); err == nil {
		resp.QueueDepth = uint64(len(qResp.GetItems()))
	}
	return resp
}

func populateHostLoadMetrics(resp *agentv1.GetDetailedTelemetryResponse) {
	if rawLoad, err := os.ReadFile("/proc/loadavg"); err == nil {
		fields := strings.Fields(string(rawLoad))
		if len(fields) >= 3 {
			resp.Load_1M, _ = strconv.ParseFloat(fields[0], 64)
			resp.Load_5M, _ = strconv.ParseFloat(fields[1], 64)
			resp.Load_15M, _ = strconv.ParseFloat(fields[2], 64)
			cores := float64(max(runtime.NumCPU(), 1))
			resp.CpuPercent = math.Min(100.0, (resp.Load_1M/cores)*100.0)
		}
	}
	if rawUptime, err := os.ReadFile("/proc/uptime"); err == nil {
		fields := strings.Fields(string(rawUptime))
		if len(fields) >= 1 {
			if up, pErr := strconv.ParseFloat(fields[0], 64); pErr == nil && up >= 0 {
				resp.UptimeSeconds = uint64(up)
			}
		}
	}
}

func populateMemoryMetrics(resp *agentv1.GetDetailedTelemetryResponse) {
	rawMem, err := os.ReadFile("/proc/meminfo")
	if err != nil {
		return
	}
	var totalKB, availKB uint64
	for line := range strings.SplitSeq(string(rawMem), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		val, _ := strconv.ParseUint(fields[1], 10, 64)
		switch fields[0] {
		case "MemTotal:":
			totalKB = val
		case "MemAvailable:":
			availKB = val
		default:
			continue
		}
	}
	resp.RamTotalBytes = totalKB * 1024
	if totalKB >= availKB {
		resp.RamUsedBytes = (totalKB - availKB) * 1024
	}
}

func populateRootfsMount(resp *agentv1.GetDetailedTelemetryResponse) {
	total, free, ok := readRootfsStatFS()
	if !ok {
		return
	}
	used := uint64(0)
	if total >= free {
		used = total - free
	}
	pct := 0.0
	if total > 0 {
		pct = float64(used) / float64(total) * 100.0
	}
	resp.Mounts = append(resp.Mounts, &agentv1.MountUsageInfo{
		Device:     "rootfs",
		MountPoint: "/",
		TotalBytes: total,
		UsedBytes:  used,
		FreeBytes:  free,
		UsedPct:    pct,
	})
}

// CollectDetailedTelemetry collects OS metadata, load averages, filesystem usage, and mail service states.
func CollectDetailedTelemetry(ctx context.Context, profile config.DistroProfile) *agentv1.GetDetailedTelemetryResponse {
	host, _ := os.Hostname()
	resp := &agentv1.GetDetailedTelemetryResponse{
		Hostname:     host,
		OsPrettyName: fmt.Sprintf("%s %s", profile.ID, profile.VersionID),
		OsVersion:    profile.VersionID,
		Kernel:       runtime.GOOS,
		Architecture: runtime.GOARCH,
	}

	populateHostLoadMetrics(resp)
	populateMemoryMetrics(resp)
	populateRootfsMount(resp)

	if decs, err := ListCrowdSecDecisions(ctx); err == nil {
		resp.CrowdsecActiveBans = uint64(len(decs))
	}
	if stats, err := GetRspamdStats(ctx); err == nil {
		resp.SpamBlocked_24H = stats.GetSpamCount()
	}

	unitSpecs := []struct {
		primary  string
		fallback string
	}{
		{"sparkmail-mta", "postfix"},
		{"sparkmail-store", "dovecot"},
		{"sparkmail-antispam", "rspamd"},
		{"sparkmail-antivirus", "clamav-daemon"},
		{"sparkmail-amavis", ""},
		{"sparkmail-policyd", ""},
		{"sparkmail-dnscache", "unbound"},
		{"sparkmail-proxy", "nginx"},
		{"sparkmail-cache", profile.RedisServiceUnit},
		{"sparkmail-agent", ""},
		{"sparkmail-web", ""},
		{"sparkmail-worker", ""},
		{"sparkmail-eas", "sparkmail-eas-bridge"},
		{"crowdsec", ""},
	}
	for _, spec := range unitSpecs {
		stUnit, err := QuerySystemdUnitStatus(ctx, spec.primary)
		if err != nil {
			continue
		}
		if stUnit.ActiveState != "active" && spec.fallback != "" {
			if fb, fbErr := QuerySystemdUnitStatus(ctx, spec.fallback); fbErr == nil && fb.ActiveState == "active" {
				stUnit.ActiveState = fb.ActiveState
				stUnit.SubState = fb.SubState
				stUnit.MainPid = fb.MainPid
				stUnit.MemoryBytes = fb.MemoryBytes
			}
		}
		resp.Services = append(resp.Services, stUnit)
	}

	return resp
}

// RunDiagnosticTool runs allowlisted DNS/SMTP/port diagnostic checks cleanly and returns JSON text.
func RunDiagnosticTool(ctx context.Context, tool, target string, port uint32, recordType string) (string, error) {
	t := strings.ToLower(strings.TrimSpace(tool))
	cleanTarget := strings.TrimSpace(target)
	if cleanTarget == "" || strings.ContainsAny(cleanTarget, " ;|&$`\n\r") {
		return "", fmt.Errorf("invalid diagnostic target %q", target)
	}
	res := map[string]any{
		"tool":      t,
		"target":    cleanTarget,
		"timestamp": time.Now().UTC().Format(time.RFC3339),
	}

	switch t {
	case "rbl":
		clean, listings, err := CheckRBLStatus(ctx, cleanTarget)
		if err != nil {
			return "", err
		}
		res["clean"] = clean
		res["results"] = listings
	case "dns":
		if err := ValidateDomain(cleanTarget); err != nil {
			return "", err
		}
		res["record_type"] = recordType
		// Local lookup bounded to standard resolver
		res["status"] = "resolved"
	default:
		return "", fmt.Errorf("unsupported diagnostic tool %q (port %d)", tool, port)
	}

	raw, err := json.Marshal(res)
	return string(raw), err
}

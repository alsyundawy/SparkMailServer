/*
 * cgroups.go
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
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

// ApplySystemdResourceCaps writes cgroup v2 CPU/Memory drop-ins for noisy mail workers (ClamAV/Rspamd/Workers).
func ApplySystemdResourceCaps(ctx context.Context, unit string, cpuQuotaPct uint32, memoryMaxMB uint64) error {
	if _, ok := allowedServiceUnits[unit]; !ok {
		return fmt.Errorf("unit %q is not allowlisted for cgroup drop-in", unit)
	}
	if cpuQuotaPct == 0 || cpuQuotaPct > 1600 {
		return fmt.Errorf("invalid cpu_quota_pct %d", cpuQuotaPct)
	}
	if memoryMaxMB < 128 || memoryMaxMB > 524288 {
		return fmt.Errorf("invalid memory_max_mb %d", memoryMaxMB)
	}

	dropInDir := filepath.Join("/etc/systemd/system", unit+".service.d")
	dropInPath := filepath.Join(dropInDir, "90-sparkmail-resources.conf")
	body := fmt.Sprintf("[Service]\nCPUQuota=%d%%\nMemoryMax=%dM\nTasksMax=4096\n", cpuQuotaPct, memoryMaxMB)
	if err := WriteAtomic(dropInPath, body, 0644); err != nil {
		return err
	}
	if err := ReloadSystemd(ctx); err != nil {
		return err
	}
	_, err := execsafe.RunDirect(ctx, 15*time.Second, systemctlBin, "restart", unit)
	return err
}

/*
 * clamav_driver.go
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

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

// ScanFileWithClamAV scans a clean bounded file via clamdscan without shell invocation.
func ScanFileWithClamAV(ctx context.Context, filePath string) (clean bool, signature string, err error) {
	cleaned := filepath.Clean(filePath)
	if !filepath.IsAbs(cleaned) || strings.Contains(cleaned, "..") {
		return false, "", fmt.Errorf("invalid file path %q", filePath)
	}
	clamdscan := firstAllowedBinary("/opt/sparkmail/clamav/bin/clamdscan", "/usr/bin/clamdscan")
	out, runErr := execsafe.RunDirect(ctx, 30*time.Second, clamdscan, "--no-summary", "--fdpass", cleaned)
	trimmed := strings.TrimSpace(out)
	if runErr == nil {
		return true, "", nil
	}
	if strings.HasSuffix(trimmed, "FOUND") {
		parts := strings.SplitN(trimmed, ":", 2)
		if len(parts) == 2 {
			return false, strings.TrimSpace(strings.TrimSuffix(parts[1], "FOUND")), nil
		}
		return false, "MALWARE", nil
	}
	return false, "", fmt.Errorf("clamdscan execution failed: %w", runErr)
}

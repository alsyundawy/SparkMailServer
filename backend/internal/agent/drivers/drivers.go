/*
 * drivers.go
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
	"strconv"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

const (
	MinTenantUID uint32 = 2000
	VmailUID     uint32 = 5000
	VmailGID     uint32 = 5000
	actionReload        = "reload"
)

var (
	domainRegex    = regexp.MustCompile(`^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$`)
	localPartRegex = regexp.MustCompile(`^[a-zA-Z0-9._+-]{1,64}$`)
)

// ValidateDomain enforces strict DNS hostname validation preventing wildcards or shell/path metacharacters.
func ValidateDomain(domain string) error {
	d := strings.ToLower(strings.TrimSpace(domain))
	if len(d) > 253 || !domainRegex.MatchString(d) {
		return fmt.Errorf("invalid domain name %q", domain)
	}
	return nil
}

// ValidateLocalPart validates an email local-part without traversal or control characters.
func ValidateLocalPart(localPart string) error {
	lp := strings.TrimSpace(localPart)
	if !localPartRegex.MatchString(lp) || strings.Contains(lp, "..") || strings.HasPrefix(lp, "-") {
		return fmt.Errorf("invalid mailbox local_part %q", localPart)
	}
	return nil
}

// WriteAtomic writes content to a temporary file inside the target parent directory (os.OpenRoot) and renames atomically.
func WriteAtomic(destPath, content string, perm os.FileMode) error {
	cleanDest := filepath.Clean(destPath)
	if !filepath.IsAbs(cleanDest) || strings.Contains(cleanDest, "..") {
		return fmt.Errorf("invalid destination path: %s", destPath)
	}
	dir := filepath.Dir(cleanDest)
	if err := os.MkdirAll(dir, 0750); err != nil {
		return err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()

	tmpName := fmt.Sprintf("%s.tmp.%d", filepath.Base(cleanDest), time.Now().UnixNano())
	f, err := root.OpenFile(tmpName, os.O_WRONLY|os.O_CREATE|os.O_EXCL, perm) // #nosec G302 -- caller explicitly provides config mode (0640/0644)
	if err != nil {
		return err
	}
	_, wErr := f.WriteString(content)
	cErr := f.Close()
	if wErr != nil || cErr != nil {
		_ = root.Remove(tmpName)
		if wErr != nil {
			return wErr
		}
		return cErr
	}
	tmpPath := filepath.Join(dir, tmpName)
	if err := os.Rename(tmpPath, cleanDest); err != nil {
		_ = root.Remove(tmpName)
		return err
	}
	return nil
}

// CompareSemVer compares two dotted semantic versions (e.g. "5.1.7" vs "5.1.4"), returning -1, 0, or 1.
func CompareSemVer(actual, minimum string) int {
	parseParts := func(v string) [3]int {
		v = strings.TrimSpace(strings.TrimPrefix(strings.ToLower(v), "v"))
		if idx := strings.IndexAny(v, "-+ "); idx >= 0 {
			v = v[:idx]
		}
		var parts [3]int
		segs := strings.Split(v, ".")
		for i := 0; i < len(segs) && i < 3; i++ {
			n, _ := strconv.Atoi(segs[i])
			parts[i] = n
		}
		return parts
	}
	a := parseParts(actual)
	b := parseParts(minimum)
	for i := 0; i < 3; i++ {
		if a[i] < b[i] {
			return -1
		}
		if a[i] > b[i] {
			return 1
		}
	}
	return 0
}

// ReloadSystemd refreshes systemd unit manifests safely.
func ReloadSystemd(ctx context.Context) error {
	_, err := execsafe.RunDirect(ctx, 15*time.Second, "/usr/bin/systemctl", "daemon-reload")
	return err
}

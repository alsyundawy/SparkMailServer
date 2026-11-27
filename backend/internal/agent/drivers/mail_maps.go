/*
 * mail_maps.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"golang.org/x/sys/unix"
)

var mapFileLocks sync.Map

func getMapMutex(path string) *sync.Mutex {
	clean := filepath.Clean(path)
	v, _ := mapFileLocks.LoadOrStore(clean, &sync.Mutex{})
	return v.(*sync.Mutex)
}

// withMapFileLock acquires both an in-process mutex and an OS advisory flock for concurrent gRPC safety (SMS-AUD-01).
func withMapFileLock(targetPath string, fn func() error) error {
	mu := getMapMutex(targetPath)
	mu.Lock()
	defer mu.Unlock()

	cleanTarget := filepath.Clean(targetPath)
	dir := filepath.Dir(cleanTarget)
	if err := os.MkdirAll(dir, 0750); err != nil {
		return fmt.Errorf("failed to ensure map directory %s: %w", dir, err)
	}

	lockPath := cleanTarget + ".lock"
	lockFile, err := os.OpenFile(lockPath, os.O_CREATE|os.O_RDWR, 0600) // #nosec G304 -- lock file derived from canonical mail map path
	if err == nil {
		defer func() {
			_ = unix.Flock(int(lockFile.Fd()), unix.LOCK_UN)
			_ = lockFile.Close()
		}()
		if fErr := unix.Flock(int(lockFile.Fd()), unix.LOCK_EX); fErr != nil {
			return fmt.Errorf("failed to acquire flock on %s: %w", lockPath, fErr)
		}
	}

	return fn()
}

// readExistingMapFailClosed reads mapFile and returns "" ONLY when os.ErrNotExist.
// Any EACCES / EIO / chmod 0000 read failure aborts immediately without wiping other mailboxes (SMS-AUD-01).
func readExistingMapFailClosed(mapFile string) (string, error) {
	raw, err := os.ReadFile(filepath.Clean(mapFile)) // #nosec G304 -- canonical mail map path validated by caller
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return "", nil
		}
		return "", fmt.Errorf("fail-closed map read aborted for %s: %w", mapFile, err)
	}
	return string(raw), nil
}

// removeDomainEntriesFromPasswd removes entries whose email column ends exactly with "@"+domain (SMS-AUD-02).
func removeDomainEntriesFromPasswd(content, domain string) string {
	targetSuffix := "@" + strings.ToLower(strings.TrimSpace(domain))
	var kept []string
	for _, raw := range strings.Split(content, "\n") {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		colonIdx := strings.IndexByte(trimmed, ':')
		if colonIdx > 0 {
			email := strings.ToLower(strings.TrimSpace(trimmed[:colonIdx]))
			if strings.HasSuffix(email, targetSuffix) && len(email) > len(targetSuffix) {
				continue
			}
		}
		kept = append(kept, raw)
	}
	if len(kept) == 0 {
		return ""
	}
	return strings.Join(kept, "\n") + "\n"
}

// removeDomainEntriesFromDomainsFile removes only exact domain token matches (SMS-AUD-02: mail.com != sub.mail.com / gmail.com).
func removeDomainEntriesFromDomainsFile(content, domain string) string {
	target := strings.ToLower(strings.TrimSpace(domain))
	var kept []string
	for _, raw := range strings.Split(content, "\n") {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		fields := strings.Fields(trimmed)
		if len(fields) > 0 && strings.ToLower(fields[0]) == target {
			continue
		}
		kept = append(kept, raw)
	}
	if len(kept) == 0 {
		return ""
	}
	return strings.Join(kept, "\n") + "\n"
}

// removeDomainEntriesFromVirtualMap removes only LHS keys belonging to @domain (preserving foreign forwards & sibling domains, SMS-AUD-02).
func removeDomainEntriesFromVirtualMap(content, domain string) string {
	targetSuffix := "@" + strings.ToLower(strings.TrimSpace(domain))
	var kept []string
	for _, raw := range strings.Split(content, "\n") {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		fields := strings.Fields(trimmed)
		if len(fields) > 0 {
			lhs := strings.ToLower(fields[0])
			if lhs == targetSuffix || (strings.HasSuffix(lhs, targetSuffix) && len(lhs) > len(targetSuffix)) {
				continue
			}
		}
		kept = append(kept, raw)
	}
	if len(kept) == 0 {
		return ""
	}
	return strings.Join(kept, "\n") + "\n"
}

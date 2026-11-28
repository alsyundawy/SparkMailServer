package fileops

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

const StagingRootDir = "/var/sparkmail/tmp"

// ResolveStagingPath confines temporary work inside StagingRootDir (never /tmp RAM tmpfs, RSK-005).
func ResolveStagingPath(baseDir, subPath string) (string, error) {
	rootDir := strings.TrimSpace(baseDir)
	if rootDir == "" {
		rootDir = StagingRootDir
	}
	cleanRoot := filepath.Clean(rootDir)
	if cleanRoot == "/tmp" || strings.HasPrefix(cleanRoot, "/tmp/") {
		return "", fmt.Errorf("security violation: /tmp RAM tmpfs forbidden for staging (use %s)", StagingRootDir)
	}
	cleanSub := filepath.Clean(strings.TrimPrefix(subPath, "/"))
	if cleanSub == "." || cleanSub == ".." || strings.HasPrefix(cleanSub, "..") {
		return "", fmt.Errorf("invalid staging sub-path %q", subPath)
	}
	candidate := filepath.Join(cleanRoot, cleanSub)
	rel, err := filepath.Rel(cleanRoot, candidate)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("staging traversal rejected: %s", subPath)
	}
	return candidate, nil
}

// EnsureStagingRoot creates a restricted 0750 staging directory inside baseDir.
func EnsureStagingRoot(baseDir string) error {
	if strings.TrimSpace(baseDir) == "" {
		baseDir = StagingRootDir
	}
	clean := filepath.Clean(baseDir)
	if clean == "/tmp" || strings.HasPrefix(clean, "/tmp/") {
		return errors.New("security violation: /tmp forbidden for staging")
	}
	return os.MkdirAll(clean, 0750)
}

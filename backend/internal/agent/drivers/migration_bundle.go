/*
 * migration_bundle.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"archive/tar"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

const (
	// MaxMigrationArchiveBytes caps extraction at 2 GiB to prevent decompression bombs (CWE-409).
	MaxMigrationArchiveBytes int64 = 2 * 1024 * 1024 * 1024
	manifestEntryPath              = "manifest.json"
)

// MigrationFileDigest tracks integrity for an individual archived file inside a migration bundle.
type MigrationFileDigest struct {
	Path      string `json:"path"`
	SizeBytes int64  `json:"size_bytes"`
	SHA256    string `json:"sha256"`
}

// MigrationManifest stores verifiable metadata for portable SparkMailServer server migration archives.
type MigrationManifest struct {
	FormatVersion    string                `json:"format_version"`
	SparkMailVersion string                `json:"sparkmail_version"`
	CreatedAt        string                `json:"created_at"`
	SourceHostname   string                `json:"source_hostname"`
	DBDialect        string                `json:"db_dialect"`
	IncludeBlobs     bool                  `json:"include_blobs"`
	IncludeConfigs   bool                  `json:"include_configs"`
	DomainsCount     int                   `json:"domains_count"`
	AccountsCount    int                   `json:"accounts_count"`
	MessagesCount    int                   `json:"messages_count"`
	Files            []MigrationFileDigest `json:"files"`
}

// MigrationBundleInspection summarizes archive verification results prior to committing restore.
type MigrationBundleInspection struct {
	Valid            bool               `json:"valid"`
	ChecksumVerified bool               `json:"checksum_verified"`
	FormatVersion    string             `json:"format_version"`
	SparkMailVersion string             `json:"sparkmail_version"`
	CreatedAt        string             `json:"created_at"`
	SourceHostname   string             `json:"source_hostname"`
	DBDialect        string             `json:"db_dialect"`
	DomainsCount     int                `json:"domains_count"`
	AccountsCount    int                `json:"accounts_count"`
	MessagesCount    int                `json:"messages_count"`
	FilesCount       int                `json:"files_count"`
	UncompressedSize int64              `json:"uncompressed_size"`
	Warnings         []string           `json:"warnings"`
	Manifest         *MigrationManifest `json:"manifest,omitempty"`
}

// IsSafeArchiveRelPath validates archive member paths against traversal and link/escape vectors (CWE-22).
func IsSafeArchiveRelPath(rawName string) (string, error) {
	if strings.ContainsAny(rawName, "\x00\\") {
		return "", fmt.Errorf("security violation: invalid control or backslash character in %q", rawName)
	}
	trimmed := strings.TrimPrefix(strings.TrimSpace(rawName), "./")
	if trimmed == "" || strings.HasPrefix(trimmed, "/") {
		return "", fmt.Errorf("security violation: non-relative archive path %q", rawName)
	}
	cleaned := path.Clean(trimmed)
	if cleaned == "." || cleaned == ".." || strings.HasPrefix(cleaned, "../") || strings.Contains(cleaned, "/../") {
		return "", fmt.Errorf("security violation: path traversal rejected in %q", rawName)
	}
	return cleaned, nil
}

func collectStagingFiles(stagingRoot string) ([]MigrationFileDigest, error) {
	cleanRoot := filepath.Clean(stagingRoot)
	var entries []MigrationFileDigest
	err := filepath.WalkDir(cleanRoot, func(fullPath string, d fs.DirEntry, wErr error) error {
		if wErr != nil {
			return wErr
		}
		if d.Type()&os.ModeSymlink != 0 {
			return fmt.Errorf("security violation: refusing to archive symlink %s", fullPath)
		}
		if d.IsDir() {
			return nil
		}
		rel, err := filepath.Rel(cleanRoot, fullPath)
		if err != nil {
			return err
		}
		relSlash := filepath.ToSlash(rel)
		if relSlash == manifestEntryPath {
			return nil
		}
		safeRel, err := IsSafeArchiveRelPath(relSlash)
		if err != nil {
			return err
		}
		sum, size, err := fileSHA256AndSize(fullPath)
		if err != nil {
			return err
		}
		entries = append(entries, MigrationFileDigest{
			Path:      safeRel,
			SizeBytes: size,
			SHA256:    sum,
		})
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Slice(entries, func(i, j int) bool {
		return entries[i].Path < entries[j].Path
	})
	return entries, nil
}

func fileSHA256AndSize(filePath string) (string, int64, error) {
	f, err := os.Open(filepath.Clean(filePath)) // #nosec G304 -- walked inside confined staging dir
	if err != nil {
		return "", 0, err
	}
	defer func() { _ = f.Close() }()
	h := sha256.New()
	n, err := io.Copy(h, f)
	if err != nil {
		return "", 0, err
	}
	return hex.EncodeToString(h.Sum(nil)), n, nil
}

// WriteMigrationTarGz packages stagingRoot contents and computes an authenticated SHA-256 manifest.json.
func WriteMigrationTarGz(destPath, stagingRoot string, manifest *MigrationManifest) (sizeBytes int64, archiveSHA256 string, err error) {
	if manifest == nil {
		return 0, "", errors.New("migration manifest cannot be nil")
	}
	files, err := collectStagingFiles(stagingRoot)
	if err != nil {
		return 0, "", err
	}
	manifest.FormatVersion = "1.0"
	if manifest.CreatedAt == "" {
		manifest.CreatedAt = time.Now().UTC().Format(time.RFC3339)
	}
	manifest.Files = files

	manifestBytes, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return 0, "", err
	}
	manifestPath := filepath.Join(filepath.Clean(stagingRoot), manifestEntryPath)
	if err := os.WriteFile(manifestPath, manifestBytes, 0600); err != nil {
		return 0, "", err
	}

	if err := os.MkdirAll(filepath.Dir(filepath.Clean(destPath)), 0750); err != nil {
		return 0, "", err
	}
	tmpArchive := filepath.Clean(destPath) + ".tmp"
	outFile, err := os.OpenFile(tmpArchive, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0600) // #nosec G304 -- destination path controlled by backup service
	if err != nil {
		return 0, "", err
	}
	cleanup := func(cause error) (int64, string, error) {
		_ = outFile.Close()
		_ = os.Remove(tmpArchive)
		return 0, "", cause
	}

	gzw := gzip.NewWriter(outFile)
	tw := tar.NewWriter(gzw)

	allEntries := append([]MigrationFileDigest{{
		Path:      manifestEntryPath,
		SizeBytes: int64(len(manifestBytes)),
	}}, files...)

	for _, ent := range allEntries {
		srcFile := filepath.Join(filepath.Clean(stagingRoot), filepath.FromSlash(ent.Path))
		if err := writeTarMemberFile(tw, ent.Path, srcFile); err != nil {
			_ = tw.Close()
			_ = gzw.Close()
			return cleanup(err)
		}
	}
	if err := tw.Close(); err != nil {
		_ = gzw.Close()
		return cleanup(err)
	}
	if err := gzw.Close(); err != nil {
		return cleanup(err)
	}
	if err := outFile.Sync(); err != nil {
		return cleanup(err)
	}
	if err := outFile.Close(); err != nil {
		_ = os.Remove(tmpArchive)
		return 0, "", err
	}
	sum, sz, err := fileSHA256AndSize(tmpArchive)
	if err != nil {
		_ = os.Remove(tmpArchive)
		return 0, "", err
	}
	if err := os.Rename(tmpArchive, filepath.Clean(destPath)); err != nil {
		_ = os.Remove(tmpArchive)
		return 0, "", err
	}
	return sz, sum, nil
}

func writeTarMemberFile(tw *tar.Writer, relSlash, fullPath string) error {
	f, err := os.Open(filepath.Clean(fullPath)) // #nosec G304 -- validated relative entry inside stagingRoot
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	info, err := f.Stat()
	if err != nil {
		return err
	}
	hdr := &tar.Header{
		Name:    relSlash,
		Mode:    0640,
		Size:    info.Size(),
		ModTime: time.Now().UTC(),
	}
	if err := tw.WriteHeader(hdr); err != nil {
		return err
	}
	_, err = io.Copy(tw, f)
	return err
}

// InspectMigrationArchive validates tar-slip safety, decompression limits, and SHA-256 checksums for every file.
func InspectMigrationArchive(archivePath string, maxUncompressedBytes int64) (*MigrationBundleInspection, error) {
	if maxUncompressedBytes <= 0 {
		maxUncompressedBytes = MaxMigrationArchiveBytes
	}
	f, err := os.Open(filepath.Clean(archivePath)) // #nosec G304 -- verified server backup/upload path
	if err != nil {
		return nil, err
	}
	defer func() { _ = f.Close() }()

	gzr, err := gzip.NewReader(f)
	if err != nil {
		return nil, fmt.Errorf("invalid gzip migration bundle: %w", err)
	}
	defer func() { _ = gzr.Close() }()

	tr := tar.NewReader(gzr)
	actualHashes := make(map[string]MigrationFileDigest)
	var manifest MigrationManifest
	hasManifest := false
	var totalRead int64
	var warnings []string

	for {
		hdr, tErr := tr.Next()
		if errors.Is(tErr, io.EOF) {
			break
		}
		if tErr != nil {
			return nil, fmt.Errorf("corrupt tar stream: %w", tErr)
		}
		if hdr.Typeflag == tar.TypeDir {
			if _, pErr := IsSafeArchiveRelPath(strings.TrimSuffix(hdr.Name, "/") + "/.dir"); pErr != nil && strings.Trim(hdr.Name, "./") != "" {
				return nil, pErr
			}
			continue
		}
		if hdr.Typeflag != tar.TypeReg {
			return nil, fmt.Errorf("security violation: forbidden tar entry type %d (%q)", hdr.Typeflag, hdr.Name)
		}
		safeRel, pErr := IsSafeArchiveRelPath(hdr.Name)
		if pErr != nil {
			return nil, pErr
		}
		if hdr.Size < 0 || totalRead+hdr.Size > maxUncompressedBytes {
			return nil, fmt.Errorf("security violation: migration archive exceeds maximum uncompressed budget (%d bytes)", maxUncompressedBytes)
		}

		h := sha256.New()
		if safeRel == manifestEntryPath {
			raw, rErr := io.ReadAll(io.LimitReader(tr, 8*1024*1024))
			if rErr != nil {
				return nil, rErr
			}
			totalRead += int64(len(raw))
			if jErr := json.Unmarshal(raw, &manifest); jErr != nil {
				return nil, fmt.Errorf("invalid manifest.json: %w", jErr)
			}
			hasManifest = true
			continue
		}
		n, cErr := io.Copy(h, io.LimitReader(tr, hdr.Size+1))
		if cErr != nil {
			return nil, cErr
		}
		if n != hdr.Size {
			return nil, fmt.Errorf("truncated archive entry %q", safeRel)
		}
		totalRead += n
		actualHashes[safeRel] = MigrationFileDigest{
			Path:      safeRel,
			SizeBytes: n,
			SHA256:    hex.EncodeToString(h.Sum(nil)),
		}
	}

	if !hasManifest {
		return nil, errors.New("missing manifest.json in migration archive")
	}

	checksumOK := true
	for _, expected := range manifest.Files {
		got, ok := actualHashes[expected.Path]
		if !ok {
			checksumOK = false
			warnings = append(warnings, "missing archived file: "+expected.Path)
			continue
		}
		if got.SHA256 != expected.SHA256 || got.SizeBytes != expected.SizeBytes {
			checksumOK = false
			warnings = append(warnings, "SHA-256 mismatch on "+expected.Path)
		}
	}

	return &MigrationBundleInspection{
		Valid:            checksumOK && hasManifest,
		ChecksumVerified: checksumOK,
		FormatVersion:    manifest.FormatVersion,
		SparkMailVersion: manifest.SparkMailVersion,
		CreatedAt:        manifest.CreatedAt,
		SourceHostname:   manifest.SourceHostname,
		DBDialect:        manifest.DBDialect,
		DomainsCount:     manifest.DomainsCount,
		AccountsCount:    manifest.AccountsCount,
		MessagesCount:    manifest.MessagesCount,
		FilesCount:       len(actualHashes),
		UncompressedSize: totalRead,
		Warnings:         warnings,
		Manifest:         &manifest,
	}, nil
}

// ExtractMigrationArchive safely unpacks verified regular files into targetDir without traversal or symlinks.
func ExtractMigrationArchive(archivePath, targetDir string, maxUncompressedBytes int64) (*MigrationBundleInspection, error) {
	inspection, err := InspectMigrationArchive(archivePath, maxUncompressedBytes)
	if err != nil {
		return nil, err
	}
	if !inspection.Valid {
		return inspection, fmt.Errorf("checksum verification failed: %s", strings.Join(inspection.Warnings, "; "))
	}
	cleanTarget := filepath.Clean(targetDir)
	if err := os.MkdirAll(cleanTarget, 0750); err != nil {
		return nil, err
	}

	f, err := os.Open(filepath.Clean(archivePath)) // #nosec G304 -- validated archive path
	if err != nil {
		return nil, err
	}
	defer func() { _ = f.Close() }()
	gzr, err := gzip.NewReader(f)
	if err != nil {
		return nil, err
	}
	defer func() { _ = gzr.Close() }()

	tr := tar.NewReader(gzr)
	var extracted int64
	for {
		hdr, tErr := tr.Next()
		if errors.Is(tErr, io.EOF) {
			break
		}
		if tErr != nil {
			return nil, tErr
		}
		if hdr.Typeflag != tar.TypeReg {
			continue
		}
		safeRel, pErr := IsSafeArchiveRelPath(hdr.Name)
		if pErr != nil {
			return nil, pErr
		}
		destPath := filepath.Join(cleanTarget, filepath.FromSlash(safeRel))
		if !strings.HasPrefix(destPath, cleanTarget+string(filepath.Separator)) {
			return nil, fmt.Errorf("security violation: extracted path escapes staging dir %q", destPath)
		}
		if err := os.MkdirAll(filepath.Dir(destPath), 0750); err != nil {
			return nil, err
		}
		outF, oErr := os.OpenFile(destPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0600) // #nosec G304 -- strictly confined inside cleanTarget
		if oErr != nil {
			return nil, oErr
		}
		n, cErr := io.Copy(outF, io.LimitReader(tr, MaxMigrationArchiveBytes-extracted))
		_ = outF.Close()
		if cErr != nil {
			return nil, cErr
		}
		extracted += n
	}
	return inspection, nil
}

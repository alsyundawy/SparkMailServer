//go:build !linux

package fileops

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

const (
	maxSingleFileBytes  int64 = 128 * 1024 * 1024
	maxTotalExtractSize int64 = 512 * 1024 * 1024
	maxArchiveEntries         = 2000
)

// VerifySHA256 verifies a file against an expected 64-hex SHA-256 digest.
func VerifySHA256(filePath, expectedHex string) error {
	if len(expectedHex) != 64 {
		return fmt.Errorf("invalid SHA-256 hex length: %d", len(expectedHex))
	}
	root, err := os.OpenRoot(filepath.Dir(filePath))
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()

	f, err := root.Open(filepath.Base(filePath))
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()

	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return err
	}
	actual := hex.EncodeToString(h.Sum(nil))
	if !strings.EqualFold(actual, expectedHex) {
		return fmt.Errorf("SHA-256 mismatch: expected %s, got %s", expectedHex, actual)
	}
	return nil
}

func resolveSafeTarget(cleanDest, entryName string, stripComponents int) (string, error) {
	norm := filepath.ToSlash(entryName)
	if strings.HasPrefix(norm, "/") {
		return "", fmt.Errorf("absolute path rejected: %s", entryName)
	}
	parts := strings.Split(norm, "/")
	if len(parts) <= stripComponents {
		return "", fmt.Errorf("invalid entry path %s", entryName)
	}
	rel := strings.Join(parts[stripComponents:], "/")
	if rel == "" || rel == "." || rel == ".." || strings.HasPrefix(rel, "../") || strings.Contains(rel, "/../") {
		return "", fmt.Errorf("path traversal rejected: %s", entryName)
	}
	target := filepath.Clean(filepath.Join(cleanDest, rel))
	relToBase, err := filepath.Rel(cleanDest, target)
	if err != nil || relToBase == ".." || strings.HasPrefix(relToBase, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("path escape rejected: %s", entryName)
	}
	return target, nil
}

func writeBoundedRootFile(target string, r io.Reader) (int64, error) {
	if err := os.MkdirAll(filepath.Dir(target), 0750); err != nil {
		return 0, err
	}
	root, err := os.OpenRoot(filepath.Dir(target))
	if err != nil {
		return 0, err
	}
	defer func() { _ = root.Close() }()

	f, err := root.OpenFile(filepath.Base(target), os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0600)
	if err != nil {
		return 0, err
	}
	defer func() { _ = f.Close() }()

	return copyBoundedEntry(f, r, maxSingleFileBytes)
}

// ExtractArchiveBounded extracts zip/tar.gz archives safely with traversal and bomb checks.
func ExtractArchiveBounded(archivePath, destDir string, stripComponents int) error {
	cleanDest := filepath.Clean(destDir)
	if fi, err := os.Lstat(cleanDest); err == nil && fi.Mode()&os.ModeSymlink != 0 {
		return fmt.Errorf("symlink destination rejected: %s", destDir)
	}
	if strings.HasSuffix(strings.ToLower(archivePath), ".zip") {
		return extractZipFallback(archivePath, cleanDest, stripComponents)
	}
	return extractTarGzFallback(archivePath, cleanDest, stripComponents)
}

func extractZipFallback(archivePath, cleanDest string, stripComponents int) error {
	zr, err := zip.OpenReader(archivePath)
	if err != nil {
		return err
	}
	defer func() { _ = zr.Close() }()
	if len(zr.File) > maxArchiveEntries {
		return fmt.Errorf("archive entry count exceeds limit %d", maxArchiveEntries)
	}
	var totalWritten int64
	for _, zf := range zr.File {
		if zf.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("symlink inside ZIP rejected: %s", zf.Name)
		}
		target, err := resolveSafeTarget(cleanDest, zf.Name, stripComponents)
		if err != nil {
			return err
		}
		if zf.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0750); err != nil {
				return err
			}
			continue
		}
		rc, err := zf.Open()
		if err != nil {
			return err
		}
		n, cErr := writeBoundedRootFile(target, rc)
		_ = rc.Close()
		if cErr != nil {
			return cErr
		}
		totalWritten += n
		if totalWritten > maxTotalExtractSize {
			return errors.New("zip-bomb detected: extraction limit exceeded")
		}
	}
	return nil
}

func extractTarGzFallback(archivePath, cleanDest string, stripComponents int) error {
	arcRoot, err := os.OpenRoot(filepath.Dir(archivePath))
	if err != nil {
		return err
	}
	defer func() { _ = arcRoot.Close() }()
	f, err := arcRoot.Open(filepath.Base(archivePath))
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()

	gzr, err := gzip.NewReader(f)
	if err != nil {
		return err
	}
	defer func() { _ = gzr.Close() }()

	tr := tar.NewReader(gzr)
	var totalWritten int64
	entries := 0
	for {
		hdr, err := tr.Next()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		entries++
		if entries > maxArchiveEntries {
			return fmt.Errorf("archive entry count exceeds limit %d", maxArchiveEntries)
		}
		target, err := resolveSafeTarget(cleanDest, hdr.Name, stripComponents)
		if err != nil {
			return err
		}
		switch hdr.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, 0750); err != nil {
				return err
			}
		case tar.TypeReg:
			n, cErr := writeBoundedRootFile(target, tr)
			if cErr != nil {
				return cErr
			}
			totalWritten += n
			if totalWritten > maxTotalExtractSize {
				return errors.New("archive-bomb detected: extraction limit exceeded")
			}
		case tar.TypeSymlink, tar.TypeLink:
			return fmt.Errorf("symlink/hardlink inside tar rejected: %s", hdr.Name)
		default:
			// Ignore PAX metadata headers
		}
	}
}

//go:build linux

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
	"path"
	"path/filepath"
	"strings"

	"golang.org/x/sys/unix"
)

const (
	maxSingleFileBytes  int64 = 128 * 1024 * 1024
	maxTotalExtractSize int64 = 512 * 1024 * 1024
	maxArchiveEntries         = 2000
)

// VerifySHA256 verifies a file against an expected lowercase/uppercase 64-hex SHA-256 digest.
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

func openFileBeneath(baseDirFD int, relPath string, mode uint32) (*os.File, error) {
	cleanRel := strings.TrimPrefix(path.Clean("/"+relPath), "/")
	if cleanRel == "" || cleanRel == "." || strings.HasPrefix(cleanRel, "..") {
		return nil, fmt.Errorf("invalid relative path %q", relPath)
	}
	parts := strings.Split(cleanRel, "/")
	currFD := baseDirFD
	var openedFDs []int
	defer func() {
		for _, fd := range openedFDs {
			_ = unix.Close(fd)
		}
	}()

	for _, dirPart := range parts[:len(parts)-1] {
		if dirPart == "" || dirPart == "." || dirPart == ".." {
			return nil, fmt.Errorf("illegal directory segment %q", dirPart)
		}
		_ = unix.Mkdirat(currFD, dirPart, 0750)
		nextFD, err := unix.Openat2(currFD, dirPart, &unix.OpenHow{
			Flags:   unix.O_RDONLY | unix.O_DIRECTORY | unix.O_CLOEXEC,
			Resolve: unix.RESOLVE_BENEATH | unix.RESOLVE_NO_SYMLINKS,
		})
		if err != nil {
			return nil, fmt.Errorf("openat2 directory confinement failed (%s): %w", dirPart, err)
		}
		openedFDs = append(openedFDs, nextFD)
		currFD = nextFD
	}

	fileFD, err := unix.Openat2(currFD, parts[len(parts)-1], &unix.OpenHow{
		Flags:   unix.O_WRONLY | unix.O_CREAT | unix.O_TRUNC | unix.O_CLOEXEC,
		Mode:    uint64(mode),
		Resolve: unix.RESOLVE_BENEATH | unix.RESOLVE_NO_SYMLINKS,
	})
	if err != nil {
		return nil, fmt.Errorf("openat2 file confinement failed (%s): %w", relPath, err)
	}
	return os.NewFile(uintptr(fileFD), relPath), nil
}

func makeDirBeneath(baseDirFD int, relPath string) error {
	cleanRel := strings.TrimPrefix(path.Clean("/"+relPath), "/")
	if cleanRel == "" || cleanRel == "." {
		return nil
	}
	currFD := baseDirFD
	var openedFDs []int
	defer func() {
		for _, fd := range openedFDs {
			_ = unix.Close(fd)
		}
	}()

	for _, dirPart := range strings.Split(cleanRel, "/") {
		if dirPart == "" || dirPart == "." || dirPart == ".." {
			return fmt.Errorf("illegal directory segment %q", dirPart)
		}
		_ = unix.Mkdirat(currFD, dirPart, 0750)
		nextFD, err := unix.Openat2(currFD, dirPart, &unix.OpenHow{
			Flags:   unix.O_RDONLY | unix.O_DIRECTORY | unix.O_CLOEXEC,
			Resolve: unix.RESOLVE_BENEATH | unix.RESOLVE_NO_SYMLINKS,
		})
		if err != nil {
			return err
		}
		openedFDs = append(openedFDs, nextFD)
		currFD = nextFD
	}
	return nil
}

func stripSafeArchiveRelPath(rawName string, stripComponents int) (string, bool) {
	norm := strings.ReplaceAll(rawName, "\\", "/")
	if strings.HasPrefix(norm, "/") {
		return "", false
	}
	cleaned := path.Clean(norm)
	if cleaned == "." || cleaned == ".." || strings.HasPrefix(cleaned, "../") {
		return "", false
	}
	parts := strings.Split(cleaned, "/")
	if len(parts) <= stripComponents {
		return "", false
	}
	joined := strings.Join(parts[stripComponents:], "/")
	if joined == "" || joined == "." {
		return "", false
	}
	return joined, true
}

// ExtractArchiveBounded extracts tar.gz or zip archives under unix.Openat2 RESOLVE_BENEATH|RESOLVE_NO_SYMLINKS confinement.
func ExtractArchiveBounded(archivePath, destDir string, stripComponents int) error {
	arcRoot, err := os.OpenRoot(filepath.Dir(archivePath))
	if err != nil {
		return err
	}
	arcFile, err := arcRoot.Open(filepath.Base(archivePath))
	_ = arcRoot.Close()
	if err != nil {
		return err
	}
	defer func() { _ = arcFile.Close() }()

	fi, err := arcFile.Stat()
	if err != nil {
		return err
	}
	baseDirFD, err := unix.Open(destDir, unix.O_RDONLY|unix.O_DIRECTORY|unix.O_NOFOLLOW|unix.O_CLOEXEC, 0)
	if err != nil {
		return fmt.Errorf("invalid destination dir or symlink rejected: %w", err)
	}
	defer func() { _ = unix.Close(baseDirFD) }()

	if strings.HasSuffix(strings.ToLower(archivePath), ".zip") {
		return extractZipBeneath(baseDirFD, arcFile, fi.Size(), stripComponents)
	}
	return extractTarGzBeneath(baseDirFD, arcFile, stripComponents)
}

func extractZipBeneath(baseDirFD int, arcFile *os.File, archiveSize int64, stripComponents int) error {
	zr, err := zip.NewReader(arcFile, archiveSize)
	if err != nil {
		return err
	}
	if len(zr.File) > maxArchiveEntries {
		return fmt.Errorf("archive entry count exceeds limit %d", maxArchiveEntries)
	}
	var totalWritten int64
	for _, zf := range zr.File {
		if zf.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("symlink inside ZIP rejected: %s", zf.Name)
		}
		relPath, ok := stripSafeArchiveRelPath(zf.Name, stripComponents)
		if !ok {
			return fmt.Errorf("unsafe archive path rejected: %s", zf.Name)
		}
		if zf.FileInfo().IsDir() {
			if err := makeDirBeneath(baseDirFD, relPath); err != nil {
				return err
			}
			continue
		}
		rc, err := zf.Open()
		if err != nil {
			return err
		}
		outFile, oErr := openFileBeneath(baseDirFD, relPath, 0640)
		if oErr != nil {
			_ = rc.Close()
			return oErr
		}
		n, cErr := copyBoundedEntry(outFile, rc, maxSingleFileBytes)
		_ = outFile.Close()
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

func extractTarGzBeneath(baseDirFD int, arcFile *os.File, stripComponents int) error {
	gzr, err := gzip.NewReader(arcFile)
	if err != nil {
		return err
	}
	defer func() { _ = gzr.Close() }()

	tr := tar.NewReader(gzr)
	var totalWritten int64
	entries := 0
	for {
		hdr, err := tr.Next()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		entries++
		if entries > maxArchiveEntries {
			return fmt.Errorf("archive entry count exceeds limit %d", maxArchiveEntries)
		}
		relPath, ok := stripSafeArchiveRelPath(hdr.Name, stripComponents)
		if !ok {
			return fmt.Errorf("unsafe tar path rejected: %s", hdr.Name)
		}
		switch hdr.Typeflag {
		case tar.TypeDir:
			if err := makeDirBeneath(baseDirFD, relPath); err != nil {
				return err
			}
		case tar.TypeReg:
			outFile, err := openFileBeneath(baseDirFD, relPath, 0640)
			if err != nil {
				return err
			}
			n, cErr := copyBoundedEntry(outFile, tr, maxSingleFileBytes)
			_ = outFile.Close()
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
			// Ignore metadata headers cleanly
		}
	}
}

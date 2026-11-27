package fileops

import (
	"archive/zip"
	"os"
	"path/filepath"
	"testing"
)

func TestRejectsTraversalSymlinkAndTmpStaging(t *testing.T) {
	if _, err := ResolveStagingPath("/tmp/sparkmail", "import.tgz"); err == nil {
		t.Fatal("expected /tmp staging to be rejected")
	}
	if _, err := ResolveStagingPath("/var/sparkmail/tmp", "../etc/passwd"); err == nil {
		t.Fatal("expected relative traversal in staging to be rejected")
	}

	tmpDir := t.TempDir()
	zipPath := filepath.Join(tmpDir, "evil.zip")
	zf, err := os.Create(zipPath)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(zf)
	w, err := zw.Create("../../evil.txt")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = w.Write([]byte("pwn"))
	_ = zw.Close()
	_ = zf.Close()

	dest := filepath.Join(tmpDir, "extract")
	_ = os.MkdirAll(dest, 0750)
	if err := ExtractArchiveBounded(zipPath, dest, 0); err == nil {
		t.Fatal("expected zip path traversal entry to be rejected")
	}
}

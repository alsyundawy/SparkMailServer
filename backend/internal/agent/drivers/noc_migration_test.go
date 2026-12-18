/*
 * noc_migration_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNOCDiagnosticToolBlocksSSRF(t *testing.T) {
	ctx := context.Background()
	blocked := []struct {
		tool   string
		target string
		port   uint32
	}{
		{"ping", "127.0.0.1", 443},
		{"port", "10.0.0.5", 25},
		{"tls", "169.254.169.254", 443},
		{"smtp_starttls", "::1", 25},
		{"port", "192.168.1.10", 587},
		{"traceroute", "100.64.0.1", 0},
		{"dns", "localhost", 0},
		{"mail_auth", "127.0.0.1", 0},
	}
	for _, tc := range blocked {
		_, err := RunDiagnosticTool(ctx, tc.tool, tc.target, tc.port, "A")
		if err == nil {
			t.Fatalf("expected SSRF/validation block for %+v", tc)
		}
	}
	if _, err := RunDiagnosticTool(ctx, "unknown_probe", "example.com", 443, ""); err == nil {
		t.Fatal("expected unsupported diagnostic tool error")
	}
}

func TestIsSafeArchiveRelPathBlocksTraversal(t *testing.T) {
	bad := []string{
		"",
		".",
		"..",
		"../etc/passwd",
		"db/../../etc/shadow",
		"/etc/passwd",
		`sub\file.txt`,
		"bad\x00file",
	}
	for _, p := range bad {
		if _, err := IsSafeArchiveRelPath(p); err == nil {
			t.Fatalf("expected unsafe path rejection for %q", p)
		}
	}
	got, err := IsSafeArchiveRelPath("./db/portable_export.json")
	if err != nil || got != "db/portable_export.json" {
		t.Fatalf("expected clean normalized relative path, got %q err=%v", got, err)
	}
}

func TestMigrationBundleRoundTripAndTamperDetection(t *testing.T) {
	tmp := t.TempDir()
	stage := filepath.Join(tmp, "stage")
	if err := os.MkdirAll(filepath.Join(stage, "db"), 0750); err != nil {
		t.Fatal(err)
	}
	payload := []byte(`{"tables":{"domains":[]}}`)
	if err := os.WriteFile(filepath.Join(stage, "db", "portable_export.json"), payload, 0600); err != nil {
		t.Fatal(err)
	}

	archivePath := filepath.Join(tmp, "bundle.tar.gz")
	man := &MigrationManifest{
		SparkMailVersion: "1.1.4",
		SourceHostname:   "mail.example.test",
		DBDialect:        "sqlite",
		DomainsCount:     2,
		AccountsCount:    5,
		MessagesCount:    12,
	}
	sz, sum, err := WriteMigrationTarGz(archivePath, stage, man)
	if err != nil {
		t.Fatalf("WriteMigrationTarGz failed: %v", err)
	}
	if sz <= 0 || len(sum) != 64 {
		t.Fatalf("unexpected bundle metrics sz=%d sum=%q", sz, sum)
	}

	insp, err := InspectMigrationArchive(archivePath, MaxMigrationArchiveBytes)
	if err != nil || !insp.Valid || !insp.ChecksumVerified || insp.AccountsCount != 5 {
		t.Fatalf("expected valid inspection, got %+v err=%v", insp, err)
	}

	extractDir := filepath.Join(tmp, "extract")
	if _, eErr := ExtractMigrationArchive(archivePath, extractDir, MaxMigrationArchiveBytes); eErr != nil {
		t.Fatalf("ExtractMigrationArchive failed: %v", eErr)
	}
	restoredBytes, rErr := os.ReadFile(filepath.Join(extractDir, "db", "portable_export.json"))
	if rErr != nil || !bytes.Equal(restoredBytes, payload) {
		t.Fatalf("extracted payload mismatch: err=%v got=%q", rErr, string(restoredBytes))
	}

	// Build tampered archive with modified content but stale manifest checksum
	tamperPath := filepath.Join(tmp, "tampered.tar.gz")
	var buf bytes.Buffer
	gzw := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gzw)
	manJSON, _ := json.Marshal(man)
	_ = tw.WriteHeader(&tar.Header{Name: "manifest.json", Mode: 0640, Size: int64(len(manJSON))})
	_, _ = tw.Write(manJSON)
	tampered := []byte(`{"tables":{"domains":["evil"]}}`)
	_ = tw.WriteHeader(&tar.Header{Name: "db/portable_export.json", Mode: 0640, Size: int64(len(tampered))})
	_, _ = tw.Write(tampered)
	_ = tw.Close()
	_ = gzw.Close()
	if err := os.WriteFile(tamperPath, buf.Bytes(), 0600); err != nil {
		t.Fatal(err)
	}

	badInsp, err := InspectMigrationArchive(tamperPath, MaxMigrationArchiveBytes)
	if err != nil {
		t.Fatalf("unexpected parse error on tampered inspect: %v", err)
	}
	if badInsp.Valid || badInsp.ChecksumVerified || len(badInsp.Warnings) == 0 || !strings.Contains(badInsp.Warnings[0], "SHA-256 mismatch") {
		t.Fatalf("expected checksum mismatch detection, got %+v", badInsp)
	}
	if _, err := ExtractMigrationArchive(tamperPath, filepath.Join(tmp, "bad_out"), MaxMigrationArchiveBytes); err == nil {
		t.Fatal("expected tampered extract to fail")
	}
}

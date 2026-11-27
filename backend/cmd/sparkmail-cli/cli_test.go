package main

import (
	"bytes"
	"path/filepath"
	"strings"
	"testing"
)

func TestCLIBootstrapAndAuditVerify(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "cli.db")
	var out bytes.Buffer
	if err := runCLI([]string{"--db", dbPath, "prov", "bootstrap-admin", "Acme", "acme.example.com", "admin@acme.example.com", "Secret#2026"}, &out); err != nil {
		t.Fatalf("bootstrap-admin CLI failed: %v", err)
	}
	if !strings.Contains(out.String(), "admin@acme.example.com") {
		t.Fatalf("expected JSON email output, got: %s", out.String())
	}

	out.Reset()
	if err := runCLI([]string{"--db", dbPath, "audit"}, &out); err != nil {
		t.Fatalf("audit verify CLI failed: %v", err)
	}
	if !strings.Contains(out.String(), `"chain_valid":true`) {
		t.Fatalf("expected valid audit chain from CLI, got: %s", out.String())
	}
}

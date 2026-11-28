/*
 * dkim_rollover_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestZeroDowntimeDualSelectorDKIMRollover(t *testing.T) {
	paths := testMailMapPaths(t)
	ctx := context.Background()

	if _, err := ProvisionMailDomain(ctx, paths, "rollover.example", "s2026a", "enforce"); err != nil {
		t.Fatal(err)
	}
	staged, err := StageDKIMSelectorKeys(ctx, paths, "rollover.example", "s2026b")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(staged.DKIMRSADNS, "v=DKIM1") || !strings.Contains(staged.DKIMEd25519DNS, "v=DKIM1") {
		t.Fatalf("unexpected staged DKIM keys: %+v", staged)
	}
	// Verify BOTH active and staged key files coexist cleanly during propagation
	if _, err := os.Stat(filepath.Join(paths.DKIMKeyDir, "rollover.example.s2026a.rsa.key")); err != nil {
		t.Fatalf("active DKIM key must remain untouched while staging new selector: %v", err)
	}
	if _, err := os.Stat(filepath.Join(paths.DKIMKeyDir, "rollover.example.s2026b.rsa.key")); err != nil {
		t.Fatalf("staged DKIM key missing: %v", err)
	}

	localDir := filepath.Join(t.TempDir(), "rspamd", "local.d")
	if err := SyncRspamdDKIMSelectorMap(ctx, localDir, paths.DKIMKeyDir, map[string]string{
		"rollover.example": "s2026b",
	}, true); err != nil {
		t.Fatal(err)
	}
	mapRaw, _ := os.ReadFile(filepath.Join(filepath.Dir(localDir), "maps.d", "dkim_selectors.map"))
	if !strings.Contains(string(mapRaw), "rollover.example s2026b") {
		t.Fatalf("unexpected selector map:\n%s", string(mapRaw))
	}
}

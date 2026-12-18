/*
 * workers_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package workers

import (
	"bytes"
	"context"
	"path/filepath"
	"testing"
	"time"

	"mail-hostname/backend/internal/storage/blob"
	"mail-hostname/backend/internal/web/store"
)

func TestSupervisedWorkersExecuteAndShutdownCleanly(t *testing.T) {
	setupCtx := context.Background()
	tmp := t.TempDir()
	db, err := store.Open(setupCtx, filepath.Join(tmp, "workers.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(setupCtx); err != nil {
		t.Fatal(err)
	}
	fs, _ := blob.NewFSBackend(filepath.Join(tmp, "blobs"))
	cas, _ := blob.NewContentAddressedStore(db, fs, bytes.Repeat([]byte{0x22}, 32))

	runCtx, runCancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer runCancel()

	mgr := NewDefaultManager(db, cas, nil)
	if err := mgr.RunOnceAll(runCtx); err != nil {
		t.Fatalf("RunOnceAll failed: %v", err)
	}

	shutCtx, shutCancel := context.WithTimeout(context.Background(), 150*time.Millisecond)
	defer shutCancel()
	mgr.Start(shutCtx)
}

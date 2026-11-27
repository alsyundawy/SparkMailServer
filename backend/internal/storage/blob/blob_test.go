/*
 * blob_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package blob

import (
	"bytes"
	"context"
	"path/filepath"
	"sync"
	"testing"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func TestContentAddressedDedupEncryptAndConcurrentGC(t *testing.T) {
	ctx := context.Background()
	tmp := t.TempDir()
	db, err := store.Open(ctx, filepath.Join(tmp, "blob.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}

	fs, err := NewFSBackend(filepath.Join(tmp, "objects"))
	if err != nil {
		t.Fatal(err)
	}
	masterKey := bytes.Repeat([]byte{0x42}, 32)
	cas, err := NewContentAddressedStore(db, fs, masterKey)
	if err != nil {
		t.Fatal(err)
	}

	payload := bytes.Repeat([]byte("SparkMailServer-Zstd-Encrypted-Message-Body "), 200)
	var wg sync.WaitGroup
	var firstDigest string
	var mu sync.Mutex
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			digest, compSize, putErr := cas.PutContent(ctx, payload)
			if putErr != nil {
				t.Errorf("PutContent error: %v", putErr)
				return
			}
			if compSize >= int64(len(payload)) {
				t.Errorf("expected zstd compression shrinkage, got %d >= %d", compSize, len(payload))
			}
			mu.Lock()
			if firstDigest == "" {
				firstDigest = digest
			} else if firstDigest != digest {
				t.Errorf("expected deduplicated identical digest, got %s vs %s", firstDigest, digest)
			}
			mu.Unlock()
		}()
	}
	wg.Wait()

	got, err := cas.GetContent(ctx, firstDigest)
	if err != nil || !bytes.Equal(got, payload) {
		t.Fatalf("GetContent roundtrip mismatch: err=%v len=%d", err, len(got))
	}

	for range 8 {
		if err := cas.ReleaseReference(ctx, firstDigest); err != nil {
			t.Fatal(err)
		}
	}
	deleted, err := cas.RunGarbageCollect(ctx)
	if err != nil || deleted != 1 {
		t.Fatalf("expected GC to reclaim 1 zero-ref blob, got deleted=%d err=%v", deleted, err)
	}
}

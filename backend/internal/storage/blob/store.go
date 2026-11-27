/*
 * store.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package blob

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
	"sync"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
	"github.com/klauspost/compress/zstd"
)

type Backend interface {
	PutObject(ctx context.Context, sha256Hex string, ciphertext []byte) error
	GetObject(ctx context.Context, sha256Hex string) ([]byte, error)
	DeleteObject(ctx context.Context, sha256Hex string) error
}

// ContentAddressedStore provides deduplicated SHA-256 zstd-compressed AES-GCM storage across FS & S3 tiers.
type ContentAddressedStore struct {
	DB        *store.Store
	Backend   Backend
	MasterKey []byte
	mu        sync.Mutex
	encoder   *zstd.Encoder
	decoder   *zstd.Decoder
}

func NewContentAddressedStore(db *store.Store, backend Backend, masterKey32 []byte) (*ContentAddressedStore, error) {
	if len(masterKey32) != 32 {
		return nil, fmt.Errorf("master key must be 32 bytes for AES-256-GCM key wrapping")
	}
	enc, err := zstd.NewWriter(nil, zstd.WithEncoderLevel(zstd.SpeedDefault))
	if err != nil {
		return nil, err
	}
	dec, err := zstd.NewReader(nil)
	if err != nil {
		_ = enc.Close()
		return nil, err
	}
	keyCopy := make([]byte, 32)
	copy(keyCopy, masterKey32)
	return &ContentAddressedStore{
		DB:        db,
		Backend:   backend,
		MasterKey: keyCopy,
		encoder:   enc,
		decoder:   dec,
	}, nil
}

// PutContent compresses, encrypts, deduplicates by SHA-256, and increments DB ref_count safely.
func (s *ContentAddressedStore) PutContent(ctx context.Context, raw []byte) (shaHex string, compressedSize int64, err error) {
	sum := sha256.Sum256(raw)
	shaHex = hex.EncodeToString(sum[:])

	s.mu.Lock()
	defer s.mu.Unlock()

	var curRef, compBytes int64
	rowErr := s.DB.QueryRow(ctx, `SELECT ref_count, compressed_bytes FROM blob_objects WHERE sha256 = ?`, shaHex).Scan(&curRef, &compBytes)
	if rowErr == nil {
		if _, uErr := s.DB.Exec(ctx, `UPDATE blob_objects SET ref_count = ref_count + 1 WHERE sha256 = ?`, shaHex); uErr != nil {
			return "", 0, uErr
		}
		return shaHex, compBytes, nil
	}

	compressed := s.encoder.EncodeAll(raw, nil)
	ciphertext, wrappedDEK, err := EncryptAndWrap(s.MasterKey, compressed)
	if err != nil {
		return "", 0, err
	}
	if err := s.Backend.PutObject(ctx, shaHex, ciphertext); err != nil {
		return "", 0, err
	}
	compressedSize = int64(len(ciphertext))
	_, err = s.DB.Exec(ctx,
		`INSERT INTO blob_objects (sha256, storage_tier, size_bytes, compressed_bytes, ref_count, wrapped_dek)
		 VALUES (?, 'hot', ?, ?, 1, ?)`,
		shaHex, int64(len(raw)), compressedSize, wrappedDEK,
	)
	if err != nil {
		_ = s.Backend.DeleteObject(ctx, shaHex)
		return "", 0, err
	}
	return shaHex, compressedSize, nil
}

// GetContent retrieves, decrypts, decompresses, and verifies SHA-256 content integrity.
func (s *ContentAddressedStore) GetContent(ctx context.Context, shaHex string) ([]byte, error) {
	if len(shaHex) != 64 || strings.ContainsAny(shaHex, "/\\..") {
		return nil, fmt.Errorf("invalid sha256 digest %q", shaHex)
	}
	var wrappedDEK string
	if err := s.DB.QueryRow(ctx, `SELECT wrapped_dek FROM blob_objects WHERE sha256 = ?`, shaHex).Scan(&wrappedDEK); err != nil {
		return nil, err
	}
	ciphertext, err := s.Backend.GetObject(ctx, shaHex)
	if err != nil {
		return nil, err
	}
	compressed, err := UnwrapAndDecrypt(s.MasterKey, wrappedDEK, ciphertext)
	if err != nil {
		return nil, err
	}
	plain, err := s.decoder.DecodeAll(compressed, nil)
	if err != nil {
		return nil, err
	}
	actual := sha256.Sum256(plain)
	if !bytes.Equal([]byte(hex.EncodeToString(actual[:])), []byte(shaHex)) {
		return nil, fmt.Errorf("blob SHA-256 integrity mismatch for %s", shaHex)
	}
	return plain, nil
}

// ReleaseReference decrements ref_count cleanly without racing concurrent PutContent calls.
func (s *ContentAddressedStore) ReleaseReference(ctx context.Context, shaHex string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.DB.Exec(ctx,
		`UPDATE blob_objects SET ref_count = CASE WHEN ref_count > 0 THEN ref_count - 1 ELSE 0 END WHERE sha256 = ?`,
		shaHex,
	)
	return err
}

// RunGarbageCollect deletes zero-refcount blobs from both backend storage and metadata catalog.
func (s *ContentAddressedStore) RunGarbageCollect(ctx context.Context) (deleted int, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	zeroRefs, err := s.listZeroRefBlobs(ctx)
	if err != nil {
		return 0, err
	}
	for _, digest := range zeroRefs {
		if dErr := s.Backend.DeleteObject(ctx, digest); dErr != nil {
			return deleted, dErr
		}
		if _, dbErr := s.DB.Exec(ctx, `DELETE FROM blob_objects WHERE sha256 = ? AND ref_count = 0`, digest); dbErr != nil {
			return deleted, dbErr
		}
		deleted++
	}
	return deleted, nil
}

func (s *ContentAddressedStore) listZeroRefBlobs(ctx context.Context) ([]string, error) {
	rows, err := s.DB.Query(ctx, `SELECT sha256 FROM blob_objects WHERE ref_count <= 0`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []string
	for rows.Next() {
		var h string
		if err := rows.Scan(&h); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}

/*
 * fs_store.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package blob

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

type FSBackend struct {
	BaseDir string
}

func NewFSBackend(baseDir string) (*FSBackend, error) {
	clean := filepath.Clean(baseDir)
	if err := os.MkdirAll(clean, 0750); err != nil {
		return nil, err
	}
	return &FSBackend{BaseDir: clean}, nil
}

func (f *FSBackend) objectPath(shaHex string) (string, error) {
	if len(shaHex) != 64 || strings.ContainsAny(shaHex, "/\\..") {
		return "", fmt.Errorf("invalid sha256 object id %q", shaHex)
	}
	return filepath.Join(f.BaseDir, shaHex[0:2], shaHex[2:4], shaHex+".zst.enc"), nil
}

func (f *FSBackend) PutObject(_ context.Context, shaHex string, ciphertext []byte) error {
	p, err := f.objectPath(shaHex)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0750); err != nil {
		return err
	}
	return os.WriteFile(p, ciphertext, 0600)
}

func (f *FSBackend) GetObject(_ context.Context, shaHex string) ([]byte, error) {
	p, err := f.objectPath(shaHex)
	if err != nil {
		return nil, err
	}
	return os.ReadFile(filepath.Clean(p)) // #nosec G304 -- sharded strictly by validated 64-hex sha256 digest
}

func (f *FSBackend) DeleteObject(_ context.Context, shaHex string) error {
	p, err := f.objectPath(shaHex)
	if err != nil {
		return err
	}
	if err := os.Remove(p); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}

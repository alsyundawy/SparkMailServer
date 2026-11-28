/*
 * crypto_wrap.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package blob

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
)

func sealAESGCM(key32, plaintext []byte) ([]byte, error) {
	block, err := aes.NewCipher(key32)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, aead.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, err
	}
	return aead.Seal(nonce, nonce, plaintext, nil), nil
}

func openAESGCM(key32, sealed []byte) ([]byte, error) {
	block, err := aes.NewCipher(key32)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	ns := aead.NonceSize()
	if len(sealed) < ns {
		return nil, errors.New("ciphertext truncated")
	}
	return aead.Open(nil, sealed[:ns], sealed[ns:], nil)
}

// EncryptAndWrap encrypts payload with a random 32-byte per-object DEK and wraps DEK using MasterKey.
func EncryptAndWrap(masterKey32, payload []byte) (ciphertext []byte, wrappedDEKBase64 string, err error) {
	dek := make([]byte, 32)
	if _, err := io.ReadFull(rand.Reader, dek); err != nil {
		return nil, "", err
	}
	wrapped, err := sealAESGCM(masterKey32, dek)
	if err != nil {
		return nil, "", err
	}
	ct, err := sealAESGCM(dek, payload)
	if err != nil {
		return nil, "", err
	}
	return ct, base64.StdEncoding.EncodeToString(wrapped), nil
}

// UnwrapAndDecrypt unwraps per-object DEK using MasterKey and decrypts ciphertext cleanly.
func UnwrapAndDecrypt(masterKey32 []byte, wrappedDEKBase64 string, ciphertext []byte) ([]byte, error) {
	wrapped, err := base64.StdEncoding.DecodeString(wrappedDEKBase64)
	if err != nil {
		return nil, fmt.Errorf("invalid wrapped DEK encoding: %w", err)
	}
	dek, err := openAESGCM(masterKey32, wrapped)
	if err != nil {
		return nil, fmt.Errorf("failed unwrapping DEK: %w", err)
	}
	return openAESGCM(dek, ciphertext)
}

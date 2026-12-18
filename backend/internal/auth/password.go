/*
 * password.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package auth

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"golang.org/x/crypto/argon2"
)

const (
	dovecotArgonPrefix = "{ARGON2ID}"
	argonTime          = uint32(3)
	argonMemoryKB      = uint32(65536)
	argonThreads       = uint8(1)
	argonKeyLen        = uint32(32)
)

// HashPasswordDovecot produces a Dovecot-compatible `{ARGON2ID}$argon2id$v=19$m=65536,t=3,p=1$...` hash (SMS-301).
func HashPasswordDovecot(plaintext string) (string, error) {
	if len(plaintext) < 8 {
		return "", errors.New("password must be at least 8 characters")
	}
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key := argon2.IDKey([]byte(plaintext), salt, argonTime, argonMemoryKB, argonThreads, argonKeyLen)
	b64Salt := base64.RawStdEncoding.EncodeToString(salt)
	b64Hash := base64.RawStdEncoding.EncodeToString(key)
	return fmt.Sprintf("%s$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		dovecotArgonPrefix, argon2.Version, argonMemoryKB, argonTime, argonThreads, b64Salt, b64Hash), nil
}

// VerifyPassword verifies a plaintext password in constant time against `{ARGON2ID}` hashes.
func VerifyPassword(plaintext, stored string) (bool, error) {
	raw := strings.TrimPrefix(strings.TrimSpace(stored), dovecotArgonPrefix)
	parts := strings.Split(raw, "$")
	if len(parts) != 6 || parts[1] != "argon2id" {
		return false, errors.New("unsupported password hash format")
	}
	var m, t uint32
	var p uint8
	for kv := range strings.SplitSeq(parts[3], ",") {
		k, v, ok := strings.Cut(kv, "=")
		if !ok {
			continue
		}
		n, err := strconv.ParseUint(v, 10, 32)
		if err != nil {
			return false, fmt.Errorf("invalid argon2 param %q", kv)
		}
		switch k {
		case "m":
			m = uint32(n)
		case "t":
			t = uint32(n)
		case "p":
			if n > 255 {
				return false, fmt.Errorf("argon2 parallelism %d exceeds 255", n)
			}
			p = uint8(n)
		}
	}
	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil {
		return false, err
	}
	expectedHash, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil {
		return false, err
	}
	kl := uint32(min(len(expectedHash), 128))
	derived := argon2.IDKey([]byte(plaintext), salt, t, m, p, kl)
	return subtle.ConstantTimeCompare(derived, expectedHash) == 1, nil
}

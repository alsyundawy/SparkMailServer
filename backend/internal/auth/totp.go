/*
 * totp.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1" // #nosec G505 -- RFC 6238 TOTP defaults to HMAC-SHA1 for Authenticator app interoperability
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"net/url"
	"strings"
	"time"
)

// GenerateTOTPSecret creates a Base32-encoded 160-bit secret & otpauth:// URI cleanly.
func GenerateTOTPSecret(issuer, accountEmail string) (secret string, otpauthURI string, err error) {
	buf := make([]byte, 20)
	if _, err := rand.Read(buf); err != nil {
		return "", "", err
	}
	secret = base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(buf)
	label := url.PathEscape(issuer + ":" + accountEmail)
	otpauthURI = fmt.Sprintf("otpauth://totp/%s?secret=%s&issuer=%s&algorithm=SHA1&digits=6&period=30",
		label, secret, url.QueryEscape(issuer))
	return secret, otpauthURI, nil
}

// ComputeTOTPCode computes the RFC 6238 6-digit TOTP code for timestamp ts cleanly.
func ComputeTOTPCode(base32Secret string, ts time.Time) (string, error) {
	clean := strings.ToUpper(strings.TrimSpace(strings.TrimRight(base32Secret, "=")))
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(clean)
	if err != nil {
		return "", fmt.Errorf("invalid TOTP secret: %w", err)
	}
	step := uint64(max(ts.UTC().Unix()/30, 0)) // #nosec G115 -- unix seconds >= 0 guarded
	var msg [8]byte
	binary.BigEndian.PutUint64(msg[:], step)
	mac := hmac.New(sha1.New, key) // #nosec G401 G505 -- RFC 6238 HMAC-SHA1 interoperability
	_, _ = mac.Write(msg[:])
	sum := mac.Sum(nil)
	offset := sum[len(sum)-1] & 0x0f
	binCode := (uint32(sum[offset])&0x7f)<<24 |
		(uint32(sum[offset+1])&0xff)<<16 |
		(uint32(sum[offset+2])&0xff)<<8 |
		(uint32(sum[offset+3]) & 0xff)
	return fmt.Sprintf("%06d", binCode%1000000), nil
}

// VerifyTOTPCode validates a 6-digit user OTP across a ±1 30s time-skew window.
func VerifyTOTPCode(base32Secret, code string, now time.Time) bool {
	trimmed := strings.TrimSpace(code)
	if len(trimmed) != 6 {
		return false
	}
	for _, skew := range []int{-30, 0, 30} {
		expected, err := ComputeTOTPCode(base32Secret, now.Add(time.Duration(skew)*time.Second))
		if err == nil && hmac.Equal([]byte(trimmed), []byte(expected)) {
			return true
		}
	}
	return false
}

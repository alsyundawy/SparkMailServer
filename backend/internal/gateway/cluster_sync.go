/*
 * cluster_sync.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strconv"
	"time"
)

// SignClusterPayload computes HMAC-SHA256 authentication headers (`ts:hex`) for HA peer cluster synchronization.
func SignClusterPayload(sharedSecret []byte, timestampUnix int64, body []byte) string {
	mac := hmac.New(sha256.New, sharedSecret)
	_, _ = mac.Write([]byte(strconv.FormatInt(timestampUnix, 10) + "."))
	_, _ = mac.Write(body)
	return hex.EncodeToString(mac.Sum(nil))
}

// VerifyClusterPayload validates HMAC-SHA256 cluster sync packets within a tight ±60s replay window.
func VerifyClusterPayload(sharedSecret []byte, timestampUnix int64, body []byte, sigHex string, now time.Time) error {
	if len(sharedSecret) < 16 {
		return errors.New("cluster shared secret too weak")
	}
	diff := now.UTC().Unix() - timestampUnix
	if diff < -60 || diff > 60 {
		return errors.New("cluster sync timestamp outside replay window")
	}
	expected, err := hex.DecodeString(SignClusterPayload(sharedSecret, timestampUnix, body))
	if err != nil {
		return err
	}
	actual, err := hex.DecodeString(sigHex)
	if err != nil {
		return errors.New("invalid signature hex")
	}
	if !hmac.Equal(expected, actual) {
		return errors.New("security violation: cluster HMAC mismatch")
	}
	return nil
}

/*
 * greylist.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package policyd

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"fmt"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func tripletHashKey(ipPrefix, senderNorm, recipient string) string {
	sum := sha256.Sum256([]byte(ipPrefix + "|" + senderNorm + "|" + recipient))
	return hex.EncodeToString(sum[:])
}

func checkAutoWhitelist(ctx context.Context, db *store.Store, ipPrefix, senderDom string, now time.Time) bool {
	if senderDom == "" {
		return false
	}
	var until sql.NullTime
	err := db.QueryRow(ctx,
		`SELECT auto_whitelisted_until FROM policyd_greylist
		 WHERE ip_prefix = ? AND sender_norm LIKE ? AND auto_whitelisted_until IS NOT NULL
		 ORDER BY auto_whitelisted_until DESC LIMIT 1`,
		ipPrefix, "%@"+senderDom,
	).Scan(&until)
	return err == nil && until.Valid && now.Before(until.Time)
}

// CheckAndUpdateGreylist runs postgrey + Greyfix subnet-normalized triplet tracking and auto-whitelisting.
func CheckAndUpdateGreylist(
	ctx context.Context,
	db *store.Store,
	clientIP, rawSender, rawRecipient string,
	cfg PolicySettings,
	now time.Time,
) (allowed bool, waitSeconds int, stageDetail string, err error) {
	if !cfg.GreylistEnabled || db == nil {
		return true, 0, "greylist_disabled", nil
	}
	ipPrefix := NormalizeClientPrefix(clientIP, cfg.IPv4PrefixLen, cfg.IPv6PrefixLen)
	senderNorm := NormalizeVERPSender(rawSender, cfg.NormalizeVERP)
	recipient := NormalizeEmailAddress(rawRecipient)
	_, senderDom, _ := strings.Cut(senderNorm, "@")

	if checkAutoWhitelist(ctx, db, ipPrefix, senderDom, now) {
		return true, 0, "postgrey_auto_whitelisted", nil
	}

	key := tripletHashKey(ipPrefix, senderNorm, recipient)
	var firstSeen, lastSeen time.Time
	var passedCnt, blockedCnt int
	scanErr := db.QueryRow(ctx,
		`SELECT first_seen, last_seen, passed_count, blocked_count FROM policyd_greylist WHERE triplet_key = ?`,
		key,
	).Scan(&firstSeen, &lastSeen, &passedCnt, &blockedCnt)

	delay := time.Duration(cfg.GreylistDelaySec) * time.Second
	maxAge := time.Duration(cfg.GreylistMaxAgeDays) * 24 * time.Hour

	if scanErr == sql.ErrNoRows {
		_, err = db.Exec(ctx,
			`INSERT INTO policyd_greylist (triplet_key, ip_prefix, sender_norm, recipient, first_seen, last_seen, passed_count, blocked_count)
			 VALUES (?, ?, ?, ?, ?, ?, 0, 1)`,
			key, ipPrefix, senderNorm, recipient, now.UTC(), now.UTC(),
		)
		return false, cfg.GreylistDelaySec, "greylist_new_triplet", err
	}
	if scanErr != nil {
		return true, 0, "greylist_db_fallback", scanErr
	}

	if now.Sub(lastSeen) > maxAge {
		_, err = db.Exec(ctx,
			`UPDATE policyd_greylist SET first_seen = ?, last_seen = ?, blocked_count = blocked_count + 1 WHERE triplet_key = ?`,
			now.UTC(), now.UTC(), key,
		)
		return false, cfg.GreylistDelaySec, "greylist_expired_reset", err
	}

	elapsed := now.Sub(firstSeen)
	if elapsed < delay {
		rem := max(int((delay - elapsed).Seconds()), 1)
		_, err = db.Exec(ctx,
			`UPDATE policyd_greylist SET last_seen = ?, blocked_count = blocked_count + 1 WHERE triplet_key = ?`,
			now.UTC(), key,
		)
		return false, rem, fmt.Sprintf("greylist_wait_%ds", rem), err
	}

	nextPassed := passedCnt + 1
	var awlVal any
	if nextPassed >= cfg.AutoWhitelistHits {
		awlVal = now.UTC().Add(maxAge)
	}
	_, err = db.Exec(ctx,
		`UPDATE policyd_greylist SET last_seen = ?, passed_count = ?, auto_whitelisted_until = COALESCE(?, auto_whitelisted_until) WHERE triplet_key = ?`,
		now.UTC(), nextPassed, awlVal, key,
	)
	if awlVal != nil {
		return true, 0, "greylist_passed_awl_promoted", err
	}
	return true, 0, "greylist_passed", err
}

/*
 * app_passwords.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package auth

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

var AllowedAppScopes = []string{"imap", "smtp", "caldav", "carddav", "eas"}

// IssueScopedAppPassword creates a per-device app password locked to explicit scopes (never full admin web UI).
func (m *Manager) IssueScopedAppPassword(ctx context.Context, accountID, name string, scopes []string) (id string, plaintextToken string, err error) {
	if strings.TrimSpace(name) == "" {
		return "", "", errors.New("app password label is required")
	}
	var cleanScopes []string
	for _, s := range scopes {
		norm := strings.ToLower(strings.TrimSpace(s))
		if !slices.Contains(AllowedAppScopes, norm) {
			return "", "", fmt.Errorf("unsupported app password scope %q", s)
		}
		if !slices.Contains(cleanScopes, norm) {
			cleanScopes = append(cleanScopes, norm)
		}
	}
	if len(cleanScopes) == 0 {
		return "", "", errors.New("at least one protocol scope is required")
	}

	tok, err := generateOpaqueToken(24)
	if err != nil {
		return "", "", err
	}
	plaintextToken = "sms_app_" + tok
	scopesJSON, _ := json.Marshal(cleanScopes)
	id = uuid.NewString()
	_, err = m.DB.Exec(ctx,
		`INSERT INTO auth_devices (id, account_id, kind, name, secret_or_hash, scopes_json)
		 VALUES (?, ?, 'app_password', ?, ?, ?)`,
		id, accountID, strings.TrimSpace(name), hashToken(plaintextToken), string(scopesJSON),
	)
	if err != nil {
		return "", "", err
	}
	return id, plaintextToken, nil
}

// VerifyScopedAppPassword validates a protocol-specific token against requiredScope (CWE-284 scope boundary).
func (m *Manager) VerifyScopedAppPassword(ctx context.Context, accountID, plaintextToken, requiredScope string) (bool, error) {
	var devID, scopesJSON string
	var revoked sql.NullTime
	err := m.DB.QueryRow(ctx,
		`SELECT id, scopes_json, revoked_at FROM auth_devices
		 WHERE account_id = ? AND kind = 'app_password' AND secret_or_hash = ?`,
		accountID, hashToken(plaintextToken),
	).Scan(&devID, &scopesJSON, &revoked)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if revoked.Valid {
		return false, nil
	}
	var scopes []string
	if jErr := json.Unmarshal([]byte(scopesJSON), &scopes); jErr != nil {
		return false, jErr
	}
	if !slices.Contains(scopes, strings.ToLower(strings.TrimSpace(requiredScope))) {
		return false, nil
	}
	_, _ = m.DB.Exec(ctx, `UPDATE auth_devices SET last_used_at = ? WHERE id = ?`, time.Now().UTC(), devID)
	return true, nil
}

/*
 * session.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
	"github.com/google/uuid"
)

type Session struct {
	ID             string    `json:"id"`
	AccountID      string    `json:"account_id"`
	ImpersonatorID string    `json:"impersonator_id,omitempty"`
	IPAddress      string    `json:"ip_address"`
	UserAgent      string    `json:"user_agent"`
	ExpiresAt      time.Time `json:"expires_at"`
}

type Manager struct {
	DB   *store.Store
	Repo *core.Repo
}

func NewManager(db *store.Store, repo *core.Repo) *Manager {
	return &Manager{DB: db, Repo: repo}
}

func hashToken(rawToken string) string {
	sum := sha256.Sum256([]byte(rawToken))
	return hex.EncodeToString(sum[:])
}

func generateOpaqueToken(numBytes int) (string, error) {
	buf := make([]byte, numBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

// CreateSession issues a CSPRNG opaque session token stored solely as a SHA-256 digest in `user_sessions`.
func (m *Manager) CreateSession(ctx context.Context, accountID, impersonatorID, ipAddr, userAgent string, ttl time.Duration) (rawToken string, sess *Session, err error) {
	if ttl <= 0 {
		ttl = 12 * time.Hour
	}
	rawToken, err = generateOpaqueToken(32)
	if err != nil {
		return "", nil, err
	}
	sess = &Session{
		ID:             uuid.NewString(),
		AccountID:      accountID,
		ImpersonatorID: impersonatorID,
		IPAddress:      ipAddr,
		UserAgent:      userAgent,
		ExpiresAt:      time.Now().UTC().Add(ttl),
	}

	var impVal any
	if impersonatorID != "" {
		impVal = impersonatorID
	}
	_, err = m.DB.Exec(ctx,
		`INSERT INTO user_sessions (id, account_id, impersonator_id, token_hash, ip_address, user_agent, expires_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		sess.ID, sess.AccountID, impVal, hashToken(rawToken), sess.IPAddress, sess.UserAgent, sess.ExpiresAt,
	)
	if err != nil {
		return "", nil, err
	}
	return rawToken, sess, nil
}

// ValidateSession validates opaque token hash, expiration, and non-revoked active account status.
func (m *Manager) ValidateSession(ctx context.Context, rawToken string) (*Session, *core.ActorIdentity, error) {
	if rawToken == "" {
		return nil, nil, fmt.Errorf("missing session token")
	}
	var sess Session
	var impID sql.NullString
	var revoked sql.NullTime
	err := m.DB.QueryRow(ctx,
		`SELECT s.id, s.account_id, s.impersonator_id, s.ip_address, s.user_agent, s.expires_at, s.revoked_at
		 FROM user_sessions s
		 WHERE s.token_hash = ?`,
		hashToken(rawToken),
	).Scan(&sess.ID, &sess.AccountID, &impID, &sess.IPAddress, &sess.UserAgent, &sess.ExpiresAt, &revoked)
	if err != nil {
		return nil, nil, fmt.Errorf("invalid session")
	}
	if revoked.Valid || time.Now().UTC().After(sess.ExpiresAt) {
		return nil, nil, fmt.Errorf("session expired or revoked")
	}
	if impID.Valid {
		sess.ImpersonatorID = impID.String
	}
	actor, err := m.Repo.LoadActorIdentity(ctx, sess.AccountID)
	if err != nil {
		return nil, nil, fmt.Errorf("account inactive: %w", err)
	}
	return &sess, actor, nil
}

// RevokeSession invalidates a session token immediately.
func (m *Manager) RevokeSession(ctx context.Context, rawToken string) error {
	_, err := m.DB.Exec(ctx, `UPDATE user_sessions SET revoked_at = ? WHERE token_hash = ?`, time.Now().UTC(), hashToken(rawToken))
	return err
}

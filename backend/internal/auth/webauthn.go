/*
 * webauthn.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package auth

import (
	"context"
	"crypto/ecdsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
)

type WebAuthnChallenge struct {
	Challenge string `json:"challenge"`
	RPID      string `json:"rp_id"`
	UserID    string `json:"user_id"`
}

func NewWebAuthnChallenge(rpID, accountID string) (*WebAuthnChallenge, error) {
	ch, err := generateOpaqueToken(32)
	if err != nil {
		return nil, err
	}
	return &WebAuthnChallenge{Challenge: ch, RPID: rpID, UserID: accountID}, nil
}

// RegisterWebAuthnCredential persists an ECDSA P-256 WebAuthn public key (SPKI base64) in `auth_devices`.
func (m *Manager) RegisterWebAuthnCredential(ctx context.Context, accountID, name, credentialID, spkiPubBase64 string) (string, error) {
	der, err := base64.StdEncoding.DecodeString(strings.TrimSpace(spkiPubBase64))
	if err != nil {
		return "", fmt.Errorf("invalid public key base64: %w", err)
	}
	pubAny, err := x509.ParsePKIXPublicKey(der)
	if err != nil {
		return "", fmt.Errorf("invalid SPKI WebAuthn public key: %w", err)
	}
	if _, ok := pubAny.(*ecdsa.PublicKey); !ok {
		return "", errors.New("expected ECDSA P-256 WebAuthn key")
	}
	id := uuid.NewString()
	_, err = m.DB.Exec(ctx,
		`INSERT INTO auth_devices (id, account_id, kind, name, secret_or_hash, credential_id, scopes_json)
		 VALUES (?, ?, 'webauthn', ?, ?, ?, '["login"]')`,
		id, accountID, name, spkiPubBase64, credentialID,
	)
	return id, err
}

// VerifyWebAuthnAssertion verifies an ECDSA P-256 signature over authenticatorData || sha256(clientDataJSON).
func (m *Manager) VerifyWebAuthnAssertion(ctx context.Context, accountID, credentialID, expectedChallenge string, authData, clientDataJSON, derSig []byte) (bool, error) {
	var parsedClient struct {
		Challenge string `json:"challenge"`
		Type      string `json:"type"`
	}
	if err := json.Unmarshal(clientDataJSON, &parsedClient); err != nil {
		return false, err
	}
	if parsedClient.Challenge != expectedChallenge || parsedClient.Type != "webauthn.get" {
		return false, errors.New("WebAuthn clientData challenge/type mismatch")
	}

	var spkiB64 string
	err := m.DB.QueryRow(ctx,
		`SELECT secret_or_hash FROM auth_devices WHERE account_id = ? AND kind = 'webauthn' AND credential_id = ? AND revoked_at IS NULL`,
		accountID, credentialID,
	).Scan(&spkiB64)
	if err != nil {
		return false, errors.New("registered WebAuthn credential not found")
	}

	der, err := base64.StdEncoding.DecodeString(spkiB64)
	if err != nil {
		return false, err
	}
	pubAny, err := x509.ParsePKIXPublicKey(der)
	if err != nil {
		return false, err
	}
	ecPub, ok := pubAny.(*ecdsa.PublicKey)
	if !ok {
		return false, errors.New("invalid key type")
	}
	clientHash := sha256.Sum256(clientDataJSON)
	signedPayload := append(append([]byte(nil), authData...), clientHash[:]...)
	digest := sha256.Sum256(signedPayload)
	return ecdsa.VerifyASN1(ecPub, digest[:], derSig), nil
}

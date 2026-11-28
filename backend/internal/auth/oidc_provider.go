/*
 * oidc_provider.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package auth

import (
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"net/url"
	"strings"
)

type OIDCConfig struct {
	IssuerURL   string `json:"issuer_url"`
	ClientID    string `json:"client_id"`
	RedirectURI string `json:"redirect_uri"`
	Scopes      string `json:"scopes"`
}

// StartOIDCPKCEFlow builds a strict Authorization Code + S256 PKCE authorization URL with CSPRNG state & nonce.
func StartOIDCPKCEFlow(cfg OIDCConfig, authEndpoint string) (authURL string, state string, verifier string, nonce string, err error) {
	parsed, err := url.Parse(strings.TrimSpace(authEndpoint))
	if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" {
		return "", "", "", "", errors.New("security violation: OIDC endpoint must use HTTPS")
	}
	state, err = generateOpaqueToken(24)
	if err != nil {
		return "", "", "", "", err
	}
	nonce, err = generateOpaqueToken(24)
	if err != nil {
		return "", "", "", "", err
	}
	verifier, err = generateOpaqueToken(48)
	if err != nil {
		return "", "", "", "", err
	}
	sum := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sum[:])

	scopes := cfg.Scopes
	if strings.TrimSpace(scopes) == "" {
		scopes = "openid email profile"
	}
	q := parsed.Query()
	q.Set("response_type", "code")
	q.Set("client_id", cfg.ClientID)
	q.Set("redirect_uri", cfg.RedirectURI)
	q.Set("scope", scopes)
	q.Set("state", state)
	q.Set("nonce", nonce)
	q.Set("code_challenge", challenge)
	q.Set("code_challenge_method", "S256")
	parsed.RawQuery = q.Encode()
	return parsed.String(), state, verifier, nonce, nil
}

// VerifyPKCEVerifier verifies a stored PKCE code_verifier against an S256 code_challenge cleanly.
func VerifyPKCEVerifier(verifier, expectedChallenge string) bool {
	if len(verifier) < 43 || expectedChallenge == "" {
		return false
	}
	sum := sha256.Sum256([]byte(verifier))
	actual := base64.RawURLEncoding.EncodeToString(sum[:])
	return actual == expectedChallenge
}

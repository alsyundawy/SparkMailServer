/*
 * ldap_sync.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package core

import (
	"crypto/tls"
	"fmt"
	"net/url"
	"strings"
)

type LDAPDirectoryConfig struct {
	URL           string
	BindDN        string
	BaseDN        string
	RequireTLS    bool
	MinTLSVersion uint16
}

// ValidateLDAPDirectoryConfig enforces strict LDAPS/StartTLS transport security without InsecureSkipVerify (CWE-295).
func ValidateLDAPDirectoryConfig(cfg LDAPDirectoryConfig) (*tls.Config, error) {
	parsed, err := url.Parse(strings.TrimSpace(cfg.URL))
	if err != nil {
		return nil, fmt.Errorf("invalid LDAP URL: %w", err)
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "ldaps" && (scheme != "ldap" || !cfg.RequireTLS) {
		return nil, fmt.Errorf("security violation: plaintext LDAP rejected; require ldaps:// or StartTLS")
	}
	if parsed.Hostname() == "" || strings.TrimSpace(cfg.BaseDN) == "" {
		return nil, fmt.Errorf("LDAP host and BaseDN are required")
	}
	minVer := cfg.MinTLSVersion
	if minVer < tls.VersionTLS12 {
		minVer = tls.VersionTLS12
	}
	return &tls.Config{
		MinVersion: minVer,
		ServerName: parsed.Hostname(),
	}, nil
}

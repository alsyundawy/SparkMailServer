/*
 * login_lookup.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package auth

import (
	"context"
	"database/sql"
	"net"
	"strings"

	"mail-hostname/backend/internal/core"
)

const (
	maxGlobalBareLoginQueryRows  = 32
	maxGlobalBareLoginCandidates = 8
)

var bareLoginHostPrefixes = []string{
	"autodiscover.",
	"autoconfig.",
	"webmail.",
	"mta-sts.",
	"admin.",
	"smtp.",
	"imap.",
	"pop3.",
	"mail.",
	"pop.",
}

// LoginAccountRecord carries non-secret identity metadata and Argon2id hash needed for authentication.
type LoginAccountRecord struct {
	ID                 string
	OrgID              string
	DomainID           string
	DomainName         string
	Email              string
	Hash               string
	Status             string
	Locale             string
	Theme              string
	Role               string
	DisplayName        string
	MustChangePassword bool
}

// NormalizeLoginIdent normalizes an email address or bare username (including DOMAIN\user notation).
func NormalizeLoginIdent(rawIdent string) (ident string, hasDomain bool) {
	trimmed := strings.ToLower(strings.TrimSpace(rawIdent))
	if trimmed == "" {
		return "", false
	}
	if strings.Contains(trimmed, "@") {
		return trimmed, true
	}
	if idx := strings.LastIndex(trimmed, "\\"); idx >= 0 {
		domPart := strings.TrimSpace(trimmed[:idx])
		userPart := strings.TrimSpace(trimmed[idx+1:])
		if userPart == "" {
			return "", false
		}
		if strings.Contains(domPart, ".") {
			return userPart + "@" + domPart, true
		}
		return userPart, false
	}
	return trimmed, false
}

// NormalizeRequestHost extracts the lowercase hostname from an HTTP Host header without port or trailing dot.
func NormalizeRequestHost(hostHeader string) string {
	h := strings.ToLower(strings.TrimSpace(hostHeader))
	if h == "" {
		return ""
	}
	if host, _, err := net.SplitHostPort(h); err == nil {
		h = host
	}
	h = strings.Trim(h, "[]")
	return strings.TrimSuffix(h, ".")
}

func matchCandidateDomain(reqHost, domainName string) bool {
	dom := strings.ToLower(strings.TrimSpace(domainName))
	if reqHost == "" || dom == "" {
		return false
	}
	if reqHost == dom {
		return true
	}
	for _, prefix := range bareLoginHostPrefixes {
		if strings.HasPrefix(reqHost, prefix) && strings.TrimPrefix(reqHost, prefix) == dom {
			return true
		}
	}
	return false
}

const loginAccountBaseSelect = `
	SELECT a.id, a.org_id, a.domain_id, COALESCE(d.domain_name, ''), a.email, a.password_hash, a.status,
	       COALESCE(a.locale, 'en'), COALESCE(a.theme, 'dark'), a.role, COALESCE(a.display_name, ''), a.must_change_password
	FROM accounts a
	LEFT JOIN domains d ON d.id = a.domain_id`

// ResolveLoginAccount resolves either a full email or a bare username globally across domains.
// For bare usernames matching multiple domains, resolution prefers the request Host domain and then
// falls back to bounded credential verification via verifyFn so global bare login works across domains
// without leaking or colliding accounts with identical credentials.
func (m *Manager) ResolveLoginAccount(
	ctx context.Context,
	requestHost string,
	plane string,
	rawIdent string,
	verifyFn func(cand LoginAccountRecord) bool,
) (LoginAccountRecord, bool, error) {
	ident, hasDomain := NormalizeLoginIdent(rawIdent)
	var empty LoginAccountRecord
	if ident == "" {
		return empty, false, sql.ErrNoRows
	}

	if hasDomain {
		var rec LoginAccountRecord
		err := m.DB.QueryRow(ctx,
			loginAccountBaseSelect+` WHERE LOWER(a.email) = ? AND a.deleted_at IS NULL`,
			ident,
		).Scan(&rec.ID, &rec.OrgID, &rec.DomainID, &rec.DomainName, &rec.Email, &rec.Hash, &rec.Status, &rec.Locale, &rec.Theme, &rec.Role, &rec.DisplayName, &rec.MustChangePassword)
		return rec, false, err
	}

	candidates, err := m.queryBareLoginCandidates(ctx, ident)
	if err != nil {
		return empty, false, err
	}

	return disambiguateBareCandidates(candidates, requestHost, plane, verifyFn)
}

func (m *Manager) queryBareLoginCandidates(ctx context.Context, localPart string) ([]LoginAccountRecord, error) {
	rows, err := m.DB.Query(ctx,
		loginAccountBaseSelect+` WHERE LOWER(a.local_part) = ? AND a.deleted_at IS NULL ORDER BY a.created_at ASC, d.domain_name ASC LIMIT ?`,
		localPart, maxGlobalBareLoginQueryRows,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	candidates := make([]LoginAccountRecord, 0, 4)
	for rows.Next() {
		var rec LoginAccountRecord
		if sErr := rows.Scan(&rec.ID, &rec.OrgID, &rec.DomainID, &rec.DomainName, &rec.Email, &rec.Hash, &rec.Status, &rec.Locale, &rec.Theme, &rec.Role, &rec.DisplayName, &rec.MustChangePassword); sErr != nil {
			return nil, sErr
		}
		candidates = append(candidates, rec)
	}
	if rErr := rows.Err(); rErr != nil {
		return nil, rErr
	}
	return candidates, nil
}

func disambiguateBareCandidates(
	candidates []LoginAccountRecord,
	requestHost string,
	plane string,
	verifyFn func(cand LoginAccountRecord) bool,
) (LoginAccountRecord, bool, error) {
	var empty LoginAccountRecord
	switch len(candidates) {
	case 0:
		return empty, false, sql.ErrNoRows
	case 1:
		return candidates[0], false, nil
	}

	reqHost := NormalizeRequestHost(requestHost)
	if reqHost != "" {
		var hostMatches []LoginAccountRecord
		for _, c := range candidates {
			if matchCandidateDomain(reqHost, c.DomainName) {
				hostMatches = append(hostMatches, c)
			}
		}
		if len(hostMatches) == 1 {
			return hostMatches[0], false, nil
		}
	}

	var active []LoginAccountRecord
	for _, c := range candidates {
		if c.Status == "active" {
			active = append(active, c)
		}
	}
	if len(active) == 1 {
		return active[0], false, nil
	}
	if len(active) == 0 || verifyFn == nil {
		return empty, false, sql.ErrNoRows
	}

	if plane == "admin" {
		return disambiguateBareAdminCandidates(active, verifyFn)
	}
	return pickUniqueVerifiedCandidate(active, maxGlobalBareLoginCandidates, verifyFn)
}

func disambiguateBareAdminCandidates(active []LoginAccountRecord, verifyFn func(LoginAccountRecord) bool) (LoginAccountRecord, bool, error) {
	var admins, users []LoginAccountRecord
	for _, c := range active {
		if c.Role == core.RoleUser {
			users = append(users, c)
		} else {
			admins = append(admins, c)
		}
	}
	if len(admins) > 0 {
		matched, verified, err := pickUniqueVerifiedCandidate(admins, maxGlobalBareLoginCandidates, verifyFn)
		if err == nil {
			return matched, verified, nil
		}
		if len(admins) >= maxGlobalBareLoginCandidates {
			return LoginAccountRecord{}, false, sql.ErrNoRows
		}
	}
	remainingBudget := maxGlobalBareLoginCandidates - min(len(admins), maxGlobalBareLoginCandidates)
	if remainingBudget <= 0 || len(users) == 0 {
		return LoginAccountRecord{}, false, sql.ErrNoRows
	}
	// Preserve admin-plane 403 error reporting when a bare non-admin user authenticates accurately.
	return pickUniqueVerifiedCandidate(users, remainingBudget, verifyFn)
}

func pickUniqueVerifiedCandidate(candidates []LoginAccountRecord, budget int, verifyFn func(LoginAccountRecord) bool) (LoginAccountRecord, bool, error) {
	var empty LoginAccountRecord
	limit := min(len(candidates), budget)
	var matched []LoginAccountRecord
	for i := range limit {
		if verifyFn(candidates[i]) {
			matched = append(matched, candidates[i])
			if len(matched) > 1 {
				return empty, false, sql.ErrNoRows
			}
		}
	}
	if len(matched) != 1 {
		return empty, false, sql.ErrNoRows
	}
	return matched[0], true, nil
}

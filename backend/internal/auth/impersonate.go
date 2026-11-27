/*
 * impersonate.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package auth

import (
	"context"
	"fmt"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
)

// ImpersonateAccount issues a short-lived auditable session on targetAccountID for an authorized admin.
func (m *Manager) ImpersonateAccount(ctx context.Context, admin core.ActorIdentity, targetAccountID, reason, ipAddr, ua string) (string, *Session, error) {
	var targetOrg, targetDomain, targetEmail, targetRole string
	err := m.DB.QueryRow(ctx,
		`SELECT org_id, domain_id, email, role FROM accounts WHERE id = ? AND deleted_at IS NULL`,
		targetAccountID,
	).Scan(&targetOrg, &targetDomain, &targetEmail, &targetRole)
	if err != nil {
		return "", nil, fmt.Errorf("target account not found: %w", err)
	}

	if targetRole == core.RoleGlobalAdmin && !admin.IsGlobalAdmin() {
		return "", nil, fmt.Errorf("security violation: cannot impersonate global_admin")
	}
	if !admin.CanWriteDomain(targetOrg, targetDomain) {
		return "", nil, fmt.Errorf("forbidden: admin %s lacks delegation over target domain", admin.Email)
	}

	tok, sess, err := m.CreateSession(ctx, targetAccountID, admin.AccountID, ipAddr, ua, 1*time.Hour)
	if err != nil {
		return "", nil, err
	}
	_, _ = m.Repo.AppendAuditLog(ctx, core.AuditEventInput{
		ActorID: admin.AccountID, ActorEmail: admin.Email, Action: "admin.impersonate",
		ResourceType: "account", ResourceID: targetAccountID, IPAddress: ipAddr,
		Detail: map[string]string{
			"target_email": targetEmail,
			"reason":       reason,
		},
	})
	return tok, sess, nil
}

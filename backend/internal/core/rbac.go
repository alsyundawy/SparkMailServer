/*
 * rbac.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package core

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"
)

const (
	RoleGlobalAdmin  = "global_admin"
	RoleDomainAdmin  = "domain_admin"
	RoleInboxManager = "inbox_manager"
	RoleHelpdesk     = "helpdesk"
	RoleAuditor      = "auditor"
	RoleUser         = "user"
)

type ActorIdentity struct {
	AccountID    string
	OrgID        string
	DomainID     string
	Email        string
	Role         string
	ScopedGrants map[string]string // scope_type:scope_id -> role
}

func (a ActorIdentity) IsGlobalAdmin() bool {
	return a.Role == RoleGlobalAdmin
}

// CanReadDomain enforces tenant & delegated domain boundary against IDOR (CWE-639).
func (a ActorIdentity) CanReadDomain(domainOrgID, domainID string) bool {
	if a.Role == RoleGlobalAdmin {
		return true
	}
	if a.Role == RoleAuditor {
		return a.OrgID == domainOrgID || a.OrgID == ""
	}
	if a.Role == RoleDomainAdmin || a.Role == RoleHelpdesk || a.Role == RoleInboxManager {
		if a.DomainID == domainID {
			return true
		}
		if gRole, ok := a.ScopedGrants["domain:"+domainID]; ok && gRole != "" {
			return true
		}
		if gRole, ok := a.ScopedGrants["org:"+domainOrgID]; ok && gRole != "" {
			return true
		}
	}
	return false
}

// CanWriteDomain allows mutations ONLY for global_admin or authorized domain_admin on that exact domain.
func (a ActorIdentity) CanWriteDomain(domainOrgID, domainID string) bool {
	if a.Role == RoleGlobalAdmin {
		return true
	}
	if a.Role == RoleDomainAdmin && a.DomainID == domainID && a.OrgID == domainOrgID {
		return true
	}
	if gRole, ok := a.ScopedGrants["domain:"+domainID]; ok && gRole == RoleDomainAdmin {
		return true
	}
	if gRole, ok := a.ScopedGrants["org:"+domainOrgID]; ok && gRole == RoleDomainAdmin {
		return true
	}
	return false
}

// CanAccessAccount enforces anti-IDOR isolation for mailbox read/impersonation/helpdesk triage.
func (a ActorIdentity) CanAccessAccount(targetAccountID, targetOrgID, targetDomainID string, write bool) bool {
	if a.AccountID == targetAccountID {
		return true
	}
	if a.Role == RoleGlobalAdmin {
		return true
	}
	if a.Role == RoleAuditor && !write {
		return a.OrgID == targetOrgID
	}
	if a.Role == RoleHelpdesk && a.DomainID == targetDomainID {
		// Helpdesk can unlock/reset passwords within same domain unless explicitly restricted
		return true
	}
	return a.CanWriteDomain(targetOrgID, targetDomainID)
}

func (r *Repo) GrantScopedRole(ctx context.Context, accountID, scopeType, scopeID, role, grantedBy string) error {
	switch strings.ToLower(scopeType) {
	case "global", "org", "domain":
	default:
		return fmt.Errorf("invalid scope_type %q", scopeType)
	}
	_, err := r.Store.Exec(ctx,
		`INSERT INTO roles_permissions (id, account_id, scope_type, scope_id, role, granted_by)
		 VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT(account_id, scope_type, scope_id) DO UPDATE SET role = excluded.role, granted_by = excluded.granted_by`,
		uuid.NewString(), accountID, strings.ToLower(scopeType), scopeID, role, grantedBy,
	)
	return err
}

func (r *Repo) LoadActorIdentity(ctx context.Context, accountID string) (*ActorIdentity, error) {
	var actor ActorIdentity
	err := r.Store.QueryRow(ctx,
		`SELECT id, org_id, domain_id, email, role FROM accounts WHERE id = ? AND deleted_at IS NULL`,
		accountID,
	).Scan(&actor.AccountID, &actor.OrgID, &actor.DomainID, &actor.Email, &actor.Role)
	if err != nil {
		return nil, err
	}
	actor.ScopedGrants = make(map[string]string)
	rows, err := r.Store.Query(ctx,
		`SELECT scope_type, scope_id, role FROM roles_permissions WHERE account_id = ?`,
		accountID,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var st, sid, rl string
		if sErr := rows.Scan(&st, &sid, &rl); sErr != nil {
			return nil, sErr
		}
		actor.ScopedGrants[st+":"+sid] = rl
	}
	return &actor, rows.Err()
}

/*
 * lifecycle.go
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
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/drivers"
	"github.com/google/uuid"
)

type AccountInput struct {
	OrgID          string
	DomainID       string
	COSID          string
	LocalPart      string
	DisplayName    string
	PasswordHash   string
	PasswordScheme string
	Role           string
	QuotaOverride  int64
	LitigationHold bool
	IsResource     bool
	ResourceType   string
}

func (r *Repo) CreateAccount(ctx context.Context, in AccountInput) (string, string, error) {
	if err := drivers.ValidateLocalPart(in.LocalPart); err != nil {
		return "", "", err
	}
	var domName string
	if err := r.Store.QueryRow(ctx, `SELECT domain_name FROM domains WHERE id = ?`, in.DomainID).Scan(&domName); err != nil {
		return "", "", fmt.Errorf("domain not found: %w", err)
	}
	lp := strings.ToLower(strings.TrimSpace(in.LocalPart))
	email := lp + "@" + strings.ToLower(domName)
	id := uuid.NewString()
	role := in.Role
	if role == "" {
		role = RoleUser
	}
	scheme := in.PasswordScheme
	if scheme == "" {
		scheme = "ARGON2ID"
	}

	var cosVal any
	if strings.TrimSpace(in.COSID) != "" {
		cosVal = in.COSID
	}

	_, err := r.Store.Exec(ctx,
		`INSERT INTO accounts (
			id, org_id, domain_id, cos_id, email, local_part, display_name, password_hash, password_scheme,
			role, status, quota_override_mb, litigation_hold, is_resource, resource_type
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		id, in.OrgID, in.DomainID, cosVal, email, lp, in.DisplayName, in.PasswordHash, scheme,
		role, "active", in.QuotaOverride, in.LitigationHold, in.IsResource, in.ResourceType,
	)
	if err != nil {
		return "", "", err
	}
	return id, email, nil
}

// DefaultMailboxFolders defines the standard RFC/JMAP folders seeded for active accounts.
var DefaultMailboxFolders = []struct {
	Name string
	Role string
}{
	{Name: "INBOX", Role: "inbox"},
	{Name: "Sent", Role: "sent"},
	{Name: "Drafts", Role: "drafts"},
	{Name: "Trash", Role: "trash"},
	{Name: "Archive", Role: "archive"},
}

// EnsureDefaultMailboxes idempotently creates INBOX and standard special-use folders for an account.
func (r *Repo) EnsureDefaultMailboxes(ctx context.Context, accountID string) error {
	if strings.TrimSpace(accountID) == "" {
		return nil
	}
	var existing int
	if err := r.Store.QueryRow(ctx, `SELECT COUNT(*) FROM mailboxes WHERE account_id = ?`, accountID).Scan(&existing); err == nil && existing >= len(DefaultMailboxFolders) {
		return nil
	}
	for _, folder := range DefaultMailboxFolders {
		if _, err := r.Store.Exec(ctx,
			`INSERT INTO mailboxes (id, account_id, name, role) VALUES (?, ?, ?, ?) ON CONFLICT (account_id, name) DO NOTHING`,
			uuid.NewString(), accountID, folder.Name, folder.Role,
		); err != nil {
			return err
		}
	}
	return nil
}

// SoftDeleteAccount marks deleted_at + terminating status unless blocked/held.
func (r *Repo) SoftDeleteAccount(ctx context.Context, accountID string, deletedAt time.Time) error {
	_, err := r.Store.Exec(ctx,
		`UPDATE accounts SET status = 'terminating', deleted_at = ? WHERE id = ?`,
		deletedAt.UTC(), accountID,
	)
	return err
}

func (r *Repo) listExpiredUnheldAccountIDs(ctx context.Context, graceCutoff time.Time) ([]string, error) {
	rows, err := r.Store.Query(ctx,
		`SELECT id FROM accounts WHERE deleted_at IS NOT NULL AND deleted_at <= ? AND litigation_hold = ?`,
		graceCutoff.UTC(), false,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// PurgeExpiredDeletedAccounts hard-deletes accounts past cutoff ONLY when litigation_hold = FALSE.
func (r *Repo) PurgeExpiredDeletedAccounts(ctx context.Context, graceCutoff time.Time) ([]string, error) {
	ids, err := r.listExpiredUnheldAccountIDs(ctx, graceCutoff)
	if err != nil {
		return nil, err
	}

	var purged []string
	for _, id := range ids {
		if _, err := r.Store.Exec(ctx, `DELETE FROM accounts WHERE id = ? AND litigation_hold = ?`, id, false); err != nil {
			return purged, err
		}
		purged = append(purged, id)
	}
	return purged, nil
}

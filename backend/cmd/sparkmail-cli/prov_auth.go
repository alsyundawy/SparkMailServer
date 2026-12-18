/*
 * prov_auth.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	"mail-hostname/backend/internal/agent/drivers"
	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/core"
)

func runProvCreateUserCLI(ctx context.Context, repo *core.Repo, args []string, stdout io.Writer) error {
	return createUserWithMapPaths(ctx, repo, args, drivers.DefaultMailMapPaths(), stdout)
}

func runProvSetPasswordCLI(ctx context.Context, repo *core.Repo, args []string, stdout io.Writer) error {
	return setPasswordWithMapPaths(ctx, repo, args, drivers.DefaultMailMapPaths(), stdout)
}

func shouldAutoSyncMaps(paths drivers.MailMapPaths) bool {
	return paths.DovecotUsersFile != drivers.DefaultMailMapPaths().DovecotUsersFile || os.Geteuid() == 0
}

func isValidRoleForCLI(role string) bool {
	switch role {
	case core.RoleGlobalAdmin, core.RoleDomainAdmin, core.RoleInboxManager, core.RoleHelpdesk, core.RoleAuditor, core.RoleUser:
		return true
	default:
		return false
	}
}

func createUserWithMapPaths(ctx context.Context, repo *core.Repo, args []string, paths drivers.MailMapPaths, stdout io.Writer) error {
	if len(args) < 2 {
		return errors.New("usage: prov create-user <domain> <local_part|email> [role] [password]")
	}
	domName := strings.ToLower(strings.TrimSpace(args[0]))
	dom, err := repo.GetDomainByName(ctx, domName)
	if err != nil {
		return fmt.Errorf("domain %q lookup failed: %w", domName, err)
	}

	ident := strings.ToLower(strings.TrimSpace(args[1]))
	lp := ident
	if atIdx := strings.Index(ident, "@"); atIdx >= 0 {
		if ident[atIdx+1:] != domName {
			return fmt.Errorf("email domain %q does not match requested domain %q", ident[atIdx+1:], domName)
		}
		lp = ident[:atIdx]
	}

	role := core.RoleUser
	if len(args) >= 3 && strings.TrimSpace(args[2]) != "" {
		role = strings.ToLower(strings.TrimSpace(args[2]))
	}
	if !isValidRoleForCLI(role) {
		return fmt.Errorf("invalid role %q", role)
	}

	var password string
	generated := false
	if len(args) >= 4 && args[3] != "" {
		password = args[3]
	} else {
		buf := make([]byte, 18)
		if _, rErr := rand.Read(buf); rErr != nil {
			return rErr
		}
		password = base64.RawURLEncoding.EncodeToString(buf)
		generated = true
	}
	hash, err := auth.HashPasswordDovecot(password)
	if err != nil {
		return err
	}

	accID, email, err := repo.CreateAccount(ctx, core.AccountInput{
		OrgID:        dom.OrgID,
		DomainID:     dom.ID,
		LocalPart:    lp,
		DisplayName:  lp,
		PasswordHash: hash,
		Role:         role,
	})
	if err != nil {
		return err
	}
	_ = repo.EnsureDefaultMailboxes(ctx, accID)

	mapsSynced := false
	if shouldAutoSyncMaps(paths) {
		if _, sErr := syncRepoMapsToHost(ctx, repo, paths); sErr != nil {
			return sErr
		}
		mapsSynced = true
	}

	out := map[string]any{
		"account_id":  accID,
		"email":       email,
		"role":        role,
		"maps_synced": mapsSynced,
	}
	if generated {
		out["temporary_password"] = password
	}
	return json.NewEncoder(stdout).Encode(out)
}

func resolveSingleAccountForCLI(ctx context.Context, repo *core.Repo, rawIdent string) (id string, email string, err error) {
	ident := strings.ToLower(strings.TrimSpace(rawIdent))
	if ident == "" {
		return "", "", errors.New("account email or username is required")
	}
	if strings.Contains(ident, "@") {
		if qErr := repo.Store.QueryRow(ctx,
			`SELECT id, email FROM accounts WHERE LOWER(email) = ? AND deleted_at IS NULL`,
			ident,
		).Scan(&id, &email); qErr != nil {
			return "", "", fmt.Errorf("account %q not found: %w", ident, qErr)
		}
		return id, email, nil
	}

	rows, qErr := repo.Store.Query(ctx,
		`SELECT id, email FROM accounts WHERE LOWER(local_part) = ? AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 2`,
		ident,
	)
	if qErr != nil {
		return "", "", qErr
	}
	defer func() { _ = rows.Close() }()

	count := 0
	for rows.Next() {
		count++
		if count > 1 {
			return "", "", fmt.Errorf("bare username %q matches multiple domains; specify full email", ident)
		}
		if sErr := rows.Scan(&id, &email); sErr != nil {
			return "", "", sErr
		}
	}
	if rErr := rows.Err(); rErr != nil {
		return "", "", rErr
	}
	if count == 0 {
		return "", "", fmt.Errorf("account %q not found", ident)
	}
	return id, email, nil
}

func setPasswordWithMapPaths(ctx context.Context, repo *core.Repo, args []string, paths drivers.MailMapPaths, stdout io.Writer) error {
	if len(args) < 2 {
		return errors.New("usage: prov set-password <email|username> <new-password>")
	}
	hash, err := auth.HashPasswordDovecot(args[1])
	if err != nil {
		return err
	}
	accID, email, err := resolveSingleAccountForCLI(ctx, repo, args[0])
	if err != nil {
		return err
	}
	if _, err := repo.Store.Exec(ctx,
		`UPDATE accounts SET password_hash = ?, must_change_password = FALSE, password_changed_at = ? WHERE id = ? AND deleted_at IS NULL`,
		hash, time.Now().UTC(), accID,
	); err != nil {
		return err
	}

	mapsSynced := false
	if shouldAutoSyncMaps(paths) {
		if _, sErr := syncRepoMapsToHost(ctx, repo, paths); sErr != nil {
			return sErr
		}
		mapsSynced = true
	}

	return json.NewEncoder(stdout).Encode(map[string]any{
		"account_id":           accID,
		"email":                email,
		"password_updated":     true,
		"must_change_password": false,
		"maps_synced":          mapsSynced,
	})
}

/*
 * dynamic_dl.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package core

import (
	"context"
	"strings"
)

// DynamicDLFilter evaluates dynamic DL membership predicates strictly excluding resource accounts.
type DynamicDLFilter struct {
	DomainID string `json:"domain_id,omitempty"`
	Role     string `json:"role,omitempty"`
	COSID    string `json:"cos_id,omitempty"`
}

// EvaluateDynamicDL expands active non-deleted mailbox accounts matching predicates while excluding resource rooms/equipment.
func (r *Repo) EvaluateDynamicDL(ctx context.Context, filter DynamicDLFilter) ([]string, error) {
	var clauses []string
	var args []any

	clauses = append(clauses, "status = ?")
	args = append(args, "active")

	// Never expand resource mailboxes (conference rooms / projectors) into distribution lists
	clauses = append(clauses, "is_resource = ?")
	args = append(args, false)

	clauses = append(clauses, "deleted_at IS NULL")

	if filter.DomainID != "" {
		clauses = append(clauses, "domain_id = ?")
		args = append(args, filter.DomainID)
	}
	if filter.Role != "" {
		clauses = append(clauses, "role = ?")
		args = append(args, filter.Role)
	}
	if filter.COSID != "" {
		clauses = append(clauses, "cos_id = ?")
		args = append(args, filter.COSID)
	}

	query := "SELECT email FROM accounts WHERE " + strings.Join(clauses, " AND ") + " ORDER BY email ASC"
	rows, err := r.Store.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var recipients []string
	for rows.Next() {
		var email string
		if err := rows.Scan(&email); err != nil {
			return nil, err
		}
		recipients = append(recipients, email)
	}
	return recipients, rows.Err()
}

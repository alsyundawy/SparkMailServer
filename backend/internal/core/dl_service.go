/*
 * dl_service.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package core

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/mail"
	"strings"

	"github.com/google/uuid"
)

type DistributionList struct {
	ID             string           `json:"id"`
	DomainID       string           `json:"domain_id"`
	Address        string           `json:"address"`
	DisplayName    string           `json:"display_name"`
	DLType         string           `json:"dl_type"`
	DynamicFilter  DynamicDLFilter  `json:"dynamic_filter"`
	ModerationMode string           `json:"moderation_mode"`
	SendAsAllowed  bool             `json:"send_as_allowed"`
	Active         bool             `json:"active"`
	Members        []DLMemberRecord `json:"members,omitempty"`
}

type DLMemberRecord struct {
	ID          string `json:"id"`
	DLID        string `json:"dl_id"`
	MemberEmail string `json:"member_email"`
	MemberRole  string `json:"member_role"`
}

func (r *Repo) CreateDistributionList(ctx context.Context, dl DistributionList, unsubSecret string) (*DistributionList, error) {
	parsed, err := mail.ParseAddress(strings.TrimSpace(dl.Address))
	if err != nil {
		return nil, fmt.Errorf("invalid DL address %q", dl.Address)
	}
	dl.Address = strings.ToLower(parsed.Address)
	if dl.ID == "" {
		dl.ID = uuid.NewString()
	}
	if dl.DLType == "" {
		dl.DLType = "static"
	}
	if dl.ModerationMode == "" {
		dl.ModerationMode = "none"
	}
	filterJSON, err := json.Marshal(dl.DynamicFilter)
	if err != nil {
		return nil, err
	}
	unsubHash := ""
	if unsubSecret != "" {
		sum := sha256.Sum256([]byte(unsubSecret))
		unsubHash = hex.EncodeToString(sum[:])
	}

	_, err = r.Store.Exec(ctx,
		`INSERT INTO distribution_lists (
			id, domain_id, address, display_name, dl_type, dynamic_filter_json, moderation_mode, send_as_allowed, unsubscribe_token_hash, active
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		dl.ID, dl.DomainID, dl.Address, dl.DisplayName, dl.DLType, string(filterJSON), dl.ModerationMode, dl.SendAsAllowed, unsubHash, dl.Active,
	)
	if err != nil {
		return nil, err
	}
	return &dl, nil
}

func (r *Repo) AddDistributionListMember(ctx context.Context, dlID, memberEmail, role string) error {
	parsed, err := mail.ParseAddress(strings.TrimSpace(memberEmail))
	if err != nil {
		return fmt.Errorf("invalid member email %q", memberEmail)
	}
	if role == "" {
		role = "member"
	}
	_, err = r.Store.Exec(ctx,
		`INSERT INTO distribution_list_members (id, dl_id, member_email, member_role)
		 VALUES (?, ?, ?, ?)
		 ON CONFLICT(dl_id, member_email) DO UPDATE SET member_role = excluded.member_role`,
		uuid.NewString(), dlID, strings.ToLower(parsed.Address), role,
	)
	return err
}

func (r *Repo) ExpandDistributionListRecipients(ctx context.Context, dlID string) ([]string, error) {
	var dlType, filterJSON string
	var domainID string
	err := r.Store.QueryRow(ctx,
		`SELECT domain_id, dl_type, dynamic_filter_json FROM distribution_lists WHERE id = ? AND active = ?`,
		dlID, true,
	).Scan(&domainID, &dlType, &filterJSON)
	if err != nil {
		return nil, err
	}

	if dlType == "dynamic" {
		var f DynamicDLFilter
		_ = json.Unmarshal([]byte(filterJSON), &f)
		if f.DomainID == "" {
			f.DomainID = domainID
		}
		return r.EvaluateDynamicDL(ctx, f)
	}

	rows, err := r.Store.Query(ctx,
		`SELECT member_email FROM distribution_list_members WHERE dl_id = ? ORDER BY member_email ASC`,
		dlID,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var out []string
	for rows.Next() {
		var e string
		if sErr := rows.Scan(&e); sErr != nil {
			return nil, sErr
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

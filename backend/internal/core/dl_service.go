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
	"errors"
	"fmt"
	"net/mail"
	"strings"

	"github.com/google/uuid"
)

type DistributionList struct {
	ID                   string           `json:"id"`
	DomainID             string           `json:"domain_id"`
	Address              string           `json:"address"`
	DisplayName          string           `json:"display_name"`
	DLType               string           `json:"dl_type"`
	DynamicFilter        DynamicDLFilter  `json:"dynamic_filter"`
	ModerationMode       string           `json:"moderation_mode"`
	SendAsAllowed        bool             `json:"send_as_allowed"`
	Active               bool             `json:"active"`
	Description          string           `json:"description"`
	ReplyToMode          string           `json:"reply_to_mode"`
	ReplyToAddress       string           `json:"reply_to_address"`
	HideFromGAL          bool             `json:"hide_from_gal"`
	AllowExternalSenders bool             `json:"allow_external_senders"`
	MaxMsgKB             int              `json:"max_msg_kb"`
	Members              []DLMemberRecord `json:"members,omitempty"`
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
	if dl.ReplyToMode == "" {
		dl.ReplyToMode = "list"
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
			id, domain_id, address, display_name, dl_type, dynamic_filter_json, moderation_mode, send_as_allowed, unsubscribe_token_hash, active,
			description, reply_to_mode, reply_to_address, hide_from_gal, allow_external_senders, max_msg_kb
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		dl.ID, dl.DomainID, dl.Address, dl.DisplayName, dl.DLType, string(filterJSON), dl.ModerationMode, dl.SendAsAllowed, unsubHash, dl.Active,
		dl.Description, dl.ReplyToMode, dl.ReplyToAddress, dl.HideFromGAL, dl.AllowExternalSenders, dl.MaxMsgKB,
	)
	if err != nil {
		return nil, err
	}
	return &dl, nil
}

func (r *Repo) UpdateDistributionList(ctx context.Context, dl DistributionList) (*DistributionList, error) {
	if strings.TrimSpace(dl.ID) == "" {
		return nil, errors.New("DL ID is required for update")
	}
	if dl.ModerationMode == "" {
		dl.ModerationMode = "none"
	}
	if dl.ReplyToMode == "" {
		dl.ReplyToMode = "list"
	}
	filterJSON, err := json.Marshal(dl.DynamicFilter)
	if err != nil {
		return nil, err
	}

	_, err = r.Store.Exec(ctx,
		`UPDATE distribution_lists SET
			display_name = ?, dl_type = ?, dynamic_filter_json = ?, moderation_mode = ?, send_as_allowed = ?, active = ?,
			description = ?, reply_to_mode = ?, reply_to_address = ?, hide_from_gal = ?, allow_external_senders = ?, max_msg_kb = ?
		 WHERE id = ?`,
		dl.DisplayName, dl.DLType, string(filterJSON), dl.ModerationMode, dl.SendAsAllowed, dl.Active,
		dl.Description, dl.ReplyToMode, dl.ReplyToAddress, dl.HideFromGAL, dl.AllowExternalSenders, dl.MaxMsgKB,
		dl.ID,
	)
	if err != nil {
		return nil, err
	}
	return &dl, nil
}

func (r *Repo) DeleteDistributionList(ctx context.Context, id string) error {
	_, _ = r.Store.Exec(ctx, `DELETE FROM distribution_list_members WHERE dl_id = ?`, id)
	_, err := r.Store.Exec(ctx, `DELETE FROM distribution_lists WHERE id = ?`, id)
	return err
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

func (r *Repo) RemoveDistributionListMember(ctx context.Context, dlID, memberEmail string) error {
	clean := strings.ToLower(strings.TrimSpace(memberEmail))
	_, err := r.Store.Exec(ctx, `DELETE FROM distribution_list_members WHERE dl_id = ? AND (member_email = ? OR id = ?)`, dlID, clean, clean)
	return err
}

func (r *Repo) ListDistributionListMembers(ctx context.Context, dlID string) ([]DLMemberRecord, error) {
	rows, err := r.Store.Query(ctx,
		`SELECT id, dl_id, member_email, member_role FROM distribution_list_members WHERE dl_id = ? ORDER BY member_email ASC`,
		dlID,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var members []DLMemberRecord
	for rows.Next() {
		var m DLMemberRecord
		if err := rows.Scan(&m.ID, &m.DLID, &m.MemberEmail, &m.MemberRole); err != nil {
			return nil, err
		}
		members = append(members, m)
	}
	return members, rows.Err()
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

	var recips []string
	for rows.Next() {
		var em string
		if err := rows.Scan(&em); err == nil {
			recips = append(recips, em)
		}
	}
	return recips, rows.Err()
}

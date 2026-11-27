/*
 * cos_service.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package core

import (
	"context"
	"database/sql"
	"fmt"
	"strings"

	"github.com/google/uuid"
)

type COSProfile struct {
	ID            string `json:"id"`
	OrgID         string `json:"org_id"`
	Name          string `json:"name"`
	QuotaMB       int64  `json:"quota_mb"`
	MaxSendHour   int    `json:"max_send_hour"`
	MaxMsgBytes   int64  `json:"max_msg_bytes"`
	RetentionDays int    `json:"retention_days"`
	IMAPEnabled   bool   `json:"imap_enabled"`
	POP3Enabled   bool   `json:"pop3_enabled"`
	JMAPEnabled   bool   `json:"jmap_enabled"`
	DAVEnabled    bool   `json:"dav_enabled"`
	EASEnabled    bool   `json:"eas_enabled"`
	SieveEnabled  bool   `json:"sieve_enabled"`
	SMIMEEnabled  bool   `json:"smime_enabled"`
	IsDefault     bool   `json:"is_default"`
}

type EffectiveMailboxPolicy struct {
	AccountID     string `json:"account_id"`
	Email         string `json:"email"`
	COSID         string `json:"cos_id"`
	COSName       string `json:"cos_name"`
	QuotaMB       int64  `json:"quota_mb"`
	MaxSendHour   int    `json:"max_send_hour"`
	MaxMsgBytes   int64  `json:"max_msg_bytes"`
	RetentionDays int    `json:"retention_days"`
	IMAPEnabled   bool   `json:"imap_enabled"`
	POP3Enabled   bool   `json:"pop3_enabled"`
	JMAPEnabled   bool   `json:"jmap_enabled"`
	DAVEnabled    bool   `json:"dav_enabled"`
	EASEnabled    bool   `json:"eas_enabled"`
	SieveEnabled  bool   `json:"sieve_enabled"`
	SMIMEEnabled  bool   `json:"smime_enabled"`
}

func (r *Repo) CreateCOSProfile(ctx context.Context, profile COSProfile) (*COSProfile, error) {
	if strings.TrimSpace(profile.Name) == "" || strings.TrimSpace(profile.OrgID) == "" {
		return nil, fmt.Errorf("COS name and org_id are required")
	}
	if profile.ID == "" {
		profile.ID = uuid.NewString()
	}
	if profile.QuotaMB <= 0 {
		profile.QuotaMB = 5120
	}
	if profile.MaxSendHour <= 0 {
		profile.MaxSendHour = 250
	}
	if profile.MaxMsgBytes <= 0 {
		profile.MaxMsgBytes = 26214400
	}
	_, err := r.Store.Exec(ctx,
		`INSERT INTO classes_of_service (
			id, org_id, name, quota_mb, max_send_hour, max_msg_bytes, retention_days,
			imap_enabled, pop3_enabled, jmap_enabled, dav_enabled, eas_enabled, sieve_enabled, smime_enabled, is_default
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		profile.ID, profile.OrgID, profile.Name, profile.QuotaMB, profile.MaxSendHour, profile.MaxMsgBytes, profile.RetentionDays,
		profile.IMAPEnabled, profile.POP3Enabled, profile.JMAPEnabled, profile.DAVEnabled, profile.EASEnabled, profile.SieveEnabled, profile.SMIMEEnabled, profile.IsDefault,
	)
	if err != nil {
		return nil, err
	}
	return &profile, nil
}

// ResolveEffectiveMailboxPolicy resolves per-account quota overrides on top of assigned/default COS package.
func (r *Repo) ResolveEffectiveMailboxPolicy(ctx context.Context, accountID string) (*EffectiveMailboxPolicy, error) {
	var out EffectiveMailboxPolicy
	var quotaOverride int64
	var cosID sql.NullString
	var orgID string

	err := r.Store.QueryRow(ctx,
		`SELECT id, org_id, email, cos_id, quota_override_mb FROM accounts WHERE id = ?`,
		accountID,
	).Scan(&out.AccountID, &orgID, &out.Email, &cosID, &quotaOverride)
	if err != nil {
		return nil, err
	}

	var cos COSProfile
	if cosID.Valid && cosID.String != "" {
		err = r.Store.QueryRow(ctx,
			`SELECT id, org_id, name, quota_mb, max_send_hour, max_msg_bytes, retention_days,
			        imap_enabled, pop3_enabled, jmap_enabled, dav_enabled, eas_enabled, sieve_enabled, smime_enabled, is_default
			 FROM classes_of_service WHERE id = ?`,
			cosID.String,
		).Scan(&cos.ID, &cos.OrgID, &cos.Name, &cos.QuotaMB, &cos.MaxSendHour, &cos.MaxMsgBytes, &cos.RetentionDays,
			&cos.IMAPEnabled, &cos.POP3Enabled, &cos.JMAPEnabled, &cos.DAVEnabled, &cos.EASEnabled, &cos.SieveEnabled, &cos.SMIMEEnabled, &cos.IsDefault)
	} else {
		err = r.Store.QueryRow(ctx,
			`SELECT id, org_id, name, quota_mb, max_send_hour, max_msg_bytes, retention_days,
			        imap_enabled, pop3_enabled, jmap_enabled, dav_enabled, eas_enabled, sieve_enabled, smime_enabled, is_default
			 FROM classes_of_service WHERE org_id = ? AND is_default = ? LIMIT 1`,
			orgID, true,
		).Scan(&cos.ID, &cos.OrgID, &cos.Name, &cos.QuotaMB, &cos.MaxSendHour, &cos.MaxMsgBytes, &cos.RetentionDays,
			&cos.IMAPEnabled, &cos.POP3Enabled, &cos.JMAPEnabled, &cos.DAVEnabled, &cos.EASEnabled, &cos.SieveEnabled, &cos.SMIMEEnabled, &cos.IsDefault)
	}

	if err == nil {
		out.COSID = cos.ID
		out.COSName = cos.Name
		out.QuotaMB = cos.QuotaMB
		out.MaxSendHour = cos.MaxSendHour
		out.MaxMsgBytes = cos.MaxMsgBytes
		out.RetentionDays = cos.RetentionDays
		out.IMAPEnabled = cos.IMAPEnabled
		out.POP3Enabled = cos.POP3Enabled
		out.JMAPEnabled = cos.JMAPEnabled
		out.DAVEnabled = cos.DAVEnabled
		out.EASEnabled = cos.EASEnabled
		out.SieveEnabled = cos.SieveEnabled
		out.SMIMEEnabled = cos.SMIMEEnabled
	} else {
		out.QuotaMB = 5120
		out.MaxSendHour = 250
		out.MaxMsgBytes = 26214400
		out.IMAPEnabled = true
		out.JMAPEnabled = true
		out.DAVEnabled = true
		out.EASEnabled = true
		out.SieveEnabled = true
		out.SMIMEEnabled = true
	}

	if quotaOverride > 0 {
		out.QuotaMB = quotaOverride
	}
	return &out, nil
}

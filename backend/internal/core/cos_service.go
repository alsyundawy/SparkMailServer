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
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
)

type COSProfile struct {
	ID                    string `json:"id"`
	OrgID                 string `json:"org_id"`
	Name                  string `json:"name"`
	QuotaMB               int64  `json:"quota_mb"`
	MaxSendHour           int    `json:"max_send_hour"`
	MaxMsgBytes           int64  `json:"max_msg_bytes"`
	RetentionDays         int    `json:"retention_days"`
	IMAPEnabled           bool   `json:"imap_enabled"`
	POP3Enabled           bool   `json:"pop3_enabled"`
	JMAPEnabled           bool   `json:"jmap_enabled"`
	DAVEnabled            bool   `json:"dav_enabled"`
	EASEnabled            bool   `json:"eas_enabled"`
	SieveEnabled          bool   `json:"sieve_enabled"`
	SMIMEEnabled          bool   `json:"smime_enabled"`
	IsDefault             bool   `json:"is_default"`
	ThemeDefault          string `json:"theme_default"`
	LocaleDefault         string `json:"locale_default"`
	PollingIntervalSec    int    `json:"polling_interval_sec"`
	SessionTimeoutMin     int    `json:"session_timeout_min"`
	PasswordMinLength     int    `json:"password_min_length"`
	PasswordMaxAgeDays    int    `json:"password_max_age_days"`
	MFARequired           bool   `json:"mfa_required"`
	ContactsEnabled       bool   `json:"contacts_enabled"`
	CalendarEnabled       bool   `json:"calendar_enabled"`
	TasksEnabled          bool   `json:"tasks_enabled"`
	BriefcaseEnabled      bool   `json:"briefcase_enabled"`
	NotesEnabled          bool   `json:"notes_enabled"`
	BlockedExtensionsJSON string `json:"blocked_extensions_json"`
	MaxRecipientsPerMsg   int    `json:"max_recipients_per_msg"`
	Description           string `json:"description"`
}

type EffectiveMailboxPolicy struct {
	AccountID           string   `json:"account_id"`
	Email               string   `json:"email"`
	COSID               string   `json:"cos_id"`
	COSName             string   `json:"cos_name"`
	QuotaMB             int64    `json:"quota_mb"`
	UsedMB              int64    `json:"used_mb"`
	MaxSendHour         int      `json:"max_send_hour"`
	MaxMsgBytes         int64    `json:"max_msg_bytes"`
	MaxRecipientsPerMsg int      `json:"max_recipients_per_msg"`
	RetentionDays       int      `json:"retention_days"`
	IMAPEnabled         bool     `json:"imap_enabled"`
	POP3Enabled         bool     `json:"pop3_enabled"`
	JMAPEnabled         bool     `json:"jmap_enabled"`
	DAVEnabled          bool     `json:"dav_enabled"`
	EASEnabled          bool     `json:"eas_enabled"`
	SieveEnabled        bool     `json:"sieve_enabled"`
	SMIMEEnabled        bool     `json:"smime_enabled"`
	ContactsEnabled     bool     `json:"contacts_enabled"`
	CalendarEnabled     bool     `json:"calendar_enabled"`
	TasksEnabled        bool     `json:"tasks_enabled"`
	BriefcaseEnabled    bool     `json:"briefcase_enabled"`
	NotesEnabled        bool     `json:"notes_enabled"`
	MFARequired         bool     `json:"mfa_required"`
	TOTPEnabled         bool     `json:"totp_enabled"`
	PollingIntervalSec  int      `json:"polling_interval_sec"`
	SessionTimeoutMin   int      `json:"session_timeout_min"`
	ThemeDefault        string   `json:"theme_default"`
	LocaleDefault       string   `json:"locale_default"`
	BlockedExtensions   []string `json:"blocked_extensions"`
}

func (r *Repo) CreateCOSProfile(ctx context.Context, profile COSProfile) (*COSProfile, error) {
	if strings.TrimSpace(profile.Name) == "" || strings.TrimSpace(profile.OrgID) == "" {
		return nil, errors.New("COS name and org_id are required")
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
	if profile.ThemeDefault == "" {
		profile.ThemeDefault = "system"
	}
	if profile.LocaleDefault == "" {
		profile.LocaleDefault = "en"
	}
	if profile.PollingIntervalSec <= 0 {
		profile.PollingIntervalSec = 60
	}
	if profile.SessionTimeoutMin <= 0 {
		profile.SessionTimeoutMin = 720
	}
	if profile.PasswordMinLength <= 0 {
		profile.PasswordMinLength = 8
	}
	if profile.MaxRecipientsPerMsg <= 0 {
		profile.MaxRecipientsPerMsg = 100
	}
	if profile.BlockedExtensionsJSON == "" {
		profile.BlockedExtensionsJSON = "[]"
	}

	_, err := r.Store.Exec(ctx,
		`INSERT INTO classes_of_service (
			id, org_id, name, quota_mb, max_send_hour, max_msg_bytes, retention_days,
			imap_enabled, pop3_enabled, jmap_enabled, dav_enabled, eas_enabled, sieve_enabled, smime_enabled, is_default,
			theme_default, locale_default, polling_interval_sec, session_timeout_min, password_min_length, password_max_age_days,
			mfa_required, contacts_enabled, calendar_enabled, tasks_enabled, briefcase_enabled, notes_enabled,
			blocked_extensions_json, max_recipients_per_msg, description
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		profile.ID, profile.OrgID, profile.Name, profile.QuotaMB, profile.MaxSendHour, profile.MaxMsgBytes, profile.RetentionDays,
		profile.IMAPEnabled, profile.POP3Enabled, profile.JMAPEnabled, profile.DAVEnabled, profile.EASEnabled, profile.SieveEnabled, profile.SMIMEEnabled, profile.IsDefault,
		profile.ThemeDefault, profile.LocaleDefault, profile.PollingIntervalSec, profile.SessionTimeoutMin, profile.PasswordMinLength, profile.PasswordMaxAgeDays,
		profile.MFARequired, profile.ContactsEnabled, profile.CalendarEnabled, profile.TasksEnabled, profile.BriefcaseEnabled, profile.NotesEnabled,
		profile.BlockedExtensionsJSON, profile.MaxRecipientsPerMsg, profile.Description,
	)
	if err != nil {
		return nil, err
	}
	return &profile, nil
}

func (r *Repo) UpdateCOSProfile(ctx context.Context, profile COSProfile) (*COSProfile, error) {
	if strings.TrimSpace(profile.ID) == "" {
		return nil, errors.New("COS ID is required for update")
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
	if profile.ThemeDefault == "" {
		profile.ThemeDefault = "system"
	}
	if profile.LocaleDefault == "" {
		profile.LocaleDefault = "en"
	}
	if profile.PollingIntervalSec <= 0 {
		profile.PollingIntervalSec = 60
	}
	if profile.SessionTimeoutMin <= 0 {
		profile.SessionTimeoutMin = 720
	}
	if profile.PasswordMinLength <= 0 {
		profile.PasswordMinLength = 8
	}
	if profile.MaxRecipientsPerMsg <= 0 {
		profile.MaxRecipientsPerMsg = 100
	}
	if profile.BlockedExtensionsJSON == "" {
		profile.BlockedExtensionsJSON = "[]"
	}

	_, err := r.Store.Exec(ctx,
		`UPDATE classes_of_service SET
			name = ?, quota_mb = ?, max_send_hour = ?, max_msg_bytes = ?, retention_days = ?,
			imap_enabled = ?, pop3_enabled = ?, jmap_enabled = ?, dav_enabled = ?, eas_enabled = ?, sieve_enabled = ?, smime_enabled = ?, is_default = ?,
			theme_default = ?, locale_default = ?, polling_interval_sec = ?, session_timeout_min = ?, password_min_length = ?, password_max_age_days = ?,
			mfa_required = ?, contacts_enabled = ?, calendar_enabled = ?, tasks_enabled = ?, briefcase_enabled = ?, notes_enabled = ?,
			blocked_extensions_json = ?, max_recipients_per_msg = ?, description = ?
		 WHERE id = ?`,
		profile.Name, profile.QuotaMB, profile.MaxSendHour, profile.MaxMsgBytes, profile.RetentionDays,
		profile.IMAPEnabled, profile.POP3Enabled, profile.JMAPEnabled, profile.DAVEnabled, profile.EASEnabled, profile.SieveEnabled, profile.SMIMEEnabled, profile.IsDefault,
		profile.ThemeDefault, profile.LocaleDefault, profile.PollingIntervalSec, profile.SessionTimeoutMin, profile.PasswordMinLength, profile.PasswordMaxAgeDays,
		profile.MFARequired, profile.ContactsEnabled, profile.CalendarEnabled, profile.TasksEnabled, profile.BriefcaseEnabled, profile.NotesEnabled,
		profile.BlockedExtensionsJSON, profile.MaxRecipientsPerMsg, profile.Description,
		profile.ID,
	)
	if err != nil {
		return nil, err
	}
	return &profile, nil
}

func (r *Repo) DeleteCOSProfile(ctx context.Context, id string) error {
	var count int
	_ = r.Store.QueryRow(ctx, `SELECT COUNT(*) FROM accounts WHERE cos_id = ? AND deleted_at IS NULL`, id).Scan(&count)
	if count > 0 {
		return fmt.Errorf("cannot delete COS package: %d active accounts assigned", count)
	}
	_, err := r.Store.Exec(ctx, `DELETE FROM classes_of_service WHERE id = ?`, id)
	return err
}

const cosProfileSelectQuery = `SELECT id, org_id, name, quota_mb, max_send_hour, max_msg_bytes, retention_days,
	imap_enabled, pop3_enabled, jmap_enabled, dav_enabled, eas_enabled, sieve_enabled, smime_enabled, is_default,
	COALESCE(theme_default, 'system'), COALESCE(locale_default, 'en'),
	COALESCE(polling_interval_sec, 60), COALESCE(session_timeout_min, 720),
	COALESCE(password_min_length, 8), COALESCE(password_max_age_days, 0),
	COALESCE(mfa_required, FALSE), COALESCE(contacts_enabled, TRUE), COALESCE(calendar_enabled, TRUE),
	COALESCE(tasks_enabled, TRUE), COALESCE(briefcase_enabled, TRUE), COALESCE(notes_enabled, TRUE),
	COALESCE(blocked_extensions_json, '[]'), COALESCE(max_recipients_per_msg, 100), COALESCE(description, '')
 FROM classes_of_service`

func scanCOSProfile(scanner interface{ Scan(...any) error }, c *COSProfile) error {
	return scanner.Scan(
		&c.ID, &c.OrgID, &c.Name, &c.QuotaMB, &c.MaxSendHour, &c.MaxMsgBytes, &c.RetentionDays,
		&c.IMAPEnabled, &c.POP3Enabled, &c.JMAPEnabled, &c.DAVEnabled, &c.EASEnabled, &c.SieveEnabled, &c.SMIMEEnabled, &c.IsDefault,
		&c.ThemeDefault, &c.LocaleDefault, &c.PollingIntervalSec, &c.SessionTimeoutMin, &c.PasswordMinLength, &c.PasswordMaxAgeDays,
		&c.MFARequired, &c.ContactsEnabled, &c.CalendarEnabled, &c.TasksEnabled, &c.BriefcaseEnabled, &c.NotesEnabled,
		&c.BlockedExtensionsJSON, &c.MaxRecipientsPerMsg, &c.Description,
	)
}

func (r *Repo) GetCOSProfile(ctx context.Context, id string) (*COSProfile, error) {
	var c COSProfile
	if err := scanCOSProfile(r.Store.QueryRow(ctx, cosProfileSelectQuery+` WHERE id = ?`, id), &c); err != nil {
		return nil, err
	}
	return &c, nil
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
		err = scanCOSProfile(r.Store.QueryRow(ctx, cosProfileSelectQuery+` WHERE id = ?`, cosID.String), &cos)
	} else {
		err = scanCOSProfile(r.Store.QueryRow(ctx, cosProfileSelectQuery+` WHERE org_id = ? AND is_default = ? LIMIT 1`, orgID, true), &cos)
	}

	if err == nil {
		applyCOSProfileToPolicy(&out, &cos)
	} else {
		applyDefaultPolicy(&out)
	}

	if quotaOverride > 0 {
		out.QuotaMB = quotaOverride
	}

	var usedBytes int64
	_ = r.Store.QueryRow(ctx, `SELECT COALESCE(SUM(size_bytes), 0) FROM messages WHERE account_id = ?`, accountID).Scan(&usedBytes)
	out.UsedMB = usedBytes / (1024 * 1024)
	if usedBytes > 0 && out.UsedMB == 0 {
		out.UsedMB = 1
	}

	var totpCount int
	_ = r.Store.QueryRow(ctx, `SELECT COUNT(*) FROM auth_devices WHERE account_id = ? AND kind = 'totp' AND revoked_at IS NULL`, accountID).Scan(&totpCount)
	out.TOTPEnabled = totpCount > 0

	return &out, nil
}

func applyCOSProfileToPolicy(out *EffectiveMailboxPolicy, cos *COSProfile) {
	out.COSID = cos.ID
	out.COSName = cos.Name
	out.QuotaMB = cos.QuotaMB
	out.MaxSendHour = cos.MaxSendHour
	out.MaxMsgBytes = cos.MaxMsgBytes
	out.MaxRecipientsPerMsg = max(cos.MaxRecipientsPerMsg, 1)
	out.RetentionDays = cos.RetentionDays
	out.IMAPEnabled = cos.IMAPEnabled
	out.POP3Enabled = cos.POP3Enabled
	out.JMAPEnabled = cos.JMAPEnabled
	out.DAVEnabled = cos.DAVEnabled
	out.EASEnabled = cos.EASEnabled
	out.SieveEnabled = cos.SieveEnabled
	out.SMIMEEnabled = cos.SMIMEEnabled
	out.ContactsEnabled = cos.ContactsEnabled
	out.CalendarEnabled = cos.CalendarEnabled
	out.TasksEnabled = cos.TasksEnabled
	out.BriefcaseEnabled = cos.BriefcaseEnabled
	out.NotesEnabled = cos.NotesEnabled
	out.MFARequired = cos.MFARequired
	out.PollingIntervalSec = max(cos.PollingIntervalSec, 15)
	out.SessionTimeoutMin = max(cos.SessionTimeoutMin, 5)
	out.ThemeDefault = cos.ThemeDefault
	if out.ThemeDefault == "" {
		out.ThemeDefault = "system"
	}
	out.LocaleDefault = cos.LocaleDefault
	if out.LocaleDefault == "" {
		out.LocaleDefault = "en"
	}
	if cos.BlockedExtensionsJSON != "" {
		_ = json.Unmarshal([]byte(cos.BlockedExtensionsJSON), &out.BlockedExtensions)
	}
	if out.BlockedExtensions == nil {
		out.BlockedExtensions = []string{}
	}
}

func applyDefaultPolicy(out *EffectiveMailboxPolicy) {
	out.QuotaMB = 5120
	out.MaxSendHour = 250
	out.MaxMsgBytes = 26214400
	out.MaxRecipientsPerMsg = 100
	out.IMAPEnabled = true
	out.JMAPEnabled = true
	out.DAVEnabled = true
	out.EASEnabled = true
	out.SieveEnabled = true
	out.SMIMEEnabled = true
	out.ContactsEnabled = true
	out.CalendarEnabled = true
	out.TasksEnabled = true
	out.BriefcaseEnabled = true
	out.NotesEnabled = true
	out.PollingIntervalSec = 60
	out.SessionTimeoutMin = 720
	out.ThemeDefault = "system"
	out.LocaleDefault = "en"
	out.BlockedExtensions = []string{}
}

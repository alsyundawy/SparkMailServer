/*
 * carddav.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package dav

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

type Contact struct {
	ID            string `json:"id"`
	AddressBookID string `json:"address_book_id"`
	UID           string `json:"uid"`
	FullName      string `json:"full_name"`
	PrimaryEmail  string `json:"primary_email"`
	ETag          string `json:"etag"`
	VCardRaw      string `json:"vcard_raw"`
}

func (s *Service) CreateAddressBook(ctx context.Context, accountID, orgID, name string, isGAL bool) (string, error) {
	id := uuid.NewString()
	_, err := s.DB.Exec(ctx,
		`INSERT INTO address_books (id, account_id, org_id, name, is_gal) VALUES (?, ?, ?, ?, ?)`,
		id, accountID, orgID, strings.TrimSpace(name), isGAL,
	)
	return id, err
}

func (s *Service) UpsertContact(ctx context.Context, bookID, uid, fullName, primaryEmail string) (*Contact, error) {
	if uid == "" {
		uid = uuid.NewString()
	}
	c := &Contact{
		ID:            uuid.NewString(),
		AddressBookID: bookID,
		UID:           uid,
		FullName:      strings.TrimSpace(fullName),
		PrimaryEmail:  strings.ToLower(strings.TrimSpace(primaryEmail)),
		ETag:          uuid.NewString()[:12],
	}
	c.VCardRaw = fmt.Sprintf("BEGIN:VCARD\r\nVERSION:3.0\r\nUID:%s\r\nFN:%s\r\nEMAIL:%s\r\nEND:VCARD\r\n",
		c.UID, c.FullName, c.PrimaryEmail)
	_, err := s.DB.Exec(ctx,
		`INSERT INTO contacts (id, address_book_id, uid, full_name, primary_email, vcard_raw, etag, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(address_book_id, uid) DO UPDATE SET
			full_name = excluded.full_name, primary_email = excluded.primary_email,
			vcard_raw = excluded.vcard_raw, etag = excluded.etag, updated_at = excluded.updated_at`,
		c.ID, c.AddressBookID, c.UID, c.FullName, c.PrimaryEmail, c.VCardRaw, c.ETag, time.Now().UTC(),
	)
	if err != nil {
		return nil, err
	}
	return c, nil
}

// QueryGlobalAddressList returns active org-wide user contacts excluding deleted/terminating accounts.
func (s *Service) QueryGlobalAddressList(ctx context.Context, orgID, filter string) ([]Contact, error) {
	pat := "%" + strings.ToLower(strings.TrimSpace(filter)) + "%"
	rows, err := s.DB.Query(ctx,
		`SELECT id, display_name, email FROM accounts
		 WHERE org_id = ? AND status = 'active' AND deleted_at IS NULL
		   AND (lower(display_name) LIKE ? OR lower(email) LIKE ?)
		 ORDER BY display_name ASC LIMIT 100`,
		orgID, pat, pat,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var out []Contact
	for rows.Next() {
		var id, name, email string
		if err := rows.Scan(&id, &name, &email); err != nil {
			return nil, err
		}
		out = append(out, Contact{UID: id, FullName: name, PrimaryEmail: email})
	}
	return out, rows.Err()
}

type TaskItem struct {
	ID              string     `json:"id"`
	CalendarID      string     `json:"calendar_id"`
	UID             string     `json:"uid"`
	Summary         string     `json:"summary"`
	Priority        int        `json:"priority"`
	PercentComplete int        `json:"percent_complete"`
	Status          string     `json:"status"`
	DueAt           *time.Time `json:"due_at,omitempty"`
	ETag            string     `json:"etag"`
}

func (s *Service) UpsertTask(ctx context.Context, t TaskItem) (*TaskItem, error) {
	if t.UID == "" {
		t.UID = uuid.NewString()
	}
	if t.ID == "" {
		t.ID = uuid.NewString()
	}
	if t.Status == "" {
		t.Status = "NEEDS-ACTION"
	}
	t.ETag = uuid.NewString()[:12]
	vtodo := fmt.Sprintf("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:%s\r\nSUMMARY:%s\r\nSTATUS:%s\r\nPERCENT-COMPLETE:%d\r\nEND:VTODO\r\nEND:VCALENDAR\r\n",
		t.UID, t.Summary, t.Status, t.PercentComplete)
	_, err := s.DB.Exec(ctx,
		`INSERT INTO tasks (id, calendar_id, uid, summary, priority, percent_complete, status, due_at, vtodo_raw, etag, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(calendar_id, uid) DO UPDATE SET
			summary = excluded.summary, priority = excluded.priority,
			percent_complete = excluded.percent_complete, status = excluded.status,
			due_at = excluded.due_at, vtodo_raw = excluded.vtodo_raw, etag = excluded.etag, updated_at = excluded.updated_at`,
		t.ID, t.CalendarID, t.UID, t.Summary, t.Priority, t.PercentComplete, t.Status, t.DueAt, vtodo, t.ETag, time.Now().UTC(),
	)
	if err != nil {
		return nil, err
	}
	return &t, nil
}

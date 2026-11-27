/*
 * shared_inbox.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package collab

import (
	"context"
	"fmt"
	"net/mail"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
	"github.com/google/uuid"
)

type Service struct {
	DB *store.Store
}

func NewService(db *store.Store) *Service {
	return &Service{DB: db}
}

type SharedInbox struct {
	ID                  string `json:"id"`
	DomainID            string `json:"domain_id"`
	Address             string `json:"address"`
	DisplayName         string `json:"display_name"`
	SLAFirstResponseMin int    `json:"sla_first_response_min"`
	SLAResolutionMin    int    `json:"sla_resolution_min"`
}

func (s *Service) CreateSharedInbox(ctx context.Context, domainID, address, displayName string, firstRespMin, resMin int) (*SharedInbox, error) {
	parsed, err := mail.ParseAddress(strings.TrimSpace(address))
	if err != nil {
		return nil, fmt.Errorf("invalid shared inbox address: %w", err)
	}
	if firstRespMin <= 0 {
		firstRespMin = 60
	}
	if resMin <= 0 {
		resMin = 480
	}
	si := &SharedInbox{
		ID:                  uuid.NewString(),
		DomainID:            domainID,
		Address:             strings.ToLower(parsed.Address),
		DisplayName:         strings.TrimSpace(displayName),
		SLAFirstResponseMin: firstRespMin,
		SLAResolutionMin:    resMin,
	}
	_, err = s.DB.Exec(ctx,
		`INSERT INTO shared_inboxes (id, domain_id, address, display_name, sla_first_response_min, sla_resolution_min, active)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		si.ID, si.DomainID, si.Address, si.DisplayName, si.SLAFirstResponseMin, si.SLAResolutionMin, true,
	)
	if err != nil {
		return nil, err
	}
	return si, nil
}

func (s *Service) AddMember(ctx context.Context, sharedInboxID, accountID, role string) error {
	switch strings.ToLower(role) {
	case "viewer", "replier", "manager":
	default:
		return fmt.Errorf("invalid shared inbox member role %q", role)
	}
	_, err := s.DB.Exec(ctx,
		`INSERT INTO shared_inbox_members (id, shared_inbox_id, account_id, role)
		 VALUES (?, ?, ?, ?)
		 ON CONFLICT(shared_inbox_id, account_id) DO UPDATE SET role = excluded.role`,
		uuid.NewString(), sharedInboxID, accountID, strings.ToLower(role),
	)
	return err
}

func (s *Service) AssignThread(ctx context.Context, sharedInboxID, threadID, assigneeID, state string, snoozedUntil *time.Time) error {
	switch state {
	case "unassigned", "open", "waiting", "resolved", "closed":
	default:
		return fmt.Errorf("invalid assignment state %q", state)
	}
	var assigneeVal any
	if assigneeID != "" {
		assigneeVal = assigneeID
	}
	now := time.Now().UTC()
	var resolvedAt *time.Time
	if state == "resolved" || state == "closed" {
		resolvedAt = &now
	}
	_, err := s.DB.Exec(ctx,
		`INSERT INTO assignments (id, shared_inbox_id, thread_id, assignee_id, state, snoozed_until, resolved_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(shared_inbox_id, thread_id) DO UPDATE SET
			assignee_id = excluded.assignee_id, state = excluded.state,
			snoozed_until = excluded.snoozed_until, resolved_at = excluded.resolved_at, updated_at = excluded.updated_at`,
		uuid.NewString(), sharedInboxID, threadID, assigneeVal, state, snoozedUntil, resolvedAt, now,
	)
	return err
}

// UnsnoozeExpiredAssignments reopens snoozed threads once snoozed_until <= now cleanly.
func (s *Service) UnsnoozeExpiredAssignments(ctx context.Context, now time.Time) (int64, error) {
	res, err := s.DB.Exec(ctx,
		`UPDATE assignments SET state = 'open', snoozed_until = NULL, updated_at = ?
		 WHERE snoozed_until IS NOT NULL AND snoozed_until <= ?`,
		now.UTC(), now.UTC(),
	)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

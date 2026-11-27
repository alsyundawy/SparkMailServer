/*
 * caldav.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package dav

import (
	"context"
	"encoding/json"
	"fmt"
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

type Calendar struct {
	ID         string `json:"id"`
	AccountID  string `json:"account_id"`
	Name       string `json:"name"`
	Color      string `json:"color"`
	Timezone   string `json:"timezone"`
	IsResource bool   `json:"is_resource"`
}

type CalendarEvent struct {
	ID         string    `json:"id"`
	CalendarID string    `json:"calendar_id"`
	UID        string    `json:"uid"`
	Summary    string    `json:"summary"`
	Location   string    `json:"location"`
	DTStart    time.Time `json:"dtstart"`
	DTEnd      time.Time `json:"dtend"`
	RRule      string    `json:"rrule,omitempty"`
	ExDates    []string  `json:"exdates,omitempty"`
	ETag       string    `json:"etag"`
	Status     string    `json:"status"`
}

func (s *Service) CreateCalendar(ctx context.Context, accountID, name, color, tz string, isResource bool) (*Calendar, error) {
	if strings.TrimSpace(name) == "" {
		return nil, fmt.Errorf("calendar name is required")
	}
	if color == "" {
		color = "#2563EB"
	}
	if tz == "" {
		tz = "UTC"
	}
	cal := &Calendar{
		ID:         uuid.NewString(),
		AccountID:  accountID,
		Name:       strings.TrimSpace(name),
		Color:      color,
		Timezone:   tz,
		IsResource: isResource,
	}
	_, err := s.DB.Exec(ctx,
		`INSERT INTO calendars (id, account_id, name, color, timezone, is_resource) VALUES (?, ?, ?, ?, ?, ?)`,
		cal.ID, cal.AccountID, cal.Name, cal.Color, cal.Timezone, cal.IsResource,
	)
	if err != nil {
		return nil, err
	}
	return cal, nil
}

func (s *Service) UpsertEvent(ctx context.Context, ev CalendarEvent, expectedETag string) (*CalendarEvent, error) {
	if !ev.DTEnd.After(ev.DTStart) {
		return nil, fmt.Errorf("dtend must be strictly after dtstart")
	}
	if ev.UID == "" {
		ev.UID = uuid.NewString()
	}
	if ev.ID == "" {
		ev.ID = uuid.NewString()
	}
	if ev.Status == "" {
		ev.Status = "CONFIRMED"
	}

	var isResource bool
	if err := s.DB.QueryRow(ctx, `SELECT is_resource FROM calendars WHERE id = ?`, ev.CalendarID).Scan(&isResource); err != nil {
		return nil, err
	}
	if isResource {
		conflict, err := s.CheckResourceConflict(ctx, ev.CalendarID, ev.UID, ev.DTStart, ev.DTEnd)
		if err != nil {
			return nil, err
		}
		if conflict {
			return nil, fmt.Errorf("resource calendar conflict: requested slot %s - %s is already booked",
				ev.DTStart.Format(time.RFC3339), ev.DTEnd.Format(time.RFC3339))
		}
	}

	if expectedETag != "" {
		var curETag string
		if err := s.DB.QueryRow(ctx, `SELECT etag FROM calendar_events WHERE calendar_id = ? AND uid = ?`, ev.CalendarID, ev.UID).Scan(&curETag); err == nil {
			if curETag != expectedETag {
				return nil, fmt.Errorf("precondition failed: ETag mismatch (%s != %s)", curETag, expectedETag)
			}
		}
	}

	ev.ETag = uuid.NewString()[:12]
	exJSON, _ := json.Marshal(ev.ExDates)
	icalRaw := BuildICalEvent(ev)
	_, err := s.DB.Exec(ctx,
		`INSERT INTO calendar_events (id, calendar_id, uid, summary, location, dtstart, dtend, rrule, exdates_json, ical_raw, etag, status, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(calendar_id, uid) DO UPDATE SET
			summary = excluded.summary, location = excluded.location,
			dtstart = excluded.dtstart, dtend = excluded.dtend,
			rrule = excluded.rrule, exdates_json = excluded.exdates_json,
			ical_raw = excluded.ical_raw, etag = excluded.etag, status = excluded.status, updated_at = excluded.updated_at`,
		ev.ID, ev.CalendarID, ev.UID, ev.Summary, ev.Location, ev.DTStart.UTC(), ev.DTEnd.UTC(),
		ev.RRule, string(exJSON), icalRaw, ev.ETag, ev.Status, time.Now().UTC(),
	)
	if err != nil {
		return nil, err
	}
	return &ev, nil
}

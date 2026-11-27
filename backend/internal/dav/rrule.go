/*
 * rrule.go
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

	"github.com/teambition/rrule-go"
)

// ExpandRecurrence computes concrete occurrence timestamps between windowStart & windowEnd obeying RFC 5545 EXDATE exclusions.
func ExpandRecurrence(ev CalendarEvent, windowStart, windowEnd time.Time) ([]time.Time, error) {
	if strings.TrimSpace(ev.RRule) == "" {
		if !ev.DTStart.Before(windowStart) && !ev.DTStart.After(windowEnd) {
			return []time.Time{ev.DTStart.UTC()}, nil
		}
		return nil, nil
	}

	opt, err := rrule.StrToROption(ev.RRule)
	if err != nil {
		return nil, fmt.Errorf("invalid RRULE %q: %w", ev.RRule, err)
	}
	opt.Dtstart = ev.DTStart.UTC()
	rule, err := rrule.NewRRule(*opt)
	if err != nil {
		return nil, err
	}
	rawOccurrences := rule.Between(windowStart.UTC(), windowEnd.UTC(), true)
	excluded := make(map[string]bool, len(ev.ExDates))
	for _, ex := range ev.ExDates {
		excluded[strings.TrimSpace(ex)] = true
	}

	var out []time.Time
	for _, occ := range rawOccurrences {
		if excluded[occ.UTC().Format(time.RFC3339)] || excluded[occ.UTC().Format("2006-01-02")] {
			continue
		}
		out = append(out, occ.UTC())
	}
	return out, nil
}

// BuildICalEvent renders standard RFC 5545 VCALENDAR text for CalDAV & iTIP clients.
func BuildICalEvent(ev CalendarEvent) string {
	return fmt.Sprintf("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//SparkMailServer//CalDAV//EN\r\nBEGIN:VEVENT\r\nUID:%s\r\nSUMMARY:%s\r\nLOCATION:%s\r\nDTSTART:%s\r\nDTEND:%s\r\nSTATUS:%s\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
		ev.UID, ev.Summary, ev.Location, ev.DTStart.UTC().Format("20060102T150405Z"), ev.DTEnd.UTC().Format("20060102T150405Z"), ev.Status)
}

// CheckResourceConflict returns true when another CONFIRMED booking on resource calendar overlaps [start, end).
func (s *Service) CheckResourceConflict(ctx context.Context, calendarID, excludeUID string, start, end time.Time) (bool, error) {
	var count int
	err := s.DB.QueryRow(ctx,
		`SELECT COUNT(*) FROM calendar_events
		 WHERE calendar_id = ? AND uid != ? AND status != 'CANCELLED' AND dtstart < ? AND dtend > ?`,
		calendarID, excludeUID, end.UTC(), start.UTC(),
	).Scan(&count)
	return count > 0, err
}

type FreeBusySlot struct {
	Start time.Time `json:"start"`
	End   time.Time `json:"end"`
}

// QueryFreeBusy returns busy intervals overlapping [windowStart, windowEnd] for scheduling assistants.
func (s *Service) QueryFreeBusy(ctx context.Context, calendarID string, windowStart, windowEnd time.Time) ([]FreeBusySlot, error) {
	rows, err := s.DB.Query(ctx,
		`SELECT dtstart, dtend FROM calendar_events
		 WHERE calendar_id = ? AND status != 'CANCELLED' AND dtstart < ? AND dtend > ?
		 ORDER BY dtstart ASC`,
		calendarID, windowEnd.UTC(), windowStart.UTC(),
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var slots []FreeBusySlot
	for rows.Next() {
		var slot FreeBusySlot
		if err := rows.Scan(&slot.Start, &slot.End); err != nil {
			return nil, err
		}
		slots = append(slots, slot)
	}
	return slots, rows.Err()
}

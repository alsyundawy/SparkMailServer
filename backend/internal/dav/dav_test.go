/*
 * dav_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package dav

import (
	"bytes"
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/storage/blob"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func TestCalDAVRRuleResourceConflictCardDAVAndBriefcaseShareLinks(t *testing.T) {
	ctx := context.Background()
	tmp := t.TempDir()
	db, err := store.Open(ctx, filepath.Join(tmp, "dav.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}

	repo := core.NewRepo(db)
	org, _ := repo.CreateOrganization(ctx, "DAVOrg", "davorg", 5, 50)
	dom, _ := repo.CreateDomain(ctx, org.ID, "dav.example.com", "default", "testing")
	accID, _, _ := repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: "alice", DisplayName: "Alice", PasswordHash: "h",
	})
	roomID, _, _ := repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: "boardroom", DisplayName: "Boardroom A", PasswordHash: "h", IsResource: true, ResourceType: "room",
	})

	svc := NewService(db)
	roomCal, err := svc.CreateCalendar(ctx, roomID, "Boardroom A Schedule", "#10B981", "UTC", true)
	if err != nil {
		t.Fatal(err)
	}

	t0 := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	_, err = svc.UpsertEvent(ctx, CalendarEvent{
		CalendarID: roomCal.ID, UID: "mtg-1", Summary: "Standup",
		DTStart: t0, DTEnd: t0.Add(time.Hour),
		RRule:   "FREQ=DAILY;COUNT=4",
		ExDates: []string{"2026-12-03"},
	}, "")
	if err != nil {
		t.Fatal(err)
	}

	// RRULE expands 4 daily occurrences minus 1 EXDATE = 3 occurrences
	occs, err := ExpandRecurrence(CalendarEvent{
		DTStart: t0, RRule: "FREQ=DAILY;COUNT=4", ExDates: []string{"2026-12-03"},
	}, t0.Add(-time.Hour), t0.Add(7*24*time.Hour))
	if err != nil || len(occs) != 3 {
		t.Fatalf("expected 3 recurring occurrences after EXDATE, got %d err=%v", len(occs), err)
	}

	// Overlapping booking on resource room MUST be rejected
	_, overlapErr := svc.UpsertEvent(ctx, CalendarEvent{
		CalendarID: roomCal.ID, UID: "mtg-2", Summary: "Double Booking",
		DTStart: t0.Add(30 * time.Minute), DTEnd: t0.Add(90 * time.Minute),
	}, "")
	if overlapErr == nil || !strings.Contains(overlapErr.Error(), "conflict") {
		t.Fatalf("expected resource double-booking rejection, got %v", overlapErr)
	}

	// CardDAV + GAL
	bookID, err := svc.CreateAddressBook(ctx, accID, org.ID, "Contacts", false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.UpsertContact(ctx, bookID, "c-1", "Vendor Lead", "lead@partner.example"); err != nil {
		t.Fatal(err)
	}
	gal, err := svc.QueryGlobalAddressList(ctx, org.ID, "Alice")
	if err != nil || len(gal) != 1 {
		t.Fatalf("GAL query failed: %+v err=%v", gal, err)
	}

	// Tasks VTODO
	if _, err := svc.UpsertTask(ctx, TaskItem{CalendarID: roomCal.ID, Summary: "Prepare Slides", Priority: 1, PercentComplete: 50}); err != nil {
		t.Fatal(err)
	}

	// Briefcase versioning + expiring max_downloads share link
	fs, _ := blob.NewFSBackend(filepath.Join(tmp, "blobs"))
	cas, _ := blob.NewContentAddressedStore(db, fs, bytes.Repeat([]byte{0x11}, 32))
	if _, err := svc.PutBriefcaseFile(ctx, cas, accID, org.ID, "/docs/spec.txt", "text/plain", []byte("v1")); err != nil {
		t.Fatal(err)
	}
	bf2, err := svc.PutBriefcaseFile(ctx, cas, accID, org.ID, "/docs/spec.txt", "text/plain", []byte("v2-final"))
	if err != nil || bf2.CurrentVersion != 2 {
		t.Fatalf("expected Briefcase v2, got %+v err=%v", bf2, err)
	}
	tok, err := svc.CreateBriefcaseShareLink(ctx, bf2.ID, time.Hour, 1)
	if err != nil {
		t.Fatal(err)
	}
	if _, digest, _, err := svc.ConsumeShareLink(ctx, tok); err != nil || digest != bf2.BlobSHA256 {
		t.Fatalf("first ConsumeShareLink failed: %v", err)
	}
	if _, _, _, err := svc.ConsumeShareLink(ctx, tok); err == nil {
		t.Fatalf("expected second ConsumeShareLink to fail due to max_downloads=1")
	}

	// Remote iCalendar feed blocks SSRF
	if _, err := FetchRemoteICSFeed(ctx, "http://169.254.169.254/latest/meta-data/"); err == nil {
		t.Fatalf("expected SSRF metadata URL to be blocked")
	}
}

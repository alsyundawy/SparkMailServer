/*
 * eas_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package eas

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func TestActiveSyncOptionsFolderSyncAndRemoteWipe(t *testing.T) {
	ctx := context.Background()
	db, err := store.Open(ctx, filepath.Join(t.TempDir(), "eas.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		t.Fatal(err)
	}

	repo := core.NewRepo(db)
	org, _ := repo.CreateOrganization(ctx, "EASOrg", "easorg", 5, 50)
	dom, _ := repo.CreateDomain(ctx, org.ID, "eas.example.com", "default", "testing")
	accID, _, _ := repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: "mobile", DisplayName: "Mobile User", PasswordHash: "h",
	})

	br := NewBridge(db)
	h := br.ServeActiveSync(func(_ *http.Request) (string, bool) { return accID, true })

	optRec := httptest.NewRecorder()
	h.ServeHTTP(optRec, httptest.NewRequest(http.MethodOptions, "/Microsoft-Server-ActiveSync", nil))
	if optRec.Code != http.StatusOK || !strings.Contains(optRec.Header().Get("MS-ASProtocolVersions"), "16.1") {
		t.Fatalf("unexpected EAS OPTIONS response: %d %+v", optRec.Code, optRec.Header())
	}

	syncRec := httptest.NewRecorder()
	h.ServeHTTP(syncRec, httptest.NewRequest(http.MethodPost, "/Microsoft-Server-ActiveSync?Cmd=FolderSync&DeviceId=iphone16&DeviceType=iPhone", nil))
	if syncRec.Code != http.StatusOK || strings.Contains(syncRec.Body.String(), `"remote_wipe_pending":true`) {
		t.Fatalf("unexpected FolderSync response: %d %s", syncRec.Code, syncRec.Body.String())
	}

	if err := br.TriggerRemoteWipe(ctx, accID, "iphone16"); err != nil {
		t.Fatal(err)
	}
	wipeRec := httptest.NewRecorder()
	h.ServeHTTP(wipeRec, httptest.NewRequest(http.MethodPost, "/Microsoft-Server-ActiveSync?Cmd=Provision&DeviceId=iphone16", nil))
	if !strings.Contains(wipeRec.Body.String(), `"remote_wipe_pending":true`) {
		t.Fatalf("expected remote_wipe_pending=true after wipe trigger, got: %s", wipeRec.Body.String())
	}
}

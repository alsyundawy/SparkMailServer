/*
 * bridge.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package eas

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
	"github.com/google/uuid"
)

// Bridge handles Exchange ActiveSync (EAS) mobile device tracking, FolderSync/Sync/Ping state, and remote wipe.
type Bridge struct {
	DB *store.Store
}

func NewBridge(db *store.Store) *Bridge {
	return &Bridge{DB: db}
}

func (b *Bridge) RegisterOrSyncDevice(ctx context.Context, accountID, deviceID, deviceType, userAgent string) (syncKey string, remoteWipePending bool, err error) {
	err = b.DB.QueryRow(ctx,
		`SELECT sync_key, remote_wipe_pending FROM eas_devices WHERE account_id = ? AND device_id = ?`,
		accountID, deviceID,
	).Scan(&syncKey, &remoteWipePending)
	if err == nil {
		_, uErr := b.DB.Exec(ctx,
			`UPDATE eas_devices SET last_sync_at = ?, user_agent = ? WHERE account_id = ? AND device_id = ?`,
			time.Now().UTC(), userAgent, accountID, deviceID,
		)
		return syncKey, remoteWipePending, uErr
	}

	syncKey = "1"
	_, err = b.DB.Exec(ctx,
		`INSERT INTO eas_devices (id, account_id, device_id, device_type, user_agent, sync_key, remote_wipe_pending, last_sync_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		uuid.NewString(), accountID, deviceID, deviceType, userAgent, syncKey, false, time.Now().UTC(),
	)
	return syncKey, false, err
}

func (b *Bridge) TriggerRemoteWipe(ctx context.Context, accountID, deviceID string) error {
	_, err := b.DB.Exec(ctx,
		`UPDATE eas_devices SET remote_wipe_pending = ? WHERE account_id = ? AND device_id = ?`,
		true, accountID, deviceID,
	)
	return err
}

// ServeActiveSync handles `/Microsoft-Server-ActiveSync` OPTIONS capability negotiation and Cmd dispatch.
func (b *Bridge) ServeActiveSync(resolveAccount func(*http.Request) (string, bool)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("MS-Server-ActiveSync", "16.1")
		w.Header().Set("MS-ASProtocolVersions", "14.1,16.0,16.1")
		w.Header().Set("MS-ASProtocolCommands", "Sync,SendMail,SmartForward,SmartReply,GetAttachment,FolderSync,Provision,Ping,Settings,Search")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}

		accID, ok := resolveAccount(r)
		if !ok {
			http.Error(w, "unauthorized ActiveSync client", http.StatusUnauthorized)
			return
		}

		cmd := strings.TrimSpace(r.URL.Query().Get("Cmd"))
		devID := strings.TrimSpace(r.URL.Query().Get("DeviceId"))
		if devID == "" {
			devID = "generic-device"
		}
		devType := strings.TrimSpace(r.URL.Query().Get("DeviceType"))
		syncKey, wipe, err := b.RegisterOrSyncDevice(r.Context(), accID, devID, devType, r.UserAgent())
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"cmd":                 cmd,
			"device_id":           devID,
			"sync_key":            syncKey,
			"remote_wipe_pending": wipe,
			"status":              1,
		})
	}
}

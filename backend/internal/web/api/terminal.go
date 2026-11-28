/*
 * terminal.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/coder/websocket"
	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/core"
)

type ptyResizeFrame struct {
	Type string `json:"type"`
	Cols int    `json:"cols"`
	Rows int    `json:"rows"`
}

func (s *Server) handleWebTerminalWS(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromCtx(r.Context())
	if !ok || !actor.IsGlobalAdmin() {
		respondError(w, http.StatusForbidden, "terminal access restricted to global admin")
		return
	}
	if !ValidateWSOrigin(r) {
		respondError(w, http.StatusForbidden, "CSWSH blocked: untrusted WebSocket Origin")
		return
	}

	var originPatterns []string
	if originHost := strings.TrimSpace(strings.TrimPrefix(strings.TrimPrefix(r.Header.Get("Origin"), "https://"), "http://")); originHost != "" {
		originPatterns = []string{originHost}
	}
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: originPatterns})
	if err != nil {
		return
	}
	defer func() { _ = conn.Close(websocket.StatusNormalClosure, "session ended") }()

	sessionID := sha256.Sum256([]byte(actor.AccountID + time.Now().UTC().Format(time.RFC3339Nano)))
	tokenStr := hex.EncodeToString(sessionID[:8])

	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID:      actor.AccountID,
		ActorEmail:   actor.Email,
		Action:       "terminal.session_start",
		ResourceType: "terminal",
		ResourceID:   tokenStr,
		IPAddress:    clientIPFromCtx(r.Context()),
		Detail:       map[string]string{"session_token": tokenStr},
	})

	ag, aErr := s.Agent.Service()
	if aErr != nil {
		_ = conn.Write(r.Context(), websocket.MessageText, []byte("\r\n\x1b[31m[System Agent daemon unavailable]\x1b[0m\r\n"))
		return
	}

	stream, sErr := ag.OpenTerminal(r.Context())
	if sErr != nil {
		_ = conn.Write(r.Context(), websocket.MessageText, []byte("\r\n\x1b[31m[Failed to spawn root PTY session]\x1b[0m\r\n"))
		return
	}
	defer func() { _ = stream.CloseSend() }()

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	agentToWS := make(chan error, 1)
	wsToAgent := make(chan error, 1)

	// Agent -> WebSocket
	go func() {
		for {
			resp, rErr := stream.Recv()
			if rErr != nil {
				agentToWS <- rErr
				return
			}
			data := resp.GetData()
			if len(data) == 0 {
				continue
			}
			if wErr := conn.Write(ctx, websocket.MessageBinary, data); wErr != nil {
				agentToWS <- wErr
				return
			}
		}
	}()

	// WebSocket -> Agent
	go func() {
		for {
			msgType, data, rErr := conn.Read(ctx)
			if rErr != nil {
				wsToAgent <- rErr
				return
			}
			if msgType == websocket.MessageText && len(data) > 0 && data[0] == '{' {
				var resize ptyResizeFrame
				if json.Unmarshal(data, &resize) == nil && resize.Type == "resize" &&
					resize.Cols > 0 && resize.Rows > 0 && resize.Cols <= 2000 && resize.Rows <= 500 {
					_ = stream.Send(&agentv1.OpenTerminalRequest{
						Resize: true,
						Cols:   uint32(resize.Cols), // #nosec G115 -- clamped <= 2000
						Rows:   uint32(resize.Rows), // #nosec G115 -- clamped <= 500
					})
					continue
				}
			}
			if len(data) > 0 {
				if sErr := stream.Send(&agentv1.OpenTerminalRequest{Data: data}); sErr != nil {
					wsToAgent <- sErr
					return
				}
			}
		}
	}()

	keepAliveTicker := time.NewTicker(25 * time.Second)
	defer keepAliveTicker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-keepAliveTicker.C:
			if pErr := conn.Ping(ctx); pErr != nil {
				cancel()
				return
			}
		case err := <-agentToWS:
			_ = err
			cancel()
			return
		case err := <-wsToAgent:
			_ = err
			cancel()
			return
		}
	}
}

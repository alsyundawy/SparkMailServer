/*
 * sse.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package jmap

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"sync/atomic"
)

type EventHub struct {
	mu      sync.RWMutex
	seq     atomic.Int64
	clients map[string]map[chan string]struct{}
	states  map[string]int64
}

func NewEventHub() *EventHub {
	return &EventHub{
		clients: make(map[string]map[chan string]struct{}),
		states:  make(map[string]int64),
	}
}

func (h *EventHub) CurrentState(accountID string) string {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return fmt.Sprintf("s%d", h.states[accountID])
}

func (h *EventHub) BumpState(accountID, changedType string) string {
	h.mu.Lock()
	h.states[accountID] = h.seq.Add(1)
	newState := fmt.Sprintf("s%d", h.states[accountID])
	payload, _ := json.Marshal(map[string]any{
		"@type": "StateChange",
		"changed": map[string]any{
			accountID: map[string]string{changedType: newState},
		},
	})
	subs := make([]chan string, 0, len(h.clients[accountID]))
	for ch := range h.clients[accountID] {
		subs = append(subs, ch)
	}
	h.mu.Unlock()

	for _, ch := range subs {
		select {
		case ch <- string(payload):
		default:
		}
	}
	return newState
}

// HandleEventSource streams real-time RFC 8620 Section 7.3 StateChange push events over Server-Sent Events (SSE).
func (s *Server) HandleEventSource(accountID string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "streaming unsupported", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")

		ch := make(chan string, 16)
		s.PushHub.mu.Lock()
		if s.PushHub.clients[accountID] == nil {
			s.PushHub.clients[accountID] = make(map[chan string]struct{})
		}
		s.PushHub.clients[accountID][ch] = struct{}{}
		s.PushHub.mu.Unlock()

		defer func() {
			s.PushHub.mu.Lock()
			delete(s.PushHub.clients[accountID], ch)
			s.PushHub.mu.Unlock()
		}()

		_, _ = fmt.Fprintf(w, "event: state\ndata: {\"@type\":\"StateChange\",\"state\":\"%s\"}\n\n", s.PushHub.CurrentState(accountID))
		flusher.Flush()

		for {
			select {
			case <-r.Context().Done():
				return
			case msg := <-ch:
				_, _ = fmt.Fprintf(w, "event: state\ndata: %s\n\n", msg)
				flusher.Flush()
			}
		}
	}
}

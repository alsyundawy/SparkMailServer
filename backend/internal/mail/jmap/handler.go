/*
 * handler.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package jmap

import (
	"encoding/json"
	"net/http"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

type Server struct {
	DB      *store.Store
	BaseURL string
	PushHub *EventHub
}

func NewServer(db *store.Store, baseURL string) *Server {
	return &Server{
		DB:      db,
		BaseURL: baseURL,
		PushHub: NewEventHub(),
	}
}

type Invocation [3]json.RawMessage

type RequestEnvelope struct {
	Using       []string     `json:"using"`
	MethodCalls []Invocation `json:"methodCalls"`
}

type ResponseEnvelope struct {
	MethodResponses []Invocation `json:"methodResponses"`
	SessionState    string       `json:"sessionState"`
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

// HandleSession serves RFC 8620 Section 2 Session Resource metadata (`/.well-known/jmap` / `/jmap/session`).
func (s *Server) HandleSession(accountID, email string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		session := map[string]any{
			"capabilities": map[string]any{
				"urn:ietf:params:jmap:core": map[string]any{
					"maxSizeUpload":         52428800,
					"maxConcurrentUpload":   4,
					"maxSizeRequest":        10485760,
					"maxConcurrentRequests": 8,
					"maxCallsInRequest":     16,
					"maxObjectsInGet":       250,
					"maxObjectsInSet":       250,
					"collationAlgorithms":   []string{"i;unicode-casemap"},
				},
				"urn:ietf:params:jmap:mail": map[string]any{
					"maxMailboxesPerEmail":       100,
					"maxSizeMailboxName":         255,
					"maxSizeAttachmentsPerEmail": 26214400,
					"mayCreateTopLevelMailbox":   true,
				},
				"urn:ietf:params:jmap:submission": map[string]any{},
			},
			"accounts": map[string]any{
				accountID: map[string]any{
					"name":       email,
					"isPersonal": true,
					"isReadOnly": false,
				},
			},
			"primaryAccounts": map[string]any{
				"urn:ietf:params:jmap:core":       accountID,
				"urn:ietf:params:jmap:mail":       accountID,
				"urn:ietf:params:jmap:submission": accountID,
			},
			"username":       email,
			"apiUrl":         s.BaseURL + "/jmap",
			"downloadUrl":    s.BaseURL + "/jmap/download/{accountId}/{blobId}/{name}",
			"uploadUrl":      s.BaseURL + "/jmap/upload/{accountId}/",
			"eventSourceUrl": s.BaseURL + "/jmap/events?types={types}&closeafter={closeafter}&ping={ping}",
			"state":          s.PushHub.CurrentState(accountID),
		}
		writeJSON(w, http.StatusOK, session)
	}
}

// HandleAPI dispatches batched RFC 8620 methodCalls cleanly scoped to authenticated accountID.
func (s *Server) HandleAPI(accountID, senderEmail string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req RequestEnvelope
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4*1024*1024)).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JMAP request envelope"})
			return
		}

		responses := make([]Invocation, 0, len(req.MethodCalls))
		for _, inv := range req.MethodCalls {
			var methodName, callID string
			if err := json.Unmarshal(inv[0], &methodName); err != nil {
				continue
			}
			if err := json.Unmarshal(inv[2], &callID); err != nil {
				continue
			}

			var out any
			var err error
			switch methodName {
			case "Mailbox/get":
				out, err = s.mailboxGet(r.Context(), accountID, inv[1])
			case "Thread/get":
				out, err = s.threadGet(r.Context(), accountID, inv[1])
			case "Email/query":
				out, err = s.emailQuery(r.Context(), accountID, inv[1])
			case "Email/get":
				out, err = s.emailGet(r.Context(), accountID, inv[1])
			case "Email/set":
				out, err = s.emailSet(r.Context(), accountID, inv[1])
			case "EmailSubmission/set":
				out, err = s.emailSubmissionSet(r.Context(), accountID, senderEmail, inv[1])
			default:
				methodName = "error"
				out = map[string]string{"type": "unknownMethod", "description": "unsupported JMAP method"}
			}
			if err != nil {
				methodName = "error"
				out = map[string]string{"type": "serverFail", "description": err.Error()}
			}

			nameRaw, _ := json.Marshal(methodName)
			bodyRaw, _ := json.Marshal(out)
			idRaw, _ := json.Marshal(callID)
			responses = append(responses, Invocation{nameRaw, bodyRaw, idRaw})
		}

		writeJSON(w, http.StatusOK, ResponseEnvelope{
			MethodResponses: responses,
			SessionState:    s.PushHub.CurrentState(accountID),
		})
	}
}

/*
 * handlers_view_mail.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"mail-hostname/backend/internal/core"
)

type viewMailTarget struct {
	ID          string
	OrgID       string
	DomainID    string
	Email       string
	DisplayName string
	Role        string
	Status      string
	QuotaMB     int64
}

func (s *Server) authorizeViewMailTarget(ctx context.Context, actor *core.ActorIdentity, targetID string) (*viewMailTarget, int, string) {
	var t viewMailTarget
	err := s.DB.QueryRow(ctx,
		`SELECT id, org_id, domain_id, email, display_name, role, status, quota_override_mb
		 FROM accounts WHERE id = ? AND deleted_at IS NULL`,
		targetID,
	).Scan(&t.ID, &t.OrgID, &t.DomainID, &t.Email, &t.DisplayName, &t.Role, &t.Status, &t.QuotaMB)
	if err != nil {
		return nil, http.StatusNotFound, "target mailbox account not found"
	}
	if t.Role == core.RoleGlobalAdmin && !actor.IsGlobalAdmin() && t.ID != actor.AccountID {
		return nil, http.StatusForbidden, "security violation: cannot inspect global_admin mailbox"
	}
	canDelegate := actor.CanWriteDomain(t.OrgID, t.DomainID) || (actor.Role == core.RoleHelpdesk && actor.DomainID == t.DomainID)
	if !canDelegate && actor.AccountID != t.ID {
		return nil, http.StatusForbidden, "forbidden: admin lacks delegation over target domain"
	}
	return &t, http.StatusOK, ""
}

func (s *Server) loadTargetFolders(ctx context.Context, accountID string) []map[string]any {
	rows, err := s.DB.Query(ctx,
		`SELECT mb.id, mb.name, mb.role,
		        (SELECT COUNT(*) FROM messages m WHERE m.mailbox_id = mb.id) AS total_count,
		        (SELECT COUNT(*) FROM messages m WHERE m.mailbox_id = mb.id AND m.is_seen = FALSE) AS unread_count
		 FROM mailboxes mb WHERE mb.account_id = ? ORDER BY mb.name ASC`,
		accountID,
	)
	if err != nil {
		return []map[string]any{}
	}
	defer func() { _ = rows.Close() }()
	folders := make([]map[string]any, 0, 8)
	for rows.Next() {
		var id, name, role string
		var total, unread int
		if rows.Scan(&id, &name, &role, &total, &unread) == nil {
			folders = append(folders, map[string]any{
				"id":           id,
				"name":         name,
				"role":         mapMailboxRoleToWebmailFolder(role, name),
				"total_count":  total,
				"unread_count": unread,
			})
		}
	}
	_ = rows.Err()
	return folders
}

func (s *Server) loadMessageAttachments(ctx context.Context, messageID string) []map[string]any {
	rows, err := s.DB.Query(ctx,
		`SELECT id, filename, content_type, size_bytes FROM attachments WHERE message_id = ? ORDER BY created_at ASC`,
		messageID,
	)
	if err != nil {
		return []map[string]any{}
	}
	defer func() { _ = rows.Close() }()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var id, fname, ctype string
		var sz int64
		if rows.Scan(&id, &fname, &ctype, &sz) == nil {
			out = append(out, map[string]any{
				"id":           id,
				"filename":     fname,
				"content_type": ctype,
				"size_bytes":   sz,
			})
		}
	}
	_ = rows.Err()
	return out
}

func (s *Server) scanAdminMessages(ctx context.Context, query, folderFilter string, args ...any) ([]map[string]any, error) {
	rows, err := s.DB.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	messages := make([]map[string]any, 0)
	for rows.Next() {
		var id, mboxID, mboxRole, mboxName, threadID, rfcID, fromAddr, toJSON, ccJSON, subject, snippet, bodyText, smime string
		var sz int64
		var hasAtt, isSeen, isFlagged, isDraft bool
		var recvAt time.Time
		if rows.Scan(&id, &mboxID, &mboxRole, &mboxName, &threadID, &rfcID, &fromAddr, &toJSON, &ccJSON, &subject, &snippet, &bodyText, &sz, &hasAtt, &isSeen, &isFlagged, &isDraft, &smime, &recvAt) == nil {
			normFolder := mapMailboxRoleToWebmailFolder(mboxRole, mboxName)
			if folderFilter != "" && folderFilter != "all" && !strings.EqualFold(normFolder, folderFilter) && !strings.EqualFold(mboxName, folderFilter) {
				continue
			}
			var toList, ccList []string
			_ = json.Unmarshal([]byte(toJSON), &toList)
			_ = json.Unmarshal([]byte(ccJSON), &ccList)
			messages = append(messages, map[string]any{
				"id": id, "mailbox_id": mboxID, "folder": normFolder, "folder_name": mboxName,
				"thread_id": threadID, "rfc_message_id": rfcID,
				"from_addr": fromAddr, "to_addrs": toList, "cc_addrs": ccList,
				"subject": subject, "snippet": snippet, "body_text": bodyText,
				"size_bytes": sz, "has_attachment": hasAtt,
				"is_seen": isSeen, "is_flagged": isFlagged, "is_draft": isDraft,
				"smime_status": smime, "received_at": recvAt.UTC().Format(time.RFC3339),
			})
		}
	}
	return messages, rows.Err()
}

// handleAdminViewMailbox provides Zimbra-style read-only mailbox inspection with mandatory SHA-256 audit logging.
func (s *Server) handleAdminViewMailbox(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	targetID := chi.URLParam(r, "id")
	target, code, errMsg := s.authorizeViewMailTarget(r.Context(), actor, targetID)
	if errMsg != "" {
		respondError(w, code, errMsg)
		return
	}

	folderFilter := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("folder")))
	searchQ := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
	reason := strings.TrimSpace(r.URL.Query().Get("reason"))
	if reason == "" {
		reason = "Admin Console Zimbra View Mail inspection"
	}
	limit := 50
	if rawLim := strings.TrimSpace(r.URL.Query().Get("limit")); rawLim != "" {
		if parsed, err := strconv.Atoi(rawLim); err == nil && parsed > 0 && parsed <= 200 {
			limit = parsed
		}
	}

	query := `SELECT m.id, m.mailbox_id, COALESCE(mb.role, ''), COALESCE(mb.name, ''), m.thread_id, m.rfc_message_id,
		        m.from_addr, m.to_addrs_json, m.cc_addrs_json, m.subject, m.snippet, m.body_text,
		        m.size_bytes, m.has_attachment, m.is_seen, m.is_flagged, m.is_draft, m.smime_status, m.received_at
		 FROM messages m
		 JOIN mailboxes mb ON mb.id = m.mailbox_id
		 WHERE m.account_id = ?`
	args := []any{target.ID}
	if searchQ != "" {
		pat := "%" + searchQ + "%"
		query += ` AND (lower(m.subject) LIKE ? OR lower(m.from_addr) LIKE ? OR lower(m.body_text) LIKE ?)`
		args = append(args, pat, pat, pat)
	}
	query += ` ORDER BY m.received_at DESC LIMIT ` + strconv.Itoa(limit)

	messages, err := s.scanAdminMessages(r.Context(), query, folderFilter, args...)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	for _, m := range messages {
		if hasAtt, _ := m["has_attachment"].(bool); hasAtt {
			if mID, ok := m["id"].(string); ok {
				m["attachments"] = s.loadMessageAttachments(r.Context(), mID)
			}
		}
	}

	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "admin.view_mail",
		ResourceType: "mailbox", ResourceID: target.ID, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{
			"target_email": target.Email,
			"folder":       folderFilter,
			"search":       searchQ,
			"reason":       reason,
			"result_count": len(messages),
			"read_only":    true,
		},
	})

	respondJSON(w, http.StatusOK, map[string]any{
		"read_only": true,
		"account": map[string]any{
			"id":           target.ID,
			"email":        target.Email,
			"display_name": target.DisplayName,
			"role":         target.Role,
			"status":       target.Status,
			"quota_mb":     target.QuotaMB,
		},
		"folders":  s.loadTargetFolders(r.Context(), target.ID),
		"messages": messages,
	})
}

// handleAdminViewMessageEML exports an inspected message cleanly as RFC 5322 .eml with audit logging.
func (s *Server) handleAdminViewMessageEML(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	targetID := chi.URLParam(r, "id")
	msgID := chi.URLParam(r, "msgID")
	target, code, errMsg := s.authorizeViewMailTarget(r.Context(), actor, targetID)
	if errMsg != "" {
		respondError(w, code, errMsg)
		return
	}

	var fromAddr, toJSON, ccJSON, subject, bodyText, blobSHA, rfcID string
	var recvAt time.Time
	err := s.DB.QueryRow(r.Context(),
		`SELECT from_addr, to_addrs_json, cc_addrs_json, subject, body_text, blob_sha256, rfc_message_id, received_at
		 FROM messages WHERE id = ? AND account_id = ?`,
		msgID, target.ID,
	).Scan(&fromAddr, &toJSON, &ccJSON, &subject, &bodyText, &blobSHA, &rfcID, &recvAt)
	if err != nil {
		respondError(w, http.StatusNotFound, "message not found in target mailbox")
		return
	}

	var rawEML []byte
	if blobSHA != "" && s.CAS != nil {
		if fetched, fErr := s.CAS.GetContent(r.Context(), blobSHA); fErr == nil && len(fetched) > 0 {
			rawEML = fetched
		}
	}
	if len(rawEML) == 0 {
		var toList, ccList []string
		_ = json.Unmarshal([]byte(toJSON), &toList)
		_ = json.Unmarshal([]byte(ccJSON), &ccList)
		rawEML = buildOutboundRFC5322(fromAddr, toList, ccList, subject, bodyText, "", "normal", rfcID, false)
	}

	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "admin.view_mail_eml",
		ResourceType: "message", ResourceID: msgID, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]string{"target_email": target.Email, "subject": subject},
	})

	safeName := strings.Map(func(c rune) rune {
		if (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_' {
			return c
		}
		return '_'
	}, msgID)
	w.Header().Set("Content-Type", "message/rfc822; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="sparkmail-%s.eml"`, safeName))
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(rawEML)
}

func hashOneTimeToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

// handleCreateViewMailToken issues a single-use 60s CSPRNG token for launching :443 Webmail View Mail without sharing admin cookies.
func (s *Server) handleCreateViewMailToken(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	targetID := chi.URLParam(r, "id")
	target, code, errMsg := s.authorizeViewMailTarget(r.Context(), actor, targetID)
	if errMsg != "" {
		respondError(w, code, errMsg)
		return
	}
	var req struct {
		Reason string `json:"reason"`
	}
	_ = decodeJSONBody(w, r, &req, 4096)
	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		reason = "Admin delegated Zimbra View Mail session"
	}

	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		respondError(w, http.StatusInternalServerError, "failed generating CSPRNG token")
		return
	}
	rawToken := base64.RawURLEncoding.EncodeToString(buf)
	exp := time.Now().UTC().Add(60 * time.Second)
	_, err := s.DB.Exec(r.Context(),
		`INSERT INTO view_mail_tokens (token_hash, admin_account_id, target_account_id, reason, expires_at)
		 VALUES (?, ?, ?, ?, ?)`,
		hashOneTimeToken(rawToken), actor.AccountID, target.ID, reason, exp,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "admin.view_mail_token",
		ResourceType: "account", ResourceID: target.ID, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]string{"target_email": target.Email, "reason": reason},
	})

	respondJSON(w, http.StatusOK, map[string]any{
		"token":        rawToken,
		"expires_at":   exp.Format(time.RFC3339),
		"target_email": target.Email,
		"hash_param":   "#view_mail_token=" + rawToken,
	})
}

// handleExchangeViewMailToken redeems a single-use token on the Webmail plane returning a scoped bearer session without overwriting admin cookies.
func (s *Server) handleExchangeViewMailToken(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Token string `json:"token"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil || strings.TrimSpace(req.Token) == "" {
		respondError(w, http.StatusBadRequest, "view mail token required")
		return
	}
	tokenHash := hashOneTimeToken(strings.TrimSpace(req.Token))
	now := time.Now().UTC()

	var adminID, targetID, reason string
	var expiresAt time.Time
	var usedAt sql.NullTime
	err := s.DB.QueryRow(r.Context(),
		`SELECT admin_account_id, target_account_id, reason, expires_at, used_at
		 FROM view_mail_tokens WHERE token_hash = ?`,
		tokenHash,
	).Scan(&adminID, &targetID, &reason, &expiresAt, &usedAt)
	if err != nil || usedAt.Valid || now.After(expiresAt) {
		respondError(w, http.StatusUnauthorized, "view mail token is invalid, expired, or already used")
		return
	}

	updRes, uErr := s.DB.Exec(r.Context(),
		`UPDATE view_mail_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL`,
		now, tokenHash,
	)
	if uErr != nil {
		respondError(w, http.StatusInternalServerError, uErr.Error())
		return
	}
	if n, _ := updRes.RowsAffected(); n != 1 {
		respondError(w, http.StatusUnauthorized, "view mail token already redeemed")
		return
	}

	var orgID, domID, targetEmail, targetRole, targetStatus, adminEmail string
	if err := s.DB.QueryRow(r.Context(),
		`SELECT org_id, domain_id, email, role, status FROM accounts WHERE id = ? AND deleted_at IS NULL`,
		targetID,
	).Scan(&orgID, &domID, &targetEmail, &targetRole, &targetStatus); err != nil || targetStatus != "active" {
		respondError(w, http.StatusForbidden, "target account inactive or missing")
		return
	}
	_ = s.DB.QueryRow(r.Context(), `SELECT email FROM accounts WHERE id = ?`, adminID).Scan(&adminEmail)

	_ = s.Repo.EnsureDefaultMailboxes(r.Context(), targetID)
	sessTok, sess, sErr := s.Auth.CreateSession(r.Context(), targetID, adminID, clientIPFromCtx(r.Context()), r.UserAgent(), 1*time.Hour)
	if sErr != nil {
		respondError(w, http.StatusInternalServerError, "failed creating delegated session")
		return
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: adminID, ActorEmail: adminEmail, Action: "admin.view_mail_webmail_session",
		ResourceType: "account", ResourceID: targetID, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]string{"target_email": targetEmail, "session_id": sess.ID, "reason": reason},
	})

	respondJSON(w, http.StatusOK, map[string]any{
		"token":              sessTok,
		"csrf_token":         issueCSRFToken(),
		"impersonated_email": targetEmail,
		"user": s.buildAccountPayload(r, &core.ActorIdentity{
			AccountID: targetID,
			OrgID:     orgID,
			DomainID:  domID,
			Email:     targetEmail,
			Role:      targetRole,
		}, sess),
	})
}

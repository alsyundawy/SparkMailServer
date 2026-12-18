/*
 * handlers_webmail_collab.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	netmail "net/mail"
	"net/smtp"
	"strings"
	"time"

	"github.com/coder/websocket"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/collab"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/dav"
	"mail-hostname/backend/internal/mail"
	"mail-hostname/backend/internal/mail/sieve"
)

func (s *Server) handleMailFolders(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	rows, err := s.DB.Query(r.Context(), `SELECT id, name, role, next_uid FROM mailboxes WHERE account_id = ? ORDER BY name ASC`, actor.AccountID)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	folders := make([]map[string]any, 0)
	for rows.Next() {
		var id, name, role string
		var nextUID int64
		if err := rows.Scan(&id, &name, &role, &nextUID); err == nil {
			folders = append(folders, map[string]any{"id": id, "name": name, "role": role, "unread_count": max(nextUID-1, 0)})
		}
	}
	_ = rows.Err()
	respondJSON(w, http.StatusOK, map[string]any{"folders": folders})
}

func (s *Server) handleMailThreads(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	rows, err := s.DB.Query(r.Context(),
		`SELECT id, subject_normalized, last_message_at, message_count, unread_count
		 FROM threads WHERE account_id = ? ORDER BY last_message_at DESC LIMIT 100`,
		actor.AccountID,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	threads := make([]map[string]any, 0)
	for rows.Next() {
		var id, subj string
		var lastAt time.Time
		var mc, uc int
		if err := rows.Scan(&id, &subj, &lastAt, &mc, &uc); err == nil {
			threads = append(threads, map[string]any{"id": id, "subject": subj, "last_message_at": lastAt, "message_count": mc, "unread_count": uc})
		}
	}
	_ = rows.Err()
	respondJSON(w, http.StatusOK, map[string]any{"threads": threads})
}

func (s *Server) handleMailSearch(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	q := r.URL.Query().Get("q")
	hits, err := s.Search.SearchMessages(r.Context(), actor.AccountID, q, 50)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	if hits == nil {
		respondJSON(w, http.StatusOK, map[string]any{"hits": []any{}})
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"hits": hits})
}

const (
	clientPrefsScriptName = "__sparkmail_client_prefs__"
	headerContentType     = "Content-Type"
)

type webmailClientPrefs struct {
	HiddenSidebarTabs []string `json:"hidden_sidebar_tabs"`
	LayoutMode        string   `json:"layout_mode"`
	ReadingPane       string   `json:"reading_pane"`
	Density           string   `json:"density"`
	ConversationsOn   bool     `json:"conversations_on"`
	AutoLoadImages    bool     `json:"auto_load_images"`
	RequestMDN        bool     `json:"request_mdn"`
	DesktopAlerts     bool     `json:"desktop_alerts"`
}

func minPositiveInt64(a, b int64) int64 {
	if a > 0 && b > 0 {
		if a < b {
			return a
		}
		return b
	}
	if a > 0 {
		return a
	}
	return b
}

func (s *Server) queryMTAMaxMessageSizeKB(ctx context.Context) int64 {
	var maxKB int64
	_ = s.DB.QueryRow(ctx, `SELECT COALESCE(max_message_size_kb, 51200) FROM mta_global_settings WHERE id = 'default'`).Scan(&maxKB)
	if maxKB <= 0 {
		return 51200
	}
	return maxKB
}

func (s *Server) resolveSenderIdentityEmail(ctx context.Context, actor *core.ActorIdentity, requestedFrom string) (string, bool) {
	raw := strings.TrimSpace(requestedFrom)
	if raw == "" {
		return actor.Email, true
	}
	parsed, err := netmail.ParseAddress(raw)
	if err != nil || strings.TrimSpace(parsed.Address) == "" {
		return "", false
	}
	addr := strings.ToLower(strings.TrimSpace(parsed.Address))
	if strings.EqualFold(addr, actor.Email) {
		return addr, true
	}
	var ownedID string
	if s.DB.QueryRow(ctx,
		`SELECT id FROM account_identities WHERE account_id = ? AND LOWER(from_email) = ? LIMIT 1`,
		actor.AccountID, addr,
	).Scan(&ownedID) == nil && ownedID != "" {
		return addr, true
	}
	return "", false
}

func collectAllRecipients(to, cc, bcc []string) []string {
	seen := make(map[string]bool)
	out := make([]string, 0, len(to)+len(cc)+len(bcc))
	for _, list := range [][]string{to, cc, bcc} {
		for _, item := range list {
			trimmed := strings.TrimSpace(item)
			if trimmed == "" {
				continue
			}
			key := strings.ToLower(trimmed)
			if !seen[key] {
				seen[key] = true
				out = append(out, trimmed)
			}
		}
	}
	return out
}

func stripHeaderCRLF(v string) string {
	return strings.NewReplacer("\r", "", "\n", "", "\x00", "").Replace(v)
}

func stripBodyCRLF(v string) string {
	return strings.NewReplacer("\r\n", "\n", "\r", "", "\x00", "").Replace(v)
}

func buildOutboundRFC5322(fromAddr string, to, cc []string, subject, bodyText, bodyHTML, priority, msgID string, requestMDN bool) []byte {
	var b strings.Builder
	fmt.Fprintf(&b, "From: %s\r\n", stripHeaderCRLF(fromAddr))
	if len(to) > 0 {
		fmt.Fprintf(&b, "To: %s\r\n", stripHeaderCRLF(strings.Join(to, ", ")))
	}
	if len(cc) > 0 {
		fmt.Fprintf(&b, "Cc: %s\r\n", stripHeaderCRLF(strings.Join(cc, ", ")))
	}
	fmt.Fprintf(&b, "Subject: %s\r\n", stripHeaderCRLF(subject))
	fmt.Fprintf(&b, "Date: %s\r\n", time.Now().UTC().Format(time.RFC1123Z))
	fmt.Fprintf(&b, "Message-ID: <%s@sparkmail.local>\r\n", stripHeaderCRLF(msgID))
	fmt.Fprintf(&b, "MIME-Version: 1.0\r\n")
	switch priority {
	case "high":
		b.WriteString("X-Priority: 1\r\nImportance: High\r\n")
	case "low":
		b.WriteString("X-Priority: 5\r\nImportance: Low\r\n")
	}
	if requestMDN {
		fmt.Fprintf(&b, "Disposition-Notification-To: %s\r\n", stripHeaderCRLF(fromAddr))
	}
	if strings.TrimSpace(bodyHTML) != "" {
		boundary := "spkm-" + msgID[:8]
		safeBodyText := stripBodyCRLF(bodyText)
		safeBodyHTML := stripBodyCRLF(bodyHTML)
		fmt.Fprintf(&b, "Content-Type: multipart/alternative; boundary=%q\r\n\r\n", boundary)
		fmt.Fprintf(&b, "--%s\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n%s\r\n", boundary, safeBodyText)
		fmt.Fprintf(&b, "--%s\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n%s\r\n--%s--\r\n", boundary, safeBodyHTML, boundary)
		return []byte(b.String())
	}
	b.WriteString("Content-Type: text/plain; charset=UTF-8\r\n\r\n")
	b.WriteString(stripBodyCRLF(bodyText))
	b.WriteString("\r\n")
	return []byte(b.String())
}

func submitExternalSMTPLoopback(fromAddr string, externalRcpts []string, rawMsg []byte) error {
	if len(externalRcpts) == 0 {
		return nil
	}
	conn, err := net.DialTimeout("tcp", "127.0.0.1:25", 2*time.Second)
	if err != nil {
		return err
	}
	_ = conn.SetDeadline(time.Now().Add(8 * time.Second))
	c, err := smtp.NewClient(conn, "127.0.0.1")
	if err != nil {
		_ = conn.Close()
		return err
	}
	defer func() { _ = c.Close() }()
	if err := c.Hello("localhost"); err != nil {
		return err
	}
	if err := c.Mail(fromAddr); err != nil {
		return err
	}
	for _, rcpt := range externalRcpts {
		if parsed, pErr := netmail.ParseAddress(rcpt); pErr == nil && parsed.Address != "" {
			if err := c.Rcpt(strings.ToLower(strings.TrimSpace(parsed.Address))); err != nil {
				return err
			}
		}
	}
	wc, err := c.Data()
	if err != nil {
		return err
	}
	if _, err := wc.Write(rawMsg); err != nil {
		_ = wc.Close()
		return err
	}
	if err := wc.Close(); err != nil {
		return err
	}
	return c.Quit()
}

func filterExternalRecipients(allRcpts []string, localDelivered map[string]bool) []string {
	var external []string
	for _, rcpt := range allRcpts {
		if parsed, pErr := netmail.ParseAddress(rcpt); pErr == nil {
			addr := strings.ToLower(strings.TrimSpace(parsed.Address))
			if addr != "" && !localDelivered[addr] {
				external = append(external, addr)
			}
		}
	}
	return external
}

func (s *Server) handleMailSend(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		FromEmail  string   `json:"from_email"`
		To         []string `json:"to"`
		Cc         []string `json:"cc"`
		Bcc        []string `json:"bcc"`
		Subject    string   `json:"subject"`
		Body       string   `json:"body"`
		BodyHTML   string   `json:"body_html"`
		Priority   string   `json:"priority"`
		RequestMDN bool     `json:"read_receipt_requested"`
	}
	if err := decodeJSONBody(w, r, &req, 4*1024*1024); err != nil {
		respondError(w, http.StatusBadRequest, "invalid send payload")
		return
	}
	fromAddr, ok := s.resolveSenderIdentityEmail(r.Context(), actor, req.FromEmail)
	if !ok {
		respondError(w, http.StatusForbidden, "sender identity does not belong to this mailbox")
		return
	}
	allRcpts := collectAllRecipients(req.To, req.Cc, req.Bcc)
	if err := mail.ValidateOutboundSubmission(fromAddr, allRcpts, req.Subject); err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	pol, polErr := s.Repo.ResolveEffectiveMailboxPolicy(r.Context(), actor.AccountID)
	if polErr == nil && pol != nil && pol.MaxRecipientsPerMsg > 0 && len(allRcpts) > pol.MaxRecipientsPerMsg {
		respondError(w, http.StatusBadRequest, fmt.Sprintf("recipient count (%d) exceeds COS limit (%d)", len(allRcpts), pol.MaxRecipientsPerMsg))
		return
	}
	var polMaxBytes int64
	if polErr == nil && pol != nil {
		polMaxBytes = pol.MaxMsgBytes
	}
	effectiveMax := minPositiveInt64(polMaxBytes, s.queryMTAMaxMessageSizeKB(r.Context())*1024)
	if effectiveMax > 0 && int64(len(req.Body)+len(req.BodyHTML)+len(req.Subject)) > effectiveMax {
		respondError(w, http.StatusRequestEntityTooLarge, fmt.Sprintf("message size exceeds policy limit (%d bytes)", effectiveMax))
		return
	}

	msgID := uuid.NewString()
	localDelivered := s.recordWebmailSentAndDeliverLocal(
		r.Context(), actor.AccountID, fromAddr, actor.DomainID,
		req.To, req.Cc, allRcpts, req.Subject, req.Body,
	)
	externalRcpts := filterExternalRecipients(allRcpts, localDelivered)
	relayStatus := "sent"
	relayDetail := "Dispatched via SparkMail Composer"
	if len(externalRcpts) > 0 {
		rawMIME := buildOutboundRFC5322(fromAddr, req.To, req.Cc, req.Subject, req.Body, req.BodyHTML, req.Priority, msgID, req.RequestMDN)
		if err := submitExternalSMTPLoopback(fromAddr, externalRcpts, rawMIME); err != nil {
			relayStatus = "queued"
			relayDetail = "Queued for Postfix MTA outbound submission"
		} else {
			relayStatus = "relayed"
			relayDetail = fmt.Sprintf("Submitted to Postfix MTA (%d external recipient(s))", len(externalRcpts))
		}
	}
	_, _ = s.DB.Exec(r.Context(),
		`INSERT INTO mail_tracking_events (id, domain_id, queue_id, message_id, sender, recipient, status, detail)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		uuid.NewString(), actor.DomainID, msgID[:10], msgID, fromAddr, allRcpts[0], relayStatus, relayDetail,
	)
	respondJSON(w, http.StatusAccepted, map[string]any{"message_id": msgID, "status": "queued", "relay": relayStatus})
}

func (s *Server) handleGetVisualSieve(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	name, rules, compiled := s.loadUserSieveRules(r.Context(), actor.AccountID)
	respondJSON(w, http.StatusOK, map[string]any{
		"name":           name,
		"rules":          rules,
		"compiled_sieve": compiled,
	})
}

func (s *Server) handleVisualSieve(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	pol, polErr := s.Repo.ResolveEffectiveMailboxPolicy(r.Context(), actor.AccountID)
	if polErr == nil && pol != nil && !pol.SieveEnabled {
		respondError(w, http.StatusForbidden, "Sieve filtering is disabled by your mail administrator (COS policy)")
		return
	}
	var req struct {
		Name  string                `json:"name"`
		Rules []sieve.FilterRuleAST `json:"rules"`
	}
	if err := decodeJSONBody(w, r, &req, 65536); err != nil {
		respondError(w, http.StatusBadRequest, "invalid sieve rules")
		return
	}
	compiled, err := sieve.CompileVisualRulesToSieve(req.Rules)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	astJSON, _ := json.Marshal(req.Rules)
	if req.Name == "" || req.Name == clientPrefsScriptName {
		req.Name = "sparkmail-rules"
	}
	_, err = s.DB.Exec(r.Context(),
		`INSERT INTO sieve_scripts (id, account_id, name, ast_json, compiled_sieve, is_active, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(account_id, name) DO UPDATE SET ast_json = excluded.ast_json, compiled_sieve = excluded.compiled_sieve, is_active = excluded.is_active, updated_at = excluded.updated_at`,
		uuid.NewString(), actor.AccountID, req.Name, string(astJSON), compiled, true, time.Now().UTC(),
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"name": req.Name, "rules": req.Rules, "compiled_sieve": compiled})
}

func (s *Server) resolveDomainAndMailHost(ctx context.Context, actor *core.ActorIdentity) (string, string) {
	var domName string
	_ = s.DB.QueryRow(ctx, `SELECT domain_name FROM domains WHERE id = ?`, actor.DomainID).Scan(&domName)
	if domName == "" {
		if _, after, ok := strings.Cut(actor.Email, "@"); ok {
			domName = after
		}
	}
	if domName == "" {
		domName = "localhost"
	}
	return domName, "mail." + domName
}

func defaultClientPrefs() webmailClientPrefs {
	return webmailClientPrefs{
		HiddenSidebarTabs: []string{},
		LayoutMode:        "three-pane",
		ReadingPane:       "right",
		Density:           "comfortable",
		ConversationsOn:   true,
		AutoLoadImages:    false,
		RequestMDN:        false,
		DesktopAlerts:     true,
	}
}

func sanitizeHiddenSidebarTabs(tabs []string) []string {
	allowed := map[string]bool{
		"shared-inbox": true,
		"calendar":     true,
		"tasks":        true,
		"contacts":     true,
		"briefcase":    true,
	}
	seen := make(map[string]bool)
	out := make([]string, 0, len(tabs))
	for _, tab := range tabs {
		if allowed[tab] && !seen[tab] {
			seen[tab] = true
			out = append(out, tab)
		}
	}
	return out
}

func (s *Server) loadClientPrefs(ctx context.Context, accountID string) webmailClientPrefs {
	prefs := defaultClientPrefs()
	var raw string
	err := s.DB.QueryRow(ctx,
		`SELECT ast_json FROM sieve_scripts WHERE account_id = ? AND name = ?`,
		accountID, clientPrefsScriptName,
	).Scan(&raw)
	if err == nil && raw != "" {
		_ = json.Unmarshal([]byte(raw), &prefs)
	}
	prefs.HiddenSidebarTabs = sanitizeHiddenSidebarTabs(prefs.HiddenSidebarTabs)
	if prefs.LayoutMode == "" {
		prefs.LayoutMode = "three-pane"
	}
	if prefs.ReadingPane == "" {
		prefs.ReadingPane = "right"
	}
	if prefs.Density == "" {
		prefs.Density = "comfortable"
	}
	return prefs
}

func (s *Server) loadUserSieveRules(ctx context.Context, accountID string) (string, []sieve.FilterRuleAST, string) {
	var name, astRaw, compiled string
	err := s.DB.QueryRow(ctx,
		`SELECT name, ast_json, compiled_sieve FROM sieve_scripts
		 WHERE account_id = ? AND name != ? ORDER BY updated_at DESC LIMIT 1`,
		accountID, clientPrefsScriptName,
	).Scan(&name, &astRaw, &compiled)
	rules := make([]sieve.FilterRuleAST, 0)
	if err != nil {
		return "sparkmail-rules", rules, ""
	}
	if astRaw != "" {
		_ = json.Unmarshal([]byte(astRaw), &rules)
	}
	return name, rules, compiled
}

func (s *Server) loadUserAutoresponder(ctx context.Context, accountID string) map[string]any {
	var sub, body string
	var days int
	var en bool
	err := s.DB.QueryRow(ctx, `SELECT subject, body_text, days_interval, enabled FROM vacations WHERE account_id = ?`, accountID).
		Scan(&sub, &body, &days, &en)
	if err != nil {
		days = 7
	}
	if days <= 0 {
		days = 7
	}
	return map[string]any{"subject": sub, "body_text": body, "days_interval": days, "enabled": en}
}

func (s *Server) loadUserIdentities(ctx context.Context, accountID string) []map[string]any {
	rows, err := s.DB.Query(ctx,
		`SELECT id, display_name, from_email, reply_to, signature_html, is_default
		 FROM account_identities WHERE account_id = ? ORDER BY is_default DESC, created_at ASC`,
		accountID,
	)
	list := make([]map[string]any, 0)
	if err != nil {
		return list
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id, disp, fromEmail, replyTo, sig string
		var isDef bool
		if scanErr := rows.Scan(&id, &disp, &fromEmail, &replyTo, &sig, &isDef); scanErr == nil {
			list = append(list, map[string]any{
				"id":             id,
				"display_name":   disp,
				"from_email":     fromEmail,
				"reply_to":       replyTo,
				"signature_html": sig,
				"is_default":     isDef,
			})
		}
	}
	_ = rows.Err()
	return list
}

func (s *Server) loadUserAppPasswords(ctx context.Context, accountID string) []map[string]any {
	rows, err := s.DB.Query(ctx,
		`SELECT id, name, scopes_json, last_used_at, created_at FROM auth_devices
		 WHERE account_id = ? AND kind = 'app_password' AND revoked_at IS NULL ORDER BY created_at DESC`,
		accountID,
	)
	list := make([]map[string]any, 0)
	if err != nil {
		return list
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id, name, scopesJSON string
		var lastUsed *time.Time
		var created time.Time
		if scanErr := rows.Scan(&id, &name, &scopesJSON, &lastUsed, &created); scanErr == nil {
			var scopes []string
			_ = json.Unmarshal([]byte(scopesJSON), &scopes)
			if scopes == nil {
				scopes = []string{}
			}
			list = append(list, map[string]any{
				"id":           id,
				"name":         name,
				"scopes":       scopes,
				"last_used_at": lastUsed,
				"created_at":   created,
			})
		}
	}
	_ = rows.Err()
	return list
}

func (s *Server) buildClientConfigPayload(r *http.Request, actor *core.ActorIdentity, sess *auth.Session) map[string]any {
	pol, _ := s.Repo.ResolveEffectiveMailboxPolicy(r.Context(), actor.AccountID)
	domName, mailHost := s.resolveDomainAndMailHost(r.Context(), actor)
	mtaMaxKB := s.queryMTAMaxMessageSizeKB(r.Context())
	var polMaxBytes int64
	if pol != nil {
		polMaxBytes = pol.MaxMsgBytes
	}
	sieveName, sieveRules, compiledSieve := s.loadUserSieveRules(r.Context(), actor.AccountID)

	currentSessID := ""
	if sess != nil {
		currentSessID = sess.ID
	}
	sessions := make([]map[string]any, 0)
	if rows, err := s.DB.Query(r.Context(),
		`SELECT id, ip_address, user_agent, expires_at, created_at FROM user_sessions
		 WHERE account_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC`,
		actor.AccountID, time.Now().UTC(),
	); err == nil {
		defer func() { _ = rows.Close() }()
		for rows.Next() {
			var id, ip, ua string
			var exp, created time.Time
			if scanErr := rows.Scan(&id, &ip, &ua, &exp, &created); scanErr == nil {
				sessions = append(sessions, map[string]any{
					"id": id, "ip_address": ip, "user_agent": ua,
					"expires_at": exp, "created_at": created, "is_current": id == currentSessID,
				})
			}
		}
		_ = rows.Err()
	}

	return map[string]any{
		"account": s.buildAccountPayload(r, actor, sess),
		"policy":  pol,
		"server": map[string]any{
			"host":                    mailHost,
			"domain":                  domName,
			"max_message_size_kb":     mtaMaxKB,
			"effective_max_msg_bytes": minPositiveInt64(polMaxBytes, mtaMaxKB*1024),
			"ports": map[string]int{
				"imap":   993,
				"pop3":   995,
				"smtp":   587,
				"jmap":   443,
				"caldav": 443,
			},
		},
		"preferences": s.loadClientPrefs(r.Context(), actor.AccountID),
		"sieve": map[string]any{
			"name":           sieveName,
			"rules":          sieveRules,
			"compiled_sieve": compiledSieve,
		},
		"autoresponder": s.loadUserAutoresponder(r.Context(), actor.AccountID),
		"identities":    s.loadUserIdentities(r.Context(), actor.AccountID),
		"app_passwords": s.loadUserAppPasswords(r.Context(), actor.AccountID),
		"sessions":      sessions,
	}
}

func (s *Server) handleGetClientConfig(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	sess := sessionFromCtx(r.Context())
	respondJSON(w, http.StatusOK, s.buildClientConfigPayload(r, actor, sess))
}

func (s *Server) upsertDefaultIdentitySignature(ctx context.Context, actor *core.ActorIdentity, sigHTML string) {
	res, _ := s.DB.Exec(ctx,
		`UPDATE account_identities SET signature_html = ? WHERE account_id = ? AND is_default = ?`,
		sigHTML, actor.AccountID, true,
	)
	if res == nil {
		return
	}
	if n, _ := res.RowsAffected(); n > 0 {
		return
	}
	var disp string
	_ = s.DB.QueryRow(ctx, `SELECT display_name FROM accounts WHERE id = ?`, actor.AccountID).Scan(&disp)
	if disp == "" {
		disp = actor.Email
	}
	_, _ = s.DB.Exec(ctx,
		`INSERT INTO account_identities (id, account_id, display_name, from_email, signature_html, is_default)
		 VALUES (?, ?, ?, ?, ?, ?)`,
		uuid.NewString(), actor.AccountID, disp, actor.Email, sigHTML, true,
	)
}

func (s *Server) saveClientPrefsRecord(ctx context.Context, accountID string, prefs *webmailClientPrefs) {
	if prefs == nil {
		return
	}
	prefs.HiddenSidebarTabs = sanitizeHiddenSidebarTabs(prefs.HiddenSidebarTabs)
	prefsBytes, _ := json.Marshal(prefs)
	_, _ = s.DB.Exec(ctx,
		`INSERT INTO sieve_scripts (id, account_id, name, ast_json, compiled_sieve, is_active, updated_at)
		 VALUES (?, ?, ?, ?, '', ?, ?)
		 ON CONFLICT(account_id, name) DO UPDATE SET ast_json = excluded.ast_json, updated_at = excluded.updated_at`,
		uuid.NewString(), accountID, clientPrefsScriptName, string(prefsBytes), false, time.Now().UTC(),
	)
}

func (s *Server) handleSaveClientConfig(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	sess := sessionFromCtx(r.Context())
	var req struct {
		Locale        string              `json:"locale"`
		Theme         string              `json:"theme"`
		SignatureHTML *string             `json:"signature_html"`
		Preferences   *webmailClientPrefs `json:"preferences"`
	}
	if err := decodeJSONBody(w, r, &req, 32768); err != nil {
		respondError(w, http.StatusBadRequest, "invalid client configuration payload")
		return
	}
	if req.Locale == "en" || req.Locale == "id" {
		_, _ = s.DB.Exec(r.Context(), `UPDATE accounts SET locale = ? WHERE id = ?`, req.Locale, actor.AccountID)
	}
	if req.Theme == "dark" || req.Theme == "light" || req.Theme == "system" {
		_, _ = s.DB.Exec(r.Context(), `UPDATE accounts SET theme = ? WHERE id = ?`, req.Theme, actor.AccountID)
	}
	s.saveClientPrefsRecord(r.Context(), actor.AccountID, req.Preferences)
	if req.SignatureHTML != nil {
		s.upsertDefaultIdentitySignature(r.Context(), actor, *req.SignatureHTML)
	}
	respondJSON(w, http.StatusOK, s.buildClientConfigPayload(r, actor, sess))
}

func (s *Server) handleOwnAutoresponder(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodGet {
		respondJSON(w, http.StatusOK, s.loadUserAutoresponder(r.Context(), actor.AccountID))
		return
	}
	var req struct {
		Subject      string `json:"subject"`
		BodyText     string `json:"body_text"`
		DaysInterval int    `json:"days_interval"`
		Enabled      bool   `json:"enabled"`
	}
	if err := decodeJSONBody(w, r, &req, 32768); err != nil {
		respondError(w, http.StatusBadRequest, "invalid autoresponder payload")
		return
	}
	if req.DaysInterval <= 0 || req.DaysInterval > 90 {
		req.DaysInterval = 7
	}
	var domName, localPart string
	_ = s.DB.QueryRow(r.Context(),
		`SELECT d.domain_name, a.local_part FROM accounts a JOIN domains d ON d.id = a.domain_id WHERE a.id = ?`,
		actor.AccountID,
	).Scan(&domName, &localPart)

	_, _ = s.DB.Exec(r.Context(),
		`INSERT INTO vacations (id, account_id, subject, body_text, days_interval, enabled, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(account_id) DO UPDATE SET
			subject = excluded.subject, body_text = excluded.body_text, days_interval = excluded.days_interval,
			enabled = excluded.enabled, updated_at = excluded.updated_at`,
		uuid.NewString(), actor.AccountID, req.Subject, req.BodyText, req.DaysInterval, req.Enabled, time.Now().UTC(),
	)
	if s.Agent != nil && domName != "" && localPart != "" {
		if rpc, aErr := s.Agent.Service(); aErr == nil {
			_, _ = rpc.ManageAutoresponder(r.Context(), &agentv1.ManageAutoresponderRequest{
				DomainName: domName, LocalPart: localPart, Subject: req.Subject, BodyText: req.BodyText,
				Enabled: req.Enabled, DaysInterval: uint32(min(req.DaysInterval, 90)), // #nosec G115 -- clamped [1,90]
			})
		}
	}
	respondJSON(w, http.StatusOK, s.loadUserAutoresponder(r.Context(), actor.AccountID))
}

type ownIdentityPayload struct {
	DisplayName   string `json:"display_name"`
	FromEmail     string `json:"from_email"`
	ReplyTo       string `json:"reply_to"`
	SignatureHTML string `json:"signature_html"`
	IsDefault     bool   `json:"is_default"`
}

func validateOwnIdentityPayload(req *ownIdentityPayload) (disp, fromEmail, replyEmail string, errMsg string) {
	disp = strings.TrimSpace(req.DisplayName)
	if disp == "" || strings.ContainsAny(disp, "\r\n\x00") {
		return "", "", "", "valid display_name is required"
	}
	parsedFrom, pErr := netmail.ParseAddress(strings.TrimSpace(req.FromEmail))
	if pErr != nil || parsedFrom.Address == "" || strings.ContainsAny(parsedFrom.Address, "\r\n\t \x00") {
		return "", "", "", "valid from_email is required"
	}
	fromEmail = strings.ToLower(parsedFrom.Address)
	rawReply := strings.TrimSpace(req.ReplyTo)
	if rawReply != "" {
		parsedReply, rErr := netmail.ParseAddress(rawReply)
		if rErr != nil || parsedReply.Address == "" || strings.ContainsAny(parsedReply.Address, "\r\n\t \x00") {
			return "", "", "", "invalid reply_to email"
		}
		replyEmail = strings.ToLower(parsedReply.Address)
	}
	return disp, fromEmail, replyEmail, ""
}

func (s *Server) handleOwnIdentities(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodDelete {
		id := chi.URLParam(r, "id")
		res, err := s.DB.Exec(r.Context(), `DELETE FROM account_identities WHERE id = ? AND account_id = ? AND is_default = ?`, id, actor.AccountID, false)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			respondError(w, http.StatusNotFound, "identity not found or cannot delete default identity")
			return
		}
		respondJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	var req ownIdentityPayload
	if err := decodeJSONBody(w, r, &req, 32768); err != nil {
		respondError(w, http.StatusBadRequest, "invalid identity payload")
		return
	}
	disp, fromEmail, replyEmail, errMsg := validateOwnIdentityPayload(&req)
	if errMsg != "" {
		respondError(w, http.StatusBadRequest, errMsg)
		return
	}
	if req.IsDefault {
		_, _ = s.DB.Exec(r.Context(), `UPDATE account_identities SET is_default = ? WHERE account_id = ?`, false, actor.AccountID)
	}
	id := uuid.NewString()
	_, err := s.DB.Exec(r.Context(),
		`INSERT INTO account_identities (id, account_id, display_name, from_email, reply_to, signature_html, is_default)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		id, actor.AccountID, disp, fromEmail, replyEmail, req.SignatureHTML, req.IsDefault,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	respondJSON(w, http.StatusCreated, map[string]any{
		"id":             id,
		"display_name":   disp,
		"from_email":     fromEmail,
		"reply_to":       replyEmail,
		"signature_html": req.SignatureHTML,
		"is_default":     req.IsDefault,
	})
}

func (s *Server) handleAutodiscoverXML(w http.ResponseWriter, r *http.Request) {
	email := r.URL.Query().Get("email")
	if email == "" {
		email = "user@" + r.Host
	}
	host := "mail." + strings.Split(email, "@")[min(1, len(strings.Split(email, "@"))-1)]
	w.Header().Set(headerContentType, "application/xml; charset=utf-8")
	_, _ = w.Write([]byte(mail.RenderOutlookAutodiscoverXML(email, host))) // #nosec G705 -- all interpolated XML fields escaped with html.EscapeString
}

func (s *Server) handleMobileConfigDownload(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	_, dom, _ := strings.Cut(actor.Email, "@")
	w.Header().Set(headerContentType, "application/x-apple-aspen-config")
	w.Header().Set("Content-Disposition", `attachment; filename="sparkmail-profile.mobileconfig"`)
	_, _ = w.Write([]byte(mail.RenderAppleMobileConfig(actor.Email, actor.Email, "mail."+dom)))
}

func (s *Server) handleSharedInboxes(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodPost {
		var req struct {
			Address             string `json:"address"`
			DisplayName         string `json:"display_name"`
			SLAFirstResponseMin int    `json:"sla_first_response_min"`
			SLAResolutionMin    int    `json:"sla_resolution_min"`
		}
		if err := decodeJSONBody(w, r, &req, 16384); err != nil {
			respondError(w, http.StatusBadRequest, "invalid shared inbox payload")
			return
		}
		si, err := s.Collab.CreateSharedInbox(r.Context(), actor.DomainID, req.Address, req.DisplayName, req.SLAFirstResponseMin, req.SLAResolutionMin)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusCreated, si)
		return
	}
	rows, err := s.DB.Query(r.Context(), `SELECT id, domain_id, address, display_name, sla_first_response_min, sla_resolution_min FROM shared_inboxes WHERE active = ?`, true)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	list := make([]collab.SharedInbox, 0)
	for rows.Next() {
		var si collab.SharedInbox
		if err := rows.Scan(&si.ID, &si.DomainID, &si.Address, &si.DisplayName, &si.SLAFirstResponseMin, &si.SLAResolutionMin); err == nil {
			if actor.IsGlobalAdmin() || si.DomainID == actor.DomainID {
				list = append(list, si)
			}
		}
	}
	_ = rows.Err()
	respondJSON(w, http.StatusOK, map[string]any{"shared_inboxes": list})
}

func (s *Server) ensureDefaultSharedInboxForDomain(ctx context.Context, domainID string) string {
	var siID string
	if s.DB.QueryRow(ctx, `SELECT id FROM shared_inboxes WHERE domain_id = ? AND active = TRUE ORDER BY created_at ASC LIMIT 1`, domainID).Scan(&siID) == nil && siID != "" {
		return siID
	}
	var domName string
	_ = s.DB.QueryRow(ctx, `SELECT domain_name FROM domains WHERE id = ?`, domainID).Scan(&domName)
	if domName == "" {
		domName = "sparkmail.local"
	}
	siID = uuid.NewString()
	_, err := s.DB.Exec(ctx,
		`INSERT INTO shared_inboxes (id, domain_id, address, display_name, sla_first_response_min, sla_resolution_min, active)
		 VALUES (?, ?, ?, 'Team Shared Inbox', 60, 480, TRUE)`,
		siID, domainID, "team@"+domName,
	)
	if err != nil {
		return ""
	}
	return siID
}

func (s *Server) handleThreadComments(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	threadID := chi.URLParam(r, "threadID")
	if r.Method == http.MethodPost {
		var req struct {
			SharedInboxID string   `json:"shared_inbox_id"`
			Body          string   `json:"body"`
			Mentions      []string `json:"mentions"`
		}
		if err := decodeJSONBody(w, r, &req, 32768); err != nil {
			respondError(w, http.StatusBadRequest, "invalid comment")
			return
		}
		sharedInboxID := strings.TrimSpace(req.SharedInboxID)
		if sharedInboxID == "" || sharedInboxID == "team-inbox" {
			sharedInboxID = s.ensureDefaultSharedInboxForDomain(r.Context(), actor.DomainID)
		} else {
			var found string
			if s.DB.QueryRow(r.Context(), `SELECT id FROM shared_inboxes WHERE id = ? AND domain_id = ?`, sharedInboxID, actor.DomainID).Scan(&found) != nil || found == "" {
				sharedInboxID = s.ensureDefaultSharedInboxForDomain(r.Context(), actor.DomainID)
			}
		}
		if sharedInboxID == "" {
			respondError(w, http.StatusBadRequest, "no active shared inbox available for thread collaboration")
			return
		}
		c, err := s.Collab.AddInternalComment(r.Context(), sharedInboxID, threadID, actor.AccountID, req.Body, req.Mentions)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusCreated, c)
		return
	}
	comments, err := s.Collab.ListInternalComments(r.Context(), threadID)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if comments == nil {
		comments = make([]collab.InternalComment, 0)
	}
	respondJSON(w, http.StatusOK, map[string]any{"comments": comments})
}

func (s *Server) resolveCalendarIDForAccount(ctx context.Context, accountID, requestedID string) (string, error) {
	calID := strings.TrimSpace(requestedID)
	if calID != "" && calID != "cal-work" && calID != "personal" {
		var owned string
		if err := s.DB.QueryRow(ctx, `SELECT id FROM calendars WHERE id = ? AND account_id = ?`, calID, accountID).Scan(&owned); err == nil && owned != "" {
			return owned, nil
		}
	}
	return s.ensureAccountDefaultCalendar(ctx, accountID)
}

func (s *Server) listAccountCalendars(ctx context.Context, accountID string) []map[string]any {
	if _, err := s.ensureAccountDefaultCalendar(ctx, accountID); err != nil {
		return []map[string]any{}
	}
	rows, err := s.DB.Query(ctx,
		`SELECT id, name, color, timezone, is_resource FROM calendars WHERE account_id = ? ORDER BY created_at ASC`,
		accountID,
	)
	if err != nil {
		return []map[string]any{}
	}
	defer func() { _ = rows.Close() }()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var id, name, color, tz string
		var isRes bool
		if rows.Scan(&id, &name, &color, &tz, &isRes) == nil {
			out = append(out, map[string]any{
				"id": id, "name": name, "color": color, "timezone": tz, "is_resource": isRes,
			})
		}
	}
	_ = rows.Err()
	return out
}

func (s *Server) handleCalendarEvents(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodDelete {
		evID := strings.TrimPrefix(strings.TrimSpace(chi.URLParam(r, "id")), "srv-ev-")
		res, err := s.DB.Exec(r.Context(),
			`DELETE FROM calendar_events WHERE id = ? AND calendar_id IN (SELECT id FROM calendars WHERE account_id = ?)`,
			evID, actor.AccountID,
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if res != nil {
			if n, _ := res.RowsAffected(); n == 0 {
				respondError(w, http.StatusNotFound, "calendar event not found")
				return
			}
		}
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}
	if r.Method == http.MethodPost {
		var req struct {
			CalendarID string `json:"calendar_id"`
			Summary    string `json:"summary"`
			Location   string `json:"location"`
			Start      string `json:"dtstart"`
			End        string `json:"dtend"`
			RRule      string `json:"rrule"`
		}
		if err := decodeJSONBody(w, r, &req, 16384); err != nil {
			respondError(w, http.StatusBadRequest, "invalid event payload")
			return
		}
		st, err := time.Parse(time.RFC3339, req.Start)
		if err != nil {
			respondError(w, http.StatusBadRequest, "invalid dtstart")
			return
		}
		en, err := time.Parse(time.RFC3339, req.End)
		if err != nil {
			respondError(w, http.StatusBadRequest, "invalid dtend")
			return
		}
		resolvedCalID, cErr := s.resolveCalendarIDForAccount(r.Context(), actor.AccountID, req.CalendarID)
		if cErr != nil {
			respondError(w, http.StatusInternalServerError, cErr.Error())
			return
		}
		ev, err := s.DAV.UpsertEvent(r.Context(), dav.CalendarEvent{
			CalendarID: resolvedCalID, Summary: req.Summary, Location: req.Location, DTStart: st, DTEnd: en, RRule: req.RRule,
		}, "")
		if err != nil {
			respondError(w, http.StatusConflict, err.Error())
			return
		}
		respondJSON(w, http.StatusCreated, ev)
		return
	}
	calendars := s.listAccountCalendars(r.Context(), actor.AccountID)
	rows, err := s.DB.Query(r.Context(),
		`SELECT e.id, e.calendar_id, e.uid, e.summary, e.location, e.dtstart, e.dtend, e.rrule, e.etag, e.status
		 FROM calendar_events e JOIN calendars c ON c.id = e.calendar_id WHERE c.account_id = ? ORDER BY e.dtstart ASC LIMIT 200`,
		actor.AccountID,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	events := make([]dav.CalendarEvent, 0)
	for rows.Next() {
		var ev dav.CalendarEvent
		if err := rows.Scan(&ev.ID, &ev.CalendarID, &ev.UID, &ev.Summary, &ev.Location, &ev.DTStart, &ev.DTEnd, &ev.RRule, &ev.ETag, &ev.Status); err == nil {
			events = append(events, ev)
		}
	}
	_ = rows.Err()
	respondJSON(w, http.StatusOK, map[string]any{"calendars": calendars, "events": events})
}

func (s *Server) handleBriefcase(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodGet {
		rows, err := s.DB.Query(r.Context(),
			`SELECT id, path, filename, content_type, size_bytes, current_version, updated_at
			 FROM briefcase_files WHERE account_id = ? ORDER BY updated_at DESC LIMIT 200`,
			actor.AccountID,
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		defer func() { _ = rows.Close() }()
		files := make([]map[string]any, 0)
		for rows.Next() {
			var id, p, fn, ct string
			var ua time.Time
			var sz int64
			var ver int
			if err := rows.Scan(&id, &p, &fn, &ct, &sz, &ver, &ua); err == nil {
				files = append(files, map[string]any{
					"id": id, "path": p, "filename": fn, "content_type": ct,
					"size_bytes": sz, "version_num": ver, "updated_at": ua.UTC().Format(time.RFC3339),
				})
			}
		}
		_ = rows.Err()
		respondJSON(w, http.StatusOK, map[string]any{"files": files})
		return
	}
	if s.CAS == nil {
		respondError(w, http.StatusServiceUnavailable, "CAS blob storage unavailable")
		return
	}
	var req struct {
		Path        string `json:"path"`
		ContentType string `json:"content_type"`
		Content     string `json:"content"`
	}
	if err := decodeJSONBody(w, r, &req, 4*1024*1024); err != nil {
		respondError(w, http.StatusBadRequest, "invalid upload")
		return
	}
	bf, err := s.DAV.PutBriefcaseFile(r.Context(), s.CAS, actor.AccountID, actor.OrgID, req.Path, req.ContentType, []byte(req.Content))
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	respondJSON(w, http.StatusCreated, bf)
}

func (s *Server) handlePresenceWebSocket(w http.ResponseWriter, r *http.Request) {
	if !ValidateWSOrigin(r) {
		respondError(w, http.StatusForbidden, "CSWSH blocked: untrusted WebSocket Origin")
		return
	}
	conn, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	defer func() { _ = conn.Close(websocket.StatusNormalClosure, "bye") }()
	_ = conn.Write(r.Context(), websocket.MessageText, []byte(`{"type":"presence_connected","status":"ok"}`))
	for {
		mt, payload, rErr := conn.Read(r.Context())
		if rErr != nil {
			return
		}
		if err := conn.Write(r.Context(), mt, payload); err != nil {
			return
		}
	}
}

func (s *Server) handleEDiscovery(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	q := r.URL.Query().Get("q")
	domFilter := actor.DomainID
	if actor.IsGlobalAdmin() {
		domFilter = r.URL.Query().Get("domain_id")
	}
	hits, err := mail.SearchEDiscovery(r.Context(), s.DB, domFilter, q, 100)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if r.URL.Query().Get("export") == "zip" {
		zipBytes, err := mail.ExportMessagesZIP(hits)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.Header().Set(headerContentType, "application/zip")
		w.Header().Set("Content-Disposition", `attachment; filename="ediscovery-export.zip"`)
		_, _ = w.Write(zipBytes) // #nosec G705 -- binary application/zip download stream
		return
	}
	if hits == nil {
		hits = make([]mail.EDiscoveryMatch, 0)
	}
	respondJSON(w, http.StatusOK, map[string]any{"hits": hits})
}

func (s *Server) handleDMARCReports(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var req struct {
			XML string `json:"xml"`
		}
		if err := decodeJSONBody(w, r, &req, 4*1024*1024); err != nil {
			respondError(w, http.StatusBadRequest, "invalid JSON")
			return
		}
		sum, err := mail.ParseDMARCAggregateXML([]byte(req.XML))
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		_, err = s.DB.Exec(r.Context(),
			`INSERT INTO dmarc_reports (id, domain_name, org_name, report_id, date_begin, date_end, total_count, spf_pass, dkim_pass)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			uuid.NewString(), sum.Domain, sum.OrgName, sum.ReportID,
			time.Unix(sum.BeginUnix, 0).UTC(), time.Unix(sum.EndUnix, 0).UTC(),
			sum.TotalCount, sum.SPFPass, sum.DKIMPass,
		)
		if err != nil {
			respondError(w, http.StatusConflict, fmt.Sprintf("duplicate or invalid DMARC report: %v", err))
			return
		}
		respondJSON(w, http.StatusCreated, sum)
		return
	}
	rows, err := s.DB.Query(r.Context(),
		`SELECT id, domain_name, org_name, report_id, total_count, spf_pass, dkim_pass, created_at FROM dmarc_reports ORDER BY created_at DESC LIMIT 100`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	reports := make([]map[string]any, 0)
	for rows.Next() {
		var id, dom, org, rid, ca string
		var tot, spf, dkim int
		if err := rows.Scan(&id, &dom, &org, &rid, &tot, &spf, &dkim, &ca); err == nil {
			reports = append(reports, map[string]any{
				"id": id, "domain": dom, "org_name": org, "report_id": rid,
				"total": tot, "spf_pass": spf, "dkim_pass": dkim, "created_at": ca,
			})
		}
	}
	_ = rows.Err()
	respondJSON(w, http.StatusOK, map[string]any{"reports": reports})
}

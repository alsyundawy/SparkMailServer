/*
 * handlers_webmail_sync.go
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
	"net/http"
	netmail "net/mail"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/gateway"
)

func (s *Server) ensureAccountDefaultCalendar(ctx context.Context, accountID string) (string, error) {
	var calID string
	if err := s.DB.QueryRow(ctx, `SELECT id FROM calendars WHERE account_id = ? ORDER BY created_at ASC LIMIT 1`, accountID).Scan(&calID); err == nil && calID != "" {
		return calID, nil
	}
	calID = uuid.NewString()
	_, err := s.DB.Exec(ctx,
		`INSERT INTO calendars (id, account_id, name, color, timezone, is_resource) VALUES (?, ?, 'Personal', '#2563EB', 'UTC', FALSE)`,
		calID, accountID,
	)
	return calID, err
}

func (s *Server) ensureAccountDefaultAddressBook(ctx context.Context, accountID, orgID string) (string, error) {
	var abID string
	if err := s.DB.QueryRow(ctx, `SELECT id FROM address_books WHERE account_id = ? AND is_gal = FALSE ORDER BY created_at ASC LIMIT 1`, accountID).Scan(&abID); err == nil && abID != "" {
		return abID, nil
	}
	abID = uuid.NewString()
	_, err := s.DB.Exec(ctx,
		`INSERT INTO address_books (id, account_id, org_id, name, is_gal) VALUES (?, ?, ?, 'Personal Contacts', FALSE)`,
		abID, accountID, orgID,
	)
	return abID, err
}

func (s *Server) insertLocalMailboxCopy(
	ctx context.Context,
	accountID, mailboxID, fromAddr string,
	to, cc []string,
	subject, bodyText string,
	isSeen bool,
) (string, error) {
	now := time.Now().UTC()
	threadID := uuid.NewString()
	msgID := uuid.NewString()
	if to == nil {
		to = []string{}
	}
	if cc == nil {
		cc = []string{}
	}
	toJSON, _ := json.Marshal(to)
	ccJSON, _ := json.Marshal(cc)
	snip := strings.TrimSpace(bodyText)
	if len(snip) > 160 {
		snip = snip[:160]
	}
	unread := 1
	if isSeen {
		unread = 0
	}
	_, _ = s.DB.Exec(ctx,
		`INSERT INTO threads (id, account_id, subject_normalized, participant_summary_json, last_message_at, message_count, unread_count)
		 VALUES (?, ?, ?, ?, ?, 1, ?)`,
		threadID, accountID, subject, string(toJSON), now, unread,
	)
	_, err := s.DB.Exec(ctx,
		`INSERT INTO messages (id, account_id, mailbox_id, thread_id, rfc_message_id, from_addr, to_addrs_json, cc_addrs_json, subject, snippet, body_text, size_bytes, is_seen, received_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		msgID, accountID, mailboxID, threadID, "<"+msgID+"@sparkmail.local>", fromAddr, string(toJSON), string(ccJSON), subject, snip, bodyText, len(bodyText)+len(subject), isSeen, now,
	)
	if err != nil {
		return "", err
	}
	_, _ = s.DB.Exec(ctx,
		`INSERT INTO messages_fts (message_id, account_id, from_addr, to_addrs_json, subject, body_text) VALUES (?, ?, ?, ?, ?, ?)`,
		msgID, accountID, fromAddr, string(toJSON), subject, bodyText,
	)
	_, _ = s.DB.Exec(ctx, `UPDATE mailboxes SET next_uid = next_uid + 1 WHERE id = ?`, mailboxID)
	return msgID, nil
}

func (s *Server) recordWebmailSentAndDeliverLocal(
	ctx context.Context,
	actorID, actorEmail, actorDomainID string,
	to, cc, allRcpts []string,
	subject, bodyText string,
) map[string]bool {
	_ = actorDomainID
	localDelivered := make(map[string]bool)
	_ = s.Repo.EnsureDefaultMailboxes(ctx, actorID)
	var sentMboxID string
	if err := s.DB.QueryRow(ctx,
		`SELECT id FROM mailboxes WHERE account_id = ? AND (lower(role) = 'sent' OR lower(name) = 'sent') LIMIT 1`,
		actorID,
	).Scan(&sentMboxID); err == nil && sentMboxID != "" {
		_, _ = s.insertLocalMailboxCopy(ctx, actorID, sentMboxID, actorEmail, to, cc, subject, bodyText, true)
	}

	// Local delivery fast-path inside SparkMailServer store so internal colleagues receive mail immediately in Webmail too.
	seenRcpt := make(map[string]bool)
	for _, rcptRaw := range allRcpts {
		parsed, pErr := netmail.ParseAddress(strings.TrimSpace(rcptRaw))
		if pErr != nil {
			continue
		}
		rcptAddr := strings.ToLower(strings.TrimSpace(parsed.Address))
		if rcptAddr == "" || seenRcpt[rcptAddr] {
			continue
		}
		seenRcpt[rcptAddr] = true

		var rcptID, rcptDomID string
		if err := s.DB.QueryRow(ctx,
			`SELECT id, domain_id FROM accounts WHERE LOWER(email) = ? AND status = 'active' AND deleted_at IS NULL`,
			rcptAddr,
		).Scan(&rcptID, &rcptDomID); err != nil || rcptID == "" {
			continue
		}
		localDelivered[rcptAddr] = true
		if rcptID == actorID {
			continue
		}
		_ = s.Repo.EnsureDefaultMailboxes(ctx, rcptID)
		var inboxID string
		if err := s.DB.QueryRow(ctx,
			`SELECT id FROM mailboxes WHERE account_id = ? AND (lower(role) = 'inbox' OR lower(name) = 'inbox') LIMIT 1`,
			rcptID,
		).Scan(&inboxID); err == nil && inboxID != "" {
			if mID, insErr := s.insertLocalMailboxCopy(ctx, rcptID, inboxID, actorEmail, to, cc, subject, bodyText, false); insErr == nil {
				_, _ = s.DB.Exec(ctx,
					`INSERT INTO mail_tracking_events (id, domain_id, queue_id, message_id, sender, recipient, status, detail)
					 VALUES (?, ?, ?, ?, ?, ?, 'delivered', 'Delivered locally via SparkMailServer Webmail')`,
					uuid.NewString(), rcptDomID, mID[:10], mID, actorEmail, rcptAddr,
				)
			}
		}
	}
	return localDelivered
}

func mapMailboxRoleToWebmailFolder(role, name string) string {
	switch strings.ToLower(strings.TrimSpace(role)) {
	case "inbox", "sent", "drafts", "trash", "archive":
		return strings.ToLower(strings.TrimSpace(role))
	case "junk", "spam":
		return "spam"
	}
	switch strings.ToLower(strings.TrimSpace(name)) {
	case "inbox":
		return "inbox"
	case "sent":
		return "sent"
	case "drafts":
		return "drafts"
	case "junk", "spam":
		return "spam"
	case "trash":
		return "trash"
	case "archive":
		return "archive"
	default:
		return strings.TrimSpace(name)
	}
}

func (s *Server) handleMailMessages(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	rows, err := s.DB.Query(r.Context(),
		`SELECT m.id, m.mailbox_id, COALESCE(mb.role, ''), COALESCE(mb.name, ''), m.thread_id,
		        m.from_addr, m.to_addrs_json, m.cc_addrs_json, m.subject, m.snippet, m.body_text,
		        m.size_bytes, m.has_attachment, m.is_seen, m.is_flagged, m.is_draft, m.smime_status, m.received_at
		 FROM messages m
		 JOIN mailboxes mb ON mb.id = m.mailbox_id
		 WHERE m.account_id = ?
		 ORDER BY m.received_at DESC LIMIT 200`,
		actor.AccountID,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	messages := make([]map[string]any, 0)
	for rows.Next() {
		var id, mboxID, mboxRole, mboxName, threadID, fromAddr, toJSON, ccJSON, subject, snippet, bodyText, smimeStatus string
		var sizeBytes int64
		var hasAtt, isSeen, isFlagged, isDraft bool
		var recvAt time.Time
		if rows.Scan(&id, &mboxID, &mboxRole, &mboxName, &threadID, &fromAddr, &toJSON, &ccJSON, &subject, &snippet, &bodyText, &sizeBytes, &hasAtt, &isSeen, &isFlagged, &isDraft, &smimeStatus, &recvAt) == nil {
			var toList, ccList []string
			_ = json.Unmarshal([]byte(toJSON), &toList)
			_ = json.Unmarshal([]byte(ccJSON), &ccList)
			messages = append(messages, map[string]any{
				"id": id, "mailbox_id": mboxID, "folder": mapMailboxRoleToWebmailFolder(mboxRole, mboxName),
				"thread_id": threadID, "from_addr": fromAddr, "to_addrs": toList, "cc_addrs": ccList,
				"subject": subject, "snippet": snippet, "body_text": bodyText, "size_bytes": sizeBytes,
				"has_attachment": hasAtt, "is_seen": isSeen, "is_flagged": isFlagged, "is_draft": isDraft,
				"smime_status": smimeStatus, "received_at": recvAt.UTC().Format(time.RFC3339),
			})
		}
	}
	_ = rows.Err()
	respondJSON(w, http.StatusOK, map[string]any{"messages": messages})
}

func (s *Server) handleCreateMailFolder(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		Name string `json:"name"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil || strings.TrimSpace(req.Name) == "" {
		respondError(w, http.StatusBadRequest, "folder name required")
		return
	}
	name := strings.TrimSpace(req.Name)
	id := uuid.NewString()
	_, err := s.DB.Exec(r.Context(),
		`INSERT INTO mailboxes (id, account_id, name, role) VALUES (?, ?, ?, 'custom')`,
		id, actor.AccountID, name,
	)
	if err != nil {
		respondError(w, http.StatusConflict, err.Error())
		return
	}
	respondJSON(w, http.StatusCreated, map[string]any{"id": id, "name": name, "role": "custom"})
}

func (s *Server) handleMailMessageMutate(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var threadID string
	err := s.DB.QueryRow(r.Context(), `SELECT thread_id FROM messages WHERE id = ? AND account_id = ?`, id, actor.AccountID).Scan(&threadID)
	if err != nil {
		respondError(w, http.StatusNotFound, "message not found")
		return
	}
	if r.Method == http.MethodDelete {
		_, _ = s.DB.Exec(r.Context(), `DELETE FROM messages WHERE id = ? AND account_id = ?`, id, actor.AccountID)
		_, _ = s.DB.Exec(r.Context(), `DELETE FROM messages_fts WHERE message_id = ? AND account_id = ?`, id, actor.AccountID)
		_, _ = s.DB.Exec(r.Context(),
			`UPDATE threads
			 SET message_count = CASE WHEN message_count > 0 THEN message_count - 1 ELSE 0 END,
			     unread_count = (SELECT COUNT(*) FROM messages WHERE thread_id = ? AND is_seen = FALSE)
			 WHERE id = ?`,
			threadID, threadID,
		)
		_, _ = s.DB.Exec(r.Context(), `DELETE FROM threads WHERE id = ? AND message_count <= 0`, threadID)
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}
	var req struct {
		IsSeen    *bool   `json:"is_seen"`
		IsFlagged *bool   `json:"is_flagged"`
		Folder    *string `json:"folder"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil {
		respondError(w, http.StatusBadRequest, "invalid message update payload")
		return
	}
	if req.IsSeen != nil {
		_, _ = s.DB.Exec(r.Context(), `UPDATE messages SET is_seen = ? WHERE id = ? AND account_id = ?`, *req.IsSeen, id, actor.AccountID)
	}
	if req.IsFlagged != nil {
		_, _ = s.DB.Exec(r.Context(), `UPDATE messages SET is_flagged = ? WHERE id = ? AND account_id = ?`, *req.IsFlagged, id, actor.AccountID)
	}
	if req.Folder != nil && strings.TrimSpace(*req.Folder) != "" {
		target := strings.ToLower(strings.TrimSpace(*req.Folder))
		if target == "spam" {
			target = "junk"
		}
		var mboxID string
		if s.DB.QueryRow(r.Context(),
			`SELECT id FROM mailboxes WHERE account_id = ? AND (lower(role) = ? OR lower(name) = ?) LIMIT 1`,
			actor.AccountID, target, strings.ToLower(strings.TrimSpace(*req.Folder)),
		).Scan(&mboxID) == nil && mboxID != "" {
			_, _ = s.DB.Exec(r.Context(), `UPDATE messages SET mailbox_id = ? WHERE id = ? AND account_id = ?`, mboxID, id, actor.AccountID)
		}
	}
	_, _ = s.DB.Exec(r.Context(),
		`UPDATE threads SET unread_count = (SELECT COUNT(*) FROM messages WHERE thread_id = ? AND is_seen = FALSE) WHERE id = ?`,
		threadID, threadID,
	)
	respondJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleOwnQuarantinePost(w http.ResponseWriter, r *http.Request, recipientEmail string) {
	var req struct {
		QID    string `json:"qid"`
		Action string `json:"action"` // release | delete
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil || strings.TrimSpace(req.QID) == "" {
		respondError(w, http.StatusBadRequest, "qid required")
		return
	}
	var recID string
	if err := s.DB.QueryRow(r.Context(),
		`SELECT id FROM quarantine_items WHERE qid = ? AND LOWER(recipient) = LOWER(?) AND status = 'quarantined'`,
		req.QID, recipientEmail,
	).Scan(&recID); err != nil {
		respondError(w, http.StatusNotFound, "quarantine item not found for mailbox")
		return
	}
	act := "released"
	agentAct := "release"
	if strings.EqualFold(req.Action, "delete") {
		act = "deleted"
		agentAct = "delete"
	}
	if s.Agent != nil {
		if rpc, aErr := s.Agent.Service(); aErr == nil {
			_, _ = rpc.ManageRspamdQuarantine(r.Context(), &agentv1.ManageRspamdQuarantineRequest{Action: agentAct, Qid: req.QID})
		}
	}
	_ = gateway.UpdateQuarantineStatus(r.Context(), s.DB, req.QID, act)
	respondJSON(w, http.StatusOK, map[string]any{"ok": true, "qid": req.QID, "status": act})
}

func (s *Server) handleOwnQuarantine(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodPost {
		s.handleOwnQuarantinePost(w, r, actor.Email)
		return
	}

	rows, err := s.DB.Query(r.Context(),
		`SELECT qid, sender, subject, score, status, created_at FROM quarantine_items
		 WHERE LOWER(recipient) = LOWER(?) AND status = 'quarantined' ORDER BY created_at DESC LIMIT 50`,
		actor.Email,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	items := make([]map[string]any, 0)
	for rows.Next() {
		var qid, sender, subj, st string
		var createdAt time.Time
		var score float64
		if rows.Scan(&qid, &sender, &subj, &score, &st, &createdAt) == nil {
			items = append(items, map[string]any{
				"qid": qid, "sender": sender, "subject": subj, "score": score, "status": st,
				"created_at": createdAt.UTC().Format(time.RFC3339),
			})
		}
	}
	_ = rows.Err()
	respondJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) upsertOwnContact(w http.ResponseWriter, r *http.Request, accountID, orgID string) {
	var req struct {
		ID         string `json:"id"`
		Name       string `json:"name"`
		Email      string `json:"email"`
		Phone      string `json:"phone"`
		Company    string `json:"company"`
		Department string `json:"department"`
		Role       string `json:"role"`
		Group      string `json:"group"`
		Favorite   bool   `json:"favorite"`
		Notes      string `json:"notes"`
	}
	if err := decodeJSONBody(w, r, &req, 16384); err != nil {
		respondError(w, http.StatusBadRequest, "invalid contact payload")
		return
	}
	abID, err := s.ensureAccountDefaultAddressBook(r.Context(), accountID, orgID)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if id == "" {
		id = strings.TrimSpace(req.ID)
	}
	if id == "" {
		id = uuid.NewString()
	}
	metaBytes, _ := json.Marshal(req)
	_, err = s.DB.Exec(r.Context(),
		`INSERT INTO contacts (id, address_book_id, uid, full_name, primary_email, vcard_raw, etag, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(address_book_id, uid) DO UPDATE SET full_name = excluded.full_name, primary_email = excluded.primary_email, vcard_raw = excluded.vcard_raw, etag = excluded.etag, updated_at = excluded.updated_at`,
		id, abID, id, strings.TrimSpace(req.Name), strings.ToLower(strings.TrimSpace(req.Email)), string(metaBytes), uuid.NewString()[:12], time.Now().UTC(),
	)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"id": id, "name": req.Name, "email": req.Email})
}

func (s *Server) listOwnPersonalContacts(ctx context.Context, accountID string) []map[string]any {
	contacts := make([]map[string]any, 0)
	rows, err := s.DB.Query(ctx,
		`SELECT c.id, c.full_name, c.primary_email, c.vcard_raw
		 FROM contacts c
		 JOIN address_books ab ON ab.id = c.address_book_id
		 WHERE ab.account_id = ?
		 ORDER BY c.full_name ASC`,
		accountID,
	)
	if err != nil {
		return contacts
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id, name, email, raw string
		if rows.Scan(&id, &name, &email, &raw) != nil {
			continue
		}
		meta := map[string]any{"id": id, "name": name, "email": email, "group": "all", "is_gal": false}
		var parsed map[string]any
		if json.Unmarshal([]byte(raw), &parsed) == nil {
			for _, k := range []string{"phone", "company", "department", "role", "group", "favorite", "notes"} {
				if v, ok := parsed[k]; ok {
					meta[k] = v
				}
			}
		}
		contacts = append(contacts, meta)
	}
	_ = rows.Err()
	return contacts
}

func (s *Server) appendGALEntries(ctx context.Context, orgID string, contacts []map[string]any) []map[string]any {
	if galRows, gErr := s.DB.Query(ctx,
		`SELECT id, email, COALESCE(NULLIF(display_name, ''), local_part), role FROM accounts
		 WHERE org_id = ? AND status = 'active' AND deleted_at IS NULL ORDER BY email ASC LIMIT 250`,
		orgID,
	); gErr == nil {
		defer func() { _ = galRows.Close() }()
		for galRows.Next() {
			var id, email, disp, role string
			if galRows.Scan(&id, &email, &disp, &role) != nil {
				continue
			}
			_, dom, _ := strings.Cut(email, "@")
			contacts = append(contacts, map[string]any{
				"id": "gal-acc-" + id, "name": disp, "email": email, "company": dom,
				"role": role, "group": "colleagues", "favorite": false, "is_gal": true,
			})
		}
		_ = galRows.Err()
	}

	if dlRows, dErr := s.DB.Query(ctx,
		`SELECT dl.id, dl.address, COALESCE(NULLIF(dl.display_name, ''), dl.address)
		 FROM distribution_lists dl
		 JOIN domains d ON d.id = dl.domain_id
		 WHERE d.org_id = ? AND dl.active = TRUE AND dl.hide_from_gal = FALSE ORDER BY dl.address ASC LIMIT 100`,
		orgID,
	); dErr == nil {
		defer func() { _ = dlRows.Close() }()
		for dlRows.Next() {
			var id, addr, disp string
			if dlRows.Scan(&id, &addr, &disp) != nil {
				continue
			}
			contacts = append(contacts, map[string]any{
				"id": "gal-dl-" + id, "name": disp, "email": addr, "company": "Distribution List",
				"role": "Mailing List", "group": "distribution", "favorite": false, "is_gal": true,
			})
		}
		_ = dlRows.Err()
	}
	return contacts
}

func (s *Server) handleContactsAndGAL(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodDelete {
		id := chi.URLParam(r, "id")
		_, err := s.DB.Exec(r.Context(),
			`DELETE FROM contacts WHERE id = ? AND address_book_id IN (SELECT id FROM address_books WHERE account_id = ?)`,
			id, actor.AccountID,
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}
	if r.Method == http.MethodPost || r.Method == http.MethodPut {
		s.upsertOwnContact(w, r, actor.AccountID, actor.OrgID)
		return
	}
	contacts := s.listOwnPersonalContacts(r.Context(), actor.AccountID)
	contacts = s.appendGALEntries(r.Context(), actor.OrgID, contacts)
	respondJSON(w, http.StatusOK, map[string]any{"contacts": contacts})
}

func (s *Server) upsertTaskOrNote(w http.ResponseWriter, r *http.Request, accountID string) {
	var req struct {
		ID        string `json:"id"`
		Kind      string `json:"kind"` // task | note
		Title     string `json:"title"`
		DueDate   string `json:"due_date"`
		Priority  int    `json:"priority"`
		Completed bool   `json:"completed"`
		Category  string `json:"category"`
		Content   string `json:"content"`
		Color     string `json:"color"`
		Pinned    bool   `json:"pinned"`
	}
	if err := decodeJSONBody(w, r, &req, 16384); err != nil {
		respondError(w, http.StatusBadRequest, "invalid task payload")
		return
	}
	calID, cErr := s.ensureAccountDefaultCalendar(r.Context(), accountID)
	if cErr != nil {
		respondError(w, http.StatusInternalServerError, cErr.Error())
		return
	}
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if id == "" {
		id = strings.TrimSpace(req.ID)
	}
	if id == "" {
		id = uuid.NewString()
	}
	pct := 0
	status := "NEEDS-ACTION"
	if req.Completed {
		status = "COMPLETED"
		pct = 100
	}
	if r.Method == http.MethodPatch && req.Title == "" && req.Content == "" {
		_, _ = s.DB.Exec(r.Context(),
			`UPDATE tasks SET status = ?, percent_complete = ?, updated_at = ? WHERE id = ? AND calendar_id IN (SELECT id FROM calendars WHERE account_id = ?)`,
			status, pct, time.Now().UTC(), id, accountID,
		)
		respondJSON(w, http.StatusOK, map[string]any{"id": id, "completed": req.Completed})
		return
	}
	if req.Kind == "note" {
		status = "NOTE"
	}
	rawMeta, _ := json.Marshal(req)
	_, err := s.DB.Exec(r.Context(),
		`INSERT INTO tasks (id, calendar_id, uid, summary, priority, percent_complete, status, vtodo_raw, etag, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(calendar_id, uid) DO UPDATE SET summary = excluded.summary, priority = excluded.priority, percent_complete = excluded.percent_complete, status = excluded.status, vtodo_raw = excluded.vtodo_raw, updated_at = excluded.updated_at`,
		id, calID, id, strings.TrimSpace(req.Title), max(req.Priority, 1), pct, status, string(rawMeta), uuid.NewString()[:12], time.Now().UTC(),
	)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"id": id})
}

func (s *Server) handleTasksAndNotes(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodDelete {
		id := chi.URLParam(r, "id")
		_, _ = s.DB.Exec(r.Context(),
			`DELETE FROM tasks WHERE id = ? AND calendar_id IN (SELECT id FROM calendars WHERE account_id = ?)`,
			id, actor.AccountID,
		)
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}
	if r.Method == http.MethodPost || r.Method == http.MethodPatch {
		s.upsertTaskOrNote(w, r, actor.AccountID)
		return
	}

	rows, err := s.DB.Query(r.Context(),
		`SELECT t.id, t.summary, t.priority, t.percent_complete, t.status, t.vtodo_raw, t.updated_at
		 FROM tasks t
		 JOIN calendars c ON c.id = t.calendar_id
		 WHERE c.account_id = ?
		 ORDER BY t.updated_at DESC LIMIT 200`,
		actor.AccountID,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	tasksList := make([]map[string]any, 0)
	notesList := make([]map[string]any, 0)
	for rows.Next() {
		var id, summary, status, raw string
		var upd time.Time
		var prio, pct int
		if rows.Scan(&id, &summary, &prio, &pct, &status, &raw, &upd) != nil {
			continue
		}
		var parsed map[string]any
		_ = json.Unmarshal([]byte(raw), &parsed)
		updISO := upd.UTC().Format(time.RFC3339)
		if status == "NOTE" {
			notesList = append(notesList, map[string]any{
				"id": id, "title": summary, "content": parsed["content"], "color": parsed["color"],
				"pinned": parsed["pinned"], "updated_at": updISO,
			})
			continue
		}
		tasksList = append(tasksList, map[string]any{
			"id": id, "title": summary, "priority": prio, "completed": status == "COMPLETED" || pct == 100,
			"due_date": parsed["due_date"], "category": parsed["category"], "updated_at": updISO,
		})
	}
	_ = rows.Err()
	respondJSON(w, http.StatusOK, map[string]any{"tasks": tasksList, "notes": notesList})
}

func sanitizeDownloadFilename(name string) string {
	clean := strings.NewReplacer("\"", "", "\r", "", "\n", "", "/", "_", "\\", "_").Replace(strings.TrimSpace(name))
	if clean == "" {
		return "briefcase-file.bin"
	}
	return clean
}

func (s *Server) handleBriefcaseItem(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	if r.Method == http.MethodGet {
		var filename, contentType, digest string
		if err := s.DB.QueryRow(r.Context(),
			`SELECT filename, content_type, blob_sha256 FROM briefcase_files WHERE id = ? AND account_id = ?`,
			id, actor.AccountID,
		).Scan(&filename, &contentType, &digest); err != nil {
			respondError(w, http.StatusNotFound, "briefcase file not found")
			return
		}
		if s.CAS == nil {
			respondError(w, http.StatusServiceUnavailable, "CAS blob storage unavailable")
			return
		}
		data, err := s.CAS.GetContent(r.Context(), digest)
		if err != nil {
			respondError(w, http.StatusNotFound, "briefcase content unavailable")
			return
		}
		if strings.TrimSpace(contentType) == "" {
			contentType = "application/octet-stream"
		}
		w.Header().Set(headerContentType, contentType)
		w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, sanitizeDownloadFilename(filename)))
		_, _ = w.Write(data)
		return
	}
	if r.Method == http.MethodDelete {
		res, err := s.DB.Exec(r.Context(), `DELETE FROM briefcase_files WHERE id = ? AND account_id = ?`, id, actor.AccountID)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			respondError(w, http.StatusNotFound, "briefcase file not found")
			return
		}
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}
	var owned string
	if err := s.DB.QueryRow(r.Context(), `SELECT id FROM briefcase_files WHERE id = ? AND account_id = ?`, id, actor.AccountID).Scan(&owned); err != nil {
		respondError(w, http.StatusNotFound, "briefcase file not found")
		return
	}
	tok, err := s.DAV.CreateBriefcaseShareLink(r.Context(), id, 72*time.Hour, 25)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	respondJSON(w, http.StatusCreated, map[string]any{"share_token": tok, "expires_hours": 72})
}

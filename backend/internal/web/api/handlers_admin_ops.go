/*
 * handlers_admin_ops.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/mail"
	"strings"
	"time"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/drivers"
	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/core"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

func (s *Server) handleUpdateDomainRoutingAndDisclaimer(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var orgID, domName string
	if err := s.DB.QueryRow(r.Context(), `SELECT org_id, domain_name FROM domains WHERE id = ?`, id).Scan(&orgID, &domName); err != nil {
		respondError(w, http.StatusNotFound, "domain not found")
		return
	}
	if !actor.CanWriteDomain(orgID, id) {
		respondError(w, http.StatusForbidden, "forbidden")
		return
	}
	var req struct {
		RoutingMode             string   `json:"routing_mode"`
		RoutingNexthop          string   `json:"routing_nexthop"`
		OutboundIP              string   `json:"outbound_ip"`
		DisclaimerEnabled       bool     `json:"disclaimer_enabled"`
		DisclaimerHTML          string   `json:"disclaimer_html"`
		DisclaimerText          string   `json:"disclaimer_text"`
		DisclaimerExclusions    []string `json:"disclaimer_exclusions"`
		QuarantineDigestEnabled bool     `json:"quarantine_digest_enabled"`
		QuarantineDigestFreq    string   `json:"quarantine_digest_freq"`
		CatchallAddress         string   `json:"catchall_address"`
	}
	if err := decodeJSONBody(w, r, &req, 65536); err != nil {
		respondError(w, http.StatusBadRequest, "invalid domain settings payload")
		return
	}
	rmode := strings.ToLower(strings.TrimSpace(req.RoutingMode))
	switch rmode {
	case "", "auto", "local", "backup_mx", "remote":
		if rmode == "" {
			rmode = "auto"
		}
	default:
		respondError(w, http.StatusBadRequest, "invalid routing_mode")
		return
	}
	dfreq := strings.ToLower(strings.TrimSpace(req.QuarantineDigestFreq))
	if dfreq != "weekly" {
		dfreq = "daily"
	}
	exclRaw, _ := json.Marshal(req.DisclaimerExclusions)

	_, err := s.DB.Exec(r.Context(),
		`UPDATE domains SET
			routing_mode = ?, routing_nexthop = ?, outbound_ip = ?,
			disclaimer_enabled = ?, disclaimer_html = ?, disclaimer_text = ?, disclaimer_exclusions_json = ?,
			quarantine_digest_enabled = ?, quarantine_digest_freq = ?, catchall_address = ?
		 WHERE id = ?`,
		rmode, strings.TrimSpace(req.RoutingNexthop), strings.TrimSpace(req.OutboundIP),
		req.DisclaimerEnabled, req.DisclaimerHTML, req.DisclaimerText, string(exclRaw),
		req.QuarantineDigestEnabled, dfreq, strings.TrimSpace(req.CatchallAddress), id,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	// Auto-reconcile transport map entry when backup_mx or remote routing is selected
	if (rmode == "backup_mx" || rmode == "remote") && strings.TrimSpace(req.RoutingNexthop) != "" {
		_, _ = s.DB.Exec(r.Context(),
			`INSERT INTO transport_maps (id, domain_id, domain_pattern, nexthop, tls_policy, backup_mx)
			 VALUES (?, ?, ?, ?, 'may', ?)
			 ON CONFLICT(domain_pattern) DO UPDATE SET nexthop = excluded.nexthop, backup_mx = excluded.backup_mx`,
			uuid.NewString(), id, domName, strings.TrimSpace(req.RoutingNexthop), rmode == "backup_mx",
		)
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "domain.settings_update",
		ResourceType: "domain", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{"routing_mode": rmode, "disclaimer_enabled": req.DisclaimerEnabled},
	})
	respondJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleManageDLMembers(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	dlID := chi.URLParam(r, "id")
	var domID, orgID, addr, modMode string
	err := s.DB.QueryRow(r.Context(),
		`SELECT dl.domain_id, d.org_id, dl.address, dl.moderation_mode
		 FROM distribution_lists dl JOIN domains d ON d.id = dl.domain_id
		 WHERE dl.id = ?`, dlID,
	).Scan(&domID, &orgID, &addr, &modMode)
	if err != nil {
		respondError(w, http.StatusNotFound, "distribution list not found")
		return
	}
	if !actor.CanWriteDomain(orgID, domID) {
		respondError(w, http.StatusForbidden, "forbidden")
		return
	}

	if r.Method == http.MethodGet {
		rows, qErr := s.DB.Query(r.Context(),
			`SELECT id, member_email, member_role FROM distribution_list_members WHERE dl_id = ? ORDER BY member_email ASC`, dlID,
		)
		if qErr != nil {
			respondError(w, http.StatusInternalServerError, qErr.Error())
			return
		}
		defer func() { _ = rows.Close() }()
		members := make([]map[string]string, 0)
		for rows.Next() {
			var mid, mEmail, mRole string
			if rows.Scan(&mid, &mEmail, &mRole) == nil {
				members = append(members, map[string]string{"id": mid, "member_email": mEmail, "member_role": mRole})
			}
		}
		if rErr := rows.Err(); rErr != nil {
			respondError(w, http.StatusInternalServerError, rErr.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]any{"address": addr, "moderation_mode": modMode, "members": members})
		return
	}

	if r.Method == http.MethodPatch {
		var req struct {
			ModerationMode string `json:"moderation_mode"`
			SendAsAllowed  *bool  `json:"send_as_allowed"`
			Active         *bool  `json:"active"`
		}
		if err := decodeJSONBody(w, r, &req, 8192); err != nil {
			respondError(w, http.StatusBadRequest, "invalid DL update payload")
			return
		}
		mode := strings.ToLower(strings.TrimSpace(req.ModerationMode))
		switch mode {
		case "none", "open", "members_only", "moderated", "moderator_only":
		default:
			respondError(w, http.StatusBadRequest, "invalid moderation_mode")
			return
		}
		_, _ = s.DB.Exec(r.Context(), `UPDATE distribution_lists SET moderation_mode = ? WHERE id = ?`, mode, dlID)
		if req.Active != nil {
			_, _ = s.DB.Exec(r.Context(), `UPDATE distribution_lists SET active = ? WHERE id = ?`, *req.Active, dlID)
		}
		respondJSON(w, http.StatusOK, map[string]any{"ok": true, "moderation_mode": mode})
		return
	}

	if r.Method == http.MethodDelete {
		memberID := chi.URLParam(r, "memberId")
		if memberID == "" {
			memberID = r.URL.Query().Get("email")
		}
		if memberID == "" {
			respondError(w, http.StatusBadRequest, "member ID or email required")
			return
		}
		if err := s.Repo.RemoveDistributionListMember(r.Context(), dlID, memberID); err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
		return
	}

	// POST single member or CSV bulk
	var singleReq struct {
		MemberEmail string `json:"member_email"`
		MemberRole  string `json:"member_role"`
		CSVText     string `json:"csv_text"`
	}
	if err := decodeJSONBody(w, r, &singleReq, 512*1024); err != nil {
		respondError(w, http.StatusBadRequest, "invalid payload")
		return
	}

	if singleReq.MemberEmail != "" {
		role := singleReq.MemberRole
		if role == "" {
			role = "member"
		}
		if err := s.Repo.AddDistributionListMember(r.Context(), dlID, singleReq.MemberEmail, role); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusCreated, map[string]string{"status": "added", "member_email": singleReq.MemberEmail})
		return
	}

	imported := 0
	for raw := range strings.SplitSeq(strings.ReplaceAll(singleReq.CSVText, "\r\n", "\n"), "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		parts := strings.Split(line, ",")
		email := strings.TrimSpace(parts[0])
		if strings.EqualFold(email, "email") || strings.EqualFold(email, "member_email") {
			continue
		}
		role := "member"
		if len(parts) > 1 && strings.TrimSpace(parts[1]) != "" {
			role = strings.ToLower(strings.TrimSpace(parts[1]))
		}
		if s.Repo.AddDistributionListMember(r.Context(), dlID, email, role) == nil {
			imported++
		}
	}
	respondJSON(w, http.StatusOK, map[string]any{"ok": true, "imported": imported})
}

func (s *Server) handleAccountFoldersAndPrune(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var orgID, domID, email string
	if err := s.DB.QueryRow(r.Context(), `SELECT org_id, domain_id, email FROM accounts WHERE id = ? AND deleted_at IS NULL`, id).Scan(&orgID, &domID, &email); err != nil {
		respondError(w, http.StatusNotFound, "account not found")
		return
	}
	if !actor.CanAccessAccount(id, orgID, domID, false) {
		respondError(w, http.StatusForbidden, "forbidden")
		return
	}

	if r.Method == http.MethodPost {
		if !actor.CanWriteDomain(orgID, domID) {
			respondError(w, http.StatusForbidden, "write permission required to prune mailbox folders")
			return
		}
		var req struct {
			Folder    string `json:"folder"`
			OlderThan string `json:"older_than"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid prune payload")
			return
		}
		if s.Agent == nil {
			respondError(w, http.StatusServiceUnavailable, "privileged agent required to prune Dovecot folders")
			return
		}
		rpc, err := s.Agent.Service()
		if err != nil {
			respondError(w, http.StatusServiceUnavailable, err.Error())
			return
		}
		res, pErr := rpc.InspectOrPruneMailboxFolders(r.Context(), &agentv1.InspectOrPruneMailboxFoldersRequest{
			Email: email, Mode: "prune", Folder: req.Folder, OlderThan: req.OlderThan,
		})
		if pErr != nil {
			respondError(w, http.StatusBadRequest, pErr.Error())
			return
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "mailbox.folder_prune",
			ResourceType: "account", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
			Detail: map[string]string{"folder": req.Folder, "older_than": req.OlderThan},
		})
		respondJSON(w, http.StatusOK, res)
		return
	}

	if s.Agent != nil {
		if rpc, err := s.Agent.Service(); err == nil {
			if res, iErr := rpc.InspectOrPruneMailboxFolders(r.Context(), &agentv1.InspectOrPruneMailboxFoldersRequest{
				Email: email, Mode: "inspect",
			}); iErr == nil {
				respondJSON(w, http.StatusOK, res)
				return
			}
		}
	}
	// DB metadata fallback when agent offline in dev/test
	rows, err := s.DB.Query(r.Context(),
		`SELECT m.name, COUNT(msg.id) FROM mailboxes m LEFT JOIN messages msg ON msg.mailbox_id = m.id
		 WHERE m.account_id = ? GROUP BY m.id, m.name ORDER BY m.name ASC`, id,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	folders := make([]map[string]any, 0)
	for rows.Next() {
		var name string
		var cnt uint64
		if rows.Scan(&name, &cnt) == nil {
			folders = append(folders, map[string]any{"folder": name, "message_count": cnt, "size_bytes": cnt * 4096})
		}
	}
	if rErr := rows.Err(); rErr != nil {
		respondError(w, http.StatusInternalServerError, rErr.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"success": true, "folders": folders})
}

func (s *Server) handleAccountLimitsAndAutoresponder(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var orgID, domID, domName, localPart, hash, status string
	if err := s.DB.QueryRow(r.Context(),
		`SELECT a.org_id, a.domain_id, d.domain_name, a.local_part, a.password_hash, a.status
		 FROM accounts a JOIN domains d ON d.id = a.domain_id WHERE a.id = ? AND a.deleted_at IS NULL`, id,
	).Scan(&orgID, &domID, &domName, &localPart, &hash, &status); err != nil {
		respondError(w, http.StatusNotFound, "account not found")
		return
	}
	if !actor.CanWriteDomain(orgID, domID) {
		respondError(w, http.StatusForbidden, "forbidden")
		return
	}

	if strings.HasSuffix(r.URL.Path, "/autoresponder") {
		if r.Method == http.MethodGet {
			var sub, body string
			var days int
			var en bool
			_ = s.DB.QueryRow(r.Context(), `SELECT subject, body_text, days_interval, enabled FROM vacations WHERE account_id = ?`, id).
				Scan(&sub, &body, &days, &en)
			respondJSON(w, http.StatusOK, map[string]any{"subject": sub, "body_text": body, "days_interval": days, "enabled": en})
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
		_, _ = s.DB.Exec(r.Context(),
			`INSERT INTO vacations (id, account_id, subject, body_text, days_interval, enabled, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(account_id) DO UPDATE SET
				subject = excluded.subject, body_text = excluded.body_text, days_interval = excluded.days_interval,
				enabled = excluded.enabled, updated_at = excluded.updated_at`,
			uuid.NewString(), id, req.Subject, req.BodyText, req.DaysInterval, req.Enabled, time.Now().UTC(),
		)
		if s.Agent != nil {
			if rpc, aErr := s.Agent.Service(); aErr == nil {
				_, _ = rpc.ManageAutoresponder(r.Context(), &agentv1.ManageAutoresponderRequest{
					DomainName: domName, LocalPart: localPart, Subject: req.Subject, BodyText: req.BodyText,
					Enabled: req.Enabled, DaysInterval: uint32(min(req.DaysInterval, 90)), // #nosec G115 -- clamped [1,90]
				})
			}
		}
		respondJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}

	var req struct {
		QuotaOverrideMB    int64  `json:"quota_override_mb"`
		OutboundLimitHour  int    `json:"outbound_limit_hour"`
		RatelimitBurst     int    `json:"ratelimit_burst"`
		SpamActionOverride string `json:"spam_action_override"`
		MustChangePassword *bool  `json:"must_change_password"`
	}
	if err := decodeJSONBody(w, r, &req, 8192); err != nil {
		respondError(w, http.StatusBadRequest, "invalid mailbox limits payload")
		return
	}
	if req.QuotaOverrideMB < 0 {
		req.QuotaOverrideMB = 0
	}
	if req.OutboundLimitHour < 0 {
		req.OutboundLimitHour = 0
	}
	if req.RatelimitBurst < 0 {
		req.RatelimitBurst = 0
	}
	_, err := s.DB.Exec(r.Context(),
		`UPDATE accounts SET quota_override_mb = ?, outbound_limit_hour = ?, ratelimit_burst = ?, spam_action_override = ? WHERE id = ?`,
		req.QuotaOverrideMB, req.OutboundLimitHour, req.RatelimitBurst, strings.TrimSpace(req.SpamActionOverride), id,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if req.MustChangePassword != nil {
		_, _ = s.DB.Exec(r.Context(), `UPDATE accounts SET must_change_password = ? WHERE id = ?`, *req.MustChangePassword, id)
	}
	if s.Agent != nil {
		if rpc, aErr := s.Agent.Service(); aErr == nil {
			_, _ = rpc.SyncMailbox(r.Context(), &agentv1.SyncMailboxRequest{
				DomainName:        domName,
				LocalPart:         localPart,
				PasswordHash:      hash,
				QuotaMb:           uint64(max(req.QuotaOverrideMB, 0)), // #nosec G115 -- non-negative
				Active:            status == "active",
				OutboundLimitHour: uint32(min(req.OutboundLimitHour, 1000000)), // #nosec G115 -- clamped
				RatelimitBurst:    uint32(min(req.RatelimitBurst, 100000)),     // #nosec G115 -- clamped
			})
		}
	}
	respondJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleBulkImportAccountsCSV(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		CSVText            string `json:"csv_text"`
		DefaultCOSID       string `json:"default_cos_id"`
		MustChangePassword bool   `json:"must_change_password"`
	}
	if err := decodeJSONBody(w, r, &req, 1024*1024); err != nil {
		respondError(w, http.StatusBadRequest, "invalid CSV import payload")
		return
	}

	type rowResult struct {
		Email string `json:"email"`
		OK    bool   `json:"ok"`
		Error string `json:"error,omitempty"`
	}
	var results []rowResult
	createdCount := 0

	lines := strings.SplitSeq(strings.ReplaceAll(req.CSVText, "\r\n", "\n"), "\n")
	for raw := range lines {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		cols := strings.Split(line, ",")
		if len(cols) < 3 {
			continue
		}
		rawEmail := strings.TrimSpace(cols[0])
		if strings.EqualFold(rawEmail, "email") {
			continue
		}
		parsed, pErr := mail.ParseAddress(rawEmail)
		if pErr != nil {
			results = append(results, rowResult{Email: rawEmail, Error: "invalid email format"})
			continue
		}
		localPart, domName, ok := strings.Cut(strings.ToLower(parsed.Address), "@")
		if !ok {
			continue
		}
		var domID, orgID string
		if s.DB.QueryRow(r.Context(), `SELECT id, org_id FROM domains WHERE lower(domain_name) = ?`, domName).Scan(&domID, &orgID) != nil {
			results = append(results, rowResult{Email: parsed.Address, Error: "domain not provisioned"})
			continue
		}
		if !actor.CanWriteDomain(orgID, domID) {
			results = append(results, rowResult{Email: parsed.Address, Error: "forbidden domain"})
			continue
		}
		dispName := strings.TrimSpace(cols[1])
		password := strings.TrimSpace(cols[2])
		role := core.RoleUser
		if len(cols) > 3 && strings.TrimSpace(cols[3]) != "" {
			candRole := strings.ToLower(strings.TrimSpace(cols[3]))
			if candRole != core.RoleGlobalAdmin || actor.IsGlobalAdmin() {
				role = candRole
			}
		}
		hash, hErr := auth.HashPasswordDovecot(password)
		if hErr != nil {
			results = append(results, rowResult{Email: parsed.Address, Error: hErr.Error()})
			continue
		}
		accID, email, cErr := s.Repo.CreateAccount(r.Context(), core.AccountInput{
			OrgID: orgID, DomainID: domID, COSID: req.DefaultCOSID, LocalPart: localPart,
			DisplayName: dispName, PasswordHash: hash, Role: role,
		})
		if cErr != nil {
			results = append(results, rowResult{Email: parsed.Address, Error: cErr.Error()})
			continue
		}
		_ = s.Repo.EnsureDefaultMailboxes(r.Context(), accID)
		if req.MustChangePassword {
			_, _ = s.DB.Exec(r.Context(), `UPDATE accounts SET must_change_password = TRUE WHERE id = ?`, accID)
		}
		if s.Agent != nil {
			if rpc, aErr := s.Agent.Service(); aErr == nil {
				_, _ = rpc.SyncMailbox(r.Context(), &agentv1.SyncMailboxRequest{
					DomainName: domName, LocalPart: localPart, PasswordHash: hash, QuotaMb: 10240, Active: true,
				})
			}
		}
		createdCount++
		results = append(results, rowResult{Email: email, OK: true})
	}
	respondJSON(w, http.StatusOK, map[string]any{"created": createdCount, "results": results})
}

func (s *Server) handleChangeOwnPassword(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password"`
	}
	if err := decodeJSONBody(w, r, &req, 16384); err != nil {
		respondError(w, http.StatusBadRequest, "invalid password payload")
		return
	}
	var storedHash, domName, localPart string
	var quota int64
	var status string
	if err := s.DB.QueryRow(r.Context(),
		`SELECT a.password_hash, d.domain_name, a.local_part, a.quota_override_mb, a.status
		 FROM accounts a JOIN domains d ON d.id = a.domain_id WHERE a.id = ? AND a.deleted_at IS NULL`,
		actor.AccountID,
	).Scan(&storedHash, &domName, &localPart, &quota, &status); err != nil {
		respondError(w, http.StatusNotFound, "account not found")
		return
	}
	ok, _ := auth.VerifyPassword(req.CurrentPassword, storedHash)
	if !ok {
		respondError(w, http.StatusUnauthorized, "current password incorrect")
		return
	}
	newHash, hErr := auth.HashPasswordDovecot(req.NewPassword)
	if hErr != nil {
		respondError(w, http.StatusBadRequest, hErr.Error())
		return
	}
	if _, err := s.DB.Exec(r.Context(),
		`UPDATE accounts SET password_hash = ?, must_change_password = FALSE, password_changed_at = ? WHERE id = ?`,
		newHash, time.Now().UTC(), actor.AccountID,
	); err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if s.Agent != nil {
		if rpc, aErr := s.Agent.Service(); aErr == nil {
			_, _ = rpc.SyncMailbox(r.Context(), &agentv1.SyncMailboxRequest{
				DomainName: domName, LocalPart: localPart, PasswordHash: newHash, QuotaMb: uint64(max(quota, 0)), Active: status == "active", // #nosec G115 -- non-negative
			})
		}
	}
	respondJSON(w, http.StatusOK, map[string]any{"ok": true, "must_change_password": false})
}

func (s *Server) handleIMAPSyncJobs(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	switch r.Method {
	case http.MethodPost:
		var req struct {
			AccountID      string `json:"account_id"`
			SourceHost     string `json:"source_host"`
			SourcePort     int    `json:"source_port"`
			SourceTLS      bool   `json:"source_tls"`
			SourceUsername string `json:"source_username"`
			Protocol       string `json:"protocol"`
			ScheduleCron   string `json:"schedule_cron"`
		}
		if err := decodeJSONBody(w, r, &req, 16384); err != nil {
			respondError(w, http.StatusBadRequest, "invalid IMAP sync job payload")
			return
		}
		if strings.TrimSpace(req.AccountID) == "" || strings.TrimSpace(req.SourceHost) == "" || strings.TrimSpace(req.SourceUsername) == "" {
			respondError(w, http.StatusBadRequest, "account_id, source_host, and source_username are required")
			return
		}
		if req.SourcePort <= 0 || req.SourcePort > 65535 {
			req.SourcePort = 993
		}
		proto := strings.ToLower(strings.TrimSpace(req.Protocol))
		if proto != "pop3" && proto != "pop3s" && proto != "imap" {
			proto = "imaps"
		}
		var domID, orgID string
		if s.DB.QueryRow(r.Context(), `SELECT domain_id, org_id FROM accounts WHERE id = ?`, req.AccountID).Scan(&domID, &orgID) != nil {
			respondError(w, http.StatusNotFound, "target account not found")
			return
		}
		if !actor.CanWriteDomain(orgID, domID) {
			respondError(w, http.StatusForbidden, "forbidden")
			return
		}
		jobID := uuid.NewString()
		_, err := s.DB.Exec(r.Context(),
			`INSERT INTO imap_sync_jobs (id, domain_id, account_id, source_host, source_port, source_tls, source_username, protocol, schedule_cron, status)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled')`,
			jobID, domID, req.AccountID, strings.TrimSpace(req.SourceHost), req.SourcePort, req.SourceTLS, strings.TrimSpace(req.SourceUsername), proto, strings.TrimSpace(req.ScheduleCron),
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		respondJSON(w, http.StatusCreated, map[string]any{"id": jobID, "status": "scheduled"})
	case http.MethodDelete:
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		_, _ = s.DB.Exec(r.Context(), `DELETE FROM imap_sync_jobs WHERE id = ?`, id)
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
	default:
		rows, err := s.DB.Query(r.Context(),
			`SELECT j.id, a.email, j.source_host, j.source_port, j.source_tls, j.source_username, j.protocol, j.schedule_cron, j.status, j.messages_synced, j.bytes_synced, j.last_error, COALESCE(j.last_run_at, '')
			 FROM imap_sync_jobs j JOIN accounts a ON a.id = j.account_id ORDER BY j.created_at DESC LIMIT 100`,
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		defer func() { _ = rows.Close() }()
		jobs := make([]map[string]any, 0)
		for rows.Next() {
			var id, accEmail, host, user, proto, cron, st, lErr, lRun string
			var port, msgs, bytes int64
			var tls bool
			if rows.Scan(&id, &accEmail, &host, &port, &tls, &user, &proto, &cron, &st, &msgs, &bytes, &lErr, &lRun) == nil {
				jobs = append(jobs, map[string]any{
					"id": id, "account_email": accEmail, "source_host": host, "source_port": port,
					"source_tls": tls, "source_username": user, "protocol": proto, "schedule_cron": cron,
					"status": st, "messages_synced": msgs, "bytes_synced": bytes, "last_error": lErr, "last_run_at": lRun,
				})
			}
		}
		if rErr := rows.Err(); rErr != nil {
			respondError(w, http.StatusInternalServerError, rErr.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]any{"jobs": jobs})
	}
}

func (s *Server) handleAntispamAnalytics(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var req struct {
			Action string `json:"action"` // learn_spam | learn_ham
			QID    string `json:"qid"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid Bayes training payload")
			return
		}
		if req.Action != "learn_spam" && req.Action != "learn_ham" {
			respondError(w, http.StatusBadRequest, "action must be learn_spam or learn_ham")
			return
		}
		if s.Agent == nil {
			respondError(w, http.StatusServiceUnavailable, "privileged agent unavailable")
			return
		}
		rpc, err := s.Agent.Service()
		if err != nil {
			respondError(w, http.StatusServiceUnavailable, err.Error())
			return
		}
		res, mErr := rpc.ManageRspamdQuarantine(r.Context(), &agentv1.ManageRspamdQuarantineRequest{
			Action: req.Action, Qid: req.QID,
		})
		if mErr != nil {
			respondError(w, http.StatusBadRequest, mErr.Error())
			return
		}
		respondJSON(w, http.StatusOK, res)
		return
	}

	stats := map[string]any{
		"scanned":      0,
		"spam_count":   0,
		"ham_count":    0,
		"learned":      0,
		"queue_length": 0,
		"actions":      []any{},
	}
	if s.Agent != nil {
		if rpc, err := s.Agent.Service(); err == nil {
			if st, sErr := rpc.GetRspamdStats(r.Context(), &agentv1.GetRspamdStatsRequest{}); sErr == nil {
				actions := make([]map[string]any, 0, len(st.GetActions()))
				for _, a := range st.GetActions() {
					actions = append(actions, map[string]any{"action": a.GetAction(), "count": a.GetCount()})
				}
				stats = map[string]any{
					"scanned":      st.GetScanned(),
					"spam_count":   st.GetSpamCount(),
					"ham_count":    st.GetHamCount(),
					"learned":      st.GetLearned(),
					"queue_length": st.GetQueueLength(),
					"actions":      actions,
				}
			}
		}
	}
	prefs := s.loadGatewaySecurityPrefs(r.Context())
	respondJSON(w, http.StatusOK, map[string]any{"stats": stats, "prefs": prefs})
}

func (s *Server) loadGatewaySecurityPrefs(ctx context.Context) map[string]any {
	out := map[string]any{
		"rspamd_id_rules_enabled":   false,
		"clamav_unofficial_enabled": false,
		"clamav_sanesecurity":       true,
		"clamav_urlhaus":            true,
		"quarantine_digest_hour":    8,
		"queue_alert_threshold":     250,
		"certbot_reload_services":   "nginx,postfix,dovecot",
	}
	var idRules, clamUnof, saneSec, urlh bool
	var digestHr, qThresh int
	var certSvcs string
	if s.DB.QueryRow(ctx,
		`SELECT rspamd_id_rules_enabled, clamav_unofficial_enabled, clamav_sanesecurity, clamav_urlhaus,
			quarantine_digest_hour, queue_alert_threshold, certbot_reload_services
		 FROM gateway_security_prefs WHERE id = 'default'`,
	).Scan(&idRules, &clamUnof, &saneSec, &urlh, &digestHr, &qThresh, &certSvcs) == nil {
		out["rspamd_id_rules_enabled"] = idRules
		out["clamav_unofficial_enabled"] = clamUnof
		out["clamav_sanesecurity"] = saneSec
		out["clamav_urlhaus"] = urlh
		out["quarantine_digest_hour"] = digestHr
		out["queue_alert_threshold"] = qThresh
		out["certbot_reload_services"] = certSvcs
	}
	return out
}

func (s *Server) handleGatewaySecurityPrefs(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		respondJSON(w, http.StatusOK, s.loadGatewaySecurityPrefs(r.Context()))
		return
	}
	var req struct {
		RspamdIDRulesEnabled    bool   `json:"rspamd_id_rules_enabled"`
		ClamAVUnofficialEnabled bool   `json:"clamav_unofficial_enabled"`
		ClamAVSaneSecurity      bool   `json:"clamav_sanesecurity"`
		ClamAVURLhaus           bool   `json:"clamav_urlhaus"`
		QuarantineDigestHour    int    `json:"quarantine_digest_hour"`
		QueueAlertThreshold     int    `json:"queue_alert_threshold"`
		CertbotReloadServices   string `json:"certbot_reload_services"`
		SyncCertbotHook         bool   `json:"sync_certbot_hook"`
	}
	if err := decodeJSONBody(w, r, &req, 16384); err != nil {
		respondError(w, http.StatusBadRequest, "invalid security preferences payload")
		return
	}
	if req.QuarantineDigestHour < 0 || req.QuarantineDigestHour > 23 {
		req.QuarantineDigestHour = 8
	}
	if req.QueueAlertThreshold < 10 {
		req.QueueAlertThreshold = 250
	}
	if strings.TrimSpace(req.CertbotReloadServices) == "" {
		req.CertbotReloadServices = "nginx,postfix,dovecot"
	}
	_, err := s.DB.Exec(r.Context(),
		`INSERT INTO gateway_security_prefs (
			id, rspamd_id_rules_enabled, clamav_unofficial_enabled, clamav_sanesecurity, clamav_urlhaus,
			quarantine_digest_hour, queue_alert_threshold, certbot_reload_services, updated_at
		) VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			rspamd_id_rules_enabled = excluded.rspamd_id_rules_enabled,
			clamav_unofficial_enabled = excluded.clamav_unofficial_enabled,
			clamav_sanesecurity = excluded.clamav_sanesecurity,
			clamav_urlhaus = excluded.clamav_urlhaus,
			quarantine_digest_hour = excluded.quarantine_digest_hour,
			queue_alert_threshold = excluded.queue_alert_threshold,
			certbot_reload_services = excluded.certbot_reload_services,
			updated_at = excluded.updated_at`,
		req.RspamdIDRulesEnabled, req.ClamAVUnofficialEnabled, req.ClamAVSaneSecurity, req.ClamAVURLhaus,
		req.QuarantineDigestHour, req.QueueAlertThreshold, req.CertbotReloadServices, time.Now().UTC(),
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if s.Agent != nil {
		if rpc, aErr := s.Agent.Service(); aErr == nil {
			_, _ = rpc.SyncSecurityRulesAndVerify(r.Context(), &agentv1.SyncSecurityRulesAndVerifyRequest{
				Action: "sync_rspamd_id", Enabled: req.RspamdIDRulesEnabled,
			})
			_, _ = rpc.SyncSecurityRulesAndVerify(r.Context(), &agentv1.SyncSecurityRulesAndVerifyRequest{
				Action: "sync_clamav_unofficial", Enabled: req.ClamAVUnofficialEnabled,
				ClamavSanesecurity: req.ClamAVSaneSecurity, ClamavUrlhaus: req.ClamAVURLhaus,
			})
			if req.SyncCertbotHook {
				_, _ = rpc.SyncSecurityRulesAndVerify(r.Context(), &agentv1.SyncSecurityRulesAndVerifyRequest{
					Action: "sync_certbot_hook", CertbotServices: req.CertbotReloadServices,
				})
			}
		}
	}
	respondJSON(w, http.StatusOK, map[string]any{"ok": true, "prefs": s.loadGatewaySecurityPrefs(r.Context())})
}

func (s *Server) handleTrackingHopTrace(w http.ResponseWriter, r *http.Request) {
	qid := strings.TrimSpace(r.URL.Query().Get("queue_id"))
	hops := []map[string]any{
		{"stage": "postscreen", "label": "Postfix Postscreen (25/tcp)", "status": "passed", "detail": "Greet & DNSBL screen"},
		{"stage": "policyd", "label": "SparkMail Policyd (10031)", "status": "passed", "detail": "Weight & rate check"},
		{"stage": "milter", "label": "Worker Milter (10026)", "status": "passed", "detail": "DL & pre-DKIM policy"},
		{"stage": "rspamd", "label": "Rspamd & DKIM (11332)", "status": "passed", "detail": "Spam & cryptographic sign"},
		{"stage": "amavis", "label": "Amavis + ClamAV (10024)", "status": "passed", "detail": "Content & AV scan"},
		{"stage": "delivery", "label": "LMTP / Remote MX", "status": "delivered", "detail": "Final handoff"},
	}
	if qid != "" {
		var status, dsn, relay, detail string
		var latency int64
		if s.DB.QueryRow(r.Context(),
			`SELECT status, dsn_code, relay_host, detail, delay_ms FROM mail_tracking_events WHERE queue_id = ? ORDER BY created_at DESC LIMIT 1`, qid,
		).Scan(&status, &dsn, &relay, &detail, &latency) == nil {
			hops[5]["status"] = status
			hops[5]["detail"] = fmt.Sprintf("relay=%s dsn=%s latency=%dms %s", relay, dsn, latency, detail)
		}
	}
	respondJSON(w, http.StatusOK, map[string]any{"queue_id": qid, "hops": hops})
}

func (s *Server) handleSuppressionList(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodPost:
		var req struct {
			Address string `json:"address"`
			Reason  string `json:"reason"`
			DSNCode string `json:"dsn_code"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid suppression payload")
			return
		}
		parsed, err := mail.ParseAddress(strings.TrimSpace(req.Address))
		if err != nil {
			respondError(w, http.StatusBadRequest, "invalid email address")
			return
		}
		if req.Reason == "" {
			req.Reason = "hard_bounce"
		}
		_, err = s.DB.Exec(r.Context(),
			`INSERT INTO outbound_suppression_list (id, address, reason, dsn_code)
			 VALUES (?, ?, ?, ?)
			 ON CONFLICT(address) DO UPDATE SET reason = excluded.reason, dsn_code = excluded.dsn_code`,
			uuid.NewString(), strings.ToLower(parsed.Address), strings.TrimSpace(req.Reason), strings.TrimSpace(req.DSNCode),
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		respondJSON(w, http.StatusCreated, map[string]any{"ok": true, "address": strings.ToLower(parsed.Address)})
	case http.MethodDelete:
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		_, _ = s.DB.Exec(r.Context(), `DELETE FROM outbound_suppression_list WHERE id = ?`, id)
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
	default:
		rows, err := s.DB.Query(r.Context(),
			`SELECT id, address, reason, dsn_code, source_qid, created_at FROM outbound_suppression_list ORDER BY created_at DESC LIMIT 200`,
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		defer func() { _ = rows.Close() }()
		out := make([]map[string]any, 0)
		for rows.Next() {
			var id, addr, reason, dsn, qid, ts string
			if rows.Scan(&id, &addr, &reason, &dsn, &qid, &ts) == nil {
				out = append(out, map[string]any{"id": id, "address": addr, "reason": reason, "dsn_code": dsn, "source_qid": qid, "created_at": ts})
			}
		}
		if rErr := rows.Err(); rErr != nil {
			respondError(w, http.StatusInternalServerError, rErr.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]any{"items": out})
	}
}

func (s *Server) handleIPPools(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodPost:
		var req struct {
			Name         string `json:"name"`
			IPAddress    string `json:"ip_address"`
			HeloHostname string `json:"helo_hostname"`
			Weight       int    `json:"weight"`
			Active       bool   `json:"active"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid IP pool payload")
			return
		}
		if req.Weight <= 0 {
			req.Weight = 100
		}
		_, err := s.DB.Exec(r.Context(),
			`INSERT INTO ip_pool_routes (id, name, ip_address, helo_hostname, weight, active)
			 VALUES (?, ?, ?, ?, ?, ?)
			 ON CONFLICT(ip_address) DO UPDATE SET name = excluded.name, helo_hostname = excluded.helo_hostname, weight = excluded.weight, active = excluded.active`,
			uuid.NewString(), strings.TrimSpace(req.Name), strings.TrimSpace(req.IPAddress), strings.TrimSpace(req.HeloHostname), req.Weight, req.Active,
		)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusCreated, map[string]bool{"ok": true})
	case http.MethodDelete:
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		_, _ = s.DB.Exec(r.Context(), `DELETE FROM ip_pool_routes WHERE id = ?`, id)
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
	default:
		rows, err := s.DB.Query(r.Context(),
			`SELECT id, name, ip_address, helo_hostname, weight, active, rbl_clean, created_at FROM ip_pool_routes ORDER BY weight DESC`,
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		defer func() { _ = rows.Close() }()
		pools := make([]map[string]any, 0)
		for rows.Next() {
			var id, name, ip, helo, ts string
			var wgt int
			var act, clean bool
			if rows.Scan(&id, &name, &ip, &helo, &wgt, &act, &clean, &ts) == nil {
				pools = append(pools, map[string]any{"id": id, "name": name, "ip_address": ip, "helo_hostname": helo, "weight": wgt, "active": act, "rbl_clean": clean, "created_at": ts})
			}
		}
		if rErr := rows.Err(); rErr != nil {
			respondError(w, http.StatusInternalServerError, rErr.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]any{"pools": pools})
	}
}

func (s *Server) digestSigningSecret(ctx context.Context) []byte {
	s.digestMu.Lock()
	defer s.digestMu.Unlock()
	if s.digestLoadedFromDB && len(s.digestSecret) >= 32 {
		return s.digestSecret
	}
	if s.DB != nil {
		var hexSecret string
		if err := s.DB.QueryRow(ctx, `SELECT setting_value FROM system_settings WHERE setting_key = 'quarantine_digest_hmac_key'`).Scan(&hexSecret); err == nil {
			if raw, decErr := hex.DecodeString(strings.TrimSpace(hexSecret)); decErr == nil && len(raw) >= 32 {
				s.digestSecret = raw
				s.digestLoadedFromDB = true
				return s.digestSecret
			}
		}
		var gen [32]byte
		if _, rErr := rand.Read(gen[:]); rErr == nil {
			encoded := hex.EncodeToString(gen[:])
			if _, insErr := s.DB.Exec(ctx,
				`INSERT INTO system_settings (setting_key, setting_value) VALUES (?, ?) ON CONFLICT(setting_key) DO NOTHING`,
				"quarantine_digest_hmac_key", encoded,
			); insErr == nil {
				var stored string
				if sErr := s.DB.QueryRow(ctx, `SELECT setting_value FROM system_settings WHERE setting_key = 'quarantine_digest_hmac_key'`).Scan(&stored); sErr == nil {
					if raw, decErr := hex.DecodeString(strings.TrimSpace(stored)); decErr == nil && len(raw) >= 32 {
						s.digestSecret = raw
						s.digestLoadedFromDB = true
						return s.digestSecret
					}
				}
			}
		}
	}
	if len(s.digestSecret) < 32 {
		fallback := make([]byte, 32)
		_, _ = rand.Read(fallback)
		s.digestSecret = fallback
	}
	return s.digestSecret
}

func signDigestWithKey(secret []byte, qid string, expUnix int64) string {
	payload := fmt.Sprintf("%s.%d", qid, expUnix)
	mac := hmac.New(sha256.New, secret)
	_, _ = mac.Write([]byte(payload))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return payload + "." + sig
}

func (s *Server) verifyDigestReleaseToken(ctx context.Context, token string) (string, bool) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 || strings.TrimSpace(parts[0]) == "" {
		return "", false
	}
	var exp int64
	if _, err := fmt.Sscanf(parts[1], "%d", &exp); err != nil || exp <= 0 || time.Now().UTC().Unix() > exp {
		return "", false
	}
	expected := signDigestWithKey(s.digestSigningSecret(ctx), parts[0], exp)
	return parts[0], hmac.Equal([]byte(token), []byte(expected))
}

func (s *Server) handleQuarantineDigest(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		tok := strings.TrimSpace(r.URL.Query().Get("token"))
		qid, ok := s.verifyDigestReleaseToken(r.Context(), tok)
		if !ok || qid == "" {
			respondError(w, http.StatusForbidden, "invalid or expired quarantine release token")
			return
		}
		res, err := s.DB.Exec(r.Context(), `UPDATE quarantine_items SET status = 'released' WHERE qid = ? AND status = 'quarantined'`, qid)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		aff, _ := res.RowsAffected()
		if aff == 0 {
			respondError(w, http.StatusGone, "quarantine item already released or removed")
			return
		}
		if s.Agent != nil {
			if rpc, aErr := s.Agent.Service(); aErr == nil {
				_, _ = rpc.ManageRspamdQuarantine(r.Context(), &agentv1.ManageRspamdQuarantineRequest{Action: "release", Qid: qid})
			}
		}
		respondJSON(w, http.StatusOK, map[string]any{"released": true, "qid": qid})
		return
	}

	// Resolve signing key BEFORE opening SQLite rows so MaxOpenConns=1 never deadlocks.
	signingKey := s.digestSigningSecret(r.Context())
	rows, err := s.DB.Query(r.Context(),
		`SELECT qid, sender, recipient, subject, score, created_at FROM quarantine_items WHERE status = 'quarantined' ORDER BY created_at DESC LIMIT 50`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	exp := time.Now().UTC().Add(48 * time.Hour).Unix()
	digestItems := make([]map[string]any, 0)
	for rows.Next() {
		var qid, snd, rcp, sub, ts string
		var score float64
		if rows.Scan(&qid, &snd, &rcp, &sub, &score, &ts) == nil {
			digestItems = append(digestItems, map[string]any{
				"qid": qid, "sender": snd, "recipient": rcp, "subject": sub, "score": score,
				"release_token": signDigestWithKey(signingKey, qid, exp), "created_at": ts,
			})
		}
	}
	if rErr := rows.Err(); rErr != nil {
		respondError(w, http.StatusInternalServerError, rErr.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"generated": len(digestItems), "items": digestItems})
}

func (s *Server) handleCrowdSecControl(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	switch r.Method {
	case http.MethodPost:
		var req struct {
			Action      string `json:"action"` // ban | allow
			TargetCIDR  string `json:"target_cidr"`
			Description string `json:"description"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid firewall control payload")
			return
		}
		normTarget, vErr := drivers.ValidateCIDROrIP(req.TargetCIDR)
		if vErr != nil {
			respondError(w, http.StatusBadRequest, vErr.Error())
			return
		}
		if s.Agent == nil {
			respondError(w, http.StatusServiceUnavailable, "privileged agent required")
			return
		}
		rpc, err := s.Agent.Service()
		if err != nil {
			respondError(w, http.StatusServiceUnavailable, err.Error())
			return
		}
		act := "deny"
		if strings.EqualFold(req.Action, "allow") {
			act = "allow"
		}
		res, fErr := rpc.ApplyFirewallRule(r.Context(), &agentv1.ApplyFirewallRuleRequest{
			Action: act, CidrOrIp: normTarget, Protocol: "tcp", Comment: req.Description,
		})
		if fErr != nil {
			respondError(w, http.StatusBadRequest, fErr.Error())
			return
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "crowdsec." + act,
			ResourceType: "firewall", ResourceID: req.TargetCIDR, IPAddress: clientIPFromCtx(r.Context()),
		})
		respondJSON(w, http.StatusOK, res)
	case http.MethodDelete:
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		ip := strings.TrimSpace(r.URL.Query().Get("ip"))
		if s.Agent == nil {
			respondError(w, http.StatusServiceUnavailable, "privileged agent required")
			return
		}
		rpc, err := s.Agent.Service()
		if err != nil {
			respondError(w, http.StatusServiceUnavailable, err.Error())
			return
		}
		res, dErr := rpc.DeleteCrowdSecDecision(r.Context(), &agentv1.DeleteCrowdSecDecisionRequest{
			DecisionId: id, Ip: ip,
		})
		if dErr != nil {
			respondError(w, http.StatusBadRequest, dErr.Error())
			return
		}
		respondJSON(w, http.StatusOK, res)
	default:
		decisions := make([]map[string]any, 0)
		if s.Agent != nil {
			if rpc, err := s.Agent.Service(); err == nil {
				if out, cErr := rpc.ListCrowdSecDecisions(r.Context(), &agentv1.ListCrowdSecDecisionsRequest{}); cErr == nil {
					for _, d := range out.GetDecisions() {
						decisions = append(decisions, map[string]any{
							"id": d.GetId(), "origin": d.GetOrigin(), "type": d.GetType(),
							"scope": d.GetScope(), "value": d.GetValue(), "duration": d.GetDuration(), "scenario": d.GetScenario(),
						})
					}
				}
			}
		}
		var failedLogins int
		_ = s.DB.QueryRow(r.Context(), `SELECT COUNT(*) FROM audit_logs WHERE action LIKE 'auth.%fail%'`).Scan(&failedLogins)
		respondJSON(w, http.StatusOK, map[string]any{"decisions": decisions, "failed_auth_events": failedLogins})
	}
}

func (s *Server) handleQueueAdmin(w http.ResponseWriter, r *http.Request) {
	if s.Agent == nil {
		respondJSON(w, http.StatusOK, map[string]any{"items": []any{}, "message": "agent offline"})
		return
	}
	rpc, err := s.Agent.Service()
	if err != nil {
		respondError(w, http.StatusServiceUnavailable, err.Error())
		return
	}
	if strings.HasSuffix(r.URL.Path, "/bulk") {
		var req struct {
			Action      string `json:"action"`
			FilterValue string `json:"filter_value"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid bulk queue payload")
			return
		}
		res, bErr := rpc.ManagePostfixQueueBulk(r.Context(), &agentv1.ManagePostfixQueueBulkRequest{
			Action: req.Action, FilterValue: req.FilterValue,
		})
		if bErr != nil {
			respondError(w, http.StatusBadRequest, bErr.Error())
			return
		}
		respondJSON(w, http.StatusOK, res)
		return
	}
	if r.Method == http.MethodPost {
		var req struct {
			Action  string `json:"action"`
			QueueID string `json:"queue_id"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid queue payload")
			return
		}
		res, qErr := rpc.ManagePostfixQueue(r.Context(), &agentv1.ManagePostfixQueueRequest{
			Action: req.Action, QueueId: req.QueueID,
		})
		if qErr != nil {
			respondError(w, http.StatusBadRequest, qErr.Error())
			return
		}
		respondJSON(w, http.StatusOK, res)
		return
	}
	res, qErr := rpc.ManagePostfixQueue(r.Context(), &agentv1.ManagePostfixQueueRequest{Action: "list"})
	if qErr != nil {
		respondError(w, http.StatusInternalServerError, qErr.Error())
		return
	}
	respondJSON(w, http.StatusOK, res)
}

func (s *Server) handleBackupOps(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Action       string `json:"action"` // create_backup | verify_restic | restore_mailbox
		RepoURL      string `json:"repo_url"`
		RepoPassword string `json:"repo_password"`
		SnapshotID   string `json:"snapshot_id"`
		MailboxEmail string `json:"mailbox_email"`
	}
	if err := decodeJSONBody(w, r, &req, 8192); err != nil {
		respondError(w, http.StatusBadRequest, "invalid backup operation payload")
		return
	}
	if req.Action != "create_backup" && req.Action != "verify_restic" && req.Action != "restore_mailbox" {
		respondError(w, http.StatusBadRequest, "invalid backup action")
		return
	}
	if s.Agent == nil {
		respondError(w, http.StatusServiceUnavailable, "privileged agent required")
		return
	}
	rpc, err := s.Agent.Service()
	if err != nil {
		respondError(w, http.StatusServiceUnavailable, err.Error())
		return
	}
	if req.Action == "create_backup" {
		res, bErr := rpc.CreateBackup(r.Context(), &agentv1.CreateBackupRequest{
			RepoUrl: req.RepoURL, RepoPassword: req.RepoPassword, IncludeMail: true, IncludeDatabases: true,
		})
		if bErr != nil {
			respondError(w, http.StatusBadRequest, bErr.Error())
			return
		}
		_, _ = s.DB.Exec(r.Context(),
			`INSERT INTO backup_jobs (id, repo_url, snapshot_id, status, verified, size_bytes, finished_at)
			 VALUES (?, ?, ?, 'completed', FALSE, 0, ?)`,
			uuid.NewString(), strings.TrimSpace(req.RepoURL), uuid.NewString()[:8], time.Now().UTC(),
		)
		respondJSON(w, http.StatusOK, res)
		return
	}
	res, oErr := rpc.SyncSecurityRulesAndVerify(r.Context(), &agentv1.SyncSecurityRulesAndVerifyRequest{
		Action: req.Action, RepoUrl: req.RepoURL, RepoPassword: req.RepoPassword,
		SnapshotId: req.SnapshotID, MailboxEmail: req.MailboxEmail,
	})
	if oErr != nil {
		respondError(w, http.StatusBadRequest, oErr.Error())
		return
	}
	if req.Action == "verify_restic" {
		_, _ = s.DB.Exec(r.Context(),
			`INSERT INTO backup_jobs (id, repo_url, snapshot_id, status, verified, size_bytes, finished_at)
			 VALUES (?, ?, ?, 'verified', TRUE, 0, ?)`,
			uuid.NewString(), strings.TrimSpace(req.RepoURL), strings.TrimSpace(req.SnapshotID), time.Now().UTC(),
		)
	}
	respondJSON(w, http.StatusOK, res)
}

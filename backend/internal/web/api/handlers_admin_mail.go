/*
 * handlers_admin_mail.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/gateway"
	"mail-hostname/backend/internal/mail"
)

func (s *Server) handleListDomains(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	rows, err := s.DB.Query(r.Context(),
		`SELECT id, org_id, domain_name, dkim_selector, staged_dkim_selector, dkim_rsa_public, dkim_ed25519_public,
			mta_sts_mode, catchall_address, routing_mode, routing_nexthop, outbound_ip,
			disclaimer_enabled, disclaimer_html, disclaimer_text, disclaimer_exclusions_json,
			bimi_enabled, bimi_svg_url, bimi_vmc_url,
			quarantine_digest_enabled, quarantine_digest_freq,
			outbound_limit_hour, antispam_enabled, greylisting_enabled, arc_enabled,
			spam_greylist_score, spam_header_score, spam_quarantine_score, spam_reject_score,
			ssl_enabled, ssl_challenge_type, ssl_wildcard, ssl_last_issued_at, status
		 FROM domains ORDER BY domain_name ASC`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	allowed := make([]map[string]any, 0)
	for rows.Next() {
		var id, orgID, domName, sel, stagedSel, rsaPub, edPub, mta, catchall, rmode, rnext, outIP, dHTML, dText, dExcl, bSVG, bVMC, qFreq, sslChallenge, status string
		var discEn, bimiEn, qDigEn, antispam, grey, arc, sslEn, sslWildcard bool
		var outLimit int
		var scGrey, scHdr, scQuar, scRej float64
		var sslIssued sql.NullTime
		if sErr := rows.Scan(&id, &orgID, &domName, &sel, &stagedSel, &rsaPub, &edPub,
			&mta, &catchall, &rmode, &rnext, &outIP,
			&discEn, &dHTML, &dText, &dExcl,
			&bimiEn, &bSVG, &bVMC,
			&qDigEn, &qFreq,
			&outLimit, &antispam, &grey, &arc,
			&scGrey, &scHdr, &scQuar, &scRej,
			&sslEn, &sslChallenge, &sslWildcard, &sslIssued, &status); sErr == nil {
			if actor.CanReadDomain(orgID, id) {
				var excl []string
				_ = json.Unmarshal([]byte(dExcl), &excl)
				sslLast := ""
				if sslIssued.Valid {
					sslLast = sslIssued.Time.UTC().Format(time.RFC3339)
				}
				allowed = append(allowed, map[string]any{
					"id": id, "org_id": orgID, "domain_name": domName,
					"dkim_selector": sel, "staged_dkim_selector": stagedSel,
					"dkim_rsa_public": rsaPub, "dkim_ed25519_public": edPub,
					"mta_sts_mode": mta, "catchall_address": catchall,
					"routing_mode": rmode, "routing_nexthop": rnext, "outbound_ip": outIP,
					"disclaimer_enabled": discEn, "disclaimer_html": dHTML, "disclaimer_text": dText, "disclaimer_exclusions": excl,
					"bimi_enabled": bimiEn, "bimi_svg_url": bSVG, "bimi_vmc_url": bVMC,
					"quarantine_digest_enabled": qDigEn, "quarantine_digest_freq": qFreq,
					"outbound_limit_hour": outLimit,
					"antispam_enabled":    antispam, "greylisting_enabled": grey, "arc_enabled": arc,
					"spam_greylist_score": scGrey, "spam_header_score": scHdr,
					"spam_quarantine_score": scQuar, "spam_reject_score": scRej,
					"ssl_enabled": sslEn, "ssl_challenge_type": sslChallenge,
					"ssl_wildcard": sslWildcard, "ssl_last_issued_at": sslLast, "status": status,
				})
			}
		}
	}
	if rErr := rows.Err(); rErr != nil {
		respondError(w, http.StatusInternalServerError, rErr.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"domains": allowed})
}

func (s *Server) handleCreateDomain(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		OrgID        string `json:"org_id"`
		DomainName   string `json:"domain_name"`
		DKIMSelector string `json:"dkim_selector"`
		MTASTSMode   string `json:"mta_sts_mode"`
	}
	if err := decodeJSONBody(w, r, &req, 32768); err != nil {
		respondError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.OrgID == "" {
		req.OrgID = actor.OrgID
	}
	if !actor.IsGlobalAdmin() && req.OrgID != actor.OrgID {
		respondError(w, http.StatusForbidden, "cannot provision domain outside delegated organization")
		return
	}
	dom, err := s.Repo.CreateDomain(r.Context(), req.OrgID, req.DomainName, req.DKIMSelector, req.MTASTSMode)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	if s.Agent != nil {
		if rpc, err := s.Agent.Service(); err == nil {
			if pRes, pErr := rpc.ProvisionMailDomain(r.Context(), &agentv1.ProvisionMailDomainRequest{
				DomainName: dom.DomainName, DkimSelector: dom.DKIMSelector, MtaStsMode: dom.MTASTSMode,
			}); pErr == nil {
				_, _ = s.DB.Exec(r.Context(),
					`UPDATE domains SET dkim_rsa_public = ?, dkim_ed25519_public = ? WHERE id = ?`,
					pRes.GetDkimRsaDnsRecord(), pRes.GetDkimEd25519DnsRecord(), dom.ID,
				)
				dom.DKIMRSAPublic = pRes.GetDkimRsaDnsRecord()
				dom.DKIMEd25519Public = pRes.GetDkimEd25519DnsRecord()
			}
		}
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "domain.create",
		ResourceType: "domain", ResourceID: dom.ID, IPAddress: clientIPFromCtx(r.Context()), Detail: dom,
	})
	dnsRecords := mail.GenerateMailDNSRecords(dom.DomainName, "mail."+dom.DomainName, dom.DKIMSelector, dom.DKIMRSAPublic, dom.DKIMEd25519Public, "")
	respondJSON(w, http.StatusCreated, map[string]any{"domain": dom, "dns_records": dnsRecords})
}

func (s *Server) handleDeleteDomain(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var orgID, domName string
	if err := s.DB.QueryRow(r.Context(), `SELECT org_id, domain_name FROM domains WHERE id = ?`, id).Scan(&orgID, &domName); err != nil {
		respondError(w, http.StatusNotFound, "domain not found")
		return
	}
	if !actor.CanWriteDomain(orgID, id) {
		respondError(w, http.StatusForbidden, "forbidden cross-domain deletion")
		return
	}
	if err := s.Repo.DeleteDomainExact(r.Context(), id); err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if s.Agent != nil {
		if rpc, err := s.Agent.Service(); err == nil {
			_, _ = rpc.DeleteMailDomain(r.Context(), &agentv1.DeleteMailDomainRequest{DomainName: domName})
		}
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "domain.delete",
		ResourceType: "domain", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()), Detail: map[string]string{"domain": domName},
	})
	respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

func (s *Server) handleCreateMailbox(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		DomainID    string `json:"domain_id"`
		COSID       string `json:"cos_id"`
		LocalPart   string `json:"local_part"`
		DisplayName string `json:"display_name"`
		Password    string `json:"password"`
		Role        string `json:"role"`
		QuotaMB     int64  `json:"quota_override_mb"`
		IsResource  bool   `json:"is_resource"`
	}
	if err := decodeJSONBody(w, r, &req, 32768); err != nil {
		respondError(w, http.StatusBadRequest, "invalid JSON")
		return
	}
	var orgID, domName string
	if err := s.DB.QueryRow(r.Context(), `SELECT org_id, domain_name FROM domains WHERE id = ?`, req.DomainID).Scan(&orgID, &domName); err != nil {
		respondError(w, http.StatusNotFound, "domain not found")
		return
	}
	if !actor.CanWriteDomain(orgID, req.DomainID) {
		respondError(w, http.StatusForbidden, "forbidden domain")
		return
	}
	if req.Role == core.RoleGlobalAdmin && !actor.IsGlobalAdmin() {
		respondError(w, http.StatusForbidden, "privilege escalation blocked")
		return
	}
	hash, err := auth.HashPasswordDovecot(req.Password)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	id, email, err := s.Repo.CreateAccount(r.Context(), core.AccountInput{
		OrgID: orgID, DomainID: req.DomainID, COSID: req.COSID, LocalPart: req.LocalPart,
		DisplayName: req.DisplayName, PasswordHash: hash, Role: req.Role, QuotaOverride: req.QuotaMB, IsResource: req.IsResource,
	})
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	_ = s.Repo.EnsureDefaultMailboxes(r.Context(), id)
	quotaMB := req.QuotaMB
	if quotaMB <= 0 && strings.TrimSpace(req.COSID) != "" {
		_ = s.DB.QueryRow(r.Context(), `SELECT quota_mb FROM classes_of_service WHERE id = ?`, req.COSID).Scan(&quotaMB)
	}
	if quotaMB <= 0 {
		quotaMB = 10240
	}
	if s.Agent != nil {
		if rpc, aErr := s.Agent.Service(); aErr == nil {
			_, _ = rpc.SyncMailbox(r.Context(), &agentv1.SyncMailboxRequest{
				DomainName:   domName,
				LocalPart:    strings.ToLower(strings.TrimSpace(req.LocalPart)),
				PasswordHash: hash,
				QuotaMb:      uint64(quotaMB),
				Active:       true,
			})
		}
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "mailbox.create",
		ResourceType: "account", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()), Detail: map[string]string{"email": email},
	})
	respondJSON(w, http.StatusCreated, map[string]any{"id": id, "email": email})
}

func (s *Server) handleListAccounts(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	rows, err := s.DB.Query(r.Context(),
		`SELECT id, org_id, domain_id, COALESCE(cos_id,''), email, display_name, role, status, quota_override_mb, outbound_limit_hour, ratelimit_burst, spam_action_override, must_change_password, litigation_hold, is_resource
		 FROM accounts WHERE deleted_at IS NULL ORDER BY email ASC LIMIT 500`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()

	out := make([]map[string]any, 0)
	for rows.Next() {
		var id, orgID, domID, cosID, email, disp, role, st, spamOverride string
		var q int64
		var outLim, burst int
		var mustChg, hold, res bool
		if err := rows.Scan(&id, &orgID, &domID, &cosID, &email, &disp, &role, &st, &q, &outLim, &burst, &spamOverride, &mustChg, &hold, &res); err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if actor.CanAccessAccount(id, orgID, domID, false) {
			out = append(out, map[string]any{
				"id": id, "org_id": orgID, "domain_id": domID, "cos_id": cosID, "email": email, "display_name": disp,
				"role": role, "status": st, "quota_override_mb": q, "quota_mb": q,
				"outbound_limit_hour": outLim, "ratelimit_burst": burst, "spam_action_override": spamOverride,
				"must_change_password": mustChg, "litigation_hold": hold, "is_resource": res,
			})
		}
	}
	if err := rows.Err(); err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"accounts": out})
}

func (s *Server) handleCOSCRUD(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	cosID := chi.URLParam(r, "id")

	if r.Method == http.MethodDelete {
		if cosID == "" {
			respondError(w, http.StatusBadRequest, "missing COS ID")
			return
		}
		if err := s.Repo.DeleteCOSProfile(r.Context(), cosID); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
		return
	}

	if r.Method == http.MethodPut || r.Method == http.MethodPatch {
		var cos core.COSProfile
		if err := decodeJSONBody(w, r, &cos, 32768); err != nil {
			respondError(w, http.StatusBadRequest, "invalid COS payload")
			return
		}
		if cosID != "" {
			cos.ID = cosID
		}
		updated, err := s.Repo.UpdateCOSProfile(r.Context(), cos)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, updated)
		return
	}

	if r.Method == http.MethodPost {
		var cos core.COSProfile
		if err := decodeJSONBody(w, r, &cos, 32768); err != nil {
			respondError(w, http.StatusBadRequest, "invalid COS payload")
			return
		}
		if cos.OrgID == "" {
			cos.OrgID = actor.OrgID
		}
		created, err := s.Repo.CreateCOSProfile(r.Context(), cos)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusCreated, created)
		return
	}

	if cosID != "" {
		c, err := s.Repo.GetCOSProfile(r.Context(), cosID)
		if err != nil {
			respondError(w, http.StatusNotFound, "COS not found")
			return
		}
		respondJSON(w, http.StatusOK, c)
		return
	}

	rows, err := s.DB.Query(r.Context(),
		`SELECT id, org_id, name, quota_mb, max_send_hour, max_msg_bytes, retention_days, is_default,
		        theme_default, locale_default, polling_interval_sec, session_timeout_min, password_min_length, password_max_age_days,
		        mfa_required, contacts_enabled, calendar_enabled, tasks_enabled, briefcase_enabled, notes_enabled,
		        blocked_extensions_json, max_recipients_per_msg, description
		 FROM classes_of_service ORDER BY name ASC`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	out := make([]core.COSProfile, 0)
	for rows.Next() {
		var c core.COSProfile
		if err := rows.Scan(
			&c.ID, &c.OrgID, &c.Name, &c.QuotaMB, &c.MaxSendHour, &c.MaxMsgBytes, &c.RetentionDays, &c.IsDefault,
			&c.ThemeDefault, &c.LocaleDefault, &c.PollingIntervalSec, &c.SessionTimeoutMin, &c.PasswordMinLength, &c.PasswordMaxAgeDays,
			&c.MFARequired, &c.ContactsEnabled, &c.CalendarEnabled, &c.TasksEnabled, &c.BriefcaseEnabled, &c.NotesEnabled,
			&c.BlockedExtensionsJSON, &c.MaxRecipientsPerMsg, &c.Description,
		); err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if actor.IsGlobalAdmin() || c.OrgID == actor.OrgID {
			out = append(out, c)
		}
	}
	if err := rows.Err(); err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"packages": out})
}

func (s *Server) handleDistributionLists(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	dlID := chi.URLParam(r, "id")

	if r.Method == http.MethodDelete {
		if dlID == "" {
			respondError(w, http.StatusBadRequest, "missing DL ID")
			return
		}
		if err := s.Repo.DeleteDistributionList(r.Context(), dlID); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
		return
	}

	if r.Method == http.MethodPut || r.Method == http.MethodPatch {
		var req core.DistributionList
		if err := decodeJSONBody(w, r, &req, 32768); err != nil {
			respondError(w, http.StatusBadRequest, "invalid DL payload")
			return
		}
		if dlID != "" {
			req.ID = dlID
		}
		updated, err := s.Repo.UpdateDistributionList(r.Context(), req)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, updated)
		return
	}

	if r.Method == http.MethodPost {
		var req core.DistributionList
		if err := decodeJSONBody(w, r, &req, 32768); err != nil {
			respondError(w, http.StatusBadRequest, "invalid DL payload")
			return
		}
		created, err := s.Repo.CreateDistributionList(r.Context(), req, uuid.NewString())
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusCreated, created)
		return
	}

	rows, err := s.DB.Query(r.Context(),
		`SELECT id, domain_id, address, display_name, dl_type, moderation_mode, active,
		        description, reply_to_mode, reply_to_address, hide_from_gal, allow_external_senders, max_msg_kb
		 FROM distribution_lists ORDER BY address ASC`)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id, domID, addr, disp, dlType, modMode, desc, replyMode, replyAddr string
		var active, hideGal, allowExt bool
		var maxKB int
		if err := rows.Scan(&id, &domID, &addr, &disp, &dlType, &modMode, &active,
			&desc, &replyMode, &replyAddr, &hideGal, &allowExt, &maxKB); err == nil {
			if actor.IsGlobalAdmin() || actor.DomainID == domID {
				list = append(list, map[string]any{
					"id": id, "domain_id": domID, "address": addr, "display_name": disp, "dl_type": dlType,
					"moderation_mode": modMode, "active": active, "description": desc,
					"reply_to_mode": replyMode, "reply_to_address": replyAddr, "hide_from_gal": hideGal,
					"allow_external_senders": allowExt, "max_msg_kb": maxKB,
				})
			}
		}
	}
	if err := rows.Err(); err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"lists": list})
}

func (s *Server) handleGatewayRules(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var req gateway.GatewayRule
		if err := decodeJSONBody(w, r, &req, 32768); err != nil {
			respondError(w, http.StatusBadRequest, "invalid gateway rule")
			return
		}
		if req.ID == "" {
			req.ID = uuid.NewString()
		}
		whoID, _ := gateway.SaveRuleObject(r.Context(), s.DB, req.DomainID, "who", req.Name+" Who", req.Who)
		whatID, _ := gateway.SaveRuleObject(r.Context(), s.DB, req.DomainID, "what", req.Name+" What", req.What)
		whenID, _ := gateway.SaveRuleObject(r.Context(), s.DB, req.DomainID, "when", req.Name+" When", req.When)
		pJSON, _ := json.Marshal(req.ActionParams)
		var domVal any
		if req.DomainID != "" {
			domVal = req.DomainID
		}
		_, err := s.DB.Exec(r.Context(),
			`INSERT INTO gateway_rules (id, domain_id, priority, direction, name, who_obj_id, what_obj_id, when_obj_id, action_kind, action_params_json, enabled)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			req.ID, domVal, req.Priority, req.Direction, req.Name, whoID, whatID, whenID, req.ActionKind, string(pJSON), req.Enabled,
		)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusCreated, req)
		return
	}
	rows, err := s.DB.Query(r.Context(), `SELECT id, priority, direction, name, action_kind, enabled FROM gateway_rules ORDER BY priority ASC`)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	rules := make([]map[string]any, 0)
	for rows.Next() {
		var id, dir, name, act string
		var prio int
		var en bool
		if err := rows.Scan(&id, &prio, &dir, &name, &act, &en); err == nil {
			rules = append(rules, map[string]any{"id": id, "priority": prio, "direction": dir, "name": name, "action_kind": act, "enabled": en})
		}
	}
	if err := rows.Err(); err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"rules": rules})
}

func (s *Server) handleQuarantine(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var req struct {
			Action string `json:"action"`
			QID    string `json:"qid"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid request")
			return
		}
		if s.Agent != nil {
			if rpc, err := s.Agent.Service(); err == nil {
				_, _ = rpc.ManageRspamdQuarantine(r.Context(), &agentv1.ManageRspamdQuarantineRequest{Action: req.Action, Qid: req.QID})
			}
		}
		_ = gateway.UpdateQuarantineStatus(r.Context(), s.DB, req.QID, req.Action)
		respondJSON(w, http.StatusOK, map[string]any{"ok": true, "qid": req.QID, "action": req.Action})
		return
	}
	items, err := gateway.ListQuarantineItems(r.Context(), s.DB, r.URL.Query().Get("domain_id"), 100)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if items == nil {
		items = make([]gateway.QuarantineRecord, 0)
	}
	respondJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) handleTrackingCenter(w http.ResponseWriter, r *http.Request) {
	items, err := gateway.SearchTrackingEvents(r.Context(), s.DB, r.URL.Query().Get("q"), r.URL.Query().Get("status"), 100)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if items == nil {
		items = make([]gateway.TrackingEvent, 0)
	}
	respondJSON(w, http.StatusOK, map[string]any{"events": items})
}

func (s *Server) handleAuditLogs(w http.ResponseWriter, r *http.Request) {
	if strings.HasSuffix(r.URL.Path, "/verify") {
		cnt, valid, broken, err := s.Repo.VerifyAuditLogChain(r.Context())
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]any{"count": cnt, "chain_valid": valid, "broken_at_seq": broken})
		return
	}
	rows, err := s.DB.Query(r.Context(),
		`SELECT id, seq_num, actor_email, action, resource_type, resource_id, ip_address, entry_hash, created_at
		 FROM audit_logs ORDER BY seq_num DESC LIMIT 200`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	logs := make([]map[string]any, 0)
	for rows.Next() {
		var id, email, action, rt, rid, ip, hash, createdAt string
		var seq int64
		if err := rows.Scan(&id, &seq, &email, &action, &rt, &rid, &ip, &hash, &createdAt); err == nil {
			logs = append(logs, map[string]any{
				"id": id, "seq_num": seq, "actor_email": email, "action": action,
				"resource_type": rt, "resource_id": rid, "ip_address": ip, "entry_hash": hash, "created_at": createdAt,
			})
		}
	}
	if err := rows.Err(); err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"logs": logs})
}

func (s *Server) handleServiceConfigEditor(w http.ResponseWriter, r *http.Request) {
	if s.Agent == nil {
		respondError(w, http.StatusServiceUnavailable, "privileged agent unavailable")
		return
	}
	rpc, err := s.Agent.Service()
	if err != nil {
		respondError(w, http.StatusServiceUnavailable, err.Error())
		return
	}
	svc := r.URL.Query().Get("service")
	sub := r.URL.Query().Get("sub_path")
	if r.Method == http.MethodGet {
		res, err := rpc.ReadServiceConfig(r.Context(), &agentv1.ReadServiceConfigRequest{Service: svc, SubPath: sub})
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, res)
		return
	}
	var req struct {
		Service string `json:"service"`
		SubPath string `json:"sub_path"`
		Content string `json:"content"`
	}
	if err := decodeJSONBody(w, r, &req, 1024*1024); err != nil {
		respondError(w, http.StatusBadRequest, "invalid config payload")
		return
	}
	res, err := rpc.WriteServiceConfig(r.Context(), &agentv1.WriteServiceConfigRequest{
		Service: req.Service, SubPath: req.SubPath, Content: req.Content,
	})
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, res)
}

func (s *Server) handleAliasesCRUD(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	aliasID := chi.URLParam(r, "id")

	if r.Method == http.MethodDelete {
		if aliasID == "" {
			respondError(w, http.StatusBadRequest, "missing alias ID")
			return
		}
		if err := s.Repo.DeleteAlias(r.Context(), aliasID); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
		return
	}

	if r.Method == http.MethodPost || r.Method == http.MethodPut || r.Method == http.MethodPatch {
		var in core.AliasUpsertInput
		if err := decodeJSONBody(w, r, &in, 32768); err != nil {
			respondError(w, http.StatusBadRequest, "invalid alias payload")
			return
		}
		if in.DomainID == "" && aliasID != "" {
			if existing, err := s.Repo.GetAlias(r.Context(), aliasID); err == nil {
				in.DomainID = existing.DomainID
			}
		}
		if !actor.CanWriteDomain("", in.DomainID) {
			respondError(w, http.StatusForbidden, "forbidden")
			return
		}
		rec, err := s.Repo.UpsertAliasWithCycleCheck(r.Context(), in)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		if s.Agent != nil {
			if rpc, aErr := s.Agent.Service(); aErr == nil {
				_, _ = rpc.SyncMailAlias(r.Context(), &agentv1.SyncMailAliasRequest{
					DomainName:        rec.DomainName,
					SourceLocalPart:   rec.SourceLocalPart,
					DestinationEmails: rec.DestinationEmails,
					KeepLocalCopy:     rec.KeepLocalCopy,
					SenderBcc:         rec.SenderBCC,
					RecipientBcc:      rec.RecipientBCC,
					Active:            rec.Active,
				})
			}
		}
		respondJSON(w, http.StatusOK, rec)
		return
	}

	if aliasID != "" {
		rec, err := s.Repo.GetAlias(r.Context(), aliasID)
		if err != nil {
			respondError(w, http.StatusNotFound, "alias not found")
			return
		}
		respondJSON(w, http.StatusOK, rec)
		return
	}

	domID := r.URL.Query().Get("domain_id")
	aliases, err := s.Repo.ListAliases(r.Context(), domID)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	out := make([]core.AliasRecord, 0, len(aliases))
	for _, a := range aliases {
		if actor.IsGlobalAdmin() || actor.DomainID == a.DomainID {
			out = append(out, a)
		}
	}
	respondJSON(w, http.StatusOK, map[string]any{"aliases": out})
}

func (s *Server) handleAliasesImportCSV(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		DomainID string `json:"domain_id"`
		CSVData  string `json:"csv_data"`
	}
	if err := decodeJSONBody(w, r, &req, 1024*1024); err != nil {
		respondError(w, http.StatusBadRequest, "invalid CSV import payload")
		return
	}
	if !actor.CanWriteDomain("", req.DomainID) {
		respondError(w, http.StatusForbidden, "forbidden")
		return
	}
	lines := strings.Split(req.CSVData, "\n")
	imported := 0
	errList := make([]string, 0)
	for i, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" || (i == 0 && strings.HasPrefix(strings.ToLower(line), "source")) {
			continue
		}
		parts := strings.Split(line, ",")
		if len(parts) < 2 {
			continue
		}
		src := strings.TrimSpace(parts[0])
		dests := strings.Split(strings.TrimSpace(parts[1]), ";")
		desc := ""
		if len(parts) >= 3 {
			desc = strings.TrimSpace(parts[2])
		}
		_, err := s.Repo.UpsertAliasWithCycleCheck(r.Context(), core.AliasUpsertInput{
			DomainID:        req.DomainID,
			SourceLocalPart: src,
			Destinations:    dests,
			Active:          true,
			Description:     desc,
		})
		if err != nil {
			errList = append(errList, fmt.Sprintf("line %d (%s): %v", i+1, src, err))
		} else {
			imported++
		}
	}
	respondJSON(w, http.StatusOK, map[string]any{
		"imported": imported,
		"errors":   errList,
	})
}

func (s *Server) handleAccountDetail(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	accID := chi.URLParam(r, "id")
	var id, orgID, domID, cosID, email, disp, role, st, spamOverride string
	var q int64
	var outLim, burst int
	var mustChg, hold, res bool
	err := s.DB.QueryRow(r.Context(),
		`SELECT id, org_id, domain_id, COALESCE(cos_id,''), email, display_name, role, status,
		        quota_override_mb, outbound_limit_hour, ratelimit_burst, spam_action_override,
		        must_change_password, litigation_hold, is_resource
		 FROM accounts WHERE id = ? AND deleted_at IS NULL`,
		accID,
	).Scan(&id, &orgID, &domID, &cosID, &email, &disp, &role, &st, &q, &outLim, &burst, &spamOverride, &mustChg, &hold, &res)
	if err != nil {
		respondError(w, http.StatusNotFound, "account not found")
		return
	}
	if !actor.CanAccessAccount(id, orgID, domID, false) {
		respondError(w, http.StatusForbidden, "forbidden")
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{
		"id": id, "org_id": orgID, "domain_id": domID, "cos_id": cosID, "email": email, "display_name": disp,
		"role": role, "status": st, "quota_override_mb": q, "quota_mb": q,
		"outbound_limit_hour": outLim, "ratelimit_burst": burst, "spam_action_override": spamOverride,
		"must_change_password": mustChg, "litigation_hold": hold, "is_resource": res,
	})
}

func (s *Server) handleAccountUpdate(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	accID := chi.URLParam(r, "id")
	var req struct {
		DisplayName        string `json:"display_name"`
		COSID              string `json:"cos_id"`
		Status             string `json:"status"`
		QuotaOverrideMB    int64  `json:"quota_override_mb"`
		OutboundLimitHour  int    `json:"outbound_limit_hour"`
		RatelimitBurst     int    `json:"ratelimit_burst"`
		SpamActionOverride string `json:"spam_action_override"`
		LitigationHold     bool   `json:"litigation_hold"`
		MustChangePassword bool   `json:"must_change_password"`
	}
	if err := decodeJSONBody(w, r, &req, 16384); err != nil {
		respondError(w, http.StatusBadRequest, "invalid update payload")
		return
	}

	var domID, orgID, email string
	if err := s.DB.QueryRow(r.Context(), `SELECT domain_id, org_id, email FROM accounts WHERE id = ? AND deleted_at IS NULL`, accID).Scan(&domID, &orgID, &email); err != nil {
		respondError(w, http.StatusNotFound, "account not found")
		return
	}
	if !actor.CanWriteDomain(orgID, domID) {
		respondError(w, http.StatusForbidden, "forbidden")
		return
	}

	cosVal := any(req.COSID)
	if req.COSID == "" {
		cosVal = nil
	}

	_, err := s.DB.Exec(r.Context(),
		`UPDATE accounts SET
			display_name = ?, cos_id = ?, status = ?, quota_override_mb = ?,
			outbound_limit_hour = ?, ratelimit_burst = ?, spam_action_override = ?,
			litigation_hold = ?, must_change_password = ?
		 WHERE id = ?`,
		req.DisplayName, cosVal, req.Status, req.QuotaOverrideMB,
		req.OutboundLimitHour, req.RatelimitBurst, req.SpamActionOverride,
		req.LitigationHold, req.MustChangePassword,
		accID,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}

	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID:      actor.AccountID,
		ActorEmail:   actor.Email,
		Action:       "account.update",
		ResourceType: "account",
		ResourceID:   accID,
		IPAddress:    clientIPFromCtx(r.Context()),
		Detail:       map[string]string{"email": email, "status": req.Status},
	})

	respondJSON(w, http.StatusOK, map[string]any{"status": "updated", "id": accID})
}

func (s *Server) handleAccountDelete(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	accID := chi.URLParam(r, "id")

	var domID, orgID, email string
	var hold bool
	if err := s.DB.QueryRow(r.Context(), `SELECT domain_id, org_id, email, litigation_hold FROM accounts WHERE id = ? AND deleted_at IS NULL`, accID).Scan(&domID, &orgID, &email, &hold); err != nil {
		respondError(w, http.StatusNotFound, "account not found")
		return
	}
	if !actor.CanWriteDomain(orgID, domID) {
		respondError(w, http.StatusForbidden, "forbidden")
		return
	}
	if hold {
		respondError(w, http.StatusBadRequest, "cannot delete account: litigation hold active")
		return
	}

	_, err := s.DB.Exec(r.Context(), `UPDATE accounts SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?`, accID)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}

	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID:      actor.AccountID,
		ActorEmail:   actor.Email,
		Action:       "account.delete",
		ResourceType: "account",
		ResourceID:   accID,
		IPAddress:    clientIPFromCtx(r.Context()),
		Detail:       map[string]string{"email": email},
	})

	respondJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

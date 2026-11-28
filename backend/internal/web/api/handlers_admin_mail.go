/*
 * handlers_admin_mail.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"encoding/json"
	"net/http"
	"strings"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/auth"
	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/gateway"
	"github.com/alsyundawy/SparkMailServer/backend/internal/mail"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

func (s *Server) handleListDomains(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	rows, err := s.DB.Query(r.Context(),
		`SELECT id, org_id, domain_name, dkim_selector, staged_dkim_selector, dkim_rsa_public, dkim_ed25519_public,
			mta_sts_mode, catchall_address, routing_mode, routing_nexthop, outbound_ip,
			disclaimer_enabled, disclaimer_html, disclaimer_text, disclaimer_exclusions_json,
			bimi_enabled, bimi_svg_url, bimi_vmc_url,
			quarantine_digest_enabled, quarantine_digest_freq,
			antispam_enabled, greylisting_enabled, arc_enabled, status
		 FROM domains ORDER BY domain_name ASC`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	allowed := make([]map[string]any, 0)
	for rows.Next() {
		var id, orgID, domName, sel, stagedSel, rsaPub, edPub, mta, catchall, rmode, rnext, outIP, dHTML, dText, dExcl, bSVG, bVMC, qFreq, status string
		var discEn, bimiEn, qDigEn, antispam, grey, arc bool
		if sErr := rows.Scan(&id, &orgID, &domName, &sel, &stagedSel, &rsaPub, &edPub,
			&mta, &catchall, &rmode, &rnext, &outIP,
			&discEn, &dHTML, &dText, &dExcl,
			&bimiEn, &bSVG, &bVMC,
			&qDigEn, &qFreq,
			&antispam, &grey, &arc, &status); sErr == nil {
			if actor.CanReadDomain(orgID, id) {
				var excl []string
				_ = json.Unmarshal([]byte(dExcl), &excl)
				allowed = append(allowed, map[string]any{
					"id": id, "org_id": orgID, "domain_name": domName,
					"dkim_selector": sel, "staged_dkim_selector": stagedSel,
					"dkim_rsa_public": rsaPub, "dkim_ed25519_public": edPub,
					"mta_sts_mode": mta, "catchall_address": catchall,
					"routing_mode": rmode, "routing_nexthop": rnext, "outbound_ip": outIP,
					"disclaimer_enabled": discEn, "disclaimer_html": dHTML, "disclaimer_text": dText, "disclaimer_exclusions": excl,
					"bimi_enabled": bimiEn, "bimi_svg_url": bSVG, "bimi_vmc_url": bVMC,
					"quarantine_digest_enabled": qDigEn, "quarantine_digest_freq": qFreq,
					"antispam_enabled": antispam, "greylisting_enabled": grey, "arc_enabled": arc, "status": status,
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
	if r.Method == http.MethodPost {
		var cos core.COSProfile
		if err := decodeJSONBody(w, r, &cos, 16384); err != nil {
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
	rows, err := s.DB.Query(r.Context(),
		`SELECT id, org_id, name, quota_mb, max_send_hour, max_msg_bytes, retention_days, is_default FROM classes_of_service ORDER BY name ASC`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	out := make([]core.COSProfile, 0)
	for rows.Next() {
		var c core.COSProfile
		if err := rows.Scan(&c.ID, &c.OrgID, &c.Name, &c.QuotaMB, &c.MaxSendHour, &c.MaxMsgBytes, &c.RetentionDays, &c.IsDefault); err != nil {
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
	if r.Method == http.MethodPost {
		var req struct {
			DomainID      string               `json:"domain_id"`
			Address       string               `json:"address"`
			DisplayName   string               `json:"display_name"`
			DLType        string               `json:"dl_type"`
			DynamicFilter core.DynamicDLFilter `json:"dynamic_filter"`
		}
		if err := decodeJSONBody(w, r, &req, 16384); err != nil {
			respondError(w, http.StatusBadRequest, "invalid DL payload")
			return
		}
		created, err := s.Repo.CreateDistributionList(r.Context(), core.DistributionList{
			DomainID: req.DomainID, Address: req.Address, DisplayName: req.DisplayName,
			DLType: req.DLType, DynamicFilter: req.DynamicFilter, Active: true,
		}, uuid.NewString())
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusCreated, created)
		return
	}
	rows, err := s.DB.Query(r.Context(), `SELECT id, domain_id, address, display_name, dl_type, moderation_mode, active FROM distribution_lists ORDER BY address ASC`)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id, domID, addr, disp, dlType, modMode string
		var active bool
		if err := rows.Scan(&id, &domID, &addr, &disp, &dlType, &modMode, &active); err == nil {
			if actor.IsGlobalAdmin() || actor.DomainID == domID {
				list = append(list, map[string]any{"id": id, "domain_id": domID, "address": addr, "display_name": disp, "dl_type": dlType, "moderation_mode": modMode, "active": active})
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

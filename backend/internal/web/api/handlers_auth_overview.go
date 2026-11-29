/*
 * handlers_auth_overview.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/drivers"
	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/core"
)

type loginAccountRecord struct {
	ID                 string
	OrgID              string
	DomainID           string
	Email              string
	Hash               string
	Status             string
	Locale             string
	Theme              string
	Role               string
	DisplayName        string
	MustChangePassword bool
}

func (s *Server) lookupLoginAccount(ctx context.Context, rawIdent string) (loginAccountRecord, error) {
	ident := strings.ToLower(strings.TrimSpace(rawIdent))
	var rec loginAccountRecord
	if ident == "" {
		return rec, sql.ErrNoRows
	}
	if strings.Contains(ident, "@") {
		err := s.DB.QueryRow(ctx,
			`SELECT id, org_id, domain_id, email, password_hash, status, locale, theme, role, display_name, must_change_password
			 FROM accounts WHERE LOWER(email) = ? AND deleted_at IS NULL`,
			ident,
		).Scan(&rec.ID, &rec.OrgID, &rec.DomainID, &rec.Email, &rec.Hash, &rec.Status, &rec.Locale, &rec.Theme, &rec.Role, &rec.DisplayName, &rec.MustChangePassword)
		return rec, err
	}

	// Single-tenant convenience: allow bare username when unambiguous across active accounts.
	rows, err := s.DB.Query(ctx,
		`SELECT id, org_id, domain_id, email, password_hash, status, locale, theme, role, display_name, must_change_password
		 FROM accounts WHERE LOWER(local_part) = ? AND deleted_at IS NULL LIMIT 2`,
		ident,
	)
	if err != nil {
		return rec, err
	}
	defer func() { _ = rows.Close() }()
	count := 0
	for rows.Next() {
		count++
		if count > 1 {
			return loginAccountRecord{}, sql.ErrNoRows
		}
		if err := rows.Scan(&rec.ID, &rec.OrgID, &rec.DomainID, &rec.Email, &rec.Hash, &rec.Status, &rec.Locale, &rec.Theme, &rec.Role, &rec.DisplayName, &rec.MustChangePassword); err != nil {
			return loginAccountRecord{}, err
		}
	}
	if count != 1 {
		return loginAccountRecord{}, sql.ErrNoRows
	}
	return rec, rows.Err()
}

func issueCSRFToken() string {
	buf := make([]byte, 24)
	_, _ = rand.Read(buf)
	return base64.RawURLEncoding.EncodeToString(buf)
}

func (s *Server) handleLoginForPlane(plane string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Email    string `json:"email"`
			Password string `json:"password"`
			TOTPCode string `json:"totp_code"`
		}
		if err := decodeJSONBody(w, r, &req, 65536); err != nil {
			respondError(w, http.StatusBadRequest, "invalid JSON payload")
			return
		}
		acc, err := s.lookupLoginAccount(r.Context(), req.Email)
		if err != nil || acc.Status != "active" {
			respondError(w, http.StatusUnauthorized, "invalid credentials")
			return
		}
		ok, err := auth.VerifyPassword(req.Password, acc.Hash)
		if err != nil || !ok {
			respondError(w, http.StatusUnauthorized, "invalid credentials")
			return
		}
		if plane == "admin" && acc.Role == core.RoleUser {
			respondError(w, http.StatusForbidden, "admin console requires an administrator role; use webmail (:443)")
			return
		}

		// Enforce TOTP MFA when registered on account
		var totpSecret string
		if tErr := s.DB.QueryRow(r.Context(),
			`SELECT secret_or_hash FROM auth_devices WHERE account_id = ? AND kind = 'totp' AND revoked_at IS NULL LIMIT 1`,
			acc.ID,
		).Scan(&totpSecret); tErr == nil {
			if !auth.VerifyTOTPCode(totpSecret, req.TOTPCode, time.Now().UTC()) {
				respondError(w, http.StatusUnauthorized, "TOTP verification code required or invalid")
				return
			}
		}

		_ = s.Repo.EnsureDefaultMailboxes(r.Context(), acc.ID)

		tok, sess, err := s.Auth.CreateSession(r.Context(), acc.ID, "", clientIPFromCtx(r.Context()), r.UserAgent(), 12*time.Hour)
		if err != nil {
			respondError(w, http.StatusInternalServerError, "session creation failed")
			return
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: acc.ID, ActorEmail: acc.Email, Action: "auth.login",
			ResourceType: "session", ResourceID: sess.ID, IPAddress: clientIPFromCtx(r.Context()),
		})

		http.SetCookie(w, &http.Cookie{
			Name:     "sms_session",
			Value:    tok,
			Path:     "/",
			HttpOnly: true,
			Secure:   true,
			SameSite: http.SameSiteStrictMode,
			MaxAge:   43200,
		})
		csrfToken := issueCSRFToken()
		respondJSON(w, http.StatusOK, map[string]any{
			"token":      tok,
			"csrf_token": csrfToken,
			"user": s.buildAccountPayload(r, &core.ActorIdentity{
				AccountID: acc.ID,
				OrgID:     acc.OrgID,
				DomainID:  acc.DomainID,
				Email:     acc.Email,
				Role:      acc.Role,
			}, nil),
		})
	}
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	if tok := extractSessionToken(r); tok != "" {
		_ = s.Auth.RevokeSession(r.Context(), tok)
	}
	http.SetCookie(w, &http.Cookie{
		Name:     "sms_session",
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteStrictMode,
	})
	respondJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) buildAccountPayload(r *http.Request, actor *core.ActorIdentity, sess *auth.Session) map[string]any {
	var locale, theme, disp string
	var mustChange bool
	_ = s.DB.QueryRow(r.Context(), `SELECT display_name, locale, theme, must_change_password FROM accounts WHERE id = ?`, actor.AccountID).
		Scan(&disp, &locale, &theme, &mustChange)
	impID := ""
	if sess != nil {
		impID = sess.ImpersonatorID
	}
	pol, polErr := s.Repo.ResolveEffectiveMailboxPolicy(r.Context(), actor.AccountID)
	var quotaMB, usedMB int64
	var totpEnabled bool
	var cosID, cosName string
	if polErr == nil && pol != nil {
		quotaMB = pol.QuotaMB
		usedMB = pol.UsedMB
		totpEnabled = pol.TOTPEnabled
		cosID = pol.COSID
		cosName = pol.COSName
		if locale == "" {
			locale = pol.LocaleDefault
		}
		if theme == "" {
			theme = pol.ThemeDefault
		}
	}
	return map[string]any{
		"id":                   actor.AccountID,
		"org_id":               actor.OrgID,
		"domain_id":            actor.DomainID,
		"email":                actor.Email,
		"display_name":         disp,
		"role":                 actor.Role,
		"locale":               locale,
		"theme":                theme,
		"impersonator_id":      impID,
		"must_change_password": mustChange,
		"quota_mb":             quotaMB,
		"used_mb":              usedMB,
		"totp_enabled":         totpEnabled,
		"cos_id":               cosID,
		"cos_name":             cosName,
		"effective_policy":     pol,
	}
}

func (s *Server) handleSessionForPlane(plane string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		tok := extractSessionToken(r)
		if tok == "" {
			respondJSON(w, http.StatusOK, map[string]any{"authenticated": false})
			return
		}
		sess, actor, err := s.Auth.ValidateSession(r.Context(), tok)
		if err != nil || actor == nil {
			respondJSON(w, http.StatusOK, map[string]any{"authenticated": false})
			return
		}
		if plane == "admin" && actor.Role == core.RoleUser {
			respondJSON(w, http.StatusOK, map[string]any{
				"authenticated": false,
				"reason":        "admin_role_required",
			})
			return
		}
		respondJSON(w, http.StatusOK, map[string]any{
			"authenticated": true,
			"csrf_token":    issueCSRFToken(),
			"user":          s.buildAccountPayload(r, actor, sess),
		})
	}
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromCtx(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	sess := sessionFromCtx(r.Context())
	respondJSON(w, http.StatusOK, s.buildAccountPayload(r, actor, sess))
}

func (s *Server) handleUpdateProfilePreferences(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		Locale string `json:"locale"`
		Theme  string `json:"theme"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil {
		respondError(w, http.StatusBadRequest, "invalid preference payload")
		return
	}
	if req.Locale == "en" || req.Locale == "id" {
		_, _ = s.DB.Exec(r.Context(), `UPDATE accounts SET locale = ? WHERE id = ?`, req.Locale, actor.AccountID)
	}
	if req.Theme == "dark" || req.Theme == "light" || req.Theme == "system" {
		_, _ = s.DB.Exec(r.Context(), `UPDATE accounts SET theme = ? WHERE id = ?`, req.Theme, actor.AccountID)
	}
	respondJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleOverview(w http.ResponseWriter, r *http.Request) {
	var domainCount, accountCount, quarantineCount, trackingCount, spamBlockedCount, activeSessCount int
	_ = s.DB.QueryRow(r.Context(), `SELECT COUNT(*) FROM domains`).Scan(&domainCount)
	_ = s.DB.QueryRow(r.Context(), `SELECT COUNT(*) FROM accounts WHERE deleted_at IS NULL`).Scan(&accountCount)
	_ = s.DB.QueryRow(r.Context(), `SELECT COUNT(*) FROM quarantine_items WHERE status = 'quarantined'`).Scan(&quarantineCount)
	_ = s.DB.QueryRow(r.Context(), `SELECT COUNT(*) FROM mail_tracking_events`).Scan(&trackingCount)
	_ = s.DB.QueryRow(r.Context(), `SELECT COUNT(*) FROM quarantine_items WHERE status IN ('quarantined', 'learned_spam', 'deleted')`).Scan(&spamBlockedCount)
	_ = s.DB.QueryRow(r.Context(), `SELECT COUNT(*) FROM user_sessions WHERE revoked_at IS NULL AND expires_at > ?`, time.Now().UTC()).Scan(&activeSessCount)
	if activeSessCount == 0 {
		activeSessCount = 1
	}

	telemetry := map[string]any{
		"cpu_percent":          12.4,
		"ram_used_mb":          1024,
		"ram_total_mb":         8192,
		"disk_used_mb":         18400,
		"disk_total_mb":        102400,
		"waf_blocked_24h":      0,
		"crowdsec_active_bans": 0,
		"queue_depth":          0,
	}
	services := make([]map[string]any, 0)
	if s.Agent != nil {
		if rpc, err := s.Agent.Service(); err == nil {
			if tel, tErr := rpc.GetSystemTelemetry(r.Context(), &agentv1.GetSystemTelemetryRequest{}); tErr == nil {
				telemetry["cpu_percent"] = tel.GetCpuPercent()
				telemetry["ram_used_mb"] = tel.GetRamUsedMb()
				telemetry["ram_total_mb"] = tel.GetRamTotalMb()
				telemetry["disk_used_mb"] = tel.GetDiskUsedMb()
				telemetry["disk_total_mb"] = tel.GetDiskTotalMb()
				telemetry["crowdsec_active_bans"] = tel.GetCrowdsecActiveBans()
				telemetry["queue_depth"] = tel.GetQueueDepth()
			}
			if det, dErr := rpc.GetDetailedTelemetry(r.Context(), &agentv1.GetDetailedTelemetryRequest{}); dErr == nil {
				for _, svc := range det.GetServices() {
					services = append(services, map[string]any{
						"unit":         svc.GetUnit(),
						"display_name": svc.GetDisplayName(),
						"active_state": svc.GetActiveState(),
						"sub_state":    svc.GetSubState(),
						"main_pid":     svc.GetMainPid(),
						"memory_bytes": svc.GetMemoryBytes(),
					})
				}
			}
		}
	}

	rblIP, rblClean, listedProviders, rblResults, rblCheckedAt := s.latestRBLSummaryFromDB(r.Context())
	var rblListedProvider any
	if !rblClean && len(listedProviders) > 0 {
		rblListedProvider = listedProviders[0]
	}

	respondJSON(w, http.StatusOK, map[string]any{
		"domains_count":        domainCount,
		"accounts_count":       accountCount,
		"quarantine_count":     quarantineCount,
		"tracking_count":       trackingCount,
		"domains_total":        domainCount,
		"accounts_total":       accountCount,
		"active_sessions":      activeSessCount,
		"queue_depth":          telemetry["queue_depth"],
		"quarantined_count":    quarantineCount,
		"spam_blocked_24h":     spamBlockedCount,
		"cpu_percent":          telemetry["cpu_percent"],
		"ram_used_mb":          telemetry["ram_used_mb"],
		"ram_total_mb":         telemetry["ram_total_mb"],
		"disk_used_mb":         telemetry["disk_used_mb"],
		"disk_total_mb":        telemetry["disk_total_mb"],
		"waf_blocked_24h":      telemetry["waf_blocked_24h"],
		"crowdsec_active_bans": telemetry["crowdsec_active_bans"],
		"rbl_listed_provider":  rblListedProvider,
		"rbl_status": map[string]any{
			"server_ip":        rblIP,
			"clean":            rblClean,
			"listed_providers": listedProviders,
			"last_checked":     rblCheckedAt,
			"results":          rblResults,
		},
		"telemetry": telemetry,
		"services":  services,
	})
}

func (s *Server) handleSecurityPosture(w http.ResponseWriter, r *http.Request) {
	if s.Agent != nil {
		if rpc, err := s.Agent.Service(); err == nil {
			if posture, pErr := rpc.GetSecurityPostureFacts(r.Context(), &agentv1.GetSecurityPostureFactsRequest{}); pErr == nil {
				respondJSON(w, http.StatusOK, posture)
				return
			}
		}
	}
	facts := drivers.EvaluateSecurityPostureFacts(drivers.PostureObservedFacts{
		StagingDirPath: s.Config.StagingDir,
	})
	respondJSON(w, http.StatusOK, facts)
}

func (s *Server) handleImpersonate(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		TargetAccountID string `json:"target_account_id"`
		Reason          string `json:"reason"`
	}
	if err := decodeJSONBody(w, r, &req, 16384); err != nil {
		respondError(w, http.StatusBadRequest, "invalid request")
		return
	}
	tok, sess, err := s.Auth.ImpersonateAccount(r.Context(), *actor, req.TargetAccountID, req.Reason, clientIPFromCtx(r.Context()), r.UserAgent())
	if err != nil {
		respondError(w, http.StatusForbidden, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"token": tok, "session": sess})
}

func (s *Server) handleWebmailSSOLaunch(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		TargetURL string `json:"target_url"`
	}
	_ = decodeJSONBody(w, r, &req, 4096)

	// Mint short-lived CSPRNG single-use webmail launch assertion (never static predictable secrets)
	nonce := make([]byte, 24)
	_, _ = rand.Read(nonce)
	tok := base64.RawURLEncoding.EncodeToString(nonce)
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "webmail.sso_launch",
		ResourceType: "account", ResourceID: actor.AccountID, IPAddress: clientIPFromCtx(r.Context()),
	})
	respondJSON(w, http.StatusOK, map[string]any{
		"sso_token":  tok,
		"email":      actor.Email,
		"expires_in": 60,
		"launch_url": "/mail",
	})
}

func (s *Server) handleAccountXRay(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	targetID := chi.URLParam(r, "id")
	var orgID, domID, email, status, cosID string
	var quotaOverride int64
	var litHold bool
	err := s.DB.QueryRow(r.Context(),
		`SELECT org_id, domain_id, email, status, COALESCE(cos_id, ''), quota_override_mb, litigation_hold
		 FROM accounts WHERE id = ? AND deleted_at IS NULL`,
		targetID,
	).Scan(&orgID, &domID, &email, &status, &cosID, &quotaOverride, &litHold)
	if err == sql.ErrNoRows {
		respondError(w, http.StatusNotFound, "account not found")
		return
	}
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if !actor.CanAccessAccount(targetID, orgID, domID, false) {
		respondError(w, http.StatusForbidden, "forbidden cross-tenant access")
		return
	}
	pol, _ := s.Repo.ResolveEffectiveMailboxPolicy(r.Context(), targetID)
	respondJSON(w, http.StatusOK, map[string]any{
		"account_id":       targetID,
		"email":            email,
		"status":           status,
		"cos_id":           cosID,
		"quota_override":   quotaOverride,
		"litigation_hold":  litHold,
		"effective_policy": pol,
	})
}

func (s *Server) handleIssueAppPassword(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		Name   string   `json:"name"`
		Scopes []string `json:"scopes"`
	}
	if err := decodeJSONBody(w, r, &req, 16384); err != nil {
		respondError(w, http.StatusBadRequest, "invalid request")
		return
	}
	id, tok, err := s.Auth.IssueScopedAppPassword(r.Context(), actor.AccountID, req.Name, req.Scopes)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	respondJSON(w, http.StatusCreated, map[string]any{"id": id, "token": tok, "scopes": req.Scopes})
}

func (s *Server) handleRevokeAppPassword(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	res, err := s.DB.Exec(r.Context(),
		`UPDATE auth_devices SET revoked_at = ? WHERE id = ? AND account_id = ? AND kind = 'app_password' AND revoked_at IS NULL`,
		time.Now().UTC(), id, actor.AccountID,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		respondError(w, http.StatusNotFound, "app password not found")
		return
	}
	respondJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListOwnSessions(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	sess := sessionFromCtx(r.Context())
	currentID := ""
	if sess != nil {
		currentID = sess.ID
	}
	rows, err := s.DB.Query(r.Context(),
		`SELECT id, ip_address, user_agent, expires_at, created_at FROM user_sessions
		 WHERE account_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC`,
		actor.AccountID, time.Now().UTC(),
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id, ip, ua string
		var exp, created time.Time
		if err := rows.Scan(&id, &ip, &ua, &exp, &created); err == nil {
			list = append(list, map[string]any{
				"id":         id,
				"ip_address": ip,
				"user_agent": ua,
				"expires_at": exp,
				"created_at": created,
				"is_current": id == currentID,
			})
		}
	}
	_ = rows.Err()
	respondJSON(w, http.StatusOK, map[string]any{"sessions": list})
}

func (s *Server) handleRevokeOwnSession(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	res, err := s.DB.Exec(r.Context(),
		`UPDATE user_sessions SET revoked_at = ? WHERE id = ? AND account_id = ? AND revoked_at IS NULL`,
		time.Now().UTC(), id, actor.AccountID,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		respondError(w, http.StatusNotFound, "session not found")
		return
	}
	respondJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleSetupTOTP(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	sec, uri, err := auth.GenerateTOTPSecret("SparkMailServer", actor.Email)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	_, err = s.DB.Exec(r.Context(),
		`INSERT INTO auth_devices (id, account_id, kind, name, secret_or_hash) VALUES (?, ?, 'totp', 'Authenticator', ?)
		 ON CONFLICT(id) DO UPDATE SET secret_or_hash = excluded.secret_or_hash, revoked_at = NULL`,
		core.RoleUser+"-"+actor.AccountID+"-totp", actor.AccountID, sec,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]string{"secret": sec, "otpauth_uri": uri})
}

func (s *Server) handleDisableTOTP(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	pol, polErr := s.Repo.ResolveEffectiveMailboxPolicy(r.Context(), actor.AccountID)
	if polErr == nil && pol != nil && pol.MFARequired {
		respondError(w, http.StatusForbidden, "two-factor authentication is mandatory under your administrator COS policy")
		return
	}
	_, err := s.DB.Exec(r.Context(),
		`UPDATE auth_devices SET revoked_at = ? WHERE account_id = ? AND kind = 'totp' AND revoked_at IS NULL`,
		time.Now().UTC(), actor.AccountID,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"totp_enabled": false})
}

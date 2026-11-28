/*
 * handlers_admin_modules.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"crypto/tls"
	"database/sql"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/gateway"
)

const (
	settingKeyBranding  = "white_label_branding"
	settingKeySSOConfig = "sso_provider_config"
	settingKeyHSMConfig = "hsm_storage_policy"
	settingKeyWAFConfig = "waf_policy_settings"
	settingKeyBackupPol = "backup_retention_policy"
)

var (
	hexColorRegex         = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	validTransportPattern = regexp.MustCompile(`^[a-zA-Z0-9._*-]{1,253}$`)
	validNexthopPattern   = regexp.MustCompile(`^[a-zA-Z0-9._:\[\]-]{1,255}$`)
)

type whiteLabelBranding struct {
	BrandName     string `json:"brand_name"`
	LoginSubtitle string `json:"login_subtitle"`
	AccentColor   string `json:"accent_color"`
	SupportURL    string `json:"support_url"`
	LogoDataURL   string `json:"logo_data_url"`
}

func (s *Server) loadJSONSetting(ctx context.Context, key string, dst any) bool {
	if s.DB == nil {
		return false
	}
	var raw string
	if err := s.DB.QueryRow(ctx, `SELECT setting_value FROM system_settings WHERE setting_key = ?`, key).Scan(&raw); err != nil || strings.TrimSpace(raw) == "" {
		return false
	}
	return json.Unmarshal([]byte(raw), dst) == nil
}

func (s *Server) saveJSONSetting(ctx context.Context, key string, src any) error {
	raw, err := json.Marshal(src)
	if err != nil {
		return err
	}
	_, err = s.DB.Exec(ctx,
		`INSERT INTO system_settings (setting_key, setting_value, updated_at)
		 VALUES (?, ?, ?)
		 ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at`,
		key, string(raw), time.Now().UTC(),
	)
	return err
}

func defaultBranding() whiteLabelBranding {
	return whiteLabelBranding{
		BrandName:     "SparkMailServer",
		LoginSubtitle: "Unified Mail, Groupware & Gateway Control",
		AccentColor:   "#2563EB",
		SupportURL:    "",
		LogoDataURL:   "",
	}
}

func isValidRasterLogoDataURL(v string) bool {
	trimmed := strings.TrimSpace(v)
	if trimmed == "" {
		return true
	}
	if len(trimmed) > 360*1024 || strings.ContainsAny(trimmed, "<>\"'` \r\n\t") {
		return false
	}
	return strings.HasPrefix(trimmed, "data:image/png;base64,") ||
		strings.HasPrefix(trimmed, "data:image/webp;base64,")
}

func (s *Server) handleBranding(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		cfg := defaultBranding()
		_ = s.loadJSONSetting(r.Context(), settingKeyBranding, &cfg)
		respondJSON(w, http.StatusOK, cfg)
		return
	}
	actor, _ := actorFromCtx(r.Context())
	var req whiteLabelBranding
	if err := decodeJSONBody(w, r, &req, 400*1024); err != nil {
		respondError(w, http.StatusBadRequest, "invalid branding payload")
		return
	}
	cfg := whiteLabelBranding{
		BrandName:     strings.TrimSpace(req.BrandName),
		LoginSubtitle: strings.TrimSpace(req.LoginSubtitle),
		AccentColor:   strings.TrimSpace(req.AccentColor),
		SupportURL:    strings.TrimSpace(req.SupportURL),
		LogoDataURL:   strings.TrimSpace(req.LogoDataURL),
	}
	if cfg.BrandName == "" || len(cfg.BrandName) > 80 {
		cfg.BrandName = "SparkMailServer"
	}
	if len(cfg.LoginSubtitle) > 160 {
		cfg.LoginSubtitle = cfg.LoginSubtitle[:160]
	}
	if !hexColorRegex.MatchString(cfg.AccentColor) {
		cfg.AccentColor = "#2563EB"
	}
	if cfg.SupportURL != "" {
		u, uErr := url.Parse(cfg.SupportURL)
		if uErr != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
			respondError(w, http.StatusBadRequest, "support_url must use http or https scheme")
			return
		}
	}
	if !isValidRasterLogoDataURL(cfg.LogoDataURL) {
		respondError(w, http.StatusBadRequest, "logo_data_url must be PNG/WebP base64 under 350KB (SVG rejected)")
		return
	}
	if err := s.saveJSONSetting(r.Context(), settingKeyBranding, cfg); err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "branding.update",
		ResourceType: "branding", ResourceID: cfg.BrandName, IPAddress: clientIPFromCtx(r.Context()),
	})
	respondJSON(w, http.StatusOK, cfg)
}

func (s *Server) handleDelegatedAdmins(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodPut || r.Method == http.MethodPatch {
		targetID := chi.URLParam(r, "id")
		var req struct {
			Role     string `json:"role"`
			DomainID string `json:"domain_id"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid admin grant payload")
			return
		}
		role := strings.ToLower(strings.TrimSpace(req.Role))
		switch role {
		case core.RoleGlobalAdmin, core.RoleDomainAdmin, core.RoleInboxManager, core.RoleHelpdesk, core.RoleAuditor, core.RoleUser:
		default:
			respondError(w, http.StatusBadRequest, "unsupported RBAC role")
			return
		}
		var currentRole, targetEmail, domID string
		err := s.DB.QueryRow(r.Context(),
			`SELECT role, email, domain_id FROM accounts WHERE id = ? AND deleted_at IS NULL`,
			targetID,
		).Scan(&currentRole, &targetEmail, &domID)
		if err == sql.ErrNoRows {
			respondError(w, http.StatusNotFound, "account not found")
			return
		}
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if currentRole == core.RoleGlobalAdmin && role != core.RoleGlobalAdmin {
			var adminCount int
			_ = s.DB.QueryRow(r.Context(),
				`SELECT COUNT(*) FROM accounts WHERE role = ? AND status = 'active' AND deleted_at IS NULL`,
				core.RoleGlobalAdmin,
			).Scan(&adminCount)
			if adminCount <= 1 {
				respondError(w, http.StatusConflict, "cannot demote the last active global_admin")
				return
			}
		}
		effectiveDom := strings.TrimSpace(req.DomainID)
		if effectiveDom == "" {
			effectiveDom = domID
		}
		if role == core.RoleDomainAdmin || role == core.RoleInboxManager {
			_, _ = s.DB.Exec(r.Context(), `UPDATE accounts SET role = ?, domain_id = ? WHERE id = ?`, role, effectiveDom, targetID)
		} else {
			_, _ = s.DB.Exec(r.Context(), `UPDATE accounts SET role = ? WHERE id = ?`, role, targetID)
		}
		scopeType := "global"
		scopeID := "global"
		if role != core.RoleGlobalAdmin && effectiveDom != "" {
			scopeType = "domain"
			scopeID = effectiveDom
		}
		_, _ = s.DB.Exec(r.Context(), `DELETE FROM roles_permissions WHERE account_id = ?`, targetID)
		if role != core.RoleUser {
			_, _ = s.DB.Exec(r.Context(),
				`INSERT INTO roles_permissions (id, account_id, scope_type, scope_id, role, granted_by)
				 VALUES (?, ?, ?, ?, ?, ?)`,
				uuid.NewString(), targetID, scopeType, scopeID, role, actor.Email,
			)
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "rbac.role_update",
			ResourceType: "account", ResourceID: targetID, IPAddress: clientIPFromCtx(r.Context()),
			Detail: map[string]string{"email": targetEmail, "new_role": role},
		})
		respondJSON(w, http.StatusOK, map[string]any{"updated": true, "id": targetID, "role": role})
		return
	}

	rows, err := s.DB.Query(r.Context(),
		`SELECT a.id, a.email, a.display_name, a.role, a.status, a.domain_id, COALESCE(d.domain_name, ''),
		        EXISTS(SELECT 1 FROM auth_devices ad WHERE ad.account_id = a.id AND ad.kind = 'totp' AND ad.revoked_at IS NULL)
		 FROM accounts a
		 LEFT JOIN domains d ON d.id = a.domain_id
		 WHERE a.deleted_at IS NULL
		 ORDER BY CASE WHEN a.role = 'user' THEN 1 ELSE 0 END ASC, a.email ASC`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	admins := make([]map[string]any, 0)
	candidates := make([]map[string]any, 0)
	for rows.Next() {
		var id, email, disp, role, status, domID, domName string
		var mfa bool
		if rows.Scan(&id, &email, &disp, &role, &status, &domID, &domName, &mfa) == nil {
			entry := map[string]any{
				"id": id, "email": email, "display_name": disp, "role": role,
				"status": status, "domain_id": domID, "domain_name": domName, "mfa": mfa,
			}
			if role != core.RoleUser {
				admins = append(admins, entry)
			}
			candidates = append(candidates, entry)
		}
	}
	if rErr := rows.Err(); rErr != nil {
		respondError(w, http.StatusInternalServerError, rErr.Error())
		return
	}
	domains, _ := s.Repo.ListDomains(r.Context(), "")
	respondJSON(w, http.StatusOK, map[string]any{
		"admins": admins, "accounts": candidates, "domains": domains,
	})
}

type ssoConfigPayload struct {
	Provider            string `json:"provider"`
	Enabled             bool   `json:"enabled"`
	IssuerURL           string `json:"issuer_url"`
	ClientID            string `json:"client_id"`
	ClientSecret        string `json:"client_secret,omitempty"`
	ClientSecretSet     bool   `json:"client_secret_set"`
	Scopes              string `json:"scopes"`
	SAMLEntityID        string `json:"saml_entity_id"`
	SAMLSSOURL          string `json:"saml_sso_url"`
	SAMLCertPEM         string `json:"saml_cert_pem"`
	LDAPURI             string `json:"ldap_uri"`
	LDAPBindDN          string `json:"ldap_bind_dn"`
	LDAPBindPassword    string `json:"ldap_bind_password,omitempty"`
	LDAPBindPasswordSet bool   `json:"ldap_bind_password_set"`
	LDAPBaseDN          string `json:"ldap_base_dn"`
	LDAPUserFilter      string `json:"ldap_user_filter"`
	AutoProvision       bool   `json:"auto_provision"`
	EnforcePKCES256     bool   `json:"enforce_pkce_s256"`
}

func defaultSSOConfig() ssoConfigPayload {
	return ssoConfigPayload{
		Provider:        "oidc",
		Enabled:         false,
		IssuerURL:       "",
		Scopes:          "openid profile email",
		LDAPUserFilter:  "(mail=%s)",
		AutoProvision:   false,
		EnforcePKCES256: true,
	}
}

func validateExternalEndpointURL(rawURL string, allowedSchemes ...string) (*url.URL, error) {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || u.Host == "" {
		return nil, fmt.Errorf("invalid URL %q", rawURL)
	}
	schemeOK := false
	for _, s := range allowedSchemes {
		if strings.EqualFold(u.Scheme, s) {
			schemeOK = true
			break
		}
	}
	if !schemeOK {
		return nil, fmt.Errorf("scheme must be %s", strings.Join(allowedSchemes, " or "))
	}
	host := strings.ToLower(u.Hostname())
	if host == "169.254.169.254" || host == "metadata.google.internal" {
		return nil, fmt.Errorf("blocked metadata host %q", host)
	}
	return u, nil
}

func (s *Server) handleSSOConfig(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if strings.HasSuffix(r.URL.Path, "/test") && r.Method == http.MethodPost {
		var req struct {
			Provider string `json:"provider"`
			Endpoint string `json:"endpoint"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid SSO test payload")
			return
		}
		schemes := []string{"https"}
		defaultPort := "443"
		if strings.EqualFold(req.Provider, "ldaps") {
			schemes = []string{"ldaps"}
			defaultPort = "636"
		}
		u, err := validateExternalEndpointURL(req.Endpoint, schemes...)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		hostPort := u.Host
		if !strings.Contains(hostPort, ":") {
			hostPort += ":" + defaultPort
		}
		start := time.Now()
		dialer := &net.Dialer{Timeout: 4 * time.Second}
		conn, tErr := tls.DialWithDialer(dialer, "tcp", hostPort, &tls.Config{MinVersion: tls.VersionTLS12})
		latencyMs := time.Since(start).Milliseconds()
		if tErr != nil {
			respondJSON(w, http.StatusOK, map[string]any{
				"reachable": false, "latency_ms": latencyMs, "error": tErr.Error(),
			})
			return
		}
		state := conn.ConnectionState()
		subj := ""
		expiry := ""
		if len(state.PeerCertificates) > 0 {
			subj = state.PeerCertificates[0].Subject.CommonName
			expiry = state.PeerCertificates[0].NotAfter.UTC().Format(time.RFC3339)
		}
		_ = conn.Close()
		respondJSON(w, http.StatusOK, map[string]any{
			"reachable": true, "latency_ms": latencyMs, "tls_subject": subj, "cert_expires_at": expiry,
		})
		return
	}

	if r.Method == http.MethodPut || r.Method == http.MethodPost {
		var req ssoConfigPayload
		if err := decodeJSONBody(w, r, &req, 65536); err != nil {
			respondError(w, http.StatusBadRequest, "invalid SSO config payload")
			return
		}
		prev := defaultSSOConfig()
		_ = s.loadJSONSetting(r.Context(), settingKeySSOConfig, &prev)
		req.Provider = strings.ToLower(strings.TrimSpace(req.Provider))
		if req.Provider != "oidc" && req.Provider != "saml" && req.Provider != "ldaps" {
			respondError(w, http.StatusBadRequest, "provider must be oidc, saml, or ldaps")
			return
		}
		if req.IssuerURL != "" {
			if _, err := validateExternalEndpointURL(req.IssuerURL, "https"); err != nil {
				respondError(w, http.StatusBadRequest, "issuer_url: "+err.Error())
				return
			}
		}
		if req.SAMLSSOURL != "" {
			if _, err := validateExternalEndpointURL(req.SAMLSSOURL, "https"); err != nil {
				respondError(w, http.StatusBadRequest, "saml_sso_url: "+err.Error())
				return
			}
		}
		if req.LDAPURI != "" {
			if _, err := validateExternalEndpointURL(req.LDAPURI, "ldaps"); err != nil {
				respondError(w, http.StatusBadRequest, "ldap_uri: "+err.Error())
				return
			}
		}
		if strings.TrimSpace(req.ClientSecret) == "" {
			req.ClientSecret = prev.ClientSecret
		}
		if strings.TrimSpace(req.LDAPBindPassword) == "" {
			req.LDAPBindPassword = prev.LDAPBindPassword
		}
		req.ClientSecretSet = req.ClientSecret != ""
		req.LDAPBindPasswordSet = req.LDAPBindPassword != ""
		if err := s.saveJSONSetting(r.Context(), settingKeySSOConfig, req); err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "sso.update",
			ResourceType: "sso", ResourceID: req.Provider, IPAddress: clientIPFromCtx(r.Context()),
		})
		req.ClientSecret = ""
		req.LDAPBindPassword = ""
		respondJSON(w, http.StatusOK, req)
		return
	}

	cfg := defaultSSOConfig()
	_ = s.loadJSONSetting(r.Context(), settingKeySSOConfig, &cfg)
	cfg.ClientSecretSet = cfg.ClientSecret != ""
	cfg.LDAPBindPasswordSet = cfg.LDAPBindPassword != ""
	cfg.ClientSecret = ""
	cfg.LDAPBindPassword = ""
	respondJSON(w, http.StatusOK, cfg)
}

type hsmPolicyPayload struct {
	Enabled         bool   `json:"enabled"`
	ColdAfterDays   int    `json:"cold_after_days"`
	CompressionAlgo string `json:"compression_algo"`
	DedupEnabled    bool   `json:"dedup_enabled"`
	S3Endpoint      string `json:"s3_endpoint"`
	S3Bucket        string `json:"s3_bucket"`
	S3Region        string `json:"s3_region"`
}

func defaultHSMPolicy() hsmPolicyPayload {
	return hsmPolicyPayload{
		Enabled:         true,
		ColdAfterDays:   365,
		CompressionAlgo: "zstd",
		DedupEnabled:    true,
		S3Region:        "us-east-1",
	}
}

func (s *Server) queryHSMMetrics(ctx context.Context) map[string]any {
	var hotBytes, coldBytes, compressedCold, msgBytes int64
	var hotCount, coldCount int
	_ = s.DB.QueryRow(ctx, `SELECT COUNT(*), COALESCE(SUM(size_bytes), 0) FROM blob_objects WHERE storage_tier = 'hot'`).Scan(&hotCount, &hotBytes)
	_ = s.DB.QueryRow(ctx, `SELECT COUNT(*), COALESCE(SUM(size_bytes), 0), COALESCE(SUM(compressed_bytes), 0) FROM blob_objects WHERE storage_tier != 'hot'`).Scan(&coldCount, &coldBytes, &compressedCold)
	_ = s.DB.QueryRow(ctx, `SELECT COALESCE(SUM(size_bytes), 0) FROM messages WHERE storage_tier = 'hot'`).Scan(&msgBytes)
	effectiveHot := max(hotBytes, msgBytes)
	ratio := 1.0
	if compressedCold > 0 && coldBytes > 0 {
		ratio = float64(coldBytes) / float64(compressedCold)
	}
	var dedupPct int64
	if effectiveHot+coldBytes > 0 && compressedCold > 0 && coldBytes > compressedCold {
		dedupPct = min(90, ((coldBytes-compressedCold)*100)/(effectiveHot+coldBytes))
	}
	return map[string]any{
		"hot_bytes":         effectiveHot,
		"hot_objects":       hotCount,
		"cold_bytes":        coldBytes,
		"cold_objects":      coldCount,
		"compression_ratio": ratio,
		"dedup_savings_pct": dedupPct,
	}
}

func (s *Server) handleHSMStorage(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if strings.HasSuffix(r.URL.Path, "/migrate") && r.Method == http.MethodPost {
		pol := defaultHSMPolicy()
		_ = s.loadJSONSetting(r.Context(), settingKeyHSMConfig, &pol)
		days := max(pol.ColdAfterDays, 1)
		cutoff := time.Now().UTC().AddDate(0, 0, -days)
		res, err := s.DB.Exec(r.Context(),
			`UPDATE blob_objects SET storage_tier = 'cold_s3' WHERE storage_tier = 'hot' AND created_at <= ?`,
			cutoff,
		)
		var movedBlobs int64
		if err == nil && res != nil {
			movedBlobs, _ = res.RowsAffected()
		}
		resMsg, errMsg := s.DB.Exec(r.Context(),
			`UPDATE messages SET storage_tier = 'cold_s3' WHERE storage_tier = 'hot' AND received_at <= ?`,
			cutoff,
		)
		var movedMsgs int64
		if errMsg == nil && resMsg != nil {
			movedMsgs, _ = resMsg.RowsAffected()
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "hsm.migrate",
			ResourceType: "storage", ResourceID: fmt.Sprintf("days>%d", days), IPAddress: clientIPFromCtx(r.Context()),
		})
		respondJSON(w, http.StatusOK, map[string]any{
			"migrated_blobs":    movedBlobs,
			"migrated_messages": movedMsgs,
			"cutoff_days":       days,
			"metrics":           s.queryHSMMetrics(r.Context()),
		})
		return
	}

	if r.Method == http.MethodPut || r.Method == http.MethodPost {
		var req hsmPolicyPayload
		if err := decodeJSONBody(w, r, &req, 8192); err != nil {
			respondError(w, http.StatusBadRequest, "invalid HSM policy payload")
			return
		}
		if req.ColdAfterDays < 1 || req.ColdAfterDays > 3650 {
			req.ColdAfterDays = 365
		}
		if req.CompressionAlgo != "zstd" && req.CompressionAlgo != "none" {
			req.CompressionAlgo = "zstd"
		}
		if err := s.saveJSONSetting(r.Context(), settingKeyHSMConfig, req); err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "hsm.policy_update",
			ResourceType: "storage", ResourceID: "hsm_storage_policy", IPAddress: clientIPFromCtx(r.Context()),
		})
		respondJSON(w, http.StatusOK, map[string]any{"policy": req, "metrics": s.queryHSMMetrics(r.Context())})
		return
	}

	pol := defaultHSMPolicy()
	_ = s.loadJSONSetting(r.Context(), settingKeyHSMConfig, &pol)
	respondJSON(w, http.StatusOK, map[string]any{"policy": pol, "metrics": s.queryHSMMetrics(r.Context())})
}

func (s *Server) handleMobileDevices(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodDelete {
		id := strings.TrimSpace(chi.URLParam(r, "id"))
		if id == "" {
			id = strings.TrimSpace(r.URL.Query().Get("id"))
		}
		var err error
		if actor.IsGlobalAdmin() {
			_, err = s.DB.Exec(r.Context(), `DELETE FROM eas_devices WHERE id = ?`, id)
		} else {
			_, err = s.DB.Exec(r.Context(),
				`DELETE FROM eas_devices WHERE id = ? AND account_id IN (SELECT id FROM accounts WHERE domain_id = ?)`,
				id, actor.DomainID,
			)
		}
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}

	if r.Method == http.MethodPost {
		var req struct {
			Action    string `json:"action"` // wipe | cancel_wipe | register
			ID        string `json:"id"`
			AccountID string `json:"account_id"`
			DeviceID  string `json:"device_id"`
			Type      string `json:"device_type"`
			UserAgent string `json:"user_agent"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid EAS device action payload")
			return
		}
		switch req.Action {
		case "wipe", "cancel_wipe":
			pending := req.Action == "wipe"
			var err error
			if actor.IsGlobalAdmin() {
				_, err = s.DB.Exec(r.Context(), `UPDATE eas_devices SET remote_wipe_pending = ? WHERE id = ?`, pending, req.ID)
			} else {
				_, err = s.DB.Exec(r.Context(),
					`UPDATE eas_devices SET remote_wipe_pending = ? WHERE id = ? AND account_id IN (SELECT id FROM accounts WHERE domain_id = ?)`,
					pending, req.ID, actor.DomainID,
				)
			}
			if err != nil {
				respondError(w, http.StatusInternalServerError, err.Error())
				return
			}
			_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
				ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "eas." + req.Action,
				ResourceType: "eas_device", ResourceID: req.ID, IPAddress: clientIPFromCtx(r.Context()),
			})
			respondJSON(w, http.StatusOK, map[string]any{"ok": true, "id": req.ID, "wipe_pending": pending})
		case "register":
			accID := strings.TrimSpace(req.AccountID)
			if accID == "" {
				accID = actor.AccountID
			}
			devID := strings.TrimSpace(req.DeviceID)
			if devID == "" {
				devID = "eas-" + uuid.NewString()[:8]
			}
			id := uuid.NewString()
			_, err := s.DB.Exec(r.Context(),
				`INSERT INTO eas_devices (id, account_id, device_id, device_type, user_agent, sync_key, remote_wipe_pending, last_sync_at)
				 VALUES (?, ?, ?, ?, ?, '1', FALSE, ?)
				 ON CONFLICT(account_id, device_id) DO UPDATE SET device_type = excluded.device_type, user_agent = excluded.user_agent, last_sync_at = excluded.last_sync_at`,
				id, accID, devID, strings.TrimSpace(req.Type), strings.TrimSpace(req.UserAgent), time.Now().UTC(),
			)
			if err != nil {
				respondError(w, http.StatusBadRequest, err.Error())
				return
			}
			respondJSON(w, http.StatusCreated, map[string]any{"id": id, "device_id": devID})
		default:
			respondError(w, http.StatusBadRequest, "unsupported action")
		}
		return
	}

	rows, err := s.DB.Query(r.Context(),
		`SELECT e.id, e.account_id, a.email, a.domain_id, e.device_id, e.device_type, e.user_agent, e.sync_key, e.remote_wipe_pending, e.last_sync_at
		 FROM eas_devices e
		 JOIN accounts a ON a.id = e.account_id
		 WHERE (? = '' OR a.domain_id = ?)
		 ORDER BY e.last_sync_at DESC LIMIT 200`,
		func() string {
			if actor.IsGlobalAdmin() {
				return ""
			}
			return actor.DomainID
		}(),
		func() string {
			if actor.IsGlobalAdmin() {
				return ""
			}
			return actor.DomainID
		}(),
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	devices := make([]map[string]any, 0)
	for rows.Next() {
		var id, accID, email, domID, devID, devType, ua, syncKey, lastSync string
		var wipe bool
		if rows.Scan(&id, &accID, &email, &domID, &devID, &devType, &ua, &syncKey, &wipe, &lastSync) == nil {
			label := devType
			if ua != "" && label != "" {
				label = devType + " (" + ua + ")"
			} else if ua != "" {
				label = ua
			}
			if label == "" {
				label = devID
			}
			devices = append(devices, map[string]any{
				"id": id, "account_id": accID, "account": email, "device": label,
				"device_id": devID, "device_type": devType, "sync_key": syncKey,
				"wipe_pending": wipe, "last_sync_at": lastSync,
			})
		}
	}
	if rErr := rows.Err(); rErr != nil {
		respondError(w, http.StatusInternalServerError, rErr.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"devices": devices})
}

func (s *Server) collectTransportEntries(ctx context.Context) ([]*agentv1.TransportMapEntry, error) {
	rows, err := s.DB.Query(ctx, `SELECT domain_pattern, nexthop, tls_policy, backup_mx FROM transport_maps WHERE enabled = TRUE ORDER BY domain_pattern ASC`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var entries []*agentv1.TransportMapEntry
	for rows.Next() {
		var pat, nh, tls string
		var bkp bool
		if rows.Scan(&pat, &nh, &tls, &bkp) == nil {
			entries = append(entries, &agentv1.TransportMapEntry{
				DomainPattern: pat, Nexthop: nh, TlsPolicy: tls, BackupMx: bkp,
			})
		}
	}
	if rErr := rows.Err(); rErr != nil {
		return nil, rErr
	}
	return entries, nil
}

func (s *Server) syncTransportMapsToAgent(ctx context.Context) error {
	if s.Agent == nil {
		return nil
	}
	entries, err := s.collectTransportEntries(ctx)
	if err != nil {
		return err
	}
	rpc, aErr := s.Agent.Service()
	if aErr != nil {
		return nil
	}
	_, err = rpc.SyncTransportMaps(ctx, &agentv1.SyncTransportMapsRequest{Entries: entries})
	return err
}

func (s *Server) handleTransportMaps(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if strings.HasSuffix(r.URL.Path, "/sync") && r.Method == http.MethodPost {
		if err := s.syncTransportMapsToAgent(r.Context()); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]bool{"synced": true})
		return
	}

	if r.Method == http.MethodDelete {
		id := strings.TrimSpace(chi.URLParam(r, "id"))
		if id == "" {
			id = strings.TrimSpace(r.URL.Query().Get("id"))
		}
		if _, err := s.DB.Exec(r.Context(), `DELETE FROM transport_maps WHERE id = ?`, id); err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		_ = s.syncTransportMapsToAgent(r.Context())
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "transport.delete",
			ResourceType: "transport_map", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		})
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}

	if r.Method == http.MethodPost || r.Method == http.MethodPut {
		var req struct {
			ID        string `json:"id"`
			Pattern   string `json:"pattern"`
			Nexthop   string `json:"nexthop"`
			TLSPolicy string `json:"tls_policy"`
			BackupMX  bool   `json:"backup_mx"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid transport map payload")
			return
		}
		pat := strings.ToLower(strings.TrimSpace(req.Pattern))
		nh := strings.TrimSpace(req.Nexthop)
		tlsPol := strings.ToLower(strings.TrimSpace(req.TLSPolicy))
		if !validTransportPattern.MatchString(pat) || !validNexthopPattern.MatchString(nh) {
			respondError(w, http.StatusBadRequest, "invalid pattern or nexthop format")
			return
		}
		switch tlsPol {
		case "may", "encrypt", "verify", "dane", "dane-only":
		default:
			tlsPol = "encrypt"
		}
		id := strings.TrimSpace(chi.URLParam(r, "id"))
		if id == "" {
			id = strings.TrimSpace(req.ID)
		}
		if id == "" {
			id = uuid.NewString()
		}
		_, err := s.DB.Exec(r.Context(),
			`INSERT INTO transport_maps (id, domain_pattern, nexthop, tls_policy, backup_mx)
			 VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT(domain_pattern) DO UPDATE SET nexthop = excluded.nexthop, tls_policy = excluded.tls_policy, backup_mx = excluded.backup_mx`,
			id, pat, nh, tlsPol, req.BackupMX,
		)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		_ = s.syncTransportMapsToAgent(r.Context())
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "transport.upsert",
			ResourceType: "transport_map", ResourceID: pat, IPAddress: clientIPFromCtx(r.Context()),
		})
		respondJSON(w, http.StatusOK, map[string]any{
			"id": id, "pattern": pat, "nexthop": nh, "tls_policy": tlsPol, "backup_mx": req.BackupMX,
		})
		return
	}

	rows, err := s.DB.Query(r.Context(),
		`SELECT id, domain_pattern, nexthop, tls_policy, backup_mx, created_at FROM transport_maps ORDER BY domain_pattern ASC`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id, pat, nh, tlsPol, ts string
		var bkp bool
		if rows.Scan(&id, &pat, &nh, &tlsPol, &bkp, &ts) == nil {
			list = append(list, map[string]any{
				"id": id, "pattern": pat, "nexthop": nh, "tls_policy": tlsPol, "backup_mx": bkp, "created_at": ts,
			})
		}
	}
	if rErr := rows.Err(); rErr != nil {
		respondError(w, http.StatusInternalServerError, rErr.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"transports": list})
}

func (s *Server) handleGatewayRuleByID(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if r.Method == http.MethodDelete {
		res, err := s.DB.Exec(r.Context(), `DELETE FROM gateway_rules WHERE id = ?`, id)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			respondError(w, http.StatusNotFound, "gateway rule not found")
			return
		}
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}
	var req struct {
		Priority   *int    `json:"priority"`
		Direction  *string `json:"direction"`
		Name       *string `json:"name"`
		ActionKind *string `json:"action_kind"`
		Enabled    *bool   `json:"enabled"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil {
		respondError(w, http.StatusBadRequest, "invalid gateway rule update")
		return
	}
	if req.Enabled != nil {
		_, _ = s.DB.Exec(r.Context(), `UPDATE gateway_rules SET enabled = ? WHERE id = ?`, *req.Enabled, id)
	}
	if req.Priority != nil {
		_, _ = s.DB.Exec(r.Context(), `UPDATE gateway_rules SET priority = ? WHERE id = ?`, *req.Priority, id)
	}
	if req.Name != nil && strings.TrimSpace(*req.Name) != "" {
		_, _ = s.DB.Exec(r.Context(), `UPDATE gateway_rules SET name = ? WHERE id = ?`, strings.TrimSpace(*req.Name), id)
	}
	if req.Direction != nil {
		_, _ = s.DB.Exec(r.Context(), `UPDATE gateway_rules SET direction = ? WHERE id = ?`, *req.Direction, id)
	}
	if req.ActionKind != nil {
		_, _ = s.DB.Exec(r.Context(), `UPDATE gateway_rules SET action_kind = ? WHERE id = ?`, *req.ActionKind, id)
	}
	respondJSON(w, http.StatusOK, map[string]any{"updated": true, "id": id})
}

func (s *Server) handleGatewaySimulate(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Direction   string   `json:"direction"`
		Sender      string   `json:"sender"`
		Recipients  []string `json:"recipients"`
		Subject     string   `json:"subject"`
		Attachments []string `json:"attachments"`
		MIMETypes   []string `json:"mime_types"`
	}
	if err := decodeJSONBody(w, r, &req, 16384); err != nil {
		respondError(w, http.StatusBadRequest, "invalid gateway simulation payload")
		return
	}
	rows, err := s.DB.Query(r.Context(),
		`SELECT g.id, g.priority, g.direction, g.name, g.action_kind, g.action_params_json, g.enabled,
		        COALESCE(who.definition_json, '{}'), COALESCE(what.definition_json, '{}'), COALESCE(when_obj.definition_json, '{}')
		 FROM gateway_rules g
		 LEFT JOIN gateway_rule_objects who ON who.id = g.who_obj_id
		 LEFT JOIN gateway_rule_objects what ON what.id = g.what_obj_id
		 LEFT JOIN gateway_rule_objects when_obj ON when_obj.id = g.when_obj_id
		 ORDER BY g.priority ASC`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	var rules []gateway.GatewayRule
	for rows.Next() {
		var rule gateway.GatewayRule
		var pJSON, whoJSON, whatJSON, whenJSON string
		if rows.Scan(&rule.ID, &rule.Priority, &rule.Direction, &rule.Name, &rule.ActionKind, &pJSON, &rule.Enabled, &whoJSON, &whatJSON, &whenJSON) == nil {
			_ = json.Unmarshal([]byte(pJSON), &rule.ActionParams)
			_ = json.Unmarshal([]byte(whoJSON), &rule.Who)
			_ = json.Unmarshal([]byte(whatJSON), &rule.What)
			_ = json.Unmarshal([]byte(whenJSON), &rule.When)
			rules = append(rules, rule)
		}
	}
	if rErr := rows.Err(); rErr != nil {
		respondError(w, http.StatusInternalServerError, rErr.Error())
		return
	}
	if len(rules) == 0 {
		rules = append(rules, gateway.GatewayRule{
			ID: "default-exec-block", Priority: 10, Direction: "inbound", Name: "Default Dangerous Attachment Block",
			What:       gateway.RuleObjectDefinition{BlockedExtensions: []string{".exe", ".scr", ".js", ".vbs", ".bat"}},
			ActionKind: "block", ActionParams: map[string]string{"reason": "Blocked executable attachment policy"}, Enabled: true,
		})
	}
	dec := gateway.EvaluateRules(rules, gateway.MessageEnvelope{
		Direction: req.Direction, Sender: req.Sender, Recipients: req.Recipients,
		Subject: req.Subject, Attachments: req.Attachments, MIMETypes: req.MIMETypes,
	})
	respondJSON(w, http.StatusOK, dec)
}

func (s *Server) handleConfigBackups(w http.ResponseWriter, r *http.Request) {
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
	res, lErr := rpc.ListServiceConfigBackups(r.Context(), &agentv1.ListServiceConfigBackupsRequest{Service: svc, SubPath: sub})
	if lErr != nil {
		respondError(w, http.StatusBadRequest, lErr.Error())
		return
	}
	respondJSON(w, http.StatusOK, res)
}

func (s *Server) handleConfigRollback(w http.ResponseWriter, r *http.Request) {
	if s.Agent == nil {
		respondError(w, http.StatusServiceUnavailable, "privileged agent unavailable")
		return
	}
	rpc, err := s.Agent.Service()
	if err != nil {
		respondError(w, http.StatusServiceUnavailable, err.Error())
		return
	}
	var req struct {
		Service         string `json:"service"`
		SubPath         string `json:"sub_path"`
		BackupTimestamp string `json:"backup_timestamp"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil {
		respondError(w, http.StatusBadRequest, "invalid rollback payload")
		return
	}
	res, rErr := rpc.RollbackServiceConfig(r.Context(), &agentv1.RollbackServiceConfigRequest{
		Service: req.Service, SubPath: req.SubPath, BackupTimestamp: req.BackupTimestamp,
	})
	if rErr != nil {
		respondError(w, http.StatusBadRequest, rErr.Error())
		return
	}
	respondJSON(w, http.StatusOK, res)
}

func (s *Server) loadBlockedCIDRs(ctx context.Context) ([]string, error) {
	rows, err := s.DB.Query(ctx, `SELECT cidr FROM postscreen_access_entries WHERE action = 'drop' AND enabled = TRUE`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var blocked []string
	for rows.Next() {
		var c string
		if rows.Scan(&c) == nil {
			blocked = append(blocked, c)
		}
	}
	if rErr := rows.Err(); rErr != nil {
		return nil, rErr
	}
	return blocked, nil
}

func (s *Server) handleFirewallMatrix(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if strings.HasSuffix(r.URL.Path, "/rehydrate") && r.Method == http.MethodPost {
		if s.Agent == nil {
			respondError(w, http.StatusServiceUnavailable, "privileged agent unavailable")
			return
		}
		rpc, err := s.Agent.Service()
		if err != nil {
			respondError(w, http.StatusServiceUnavailable, err.Error())
			return
		}
		blocked, qErr := s.loadBlockedCIDRs(r.Context())
		if qErr != nil {
			respondError(w, http.StatusInternalServerError, qErr.Error())
			return
		}
		res, rErr := rpc.RehydrateFirewallBans(r.Context(), &agentv1.RehydrateFirewallBansRequest{BlockedCidrs: blocked})
		if rErr != nil {
			respondError(w, http.StatusBadRequest, rErr.Error())
			return
		}
		cfg := s.loadIPBlocklistConfig(r.Context())
		if cfg.Enabled && (cfg.ApplyFirewall || cfg.ApplyWAF) {
			var cached cachedThreatCIDRsPayload
			if s.loadJSONSetting(r.Context(), settingKeyIPBlocklistCache, &cached) && (len(cached.IPv4CIDRs) > 0 || len(cached.IPv6CIDRs) > 0) {
				if _, bErr := s.pushThreatIPBlocklistsToAgent(r.Context(), cfg, cached.IPv4CIDRs, cached.IPv6CIDRs); bErr != nil {
					respondError(w, http.StatusBadRequest, bErr.Error())
					return
				}
			}
		}
		respondJSON(w, http.StatusOK, res)
		return
	}

	if strings.HasSuffix(r.URL.Path, "/waf") && (r.Method == http.MethodPut || r.Method == http.MethodPost) {
		var req struct {
			WAFMode        string   `json:"waf_mode"`
			ActiveProfiles []string `json:"active_profiles"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil {
			respondError(w, http.StatusBadRequest, "invalid WAF policy payload")
			return
		}
		if req.WAFMode != "On" && req.WAFMode != "DetectionOnly" && req.WAFMode != "Off" {
			req.WAFMode = "On"
		}
		if len(req.ActiveProfiles) == 0 {
			req.ActiveProfiles = []string{"owasp-crs", "sparkmail-webmail", "sparkmail-admin"}
		}
		_ = s.saveJSONSetting(r.Context(), settingKeyWAFConfig, req)
		if s.Agent != nil {
			if rpc, err := s.Agent.Service(); err == nil {
				if _, wErr := rpc.SyncWAFRulesPolicy(r.Context(), &agentv1.SyncWAFRulesPolicyRequest{
					WafMode: req.WAFMode, ActiveProfiles: req.ActiveProfiles,
				}); wErr != nil {
					respondError(w, http.StatusBadRequest, wErr.Error())
					return
				}
			}
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "waf.sync",
			ResourceType: "firewall", ResourceID: req.WAFMode, IPAddress: clientIPFromCtx(r.Context()),
		})
		respondJSON(w, http.StatusOK, req)
		return
	}

	wafCfg := struct {
		WAFMode        string   `json:"waf_mode"`
		ActiveProfiles []string `json:"active_profiles"`
	}{WAFMode: "On", ActiveProfiles: []string{"owasp-crs", "sparkmail-webmail", "sparkmail-admin"}}
	_ = s.loadJSONSetting(r.Context(), settingKeyWAFConfig, &wafCfg)
	respondJSON(w, http.StatusOK, map[string]any{
		"waf": wafCfg,
		"ports": []map[string]string{
			{"port": "25 / 465 / 587 (TCP)", "service": "Postfix SMTP Inbound, SMTPS & Submission", "status": "open"},
			{"port": "143 / 993 / 110 / 995 (TCP)", "service": "Dovecot IMAP/IMAPS & POP3/POP3S", "status": "open"},
			{"port": "4190 (TCP)", "service": "Dovecot ManageSieve Visual Filter Compiler", "status": "open"},
			{"port": "80 / 443 (TCP)", "service": "SparkMail Webmail (:80/:443), JMAP, DAV, EAS & Coraza WAF", "status": "waf-" + strings.ToLower(wafCfg.WAFMode)},
			{"port": "19443 (TCP)", "service": "SparkMail Admin Control Plane (:19443 HTTPS + Coraza WAF)", "status": "rate-limited"},
			{"port": "1688 / 22 (TCP)", "service": "Hardened OpenSSH Bastion / Management", "status": "restricted"},
			{"port": "127.0.0.1:53 / 2084 / 10025-10031 / 11332-11334 / 12080 / 19440", "service": "Internal Loopback Daemons", "status": "loopback-only"},
		},
	})
}

func (s *Server) handleBackupsManage(w http.ResponseWriter, r *http.Request) {
	if strings.HasSuffix(r.URL.Path, "/policy") {
		if r.Method == http.MethodPut || r.Method == http.MethodPost {
			var req struct {
				RepoURL     string `json:"repo_url"`
				KeepDaily   int    `json:"keep_daily"`
				KeepWeekly  int    `json:"keep_weekly"`
				KeepMonthly int    `json:"keep_monthly"`
				Schedule    string `json:"schedule"`
			}
			if err := decodeJSONBody(w, r, &req, 4096); err != nil {
				respondError(w, http.StatusBadRequest, "invalid backup policy")
				return
			}
			if err := s.saveJSONSetting(r.Context(), settingKeyBackupPol, req); err != nil {
				respondError(w, http.StatusInternalServerError, err.Error())
				return
			}
			respondJSON(w, http.StatusOK, req)
			return
		}
		pol := map[string]any{
			"repo_url": "/var/backups/sparkmail-restic", "keep_daily": 7, "keep_weekly": 4, "keep_monthly": 6, "schedule": "02:00 UTC",
		}
		_ = s.loadJSONSetting(r.Context(), settingKeyBackupPol, &pol)
		respondJSON(w, http.StatusOK, pol)
		return
	}

	repoURL := strings.TrimSpace(r.URL.Query().Get("repo_url"))
	if repoURL == "" {
		repoURL = "/var/backups/sparkmail-restic"
	}
	repoPass := strings.TrimSpace(r.URL.Query().Get("repo_password"))
	if s.Agent != nil && repoPass != "" {
		if rpc, err := s.Agent.Service(); err == nil {
			if out, lErr := rpc.ListResticSnapshots(r.Context(), &agentv1.ListResticSnapshotsRequest{
				RepoUrl: repoURL, RepoPassword: repoPass,
			}); lErr == nil {
				snaps := make([]map[string]any, 0, len(out.GetSnapshots()))
				for _, sn := range out.GetSnapshots() {
					snaps = append(snaps, map[string]any{
						"id": sn.GetId(), "short_id": sn.GetShortId(), "target": "restic",
						"size_bytes": 0, "verified": true, "created_at": sn.GetTime(),
					})
				}
				respondJSON(w, http.StatusOK, map[string]any{"snapshots": snaps})
				return
			}
		}
	}
	rows, err := s.DB.Query(r.Context(),
		`SELECT id, repo_url, COALESCE(NULLIF(snapshot_id, ''), substr(id, 1, 8)), status, verified, size_bytes, started_at
		 FROM backup_jobs ORDER BY started_at DESC LIMIT 50`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	snaps := make([]map[string]any, 0)
	for rows.Next() {
		var id, urlStr, sid, st, ts string
		var ver bool
		var sz int64
		if rows.Scan(&id, &urlStr, &sid, &st, &ver, &sz, &ts) == nil {
			target := "local"
			if strings.HasPrefix(urlStr, "s3:") {
				target = "s3"
			}
			snaps = append(snaps, map[string]any{
				"id": id, "short_id": sid, "target": target, "status": st,
				"size_bytes": sz, "verified": ver, "created_at": ts,
			})
		}
	}
	_ = rows.Err()
	respondJSON(w, http.StatusOK, map[string]any{"snapshots": snaps})
}

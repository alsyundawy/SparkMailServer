/*
 * handlers_domain_tools.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"database/sql"
	"fmt"
	"net"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/drivers"
	"mail-hostname/backend/internal/core"
	smsmail "mail-hostname/backend/internal/mail"
	"mail-hostname/backend/internal/threatintel"
)

type domainDNSRow struct {
	ID         string
	OrgID      string
	DomainName string
	Sel        string
	StagedSel  string
	RSAPub     string
	EdPub      string
	StagedRSA  string
	StagedEd   string
	MTASTSMode string
	BIMIEn     bool
	BIMISVG    string
	BIMIVMC    string
}

func (s *Server) loadDomainDNSRow(ctx context.Context, id string) (domainDNSRow, error) {
	var r domainDNSRow
	err := s.DB.QueryRow(ctx,
		`SELECT id, org_id, domain_name, dkim_selector, staged_dkim_selector,
		        dkim_rsa_public, dkim_ed25519_public, staged_dkim_rsa_public, staged_dkim_ed25519_public,
		        mta_sts_mode, bimi_enabled, bimi_svg_url, bimi_vmc_url
		 FROM domains WHERE id = ?`, id,
	).Scan(&r.ID, &r.OrgID, &r.DomainName, &r.Sel, &r.StagedSel, &r.RSAPub, &r.EdPub, &r.StagedRSA, &r.StagedEd, &r.MTASTSMode, &r.BIMIEn, &r.BIMISVG, &r.BIMIVMC)
	return r, err
}

func renderBINDZoneText(zoneName string, records []smsmail.ExpectedDNSRecord) string {
	var b strings.Builder
	fmt.Fprintf(&b, "; SparkMailServer Mail DNS Zone Export for %s\n", zoneName)
	fmt.Fprintf(&b, "$ORIGIN %s.\n$TTL 300\n\n", zoneName)
	for _, r := range records {
		name := r.Name
		if !strings.HasSuffix(name, ".") {
			name += "."
		}
		ttl := r.TTL
		if ttl <= 0 {
			ttl = 300
		}
		switch strings.ToUpper(r.Type) {
		case "MX":
			prio := r.Priority
			if prio <= 0 {
				prio = 10
			}
			val := strings.TrimSuffix(r.Value, ".") + "."
			fmt.Fprintf(&b, "%-36s %d IN MX  %d %s\n", name, ttl, prio, val)
		case "TXT":
			fmt.Fprintf(&b, "%-36s %d IN TXT %q\n", name, ttl, r.Value)
		case "CNAME":
			val := strings.TrimSuffix(r.Value, ".") + "."
			fmt.Fprintf(&b, "%-36s %d IN CNAME %s\n", name, ttl, val)
		case "SRV":
			fmt.Fprintf(&b, "%-36s %d IN SRV %s.\n", name, ttl, strings.TrimSuffix(r.Value, "."))
		default:
			fmt.Fprintf(&b, "%-36s %d IN %-5s %s\n", name, ttl, strings.ToUpper(r.Type), r.Value)
		}
	}
	return b.String()
}

func (s *Server) buildFullDomainMailRecords(d domainDNSRow, mailHost, ipv4 string) []smsmail.ExpectedDNSRecord {
	if strings.TrimSpace(mailHost) == "" {
		mailHost = "mail." + d.DomainName
	}
	recs := smsmail.GenerateMailDNSRecords(d.DomainName, mailHost, d.Sel, d.RSAPub, d.EdPub, ipv4)
	if ipv4 != "" {
		recs = append([]smsmail.ExpectedDNSRecord{{
			Name:  mailHost,
			Type:  "A",
			Value: ipv4,
			TTL:   300,
		}}, recs...)
	}
	if d.StagedSel != "" && d.StagedRSA != "" {
		recs = append(recs, smsmail.ExpectedDNSRecord{
			Name:  fmt.Sprintf("%s._domainkey.%s", d.StagedSel, d.DomainName),
			Type:  "TXT",
			Value: d.StagedRSA,
			TTL:   300,
		})
	}
	if d.StagedSel != "" && d.StagedEd != "" {
		recs = append(recs, smsmail.ExpectedDNSRecord{
			Name:  fmt.Sprintf("%s-ed._domainkey.%s", d.StagedSel, d.DomainName),
			Type:  "TXT",
			Value: d.StagedEd,
			TTL:   300,
		})
	}
	if d.BIMIEn && d.BIMISVG != "" {
		if bRec, err := smsmail.BuildBIMIDNSRecord(d.DomainName, d.BIMISVG, d.BIMIVMC); err == nil {
			recs = append(recs, bRec)
		}
	}
	return recs
}

func (s *Server) upsertManagedZoneAndSync(ctx context.Context, d domainDNSRow, records []smsmail.ExpectedDNSRecord, dnssec bool) (zoneID string, agentSynced bool, err error) {
	now := time.Now().UTC()
	var existingID string
	qErr := s.DB.QueryRow(ctx, `SELECT id FROM mail_dns_zones WHERE zone_name = ?`, d.DomainName).Scan(&existingID)
	if qErr == nil && existingID != "" {
		zoneID = existingID
		_, _ = s.DB.Exec(ctx,
			`UPDATE mail_dns_zones SET domain_id = ?, dnssec_enabled = ?, last_synced_at = ? WHERE id = ?`,
			d.ID, dnssec, now, zoneID,
		)
	} else {
		zoneID = uuid.NewString()
		_, err = s.DB.Exec(ctx,
			`INSERT INTO mail_dns_zones (id, domain_id, zone_name, primary_ns, admin_email, dnssec_enabled, last_synced_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
			zoneID, d.ID, d.DomainName, "ns1."+d.DomainName, "postmaster@"+d.DomainName, dnssec, now,
		)
		if err != nil {
			return "", false, err
		}
	}

	_, _ = s.DB.Exec(ctx, `DELETE FROM mail_dns_records WHERE zone_id = ? AND managed = TRUE`, zoneID)
	pbRecords := make([]*agentv1.DNSRecord, 0, len(records))
	for _, r := range records {
		ttlVal := max(r.TTL, 60)
		prioVal := max(r.Priority, 0)
		_, _ = s.DB.Exec(ctx,
			`INSERT INTO mail_dns_records (id, zone_id, name, record_type, content, ttl, priority, managed, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, ?)`,
			uuid.NewString(), zoneID, r.Name, r.Type, r.Value, ttlVal, prioVal, now,
		)
		pbRecords = append(pbRecords, &agentv1.DNSRecord{
			Name:     r.Name,
			Type:     r.Type,
			Content:  r.Value,
			Ttl:      uint32(min(ttlVal, 86400)),  // #nosec G115 -- clamped [60,86400]
			Priority: uint32(min(prioVal, 65535)), // #nosec G115 -- clamped [0,65535]
		})
	}

	if s.Agent != nil {
		if rpc, aErr := s.Agent.Service(); aErr == nil {
			if _, sErr := rpc.SyncDNSZone(ctx, &agentv1.SyncDNSZoneRequest{
				ZoneName: d.DomainName, Records: pbRecords, EnableDnssec: dnssec,
			}); sErr == nil {
				agentSynced = true
			}
		}
	}
	return zoneID, agentSynced, nil
}

// handleAutoProvisionDomainDNS auto-provisions SparkMail DNS records into mail_dns_zones + Unbound SyncDNSZone.
func (s *Server) handleAutoProvisionDomainDNS(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	d, err := s.loadDomainDNSRow(r.Context(), id)
	if err != nil {
		respondError(w, http.StatusNotFound, "domain not found")
		return
	}
	if !actor.CanWriteDomain(d.OrgID, d.ID) {
		respondError(w, http.StatusForbidden, "forbidden domain")
		return
	}
	var req struct {
		MailHost     string `json:"mail_host"`
		PrimaryIP    string `json:"primary_ip"`
		EnableDNSSEC bool   `json:"enable_dnssec"`
	}
	_ = decodeJSONBody(w, r, &req, 4096)

	ip := strings.TrimSpace(req.PrimaryIP)
	if ip != "" && net.ParseIP(ip) == nil {
		respondError(w, http.StatusBadRequest, "invalid IP address")
		return
	}
	if ip == "" {
		ip, _ = threatintel.DetectOutboundPublicIP()
	}
	records := s.buildFullDomainMailRecords(d, req.MailHost, ip)
	zoneID, synced, sErr := s.upsertManagedZoneAndSync(r.Context(), d, records, req.EnableDNSSEC)
	if sErr != nil {
		respondError(w, http.StatusInternalServerError, sErr.Error())
		return
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "domain.auto_dns",
		ResourceType: "domain", ResourceID: d.ID, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{"domain": d.DomainName, "records_count": len(records), "agent_synced": synced},
	})
	respondJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"zone_id":      zoneID,
		"agent_synced": synced,
		"records":      records,
		"bind_zone":    renderBINDZoneText(d.DomainName, records),
	})
}

func (s *Server) handleDomainDNSExport(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	d, err := s.loadDomainDNSRow(r.Context(), id)
	if err != nil {
		respondError(w, http.StatusNotFound, "domain not found")
		return
	}
	if !actor.CanReadDomain(d.OrgID, d.ID) {
		respondError(w, http.StatusForbidden, "forbidden domain")
		return
	}
	pubIP, _ := threatintel.DetectOutboundPublicIP()
	records := s.buildFullDomainMailRecords(d, "", pubIP)
	respondJSON(w, http.StatusOK, map[string]any{
		"domain":      d.DomainName,
		"dns_records": records,
		"bind_zone":   renderBINDZoneText(d.DomainName, records),
	})
}

func (s *Server) listAllDomainIDs(ctx context.Context) ([]string, error) {
	rows, err := s.DB.Query(ctx, `SELECT id FROM domains`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var domainIDs []string
	for rows.Next() {
		var did string
		if rows.Scan(&did) == nil {
			domainIDs = append(domainIDs, did)
		}
	}
	return domainIDs, rows.Err()
}

func (s *Server) handleSyncAllMailDNSZones(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	domainIDs, err := s.listAllDomainIDs(r.Context())
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}

	pubIP, _ := threatintel.DetectOutboundPublicIP()
	syncedCount := 0
	for _, did := range domainIDs {
		d, dErr := s.loadDomainDNSRow(r.Context(), did)
		if dErr != nil || !actor.CanWriteDomain(d.OrgID, d.ID) {
			continue
		}
		recs := s.buildFullDomainMailRecords(d, "", pubIP)
		if _, _, zErr := s.upsertManagedZoneAndSync(r.Context(), d, recs, false); zErr == nil {
			syncedCount++
		}
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "dns.sync_all_mail_zones",
		ResourceType: "dns_zone", ResourceID: "all", IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]int{"zones_synced": syncedCount},
	})
	respondJSON(w, http.StatusOK, map[string]any{"ok": true, "zones_synced": syncedCount})
}

// handleUpdateDomainPolicy persists per-domain antispam/catchall/MTA-STS/rate policies and syncs Rspamd + Postfix.
func (s *Server) handleUpdateDomainPolicy(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var orgID, domName string
	if err := s.DB.QueryRow(r.Context(), `SELECT org_id, domain_name FROM domains WHERE id = ?`, id).Scan(&orgID, &domName); err != nil {
		respondError(w, http.StatusNotFound, "domain not found")
		return
	}
	if !actor.CanWriteDomain(orgID, id) {
		respondError(w, http.StatusForbidden, "forbidden domain")
		return
	}

	var req struct {
		MTASTSMode          string  `json:"mta_sts_mode"`
		CatchallAddress     string  `json:"catchall_address"`
		OutboundLimitHour   int     `json:"outbound_limit_hour"`
		AntispamEnabled     bool    `json:"antispam_enabled"`
		GreylistingEnabled  bool    `json:"greylisting_enabled"`
		ARCEnabled          bool    `json:"arc_enabled"`
		SpamGreylistScore   float64 `json:"spam_greylist_score"`
		SpamHeaderScore     float64 `json:"spam_header_score"`
		SpamQuarantineScore float64 `json:"spam_quarantine_score"`
		SpamRejectScore     float64 `json:"spam_reject_score"`
	}
	if err := decodeJSONBody(w, r, &req, 16384); err != nil {
		respondError(w, http.StatusBadRequest, "invalid domain policy payload")
		return
	}
	stsMode := strings.ToLower(strings.TrimSpace(req.MTASTSMode))
	switch stsMode {
	case "none", "testing", "enforce":
	default:
		stsMode = "testing"
	}
	catchall := strings.TrimSpace(strings.ToLower(req.CatchallAddress))
	if catchall != "" {
		parsed, pErr := mail.ParseAddress(catchall)
		if pErr != nil || strings.ContainsAny(parsed.Address, "\r\n\t \x00") {
			respondError(w, http.StatusBadRequest, "invalid catchall email address")
			return
		}
		catchall = parsed.Address
	}
	if req.OutboundLimitHour < 0 || req.OutboundLimitHour > 1000000 {
		req.OutboundLimitHour = 1000
	}
	if req.SpamGreylistScore <= 0 {
		req.SpamGreylistScore = 4.0
	}
	if req.SpamHeaderScore <= 0 {
		req.SpamHeaderScore = 6.0
	}
	if req.SpamQuarantineScore <= 0 {
		req.SpamQuarantineScore = 10.0
	}
	if req.SpamRejectScore <= 0 {
		req.SpamRejectScore = 15.0
	}
	if req.SpamGreylistScore > req.SpamHeaderScore || req.SpamHeaderScore > req.SpamQuarantineScore || req.SpamQuarantineScore > req.SpamRejectScore {
		respondError(w, http.StatusBadRequest, "Rspamd scores must increase monotonically: greylist <= header <= quarantine <= reject")
		return
	}

	_, err := s.DB.Exec(r.Context(),
		`UPDATE domains SET mta_sts_mode = ?, catchall_address = ?, outbound_limit_hour = ?,
		        antispam_enabled = ?, greylisting_enabled = ?, arc_enabled = ?,
		        spam_greylist_score = ?, spam_header_score = ?, spam_quarantine_score = ?, spam_reject_score = ?
		 WHERE id = ?`,
		stsMode, catchall, req.OutboundLimitHour,
		req.AntispamEnabled, req.GreylistingEnabled, req.ARCEnabled,
		req.SpamGreylistScore, req.SpamHeaderScore, req.SpamQuarantineScore, req.SpamRejectScore, id,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}

	agentSynced := false
	if s.Agent != nil {
		if rpc, aErr := s.Agent.Service(); aErr == nil {
			if _, sErr := rpc.SyncMailDomainPolicy(r.Context(), &agentv1.SyncMailDomainPolicyRequest{
				DomainName:          domName,
				MtaStsMode:          stsMode,
				CatchallAddress:     catchall,
				OutboundLimitHour:   uint32(min(req.OutboundLimitHour, 1000000)), // #nosec G115 -- clamped [0,1e6]
				AntispamEnabled:     req.AntispamEnabled,
				GreylistingEnabled:  req.GreylistingEnabled,
				ArcEnabled:          req.ARCEnabled,
				SpamGreylistScore:   req.SpamGreylistScore,
				SpamHeaderScore:     req.SpamHeaderScore,
				SpamQuarantineScore: req.SpamQuarantineScore,
				SpamRejectScore:     req.SpamRejectScore,
			}); sErr == nil {
				agentSynced = true
			}
		}
	}

	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "domain.policy_update",
		ResourceType: "domain", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{
			"domain": domName, "mta_sts_mode": stsMode, "antispam": req.AntispamEnabled, "agent_synced": agentSynced,
		},
	})
	respondJSON(w, http.StatusOK, map[string]any{"ok": true, "agent_synced": agentSynced})
}

// handleIssueDomainMailSSL triggers Mail TLS ACME certificate issuance for a mail domain.
func (s *Server) handleIssueDomainMailSSL(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	var orgID, domName string
	if err := s.DB.QueryRow(r.Context(), `SELECT org_id, domain_name FROM domains WHERE id = ?`, id).Scan(&orgID, &domName); err != nil {
		respondError(w, http.StatusNotFound, "domain not found")
		return
	}
	if !actor.CanWriteDomain(orgID, id) {
		respondError(w, http.StatusForbidden, "forbidden domain")
		return
	}
	var req struct {
		ChallengeType string `json:"challenge_type"`
		Wildcard      bool   `json:"wildcard"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil {
		respondError(w, http.StatusBadRequest, "invalid SSL payload")
		return
	}
	challenge := strings.ToLower(strings.TrimSpace(req.ChallengeType))
	if challenge == "" {
		challenge = "http-01"
	}
	if challenge != "http-01" && challenge != "dns-01" {
		respondError(w, http.StatusBadRequest, "challenge_type must be http-01 or dns-01")
		return
	}
	if req.Wildcard && challenge != "dns-01" {
		respondError(w, http.StatusBadRequest, "wildcard certificates require dns-01 challenge")
		return
	}

	issued := false
	agentMsg := "ACME preferences saved; sparkmail-agent offline in local mode"
	if s.Agent != nil {
		if rpc, aErr := s.Agent.Service(); aErr == nil {
			if res, iErr := rpc.IssueSSLCertificate(r.Context(), &agentv1.IssueSSLCertificateRequest{
				DomainName: domName, ChallengeType: challenge, Wildcard: req.Wildcard,
			}); iErr != nil {
				respondError(w, http.StatusBadGateway, fmt.Sprintf("ACME certificate issuance failed: %v", iErr))
				return
			} else if res.GetSuccess() {
				issued = true
				agentMsg = res.GetMessage()
			}
		}
	}

	var issuedAt any
	if issued {
		issuedAt = time.Now().UTC()
	}
	_, _ = s.DB.Exec(r.Context(),
		`UPDATE domains SET ssl_enabled = ?, ssl_challenge_type = ?, ssl_wildcard = ?, ssl_last_issued_at = COALESCE(?, ssl_last_issued_at) WHERE id = ?`,
		issued, challenge, req.Wildcard, issuedAt, id,
	)
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "domain.ssl_issue",
		ResourceType: "domain", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{"domain": domName, "challenge": challenge, "wildcard": req.Wildcard, "issued": issued},
	})
	respondJSON(w, http.StatusOK, map[string]any{
		"ok": true, "issued": issued, "challenge_type": challenge, "wildcard": req.Wildcard, "message": agentMsg,
	})
}

func (s *Server) loadZoneRecords(ctx context.Context, zoneID string) []map[string]any {
	rows, err := s.DB.Query(ctx,
		`SELECT id, name, record_type, content, ttl, priority, managed, updated_at
		 FROM mail_dns_records WHERE zone_id = ? ORDER BY record_type ASC, name ASC`,
		zoneID,
	)
	if err != nil {
		return []map[string]any{}
	}
	defer func() { _ = rows.Close() }()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var id, name, rtype, content string
		var ttl, prio int
		var managed bool
		var upd time.Time
		if rows.Scan(&id, &name, &rtype, &content, &ttl, &prio, &managed, &upd) == nil {
			out = append(out, map[string]any{
				"id": id, "name": name, "record_type": rtype, "content": content,
				"ttl": ttl, "priority": prio, "managed": managed, "updated_at": upd.UTC().Format(time.RFC3339),
			})
		}
	}
	_ = rows.Err()
	return out
}

func (s *Server) listMailZoneHeaders(ctx context.Context, actor *core.ActorIdentity) ([]map[string]any, error) {
	rows, err := s.DB.Query(ctx,
		`SELECT z.id, COALESCE(z.domain_id, ''), z.zone_name, z.primary_ns, z.admin_email, z.dnssec_enabled, z.last_synced_at,
		        COALESCE(d.org_id, '')
		 FROM mail_dns_zones z LEFT JOIN domains d ON d.id = z.domain_id
		 ORDER BY z.zone_name ASC`,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	zones := make([]map[string]any, 0)
	for rows.Next() {
		var id, domID, zName, ns, adminEmail, orgID string
		var dnssec bool
		var synced sql.NullTime
		if rows.Scan(&id, &domID, &zName, &ns, &adminEmail, &dnssec, &synced, &orgID) == nil {
			if !actor.IsGlobalAdmin() && domID != "" && !actor.CanReadDomain(orgID, domID) {
				continue
			}
			syncedAt := ""
			if synced.Valid {
				syncedAt = synced.Time.UTC().Format(time.RFC3339)
			}
			zones = append(zones, map[string]any{
				"id": id, "domain_id": domID, "zone_name": zName,
				"primary_ns": ns, "admin_email": adminEmail,
				"dnssec_enabled": dnssec, "last_synced_at": syncedAt,
			})
		}
	}
	return zones, rows.Err()
}

// handleMailDNSZones lists/creates/deletes Mail DNS zones strictly for Mail Server records.
func (s *Server) handleMailDNSZones(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodGet {
		zones, err := s.listMailZoneHeaders(r.Context(), actor)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		for _, z := range zones {
			if zID, ok := z["id"].(string); ok {
				z["records"] = s.loadZoneRecords(r.Context(), zID)
			}
		}
		respondJSON(w, http.StatusOK, map[string]any{"zones": zones})
		return
	}

	if r.Method == http.MethodDelete {
		id := chi.URLParam(r, "id")
		var domID, zName, orgID string
		if err := s.DB.QueryRow(r.Context(),
			`SELECT COALESCE(z.domain_id, ''), z.zone_name, COALESCE(d.org_id, '') FROM mail_dns_zones z LEFT JOIN domains d ON d.id = z.domain_id WHERE z.id = ?`,
			id,
		).Scan(&domID, &zName, &orgID); err != nil {
			respondError(w, http.StatusNotFound, "mail DNS zone not found")
			return
		}
		if !actor.IsGlobalAdmin() && (domID == "" || !actor.CanWriteDomain(orgID, domID)) {
			respondError(w, http.StatusForbidden, "forbidden zone deletion")
			return
		}
		_, _ = s.DB.Exec(r.Context(), `DELETE FROM mail_dns_zones WHERE id = ?`, id)
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}

	var req struct {
		DomainID      string `json:"domain_id"`
		ZoneName      string `json:"zone_name"`
		PrimaryNS     string `json:"primary_ns"`
		AdminEmail    string `json:"admin_email"`
		DNSSECEnabled bool   `json:"dnssec_enabled"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil {
		respondError(w, http.StatusBadRequest, "invalid mail DNS zone payload")
		return
	}
	zName := strings.ToLower(strings.TrimSpace(req.ZoneName))
	if err := drivers.ValidateDomain(zName); err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	var domVal any
	if strings.TrimSpace(req.DomainID) != "" {
		var orgID string
		if err := s.DB.QueryRow(r.Context(), `SELECT org_id FROM domains WHERE id = ?`, req.DomainID).Scan(&orgID); err != nil {
			respondError(w, http.StatusNotFound, "domain not found")
			return
		}
		if !actor.CanWriteDomain(orgID, req.DomainID) {
			respondError(w, http.StatusForbidden, "forbidden domain")
			return
		}
		domVal = req.DomainID
	} else if !actor.IsGlobalAdmin() {
		respondError(w, http.StatusForbidden, "global_admin required for standalone mail zone creation")
		return
	}

	id := uuid.NewString()
	ns := strings.TrimSpace(req.PrimaryNS)
	if ns == "" {
		ns = "ns1." + zName
	}
	adminEmail := strings.TrimSpace(req.AdminEmail)
	if adminEmail == "" {
		adminEmail = "postmaster@" + zName
	}
	_, err := s.DB.Exec(r.Context(),
		`INSERT INTO mail_dns_zones (id, domain_id, zone_name, primary_ns, admin_email, dnssec_enabled)
		 VALUES (?, ?, ?, ?, ?, ?)`,
		id, domVal, zName, ns, adminEmail, req.DNSSECEnabled,
	)
	if err != nil {
		respondError(w, http.StatusConflict, err.Error())
		return
	}
	respondJSON(w, http.StatusCreated, map[string]any{"id": id, "zone_name": zName})
}

// handleMailDNSRecordMutate adds or deletes a mail DNS record and syncs the zone to Unbound.
func (s *Server) handleMailDNSRecordMutate(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	zoneID := chi.URLParam(r, "id")
	var domID, zName, orgID string
	var dnssec bool
	if err := s.DB.QueryRow(r.Context(),
		`SELECT COALESCE(z.domain_id, ''), z.zone_name, COALESCE(d.org_id, ''), z.dnssec_enabled
		 FROM mail_dns_zones z LEFT JOIN domains d ON d.id = z.domain_id WHERE z.id = ?`,
		zoneID,
	).Scan(&domID, &zName, &orgID, &dnssec); err != nil {
		respondError(w, http.StatusNotFound, "mail DNS zone not found")
		return
	}
	if !actor.IsGlobalAdmin() && (domID == "" || !actor.CanWriteDomain(orgID, domID)) {
		respondError(w, http.StatusForbidden, "forbidden zone mutation")
		return
	}

	if r.Method == http.MethodDelete {
		recID := chi.URLParam(r, "recID")
		_, _ = s.DB.Exec(r.Context(), `DELETE FROM mail_dns_records WHERE id = ? AND zone_id = ?`, recID, zoneID)
		_ = s.pushMailZoneToUnbound(r.Context(), zoneID, zName, dnssec)
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}

	var req struct {
		Name       string `json:"name"`
		RecordType string `json:"record_type"`
		Content    string `json:"content"`
		TTL        int    `json:"ttl"`
		Priority   int    `json:"priority"`
	}
	if err := decodeJSONBody(w, r, &req, 4096); err != nil {
		respondError(w, http.StatusBadRequest, "invalid DNS record payload")
		return
	}
	rtype := strings.ToUpper(strings.TrimSpace(req.RecordType))
	switch rtype {
	case "A", "AAAA", "MX", "TXT", "CNAME", "SRV", "CAA", "TLSA":
	default:
		respondError(w, http.StatusBadRequest, "unsupported mail DNS record type (allowed: A, AAAA, MX, TXT, CNAME, SRV, CAA, TLSA)")
		return
	}
	name := strings.ToLower(strings.TrimSpace(req.Name))
	if name == "@" || name == "" {
		name = zName
	} else if !strings.HasSuffix(name, "."+zName) && name != zName {
		name = name + "." + zName
	}
	content := strings.TrimSpace(req.Content)
	if content == "" || strings.ContainsAny(content, "\r\n\x00") {
		respondError(w, http.StatusBadRequest, "valid record content is required")
		return
	}
	if req.TTL <= 0 || req.TTL > 86400 {
		req.TTL = 300
	}
	if req.Priority < 0 || req.Priority > 65535 {
		req.Priority = 10
	}
	recID := uuid.NewString()
	_, err := s.DB.Exec(r.Context(),
		`INSERT INTO mail_dns_records (id, zone_id, name, record_type, content, ttl, priority, managed, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, FALSE, ?)`,
		recID, zoneID, name, rtype, content, req.TTL, req.Priority, time.Now().UTC(),
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	synced := s.pushMailZoneToUnbound(r.Context(), zoneID, zName, dnssec) == nil
	respondJSON(w, http.StatusCreated, map[string]any{"id": recID, "name": name, "record_type": rtype, "agent_synced": synced})
}

func (s *Server) pushMailZoneToUnbound(ctx context.Context, zoneID, zoneName string, dnssec bool) error {
	rows, err := s.DB.Query(ctx, `SELECT name, record_type, content, ttl, priority FROM mail_dns_records WHERE zone_id = ?`, zoneID)
	if err != nil {
		return err
	}
	defer func() { _ = rows.Close() }()
	var pbRecs []*agentv1.DNSRecord
	for rows.Next() {
		var n, rt, c string
		var ttl, prio int
		if rows.Scan(&n, &rt, &c, &ttl, &prio) == nil {
			ttl = max(ttl, 60)
			prio = max(prio, 0)
			pbRecs = append(pbRecs, &agentv1.DNSRecord{
				Name: n, Type: rt, Content: c,
				Ttl: uint32(min(ttl, 86400)), Priority: uint32(min(prio, 65535)), // #nosec G115 -- clamped
			})
		}
	}
	_ = rows.Err()
	_, _ = s.DB.Exec(ctx, `UPDATE mail_dns_zones SET last_synced_at = ? WHERE id = ?`, time.Now().UTC(), zoneID)
	if s.Agent == nil {
		return nil
	}
	rpc, aErr := s.Agent.Service()
	if aErr != nil {
		return aErr
	}
	_, err = rpc.SyncDNSZone(ctx, &agentv1.SyncDNSZoneRequest{
		ZoneName: zoneName, Records: pbRecs, EnableDnssec: dnssec,
	})
	return err
}

func (s *Server) handleMailDNSSyncZone(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	zoneID := chi.URLParam(r, "id")
	var domID, zName, orgID string
	var dnssec bool
	if err := s.DB.QueryRow(r.Context(),
		`SELECT COALESCE(z.domain_id, ''), z.zone_name, COALESCE(d.org_id, ''), z.dnssec_enabled
		 FROM mail_dns_zones z LEFT JOIN domains d ON d.id = z.domain_id WHERE z.id = ?`,
		zoneID,
	).Scan(&domID, &zName, &orgID, &dnssec); err != nil {
		respondError(w, http.StatusNotFound, "mail DNS zone not found")
		return
	}
	if !actor.IsGlobalAdmin() && (domID == "" || !actor.CanWriteDomain(orgID, domID)) {
		respondError(w, http.StatusForbidden, "forbidden zone sync")
		return
	}
	if err := s.pushMailZoneToUnbound(r.Context(), zoneID, zName, dnssec); err != nil {
		respondError(w, http.StatusBadGateway, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"ok": true, "zone_name": zName})
}

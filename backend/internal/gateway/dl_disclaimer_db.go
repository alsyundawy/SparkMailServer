/*
 * dl_disclaimer_db.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"context"
	"encoding/json"
	"net/mail"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func extractCleanEmail(raw string) string {
	tr := strings.ToLower(strings.TrimSpace(raw))
	if parsed, err := mail.ParseAddress(tr); err == nil {
		return strings.ToLower(parsed.Address)
	}
	return strings.Trim(tr, "<>")
}

// CheckDBDLRestriction enforces distribution list `members_only` and `moderated` policies in live Milter SMTP.
func CheckDBDLRestriction(ctx context.Context, db *store.Store, sender, recipient string) DLRestrictionDecision {
	if db == nil {
		return DLRestrictionDecision{Allowed: true}
	}
	rcptEmail := extractCleanEmail(recipient)
	if rcptEmail == "" {
		return DLRestrictionDecision{Allowed: true}
	}
	var dlID, modMode string
	var active bool
	err := db.QueryRow(ctx,
		`SELECT id, moderation_mode, active FROM distribution_lists WHERE lower(address) = ?`,
		rcptEmail,
	).Scan(&dlID, &modMode, &active)
	if err != nil || !active {
		return DLRestrictionDecision{Allowed: true}
	}
	mode := strings.ToLower(strings.TrimSpace(modMode))
	if mode == "" || mode == "none" || mode == "open" {
		return DLRestrictionDecision{Allowed: true}
	}

	sndEmail := extractCleanEmail(sender)
	var cnt int
	switch mode {
	case "members_only":
		_ = db.QueryRow(ctx,
			`SELECT COUNT(*) FROM distribution_list_members WHERE dl_id = ? AND lower(member_email) = ?`,
			dlID, sndEmail,
		).Scan(&cnt)
		if cnt > 0 {
			return DLRestrictionDecision{Allowed: true}
		}
		return DLRestrictionDecision{
			Allowed: false,
			Code:    "550 5.7.1",
			Reason:  "Only list members may send to " + rcptEmail,
		}
	case "moderated", "moderator_only":
		_ = db.QueryRow(ctx,
			`SELECT COUNT(*) FROM distribution_list_members WHERE dl_id = ? AND lower(member_email) = ? AND lower(member_role) IN ('moderator','owner')`,
			dlID, sndEmail,
		).Scan(&cnt)
		if cnt > 0 {
			return DLRestrictionDecision{Allowed: true}
		}
		return DLRestrictionDecision{
			Allowed: false,
			Code:    "550 5.7.1",
			Reason:  "Posting to moderated list " + rcptEmail + " requires moderator privilege",
		}
	default:
		return DLRestrictionDecision{Allowed: true}
	}
}

// ResolveDBDomainDisclaimer loads outbound disclaimer HTML/Text and applies exclusion + variable substitution.
func ResolveDBDomainDisclaimer(ctx context.Context, db *store.Store, sender string) DisclaimerSpec {
	if db == nil {
		return DisclaimerSpec{}
	}
	sndEmail := extractCleanEmail(sender)
	_, dom, ok := strings.Cut(sndEmail, "@")
	if !ok || dom == "" {
		return DisclaimerSpec{}
	}
	var enabled bool
	var htmlBody, textBody, exclJSON string
	err := db.QueryRow(ctx,
		`SELECT disclaimer_enabled, disclaimer_html, disclaimer_text, disclaimer_exclusions_json
		 FROM domains WHERE lower(domain_name) = ?`,
		dom,
	).Scan(&enabled, &htmlBody, &textBody, &exclJSON)
	if err != nil || !enabled {
		return DisclaimerSpec{}
	}
	var exclusions []string
	if exclJSON != "" {
		_ = json.Unmarshal([]byte(exclJSON), &exclusions)
	}
	for _, ex := range exclusions {
		if strings.EqualFold(strings.TrimSpace(ex), sndEmail) {
			return DisclaimerSpec{}
		}
	}
	rep := strings.NewReplacer(
		"{{sender_email}}", sndEmail,
		"{{domain}}", dom,
		"{{date}}", time.Now().UTC().Format("2006-01-02"),
	)
	return DisclaimerSpec{
		Enabled:    true,
		HTML:       rep.Replace(htmlBody),
		Text:       rep.Replace(textBody),
		Exclusions: exclusions,
	}
}

// LoadDBGatewayRules fetches enabled Who/What/When gateway rules from SQLite/PostgreSQL cleanly.
func LoadDBGatewayRules(ctx context.Context, db *store.Store) []GatewayRule {
	if db == nil {
		return nil
	}
	objDefs := make(map[string]RuleObjectDefinition)
	if oRows, err := db.Query(ctx, `SELECT id, definition_json FROM gateway_rule_objects`); err == nil {
		for oRows.Next() {
			var id, defRaw string
			if oRows.Scan(&id, &defRaw) == nil {
				var def RuleObjectDefinition
				_ = json.Unmarshal([]byte(defRaw), &def)
				objDefs[id] = def
			}
		}
		_ = oRows.Close()
	}

	rows, err := db.Query(ctx,
		`SELECT id, COALESCE(domain_id, ''), priority, direction, name, COALESCE(who_obj_id, ''), COALESCE(what_obj_id, ''), COALESCE(when_obj_id, ''), action_kind, action_params_json, enabled
		 FROM gateway_rules WHERE enabled = TRUE ORDER BY priority ASC`,
	)
	if err != nil {
		return nil
	}
	defer func() { _ = rows.Close() }()

	var out []GatewayRule
	for rows.Next() {
		var r GatewayRule
		var whoID, whatID, whenID, paramsRaw string
		if rows.Scan(&r.ID, &r.DomainID, &r.Priority, &r.Direction, &r.Name, &whoID, &whatID, &whenID, &r.ActionKind, &paramsRaw, &r.Enabled) == nil {
			r.Who = objDefs[whoID]
			r.What = objDefs[whatID]
			r.When = objDefs[whenID]
			_ = json.Unmarshal([]byte(paramsRaw), &r.ActionParams)
			out = append(out, r)
		}
	}
	return out
}

// NewDBMilterServer builds a DB-backed MilterServer enforcing GatewayRules, DL restrictions, and pre-DKIM disclaimers.
func NewDBMilterServer(db *store.Store) *MilterServer {
	return &MilterServer{
		LoadRules: func() []GatewayRule {
			ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
			defer cancel()
			return LoadDBGatewayRules(ctx, db)
		},
		CheckDLRestriction: func(sender, recipient string) DLRestrictionDecision {
			ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
			defer cancel()
			return CheckDBDLRestriction(ctx, db, sender, recipient)
		},
		ResolveDisclaimer: func(sender string) DisclaimerSpec {
			ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
			defer cancel()
			return ResolveDBDomainDisclaimer(ctx, db, sender)
		},
	}
}

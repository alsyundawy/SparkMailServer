/*
 * rule_objects.go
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
	"github.com/google/uuid"
)

type RuleObjectDefinition struct {
	SenderPatterns    []string `json:"sender_patterns,omitempty"`
	RecipientPatterns []string `json:"recipient_patterns,omitempty"`
	SubjectContains   string   `json:"subject_contains,omitempty"`
	BlockedExtensions []string `json:"blocked_extensions,omitempty"`
	BlockedMIMETypes  []string `json:"blocked_mime_types,omitempty"`
	StartHourUTC      int      `json:"start_hour_utc,omitempty"`
	EndHourUTC        int      `json:"end_hour_utc,omitempty"`
}

type RuleObject struct {
	ID         string               `json:"id"`
	DomainID   string               `json:"domain_id"`
	Kind       string               `json:"obj_kind"` // "who", "what", "when"
	Name       string               `json:"name"`
	Definition RuleObjectDefinition `json:"definition"`
}

type GatewayRule struct {
	ID           string               `json:"id"`
	DomainID     string               `json:"domain_id"`
	Priority     int                  `json:"priority"`
	Direction    string               `json:"direction"`
	Name         string               `json:"name"`
	Who          RuleObjectDefinition `json:"who"`
	What         RuleObjectDefinition `json:"what"`
	When         RuleObjectDefinition `json:"when"`
	ActionKind   string               `json:"action_kind"` // "accept", "quarantine", "block", "modify_header", "bcc", "disclaimer"
	ActionParams map[string]string    `json:"action_params"`
	Enabled      bool                 `json:"enabled"`
}

func MatchAddressPattern(addr string, patterns []string) bool {
	if len(patterns) == 0 {
		return true
	}
	parsed, err := mail.ParseAddress(strings.TrimSpace(addr))
	clean := strings.ToLower(strings.TrimSpace(addr))
	if err == nil {
		clean = strings.ToLower(parsed.Address)
	}
	for _, pat := range patterns {
		p := strings.ToLower(strings.TrimSpace(pat))
		if p == "" || p == "*" {
			return true
		}
		if strings.HasPrefix(p, "@") && strings.HasSuffix(clean, p) {
			return true
		}
		if clean == p {
			return true
		}
	}
	return false
}

func MatchWhenWindow(def RuleObjectDefinition, now time.Time) bool {
	if def.StartHourUTC == 0 && def.EndHourUTC == 0 {
		return true
	}
	h := now.UTC().Hour()
	if def.StartHourUTC <= def.EndHourUTC {
		return h >= def.StartHourUTC && h <= def.EndHourUTC
	}
	return h >= def.StartHourUTC || h <= def.EndHourUTC
}

func SaveRuleObject(ctx context.Context, db *store.Store, domainID, kind, name string, def RuleObjectDefinition) (string, error) {
	id := uuid.NewString()
	raw, err := json.Marshal(def)
	if err != nil {
		return "", err
	}
	var domVal any
	if domainID != "" {
		domVal = domainID
	}
	_, err = db.Exec(ctx,
		`INSERT INTO gateway_rule_objects (id, domain_id, obj_kind, name, definition_json) VALUES (?, ?, ?, ?, ?)`,
		id, domVal, strings.ToLower(strings.TrimSpace(kind)), name, string(raw),
	)
	return id, err
}

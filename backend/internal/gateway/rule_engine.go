/*
 * rule_engine.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"path/filepath"
	"sort"
	"strings"
	"time"
)

type MessageEnvelope struct {
	Direction   string
	Sender      string
	Recipients  []string
	Subject     string
	Attachments []string
	MIMETypes   []string
	Timestamp   time.Time
}

type EvaluationDecision struct {
	Disposition   string // "accept", "quarantine", "block"
	Reason        string
	MatchedRuleID string
	AddedHeaders  map[string]string
	BCCRecipient  string
	DisclaimerTxt string
}

func ruleMatchesEnvelope(rule GatewayRule, env MessageEnvelope, ts time.Time) bool {
	if !rule.Enabled {
		return false
	}
	if rule.Direction != "" && rule.Direction != "all" && !strings.EqualFold(rule.Direction, env.Direction) {
		return false
	}
	if !MatchAddressPattern(env.Sender, rule.Who.SenderPatterns) {
		return false
	}
	if !matchesAnyRecipient(env.Recipients, rule.Who.RecipientPatterns) {
		return false
	}
	if !MatchWhenWindow(rule.When, ts) {
		return false
	}
	return matchesWhatObject(rule.What, env)
}

func matchesAnyRecipient(recipients, patterns []string) bool {
	if len(patterns) == 0 {
		return true
	}
	for _, rcpt := range recipients {
		if MatchAddressPattern(rcpt, patterns) {
			return true
		}
	}
	return false
}

// EvaluateRules executes enabled Who/What/When gateway rules in ascending priority order deterministically.
func EvaluateRules(rules []GatewayRule, env MessageEnvelope) EvaluationDecision {
	ordered := append([]GatewayRule(nil), rules...)
	sort.SliceStable(ordered, func(i, j int) bool {
		return ordered[i].Priority < ordered[j].Priority
	})

	decision := EvaluationDecision{
		Disposition:  "accept",
		AddedHeaders: make(map[string]string),
	}

	ts := env.Timestamp
	if ts.IsZero() {
		ts = time.Now().UTC()
	}

	for _, rule := range ordered {
		if !ruleMatchesEnvelope(rule, env, ts) {
			continue
		}
		decision.MatchedRuleID = rule.ID
		switch strings.ToLower(rule.ActionKind) {
		case "block":
			decision.Disposition = "block"
			decision.Reason = rule.ActionParams["reason"]
			if decision.Reason == "" {
				decision.Reason = "Blocked by SparkMail Gateway Policy: " + rule.Name
			}
			return decision
		case "quarantine":
			decision.Disposition = "quarantine"
			decision.Reason = "Quarantined by rule: " + rule.Name
			return decision
		case "modify_header":
			if k := rule.ActionParams["header_name"]; k != "" {
				decision.AddedHeaders[k] = rule.ActionParams["header_value"]
			}
		case "bcc":
			if bcc := rule.ActionParams["bcc_address"]; bcc != "" {
				decision.BCCRecipient = bcc
			}
		case "disclaimer":
			if disc := rule.ActionParams["text"]; disc != "" {
				decision.DisclaimerTxt = disc
			}
		case "accept":
			return decision
		default:
			continue
		}
	}
	return decision
}

func matchesBlockedExtensions(attachments, blockedExts []string) bool {
	if len(blockedExts) == 0 {
		return true
	}
	for _, att := range attachments {
		ext := strings.ToLower(filepath.Ext(strings.TrimSpace(att)))
		for _, bad := range blockedExts {
			b := strings.ToLower(strings.TrimSpace(bad))
			if !strings.HasPrefix(b, ".") {
				b = "." + b
			}
			if ext == b {
				return true
			}
		}
	}
	return false
}

func matchesBlockedMIMEs(mimeTypes, blockedMIMEs []string) bool {
	if len(blockedMIMEs) == 0 {
		return true
	}
	for _, m := range mimeTypes {
		trimmedM := strings.TrimSpace(m)
		for _, bad := range blockedMIMEs {
			if strings.EqualFold(trimmedM, strings.TrimSpace(bad)) {
				return true
			}
		}
	}
	return false
}

func matchesWhatObject(what RuleObjectDefinition, env MessageEnvelope) bool {
	if what.SubjectContains != "" && !strings.Contains(strings.ToLower(env.Subject), strings.ToLower(what.SubjectContains)) {
		return false
	}
	if !matchesBlockedExtensions(env.Attachments, what.BlockedExtensions) {
		return false
	}
	return matchesBlockedMIMEs(env.MIMETypes, what.BlockedMIMETypes)
}

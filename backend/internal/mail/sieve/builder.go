/*
 * builder.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package sieve

import (
	"fmt"
	"strings"
)

type FilterCondition struct {
	Header   string `json:"header"`   // "From", "Subject", "To"
	Operator string `json:"operator"` // "contains", "is", "matches"
	Value    string `json:"value"`
}

type FilterRuleAST struct {
	Name       string            `json:"name"`
	MatchAll   bool              `json:"match_all"`
	Conditions []FilterCondition `json:"conditions"`
	Action     string            `json:"action"` // "fileinto", "redirect", "discard", "mark_read"
	ActionArg  string            `json:"action_arg"`
	Stop       bool              `json:"stop"`
}

// CompileVisualRulesToSieve compiles UI filter AST blocks cleanly into RFC 5228 Sieve syntax without code injection.
func CompileVisualRulesToSieve(rules []FilterRuleAST) (string, error) {
	var b strings.Builder
	b.WriteString("require [\"fileinto\", \"imap4flags\"];\n\n")
	for _, rule := range rules {
		if len(rule.Conditions) == 0 {
			continue
		}
		condOp := "anyof"
		if rule.MatchAll {
			condOp = "allof"
		}
		fmt.Fprintf(&b, "# Rule: %s\n", SanitizeQuotedHeader(rule.Name))
		fmt.Fprintf(&b, "if %s (\n", condOp)
		for i, c := range rule.Conditions {
			hdr := SanitizeQuotedHeader(c.Header)
			val := SanitizeQuotedHeader(c.Value)
			op := ":contains"
			switch strings.ToLower(strings.TrimSpace(c.Operator)) {
			case "is", "equals":
				op = ":is"
			case "matches":
				op = ":matches"
			}
			sep := ","
			if i == len(rule.Conditions)-1 {
				sep = ""
			}
			fmt.Fprintf(&b, "  header %s \"%s\" \"%s\"%s\n", op, hdr, val, sep)
		}
		b.WriteString(") {\n")
		switch strings.ToLower(strings.TrimSpace(rule.Action)) {
		case "fileinto":
			fmt.Fprintf(&b, "  fileinto \"%s\";\n", SanitizeQuotedHeader(rule.ActionArg))
		case "redirect":
			fmt.Fprintf(&b, "  redirect \"%s\";\n", SanitizeQuotedHeader(rule.ActionArg))
		case "discard":
			b.WriteString("  discard;\n")
		case "mark_read":
			b.WriteString("  addflag \"\\\\Seen\";\n")
		default:
			return "", fmt.Errorf("unsupported sieve filter action %q", rule.Action)
		}
		if rule.Stop {
			b.WriteString("  stop;\n")
		}
		b.WriteString("}\n\n")
	}
	return b.String(), nil
}

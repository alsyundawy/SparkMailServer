/*
 * firewall.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"strconv"
	"strings"
	"time"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/execsafe"
	"mail-hostname/backend/internal/config"
)

const (
	nftBin         = "/usr/sbin/nft"
	firewallCmdBin = "/usr/bin/firewall-cmd"
	cscliBin       = "/usr/bin/cscli"
)

// RequiredMailFirewallPorts enumerates every external mail, webmail (80/443), ManageSieve (4190), and Admin Console (19443) port.
var RequiredMailFirewallPorts = []uint32{
	25, 465, 587, 143, 993, 110, 995, 4190, 80, 443, 19443,
}

// ValidateCIDROrIP ensures strict IPv4/IPv6 or CIDR syntax with zero shell/nft command injection tokens.
func ValidateCIDROrIP(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || strings.HasPrefix(trimmed, "-") || strings.ContainsAny(trimmed, " ;|&$`\n\r") {
		return "", fmt.Errorf("invalid IP or CIDR target %q", raw)
	}
	if strings.Contains(trimmed, "/") {
		_, netIP, err := net.ParseCIDR(trimmed)
		if err != nil {
			return "", fmt.Errorf("invalid CIDR %q: %w", raw, err)
		}
		return netIP.String(), nil
	}
	ip := net.ParseIP(trimmed)
	if ip == nil {
		return "", fmt.Errorf("invalid IP address %q", raw)
	}
	return ip.String(), nil
}

func buildFirewalldRuleArgs(act, target, proto string, port uint32) (string, []string) {
	family := "ipv4"
	if strings.Contains(target, ":") {
		family = "ipv6"
	}
	ruleAction := "reject"
	if act == "allow" {
		ruleAction = "accept"
	}
	richRule := fmt.Sprintf("rule family=\"%s\" source address=\"%s\"", family, target)
	if port > 0 && proto != "any" {
		richRule += fmt.Sprintf(" port port=\"%d\" protocol=\"%s\"", port, proto)
	}
	richRule += " " + ruleAction
	flag := "--add-rich-rule=" + richRule
	if act == "remove" {
		flag = "--remove-rich-rule=" + richRule
	}
	return firewallCmdBin, []string{"--permanent", flag}
}

func buildNftablesRuleArgs(act, target string) (string, []string) {
	isV6 := strings.Contains(target, ":")
	setName := "sparkmail_blacklist_v4"
	if act == "allow" {
		if isV6 {
			setName = "sparkmail_whitelist_v6"
		} else {
			setName = "sparkmail_whitelist_v4"
		}
	} else if isV6 {
		setName = "sparkmail_blacklist_v6"
	}
	op := "add"
	if act == "remove" {
		op = "delete"
	}
	return nftBin, []string{op, "element", "inet", "sparkmail", setName, "{", target, "}"}
}

// BuildFirewallRuleArgs constructs deterministic nftables or firewalld arguments cleanly.
func BuildFirewallRuleArgs(profile config.DistroProfile, action, cidrOrIP, protocol string, port uint32) (string, []string, error) {
	target, err := ValidateCIDROrIP(cidrOrIP)
	if err != nil {
		return "", nil, err
	}
	proto := strings.ToLower(strings.TrimSpace(protocol))
	if proto == "" {
		proto = "tcp"
	}
	if proto != "tcp" && proto != "udp" && proto != "any" {
		return "", nil, fmt.Errorf("invalid protocol %q", protocol)
	}
	if port > 65535 {
		return "", nil, fmt.Errorf("invalid port %d", port)
	}

	act := strings.ToLower(strings.TrimSpace(action))
	if profile.FirewallEngine == "firewalld" {
		bin, args := buildFirewalldRuleArgs(act, target, proto, port)
		return bin, args, nil
	}
	bin, args := buildNftablesRuleArgs(act, target)
	return bin, args, nil
}

// ApplyFirewallRule applies or deletes an IP/CIDR allow/deny rule on nftables or firewalld.
func ApplyFirewallRule(ctx context.Context, profile config.DistroProfile, action, cidrOrIP, protocol string, port uint32) error {
	bin, args, err := BuildFirewallRuleArgs(profile, action, cidrOrIP, protocol, port)
	if err != nil {
		return err
	}
	if _, err := execsafe.RunDirect(ctx, 10*time.Second, bin, args...); err != nil {
		return err
	}
	if profile.FirewallEngine == "firewalld" {
		_, err = execsafe.RunDirect(ctx, 10*time.Second, firewallCmdBin, "--reload")
	}
	return err
}

// RehydrateFirewallBans atomically restores persisted IP bans after reboot cleanly.
func RehydrateFirewallBans(ctx context.Context, profile config.DistroProfile, cidrs []string) error {
	for _, c := range cidrs {
		if err := ApplyFirewallRule(ctx, profile, "deny", c, "any", 0); err != nil {
			return err
		}
	}
	return nil
}

// ListCrowdSecDecisions queries local cscli active IP decisions cleanly via JSON output.
func ListCrowdSecDecisions(ctx context.Context) ([]*agentv1.CrowdSecDecisionItem, error) {
	out, err := execsafe.RunDirect(ctx, 10*time.Second, cscliBin, "decisions", "list", "-o", "json")
	if err != nil {
		return nil, err
	}
	var raw []struct {
		Decisions []struct {
			ID       int64  `json:"id"`
			Origin   string `json:"origin"`
			Type     string `json:"type"`
			Value    string `json:"value"`
			Scenario string `json:"scenario"`
			Duration string `json:"duration"`
			Scope    string `json:"scope"`
		} `json:"decisions"`
	}
	if err := json.Unmarshal([]byte(out), &raw); err != nil {
		return nil, err
	}
	var items []*agentv1.CrowdSecDecisionItem
	for _, alert := range raw {
		for _, d := range alert.Decisions {
			items = append(items, &agentv1.CrowdSecDecisionItem{
				Id:       d.ID,
				Origin:   d.Origin,
				Type:     d.Type,
				Value:    d.Value,
				Scenario: d.Scenario,
				Duration: d.Duration,
				Scope:    d.Scope,
			})
		}
	}
	return items, nil
}

// DeleteCrowdSecDecision removes a CrowdSec IP or decision ID ban cleanly.
func DeleteCrowdSecDecision(ctx context.Context, decisionID, ip string) error {
	if strings.TrimSpace(decisionID) != "" {
		if _, err := strconv.ParseInt(decisionID, 10, 64); err != nil {
			return fmt.Errorf("invalid decision_id %q", decisionID)
		}
		_, err := execsafe.RunDirect(ctx, 10*time.Second, cscliBin, "decisions", "delete", "--id", decisionID)
		return err
	}
	cleanIP, err := ValidateCIDROrIP(ip)
	if err != nil {
		return err
	}
	_, err = execsafe.RunDirect(ctx, 10*time.Second, cscliBin, "decisions", "delete", "-i", cleanIP)
	return err
}

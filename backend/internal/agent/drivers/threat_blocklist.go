/*
 * threat_blocklist.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"errors"
	"fmt"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"time"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/execsafe"
	"mail-hostname/backend/internal/config"
	"mail-hostname/backend/internal/threatintel"
)

const (
	defaultThreatNFTPath    = "/etc/sparkmail/threat-blocklist.nft"
	threatSetV4             = "sparkmail_threat_v4"
	threatSetV6             = "sparkmail_threat_v6"
	firewalldThreatV4Ipset  = "sparkmail_threat_v4"
	firewalldThreatV6Ipset  = "sparkmail_threat_v6"
	nftBatchSize            = 500
	defaultCorazaActiveMode = "On"
)

// ThreatBlocklistPaths overrides filesystem targets in unit tests.
type ThreatBlocklistPaths struct {
	NFTablesScriptPath string
	CorazaDir          string
	SkipSystemApply    bool
}

// RenderNFTThreatBlocklistScript renders an atomic nftables set refresh script for incoming threat IPv4/IPv6 drops.
func RenderNFTThreatBlocklistScript(ipv4CIDRs, ipv6CIDRs []string) string {
	var b strings.Builder
	b.WriteString("# Managed by SparkMailServer — Incoming IP Threat Intelligence Blocklists\n")
	writeNFTSetUpdates(&b, threatSetV4, ipv4CIDRs)
	writeNFTSetUpdates(&b, threatSetV6, ipv6CIDRs)
	return b.String()
}

func writeNFTSetUpdates(b *strings.Builder, setName string, cidrs []string) {
	fmt.Fprintf(b, "flush set inet sparkmail %s\n", setName)
	for i := 0; i < len(cidrs); i += nftBatchSize {
		end := min(i+nftBatchSize, len(cidrs))
		fmt.Fprintf(b, "add element inet sparkmail %s { %s }\n", setName, strings.Join(cidrs[i:end], ", "))
	}
}

func normalizeValidatedThreatCIDRs(rawV4, rawV6 []string) (v4 []string, v6 []string, combined []string, err error) {
	p4, err := threatintel.ValidateSafeBlocklistCIDRs(rawV4)
	if err != nil {
		return nil, nil, nil, err
	}
	p6, err := threatintel.ValidateSafeBlocklistCIDRs(rawV6)
	if err != nil {
		return nil, nil, nil, err
	}
	merged := make([]netip.Prefix, 0, len(p4)+len(p6))
	merged = append(merged, p4...)
	merged = append(merged, p6...)
	v4, v6 = threatintel.MergeAndSplitIPPrefixes(merged)
	combined = make([]string, 0, len(v4)+len(v6))
	combined = append(combined, v4...)
	combined = append(combined, v6...)
	return v4, v6, combined, nil
}

func parseChainRuleHandleAfterWhitelist(chainOut string) string {
	lines := strings.Split(chainOut, "\n")
	fallbackHandle := ""
	for _, ln := range lines {
		idx := strings.Index(ln, "# handle ")
		if idx < 0 {
			continue
		}
		h := strings.TrimSpace(ln[idx+len("# handle "):])
		if strings.Contains(ln, "@sparkmail_whitelist_v6") {
			return h
		}
		if strings.Contains(ln, "@sparkmail_whitelist_v4") || strings.Contains(ln, "established,related") {
			fallbackHandle = h
		}
	}
	return fallbackHandle
}

func ensureNFTablesThreatSetsExist(ctx context.Context) error {
	if _, err := execsafe.RunDirect(ctx, 10*time.Second, nftBin, "list", "table", "inet", "sparkmail"); err != nil {
		if _, cErr := execsafe.RunDirect(ctx, 10*time.Second, nftBin, "-f", "/etc/nftables.conf"); cErr != nil {
			return fmt.Errorf("nftables table inet sparkmail unavailable: %w", cErr)
		}
	}
	for _, spec := range []struct {
		setName  string
		addrType string
		selector string
	}{
		{setName: threatSetV4, addrType: "ipv4_addr", selector: "ip"},
		{setName: threatSetV6, addrType: "ipv6_addr", selector: "ip6"},
	} {
		if _, err := execsafe.RunDirect(ctx, 5*time.Second, nftBin, "list", "set", "inet", "sparkmail", spec.setName); err != nil {
			if _, addErr := execsafe.RunDirect(
				ctx, 5*time.Second, nftBin,
				"add", "set", "inet", "sparkmail", spec.setName,
				"{", "type", spec.addrType+";", "flags", "interval;", "auto-merge;", "}",
			); addErr != nil {
				return fmt.Errorf("failed creating nft set %s: %w", spec.setName, addErr)
			}
		}
		chainOut, _ := execsafe.RunDirect(ctx, 5*time.Second, nftBin, "-a", "list", "chain", "inet", "sparkmail", "input")
		if !strings.Contains(chainOut, "@"+spec.setName) {
			posHandle := parseChainRuleHandleAfterWhitelist(chainOut)
			var rErr error
			if posHandle != "" {
				_, rErr = execsafe.RunDirect(
					ctx, 5*time.Second, nftBin,
					"add", "rule", "inet", "sparkmail", "input",
					"position", posHandle, spec.selector, "saddr", "@"+spec.setName, "drop",
				)
			}
			if posHandle == "" || rErr != nil {
				_, _ = execsafe.RunDirect(
					ctx, 5*time.Second, nftBin,
					"insert", "rule", "inet", "sparkmail", "input",
					spec.selector, "saddr", "@"+spec.setName, "drop",
				)
			}
		}
	}
	return nil
}

func applyFirewalldThreatIpset(ctx context.Context, name, family string, cidrs []string, dataDir string) error {
	filePath := filepath.Join(dataDir, name+".txt")
	content := strings.Join(cidrs, "\n")
	if content != "" {
		content += "\n"
	}
	if err := WriteAtomic(filePath, content, 0644); err != nil {
		return err
	}
	if _, err := execsafe.RunDirect(ctx, 10*time.Second, firewallCmdBin, "--permanent", "--info-ipset="+name); err != nil {
		if _, cErr := execsafe.RunDirect(ctx, 10*time.Second, firewallCmdBin, "--permanent", "--new-ipset="+name, "--type=hash:net", "--option=family="+family); cErr != nil {
			return cErr
		}
	}
	richRule := fmt.Sprintf("rule family=%q source ipset=%q drop", family, name)
	// Replace entries cleanly
	if _, err := execsafe.RunDirect(ctx, 15*time.Second, firewallCmdBin, "--permanent", "--delete-ipset="+name); err == nil {
		_, _ = execsafe.RunDirect(ctx, 10*time.Second, firewallCmdBin, "--permanent", "--new-ipset="+name, "--type=hash:net", "--option=family="+family)
	}
	if len(cidrs) > 0 {
		if _, err := execsafe.RunDirect(ctx, 30*time.Second, firewallCmdBin, "--permanent", "--ipset="+name, "--add-entries-from-file="+filePath); err != nil {
			return err
		}
		_, _ = execsafe.RunDirect(ctx, 10*time.Second, firewallCmdBin, "--permanent", "--add-rich-rule="+richRule)
	} else {
		_, _ = execsafe.RunDirect(ctx, 10*time.Second, firewallCmdBin, "--permanent", "--remove-rich-rule="+richRule)
	}
	return nil
}

// SyncThreatIPBlocklists enforces curated IP threat blocklists atomically in host firewall and/or Coraza WAF.
func SyncThreatIPBlocklists(ctx context.Context, profile config.DistroProfile, req *agentv1.SyncThreatIPBlocklistsRequest, skipExternal bool) (*agentv1.SyncThreatIPBlocklistsResponse, error) {
	return SyncThreatIPBlocklistsWithPaths(ctx, profile, req, ThreatBlocklistPaths{
		NFTablesScriptPath: defaultThreatNFTPath,
		CorazaDir:          corazaRulesDir,
		SkipSystemApply:    skipExternal,
	})
}

// SyncThreatIPBlocklistsWithPaths supports deterministic unit tests using isolated scratch directories.
func SyncThreatIPBlocklistsWithPaths(
	ctx context.Context,
	profile config.DistroProfile,
	req *agentv1.SyncThreatIPBlocklistsRequest,
	paths ThreatBlocklistPaths,
) (*agentv1.SyncThreatIPBlocklistsResponse, error) {
	if req == nil {
		return nil, errors.New("sync threat IP blocklists request is nil")
	}
	nftPath := paths.NFTablesScriptPath
	if nftPath == "" {
		nftPath = defaultThreatNFTPath
	}
	corazaDir := paths.CorazaDir
	if corazaDir == "" {
		corazaDir = corazaRulesDir
	}

	v4, v6, combined, err := normalizeValidatedThreatCIDRs(req.GetIpv4Cidrs(), req.GetIpv6Cidrs())
	if err != nil {
		return nil, err
	}

	fwV4 := v4
	fwV6 := v6
	if !req.GetApplyFirewall() {
		fwV4 = nil
		fwV6 = nil
	}

	nftScript := RenderNFTThreatBlocklistScript(fwV4, fwV6)
	if err := os.MkdirAll(filepath.Dir(nftPath), 0750); err != nil {
		return nil, err
	}
	if err := WriteAtomic(nftPath, nftScript, 0644); err != nil {
		return nil, err
	}

	if !paths.SkipSystemApply {
		if profile.FirewallEngine == "firewalld" {
			dataDir := filepath.Dir(nftPath)
			if err := applyFirewalldThreatIpset(ctx, firewalldThreatV4Ipset, "inet", fwV4, dataDir); err != nil {
				return nil, fmt.Errorf("firewalld IPv4 threat ipset failed: %w", err)
			}
			if err := applyFirewalldThreatIpset(ctx, firewalldThreatV6Ipset, "inet6", fwV6, dataDir); err != nil {
				return nil, fmt.Errorf("firewalld IPv6 threat ipset failed: %w", err)
			}
			if _, err := execsafe.RunDirect(ctx, 15*time.Second, firewallCmdBin, "--reload"); err != nil {
				return nil, fmt.Errorf("firewalld reload failed: %w", err)
			}
		} else {
			if err := ensureNFTablesThreatSetsExist(ctx); err != nil {
				return nil, err
			}
			if _, err := execsafe.RunDirect(ctx, 15*time.Second, nftBin, "-c", "-f", nftPath); err != nil {
				return nil, fmt.Errorf("nftables threat blocklist validation failed: %w", err)
			}
			if _, err := execsafe.RunDirect(ctx, 20*time.Second, nftBin, "-f", nftPath); err != nil {
				return nil, fmt.Errorf("nftables threat blocklist apply failed: %w", err)
			}
		}
	}

	if err := ensureCorazaReadableDir(corazaDir); err != nil {
		return nil, err
	}
	threatDataPath := filepath.Join(corazaDir, "threat-ips.data")
	threatConfPath := filepath.Join(corazaDir, "sparkmail-threat-ip.conf")

	wafActive := req.GetApplyWaf() && len(combined) > 0
	if wafActive {
		dataBody := "# Managed by SparkMailServer — Validated Incoming Threat IPs/CIDRs\n" + strings.Join(combined, "\n") + "\n"
		if err := WriteAtomic(threatDataPath, dataBody, 0644); err != nil {
			return nil, err
		}
		confBody := fmt.Sprintf(
			"# Managed by SparkMailServer — Incoming IP Threat Intelligence Blocklists\n"+
				"SecRule REMOTE_ADDR \"@ipMatchFromFile %s\" \"id:900101,phase:1,deny,status:403,log,msg:'SparkMail Coraza Threat Intelligence IP Block'\"\n",
			threatDataPath,
		)
		if err := WriteAtomic(threatConfPath, confBody, 0644); err != nil {
			return nil, err
		}
	} else {
		if err := WriteAtomic(threatDataPath, "# Threat IP WAF blocklist disabled or empty\n", 0644); err != nil {
			return nil, err
		}
		if err := WriteAtomic(threatConfPath, "# Threat IP WAF blocklist disabled or empty\n", 0644); err != nil {
			return nil, err
		}
	}

	wafMode := strings.TrimSpace(req.GetWafMode())
	if wafMode == "" {
		wafMode = defaultCorazaActiveMode
	}
	engineMode := "SecRuleEngine DetectionOnly"
	if strings.EqualFold(wafMode, "enforcing") || strings.EqualFold(wafMode, "on") {
		engineMode = "SecRuleEngine On"
	} else if strings.EqualFold(wafMode, "off") {
		engineMode = "SecRuleEngine Off"
	}
	profiles := req.GetActiveProfiles()
	if len(profiles) == 0 {
		profiles = []string{"owasp-crs", "sparkmail-webmail", "sparkmail-admin"}
	}
	profilePaths := ensureCorazaProfileFiles(corazaDir, profiles)
	mainCoraza := renderCorazaPolicyContent(engineMode, profilePaths, threatConfPath, wafActive)
	detCoraza := renderCorazaPolicyContent("SecRuleEngine DetectionOnly", profilePaths, threatConfPath, wafActive)
	if err := WriteAtomic(filepath.Join(corazaDir, "sparkmail-coraza.conf"), mainCoraza, 0644); err != nil {
		return nil, err
	}
	if err := WriteAtomic(filepath.Join(corazaDir, "sparkmail-detection.conf"), detCoraza, 0644); err != nil {
		return nil, err
	}

	if !paths.SkipSystemApply {
		if err := DefaultConfigValidator(ctx, "nginx", ""); err != nil {
			return nil, fmt.Errorf("nginx Coraza validation failed: %w", err)
		}
		if err := reloadPreferredServiceUnit(ctx, "sparkmail-proxy", "nginx"); err != nil {
			return nil, fmt.Errorf("proxy reload failed: %w", err)
		}
	}

	wafCount := 0
	if wafActive {
		wafCount = len(combined)
	}
	return &agentv1.SyncThreatIPBlocklistsResponse{
		Success:         true,
		Message:         fmt.Sprintf("Synchronized threat blocklists (Firewall: %d IPv4 / %d IPv6 CIDRs, Coraza WAF: %d entries)", len(fwV4), len(fwV6), wafCount),
		FirewallV4Count: clampInt32Driver(len(fwV4)),
		FirewallV6Count: clampInt32Driver(len(fwV6)),
		WafEntryCount:   clampInt32Driver(wafCount),
	}, nil
}

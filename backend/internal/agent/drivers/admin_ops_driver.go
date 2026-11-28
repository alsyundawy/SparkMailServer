/*
 * admin_ops_driver.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/mail"
	"net/netip"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/execsafe"
	"mail-hostname/backend/internal/config"
	"mail-hostname/backend/internal/threatintel"
)

var (
	olderThanRegexp     = regexp.MustCompile(`^[1-9][0-9]{0,3}[dwmy]$`)
	allowedPruneFolders = map[string]string{
		"INBOX":   "INBOX",
		"Sent":    "Sent",
		"Trash":   "Trash",
		"Junk":    "Junk",
		"Archive": "Archive",
		"Drafts":  "Drafts",
	}
)

// ParseDoveadmMailboxStatus parses `doveadm mailbox status -u user "messages vsize" "*"` lines cleanly.
func ParseDoveadmMailboxStatus(raw string) []*agentv1.MailboxFolderUsageItem {
	var out []*agentv1.MailboxFolderUsageItem
	for line := range strings.SplitSeq(strings.TrimSpace(raw), "\n") {
		tr := strings.TrimSpace(line)
		if tr == "" {
			continue
		}
		idx := strings.LastIndex(tr, " messages=")
		if idx <= 0 {
			continue
		}
		folder := strings.TrimSpace(tr[:idx])
		rest := tr[idx+1:]
		var msgs, vsize uint64
		for field := range strings.FieldsSeq(rest) {
			if k, v, ok := strings.Cut(field, "="); ok {
				switch k {
				case "messages":
					msgs, _ = strconv.ParseUint(v, 10, 64)
				case "vsize":
					vsize, _ = strconv.ParseUint(v, 10, 64)
				}
			}
		}
		out = append(out, &agentv1.MailboxFolderUsageItem{
			Folder:       folder,
			MessageCount: msgs,
			SizeBytes:    vsize,
		})
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].SizeBytes > out[j].SizeBytes
	})
	return out
}

// InspectOrPruneMailboxFolders inspects per-folder Dovecot disk usage or runs validated `doveadm expunge`.
func InspectOrPruneMailboxFolders(ctx context.Context, req *agentv1.InspectOrPruneMailboxFoldersRequest) (*agentv1.InspectOrPruneMailboxFoldersResponse, error) {
	if req == nil {
		return nil, errors.New("mailbox folder request is nil")
	}
	parsed, err := mail.ParseAddress(strings.TrimSpace(req.GetEmail()))
	if err != nil || strings.ContainsAny(parsed.Address, "\r\n\t \x00") {
		return nil, fmt.Errorf("invalid mailbox address %q", req.GetEmail())
	}
	email := strings.ToLower(parsed.Address)
	doveadm := activeDoveadmBin()

	if strings.EqualFold(req.GetMode(), "prune") {
		folder, ok := allowedPruneFolders[strings.TrimSpace(req.GetFolder())]
		if !ok {
			return nil, fmt.Errorf("unsupported folder %q for admin expunge", req.GetFolder())
		}
		olderThan := strings.ToLower(strings.TrimSpace(req.GetOlderThan()))
		if olderThan == "" {
			olderThan = "30d"
		}
		if !olderThanRegexp.MatchString(olderThan) {
			return nil, fmt.Errorf("invalid older_than duration %q (example: 30d, 365d)", olderThan)
		}
		if _, err := execsafe.RunDirect(ctx, 20*time.Second, doveadm, "expunge", "-u", email, "mailbox", folder, "BEFORE", olderThan); err != nil {
			return nil, fmt.Errorf("doveadm expunge failed: %w", err)
		}
	}

	out, err := execsafe.RunDirect(ctx, 15*time.Second, doveadm, "mailbox", "status", "-u", email, "messages vsize", "*")
	if err != nil {
		return nil, fmt.Errorf("doveadm mailbox status failed: %w", err)
	}
	return &agentv1.InspectOrPruneMailboxFoldersResponse{
		Success: true,
		Message: "mailbox folder telemetry updated",
		Folders: ParseDoveadmMailboxStatus(out),
	}, nil
}

// FilterQueueIDsForBulkAction returns validated Postfix queue IDs matching bulk queue targets safely.
func FilterQueueIDsForBulkAction(items []*agentv1.PostfixQueueItem, action, filterVal string) ([]string, string, error) {
	act := strings.ToLower(strings.TrimSpace(action))
	val := strings.ToLower(strings.TrimSpace(filterVal))
	var flag string
	switch act {
	case "hold_all":
		flag = "-h"
	case "release_all":
		flag = "-H"
	case "requeue_all":
		flag = "-r"
	case "delete_by_sender", "delete_by_domain", "delete_all":
		if (act == "delete_by_sender" || act == "delete_by_domain") && val == "" {
			return nil, "", fmt.Errorf("filter_value is required for %s", act)
		}
		flag = "-d"
	default:
		return nil, "", fmt.Errorf("unsupported bulk queue action %q", action)
	}

	ids := make([]string, 0, len(items))
	for _, it := range items {
		qid := strings.TrimSpace(it.GetQueueId())
		if !validQueueIDRegex.MatchString(qid) {
			continue
		}
		sender := strings.ToLower(strings.TrimSpace(it.GetSender()))
		queueName := strings.ToLower(strings.TrimSpace(it.GetQueueName()))
		switch act {
		case "hold_all", "release_all", "requeue_all":
			ids = append(ids, qid)
		case "delete_all":
			if val == "" || val == "all" || queueName == val {
				ids = append(ids, qid)
			}
		case "delete_by_sender":
			if sender == val {
				ids = append(ids, qid)
			}
		case "delete_by_domain":
			if strings.HasSuffix(sender, "@"+strings.TrimPrefix(val, "@")) {
				ids = append(ids, qid)
			}
		}
	}
	return ids, flag, nil
}

// ManagePostfixQueueBulk executes bulk hold/release/flush/filtered-purge safely via postqueue & postsuper.
func ManagePostfixQueueBulk(ctx context.Context, action, filterVal string) (*agentv1.ManagePostfixQueueBulkResponse, error) {
	act := strings.ToLower(strings.TrimSpace(action))
	if act == "flush" {
		if _, err := execsafe.RunDirect(ctx, 15*time.Second, postqueueBinPath(), "-f"); err != nil {
			return nil, err
		}
		return &agentv1.ManagePostfixQueueBulkResponse{Success: true, Message: "queue flush initiated"}, nil
	}
	if act == "repair_corrupt" {
		if _, err := execsafe.RunDirect(ctx, 15*time.Second, postsuperBinPath(), "-s"); err != nil {
			return nil, err
		}
		return &agentv1.ManagePostfixQueueBulkResponse{Success: true, Message: "queue structure checked and repaired", AffectedCount: 1}, nil
	}
	out, err := execsafe.RunDirect(ctx, 15*time.Second, postqueueBinPath(), "-j")
	if err != nil {
		return nil, err
	}
	items, pErr := ParsePostqueueJSON(out)
	if pErr != nil {
		return nil, pErr
	}
	ids, flag, err := FilterQueueIDsForBulkAction(items, act, filterVal)
	if err != nil {
		return nil, err
	}
	affected := 0
	for _, qid := range ids {
		if _, rErr := execsafe.RunDirect(ctx, 10*time.Second, postsuperBinPath(), flag, qid); rErr == nil {
			affected++
		}
	}
	return &agentv1.ManagePostfixQueueBulkResponse{
		Success:       true,
		Message:       fmt.Sprintf("bulk queue %s processed %d message(s)", act, affected),
		AffectedCount: clampInt32Driver(affected),
	}, nil
}

// SyncGeoFirewall reconciles validated country/NICE-IIX CIDR sets into nftables safely without shell expansion.
func SyncGeoFirewall(ctx context.Context, profile config.DistroProfile, req *agentv1.SyncGeoFirewallRequest) error {
	if req == nil {
		return errors.New("sync geo firewall request is nil")
	}
	scope, err := threatintel.ValidateGeoTargetScope(req.GetTargetScope())
	if err != nil {
		return err
	}
	act := strings.ToLower(strings.TrimSpace(req.GetAction()))
	if act != "allow" && act != "deny" {
		return fmt.Errorf("invalid geo firewall action %q", act)
	}
	if scope == "postscreen" {
		// Postscreen CIDRs are materialized into /etc/postfix/postscreen_access.cidr directly
		return nil
	}

	setPrefix := "sparkmail_whitelist"
	if act == "deny" {
		setPrefix = "sparkmail_blacklist"
	}
	for _, raw := range req.GetCidrs() {
		pfx, parseErr := netip.ParsePrefix(strings.TrimSpace(raw))
		if parseErr != nil {
			return fmt.Errorf("invalid CIDR %q: %w", raw, parseErr)
		}
		norm := pfx.Masked().String()
		if profile.FirewallEngine == "nftables" {
			setName := setPrefix + "_v4"
			if pfx.Addr().Is6() {
				setName = setPrefix + "_v6"
			}
			_, _ = execsafe.RunDirect(ctx, 5*time.Second, nftBin, "add", "element", "inet", "sparkmail", setName, "{", norm, "}")
		}
	}
	return nil
}

const idRegionalRspamdRulesConf = `# Managed by SparkMailServer — Indonesian Regional Phishing, Pinjol & Judol Ruleset (ADM-PAR-08)
multimap {
  SPARKMAIL_ID_PHISH_DOMAINS {
    type = "from";
    filter = "email:domain";
    map = "/etc/rspamd/maps.d/id_phishing_domains.map";
    score = 6.5;
    description = "Indonesian regional phishing / fake banking sender domain";
  }
}
`

const certbotSparkmailDeployHook = `#!/usr/bin/env bash
# Managed by SparkMailServer (ADM-PAR-12 Multi-Service TLS Sync Hook)
set -euo pipefail
SERVICES="${SPARKMAIL_CERTBOT_SERVICES:-sparkmail-proxy,sparkmail-mta,sparkmail-store}"
IFS=',' read -ra LIST <<< "$SERVICES"
for svc in "${LIST[@]}"; do
  svc_trimmed="${svc// /}"
  case "$svc_trimmed" in
    nginx) systemctl reload sparkmail-proxy 2>/dev/null || systemctl reload nginx 2>/dev/null || true ;;
    postfix) systemctl reload sparkmail-mta 2>/dev/null || systemctl reload postfix 2>/dev/null || true ;;
    dovecot) systemctl reload sparkmail-store 2>/dev/null || systemctl reload dovecot 2>/dev/null || true ;;
    sparkmail-proxy|sparkmail-mta|sparkmail-store) systemctl reload "$svc_trimmed" 2>/dev/null || true ;;
  esac
done
`

// SyncSecurityRulesAndVerify dispatches regional rules, ClamAV unofficial sync, Certbot hooks, Restic verify/mailbox restore, and extended posture.
func SyncSecurityRulesAndVerify(ctx context.Context, profile config.DistroProfile, req *agentv1.SyncSecurityRulesAndVerifyRequest) (*agentv1.SyncSecurityRulesAndVerifyResponse, error) {
	if req == nil {
		return nil, errors.New("security rules request is nil")
	}
	switch strings.ToLower(strings.TrimSpace(req.GetAction())) {
	case "sync_rspamd_id":
		localDir := profile.RspamdLocalDir
		if localDir == "" {
			localDir = "/etc/rspamd/local.d"
		}
		target := filepath.Join(localDir, "id_regional_rules.conf")
		if req.GetEnabled() {
			_ = os.MkdirAll("/etc/rspamd/maps.d", 0750)
			if _, err := os.Stat("/etc/rspamd/maps.d/id_phishing_domains.map"); os.IsNotExist(err) {
				_ = WriteAtomic("/etc/rspamd/maps.d/id_phishing_domains.map", "# Indonesian Regional Threat-Intel Domains\n", 0644)
			}
			if err := WriteAtomic(target, idRegionalRspamdRulesConf, 0644); err != nil {
				return nil, err
			}
		} else {
			_ = WriteAtomic(target, "# Indonesian regional Rspamd rules disabled\n", 0644)
		}
		if _, err := execsafe.RunDirect(ctx, 10*time.Second, activeRspamadmBin(), "configtest"); err != nil {
			return nil, fmt.Errorf("rspamadm configtest failed: %w", err)
		}
		_ = reloadPreferredServiceUnit(ctx, "sparkmail-antispam", "rspamd")
		return &agentv1.SyncSecurityRulesAndVerifyResponse{Success: true, Message: "Indonesian regional Rspamd rules synchronized"}, nil

	case "sync_clamav_unofficial":
		cfgContent := fmt.Sprintf("enabled=%t\nsanesecurity=%t\nurlhaus=%t\n", req.GetEnabled(), req.GetClamavSanesecurity(), req.GetClamavUrlhaus())
		if err := WriteAtomic("/etc/sparkmail/clamav-unofficial.conf", cfgContent, 0644); err != nil {
			return nil, err
		}
		if req.GetEnabled() {
			freshclam := firstAllowedBinary("/opt/sparkmail/clamav/bin/freshclam", "/usr/bin/freshclam")
			_, _ = execsafe.RunDirect(ctx, 30*time.Second, freshclam, "--no-warnings")
		}
		return &agentv1.SyncSecurityRulesAndVerifyResponse{Success: true, Message: "ClamAV signature policy updated"}, nil

	case "sync_certbot_hook":
		hookPath := "/etc/letsencrypt/renewal-hooks/deploy/sparkmail-reload.sh"
		if err := WriteAtomic(hookPath, certbotSparkmailDeployHook, 0755); err != nil {
			return nil, err
		}
		return &agentv1.SyncSecurityRulesAndVerifyResponse{Success: true, Message: "Certbot multi-service reload hook synced cleanly"}, nil

	case "verify_restic":
		env, err := resticBaseEnv(req.GetRepoUrl(), req.GetRepoPassword())
		if err != nil {
			return nil, err
		}
		out, err := execsafe.RunWithEnv(ctx, 5*time.Minute, env, activeResticBin(), "check", "--read-data-subset=5%")
		if err != nil {
			return nil, fmt.Errorf("restic integrity verification failed: %w", err)
		}
		return &agentv1.SyncSecurityRulesAndVerifyResponse{Success: true, Message: "Restic repository integrity check passed", JsonDetail: out}, nil

	case "restore_mailbox":
		if !snapshotIDRegex.MatchString(req.GetSnapshotId()) {
			return nil, errors.New("invalid restic snapshot id")
		}
		parsed, pErr := mail.ParseAddress(strings.TrimSpace(req.GetMailboxEmail()))
		if pErr != nil {
			return nil, fmt.Errorf("invalid mailbox email %q", req.GetMailboxEmail())
		}
		localPart, domPart, ok := strings.Cut(strings.ToLower(parsed.Address), "@")
		if !ok {
			return nil, fmt.Errorf("invalid mailbox address %q", parsed.Address)
		}
		if err := ValidateDomain(domPart); err != nil {
			return nil, err
		}
		if err := ValidateLocalPart(localPart); err != nil {
			return nil, err
		}
		env, err := resticBaseEnv(req.GetRepoUrl(), req.GetRepoPassword())
		if err != nil {
			return nil, err
		}
		includePath := filepath.Join(config.DefaultVmailDir, domPart, localPart)
		if _, err := execsafe.RunWithEnv(ctx, 10*time.Minute, env, activeResticBin(), "restore", req.GetSnapshotId(), "--include", includePath, "--target", "/"); err != nil {
			return nil, err
		}
		return &agentv1.SyncSecurityRulesAndVerifyResponse{Success: true, Message: "Restored mailbox Maildir for " + parsed.Address}, nil

	case "collect_extended_posture":
		rep := CollectExtendedPostureChecks(ctx)
		raw, _ := json.Marshal(rep)
		return &agentv1.SyncSecurityRulesAndVerifyResponse{Success: true, Message: "Extended posture checks completed", JsonDetail: string(raw)}, nil

	default:
		return nil, fmt.Errorf("unsupported security rule action %q", req.GetAction())
	}
}

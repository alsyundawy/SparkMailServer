/*
 * postfix_driver.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"fmt"
	"net/mail"
	"os"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

const (
	postfixTransportFile = "/etc/postfix/transport"
	postfixTLSPolicyFile = "/etc/postfix/tls_policy"
	postfixSenderBCCFile = "/etc/postfix/sender_bcc"
	postfixRecipBCCFile  = "/etc/postfix/recipient_bcc"
	postfixMainCF        = "/etc/postfix/main.cf"
)

// SyncTransportMaps atomically renders Postfix transport_maps + DANE/verify tls_policy and reloads cleanly.
func SyncTransportMaps(ctx context.Context, entries []*agentv1.TransportMapEntry, defaultSmarthost string, skipExternalReload bool) error {
	var transBuf strings.Builder
	var tlsBuf strings.Builder
	transBuf.WriteString("# Managed by SparkMailServer\n")
	tlsBuf.WriteString("# Managed by SparkMailServer\n")

	for _, e := range entries {
		pat := strings.TrimSpace(strings.ToLower(e.GetDomainPattern()))
		nexthop := strings.TrimSpace(e.GetNexthop())
		if pat == "" || nexthop == "" || strings.ContainsAny(pat+nexthop, "\r\n\x00") {
			return fmt.Errorf("invalid transport map entry %q -> %q", pat, nexthop)
		}
		if e.GetBackupMx() {
			fmt.Fprintf(&transBuf, "%s\tsmtp:[%s]\n", pat, strings.Trim(nexthop, "[]"))
		} else {
			fmt.Fprintf(&transBuf, "%s\t%s\n", pat, nexthop)
		}
		tlsPol := strings.ToLower(strings.TrimSpace(e.GetTlsPolicy()))
		switch tlsPol {
		case "may", "encrypt", "verify", "dane", "dane-only", "secure":
			fmt.Fprintf(&tlsBuf, "%s\t%s\n", pat, tlsPol)
		case "":
		default:
			return fmt.Errorf("unsupported tls_policy %q", e.GetTlsPolicy())
		}
	}

	if err := WriteAtomic(postfixTransportFile, transBuf.String(), 0644); err != nil {
		return err
	}
	if err := WriteAtomic(postfixTLSPolicyFile, tlsBuf.String(), 0644); err != nil {
		return err
	}

	if sm := strings.TrimSpace(defaultSmarthost); sm != "" {
		if strings.ContainsAny(sm, "\r\n\x00;&|$`") {
			return fmt.Errorf("invalid smarthost %q", defaultSmarthost)
		}
		if !skipExternalReload {
			postconf := firstAllowedBinary("/opt/sparkmail/postfix/sbin/postconf", "/usr/sbin/postconf")
			_, _ = execsafe.RunDirect(ctx, 10*time.Second, postconf, "-e", "relayhost = "+sm)
		}
	}

	if !skipExternalReload {
		postmap := activePostmapBin()
		if _, err := os.Stat(postmap); err == nil {
			_, _ = execsafe.RunDirect(ctx, 10*time.Second, postmap, postfixTransportFile)
			_, _ = execsafe.RunDirect(ctx, 10*time.Second, postmap, postfixTLSPolicyFile)
		}
		postfix := firstAllowedBinary("/opt/sparkmail/postfix/sbin/postfix", "/usr/sbin/postfix")
		_, _ = execsafe.RunDirect(ctx, 10*time.Second, postfix, actionReload)
	}
	return nil
}

// AliasBCCConfig defines per-alias sender/recipient BCC map paths and reload controls.
type AliasBCCConfig struct {
	SourceEmail        string
	SenderBCC          string
	RecipientBCC       string
	Active             bool
	SenderMapPath      string
	RecipientMapPath   string
	SkipExternalReload bool
}

func validateOptionalMailAddress(addr string) (string, error) {
	trimmed := strings.ToLower(strings.TrimSpace(addr))
	if trimmed == "" {
		return "", nil
	}
	parsed, err := mail.ParseAddress(trimmed)
	if err != nil {
		return "", err
	}
	return strings.ToLower(parsed.Address), nil
}

func reconcileBCCMapFile(ctx context.Context, mapPath, srcEmail, target string, active, skipReload bool) error {
	return withMapFileLock(mapPath, func() error {
		existing, err := readExistingMapFailClosed(mapPath)
		if err != nil {
			return err
		}
		var kept []string
		for line := range strings.SplitSeq(existing, "\n") {
			tr := strings.TrimSpace(line)
			if tr == "" {
				continue
			}
			fields := strings.Fields(tr)
			if len(fields) > 0 && strings.EqualFold(fields[0], srcEmail) {
				continue
			}
			kept = append(kept, line)
		}
		if active && target != "" {
			kept = append(kept, srcEmail+"\t"+target)
		}
		out := ""
		if len(kept) > 0 {
			out = strings.Join(kept, "\n") + "\n"
		}
		if err := WriteAtomic(mapPath, out, 0644); err != nil {
			return err
		}
		if !skipReload {
			postmap := activePostmapBin()
			if _, sErr := os.Stat(postmap); sErr == nil {
				_, _ = execsafe.RunDirect(ctx, 10*time.Second, postmap, mapPath)
			}
		}
		return nil
	})
}

// SyncAliasBCCMaps atomically updates Postfix sender_bcc / recipient_bcc maps cleanly with fail-closed reads.
func SyncAliasBCCMaps(ctx context.Context, cfg AliasBCCConfig) error {
	src := strings.ToLower(strings.TrimSpace(cfg.SourceEmail))
	sBCC, err := validateOptionalMailAddress(cfg.SenderBCC)
	if err != nil {
		return fmt.Errorf("invalid sender_bcc %q: %w", cfg.SenderBCC, err)
	}
	rBCC, err := validateOptionalMailAddress(cfg.RecipientBCC)
	if err != nil {
		return fmt.Errorf("invalid recipient_bcc %q: %w", cfg.RecipientBCC, err)
	}
	if err := reconcileBCCMapFile(ctx, cfg.SenderMapPath, src, sBCC, cfg.Active, cfg.SkipExternalReload); err != nil {
		return err
	}
	return reconcileBCCMapFile(ctx, cfg.RecipientMapPath, src, rBCC, cfg.Active, cfg.SkipExternalReload)
}

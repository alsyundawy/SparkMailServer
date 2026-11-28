/*
 * dkim_rollover.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

// StageDKIMSelectorKeys generates RSA-2048 + Ed25519 keys for stagedSelector alongside the active selector cleanly (ZPG-DKIM-01).
func StageDKIMSelectorKeys(ctx context.Context, paths MailMapPaths, domainName, stagedSelector string) (*ProvisionMailDomainResult, error) {
	if err := ValidateDomain(domainName); err != nil {
		return nil, err
	}
	sel := strings.TrimSpace(stagedSelector)
	if sel == "" || !dkimSelectorRegex.MatchString(sel) {
		return nil, fmt.Errorf("invalid staged DKIM selector %q", stagedSelector)
	}
	if err := os.MkdirAll(paths.DKIMKeyDir, 0750); err != nil {
		return nil, err
	}
	dom := strings.ToLower(strings.TrimSpace(domainName))
	rsaKeyFile := filepath.Join(paths.DKIMKeyDir, fmt.Sprintf("%s.%s.rsa.key", dom, sel))
	edKeyFile := filepath.Join(paths.DKIMKeyDir, fmt.Sprintf("%s.%s.ed25519.key", dom, sel))

	var rsaRec, edRec string
	if !paths.SkipExternalReload {
		var err error
		rsaRec, edRec, err = generateRspamadmDKIMPair(ctx, dom, sel, rsaKeyFile, edKeyFile)
		if err != nil {
			return nil, err
		}
	}
	if rsaRec == "" || edRec == "" {
		var genErr error
		rsaRec, edRec, genErr = generateNativeDKIMKeypairs(rsaKeyFile, edKeyFile)
		if genErr != nil {
			return nil, genErr
		}
	}
	_ = os.Chmod(rsaKeyFile, 0640) // #nosec G302 -- _rspamd group read required
	_ = os.Chmod(edKeyFile, 0640)  // #nosec G302 -- _rspamd group read required
	ensureGroupReadablePerm(rsaKeyFile, "_rspamd")
	ensureGroupReadablePerm(edKeyFile, "_rspamd")
	return &ProvisionMailDomainResult{DKIMRSADNS: rsaRec, DKIMEd25519DNS: edRec}, nil
}

// SyncRspamdDKIMSelectorMap renders deterministic per-domain DKIM selector map & dkim_signing.conf for zero-downtime rollover.
func SyncRspamdDKIMSelectorMap(ctx context.Context, localDir, keyDir string, domainSelectors map[string]string, skipReload bool) error {
	if strings.TrimSpace(localDir) == "" {
		localDir = "/etc/rspamd/local.d"
	}
	if strings.TrimSpace(keyDir) == "" {
		keyDir = "/var/lib/rspamd/dkim"
	}
	domains := make([]string, 0, len(domainSelectors))
	for d := range domainSelectors {
		if ValidateDomain(d) == nil {
			domains = append(domains, strings.ToLower(strings.TrimSpace(d)))
		}
	}
	sort.Strings(domains)

	var mapBuf strings.Builder
	mapBuf.WriteString("# Managed by SparkMailServer — Dual-Selector DKIM Map\n")
	for _, d := range domains {
		sel := strings.TrimSpace(domainSelectors[d])
		if sel == "" || !dkimSelectorRegex.MatchString(sel) {
			sel = "default"
		}
		fmt.Fprintf(&mapBuf, "%s %s\n", d, sel)
	}

	mapsDir := filepath.Join(filepath.Dir(localDir), "maps.d")
	selMapPath := filepath.Join(mapsDir, "dkim_selectors.map")
	if err := WriteAtomic(selMapPath, mapBuf.String(), 0644); err != nil {
		return err
	}

	conf := fmt.Sprintf(`# Managed by SparkMailServer — Zero-Downtime DKIM Signing
enabled = true;
path = "%s/$domain.$selector.rsa.key";
selector_map = "%s";
fallback_selector = "default";
use_esld = true;
allow_envfrom_empty = true;
allow_hdrfrom_mismatch = false;
allow_username_mismatch = false;
`, keyDir, selMapPath)

	if err := WriteAtomic(filepath.Join(localDir, "dkim_signing.conf"), conf, 0644); err != nil {
		return err
	}
	if !skipReload {
		if _, err := execsafe.RunDirect(ctx, 10*time.Second, activeRspamadmBin(), "configtest"); err != nil {
			return fmt.Errorf("rspamadm configtest failed after DKIM selector sync: %w", err)
		}
		_ = reloadPreferredServiceUnit(ctx, "sparkmail-antispam", "rspamd")
	}
	return nil
}

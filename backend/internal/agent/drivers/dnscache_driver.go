/*
 * dnscache_driver.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/netfetch"
)

const defaultUnboundLocalDir = "/etc/sparkmail/unbound/local.d"

func firstAllowedBinary(candidates ...string) string {
	for _, c := range candidates {
		if !execsafe.IsBinaryAllowlisted(c) {
			continue
		}
		if _, err := os.Stat(c); err == nil {
			return c
		}
	}
	for _, c := range candidates {
		if execsafe.IsBinaryAllowlisted(c) {
			return c
		}
	}
	if len(candidates) > 0 {
		return candidates[0]
	}
	return ""
}

func ensureFQDN(name string) string {
	clean := strings.TrimSpace(strings.ToLower(name))
	if !strings.HasSuffix(clean, ".") {
		return clean + "."
	}
	return clean
}

func sanitizeUnboundToken(v string) string {
	return strings.Map(func(r rune) rune {
		if r == '\r' || r == '\n' || r == 0 || r == '#' {
			return -1
		}
		return r
	}, strings.TrimSpace(v))
}

// RenderUnboundConfig builds a hardened sparkmail-dnscache (Unbound >= 1.26.2) validating resolver configuration.
func RenderUnboundConfig(listenAddrs, forwardAddrs []string) string {
	if len(listenAddrs) == 0 {
		listenAddrs = []string{"127.0.0.1", "::1"}
	}
	var b strings.Builder
	b.WriteString("# Managed by SparkMailServer sparkmail-dnscache (Unbound >= 1.26.2)\n")
	b.WriteString("server:\n")
	b.WriteString("  verbosity: 1\n")
	for _, addr := range listenAddrs {
		if clean := sanitizeUnboundToken(addr); clean != "" {
			fmt.Fprintf(&b, "  interface: %s\n", clean)
		}
	}
	b.WriteString("  port: 53\n")
	b.WriteString("  do-ip4: yes\n")
	b.WriteString("  do-ip6: yes\n")
	b.WriteString("  do-udp: yes\n")
	b.WriteString("  do-tcp: yes\n")
	b.WriteString("  access-control: 127.0.0.0/8 allow\n")
	b.WriteString("  access-control: ::1/128 allow\n")
	b.WriteString("  hide-identity: yes\n")
	b.WriteString("  hide-version: yes\n")
	b.WriteString("  harden-glue: yes\n")
	b.WriteString("  harden-dnssec-stripped: yes\n")
	b.WriteString("  harden-referral-path: yes\n")
	b.WriteString("  qname-minimisation: yes\n")
	b.WriteString("  use-caps-for-id: no\n")
	b.WriteString("  auto-trust-anchor-file: \"/var/lib/unbound/root.key\"\n")
	b.WriteString("  prefetch: yes\n")
	b.WriteString("  prefetch-key: yes\n")
	b.WriteString("  msg-cache-size: 64m\n")
	b.WriteString("  rrset-cache-size: 128m\n")
	b.WriteString("  cache-min-ttl: 60\n")
	b.WriteString("  cache-max-ttl: 86400\n")
	b.WriteString("  username: \"unbound\"\n")
	b.WriteString("  chroot: \"\"\n")
	b.WriteString("  directory: \"/etc/sparkmail/unbound\"\n")
	b.WriteString("  pidfile: \"/run/sparkmail-dnscache/unbound.pid\"\n\n")
	b.WriteString("remote-control:\n")
	b.WriteString("  control-enable: yes\n")
	b.WriteString("  control-interface: 127.0.0.1\n")
	b.WriteString("  control-port: 8953\n")
	b.WriteString("  control-use-cert: no\n\n")
	b.WriteString("include-toplevel: \"/etc/sparkmail/unbound/local.d/*.conf\"\n")

	if len(forwardAddrs) > 0 {
		b.WriteString("\nforward-zone:\n  name: \".\"\n")
		for _, fwd := range forwardAddrs {
			if clean := sanitizeUnboundToken(fwd); clean != "" {
				fmt.Fprintf(&b, "  forward-addr: %s\n", clean)
			}
		}
	}
	return b.String()
}

// BuildUnboundLocalData converts normalized DNS records into safe Unbound local-data overrides.
func BuildUnboundLocalData(zoneName string, records []*agentv1.DNSRecord) ([]string, error) {
	if err := ValidateDomain(zoneName); err != nil {
		return nil, err
	}
	lines := make([]string, 0, len(records)+1)
	lines = append(lines, fmt.Sprintf("  local-zone: %q transparent", ensureFQDN(zoneName)))
	for _, r := range records {
		rtype := strings.ToUpper(strings.TrimSpace(r.GetType()))
		if rtype == "" {
			continue
		}
		fqdn := ensureFQDN(sanitizeUnboundToken(r.GetName()))
		ttl := r.GetTtl()
		if ttl == 0 {
			ttl = 300
		}
		content := sanitizeUnboundToken(r.GetContent())
		if content == "" {
			continue
		}
		switch rtype {
		case "MX":
			prio := r.GetPriority()
			if prio == 0 {
				prio = 10
			}
			content = fmt.Sprintf("%d %s", prio, ensureFQDN(content))
		case "TXT":
			escaped := strings.ReplaceAll(strings.Trim(content, `"`), `"`, `\"`)
			content = `"` + escaped + `"`
		}
		lines = append(lines, fmt.Sprintf("  local-data: '%s %d IN %s %s'", fqdn, ttl, rtype, content))
	}
	return lines, nil
}

// SyncDNSZone writes local Unbound zone overrides, validates via unbound-checkconf, and flushes sparkmail-dnscache.
func SyncDNSZone(ctx context.Context, zoneName string, records []*agentv1.DNSRecord, enableDNSSEC bool) error {
	localLines, err := BuildUnboundLocalData(zoneName, records)
	if err != nil {
		return err
	}
	dom := strings.ToLower(strings.TrimSpace(zoneName))
	var b strings.Builder
	fmt.Fprintf(&b, "# SparkMailServer sparkmail-dnscache zone overrides for %s (dnssec=%t)\nserver:\n", dom, enableDNSSEC)
	for _, line := range localLines {
		b.WriteString(line)
		b.WriteByte('\n')
	}

	targetFile := filepath.Join(defaultUnboundLocalDir, dom+".conf")
	prev, readErr := os.ReadFile(filepath.Clean(targetFile)) // #nosec G304 -- validated domain in fixed local dir
	if err := WriteAtomic(targetFile, b.String(), 0644); err != nil {
		return err
	}
	if err := DefaultConfigValidator(ctx, "unbound", ""); err != nil {
		if readErr == nil {
			_ = WriteAtomic(targetFile, string(prev), 0644)
		}
		return fmt.Errorf("unbound-checkconf failed cleanly: %w", err)
	}
	ctlBin := firstAllowedBinary("/opt/sparkmail/unbound/sbin/unbound-control", "/usr/sbin/unbound-control")
	_, _ = execsafe.RunDirect(ctx, 10*time.Second, ctlBin, "flush_zone", ensureFQDN(dom))
	return reloadPreferredServiceUnit(ctx, "sparkmail-dnscache", "unbound")
}

// SyncDNSZoneToCluster pushes DNS zone manifests to registered external cluster nodes over SSRF-checked HTTPS webhooks.
func SyncDNSZoneToCluster(ctx context.Context, zoneName string, nodes []*agentv1.DNSClusterNodeTarget) error {
	if err := ValidateDomain(zoneName); err != nil {
		return err
	}
	client := netfetch.NewSSRFSafeClient(10 * time.Second)
	payload, err := json.Marshal(map[string]string{
		"zone_name": ensureFQDN(zoneName),
		"resolver":  "sparkmail-dnscache",
	})
	if err != nil {
		return err
	}
	for _, node := range nodes {
		endpoint := strings.TrimSpace(node.GetApiEndpoint())
		if endpoint == "" {
			continue
		}
		if _, err := netfetch.ValidatePublicURL(ctx, endpoint); err != nil {
			return err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPut,
			strings.TrimRight(endpoint, "/")+"/api/v1/zones/"+url.PathEscape(ensureFQDN(zoneName)),
			bytes.NewReader(payload))
		if err != nil {
			return err
		}
		req.Header.Set("Content-Type", "application/json")
		if tok := strings.TrimSpace(node.GetApiToken()); tok != "" {
			req.Header.Set("Authorization", "Bearer "+tok)
		}
		resp, err := client.Do(req) // #nosec G704 -- SSRF-checked HTTPS endpoint via netfetch.NewSSRFSafeClient
		if err != nil {
			return err
		}
		if resp.StatusCode >= 300 {
			errBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
			_ = resp.Body.Close()
			return fmt.Errorf("cluster sync HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(errBytes)))
		}
		_ = resp.Body.Close()
	}
	return nil
}

func probeDNSNodeStatus(ctx context.Context, client *http.Client, node *agentv1.DNSClusterNodeTarget) *agentv1.DNSClusterNodeStatus {
	st := &agentv1.DNSClusterNodeStatus{
		Hostname:     node.GetHostname(),
		Role:         node.GetRole(),
		Status:       "degraded",
		LastSeenUnix: time.Now().UTC().Unix(),
	}
	if _, err := netfetch.ValidatePublicURL(ctx, node.GetApiEndpoint()); err != nil {
		return st
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(node.GetApiEndpoint(), "/")+"/healthz", nil)
	if err != nil {
		return st
	}
	if tok := strings.TrimSpace(node.GetApiToken()); tok != "" {
		req.Header.Set("Authorization", "Bearer "+tok)
	}
	resp, err := client.Do(req) // #nosec G704 -- SSRF-checked URL via netfetch
	if err != nil {
		return st
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 300 {
		st.Status = "healthy"
	}
	return st
}

// ProbeDNSClusterStatus reports health across registered secondary DNS nodes.
func ProbeDNSClusterStatus(ctx context.Context, nodes []*agentv1.DNSClusterNodeTarget) []*agentv1.DNSClusterNodeStatus {
	client := netfetch.NewSSRFSafeClient(5 * time.Second)
	statuses := make([]*agentv1.DNSClusterNodeStatus, 0, len(nodes))
	for _, node := range nodes {
		statuses = append(statuses, probeDNSNodeStatus(ctx, client, node))
	}
	return statuses
}

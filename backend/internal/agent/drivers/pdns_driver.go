/*
 * pdns_driver.go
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
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/netfetch"
)

const defaultPDNSLoopbackAPI = "http://127.0.0.1:8081/api/v1/servers/localhost/zones"

func resolvePDNSAPIKey() string {
	if k := strings.TrimSpace(os.Getenv("PDNS_API_KEY")); k != "" {
		return k
	}
	if raw, err := os.ReadFile("/etc/sparkmail/pdns-api.key"); err == nil {
		return strings.TrimSpace(string(raw))
	}
	return ""
}

type pdnsRRSetPatch struct {
	RRSets []pdnsRRSet `json:"rrsets"`
}

type pdnsRRSet struct {
	Name       string       `json:"name"`
	Type       string       `json:"type"`
	TTL        uint32       `json:"ttl"`
	ChangeType string       `json:"changetype"`
	Records    []pdnsRecord `json:"records"`
}

type pdnsRecord struct {
	Content  string `json:"content"`
	Disabled bool   `json:"disabled"`
}

func ensureFQDN(name string) string {
	clean := strings.TrimSpace(strings.ToLower(name))
	if !strings.HasSuffix(clean, ".") {
		return clean + "."
	}
	return clean
}

// BuildPDNSZonePatch constructs a valid PowerDNS 5.1.7+ RRset JSON PATCH payload from normalized records.
func BuildPDNSZonePatch(zoneName string, records []*agentv1.DNSRecord) (pdnsRRSetPatch, error) {
	if err := ValidateDomain(zoneName); err != nil {
		return pdnsRRSetPatch{}, err
	}
	grouped := make(map[string]*pdnsRRSet)
	var order []string
	for _, r := range records {
		rtype := strings.ToUpper(strings.TrimSpace(r.GetType()))
		if rtype == "" {
			continue
		}
		fqdn := ensureFQDN(r.GetName())
		ttl := r.GetTtl()
		if ttl == 0 {
			ttl = 300
		}
		content := strings.TrimSpace(r.GetContent())
		if rtype == "MX" && r.GetPriority() > 0 && !strings.HasPrefix(content, fmt.Sprintf("%d ", r.GetPriority())) {
			content = fmt.Sprintf("%d %s", r.GetPriority(), ensureFQDN(content))
		}
		if rtype == "TXT" && !strings.HasPrefix(content, `"`) {
			content = `"` + strings.ReplaceAll(content, `"`, `\"`) + `"`
		}

		key := fqdn + "|" + rtype
		if existing, ok := grouped[key]; ok {
			existing.Records = append(existing.Records, pdnsRecord{Content: content})
		} else {
			grouped[key] = &pdnsRRSet{
				Name:       fqdn,
				Type:       rtype,
				TTL:        ttl,
				ChangeType: "REPLACE",
				Records:    []pdnsRecord{{Content: content}},
			}
			order = append(order, key)
		}
	}

	patch := pdnsRRSetPatch{RRSets: make([]pdnsRRSet, 0, len(order))}
	for _, k := range order {
		patch.RRSets = append(patch.RRSets, *grouped[k])
	}
	return patch, nil
}

// SyncDNSZone synchronizes authoritative RRsets and optionally signs the zone with ECDSA256 DNSSEC via pdnsutil.
func SyncDNSZone(ctx context.Context, zoneName string, records []*agentv1.DNSRecord, enableDNSSEC bool) error {
	patch, err := BuildPDNSZonePatch(zoneName, records)
	if err != nil {
		return err
	}
	body, err := json.Marshal(patch)
	if err != nil {
		return err
	}

	target := defaultPDNSLoopbackAPI + "/" + url.PathEscape(ensureFQDN(zoneName))
	req, err := http.NewRequestWithContext(ctx, http.MethodPatch, target, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if key := resolvePDNSAPIKey(); key != "" {
		req.Header.Set("X-API-Key", key)
	}

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req) // #nosec G704 -- fixed loopback PowerDNS REST endpoint
	if err != nil {
		return fmt.Errorf("powerdns loopback PATCH failed: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 {
		errBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("powerdns returned status %d: %s", resp.StatusCode, strings.TrimSpace(string(errBytes)))
	}

	if enableDNSSEC {
		_, _ = execsafe.RunDirect(ctx, 10*time.Second, "/usr/bin/pdnsutil", "secure-zone", strings.ToLower(strings.TrimSpace(zoneName)))
		_, _ = execsafe.RunDirect(ctx, 10*time.Second, "/usr/bin/pdnsutil", "rectify-zone", strings.ToLower(strings.TrimSpace(zoneName)))
	}
	return nil
}

// SyncDNSZoneToCluster dispatches AXFR notify / REST push to secondary DNS cluster nodes over SSRF-validated HTTPS.
func SyncDNSZoneToCluster(ctx context.Context, zoneName string, nodes []*agentv1.DNSClusterNodeTarget) error {
	if err := ValidateDomain(zoneName); err != nil {
		return err
	}
	client := netfetch.NewSSRFSafeClient(10 * time.Second)
	for _, node := range nodes {
		endpoint := strings.TrimSpace(node.GetApiEndpoint())
		if endpoint == "" {
			continue
		}
		if _, err := netfetch.ValidatePublicURL(ctx, endpoint); err != nil {
			return err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPut,
			strings.TrimRight(endpoint, "/")+"/api/v1/servers/localhost/zones/"+url.PathEscape(ensureFQDN(zoneName))+"/axfr-retrieve",
			nil)
		if err != nil {
			return err
		}
		if tok := strings.TrimSpace(node.GetApiToken()); tok != "" {
			req.Header.Set("X-API-Key", tok)
		}
		resp, err := client.Do(req) // #nosec G704 -- SSRF-checked HTTPS endpoint via netfetch.NewSSRFSafeClient
		if err != nil {
			return err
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
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(node.GetApiEndpoint(), "/")+"/api/v1/servers/localhost", nil)
	if err != nil {
		return st
	}
	if tok := node.GetApiToken(); tok != "" {
		req.Header.Set("X-API-Key", tok)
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

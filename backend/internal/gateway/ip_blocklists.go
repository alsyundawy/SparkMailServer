/*
 * ip_blocklists.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"context"
	"fmt"
	"net/http"
	"net/netip"
	"sync"
	"time"

	"mail-hostname/backend/internal/agent/netfetch"
	"mail-hostname/backend/internal/threatintel"
)

// IPBlocklistFeedSyncResult records per-feed fetch and parse outcomes for incoming IP blocklists.
type IPBlocklistFeedSyncResult struct {
	FeedID  string `json:"feed_id"`
	Name    string `json:"name"`
	Entries int    `json:"entries"`
	Status  string `json:"status"`
	Error   string `json:"error,omitempty"`
}

// IPBlocklistConfig persists admin preferences and runtime stats for incoming Firewall/WAF IP blocklists.
type IPBlocklistConfig struct {
	Enabled         bool                        `json:"enabled"`
	ApplyFirewall   bool                        `json:"apply_firewall"`
	ApplyWAF        bool                        `json:"apply_waf"`
	EnabledFeeds    []string                    `json:"enabled_feeds"`
	AutoSyncHours   int                         `json:"auto_sync_hours"`
	TotalIPv4       int                         `json:"total_ipv4"`
	TotalIPv6       int                         `json:"total_ipv6"`
	TotalCoalesced  int                         `json:"total_coalesced"`
	LastSyncedAt    *time.Time                  `json:"last_synced_at,omitempty"`
	LastError       string                      `json:"last_error"`
	FeedResults     []IPBlocklistFeedSyncResult `json:"feed_results"`
	CachedIPv4CIDRs []string                    `json:"-"`
	CachedIPv6CIDRs []string                    `json:"-"`
}

// DefaultIPBlocklistConfig returns defaults with all 10 curated incoming IP blocklist feeds selectable.
func DefaultIPBlocklistConfig() IPBlocklistConfig {
	ids := make([]string, 0, len(threatintel.CatalogIPBlocklists10))
	for _, spec := range threatintel.CatalogIPBlocklists10 {
		if spec.DefaultOn {
			ids = append(ids, spec.ID)
		}
	}
	return IPBlocklistConfig{
		Enabled:       false,
		ApplyFirewall: true,
		ApplyWAF:      true,
		EnabledFeeds:  ids,
		AutoSyncHours: 6,
		FeedResults:   []IPBlocklistFeedSyncResult{},
	}
}

// SanitizeEnabledIPFeeds normalizes, deduplicates, and filters feed IDs strictly to CatalogIPBlocklists10.
func SanitizeEnabledIPFeeds(rawIDs []string) []string {
	clean := make([]string, 0, len(rawIDs))
	seen := make(map[string]struct{}, len(rawIDs))
	for _, raw := range rawIDs {
		spec, ok := threatintel.LookupIPBlocklistSpec(raw)
		if !ok {
			continue
		}
		if _, dup := seen[spec.ID]; !dup {
			seen[spec.ID] = struct{}{}
			clean = append(clean, spec.ID)
		}
	}
	return clean
}

// IPBlocklistService fetches and merges the 10 curated incoming IP blocklists via SSRF-safe HTTP.
type IPBlocklistService struct {
	HTTP  *http.Client
	mu    sync.RWMutex
	cache map[string][]netip.Prefix
}

// NewIPBlocklistService initializes an incoming IP threat-intelligence service with strict SSRF protection.
func NewIPBlocklistService() *IPBlocklistService {
	return &IPBlocklistService{
		HTTP:  netfetch.NewSSRFSafeClientWithAllowedHTTP(25*time.Second, threatintel.AllowedIPBlocklistHTTPURLs()...),
		cache: make(map[string][]netip.Prefix, len(threatintel.CatalogIPBlocklists10)),
	}
}

// FetchAndMergeSelected downloads enabled feeds concurrently, rejects HTML challenge responses,
// retains healthy prior cached entries on transient network errors, and returns coalesced IPv4/IPv6 CIDRs.
func (s *IPBlocklistService) FetchAndMergeSelected(ctx context.Context, feedIDs []string) (ipv4 []string, ipv6 []string, results []IPBlocklistFeedSyncResult, err error) {
	selectedIDs := SanitizeEnabledIPFeeds(feedIDs)
	specs := make([]threatintel.IPBlocklistSpec, 0, len(selectedIDs))
	for _, id := range selectedIDs {
		if spec, ok := threatintel.LookupIPBlocklistSpec(id); ok {
			specs = append(specs, spec)
		}
	}
	if len(specs) == 0 {
		return nil, nil, []IPBlocklistFeedSyncResult{}, nil
	}

	results = make([]IPBlocklistFeedSyncResult, len(specs))
	sem := make(chan struct{}, 5)
	var wg sync.WaitGroup

	for idx, spec := range specs {
		wg.Add(1)
		go func(i int, sp threatintel.IPBlocklistSpec) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			results[i] = s.fetchOneFeed(ctx, sp)
		}(idx, spec)
	}
	wg.Wait()

	var combined []netip.Prefix
	s.mu.RLock()
	for _, sp := range specs {
		if list, ok := s.cache[sp.ID]; ok {
			combined = append(combined, list...)
		}
	}
	s.mu.RUnlock()

	ipv4, ipv6 = threatintel.MergeAndSplitIPPrefixes(combined)
	return ipv4, ipv6, results, nil
}

func (s *IPBlocklistService) fetchOneFeed(ctx context.Context, sp threatintel.IPBlocklistSpec) IPBlocklistFeedSyncResult {
	res := IPBlocklistFeedSyncResult{
		FeedID: sp.ID,
		Name:   sp.Name,
		Status: "ok",
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, sp.URL, nil)
	if err != nil {
		res.Status = "error"
		res.Error = err.Error()
		return res
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; SparkMail-FirewallIntel/1.0)")
	req.Header.Set("Accept", "text/plain,*/*")

	resp, err := s.HTTP.Do(req)
	if err != nil {
		return s.fallbackCachedResult(sp.ID, sp.Name, "retained_previous_on_error", err.Error())
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		return s.fallbackCachedResult(sp.ID, sp.Name, "retained_previous_on_http", fmt.Sprintf("HTTP %d", resp.StatusCode))
	}
	parsed, parseErr := threatintel.ParseIPBlocklistReader(resp.Body, sp.Format, 300000)
	if parseErr != nil {
		return s.fallbackCachedResult(sp.ID, sp.Name, "rejected_challenge", parseErr.Error())
	}
	if len(parsed) == 0 {
		return s.fallbackCachedResult(sp.ID, sp.Name, "retained_zero_guard", "zero valid public IPs/CIDRs parsed")
	}

	s.mu.Lock()
	s.cache[sp.ID] = parsed
	s.mu.Unlock()
	res.Entries = len(parsed)
	return res
}

func (s *IPBlocklistService) fallbackCachedResult(feedID, name, status, errMsg string) IPBlocklistFeedSyncResult {
	s.mu.RLock()
	prev := len(s.cache[feedID])
	s.mu.RUnlock()
	if prev == 0 && status == "retained_previous_on_error" {
		status = "error"
	}
	return IPBlocklistFeedSyncResult{
		FeedID:  feedID,
		Name:    name,
		Entries: prev,
		Status:  status,
		Error:   errMsg,
	}
}

/*
 * threat_intel.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/netfetch"
	"github.com/alsyundawy/SparkMailServer/backend/internal/threatintel"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

// RPZThreatConfig stores persistent Unbound RPZ & 54-feed ThreatIntel configuration and sync telemetry.
type RPZThreatConfig struct {
	ID                string     `json:"id"`
	Enabled           bool       `json:"enabled"`
	RespipEnabled     bool       `json:"respip_enabled"`
	DNSCookiesEnabled bool       `json:"dns_cookies_enabled"`
	AggressiveNSEC    bool       `json:"aggressive_nsec"`
	AutoTuneThreads   bool       `json:"auto_tune_threads"`
	ActiveFeeds       []string   `json:"active_feeds"`
	CustomWhitelist   []string   `json:"custom_whitelist"`
	LastSOASerial     int64      `json:"last_soa_serial"`
	LastRuleCount     int        `json:"last_rule_count"`
	LastSyncedAt      *time.Time `json:"last_synced_at,omitempty"`
	LastError         string     `json:"last_error"`
}

// DefaultRPZThreatConfig returns production-safe defaults with zero-false-positive opt-in malware/phishing feeds.
func DefaultRPZThreatConfig() RPZThreatConfig {
	var defaults []string
	for _, f := range threatintel.Catalog54 {
		if f.DefaultRPZ {
			defaults = append(defaults, f.ID)
		}
	}
	return RPZThreatConfig{
		ID:                "default",
		Enabled:           false,
		RespipEnabled:     true,
		DNSCookiesEnabled: true,
		AggressiveNSEC:    true,
		AutoTuneThreads:   true,
		ActiveFeeds:       defaults,
		CustomWhitelist:   []string{},
	}
}

// LoadRPZThreatConfig reads persisted RPZ & Unbound v2.7.6 hardening preferences cleanly.
func LoadRPZThreatConfig(ctx context.Context, db *store.Store) (RPZThreatConfig, error) {
	cfg := DefaultRPZThreatConfig()
	if db == nil {
		return cfg, nil
	}
	var feedsJSON, allowJSON string
	var lastSynced *time.Time
	err := db.QueryRow(ctx,
		`SELECT id, enabled, respip_enabled, dns_cookies_enabled, aggressive_nsec, auto_tune_threads,
			active_feeds_json, custom_whitelist_json, last_soa_serial, last_rule_count, last_synced_at, last_error
		 FROM dnscache_rpz_settings WHERE id = 'default'`,
	).Scan(
		&cfg.ID, &cfg.Enabled, &cfg.RespipEnabled, &cfg.DNSCookiesEnabled, &cfg.AggressiveNSEC, &cfg.AutoTuneThreads,
		&feedsJSON, &allowJSON, &cfg.LastSOASerial, &cfg.LastRuleCount, &lastSynced, &cfg.LastError,
	)
	if err != nil {
		return cfg, nil
	}
	cfg.LastSyncedAt = lastSynced
	if feedsJSON != "" {
		var f []string
		if json.Unmarshal([]byte(feedsJSON), &f) == nil {
			cfg.ActiveFeeds = f
		}
	}
	if allowJSON != "" {
		var w []string
		if json.Unmarshal([]byte(allowJSON), &w) == nil {
			cfg.CustomWhitelist = w
		}
	}
	return cfg, nil
}

// SaveRPZThreatConfig validates allowlist & feed IDs before atomically persisting to DB.
func SaveRPZThreatConfig(ctx context.Context, db *store.Store, cfg RPZThreatConfig) error {
	if cfg.ID == "" {
		cfg.ID = "default"
	}
	known := make(map[string]struct{}, len(threatintel.Catalog54))
	for _, spec := range threatintel.Catalog54 {
		known[spec.ID] = struct{}{}
	}
	cleanFeeds := make([]string, 0, len(cfg.ActiveFeeds))
	seenFeed := make(map[string]struct{}, len(cfg.ActiveFeeds))
	for _, id := range cfg.ActiveFeeds {
		up := strings.ToUpper(strings.TrimSpace(id))
		if _, ok := known[up]; ok {
			if _, dup := seenFeed[up]; !dup {
				seenFeed[up] = struct{}{}
				cleanFeeds = append(cleanFeeds, up)
			}
		}
	}
	cleanAllow := make([]string, 0, len(cfg.CustomWhitelist))
	for _, raw := range cfg.CustomWhitelist {
		dom, err := threatintel.NormalizeDomainOrURL(raw)
		if err != nil {
			return fmt.Errorf("invalid whitelist domain %q: %w", raw, err)
		}
		cleanAllow = append(cleanAllow, dom)
	}
	cfg.ActiveFeeds = cleanFeeds
	cfg.CustomWhitelist = cleanAllow

	feedsRaw, err := json.Marshal(cleanFeeds)
	if err != nil {
		return err
	}
	allowRaw, err := json.Marshal(cleanAllow)
	if err != nil {
		return err
	}
	_, err = db.Exec(ctx,
		`INSERT INTO dnscache_rpz_settings (
			id, enabled, respip_enabled, dns_cookies_enabled, aggressive_nsec, auto_tune_threads,
			active_feeds_json, custom_whitelist_json, last_soa_serial, last_rule_count, last_synced_at, last_error, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			enabled = excluded.enabled,
			respip_enabled = excluded.respip_enabled,
			dns_cookies_enabled = excluded.dns_cookies_enabled,
			aggressive_nsec = excluded.aggressive_nsec,
			auto_tune_threads = excluded.auto_tune_threads,
			active_feeds_json = excluded.active_feeds_json,
			custom_whitelist_json = excluded.custom_whitelist_json,
			last_soa_serial = excluded.last_soa_serial,
			last_rule_count = excluded.last_rule_count,
			last_synced_at = excluded.last_synced_at,
			last_error = excluded.last_error,
			updated_at = excluded.updated_at`,
		cfg.ID, cfg.Enabled, cfg.RespipEnabled, cfg.DNSCookiesEnabled, cfg.AggressiveNSEC, cfg.AutoTuneThreads,
		string(feedsRaw), string(allowRaw), cfg.LastSOASerial, cfg.LastRuleCount, cfg.LastSyncedAt, cfg.LastError, time.Now().UTC(),
	)
	return err
}

// FeedSyncResult records per-feed download & zero-data-loss outcome.
type FeedSyncResult struct {
	FeedID  string `json:"feed_id"`
	Domains int    `json:"domains"`
	Status  string `json:"status"`
	Error   string `json:"error,omitempty"`
}

// ThreatService provides cached runtime 54-feed domain scanning + SSRF-safe concurrent feed synchronization.
type ThreatService struct {
	Scanner *threatintel.Scanner
	HTTP    *http.Client
}

// NewThreatService builds an initialized ThreatService with an SSRF-safe HTTP client.
func NewThreatService() *ThreatService {
	return &ThreatService{
		Scanner: threatintel.NewScanner(),
		HTTP:    netfetch.NewSSRFSafeClient(20 * time.Second),
	}
}

// SyncSelectedFeeds fetches the chosen feeds concurrently with strict HTML challenge & zero-data-loss guards.
func (ts *ThreatService) SyncSelectedFeeds(ctx context.Context, db *store.Store, activeFeedIDs []string, customWhitelist []string) ([]FeedSyncResult, int, error) {
	// Include global Policy whitelist domains in exact-match protection (RPZ-GEN-04)
	combinedAllow := append([]string(nil), customWhitelist...)
	if db != nil {
		rows, err := db.Query(ctx, `SELECT pattern FROM blacklist_whitelist_entries WHERE list_kind = 'whitelist'`)
		if err == nil {
			for rows.Next() {
				var pat string
				if rows.Scan(&pat) == nil {
					pat = strings.TrimPrefix(strings.TrimSpace(pat), "@")
					if strings.Contains(pat, ".") && !strings.Contains(pat, "@") {
						combinedAllow = append(combinedAllow, pat)
					}
				}
			}
			_ = rows.Close()
		}
	}
	ts.Scanner.SetWhitelist(combinedAllow)

	selected := make(map[string]struct{}, len(activeFeedIDs))
	for _, id := range activeFeedIDs {
		selected[strings.ToUpper(strings.TrimSpace(id))] = struct{}{}
	}
	var toFetch []threatintel.FeedSpec
	for _, spec := range threatintel.Catalog54 {
		if _, ok := selected[spec.ID]; ok {
			toFetch = append(toFetch, spec)
		}
	}
	if len(toFetch) == 0 {
		return nil, 0, fmt.Errorf("no valid threat feeds selected")
	}

	results := make([]FeedSyncResult, len(toFetch))
	sem := make(chan struct{}, 6)
	var wg sync.WaitGroup
	for idx, spec := range toFetch {
		wg.Add(1)
		go func(i int, f threatintel.FeedSpec) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			res := FeedSyncResult{FeedID: f.ID, Status: "ok"}
			req, rErr := http.NewRequestWithContext(ctx, http.MethodGet, f.URL, nil)
			if rErr != nil {
				res.Status = "error"
				res.Error = rErr.Error()
				results[i] = res
				return
			}
			req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; SparkMail-ThreatIntel/1.0)")
			req.Header.Set("Accept", "text/plain,*/*")
			resp, dErr := ts.HTTP.Do(req)
			if dErr != nil {
				res.Status = "retained_previous_on_error"
				res.Error = dErr.Error()
				results[i] = res
				return
			}
			defer func() { _ = resp.Body.Close() }()
			if resp.StatusCode != http.StatusOK {
				res.Status = "retained_previous_on_http"
				res.Error = fmt.Sprintf("HTTP %d", resp.StatusCode)
				results[i] = res
				return
			}
			domains, pErr := threatintel.ParseFeedReader(resp.Body, f.Format, 250000)
			if pErr != nil {
				res.Status = "rejected_challenge"
				res.Error = pErr.Error()
				results[i] = res
				return
			}
			if repErr := ts.Scanner.ReplaceFeed(f.ID, domains); repErr != nil {
				res.Status = "retained_zero_guard"
				res.Error = repErr.Error()
				results[i] = res
				return
			}
			res.Domains = len(domains)
			results[i] = res
		}(idx, spec)
	}
	wg.Wait()
	return results, ts.Scanner.TotalUniqueDomains(), nil
}

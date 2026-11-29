/*
 * config.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package policyd

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"mail-hostname/backend/internal/threatintel"
	"mail-hostname/backend/internal/web/store"
)

// DefaultDNSBLZones defines default DNSBL/RHSBL providers for weighted scoring (policyd-weight).
var DefaultDNSBLZones = []string{
	"zen.spamhaus.org",
	"bl.spamcop.net",
	"b.barracudacentral.org",
	"psbl.surriel.com",
	"dbl.spamhaus.org",
}

// PolicySettings configures sparkmail-policyd (policyd-weight + cbpolicyd + postgrey + Greyfix + mtpolicyd).
type PolicySettings struct {
	ID                 string   `json:"id"`
	Enabled            bool     `json:"enabled"`
	DryRun             bool     `json:"dry_run"`
	DNSBLZones         []string `json:"dnsbl_zones"`
	SpamhausDQSKey     string   `json:"spamhaus_dqs_key"`
	ThreatIntelEnabled bool     `json:"threat_intel_enabled"`
	ThreatIntelPenalty float64  `json:"threat_intel_penalty"`
	PostscreenEnabled  bool     `json:"postscreen_enabled"`
	DeferThreshold     float64  `json:"defer_threshold"`
	RejectThreshold    float64  `json:"reject_threshold"`
	GreylistEnabled    bool     `json:"greylist_enabled"`
	GreylistDelaySec   int      `json:"greylist_delay_sec"`
	GreylistMaxAgeDays int      `json:"greylist_max_age_days"`
	AutoWhitelistHits  int      `json:"auto_whitelist_hits"`
	IPv4PrefixLen      int      `json:"ipv4_prefix_len"`
	IPv6PrefixLen      int      `json:"ipv6_prefix_len"`
	NormalizeVERP      bool     `json:"normalize_verp"`
	BypassSASLAuth     bool     `json:"bypass_sasl_auth"`
	AccountingEnabled  bool     `json:"accounting_enabled"`
	MaxMsgsPerWindow   int      `json:"max_msgs_per_window"`
	MaxBytesPerWindow  int64    `json:"max_bytes_per_window"`
	WindowSeconds      int      `json:"window_seconds"`
}

// AmavisPolicy defines amavisd-new content filter thresholds and scan directives.
type AmavisPolicy struct {
	ID                    string  `json:"id"`
	DomainID              string  `json:"domain_id"`
	Enabled               bool    `json:"enabled"`
	SpamTagLevel          float64 `json:"spam_tag_level"`
	SpamTag2Level         float64 `json:"spam_tag2_level"`
	SpamKillLevel         float64 `json:"spam_kill_level"`
	VirusQuarantine       bool    `json:"virus_quarantine_enabled"`
	BannedFilesQuarantine bool    `json:"banned_files_quarantine"`
	AVScanEnabled         bool    `json:"av_scan_enabled"`
	DKIMVerify            bool    `json:"dkim_verify"`
	MaxLevels             int     `json:"max_levels"`
	MaxFiles              int     `json:"max_files"`
	InetSocketPorts       string  `json:"inet_socket_ports"`
	ReinjectPort          int     `json:"reinject_port"`
}

// DefaultSettings returns production-safe defaults combining all 5 policy modules.
func DefaultSettings() PolicySettings {
	return PolicySettings{
		ID:                 "default",
		Enabled:            true,
		DryRun:             false,
		DNSBLZones:         append([]string(nil), DefaultDNSBLZones...),
		ThreatIntelPenalty: 5.0,
		PostscreenEnabled:  true,
		DeferThreshold:     4.5,
		RejectThreshold:    8.5,
		GreylistEnabled:    true,
		GreylistDelaySec:   300,
		GreylistMaxAgeDays: 35,
		AutoWhitelistHits:  2,
		IPv4PrefixLen:      24,
		IPv6PrefixLen:      64,
		NormalizeVERP:      true,
		BypassSASLAuth:     true,
		AccountingEnabled:  true,
		MaxMsgsPerWindow:   250,
		MaxBytesPerWindow:  262144000,
		WindowSeconds:      3600,
	}
}

// DefaultAmavisPolicy returns loop-free amavisd-new thresholds synced to Postfix + ClamAV.
func DefaultAmavisPolicy() AmavisPolicy {
	return AmavisPolicy{
		ID:                    "default",
		Enabled:               true,
		SpamTagLevel:          2.0,
		SpamTag2Level:         6.2,
		SpamKillLevel:         8.5,
		VirusQuarantine:       true,
		BannedFilesQuarantine: true,
		AVScanEnabled:         true,
		DKIMVerify:            true,
		MaxLevels:             14,
		MaxFiles:              1500,
		InetSocketPorts:       "10024,10027",
		ReinjectPort:          10028,
	}
}

func clampFloat(v, lo, hi, def float64) float64 {
	if v < lo || v > hi {
		return def
	}
	return v
}

func validateIntRange(name string, v, lo, hi int) error {
	if v < lo || v > hi {
		return fmt.Errorf("%s out of range [%d, %d]", name, lo, hi)
	}
	return nil
}

func (s *PolicySettings) applySettingDefaults() {
	s.ThreatIntelPenalty = clampFloat(s.ThreatIntelPenalty, 0, 20, 5.0)
	if s.DeferThreshold <= 0 {
		s.DeferThreshold = 4.5
	}
	if s.WindowSeconds <= 0 {
		s.WindowSeconds = 3600
	}
	if s.MaxMsgsPerWindow <= 0 {
		s.MaxMsgsPerWindow = 250
	}
	if s.MaxBytesPerWindow <= 0 {
		s.MaxBytesPerWindow = 262144000
	}
}

// Validate checks bounds for PolicySettings before persistence.
func (s *PolicySettings) Validate() error {
	if err := threatintel.ValidateDQSKey(s.SpamhausDQSKey); err != nil {
		return err
	}
	s.applySettingDefaults()
	if s.RejectThreshold < s.DeferThreshold {
		return fmt.Errorf("reject_threshold (%.2f) must be >= defer_threshold (%.2f)", s.RejectThreshold, s.DeferThreshold)
	}
	bounds := []struct {
		name   string
		val    int
		lo, hi int
	}{
		{"greylist_delay_sec", s.GreylistDelaySec, 0, 3600},
		{"greylist_max_age_days", s.GreylistMaxAgeDays, 1, 365},
		{"auto_whitelist_hits", s.AutoWhitelistHits, 1, 50},
		{"ipv4_prefix_len", s.IPv4PrefixLen, 8, 32},
		{"ipv6_prefix_len", s.IPv6PrefixLen, 32, 128},
	}
	for _, b := range bounds {
		if err := validateIntRange(b.name, b.val, b.lo, b.hi); err != nil {
			return err
		}
	}
	return nil
}

// LoadSettings fetches persisted sparkmail-policyd settings cleanly, seeding defaults if absent.
func LoadSettings(ctx context.Context, db *store.Store) (PolicySettings, error) {
	cfg := DefaultSettings()
	if db == nil {
		return cfg, nil
	}
	var zonesJSON string
	err := db.QueryRow(ctx,
		`SELECT id, enabled, dry_run, dnsbl_zones_json, spamhaus_dqs_key, threat_intel_enabled,
			threat_intel_penalty, postscreen_enabled, defer_threshold, reject_threshold,
			greylist_enabled, greylist_delay_sec, greylist_max_age_days, auto_whitelist_hits,
			ipv4_prefix_len, ipv6_prefix_len, normalize_verp, bypass_sasl_auth,
			accounting_enabled, max_msgs_per_window, max_bytes_per_window, window_seconds
		 FROM policyd_settings WHERE id = 'default'`,
	).Scan(
		&cfg.ID, &cfg.Enabled, &cfg.DryRun, &zonesJSON, &cfg.SpamhausDQSKey, &cfg.ThreatIntelEnabled,
		&cfg.ThreatIntelPenalty, &cfg.PostscreenEnabled, &cfg.DeferThreshold, &cfg.RejectThreshold,
		&cfg.GreylistEnabled, &cfg.GreylistDelaySec, &cfg.GreylistMaxAgeDays, &cfg.AutoWhitelistHits,
		&cfg.IPv4PrefixLen, &cfg.IPv6PrefixLen, &cfg.NormalizeVERP, &cfg.BypassSASLAuth,
		&cfg.AccountingEnabled, &cfg.MaxMsgsPerWindow, &cfg.MaxBytesPerWindow, &cfg.WindowSeconds,
	)
	if err != nil {
		return DefaultSettings(), nil
	}
	if zonesJSON != "" {
		var zones []string
		if jsonErr := json.Unmarshal([]byte(zonesJSON), &zones); jsonErr == nil {
			cfg.DNSBLZones = zones
		}
	}
	return cfg, nil
}

// SaveSettings persists PolicySettings atomically.
func SaveSettings(ctx context.Context, db *store.Store, cfg PolicySettings) error {
	if err := cfg.Validate(); err != nil {
		return err
	}
	if cfg.ID == "" {
		cfg.ID = "default"
	}
	zonesRaw, err := json.Marshal(cfg.DNSBLZones)
	if err != nil {
		return err
	}
	_, err = db.Exec(ctx,
		`INSERT INTO policyd_settings (
			id, enabled, dry_run, dnsbl_zones_json, spamhaus_dqs_key, threat_intel_enabled,
			threat_intel_penalty, postscreen_enabled, defer_threshold, reject_threshold,
			greylist_enabled, greylist_delay_sec, greylist_max_age_days, auto_whitelist_hits,
			ipv4_prefix_len, ipv6_prefix_len, normalize_verp, bypass_sasl_auth,
			accounting_enabled, max_msgs_per_window, max_bytes_per_window, window_seconds, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			enabled = excluded.enabled,
			dry_run = excluded.dry_run,
			dnsbl_zones_json = excluded.dnsbl_zones_json,
			spamhaus_dqs_key = excluded.spamhaus_dqs_key,
			threat_intel_enabled = excluded.threat_intel_enabled,
			threat_intel_penalty = excluded.threat_intel_penalty,
			postscreen_enabled = excluded.postscreen_enabled,
			defer_threshold = excluded.defer_threshold,
			reject_threshold = excluded.reject_threshold,
			greylist_enabled = excluded.greylist_enabled,
			greylist_delay_sec = excluded.greylist_delay_sec,
			greylist_max_age_days = excluded.greylist_max_age_days,
			auto_whitelist_hits = excluded.auto_whitelist_hits,
			ipv4_prefix_len = excluded.ipv4_prefix_len,
			ipv6_prefix_len = excluded.ipv6_prefix_len,
			normalize_verp = excluded.normalize_verp,
			bypass_sasl_auth = excluded.bypass_sasl_auth,
			accounting_enabled = excluded.accounting_enabled,
			max_msgs_per_window = excluded.max_msgs_per_window,
			max_bytes_per_window = excluded.max_bytes_per_window,
			window_seconds = excluded.window_seconds,
			updated_at = excluded.updated_at`,
		cfg.ID, cfg.Enabled, cfg.DryRun, string(zonesRaw), cfg.SpamhausDQSKey, cfg.ThreatIntelEnabled,
		cfg.ThreatIntelPenalty, cfg.PostscreenEnabled, cfg.DeferThreshold, cfg.RejectThreshold,
		cfg.GreylistEnabled, cfg.GreylistDelaySec, cfg.GreylistMaxAgeDays, cfg.AutoWhitelistHits,
		cfg.IPv4PrefixLen, cfg.IPv6PrefixLen, cfg.NormalizeVERP, cfg.BypassSASLAuth,
		cfg.AccountingEnabled, cfg.MaxMsgsPerWindow, cfg.MaxBytesPerWindow, cfg.WindowSeconds, time.Now().UTC(),
	)
	return err
}

// LoadAmavisPolicy fetches default Amavis content filter configuration from DB.
func LoadAmavisPolicy(ctx context.Context, db *store.Store) (AmavisPolicy, error) {
	pol := DefaultAmavisPolicy()
	if db == nil {
		return pol, nil
	}
	err := db.QueryRow(ctx,
		`SELECT id, enabled, spam_tag_level, spam_tag2_level, spam_kill_level,
			virus_quarantine_enabled, banned_files_quarantine, av_scan_enabled,
			dkim_verify, max_levels, max_files, inet_socket_ports, reinject_port
		 FROM amavis_policies WHERE id = 'default'`,
	).Scan(
		&pol.ID, &pol.Enabled, &pol.SpamTagLevel, &pol.SpamTag2Level, &pol.SpamKillLevel,
		&pol.VirusQuarantine, &pol.BannedFilesQuarantine, &pol.AVScanEnabled,
		&pol.DKIMVerify, &pol.MaxLevels, &pol.MaxFiles, &pol.InetSocketPorts, &pol.ReinjectPort,
	)
	if err != nil {
		return DefaultAmavisPolicy(), nil
	}
	return pol, nil
}

// SaveAmavisPolicy persists amavisd-new settings atomically.
func SaveAmavisPolicy(ctx context.Context, db *store.Store, pol AmavisPolicy) error {
	if pol.ID == "" {
		pol.ID = "default"
	}
	if pol.SpamKillLevel < pol.SpamTag2Level {
		return errors.New("spam_kill_level must be >= spam_tag2_level")
	}
	if pol.MaxLevels < 1 || pol.MaxFiles < 1 {
		return errors.New("max_levels and max_files must be >= 1")
	}
	if pol.InetSocketPorts == "" {
		pol.InetSocketPorts = "10024,10027"
	}
	if pol.ReinjectPort <= 0 {
		pol.ReinjectPort = 10028
	}
	_, err := db.Exec(ctx,
		`INSERT INTO amavis_policies (
			id, enabled, spam_tag_level, spam_tag2_level, spam_kill_level,
			virus_quarantine_enabled, banned_files_quarantine, av_scan_enabled,
			dkim_verify, max_levels, max_files, inet_socket_ports, reinject_port, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			enabled = excluded.enabled,
			spam_tag_level = excluded.spam_tag_level,
			spam_tag2_level = excluded.spam_tag2_level,
			spam_kill_level = excluded.spam_kill_level,
			virus_quarantine_enabled = excluded.virus_quarantine_enabled,
			banned_files_quarantine = excluded.banned_files_quarantine,
			av_scan_enabled = excluded.av_scan_enabled,
			dkim_verify = excluded.dkim_verify,
			max_levels = excluded.max_levels,
			max_files = excluded.max_files,
			inet_socket_ports = excluded.inet_socket_ports,
			reinject_port = excluded.reinject_port,
			updated_at = excluded.updated_at`,
		pol.ID, pol.Enabled, pol.SpamTagLevel, pol.SpamTag2Level, pol.SpamKillLevel,
		pol.VirusQuarantine, pol.BannedFilesQuarantine, pol.AVScanEnabled,
		pol.DKIMVerify, pol.MaxLevels, pol.MaxFiles, pol.InetSocketPorts, pol.ReinjectPort, time.Now().UTC(),
	)
	return err
}

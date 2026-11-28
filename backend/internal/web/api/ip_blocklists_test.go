/*
 * ip_blocklists_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func TestFirewallThreatBlocklistsEndpoints(t *testing.T) {
	srv, _, adminTok, userTok, _ := setupEnterpriseAPIServer(t)
	h := srv.Handler()

	// Stub outgoing HTTP client so sync test runs offline & deterministically without touching Internet
	srv.IPBlocklistSvc.HTTP = &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			u := req.URL.String()
			var body string
			switch {
			case strings.Contains(u, "spamhaus.org/drop/drop.txt"):
				body = "; Spamhaus DROP\n1.10.16.0/20 ; SBL1\n"
			case strings.Contains(u, "spamhaus.org/drop/dropv6.txt"):
				body = "; DROPv6\n2a01:4f8::/32 ; SBL2\n"
			case strings.Contains(u, "ipsum"):
				body = "45.155.205.9\t4\n10.0.0.2\t5\n"
			case strings.Contains(u, "cinsscore.com"):
				body = "185.220.101.4\n"
			default:
				body = "198.20.70.114\n"
			}
			return &http.Response{
				StatusCode: http.StatusOK,
				Body:       io.NopCloser(strings.NewReader(body)),
				Header:     make(http.Header),
			}, nil
		}),
	}

	// Non-admin user denied (403)
	unauth := doJSONReq(t, h, http.MethodGet, "/api/v1/security/firewall/blocklists", userTok, nil)
	if unauth.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-admin user, got %d", unauth.Code)
	}

	// GET returns all 10 curated feeds
	getRes := doJSONReq(t, h, http.MethodGet, "/api/v1/security/firewall/blocklists", adminTok, nil)
	if getRes.Code != http.StatusOK {
		t.Fatalf("expected GET 200, got %d (%s)", getRes.Code, getRes.Body.String())
	}
	var listed struct {
		Catalog []struct {
			ID  string `json:"id"`
			URL string `json:"url"`
		} `json:"catalog"`
	}
	if err := json.Unmarshal(getRes.Body.Bytes(), &listed); err != nil {
		t.Fatal(err)
	}
	if len(listed.Catalog) != 10 {
		t.Fatalf("expected 10 blocklist entries in catalog, got %d", len(listed.Catalog))
	}

	// PUT toggles policy cleanly
	putRes := doJSONReq(t, h, http.MethodPut, "/api/v1/security/firewall/blocklists", adminTok, map[string]any{
		"enabled":         true,
		"apply_firewall":  true,
		"apply_waf":       true,
		"enabled_feeds":   []string{"bdsatib", "blocklist", "bfblocker", "cnisarmy", "feodoc2", "firehol1", "greensnow", "ipsum", "spamhaus", "spamhaus6"},
		"auto_sync_hours": 12,
	})
	if putRes.Code != http.StatusOK {
		t.Fatalf("expected PUT 200, got %d (%s)", putRes.Code, putRes.Body.String())
	}

	// POST sync fetches, coalesces & caches CIDRs cleanly
	syncRes := doJSONReq(t, h, http.MethodPost, "/api/v1/security/firewall/blocklists/sync", adminTok, map[string]any{
		"enabled":        true,
		"apply_firewall": true,
		"apply_waf":      true,
		"enabled_feeds":  []string{"bdsatib", "cnisarmy", "ipsum", "spamhaus", "spamhaus6"},
	})
	if syncRes.Code != http.StatusOK {
		t.Fatalf("expected POST sync 200, got %d (%s)", syncRes.Code, syncRes.Body.String())
	}
	var synced struct {
		OK       bool `json:"ok"`
		Settings struct {
			TotalIPv4      int `json:"total_ipv4"`
			TotalIPv6      int `json:"total_ipv6"`
			TotalCoalesced int `json:"total_coalesced"`
		} `json:"settings"`
	}
	if err := json.Unmarshal(syncRes.Body.Bytes(), &synced); err != nil {
		t.Fatal(err)
	}
	if !synced.OK || synced.Settings.TotalIPv4 != 4 || synced.Settings.TotalIPv6 != 1 || synced.Settings.TotalCoalesced != 5 {
		t.Fatalf("unexpected synced blocklist counts: %+v (%s)", synced, syncRes.Body.String())
	}

	// Verify rehydrate endpoint also succeeds cleanly
	rehReq := httptest.NewRequest(http.MethodPost, "/api/v1/security/firewall/rehydrate", nil)
	rehReq.Header.Set("Authorization", "Bearer "+adminTok)
	rehW := httptest.NewRecorder()
	h.ServeHTTP(rehW, rehReq)
	if rehW.Code != http.StatusOK && rehW.Code != http.StatusServiceUnavailable {
		t.Fatalf("unexpected rehydrate code: %d", rehW.Code)
	}
}

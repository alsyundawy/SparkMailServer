/*
 * weights.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package policyd

import (
	"context"
	"fmt"
	"net"
	"strconv"
	"strings"
	"sync"
	"time"

	"mail-hostname/backend/internal/threatintel"
)

// DNSResolver abstracts DNSBL, PTR, FCrDNS, and MX lookups for Unbound 127.0.0.1:53 and unit tests.
type DNSResolver interface {
	LookupIP(ctx context.Context, host string) ([]string, error)
	LookupAddr(ctx context.Context, ip string) ([]string, error)
	LookupMX(ctx context.Context, domain string) ([]string, error)
}

// UnboundResolver queries SparkMail's local validating Unbound DNSCache cleanly with bounded timeouts.
type UnboundResolver struct {
	resolver *net.Resolver
}

// NewUnboundResolver builds a resolver pinned to SparkMail's loopback Unbound instance.
func NewUnboundResolver(nameserverAddr string) *UnboundResolver {
	if strings.TrimSpace(nameserverAddr) == "" {
		nameserverAddr = "127.0.0.1:53"
	}
	dialer := &net.Dialer{Timeout: 2 * time.Second}
	return &UnboundResolver{
		resolver: &net.Resolver{
			PreferGo: true,
			Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
				return dialer.DialContext(ctx, network, nameserverAddr)
			},
		},
	}
}

func (u *UnboundResolver) LookupIP(ctx context.Context, host string) ([]string, error) {
	ips, err := u.resolver.LookupHost(ctx, host)
	if err != nil {
		return nil, err
	}
	return ips, nil
}

func (u *UnboundResolver) LookupAddr(ctx context.Context, ip string) ([]string, error) {
	return u.resolver.LookupAddr(ctx, ip)
}

func (u *UnboundResolver) LookupMX(ctx context.Context, domain string) ([]string, error) {
	mxs, err := u.resolver.LookupMX(ctx, domain)
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(mxs))
	for _, m := range mxs {
		out = append(out, strings.TrimSuffix(strings.ToLower(m.Host), "."))
	}
	return out, nil
}

type weightCacheEntry struct {
	expires time.Time
	listed  bool
}

type WeightCache struct {
	mu      sync.Mutex
	entries map[string]weightCacheEntry
}

func NewWeightCache() *WeightCache {
	return &WeightCache{entries: make(map[string]weightCacheEntry)}
}

func (c *WeightCache) get(key string) (listed, ok bool) {
	if c == nil {
		return false, false
	}
	now := time.Now().UTC()
	c.mu.Lock()
	defer c.mu.Unlock()
	ent, found := c.entries[key]
	if !found || now.After(ent.expires) {
		delete(c.entries, key)
		return false, false
	}
	return ent.listed, true
}

func (c *WeightCache) set(key string, listed bool, ttl time.Duration) {
	if c == nil {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.entries) >= 4096 {
		now := time.Now().UTC()
		for k, v := range c.entries {
			if now.After(v.expires) {
				delete(c.entries, k)
			}
		}
		if len(c.entries) >= 4096 {
			c.entries = make(map[string]weightCacheEntry)
		}
	}
	c.entries[key] = weightCacheEntry{expires: time.Now().UTC().Add(ttl), listed: listed}
}

// ReverseIPForDNSBL formats IPv4 (reversed octets) or IPv6 (reversed nibbles) for DNSBL lookup.
func ReverseIPForDNSBL(ipStr string) string {
	ip := net.ParseIP(strings.TrimSpace(ipStr))
	if ip == nil {
		return ""
	}
	if v4 := ip.To4(); v4 != nil {
		return fmt.Sprintf("%d.%d.%d.%d", v4[3], v4[2], v4[1], v4[0])
	}
	v6 := ip.To16()
	var parts [32]string
	for i := range 16 {
		b := v6[15-i]
		parts[i*2] = strconv.FormatUint(uint64(b&0x0f), 16)
		parts[i*2+1] = strconv.FormatUint(uint64((b>>4)&0x0f), 16)
	}
	return strings.Join(parts[:], ".")
}

func isIPLiteralOrNumericHELO(helo string) bool {
	h := strings.TrimSpace(strings.Trim(helo, "[]"))
	if h == "" {
		return true
	}
	return net.ParseIP(h) != nil || !strings.Contains(h, ".")
}

func isPrivateOrBogonExternal(ipStr string) bool {
	ip := net.ParseIP(strings.TrimSpace(ipStr))
	if ip == nil {
		return false
	}
	// Pure loopback is allowed internal host submission, whereas RFC1918/unspecified/multicast from unauthenticated external helo scores penalty
	return !ip.IsLoopback() && (ip.IsPrivate() || ip.IsUnspecified() || ip.IsMulticast())
}

func zoneWeightPenalty(zone string) float64 {
	z := strings.ToLower(strings.TrimSpace(zone))
	switch {
	case strings.Contains(z, "zen.spamhaus"), strings.Contains(z, "dbl.spamhaus"), strings.Contains(z, "dq.spamhaus"):
		return 3.5
	case strings.Contains(z, "barracuda"):
		return 3.0
	case strings.Contains(z, "spamcop"):
		return 2.5
	default:
		return 2.0
	}
}

func queryDNSBLCached(ctx context.Context, r DNSResolver, cache *WeightCache, zoneName, qname string) bool {
	if listed, ok := cache.get(qname); ok {
		return listed
	}
	qCtx, cancel := context.WithTimeout(ctx, 1500*time.Millisecond)
	defer cancel()
	ips, err := r.LookupIP(qCtx, qname)
	listed := false
	if err == nil && len(ips) > 0 {
		// Classify return IPs so Spamhaus 127.255.255.* rate-limit/open-resolver errors NEVER punish valid senders.
		listed, _, _, _ = threatintel.ClassifyDNSBLResponseIPs(zoneName, ips)
	}
	cache.set(qname, listed, 120*time.Second)
	return listed
}

func scoreClientPTRAndHELO(helo, clientName, revName string) (float64, string) {
	if clientName == "" || clientName == "unknown" {
		if revName == "" || revName == "unknown" {
			return 1.2, "no_ptr_fcrdns(+1.2)"
		}
		return 0.8, "fcrdns_mismatch(+0.8)"
	}
	if helo != "" && (strings.EqualFold(helo, clientName) || strings.HasSuffix(helo, "."+clientName) || strings.HasSuffix(clientName, "."+helo)) {
		return -1.0, "verified_helo_fcrdns(-1.0)"
	}
	return 0, ""
}

func scoreClientHeuristics(req PolicyRequest, clientIP string) (float64, []string) {
	score := 0.0
	var reasons []string
	helo := strings.ToLower(strings.TrimSpace(req.HeloName))
	revName := strings.ToLower(strings.TrimSpace(req.ReverseClientName))
	clientName := strings.ToLower(strings.TrimSpace(req.ClientName))

	if isIPLiteralOrNumericHELO(helo) {
		score += 2.5
		reasons = append(reasons, "numeric_or_bare_helo(+2.5)")
	}
	if delta, reason := scoreClientPTRAndHELO(helo, clientName, revName); reason != "" {
		score += delta
		reasons = append(reasons, reason)
	}
	if isPrivateOrBogonExternal(clientIP) {
		score += 1.5
		reasons = append(reasons, "non_public_client_ip(+1.5)")
	}
	return score, reasons
}

func lookupSenderDomainHasRecords(ctx context.Context, r DNSResolver, dom string) bool {
	mxCtx, cancel := context.WithTimeout(ctx, 1200*time.Millisecond)
	mxs, mxErr := r.LookupMX(mxCtx, dom)
	cancel()
	if mxErr == nil && len(mxs) > 0 {
		return true
	}
	aCtx, aCancel := context.WithTimeout(ctx, 1200*time.Millisecond)
	aRecs, aErr := r.LookupIP(aCtx, dom)
	aCancel()
	return aErr == nil && len(aRecs) > 0
}

func buildDNSBLQueryName(zone, revIP, senderDom string, hasSenderDom bool) string {
	if strings.Contains(zone, "dbl.") {
		if hasSenderDom && senderDom != "" {
			return senderDom + "." + zone
		}
		return ""
	}
	if revIP != "" {
		return revIP + "." + zone
	}
	return ""
}

// EvaluateWeights executes policyd-weight heuristic + multi-DNSBL scoring cleanly.
func EvaluateWeights(ctx context.Context, req PolicyRequest, cfg PolicySettings, r DNSResolver, cache *WeightCache) (float64, []string) {
	clientIP := strings.TrimSpace(req.ClientAddress)
	score, reasons := scoreClientHeuristics(req, clientIP)
	if r == nil {
		return score, reasons
	}

	var wg sync.WaitGroup
	var mu sync.Mutex
	addScore := func(delta float64, reason string) {
		mu.Lock()
		score += delta
		reasons = append(reasons, reason)
		mu.Unlock()
	}

	_, senderDom, hasSenderDom := strings.Cut(NormalizeEmailAddress(req.Sender), "@")
	if hasSenderDom && senderDom != "" {
		wg.Add(1)
		go func(dom string) {
			defer wg.Done()
			if !lookupSenderDomainHasRecords(ctx, r, dom) {
				addScore(2.0, "bogus_sender_domain_mx(+2.0)")
			}
		}(senderDom)
	}

	revIP := ReverseIPForDNSBL(clientIP)
	for _, z := range cfg.DNSBLZones {
		zone := threatintel.ResolveDNSBLZone(z, cfg.SpamhausDQSKey)
		qname := buildDNSBLQueryName(zone, revIP, senderDom, hasSenderDom)
		if zone == "" || qname == "" {
			continue
		}
		wg.Add(1)
		go func(zoneName, queryName string) {
			defer wg.Done()
			if queryDNSBLCached(ctx, r, cache, zoneName, queryName) {
				pen := zoneWeightPenalty(zoneName)
				addScore(pen, fmt.Sprintf("dnsbl_%s(+%.1f)", zoneName, pen))
			}
		}(strings.ToLower(strings.TrimSpace(z)), qname)
	}
	wg.Wait()
	return score, reasons
}

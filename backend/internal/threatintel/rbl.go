/*
 * rbl.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package threatintel

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
)

// DNSLookup provides minimal DNS lookup primitives pinned to local Unbound in production or mocks in tests.
type DNSLookup interface {
	LookupIP(ctx context.Context, host string) ([]string, error)
}

type unboundDNSLookup struct {
	resolver *net.Resolver
}

// NewUnboundResolver returns a DNSLookup client pinned to the given UDP/TCP DNS resolver (default 127.0.0.1:53).
func NewUnboundResolver(addr string) DNSLookup {
	target := strings.TrimSpace(addr)
	if target == "" {
		target = "127.0.0.1:53"
	}
	return &unboundDNSLookup{
		resolver: &net.Resolver{
			PreferGo: true,
			Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
				d := net.Dialer{Timeout: 1500 * time.Millisecond}
				return d.DialContext(ctx, network, target)
			},
		},
	}
}

func (u *unboundDNSLookup) LookupIP(ctx context.Context, host string) ([]string, error) {
	ips, err := u.resolver.LookupIP(ctx, "ip4", host)
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(ips))
	for _, ip := range ips {
		out = append(out, ip.String())
	}
	return out, nil
}

// DefaultServerRBLZones defines authoritative IPv4/IPv6 IP blocklists checked for mail server reputation.
var DefaultServerRBLZones = []string{
	"zen.spamhaus.org",
	"bl.spamcop.net",
	"b.barracudacentral.org",
	"psbl.surriel.com",
	"cbl.abuseat.org",
	"dnsbl.sorbs.net",
	"ix.dnsbl.manitu.net",
}

var dqsKeyPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

// ValidateDQSKey validates an optional Spamhaus Data Query Service (DQS) token strictly (CWE-20).
func ValidateDQSKey(key string) error {
	trimmed := strings.TrimSpace(key)
	if trimmed == "" {
		return nil
	}
	if !dqsKeyPattern.MatchString(trimmed) {
		return errors.New("invalid spamhaus_dqs_key: expected 8-64 alphanumeric/dash/underscore characters")
	}
	return nil
}

// ResolveDNSBLZone translates public Spamhaus zones to private DQS endpoints when a key is configured.
func ResolveDNSBLZone(zone, dqsKey string) string {
	z := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(zone)), ".")
	key := strings.TrimSpace(dqsKey)
	if z == "" || key == "" || !dqsKeyPattern.MatchString(key) {
		return z
	}
	switch z {
	case "zen.spamhaus.org":
		return key + ".zen.dq.spamhaus.net"
	case "dbl.spamhaus.org":
		return key + ".dbl.dq.spamhaus.net"
	case "sbl.spamhaus.org":
		return key + ".sbl.dq.spamhaus.net"
	case "xbl.spamhaus.org":
		return key + ".xbl.dq.spamhaus.net"
	case "pbl.spamhaus.org":
		return key + ".pbl.dq.spamhaus.net"
	default:
		return z
	}
}

var spamhausZENCodes = map[string]string{
	"127.0.0.2":  "Spamhaus SBL (direct spam source)",
	"127.0.0.3":  "Spamhaus SBL/CSS (snowshoe / low-reputation sender)",
	"127.0.0.4":  "Spamhaus XBL/CBL (compromised host / botnet)",
	"127.0.0.5":  "Spamhaus XBL (exploited proxy / trojan)",
	"127.0.0.6":  "Spamhaus XBL (botnet emitter)",
	"127.0.0.7":  "Spamhaus XBL (abused server)",
	"127.0.0.9":  "Spamhaus SBL/DROP",
	"127.0.0.10": "Spamhaus PBL (ISP policy block)",
	"127.0.0.11": "Spamhaus PBL (policy maintained)",
}

var spamhausDBLCodes = map[string]string{
	"127.0.1.2":   "Spamhaus DBL (spam domain)",
	"127.0.1.4":   "Spamhaus DBL (phishing domain)",
	"127.0.1.5":   "Spamhaus DBL (malware domain)",
	"127.0.1.6":   "Spamhaus DBL (botnet C2 domain)",
	"127.0.1.102": "Spamhaus DBL (abused legit spam)",
	"127.0.1.103": "Spamhaus DBL (abused spammed redirector)",
	"127.0.1.104": "Spamhaus DBL (abused legit phish)",
	"127.0.1.105": "Spamhaus DBL (abused legit malware)",
	"127.0.1.106": "Spamhaus DBL (abused legit botnet C2)",
}

// ClassifyDNSBLIP classifies a single DNSBL 127.x return IP, filtering diagnostic/rate-limit codes (127.255.255.*).
func ClassifyDNSBLIP(zone, ipStr string) (listed bool, isErrorCode bool, detail string) {
	addr, err := netip.ParseAddr(strings.TrimSpace(ipStr))
	if err != nil || !addr.Is4() {
		return false, false, ""
	}
	raw := addr.String()
	octets := addr.As4()
	if octets[0] != 127 {
		return false, false, ""
	}
	if octets[1] == 255 && octets[2] == 255 {
		switch raw {
		case "127.255.255.252":
			return false, true, "DNSBL error 127.255.255.252 (malformed query)"
		case "127.255.255.254":
			return false, true, "DNSBL error 127.255.255.254 (open/public resolver blocked; use local Unbound or DQS key)"
		case "127.255.255.255":
			return false, true, "DNSBL error 127.255.255.255 (query limit exceeded; configure Spamhaus DQS key)"
		default:
			return false, true, "DNSBL diagnostic response (" + raw + ")"
		}
	}
	if desc, ok := spamhausDBLCodes[raw]; ok {
		return true, false, desc + " (" + raw + ")"
	}
	if strings.Contains(strings.ToLower(zone), "spamhaus") {
		if desc, ok := spamhausZENCodes[raw]; ok {
			return true, false, desc + " (" + raw + ")"
		}
	}
	return true, false, "Listed with return code " + raw
}

// ClassifyDNSBLResponseIPs inspects all returned A records for a DNSBL query and distinguishes listings from resolver errors.
func ClassifyDNSBLResponseIPs(zone string, ips []string) (listed bool, isError bool, codes []string, summary string) {
	if len(ips) == 0 {
		return false, false, nil, "clean"
	}
	var listDetails []string
	var errDetails []string
	for _, rawIP := range ips {
		l, e, d := ClassifyDNSBLIP(zone, rawIP)
		if d != "" {
			codes = append(codes, strings.TrimSpace(rawIP))
		}
		if e {
			errDetails = append(errDetails, d)
		} else if l {
			listed = true
			listDetails = append(listDetails, d)
		}
	}
	if listed {
		return true, false, codes, strings.Join(listDetails, "; ")
	}
	if len(errDetails) > 0 {
		return false, true, codes, strings.Join(errDetails, "; ")
	}
	return false, false, codes, "clean"
}

// ReverseIPForRBL converts an IPv4 or IPv6 address into reversed DNSBL query labels.
func ReverseIPForRBL(ipStr string) (string, error) {
	ip := net.ParseIP(strings.TrimSpace(ipStr))
	if ip == nil {
		return "", fmt.Errorf("invalid IP address %q", ipStr)
	}
	if v4 := ip.To4(); v4 != nil {
		return fmt.Sprintf("%d.%d.%d.%d", v4[3], v4[2], v4[1], v4[0]), nil
	}
	v6 := ip.To16()
	if v6 == nil {
		return "", fmt.Errorf("unsupported IP address %q", ipStr)
	}
	const hexDigits = "0123456789abcdef"
	var b strings.Builder
	b.Grow(63)
	for _, v := range slices.Backward(v6) {
		lo := v & 0x0f
		hi := (v >> 4) & 0x0f
		if b.Len() > 0 {
			b.WriteByte('.')
		}
		b.WriteByte(hexDigits[lo])
		b.WriteByte('.')
		b.WriteByte(hexDigits[hi])
	}
	return b.String(), nil
}

func isPublicGlobalIP(addr netip.Addr) bool {
	if !addr.IsValid() || addr.IsLoopback() || addr.IsPrivate() || addr.IsLinkLocalUnicast() || addr.IsLinkLocalMulticast() || addr.IsMulticast() || addr.IsUnspecified() {
		return false
	}
	if addr.Is4() {
		// Reject RFC 6598 CGNAT (100.64.0.0/10)
		cgnat := netip.MustParsePrefix("100.64.0.0/10")
		if cgnat.Contains(addr) {
			return false
		}
	}
	return true
}

// DetectOutboundPublicIP inspects local network interfaces for a public unicast IPv4 (preferred) or IPv6 address.
func DetectOutboundPublicIP() (string, error) {
	ifaces, err := net.Interfaces()
	if err != nil {
		return "", fmt.Errorf("failed enumerating network interfaces: %w", err)
	}
	var v6Fallback string
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, addrErr := iface.Addrs()
		if addrErr != nil {
			continue
		}
		for _, raw := range addrs {
			ipNet, ok := raw.(*net.IPNet)
			if !ok {
				continue
			}
			parsed, parseErr := netip.ParseAddr(ipNet.IP.String())
			if parseErr != nil {
				continue
			}
			if parsed.Is4In6() {
				parsed = parsed.Unmap()
			}
			if !isPublicGlobalIP(parsed) {
				continue
			}
			if parsed.Is4() {
				return parsed.String(), nil
			}
			if v6Fallback == "" {
				v6Fallback = parsed.String()
			}
		}
	}
	if v6Fallback != "" {
		return v6Fallback, nil
	}
	return "", errors.New("no public global unicast IP detected on host interfaces")
}

// RBLZoneResult summarizes a single DNSBL lookup outcome.
type RBLZoneResult struct {
	Provider      string   `json:"provider"`
	EffectiveZone string   `json:"effective_zone"`
	Listed        bool     `json:"listed"`
	IsErrorCode   bool     `json:"is_error_code"`
	ReturnCodes   []string `json:"return_codes,omitempty"`
	Detail        string   `json:"detail"`
	LatencyMS     int64    `json:"latency_ms"`
}

// RBLReport aggregates concurrent multi-provider RBL reputation results for a server IP.
type RBLReport struct {
	ServerIP   string          `json:"server_ip"`
	Clean      bool            `json:"clean"`
	ErrorCount int             `json:"error_count"`
	CheckedAt  time.Time       `json:"checked_at"`
	Results    []RBLZoneResult `json:"results"`
}

// CheckIPAcrossRBLs queries all configured RBL zones concurrently using Unbound and classifies listing vs rate-limit codes.
func CheckIPAcrossRBLs(ctx context.Context, resolver DNSLookup, serverIP, dqsKey string, zones []string) (RBLReport, error) {
	ipStr := strings.TrimSpace(serverIP)
	if ipStr == "" {
		detected, err := DetectOutboundPublicIP()
		if err != nil {
			return RBLReport{}, err
		}
		ipStr = detected
	}
	rev, err := ReverseIPForRBL(ipStr)
	if err != nil {
		return RBLReport{}, err
	}
	if len(zones) == 0 {
		zones = DefaultServerRBLZones
	}
	if resolver == nil {
		resolver = NewUnboundResolver("127.0.0.1:53")
	}

	report := RBLReport{
		ServerIP:  ipStr,
		Clean:     true,
		CheckedAt: time.Now().UTC(),
		Results:   make([]RBLZoneResult, 0, len(zones)),
	}

	var mu sync.Mutex
	var wg sync.WaitGroup
	for _, z := range zones {
		rawZone := strings.ToLower(strings.TrimSpace(z))
		if rawZone == "" || strings.Contains(rawZone, "dbl.") {
			continue
		}
		effZone := ResolveDNSBLZone(rawZone, dqsKey)
		wg.Add(1)
		go func(provider, queryZone string) {
			defer wg.Done()
			started := time.Now()
			qCtx, cancel := context.WithTimeout(ctx, 1800*time.Millisecond)
			ips, lookupErr := resolver.LookupIP(qCtx, rev+"."+queryZone)
			cancel()
			latency := time.Since(started).Milliseconds()

			item := RBLZoneResult{
				Provider:      provider,
				EffectiveZone: queryZone,
				Detail:        "clean",
				LatencyMS:     latency,
			}
			if lookupErr == nil && len(ips) > 0 {
				listed, isErr, codes, summary := ClassifyDNSBLResponseIPs(provider, ips)
				item.Listed = listed
				item.IsErrorCode = isErr
				item.ReturnCodes = codes
				item.Detail = summary
			} else if lookupErr != nil && !isNotFoundDNSError(lookupErr) {
				item.IsErrorCode = true
				item.Detail = "lookup timeout or resolver error: " + lookupErr.Error()
			}

			mu.Lock()
			if item.Listed {
				report.Clean = false
			}
			if item.IsErrorCode {
				report.ErrorCount++
			}
			report.Results = append(report.Results, item)
			mu.Unlock()
		}(rawZone, effZone)
	}
	wg.Wait()

	sort.Slice(report.Results, func(i, j int) bool {
		return report.Results[i].Provider < report.Results[j].Provider
	})
	return report, nil
}

func isNotFoundDNSError(err error) bool {
	if err == nil {
		return false
	}
	var dnsErr *net.DNSError
	if errors.As(err, &dnsErr) && dnsErr.IsNotFound {
		return true
	}
	lower := strings.ToLower(err.Error())
	return strings.Contains(lower, "no such host") || strings.Contains(lower, "nxdomain")
}

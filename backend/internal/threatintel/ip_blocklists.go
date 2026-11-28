/*
 * ip_blocklists.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package threatintel

import (
	"bufio"
	"cmp"
	"errors"
	"fmt"
	"io"
	"net/netip"
	"slices"
	"strings"
)

// IPBlocklistFormat describes the textual line syntax used by an IP/CIDR threat intelligence feed.
type IPBlocklistFormat string

const (
	IPFormatPlain    IPBlocklistFormat = "plain"
	IPFormatSpamhaus IPBlocklistFormat = "spamhaus"
	IPFormatIPsum    IPBlocklistFormat = "ipsum"
)

// IPBlocklistSpec defines metadata and parsing rules for a curated incoming IP/CIDR blocklist.
type IPBlocklistSpec struct {
	ID          string            `json:"id"`
	Name        string            `json:"name"`
	Provider    string            `json:"provider"`
	Description string            `json:"description"`
	URL         string            `json:"url"`
	Homepage    string            `json:"homepage"`
	Format      IPBlocklistFormat `json:"format"`
	DefaultOn   bool              `json:"default_on"`
}

// CatalogIPBlocklists10 enumerates the 10 curated incoming firewall & Coraza WAF IP threat intelligence feeds.
var CatalogIPBlocklists10 = []IPBlocklistSpec{
	{
		ID:          "bdsatib",
		Name:        "Binary Defense Systems Artillery Threat Intelligence Banlist",
		Provider:    "Binary Defense Systems",
		Description: "Real-time attacker honeypot & Artillery threat intelligence banlist.",
		URL:         "https://www.binarydefense.com/banlist.txt",
		Homepage:    "https://www.binarydefense.com/",
		Format:      IPFormatPlain,
		DefaultOn:   true,
	},
	{
		ID:          "blocklist",
		Name:        "Blocklist.de Fail2Ban Reporting (all)",
		Provider:    "blocklist.de",
		Description: "Aggregated Fail2Ban attack IPs reported over the last 48 hours (SSH, mail, HTTP).",
		URL:         "https://lists.blocklist.de/lists/all.txt",
		Homepage:    "https://www.blocklist.de/en/export.html",
		Format:      IPFormatPlain,
		DefaultOn:   true,
	},
	{
		ID:          "bfblocker",
		Name:        "BruteForceBlocker",
		Provider:    "danger.rulez.sk",
		Description: "Hosts attempting repeated SSH/mail brute-force intrusions.",
		URL:         "https://danger.rulez.sk/projects/bruteforceblocker/blist.php",
		Homepage:    "https://danger.rulez.sk/index.php/bruteforceblocker/",
		Format:      IPFormatPlain,
		DefaultOn:   true,
	},
	{
		ID:          "cnisarmy",
		Name:        "CINS Army List",
		Provider:    "Sentinel IPS / CINS Score",
		Description: "CINS Active Threat Intelligence bad guys list with zero-false-positive threshold.",
		URL:         "https://cinsscore.com/list/ci-badguys.txt",
		Homepage:    "https://cinsscore.com/",
		Format:      IPFormatPlain,
		DefaultOn:   true,
	},
	{
		ID:          "feodoc2",
		Name:        "FEODO Tracker: Botnet C2 (Recommended)",
		Provider:    "abuse.ch",
		Description: "Recommended Feodo Tracker active botnet command-and-control (C2) IP blocklist.",
		URL:         "https://feodotracker.abuse.ch/downloads/ipblocklist_recommended.txt",
		Homepage:    "https://feodotracker.abuse.ch/blocklist/",
		Format:      IPFormatPlain,
		DefaultOn:   true,
	},
	{
		ID:          "firehol1",
		Name:        "FireHOL IP List Level 1",
		Provider:    "FireHOL",
		Description: "Minimal false-positive composition of malicious & hijacked IPv4 netblocks (private/bogon ranges stripped).",
		URL:         "https://iplists.firehol.org/files/firehol_level1.netset",
		Homepage:    "https://iplists.firehol.org/",
		Format:      IPFormatPlain,
		DefaultOn:   true,
	},
	{
		ID:          "greensnow",
		Name:        "GreenSnow",
		Provider:    "greensnow.co",
		Description: "Automated honeypot blocklist covering SMTP, SSH, HTTP & scan offenders.",
		URL:         "https://blocklist.greensnow.co/greensnow.txt",
		Homepage:    "https://greensnow.co/",
		Format:      IPFormatPlain,
		DefaultOn:   true,
	},
	{
		ID:          "ipsum",
		Name:        "IPsum",
		Provider:    "stamparm/ipsum",
		Description: "Multi-source threat intelligence feed aggregated at confidence level >= 3.",
		URL:         "https://raw.githubusercontent.com/stamparm/ipsum/master/levels/3.txt",
		Homepage:    "https://github.com/stamparm/ipsum",
		Format:      IPFormatIPsum,
		DefaultOn:   true,
	},
	{
		ID:          "spamhaus",
		Name:        "Spamhaus Don't Route Or Peer List (DROP)",
		Provider:    "Spamhaus",
		Description: "Hijacked & cybercrime-controlled IPv4 netblocks safe to drop completely at perimeter.",
		URL:         "https://www.spamhaus.org/drop/drop.txt",
		Homepage:    "https://www.spamhaus.org/drop/",
		Format:      IPFormatSpamhaus,
		DefaultOn:   true,
	},
	{
		ID:          "spamhaus6",
		Name:        "Spamhaus IPv6 DROP List (DROPv6)",
		Provider:    "Spamhaus",
		Description: "Hijacked & cybercrime-controlled IPv6 netblocks safe to drop at perimeter.",
		URL:         "https://www.spamhaus.org/drop/dropv6.txt",
		Homepage:    "https://www.spamhaus.org/drop/",
		Format:      IPFormatSpamhaus,
		DefaultOn:   true,
	},
}

// AllowedIPBlocklistHTTPURLs returns exact curated non-HTTPS feed URLs permitted across netfetch SSRF rules.
func AllowedIPBlocklistHTTPURLs() []string {
	var urls []string
	for _, spec := range CatalogIPBlocklists10 {
		if strings.HasPrefix(spec.URL, "http://") {
			urls = append(urls, spec.URL)
		}
	}
	return urls
}

// LookupIPBlocklistSpec returns the curated feed definition for a canonical flag ID (case-insensitive).
func LookupIPBlocklistSpec(id string) (IPBlocklistSpec, bool) {
	norm := strings.ToLower(strings.TrimSpace(id))
	for _, spec := range CatalogIPBlocklists10 {
		if spec.ID == norm {
			return spec, true
		}
	}
	return IPBlocklistSpec{}, false
}

var reservedIPv4Prefixes = mustParsePrefixes([]string{
	"0.0.0.0/8",
	"10.0.0.0/8",
	"100.64.0.0/10",
	"127.0.0.0/8",
	"169.254.0.0/16",
	"172.16.0.0/12",
	"192.0.0.0/24",
	"192.0.2.0/24",
	"192.168.0.0/16",
	"198.18.0.0/15",
	"198.51.100.0/24",
	"203.0.113.0/24",
	"224.0.0.0/4",
	"240.0.0.0/4",
})

var reservedIPv6Prefixes = mustParsePrefixes([]string{
	"::/128",
	"::1/128",
	"100::/64",
	"fe80::/10",
	"fc00::/7",
	"ff00::/8",
})

func mustParsePrefixes(raws []string) []netip.Prefix {
	out := make([]netip.Prefix, 0, len(raws))
	for _, r := range raws {
		out = append(out, netip.MustParsePrefix(r))
	}
	return out
}

// IsSafeBlockablePrefix rejects loopback, RFC1918, CGNAT, link-local, multicast, unspecified,
// and overly broad prefixes (e.g. 0.0.0.0/0 or firehol_level1 bogons) to prevent server/proxy self-lockout.
func IsSafeBlockablePrefix(pfx netip.Prefix) bool {
	if !pfx.IsValid() {
		return false
	}
	masked := pfx.Masked()
	addr := masked.Addr().Unmap()
	bits := masked.Bits()
	if addr.Is4() {
		if bits < 8 || bits > 32 {
			return false
		}
		norm := netip.PrefixFrom(addr, bits)
		for _, res := range reservedIPv4Prefixes {
			if norm.Overlaps(res) {
				return false
			}
		}
		return true
	}
	if bits < 16 || bits > 128 {
		return false
	}
	for _, res := range reservedIPv6Prefixes {
		if masked.Overlaps(res) {
			return false
		}
	}
	return true
}

// ParseIPBlocklistLine parses a single line from a curated IP blocklist feed into a canonical public prefix.
func ParseIPBlocklistLine(raw string, format IPBlocklistFormat) (netip.Prefix, bool) {
	line := strings.TrimSpace(raw)
	if line == "" || strings.HasPrefix(line, "#") || strings.HasPrefix(line, ";") || strings.HasPrefix(line, "//") {
		return netip.Prefix{}, false
	}
	if format == IPFormatSpamhaus {
		if idx := strings.IndexByte(line, ';'); idx >= 0 {
			line = strings.TrimSpace(line[:idx])
		}
	} else {
		if idx := strings.IndexAny(line, "#;"); idx >= 0 {
			line = strings.TrimSpace(line[:idx])
		}
	}
	if line == "" {
		return netip.Prefix{}, false
	}
	fields := strings.Fields(line)
	if len(fields) == 0 {
		return netip.Prefix{}, false
	}
	candidate := strings.TrimRight(fields[0], ",;")
	if !strings.Contains(candidate, "/") {
		addr, err := netip.ParseAddr(candidate)
		if err != nil {
			return netip.Prefix{}, false
		}
		addr = addr.Unmap()
		if addr.Is4() {
			pfx := netip.PrefixFrom(addr, 32)
			return pfx, IsSafeBlockablePrefix(pfx)
		}
		pfx := netip.PrefixFrom(addr, 128)
		return pfx, IsSafeBlockablePrefix(pfx)
	}
	pfx, err := netip.ParsePrefix(candidate)
	if err != nil {
		return netip.Prefix{}, false
	}
	masked := pfx.Masked()
	if !IsSafeBlockablePrefix(masked) {
		return netip.Prefix{}, false
	}
	return masked, true
}

// ParseIPBlocklistReader streams and parses a feed body with HTML challenge protection and a hard entry cap.
func ParseIPBlocklistReader(r io.Reader, format IPBlocklistFormat, maxEntries int) ([]netip.Prefix, error) {
	if maxEntries <= 0 {
		maxEntries = 300000
	}
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 0, 64*1024), 512*1024)
	seen := make(map[netip.Prefix]struct{}, 1024)
	linesChecked := 0
	for sc.Scan() {
		raw := sc.Text()
		if linesChecked < 30 && IsHTMLChallengePayload(raw) {
			return nil, errors.New("HTML or Cloudflare challenge payload detected; aborting IP blocklist parse")
		}
		linesChecked++
		pfx, ok := ParseIPBlocklistLine(raw, format)
		if !ok {
			continue
		}
		seen[pfx] = struct{}{}
		if len(seen) >= maxEntries {
			break
		}
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	out := make([]netip.Prefix, 0, len(seen))
	for p := range seen {
		out = append(out, p)
	}
	return out, nil
}

// MergeAndSplitIPPrefixes deduplicates, eliminates sub-prefixes covered by broader CIDRs,
// and returns sorted non-overlapping canonical IPv4 and IPv6 CIDR strings safe for nftables interval sets & Coraza.
func MergeAndSplitIPPrefixes(all []netip.Prefix) (ipv4 []string, ipv6 []string) {
	var v4Raw, v6Raw []netip.Prefix
	for _, p := range all {
		if !IsSafeBlockablePrefix(p) {
			continue
		}
		m := p.Masked()
		addr := m.Addr().Unmap()
		norm := netip.PrefixFrom(addr, m.Bits())
		if addr.Is4() {
			v4Raw = append(v4Raw, norm)
		} else {
			v6Raw = append(v6Raw, norm)
		}
	}

	v4Coalesced := coalescePrefixes(v4Raw)
	v6Coalesced := coalescePrefixes(v6Raw)

	ipv4 = make([]string, len(v4Coalesced))
	for i, p := range v4Coalesced {
		ipv4[i] = p.String()
	}
	ipv6 = make([]string, len(v6Coalesced))
	for i, p := range v6Coalesced {
		ipv6[i] = p.String()
	}
	return ipv4, ipv6
}

func coalescePrefixes(list []netip.Prefix) []netip.Prefix {
	if len(list) == 0 {
		return nil
	}
	// Sort by network start address ascending, then broader (fewer mask bits) first.
	slices.SortFunc(list, func(a, b netip.Prefix) int {
		if c := a.Addr().Compare(b.Addr()); c != 0 {
			return c
		}
		return cmp.Compare(a.Bits(), b.Bits())
	})
	kept := make([]netip.Prefix, 0, len(list))
	for _, cand := range list {
		if len(kept) > 0 && kept[len(kept)-1].Overlaps(cand) {
			// Because list is ordered by start address then shortest prefix length,
			// an overlapping earlier element strictly covers or equals cand.
			continue
		}
		kept = append(kept, cand)
	}
	return kept
}

// ValidateSafeBlocklistCIDRs parses, validates anti-lockout invariants, and splits canonical CIDRs.
func ValidateSafeBlocklistCIDRs(rawCIDRs []string) ([]netip.Prefix, error) {
	out := make([]netip.Prefix, 0, len(rawCIDRs))
	for _, raw := range rawCIDRs {
		pfx, err := netip.ParsePrefix(strings.TrimSpace(raw))
		if err != nil {
			return nil, fmt.Errorf("invalid CIDR %q: %w", raw, err)
		}
		masked := pfx.Masked()
		if !IsSafeBlockablePrefix(masked) {
			return nil, fmt.Errorf("unsafe or private CIDR rejected %q", raw)
		}
		out = append(out, masked)
	}
	return out, nil
}

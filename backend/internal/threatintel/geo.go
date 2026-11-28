/*
 * geo.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package threatintel

import (
	"fmt"
	"net/netip"
	"regexp"
	"sort"
	"strings"
)

// GeoSourceURLs defines verified country & Indonesia NICE/IIX CIDR sources from rules-countries_bind9_acl.sh v1.0.
var GeoSourceURLs = map[string][]string{
	"NICE_IIX": {
		"https://ixp.mikrotik.co.id/download/nice.rsc",
	},
	"IPVERSE_V4_TMPL": {
		"https://raw.githubusercontent.com/ipverse/rir-ip/master/country/%s/ipv4-aggregated.txt",
	},
	"IPVERSE_V6_TMPL": {
		"https://raw.githubusercontent.com/ipverse/rir-ip/master/country/%s/ipv6-aggregated.txt",
	},
	"IPDENY_V4_TMPL": {
		"https://www.ipdeny.com/ipblocks/data/countries/%s.zone",
	},
	"EBRASHA_V4_TMPL": {
		"https://raw.githubusercontent.com/ebrasha/cidr-ip-ranges-by-country/refs/heads/master/CIDR/%s-ipv4-Merged.txt",
	},
}

var countryCodeRegexp = regexp.MustCompile(`^[A-Z]{2,10}$`)

// ValidateCountryCode validates ISO-3166 alpha-2 country codes or special profile keys like NICE_IIX (underscore allowed for NICE).
func ValidateGeoCode(code string) (string, error) {
	c := strings.ToUpper(strings.TrimSpace(code))
	if c == "NICE_IIX" || c == "RFC1918" {
		return c, nil
	}
	if !countryCodeRegexp.MatchString(c) || len(c) != 2 {
		return "", fmt.Errorf("invalid geo country code %q (expected ISO 2-letter or NICE_IIX)", code)
	}
	return c, nil
}

// ValidateGeoTargetScope restricts ACL targets strictly to known firewall/Postfix scopes.
func ValidateGeoTargetScope(scope string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(scope)) {
	case "admin_panel", "ssh", "postscreen":
		return strings.ToLower(strings.TrimSpace(scope)), nil
	default:
		return "", fmt.Errorf("invalid geo ACL target_scope %q", scope)
	}
}

var mikrotikAddrField = regexp.MustCompile(`address=([0-9A-Fa-f:.]+/[0-9]{1,3}|[0-9]{1,3}(?:\.[0-9]{1,3}){3})`)

// ParseCIDRsStrict extracts and canonicalizes valid IPv4/IPv6 prefixes from raw country zone files or MikroTik NICE .rsc scripts.
func ParseCIDRsStrict(raw string) (cidrs []string, rejected int) {
	seen := make(map[string]struct{}, 256)
	for line := range strings.SplitSeq(raw, "\n") {
		tr := strings.TrimSpace(line)
		if tr == "" || strings.HasPrefix(tr, "#") || strings.HasPrefix(tr, ";") || strings.HasPrefix(tr, "//") || strings.HasPrefix(tr, "/ip") {
			continue
		}
		var candidate string
		if m := mikrotikAddrField.FindStringSubmatch(tr); len(m) == 2 {
			candidate = m[1]
		} else {
			fields := strings.Fields(tr)
			if len(fields) == 0 {
				continue
			}
			candidate = strings.TrimRight(fields[0], ",;")
		}

		// Bare IPv4 -> /32, bare IPv6 -> /128
		if !strings.Contains(candidate, "/") {
			if ip, err := netip.ParseAddr(candidate); err == nil {
				if ip.Is4() {
					candidate += "/32"
				} else {
					candidate += "/128"
				}
			}
		}
		pfx, err := netip.ParsePrefix(candidate)
		if err != nil {
			rejected++
			continue
		}
		norm := pfx.Masked().String()
		seen[norm] = struct{}{}
	}
	cidrs = make([]string, 0, len(seen))
	for c := range seen {
		cidrs = append(cidrs, c)
	}
	sort.Strings(cidrs)
	return cidrs, rejected
}

// CountryCIDRSourceURLs builds deterministic SSRF-safe upstream URLs for a given ISO country code or NICE_IIX.
func CountryCIDRSourceURLs(code string) ([]string, error) {
	norm, err := ValidateGeoCode(code)
	if err != nil {
		return nil, err
	}
	if norm == "NICE_IIX" {
		return []string{"https://ixp.mikrotik.co.id/download/nice.rsc"}, nil
	}
	if norm == "RFC1918" {
		return nil, nil
	}
	lc := strings.ToLower(norm)
	return []string{
		fmt.Sprintf("https://raw.githubusercontent.com/ipverse/rir-ip/master/country/%s/ipv4-aggregated.txt", lc),
		fmt.Sprintf("https://www.ipdeny.com/ipblocks/data/countries/%s.zone", lc),
		fmt.Sprintf("https://raw.githubusercontent.com/ipverse/rir-ip/master/country/%s/ipv6-aggregated.txt", lc),
	}, nil
}

// BaselineRFC1918AndLoopback returns safe non-routable loopback/private CIDRs always permitted on internal listeners.
func BaselineRFC1918AndLoopback() []string {
	return []string{
		"127.0.0.0/8",
		"::1/128",
		"10.0.0.0/8",
		"172.16.0.0/12",
		"192.168.0.0/16",
	}
}

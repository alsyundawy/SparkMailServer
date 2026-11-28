/*
 * greyfix.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package policyd

import (
	"fmt"
	"net"
	"regexp"
	"strings"
)

var (
	batvPrefixRegex = regexp.MustCompile(`^prvs=[0-9a-zA-Z]+=`)
	srsPrefixRegex  = regexp.MustCompile(`^srs[01]=[^=]+=[^=]+=([^=]+)=([^=@]+)@(.+)$`)
	verpTokenRegex  = regexp.MustCompile(`([+-])[0-9a-fA-F]{4,}|=[0-9a-fA-F]{4,}`)
)

// NormalizeClientPrefix masks an IPv4 or IPv6 address to its subnet prefix (Greyfix/postgrey pool tolerance).
func NormalizeClientPrefix(ipStr string, v4Bits, v6Bits int) string {
	ip := net.ParseIP(strings.TrimSpace(ipStr))
	if ip == nil {
		return strings.TrimSpace(ipStr)
	}
	if v4 := ip.To4(); v4 != nil {
		if v4Bits <= 0 || v4Bits > 32 {
			v4Bits = 24
		}
		mask := net.CIDRMask(v4Bits, 32)
		return fmt.Sprintf("%s/%d", v4.Mask(mask).String(), v4Bits)
	}
	if v6Bits <= 0 || v6Bits > 128 {
		v6Bits = 64
	}
	mask := net.CIDRMask(v6Bits, 128)
	return fmt.Sprintf("%s/%d", ip.To16().Mask(mask).String(), v6Bits)
}

// NormalizeVERPSender canonicalizes SRS/BATV/VERP dynamic envelope senders so outbound retries match consistently.
func NormalizeVERPSender(sender string, enabled bool) string {
	clean := strings.ToLower(strings.Trim(strings.TrimSpace(sender), "<>"))
	if clean == "" {
		return "<>"
	}
	if !enabled {
		return clean
	}
	if m := srsPrefixRegex.FindStringSubmatch(clean); len(m) == 4 {
		clean = m[2] + "@" + m[1]
	}
	local, domain, ok := strings.Cut(clean, "@")
	if !ok {
		return clean
	}
	local = batvPrefixRegex.ReplaceAllString(local, "")
	local = verpTokenRegex.ReplaceAllString(local, "$1#")
	return local + "@" + domain
}

// NormalizeEmailAddress normalizes an envelope address cleanly.
func NormalizeEmailAddress(addr string) string {
	return strings.ToLower(strings.Trim(strings.TrimSpace(addr), "<>"))
}

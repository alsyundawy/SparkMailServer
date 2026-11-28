/*
 * policy.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package auth

import (
	"net"
	"net/http"
	"slices"
	"strings"
)

// TrustedProxyResolver extracts real client IP strictly obeying configured proxy CIDRs (SMS-AUD-09).
// Spoofed X-Forwarded-For / X-Real-IP headers from untrusted peers are silently ignored.
type TrustedProxyResolver struct {
	nets []*net.IPNet
}

func NewTrustedProxyResolver(cidrs []string) *TrustedProxyResolver {
	var parsed []*net.IPNet
	for _, raw := range cidrs {
		clean := strings.TrimSpace(raw)
		if clean == "" {
			continue
		}
		if !strings.Contains(clean, "/") {
			if ip := net.ParseIP(clean); ip != nil {
				maskBits := 32
				if ip.To4() == nil {
					maskBits = 128
				}
				parsed = append(parsed, &net.IPNet{IP: ip, Mask: net.CIDRMask(maskBits, maskBits)})
			}
			continue
		}
		if _, n, err := net.ParseCIDR(clean); err == nil {
			parsed = append(parsed, n)
		}
	}
	return &TrustedProxyResolver{nets: parsed}
}

func (r *TrustedProxyResolver) IsTrustedPeer(ip net.IP) bool {
	if ip == nil {
		return false
	}
	for _, n := range r.nets {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}

// ClientIP returns RemoteAddr host unless RemoteAddr belongs to a trusted proxy, in which case XFF/X-Real-IP is honored.
func (r *TrustedProxyResolver) ClientIP(req *http.Request) string {
	host, _, err := net.SplitHostPort(req.RemoteAddr)
	if err != nil {
		host = strings.TrimSpace(req.RemoteAddr)
	}
	peerIP := net.ParseIP(host)
	if peerIP == nil || !r.IsTrustedPeer(peerIP) {
		return host
	}
	if xff := strings.TrimSpace(req.Header.Get("X-Forwarded-For")); xff != "" {
		// Walk right-to-left skipping trusted proxies to find first untrusted client hop
		hops := strings.Split(xff, ",")
		for _, rawHop := range slices.Backward(hops) {
			candidate := strings.TrimSpace(rawHop)
			ip := net.ParseIP(candidate)
			if ip == nil {
				continue
			}
			if !r.IsTrustedPeer(ip) {
				return ip.String()
			}
		}
		if len(hops) > 0 {
			return strings.TrimSpace(hops[0])
		}
	}
	if xri := strings.TrimSpace(req.Header.Get("X-Real-IP")); xri != "" {
		if ip := net.ParseIP(xri); ip != nil {
			return ip.String()
		}
	}
	return host
}

// CheckAllowedCIDRs checks per-account IP allowlists (empty allowlist means all IPs permitted).
func CheckAllowedCIDRs(clientIPStr string, allowedCIDRs []string) bool {
	if len(allowedCIDRs) == 0 {
		return true
	}
	ip := net.ParseIP(strings.TrimSpace(clientIPStr))
	if ip == nil {
		return false
	}
	res := NewTrustedProxyResolver(allowedCIDRs)
	return res.IsTrustedPeer(ip)
}

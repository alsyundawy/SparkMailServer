/*
 * dns_checker.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"context"
	"net"
	"slices"
	"strings"
	"time"
)

type DNSCheckStatus struct {
	Domain    string   `json:"domain"`
	HasMX     bool     `json:"has_mx"`
	HasSPF    bool     `json:"has_spf"`
	HasDMARC  bool     `json:"has_dmarc"`
	HasMTASTS bool     `json:"has_mta_sts"`
	MXHosts   []string `json:"mx_hosts"`
}

func localOrDefaultResolver() *net.Resolver {
	conn, err := net.DialTimeout("udp", "127.0.0.1:53", 120*time.Millisecond)
	if err != nil {
		return net.DefaultResolver
	}
	_ = conn.Close()
	dialer := &net.Dialer{Timeout: 2 * time.Second}
	return &net.Resolver{
		PreferGo: true,
		Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
			return dialer.DialContext(ctx, network, "127.0.0.1:53")
		},
	}
}

func hasMatchingTXT(ctx context.Context, resolver *net.Resolver, name string, matchFn func(string) bool) bool {
	txts, err := resolver.LookupTXT(ctx, name)
	if err != nil {
		return false
	}
	return slices.ContainsFunc(txts, matchFn)
}

// VerifyDomainDNSRecords resolves live public DNS records (MX, SPF, DMARC, MTA-STS) with strict timeout.
func VerifyDomainDNSRecords(ctx context.Context, domain string) DNSCheckStatus {
	dom := strings.ToLower(strings.TrimSpace(domain))
	res := DNSCheckStatus{Domain: dom}
	c, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()

	resolver := localOrDefaultResolver()
	if mxs, err := resolver.LookupMX(c, dom); err == nil && len(mxs) > 0 {
		res.HasMX = true
		for _, m := range mxs {
			res.MXHosts = append(res.MXHosts, strings.TrimSuffix(m.Host, "."))
		}
	}
	res.HasSPF = hasMatchingTXT(c, resolver, dom, func(t string) bool {
		return strings.HasPrefix(strings.ToLower(t), "v=spf1")
	})
	res.HasDMARC = hasMatchingTXT(c, resolver, "_dmarc."+dom, func(t string) bool {
		return strings.HasPrefix(strings.ToUpper(t), "V=DMARC1")
	})
	res.HasMTASTS = hasMatchingTXT(c, resolver, "_mta-sts."+dom, func(t string) bool {
		return strings.Contains(t, "v=STSv1")
	})
	return res
}

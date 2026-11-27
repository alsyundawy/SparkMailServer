/*
 * dns_generator.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"fmt"
	"strings"
)

type ExpectedDNSRecord struct {
	Name     string `json:"name"`
	Type     string `json:"type"`
	Value    string `json:"value"`
	Priority int    `json:"priority,omitempty"`
	TTL      int    `json:"ttl"`
}

// GenerateMailDNSRecords computes canonical SPF, DKIM (RSA+Ed25519), DMARC, MTA-STS, TLS-RPT, BIMI, and SRV records.
func GenerateMailDNSRecords(domain, mailHost, dkimSelector, dkimRSA, dkimEd, ipv4 string) []ExpectedDNSRecord {
	dom := strings.ToLower(strings.TrimSpace(domain))
	host := strings.ToLower(strings.TrimSpace(mailHost))
	if host == "" {
		host = "mail." + dom
	}
	sel := strings.TrimSpace(dkimSelector)
	if sel == "" {
		sel = "default"
	}
	spf := fmt.Sprintf("v=spf1 mx a:%s", host)
	if strings.TrimSpace(ipv4) != "" {
		spf += " ip4:" + strings.TrimSpace(ipv4)
	}
	spf += " ~all"

	recs := []ExpectedDNSRecord{
		{Name: dom, Type: "MX", Value: host, Priority: 10, TTL: 300},
		{Name: dom, Type: "TXT", Value: spf, TTL: 300},
		{Name: "_dmarc." + dom, Type: "TXT", Value: fmt.Sprintf("v=DMARC1; p=quarantine; rua=mailto:dmarc-rua@%s; ruf=mailto:dmarc-ruf@%s; adkim=r; aspf=r; pct=100", dom, dom), TTL: 300},
		{Name: "_mta-sts." + dom, Type: "TXT", Value: "v=STSv1; id=2026112701", TTL: 300},
		{Name: "_smtp._tls." + dom, Type: "TXT", Value: fmt.Sprintf("v=TLSRPTv1; rua=mailto:tlsrpt@%s", dom), TTL: 300},
		{Name: "mta-sts." + dom, Type: "CNAME", Value: host, TTL: 300},
		{Name: "autodiscover." + dom, Type: "CNAME", Value: host, TTL: 300},
		{Name: "_imaps._tcp." + dom, Type: "SRV", Value: fmt.Sprintf("0 1 993 %s", host), TTL: 300},
		{Name: "_submissions._tcp." + dom, Type: "SRV", Value: fmt.Sprintf("0 1 465 %s", host), TTL: 300},
		{Name: "_jmap._tcp." + dom, Type: "SRV", Value: fmt.Sprintf("0 1 443 %s", host), TTL: 300},
		{Name: "_caldavs._tcp." + dom, Type: "SRV", Value: fmt.Sprintf("0 1 443 %s", host), TTL: 300},
		{Name: "_carddavs._tcp." + dom, Type: "SRV", Value: fmt.Sprintf("0 1 443 %s", host), TTL: 300},
	}
	if dkimRSA != "" {
		recs = append(recs, ExpectedDNSRecord{Name: fmt.Sprintf("%s._domainkey.%s", sel, dom), Type: "TXT", Value: dkimRSA, TTL: 300})
	}
	if dkimEd != "" {
		recs = append(recs, ExpectedDNSRecord{Name: fmt.Sprintf("%s-ed._domainkey.%s", sel, dom), Type: "TXT", Value: dkimEd, TTL: 300})
	}
	return recs
}

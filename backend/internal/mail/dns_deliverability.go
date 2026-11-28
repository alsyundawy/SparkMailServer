/*
 * dns_deliverability.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"context"
	"fmt"
	"net"
	"net/url"
	"strings"
	"time"
)

// DNSAuditResolver abstracts DNS queries for live 8-step WHM/Zimbra deliverability checks and unit tests.
type DNSAuditResolver interface {
	LookupMX(ctx context.Context, domain string) ([]string, error)
	LookupTXT(ctx context.Context, host string) ([]string, error)
	LookupIP(ctx context.Context, host string) ([]string, error)
	LookupAddr(ctx context.Context, ip string) ([]string, error)
}

type netDNSAuditResolver struct {
	resolver *net.Resolver
}

// NewUnboundDNSAuditResolver pins DNS checks to local Unbound 127.0.0.1:53 (falling back cleanly if custom addr empty).
func NewUnboundDNSAuditResolver(addr string) DNSAuditResolver {
	target := strings.TrimSpace(addr)
	if target == "" {
		target = "127.0.0.1:53"
	}
	return &netDNSAuditResolver{
		resolver: &net.Resolver{
			PreferGo: true,
			Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
				d := net.Dialer{Timeout: 2 * time.Second}
				return d.DialContext(ctx, network, target)
			},
		},
	}
}

func (n *netDNSAuditResolver) LookupMX(ctx context.Context, domain string) ([]string, error) {
	mxs, err := n.resolver.LookupMX(ctx, domain)
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(mxs))
	for _, mx := range mxs {
		out = append(out, strings.TrimSuffix(strings.ToLower(mx.Host), "."))
	}
	return out, nil
}

func (n *netDNSAuditResolver) LookupTXT(ctx context.Context, host string) ([]string, error) {
	return n.resolver.LookupTXT(ctx, host)
}

func (n *netDNSAuditResolver) LookupIP(ctx context.Context, host string) ([]string, error) {
	ips, err := n.resolver.LookupIP(ctx, "ip", host)
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(ips))
	for _, ip := range ips {
		out = append(out, ip.String())
	}
	return out, nil
}

func (n *netDNSAuditResolver) LookupAddr(ctx context.Context, ip string) ([]string, error) {
	ptrs, err := n.resolver.LookupAddr(ctx, ip)
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(ptrs))
	for _, p := range ptrs {
		out = append(out, strings.TrimSuffix(strings.ToLower(p), "."))
	}
	return out, nil
}

// DeliverabilityAuditInput holds domain metadata to audit live 8-step DNS/FCrDNS/BIMI parity.
type DeliverabilityAuditInput struct {
	Domain         string `json:"domain"`
	MailHost       string `json:"mail_host"`
	ExpectedIP     string `json:"expected_ip"`
	ActiveSelector string `json:"active_selector"`
	StagedSelector string `json:"staged_selector"`
	BIMIEnabled    bool   `json:"bimi_enabled"`
	BIMISVGURL     string `json:"bimi_svg_url"`
	BIMIVMCURL     string `json:"bimi_vmc_url"`
}

// DeliverabilityCheckItem summarizes one live DNS verification step + exact remediation record.
type DeliverabilityCheckItem struct {
	Step       string `json:"step"`
	RecordType string `json:"record_type"`
	RecordName string `json:"record_name"`
	Status     string `json:"status"` // pass | warn | fail
	OK         bool   `json:"ok"`
	Expected   string `json:"expected"`
	Observed   string `json:"observed"`
	FixHint    string `json:"fix_hint"`
}

// DeliverabilityAuditReport aggregates the full 8-step WHM/Zimbra deliverability result.
type DeliverabilityAuditReport struct {
	Domain    string                    `json:"domain"`
	MailHost  string                    `json:"mail_host"`
	Score     int                       `json:"score"`
	Passed    int                       `json:"passed"`
	Total     int                       `json:"total"`
	CheckedAt time.Time                 `json:"checked_at"`
	Checks    []DeliverabilityCheckItem `json:"checks"`
}

// ValidateBIMIMediaURL validates public HTTPS URLs for BIMI SVG Tiny PS logo and VMC PEM cert (CWE-20).
func ValidateBIMIMediaURL(rawURL string) error {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return nil
	}
	u, err := url.Parse(trimmed)
	if err != nil || !strings.EqualFold(u.Scheme, "https") || strings.TrimSpace(u.Host) == "" {
		return fmt.Errorf("BIMI asset URL must be a valid https:// URL (%q)", rawURL)
	}
	if strings.ContainsAny(trimmed, ";\r\n\x00\"") {
		return fmt.Errorf("BIMI URL contains prohibited characters")
	}
	return nil
}

// BuildBIMIDNSRecord builds an RFC-compliant BIMI TXT value cleanly.
func BuildBIMIDNSRecord(domain, svgURL, vmcURL string) (ExpectedDNSRecord, error) {
	if err := ValidateBIMIMediaURL(svgURL); err != nil {
		return ExpectedDNSRecord{}, err
	}
	if err := ValidateBIMIMediaURL(vmcURL); err != nil {
		return ExpectedDNSRecord{}, err
	}
	dom := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(domain)), ".")
	val := fmt.Sprintf("v=BIMI1; l=%s;", strings.TrimSpace(svgURL))
	if strings.TrimSpace(vmcURL) != "" {
		val = fmt.Sprintf("v=BIMI1; l=%s; a=%s;", strings.TrimSpace(svgURL), strings.TrimSpace(vmcURL))
	}
	return ExpectedDNSRecord{
		Type:  "TXT",
		Name:  "default._bimi." + dom,
		Value: val,
		TTL:   3600,
	}, nil
}

func firstMatchingTXT(ctx context.Context, r DNSAuditResolver, host string, pred func(string) bool) (string, bool) {
	txts, err := r.LookupTXT(ctx, host)
	if err != nil {
		return "", false
	}
	for _, t := range txts {
		if pred(t) {
			return t, true
		}
	}
	return "", false
}

// RunDeliverabilityAudit runs the live 8-step MX/SPF/DKIM/DMARC/MTA-STS/TLSRPT/BIMI/FCrDNS deliverability audit.
func RunDeliverabilityAudit(ctx context.Context, r DNSAuditResolver, in DeliverabilityAuditInput) DeliverabilityAuditReport {
	if r == nil {
		r = NewUnboundDNSAuditResolver("127.0.0.1:53")
	}
	dom := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(in.Domain)), ".")
	mailHost := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(in.MailHost)), ".")
	if mailHost == "" {
		mailHost = "mail." + dom
	}
	selector := strings.TrimSpace(in.ActiveSelector)
	if selector == "" {
		selector = "default"
	}

	var checks []DeliverabilityCheckItem

	// 1. MX
	mxExpected := "10 " + mailHost
	mxs, mxErr := r.LookupMX(ctx, dom)
	mxOK := mxErr == nil && len(mxs) > 0
	mxObs := "missing"
	if mxOK {
		mxObs = strings.Join(mxs, ", ")
	}
	checks = append(checks, DeliverabilityCheckItem{
		Step: "mx", RecordType: "MX", RecordName: dom,
		Status: statusForBool(mxOK, "fail"), OK: mxOK,
		Expected: mxExpected, Observed: mxObs,
		FixHint: fmt.Sprintf("Add MX record %s -> 10 %s", dom, mailHost),
	})

	// 2. SPF
	spfVal, spfOK := firstMatchingTXT(ctx, r, dom, func(s string) bool {
		return strings.HasPrefix(strings.ToLower(strings.TrimSpace(s)), "v=spf1")
	})
	checks = append(checks, DeliverabilityCheckItem{
		Step: "spf", RecordType: "TXT", RecordName: dom,
		Status: statusForBool(spfOK, "fail"), OK: spfOK,
		Expected: "v=spf1 mx a:" + mailHost + " ~all", Observed: fallbackStr(spfVal, "missing"),
		FixHint: "Publish TXT v=spf1 record authorizing " + mailHost,
	})

	// 3. DKIM Active (+ optional staged rollover selector check)
	dkimName := selector + "._domainkey." + dom
	dkimVal, dkimOK := firstMatchingTXT(ctx, r, dkimName, func(s string) bool {
		return strings.Contains(s, "v=DKIM1")
	})
	dkimStep := DeliverabilityCheckItem{
		Step: "dkim", RecordType: "TXT", RecordName: dkimName,
		Status: statusForBool(dkimOK, "fail"), OK: dkimOK,
		Expected: "v=DKIM1; k=rsa; p=...", Observed: fallbackStr(dkimVal, "missing"),
		FixHint: "Publish TXT DKIM public key at " + dkimName,
	}
	if staged := strings.TrimSpace(in.StagedSelector); staged != "" && staged != selector {
		stagedName := staged + "._domainkey." + dom
		_, stagedOK := firstMatchingTXT(ctx, r, stagedName, func(s string) bool {
			return strings.Contains(s, "v=DKIM1")
		})
		if !stagedOK {
			dkimStep.FixHint += " | Staged rollover selector " + stagedName + " NOT yet visible in DNS"
		} else {
			dkimStep.Observed += " (staged selector " + staged + " ready for flip)"
		}
	}
	checks = append(checks, dkimStep)

	// 4. DMARC
	dmarcName := "_dmarc." + dom
	dmarcVal, dmarcOK := firstMatchingTXT(ctx, r, dmarcName, func(s string) bool {
		return strings.Contains(strings.ToUpper(s), "V=DMARC1")
	})
	checks = append(checks, DeliverabilityCheckItem{
		Step: "dmarc", RecordType: "TXT", RecordName: dmarcName,
		Status: statusForBool(dmarcOK, "fail"), OK: dmarcOK,
		Expected: "v=DMARC1; p=quarantine; rua=mailto:dmarc@" + dom + "; adkim=r; aspf=r",
		Observed: fallbackStr(dmarcVal, "missing"),
		FixHint:  "Publish TXT _dmarc." + dom + " policy",
	})

	// 5. MTA-STS
	stsName := "_mta-sts." + dom
	stsVal, stsOK := firstMatchingTXT(ctx, r, stsName, func(s string) bool {
		return strings.Contains(s, "v=STSv1")
	})
	checks = append(checks, DeliverabilityCheckItem{
		Step: "mta_sts", RecordType: "TXT", RecordName: stsName,
		Status: statusForBool(stsOK, "warn"), OK: stsOK,
		Expected: "v=STSv1; id=2026112801", Observed: fallbackStr(stsVal, "missing"),
		FixHint: "Publish TXT _mta-sts." + dom + " alongside HTTPS mta-sts." + dom + "/.well-known/mta-sts.txt",
	})

	// 6. TLSRPT (RFC 8460)
	tlsName := "_smtp._tls." + dom
	tlsVal, tlsOK := firstMatchingTXT(ctx, r, tlsName, func(s string) bool {
		return strings.Contains(strings.ToUpper(s), "V=TLSRPTV1")
	})
	checks = append(checks, DeliverabilityCheckItem{
		Step: "tlsrpt", RecordType: "TXT", RecordName: tlsName,
		Status: statusForBool(tlsOK, "warn"), OK: tlsOK,
		Expected: "v=TLSRPTv1; rua=mailto:tlsrpt@" + dom, Observed: fallbackStr(tlsVal, "missing"),
		FixHint: "Publish TXT _smtp._tls." + dom + " to receive RFC 8460 TLS failure reports",
	})

	// 7. BIMI
	bimiName := "default._bimi." + dom
	bimiExpected := "v=BIMI1; l=https://" + mailHost + "/brand-logo.svg;"
	if bimiRec, err := BuildBIMIDNSRecord(dom, in.BIMISVGURL, in.BIMIVMCURL); err == nil && in.BIMISVGURL != "" {
		bimiExpected = bimiRec.Value
	}
	bimiVal, bimiFound := firstMatchingTXT(ctx, r, bimiName, func(s string) bool {
		return strings.Contains(strings.ToUpper(s), "V=BIMI1")
	})
	bimiOK := bimiFound || !in.BIMIEnabled
	bimiStatus := statusForBool(bimiFound, "warn")
	if !in.BIMIEnabled && !bimiFound {
		bimiVal = "optional (BIMI disabled)"
	}
	checks = append(checks, DeliverabilityCheckItem{
		Step: "bimi", RecordType: "TXT", RecordName: bimiName,
		Status: bimiStatus, OK: bimiOK,
		Expected: bimiExpected, Observed: fallbackStr(bimiVal, "missing"),
		FixHint: "Upload SVG Tiny PS brand icon + VMC certificate and publish TXT default._bimi." + dom,
	})

	// 8. FCrDNS (Forward-Confirmed Reverse DNS: mailHost A -> PTR -> same IP)
	fcrOK, fcrObserved := verifyFCrDNS(ctx, r, mailHost, strings.TrimSpace(in.ExpectedIP))
	checks = append(checks, DeliverabilityCheckItem{
		Step: "fcrdns", RecordType: "PTR", RecordName: mailHost,
		Status: statusForBool(fcrOK, "fail"), OK: fcrOK,
		Expected: mailHost + " <-> PTR <-> A/AAAA match",
		Observed: fcrObserved,
		FixHint:  "Set ISP/Cloud PTR rDNS for outbound server IP to exact FQDN " + mailHost,
	})

	passed := 0
	for _, c := range checks {
		if c.OK {
			passed++
		}
	}
	score := 0
	if len(checks) > 0 {
		score = (passed * 100) / len(checks)
	}
	return DeliverabilityAuditReport{
		Domain:    dom,
		MailHost:  mailHost,
		Score:     score,
		Passed:    passed,
		Total:     len(checks),
		CheckedAt: time.Now().UTC(),
		Checks:    checks,
	}
}

func verifyFCrDNS(ctx context.Context, r DNSAuditResolver, mailHost, expectedIP string) (bool, string) {
	ips, err := r.LookupIP(ctx, mailHost)
	if err != nil || len(ips) == 0 {
		return false, "no A/AAAA record resolved for " + mailHost
	}
	targetIP := ips[0]
	if expectedIP != "" {
		foundExpected := false
		for _, ip := range ips {
			if ip == expectedIP {
				targetIP = ip
				foundExpected = true
				break
			}
		}
		if !foundExpected {
			return false, fmt.Sprintf("%s resolves to %v (expected %s)", mailHost, ips, expectedIP)
		}
	}
	ptrs, pErr := r.LookupAddr(ctx, targetIP)
	if pErr != nil || len(ptrs) == 0 {
		return false, fmt.Sprintf("missing PTR rDNS record for IP %s", targetIP)
	}
	ptrHost := strings.TrimSuffix(strings.ToLower(ptrs[0]), ".")
	if ptrHost != mailHost {
		return false, fmt.Sprintf("PTR %s -> %s does not match mail host %s", targetIP, ptrHost, mailHost)
	}
	fwdIPs, fErr := r.LookupIP(ctx, ptrHost)
	if fErr != nil {
		return false, fmt.Sprintf("PTR host %s fails forward A/AAAA lookup", ptrHost)
	}
	for _, fip := range fwdIPs {
		if fip == targetIP {
			return true, fmt.Sprintf("%s <-> %s verified", targetIP, ptrHost)
		}
	}
	return false, fmt.Sprintf("PTR %s resolves forward to %v instead of %s", ptrHost, fwdIPs, targetIP)
}

func statusForBool(ok bool, failStatus string) string {
	if ok {
		return "pass"
	}
	return failStatus
}

func fallbackStr(v, def string) string {
	if strings.TrimSpace(v) == "" {
		return def
	}
	return v
}

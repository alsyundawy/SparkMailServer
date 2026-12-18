/*
 * noc_diagnostics.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"bufio"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strconv"
	"strings"
	"syscall"
	"time"

	"mail-hostname/backend/internal/agent/netfetch"
)

const diagTimeout = 5 * time.Second

func resolvePublicDiagnosticIP(ctx context.Context, target string) (cleanHost string, resolvedIP net.IP, err error) {
	cleanHost = strings.ToLower(strings.TrimSpace(target))
	if cleanHost == "" || len(cleanHost) > 253 || strings.ContainsAny(cleanHost, " \t\r\n\x00/\\@:") {
		return "", nil, errors.New("invalid diagnostic host or IP target")
	}
	if ip := net.ParseIP(cleanHost); ip != nil {
		if !netfetch.IsPublicIP(ip) {
			return "", nil, fmt.Errorf("SSRF blocked: non-public diagnostic target %s", cleanHost)
		}
		return cleanHost, ip, nil
	}
	if err := ValidateDomain(cleanHost); err != nil {
		return "", nil, err
	}
	lCtx, cancel := context.WithTimeout(ctx, diagTimeout)
	defer cancel()
	addrs, lErr := net.DefaultResolver.LookupIPAddr(lCtx, cleanHost)
	if lErr != nil || len(addrs) == 0 {
		return "", nil, fmt.Errorf("DNS resolution failed for %s", cleanHost)
	}
	for _, a := range addrs {
		if !netfetch.IsPublicIP(a.IP) {
			return "", nil, fmt.Errorf("SSRF blocked: %s resolves to non-public IP %s", cleanHost, a.IP.String())
		}
	}
	return cleanHost, addrs[0].IP, nil
}

func dialPublicTCP(ctx context.Context, target string, port uint32) (net.Conn, net.IP, time.Duration, error) {
	if port == 0 || port > 65535 {
		return nil, nil, 0, fmt.Errorf("invalid TCP port %d", port)
	}
	cleanHost, resolvedIP, err := resolvePublicDiagnosticIP(ctx, target)
	if err != nil {
		return nil, nil, 0, err
	}
	dialer := &net.Dialer{
		Timeout: diagTimeout,
		Control: func(_, address string, _ syscall.RawConn) error {
			host, _, sErr := net.SplitHostPort(address)
			if sErr != nil {
				return sErr
			}
			if ip := net.ParseIP(host); !netfetch.IsPublicIP(ip) {
				return fmt.Errorf("SSRF blocked: non-public socket IP %s rejected", host)
			}
			return nil
		},
	}
	_ = cleanHost
	addr := net.JoinHostPort(resolvedIP.String(), strconv.FormatUint(uint64(port), 10))
	start := time.Now()
	conn, err := dialer.DialContext(ctx, "tcp", addr)
	return conn, resolvedIP, time.Since(start), err
}

func sanitizeBannerText(raw []byte) string {
	var b strings.Builder
	for _, c := range raw {
		if c >= 32 && c <= 126 {
			b.WriteByte(c)
		} else if c == '\r' || c == '\n' || c == '\t' {
			b.WriteByte(' ')
		}
	}
	return strings.TrimSpace(b.String())
}

func diagnoseNOCPing(ctx context.Context, target string, port uint32) (map[string]any, error) {
	if port == 0 {
		port = 443
	}
	if port > 65535 {
		return nil, fmt.Errorf("invalid port %d", port)
	}
	cleanHost, ip, err := resolvePublicDiagnosticIP(ctx, target)
	if err != nil {
		return nil, err
	}
	rtts := make([]float64, 0, 3)
	samples := make([]map[string]any, 0, 3)
	for i := range 3 {
		conn, _, dur, dErr := dialPublicTCP(ctx, cleanHost, port)
		ms := float64(dur.Microseconds()) / 1000.0
		ok := dErr == nil
		errMsg := ""
		if dErr != nil {
			errMsg = dErr.Error()
		}
		if conn != nil {
			_ = conn.Close()
		}
		if ok {
			rtts = append(rtts, ms)
		}
		samples = append(samples, map[string]any{
			"seq":        i + 1,
			"reachable":  ok,
			"latency_ms": ms,
			"error":      errMsg,
		})
	}
	minMS, avgMS, maxMS := 0.0, 0.0, 0.0
	if len(rtts) > 0 {
		minMS, maxMS = rtts[0], rtts[0]
		sum := 0.0
		for _, v := range rtts {
			if v < minMS {
				minMS = v
			}
			if v > maxMS {
				maxMS = v
			}
			sum += v
		}
		avgMS = sum / float64(len(rtts))
	}
	lossPct := float64(3-len(rtts)) / 3.0 * 100.0
	return map[string]any{
		"tool":            "ping",
		"target":          cleanHost,
		"resolved_ip":     ip.String(),
		"probe_port":      port,
		"sent":            3,
		"received":        len(rtts),
		"packet_loss_pct": lossPct,
		"min_ms":          minMS,
		"avg_ms":          avgMS,
		"max_ms":          maxMS,
		"samples":         samples,
		"reachable":       len(rtts) > 0,
	}, nil
}

func diagnoseNOCPort(ctx context.Context, target string, port uint32) (map[string]any, error) {
	if port == 0 {
		port = 25
	}
	if _, _, vErr := resolvePublicDiagnosticIP(ctx, target); vErr != nil {
		return nil, vErr
	}
	conn, ip, dur, err := dialPublicTCP(ctx, target, port)
	res := map[string]any{
		"tool":        "port",
		"target":      strings.ToLower(strings.TrimSpace(target)),
		"port":        port,
		"latency_ms":  float64(dur.Microseconds()) / 1000.0,
		"open":        err == nil,
		"resolved_ip": "",
		"banner":      "",
	}
	if ip != nil {
		res["resolved_ip"] = ip.String()
	}
	if err != nil {
		res["error"] = err.Error()
		return res, nil
	}
	defer func() { _ = conn.Close() }()
	_ = conn.SetReadDeadline(time.Now().Add(1500 * time.Millisecond))
	buf := make([]byte, 256)
	n, _ := conn.Read(buf)
	if n > 0 {
		res["banner"] = sanitizeBannerText(buf[:n])
	}
	return res, nil
}

func tlsVersionName(ver uint16) string {
	switch ver {
	case tls.VersionTLS13:
		return "TLS 1.3"
	case tls.VersionTLS12:
		return "TLS 1.2"
	default:
		return fmt.Sprintf("0x%04x", ver)
	}
}

func inspectTLSConnectionState(state tls.ConnectionState) map[string]any {
	out := map[string]any{
		"tls_version":   tlsVersionName(state.Version),
		"cipher_suite":  tls.CipherSuiteName(state.CipherSuite),
		"verified_peer": len(state.VerifiedChains) > 0,
	}
	if len(state.PeerCertificates) > 0 {
		cert := state.PeerCertificates[0]
		daysRemaining := int(time.Until(cert.NotAfter).Hours() / 24)
		sans := make([]string, 0, min(len(cert.DNSNames), 25))
		for i, s := range cert.DNSNames {
			if i >= 25 {
				break
			}
			sans = append(sans, s)
		}
		out["subject"] = cert.Subject.CommonName
		out["issuer"] = cert.Issuer.CommonName
		out["valid_from"] = cert.NotBefore.UTC().Format(time.RFC3339)
		out["valid_until"] = cert.NotAfter.UTC().Format(time.RFC3339)
		out["days_remaining"] = daysRemaining
		out["expired"] = time.Now().UTC().After(cert.NotAfter)
		out["sans"] = sans
	}
	return out
}

func diagnoseNOCTLS(ctx context.Context, target string, port uint32) (map[string]any, error) {
	if port == 0 {
		port = 443
	}
	cleanHost, ip, err := resolvePublicDiagnosticIP(ctx, target)
	if err != nil {
		return nil, err
	}
	conn, _, dur, dErr := dialPublicTCP(ctx, cleanHost, port)
	if dErr != nil {
		return nil, dErr
	}
	defer func() { _ = conn.Close() }()

	tlsConn := tls.Client(conn, &tls.Config{
		ServerName: cleanHost,
		MinVersion: tls.VersionTLS12,
	})
	_ = tlsConn.SetDeadline(time.Now().Add(diagTimeout))
	if hErr := tlsConn.HandshakeContext(ctx); hErr != nil {
		return nil, fmt.Errorf("TLS handshake failed on %s:%d: %w", cleanHost, port, hErr)
	}
	info := inspectTLSConnectionState(tlsConn.ConnectionState())
	info["tool"] = "tls"
	info["target"] = cleanHost
	info["resolved_ip"] = ip.String()
	info["port"] = port
	info["latency_ms"] = float64(dur.Microseconds()) / 1000.0
	return info, nil
}

func readSMTPResponse(r *bufio.Reader) (code string, lines []string, err error) {
	for range 32 {
		line, rErr := r.ReadString('\n')
		if rErr != nil {
			return "", lines, rErr
		}
		clean := strings.TrimRight(line, "\r\n")
		lines = append(lines, clean)
		if len(clean) >= 3 {
			code = clean[:3]
		}
		if len(clean) < 4 || clean[3] == ' ' {
			return code, lines, nil
		}
	}
	return code, lines, errors.New("SMTP response exceeded maximum lines")
}

func diagnoseNOCSMTPStartTLS(ctx context.Context, target string, port uint32) (map[string]any, error) {
	if port == 0 {
		port = 25
	}
	cleanHost, ip, err := resolvePublicDiagnosticIP(ctx, target)
	if err != nil {
		return nil, err
	}
	conn, _, dur, dErr := dialPublicTCP(ctx, cleanHost, port)
	if dErr != nil {
		return nil, dErr
	}
	defer func() { _ = conn.Close() }()
	_ = conn.SetDeadline(time.Now().Add(8 * time.Second))

	br := bufio.NewReaderSize(conn, 4096)
	greetCode, greetLines, gErr := readSMTPResponse(br)
	if gErr != nil || greetCode != "220" {
		return nil, fmt.Errorf("SMTP greeting failed (%s): %w", greetCode, gErr)
	}
	if _, err := fmt.Fprintf(conn, "EHLO noc.sparkmail.local\r\n"); err != nil {
		return nil, err
	}
	ehloCode, ehloLines, eErr := readSMTPResponse(br)
	if eErr != nil || ehloCode != "250" {
		return nil, fmt.Errorf("SMTP EHLO rejected (%s): %w", ehloCode, eErr)
	}
	supportsStartTLS := false
	for _, l := range ehloLines {
		if strings.Contains(strings.ToUpper(l), "STARTTLS") {
			supportsStartTLS = true
			break
		}
	}
	out := map[string]any{
		"tool":              "smtp_starttls",
		"target":            cleanHost,
		"resolved_ip":       ip.String(),
		"port":              port,
		"latency_ms":        float64(dur.Microseconds()) / 1000.0,
		"banner":            strings.Join(greetLines, " | "),
		"ehlo_capabilities": ehloLines,
		"supports_starttls": supportsStartTLS,
	}
	if !supportsStartTLS {
		_, _ = fmt.Fprintf(conn, "QUIT\r\n")
		return out, nil
	}
	if _, err := fmt.Fprintf(conn, "STARTTLS\r\n"); err != nil {
		return nil, err
	}
	stCode, _, stErr := readSMTPResponse(br)
	if stErr != nil || stCode != "220" {
		return nil, fmt.Errorf("STARTTLS rejected (%s): %w", stCode, stErr)
	}
	tlsConn := tls.Client(conn, &tls.Config{
		ServerName: cleanHost,
		MinVersion: tls.VersionTLS12,
	})
	if hErr := tlsConn.HandshakeContext(ctx); hErr != nil {
		return nil, fmt.Errorf("STARTTLS handshake failed: %w", hErr)
	}
	for k, v := range inspectTLSConnectionState(tlsConn.ConnectionState()) {
		out[k] = v
	}
	_, _ = fmt.Fprintf(tlsConn, "QUIT\r\n")
	return out, nil
}

func newDiagnosticResolver() *net.Resolver {
	return net.DefaultResolver
}

func lookupDNSRecordsByType(ctx context.Context, resolver *net.Resolver, target, rtype string) ([]string, error) {
	lCtx, cancel := context.WithTimeout(ctx, diagTimeout)
	defer cancel()

	switch rtype {
	case "A", "AAAA":
		network := "ip4"
		if rtype == "AAAA" {
			network = "ip6"
		}
		ips, err := resolver.LookupIP(lCtx, network, target)
		if err != nil {
			return nil, err
		}
		out := make([]string, 0, len(ips))
		for _, ip := range ips {
			out = append(out, ip.String())
		}
		return out, nil
	case "MX":
		mxs, err := resolver.LookupMX(lCtx, target)
		if err != nil {
			return nil, err
		}
		out := make([]string, 0, len(mxs))
		for _, mx := range mxs {
			out = append(out, fmt.Sprintf("%d %s", mx.Pref, strings.TrimSuffix(mx.Host, ".")))
		}
		return out, nil
	case "TXT":
		return resolver.LookupTXT(lCtx, target)
	case "NS":
		nss, err := resolver.LookupNS(lCtx, target)
		if err != nil {
			return nil, err
		}
		out := make([]string, 0, len(nss))
		for _, ns := range nss {
			out = append(out, strings.TrimSuffix(ns.Host, "."))
		}
		return out, nil
	case "CNAME":
		c, err := resolver.LookupCNAME(lCtx, target)
		if err != nil {
			return nil, err
		}
		return []string{strings.TrimSuffix(c, ".")}, nil
	case "PTR":
		return resolver.LookupAddr(lCtx, target)
	case "SRV":
		_, srvs, err := resolver.LookupSRV(lCtx, "", "", target)
		if err != nil {
			return nil, err
		}
		out := make([]string, 0, len(srvs))
		for _, s := range srvs {
			out = append(out, fmt.Sprintf("%d %d %d %s", s.Priority, s.Weight, s.Port, strings.TrimSuffix(s.Target, ".")))
		}
		return out, nil
	case "TLSA":
		qHost := target
		if !strings.HasPrefix(qHost, "_") {
			qHost = "_25._tcp." + qHost
		}
		txts, err := resolver.LookupTXT(lCtx, qHost)
		if err == nil && len(txts) > 0 {
			return txts, nil
		}
		ips, iErr := resolver.LookupIPAddr(lCtx, strings.TrimPrefix(qHost, "_25._tcp."))
		if iErr != nil {
			return []string{}, nil
		}
		return []string{fmt.Sprintf("DANE lookup target %s (%d MX host IPs)", qHost, len(ips))}, nil
	default:
		return nil, fmt.Errorf("unsupported DNS record type %q", rtype)
	}
}

func diagnoseNOCDNS(ctx context.Context, target, recordType string) (map[string]any, error) {
	clean := strings.ToLower(strings.TrimSpace(target))
	rtype := strings.ToUpper(strings.TrimSpace(recordType))
	if rtype == "" {
		rtype = "A"
	}
	if rtype == "PTR" {
		if ip := net.ParseIP(clean); ip == nil || !netfetch.IsPublicIP(ip) {
			return nil, errors.New("PTR query requires a valid public IP address")
		}
	} else {
		if ip := net.ParseIP(clean); ip != nil {
			return nil, errors.New("DNS lookup target must be a domain name (use PTR for public IPs)")
		}
		if !strings.HasPrefix(clean, "_") {
			if err := ValidateDomain(clean); err != nil {
				return nil, err
			}
		}
	}

	resolver := newDiagnosticResolver()
	start := time.Now()
	if rtype == "ANY" {
		bundle := make(map[string]any)
		for _, kind := range []string{"A", "AAAA", "MX", "TXT", "NS"} {
			vals, _ := lookupDNSRecordsByType(ctx, resolver, clean, kind)
			bundle[kind] = vals
		}
		return map[string]any{
			"tool":        "dns",
			"target":      clean,
			"record_type": "ANY",
			"latency_ms":  float64(time.Since(start).Microseconds()) / 1000.0,
			"records":     bundle,
			"status":      "resolved",
		}, nil
	}

	vals, err := lookupDNSRecordsByType(ctx, resolver, clean, rtype)
	lat := float64(time.Since(start).Microseconds()) / 1000.0
	if err != nil {
		return map[string]any{
			"tool":        "dns",
			"target":      clean,
			"record_type": rtype,
			"latency_ms":  lat,
			"answers":     []string{},
			"status":      "nxdomain_or_empty",
			"error":       err.Error(),
		}, nil
	}
	return map[string]any{
		"tool":        "dns",
		"target":      clean,
		"record_type": rtype,
		"latency_ms":  lat,
		"answers":     vals,
		"status":      "resolved",
	}, nil
}

func fetchMTASTSPolicy(ctx context.Context, domain string) (string, error) {
	cleanDomain := strings.ToLower(strings.TrimSpace(domain))
	if cleanDomain == "" || len(cleanDomain) > 253 || strings.ContainsAny(cleanDomain, " \t\r\n\x00/\\@:") {
		return "", errors.New("invalid MTA-STS domain target")
	}
	if err := ValidateDomain(cleanDomain); err != nil {
		return "", err
	}
	u := "https://mta-sts." + cleanDomain + "/.well-known/mta-sts.txt"
	if _, err := netfetch.ValidatePublicURL(ctx, u); err != nil {
		return "", err
	}
	client := netfetch.NewSSRFSafeClient(4 * time.Second)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return "", err
	}
	resp, err := client.Do(req) // #nosec G704 -- SSRF checked via ValidateDomain + netfetch.ValidatePublicURL + NewSSRFSafeClient
	if err != nil {
		return "", err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 {
		return "", fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(raw)), nil
}

func diagnoseNOCMailAuth(ctx context.Context, target string) (map[string]any, error) {
	dom := strings.ToLower(strings.TrimSpace(target))
	if net.ParseIP(dom) != nil {
		return nil, errors.New("SSRF/validation blocked: mail_auth requires a public domain name")
	}
	if err := ValidateDomain(dom); err != nil {
		return nil, err
	}
	if _, _, err := resolvePublicDiagnosticIP(ctx, dom); err != nil {
		return nil, err
	}
	resolver := newDiagnosticResolver()
	score := 0

	mxs, _ := lookupDNSRecordsByType(ctx, resolver, dom, "MX")
	if len(mxs) > 0 {
		score += 20
	}
	txts, _ := lookupDNSRecordsByType(ctx, resolver, dom, "TXT")
	spf := ""
	for _, t := range txts {
		if strings.HasPrefix(strings.ToLower(strings.TrimSpace(t)), "v=spf1") {
			spf = t
			score += 20
			break
		}
	}
	dmarcTXTs, _ := lookupDNSRecordsByType(ctx, resolver, "_dmarc."+dom, "TXT")
	dmarc := ""
	for _, t := range dmarcTXTs {
		if strings.HasPrefix(strings.ToLower(strings.TrimSpace(t)), "v=dmarc1") {
			dmarc = t
			score += 25
			break
		}
	}
	stsTXTs, _ := lookupDNSRecordsByType(ctx, resolver, "_mta-sts."+dom, "TXT")
	mtaSTS := ""
	for _, t := range stsTXTs {
		if strings.HasPrefix(strings.ToLower(strings.TrimSpace(t)), "v=stsv1") {
			mtaSTS = t
			score += 15
			break
		}
	}
	stsPolicy, _ := fetchMTASTSPolicy(ctx, dom)
	tlsRPTTXTs, _ := lookupDNSRecordsByType(ctx, resolver, "_smtp._tls."+dom, "TXT")
	tlsRPT := ""
	for _, t := range tlsRPTTXTs {
		if strings.HasPrefix(strings.ToLower(strings.TrimSpace(t)), "v=tlsrptv1") {
			tlsRPT = t
			score += 10
			break
		}
	}
	bimiTXTs, _ := lookupDNSRecordsByType(ctx, resolver, "default._bimi."+dom, "TXT")
	bimi := ""
	for _, t := range bimiTXTs {
		if strings.HasPrefix(strings.ToLower(strings.TrimSpace(t)), "v=bimi1") {
			bimi = t
			score += 10
			break
		}
	}

	return map[string]any{
		"tool":           "mail_auth",
		"domain":         dom,
		"score":          score,
		"mx":             mxs,
		"spf":            spf,
		"dmarc":          dmarc,
		"mta_sts_txt":    mtaSTS,
		"mta_sts_policy": stsPolicy,
		"tls_rpt":        tlsRPT,
		"bimi":           bimi,
	}, nil
}

func diagnoseNOCTraceroute(ctx context.Context, target string) (map[string]any, error) {
	cleanHost, ip, err := resolvePublicDiagnosticIP(ctx, target)
	if err != nil {
		return nil, err
	}
	hops := make([]map[string]any, 0, 5)
	for _, spec := range []struct {
		service string
		port    uint32
	}{
		{"SMTP Inbound", 25},
		{"SMTPS Submission", 465},
		{"Submission STARTTLS", 587},
		{"IMAPS", 993},
		{"HTTPS Edge", 443},
	} {
		conn, _, dur, dErr := dialPublicTCP(ctx, cleanHost, spec.port)
		reachable := dErr == nil
		if conn != nil {
			_ = conn.Close()
		}
		hops = append(hops, map[string]any{
			"label":      spec.service,
			"port":       spec.port,
			"reachable":  reachable,
			"latency_ms": float64(dur.Microseconds()) / 1000.0,
		})
	}
	ptrs, _ := newDiagnosticResolver().LookupAddr(ctx, ip.String())
	return map[string]any{
		"tool":        "traceroute",
		"target":      cleanHost,
		"resolved_ip": ip.String(),
		"reverse_dns": ptrs,
		"path_probes": hops,
	}, nil
}

// RunNOCDiagnosticTool executes SSRF-hardened mail and network NOC probes and returns structured JSON.
func RunNOCDiagnosticTool(ctx context.Context, tool, target string, port uint32, recordType string) (string, error) {
	cleanTarget := strings.ToLower(strings.TrimSpace(target))
	if cleanTarget == "" {
		return "", errors.New("diagnostic target is required")
	}

	var payload map[string]any
	var err error
	switch strings.ToLower(strings.TrimSpace(tool)) {
	case "ping":
		payload, err = diagnoseNOCPing(ctx, cleanTarget, port)
	case "port":
		payload, err = diagnoseNOCPort(ctx, cleanTarget, port)
	case "tls":
		payload, err = diagnoseNOCTLS(ctx, cleanTarget, port)
	case "smtp_starttls", "starttls":
		payload, err = diagnoseNOCSMTPStartTLS(ctx, cleanTarget, port)
	case "dns":
		payload, err = diagnoseNOCDNS(ctx, cleanTarget, recordType)
	case "mail_auth":
		payload, err = diagnoseNOCMailAuth(ctx, cleanTarget)
	case "traceroute", "path":
		payload, err = diagnoseNOCTraceroute(ctx, cleanTarget)
	case "rbl":
		clean, listings, rErr := CheckRBLStatus(ctx, cleanTarget)
		if rErr != nil {
			return "", rErr
		}
		payload = map[string]any{
			"tool":    "rbl",
			"target":  cleanTarget,
			"clean":   clean,
			"results": listings,
		}
	default:
		return "", fmt.Errorf("unsupported diagnostic tool %q", tool)
	}
	if err != nil {
		return "", err
	}
	raw, mErr := json.Marshal(payload)
	if mErr != nil {
		return "", mErr
	}
	return string(raw), nil
}

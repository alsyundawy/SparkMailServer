/*
 * deliverability_tlsrpt_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"bytes"
	"compress/gzip"
	"context"
	"net"
	"strings"
	"testing"
)

type stubAuditResolver struct {
	mx   map[string][]string
	txt  map[string][]string
	ips  map[string][]string
	ptrs map[string][]string
}

func (s *stubAuditResolver) LookupMX(_ context.Context, d string) ([]string, error) {
	if v, ok := s.mx[strings.ToLower(d)]; ok {
		return v, nil
	}
	return nil, &net.DNSError{Err: "no mx", IsNotFound: true}
}

func (s *stubAuditResolver) LookupTXT(_ context.Context, h string) ([]string, error) {
	if v, ok := s.txt[strings.ToLower(h)]; ok {
		return v, nil
	}
	return nil, &net.DNSError{Err: "no txt", IsNotFound: true}
}

func (s *stubAuditResolver) LookupIP(_ context.Context, h string) ([]string, error) {
	if v, ok := s.ips[strings.ToLower(h)]; ok {
		return v, nil
	}
	return nil, &net.DNSError{Err: "no a", IsNotFound: true}
}

func (s *stubAuditResolver) LookupAddr(_ context.Context, ip string) ([]string, error) {
	if v, ok := s.ptrs[ip]; ok {
		return v, nil
	}
	return nil, &net.DNSError{Err: "no ptr", IsNotFound: true}
}

func TestRunDeliverabilityAudit8StepsAndBIMIRecord(t *testing.T) {
	rec, err := BuildBIMIDNSRecord("example.com", "https://mail.example.com/logo.svg", "https://mail.example.com/vmc.pem")
	if err != nil || !strings.Contains(rec.Value, "v=BIMI1;") || rec.Name != "default._bimi.example.com" {
		t.Fatalf("unexpected BIMI record: %+v err=%v", rec, err)
	}
	if _, err := BuildBIMIDNSRecord("example.com", "http://insecure.example/logo.svg", ""); err == nil {
		t.Fatalf("expected non-HTTPS BIMI URL to fail validation")
	}

	res := &stubAuditResolver{
		mx: map[string][]string{"example.com": {"mail.example.com"}},
		txt: map[string][]string{
			"example.com":                    {"v=spf1 mx a:mail.example.com ~all"},
			"default._domainkey.example.com": {"v=DKIM1; k=rsa; p=AAA"},
			"k2._domainkey.example.com":      {"v=DKIM1; k=rsa; p=BBB"},
			"_dmarc.example.com":             {"v=DMARC1; p=quarantine"},
			"_mta-sts.example.com":           {"v=STSv1; id=2026112801"},
			"_smtp._tls.example.com":         {"v=TLSRPTv1; rua=mailto:tlsrpt@example.com"},
			"default._bimi.example.com":      {"v=BIMI1; l=https://mail.example.com/logo.svg;"},
		},
		ips:  map[string][]string{"mail.example.com": {"203.0.113.20"}},
		ptrs: map[string][]string{"203.0.113.20": {"mail.example.com"}},
	}

	rep := RunDeliverabilityAudit(context.Background(), res, DeliverabilityAuditInput{
		Domain:         "example.com",
		MailHost:       "mail.example.com",
		ExpectedIP:     "203.0.113.20",
		ActiveSelector: "default",
		StagedSelector: "k2",
		BIMIEnabled:    true,
		BIMISVGURL:     "https://mail.example.com/logo.svg",
	})
	if rep.Passed != 8 || rep.Total != 8 || rep.Score != 100 {
		t.Fatalf("expected 8/8 deliverability checks passing, got passed=%d/%d (%+v)", rep.Passed, rep.Total, rep.Checks)
	}
}

func TestParseTLSRPTGzipAndPlainJSON(t *testing.T) {
	payload := `{
		"organization-name": "Google Inc.",
		"report-id": "rep-tls-01",
		"date-range": {"start-datetime": "2026-11-27T00:00:00Z", "end-datetime": "2026-11-27T23:59:59Z"},
		"policies": [{
			"policy": {"policy-type": "sts", "policy-domain": "example.com"},
			"summary": {"total-successful-session-count": 98, "total-failure-session-count": 2},
			"failure-details": [{"result-type": "certificate-expired", "sending-mta-ip": "198.51.100.1", "failed-session-count": 2}]
		}]
	}`
	var gzBuf bytes.Buffer
	zw := gzip.NewWriter(&gzBuf)
	_, _ = zw.Write([]byte(payload))
	_ = zw.Close()

	items, err := ParseTLSRPTReport(gzBuf.Bytes())
	if err != nil || len(items) != 1 || items[0].SuccessfulCount != 98 || items[0].FailureCount != 2 || items[0].ReportDate != "2026-11-27" {
		t.Fatalf("unexpected TLSRPT parse result: items=%+v err=%v", items, err)
	}
}

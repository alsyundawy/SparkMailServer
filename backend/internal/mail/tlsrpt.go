/*
 * tlsrpt.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
)

const maxTLSRPTPayloadBytes = 8 * 1024 * 1024

// TLSRPTFailureDetail represents one RFC 8460 TLS failure breakdown entry.
type TLSRPTFailureDetail struct {
	ResultType          string `json:"result-type"`
	SendingMTAIP        string `json:"sending-mta-ip"`
	ReceivingMXHostname string `json:"receiving-mx-hostname"`
	ReceivingIP         string `json:"receiving-ip"`
	FailedSessionCount  int64  `json:"failed-session-count"`
	FailureReasonCode   string `json:"failure-reason-code"`
}

// TLSRPTAggregateSummary represents a normalized RFC 8460 report ready for DB storage and UI rendering.
type TLSRPTAggregateSummary struct {
	OrgName         string                `json:"org_name"`
	ReportID        string                `json:"report_id"`
	ReportDate      string                `json:"report_date"`
	PolicyDomain    string                `json:"policy_domain"`
	PolicyType      string                `json:"policy_type"`
	SuccessfulCount int64                 `json:"successful_count"`
	FailureCount    int64                 `json:"failure_count"`
	FailureDetails  []TLSRPTFailureDetail `json:"failure_details"`
}

type rawTLSRPTReport struct {
	OrganizationName string `json:"organization-name"`
	ReportID         string `json:"report-id"`
	DateRange        struct {
		StartDatetime string `json:"start-datetime"`
		EndDatetime   string `json:"end-datetime"`
	} `json:"date-range"`
	Policies []struct {
		Policy struct {
			PolicyType   string `json:"policy-type"`
			PolicyDomain string `json:"policy-domain"`
		} `json:"policy"`
		Summary struct {
			TotalSuccessfulSessionCount int64 `json:"total-successful-session-count"`
			TotalFailureSessionCount    int64 `json:"total-failure-session-count"`
		} `json:"summary"`
		FailureDetails []TLSRPTFailureDetail `json:"failure-details"`
	} `json:"policies"`
}

// ParseTLSRPTReport safely parses RFC 8460 JSON or .json.gz payloads with bounded decompression (CWE-409).
func ParseTLSRPTReport(raw []byte) ([]TLSRPTAggregateSummary, error) {
	if len(raw) == 0 {
		return nil, errors.New("empty TLSRPT payload")
	}
	jsonBytes := raw
	if len(raw) >= 2 && raw[0] == 0x1f && raw[1] == 0x8b {
		gz, err := gzip.NewReader(bytes.NewReader(raw))
		if err != nil {
			return nil, fmt.Errorf("invalid TLSRPT gzip stream: %w", err)
		}
		defer func() { _ = gz.Close() }()
		limited, rErr := io.ReadAll(io.LimitReader(gz, maxTLSRPTPayloadBytes+1))
		if rErr != nil {
			return nil, fmt.Errorf("failed decompressing TLSRPT gzip payload: %w", rErr)
		}
		if len(limited) > maxTLSRPTPayloadBytes {
			return nil, errors.New("TLSRPT decompressed payload exceeds 8 MiB limit")
		}
		jsonBytes = limited
	} else if len(raw) > maxTLSRPTPayloadBytes {
		return nil, errors.New("TLSRPT JSON payload exceeds 8 MiB limit")
	}

	var doc rawTLSRPTReport
	if err := json.Unmarshal(jsonBytes, &doc); err != nil {
		return nil, fmt.Errorf("invalid RFC 8460 TLSRPT JSON: %w", err)
	}
	if len(doc.Policies) == 0 {
		return nil, errors.New("TLSRPT report contains no policy entries")
	}

	reportDate := strings.TrimSpace(doc.DateRange.StartDatetime)
	if len(reportDate) >= 10 {
		reportDate = reportDate[:10]
	}

	out := make([]TLSRPTAggregateSummary, 0, len(doc.Policies))
	for _, pol := range doc.Policies {
		out = append(out, TLSRPTAggregateSummary{
			OrgName:         strings.TrimSpace(doc.OrganizationName),
			ReportID:        strings.TrimSpace(doc.ReportID),
			ReportDate:      reportDate,
			PolicyDomain:    strings.ToLower(strings.TrimSuffix(strings.TrimSpace(pol.Policy.PolicyDomain), ".")),
			PolicyType:      strings.ToLower(strings.TrimSpace(pol.Policy.PolicyType)),
			SuccessfulCount: max(pol.Summary.TotalSuccessfulSessionCount, 0),
			FailureCount:    max(pol.Summary.TotalFailureSessionCount, 0),
			FailureDetails:  pol.FailureDetails,
		})
	}
	return out, nil
}

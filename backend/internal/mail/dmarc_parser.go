/*
 * dmarc_parser.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"strings"
)

type DMARCFeedback struct {
	XMLName  xml.Name `xml:"feedback"`
	Metadata struct {
		OrgName   string `xml:"org_name"`
		ReportID  string `xml:"report_id"`
		DateRange struct {
			Begin int64 `xml:"begin"`
			End   int64 `xml:"end"`
		} `xml:"date_range"`
	} `xml:"report_metadata"`
	PolicyPublished struct {
		Domain string `xml:"domain"`
	} `xml:"policy_published"`
	Records []DMARCRecord `xml:"record"`
}

type DMARCRecord struct {
	Row struct {
		SourceIP        string `xml:"source_ip"`
		Count           int    `xml:"count"`
		PolicyEvaluated struct {
			Disposition string `xml:"disposition"`
			DKIM        string `xml:"dkim"`
			SPF         string `xml:"spf"`
		} `xml:"policy_evaluated"`
	} `xml:"row"`
}

type DMARCSummary struct {
	Domain     string `json:"domain"`
	OrgName    string `json:"org_name"`
	ReportID   string `json:"report_id"`
	BeginUnix  int64  `json:"begin_unix"`
	EndUnix    int64  `json:"end_unix"`
	TotalCount int    `json:"total_count"`
	SPFPass    int    `json:"spf_pass"`
	DKIMPass   int    `json:"dkim_pass"`
}

// ParseDMARCAggregateXML parses RFC 7489 DMARC RUA XML strictly disabling DTD/XXE entity resolution (CWE-611).
func ParseDMARCAggregateXML(rawXML []byte) (*DMARCSummary, error) {
	dec := xml.NewDecoder(io.LimitReader(bytes.NewReader(rawXML), 16*1024*1024))
	// Go encoding/xml never expands external DTD entities by default; explicitly reject DOCTYPE directives as defense-in-depth.
	dec.Entity = map[string]string{}
	dec.Strict = true

	var fb DMARCFeedback
	for {
		tok, err := dec.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("invalid DMARC XML: %w", err)
		}
		if _, isDirective := tok.(xml.Directive); isDirective {
			return nil, errors.New("security violation: XML DOCTYPE/entity directives prohibited in DMARC report (CWE-611)")
		}
	}

	if err := xml.Unmarshal(rawXML, &fb); err != nil {
		return nil, fmt.Errorf("failed decoding DMARC feedback XML: %w", err)
	}
	summary := &DMARCSummary{
		Domain:    strings.ToLower(strings.TrimSpace(fb.PolicyPublished.Domain)),
		OrgName:   strings.TrimSpace(fb.Metadata.OrgName),
		ReportID:  strings.TrimSpace(fb.Metadata.ReportID),
		BeginUnix: fb.Metadata.DateRange.Begin,
		EndUnix:   fb.Metadata.DateRange.End,
	}
	for _, rec := range fb.Records {
		c := max(rec.Row.Count, 0)
		summary.TotalCount += c
		if strings.EqualFold(rec.Row.PolicyEvaluated.SPF, "pass") {
			summary.SPFPass += c
		}
		if strings.EqualFold(rec.Row.PolicyEvaluated.DKIM, "pass") {
			summary.DKIMPass += c
		}
	}
	return summary, nil
}

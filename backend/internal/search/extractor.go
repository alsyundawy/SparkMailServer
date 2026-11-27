/*
 * extractor.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package search

import (
	"bytes"
	"encoding/csv"
	"strings"
	"unicode/utf8"
)

// ExtractSearchableText extracts clean indexable UTF-8 text from plain, HTML, CSV, or raw attachment payloads.
func ExtractSearchableText(contentType string, payload []byte, maxBytes int) string {
	if maxBytes <= 0 {
		maxBytes = 256 * 1024
	}
	if len(payload) > maxBytes {
		payload = payload[:maxBytes]
	}
	ct := strings.ToLower(strings.TrimSpace(contentType))
	switch {
	case strings.Contains(ct, "text/csv"):
		r := csv.NewReader(bytes.NewReader(payload))
		r.FieldsPerRecord = -1
		var rows []string
		for {
			rec, err := r.Read()
			if len(rec) > 0 {
				rows = append(rows, strings.Join(rec, " "))
			}
			if err != nil {
				break
			}
		}
		return strings.TrimSpace(strings.Join(rows, "\n"))
	case strings.Contains(ct, "text/html"):
		return stripHTMLTagsFast(string(payload))
	case strings.HasPrefix(ct, "text/"), strings.Contains(ct, "json"), strings.Contains(ct, "xml"):
		if utf8.Valid(payload) {
			return strings.TrimSpace(string(payload))
		}
		return strings.ToValidUTF8(string(payload), " ")
	default:
		// Binary formats (PDF/DOCX): extract contiguous printable ASCII/UTF-8 runs bounded cleanly
		return extractPrintableRuns(payload)
	}
}

func stripHTMLTagsFast(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	inTag := false
	for i := 0; i < len(s); i++ {
		switch s[i] {
		case '<':
			inTag = true
			b.WriteByte(' ')
		case '>':
			inTag = false
		default:
			if !inTag {
				b.WriteByte(s[i])
			}
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

func extractPrintableRuns(data []byte) string {
	var out strings.Builder
	var run []byte
	flush := func() {
		if len(run) >= 4 {
			if out.Len() > 0 {
				out.WriteByte(' ')
			}
			out.Write(run)
		}
		run = run[:0]
	}
	for _, b := range data {
		if b >= 32 && b < 127 {
			run = append(run, b)
		} else {
			flush()
		}
	}
	flush()
	return out.String()
}

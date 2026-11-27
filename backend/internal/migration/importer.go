/*
 * importer.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package migration

import (
	"encoding/csv"
	"io"
	"net/mail"
	"regexp"
	"strings"
)

type ImportedMailboxSpec struct {
	Email       string `json:"email"`
	DisplayName string `json:"display_name"`
	QuotaMB     int64  `json:"quota_mb"`
}

// ParseZimbraAccountCSV parses Zimbra CLI/zmprov exported CSV rows (`email,display_name,quota_mb`) cleanly.
func ParseZimbraAccountCSV(rawCSV string) ([]ImportedMailboxSpec, error) {
	r := csv.NewReader(strings.NewReader(rawCSV))
	r.FieldsPerRecord = -1
	var out []ImportedMailboxSpec
	for {
		rec, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, err
		}
		if len(rec) < 1 {
			continue
		}
		addr, pErr := mail.ParseAddress(strings.TrimSpace(rec[0]))
		if pErr != nil {
			continue
		}
		disp := ""
		if len(rec) >= 2 {
			disp = strings.TrimSpace(rec[1])
		}
		out = append(out, ImportedMailboxSpec{
			Email:       strings.ToLower(addr.Address),
			DisplayName: disp,
			QuotaMB:     5120,
		})
	}
	return out, nil
}

var iredmailInsertRegex = regexp.MustCompile(`'([a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+)'`)

// ExtractIRedMailMailboxEmails extracts unique mailbox email addresses cleanly from an iRedMail vmail SQL dump.
func ExtractIRedMailMailboxEmails(sqlDump string) []string {
	seen := make(map[string]bool)
	var out []string
	for _, m := range iredmailInsertRegex.FindAllStringSubmatch(sqlDump, -1) {
		e := strings.ToLower(m[1])
		if !seen[e] {
			seen[e] = true
			out = append(out, e)
		}
	}
	return out
}

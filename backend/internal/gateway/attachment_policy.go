/*
 * attachment_policy.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package gateway

import (
	"bytes"
	"context"
	"fmt"
	"path/filepath"
	"strings"
)

var dangerousMagicSignatures = []struct {
	Name   string
	Prefix []byte
}{
	{Name: "PE/MZ Executable", Prefix: []byte{0x4d, 0x5a}},
	{Name: "ELF Binary", Prefix: []byte{0x7f, 0x45, 0x4c, 0x46}},
	{Name: "Mach-O Binary", Prefix: []byte{0xcf, 0xfa, 0xed, 0xfe}},
}

// InspectAttachmentSafety detects dangerous executable magic bytes & blocked extensions regardless of spoofing (`SMS-704`).
func InspectAttachmentSafety(filename string, payload []byte) (safe bool, reason string) {
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(filename)))
	switch ext {
	case ".exe", ".scr", ".bat", ".cmd", ".com", ".pif", ".vbs", ".js", ".hta", ".msi":
		return false, fmt.Sprintf("prohibited extension %s", ext)
	}
	for _, sig := range dangerousMagicSignatures {
		if len(payload) >= len(sig.Prefix) && bytes.HasPrefix(payload, sig.Prefix) {
			return false, fmt.Sprintf("spoofed executable magic bytes (%s) in %s", sig.Name, filename)
		}
	}
	return true, ""
}

// VerifyRecipientSQL checks whether rcptEmail belongs to an active local mailbox, alias, or distribution list (`SMS-803`).
func VerifyRecipientSQL(ctx context.Context, lookupExists func(context.Context, string) (bool, error), rcptEmail string) (code int, detail string) {
	exists, err := lookupExists(ctx, strings.ToLower(strings.TrimSpace(rcptEmail)))
	if err != nil {
		return 450, "temporary lookup timeout; retry later"
	}
	if !exists {
		return 550, "5.1.1 Recipient address rejected: User unknown"
	}
	return 250, "2.1.5 Ok"
}

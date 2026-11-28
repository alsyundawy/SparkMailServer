/*
 * smtp_outbound_guard.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"errors"
	"fmt"
	"net/mail"
	"strings"
)

// ValidateOutboundSubmission enforces strict RFC 5322 address hygiene and rejects CRLF header injection (CWE-93).
func ValidateOutboundSubmission(from string, to []string, subject string) error {
	if strings.ContainsAny(subject, "\r\n\x00") {
		return errors.New("security violation: header injection characters rejected in Subject")
	}
	if _, err := mail.ParseAddress(strings.TrimSpace(from)); err != nil {
		return fmt.Errorf("invalid sender address: %w", err)
	}
	if len(to) == 0 {
		return errors.New("at least one recipient is required")
	}
	for _, rcpt := range to {
		if strings.ContainsAny(rcpt, "\r\n\x00") {
			return errors.New("security violation: header injection rejected in recipient")
		}
		if _, err := mail.ParseAddress(strings.TrimSpace(rcpt)); err != nil {
			return fmt.Errorf("invalid recipient %q: %w", rcpt, err)
		}
	}
	return nil
}

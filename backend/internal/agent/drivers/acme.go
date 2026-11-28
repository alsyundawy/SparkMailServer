/*
 * acme.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

const certbotBin = "/usr/bin/certbot"

// IssueSSLCertificate provisions ACME TLS certificates for HTTP-01 webroot or DNS-01 webhook wildcards.
func IssueSSLCertificate(ctx context.Context, domainName, challengeType string, wildcard bool) error {
	if err := ValidateDomain(domainName); err != nil {
		return err
	}
	dom := strings.ToLower(strings.TrimSpace(domainName))
	ch := strings.ToLower(strings.TrimSpace(challengeType))
	if ch == "" {
		ch = "http-01"
	}

	args := []string{
		"certonly",
		"--non-interactive",
		"--agree-tos",
		"--keep-until-expiring",
		"--deploy-hook", "/usr/bin/systemctl reload sparkmail-proxy sparkmail-mta sparkmail-store || /usr/bin/systemctl reload nginx postfix dovecot",
		"-d", dom,
	}
	if wildcard {
		args = append(args, "-d", "*."+dom)
		ch = "dns-01"
	}

	switch ch {
	case "http-01":
		args = append(args, "--webroot", "-w", "/var/www/sparkmail-acme")
	case "dns-01":
		args = append(args, "--manual", "--preferred-challenges", "dns",
			"--manual-auth-hook", "/usr/libexec/sparkmail/certbot-dns-auth",
			"--manual-cleanup-hook", "/usr/libexec/sparkmail/certbot-dns-cleanup")
	default:
		return fmt.Errorf("unsupported ACME challenge type %q", challengeType)
	}

	if _, err := execsafe.RunDirect(ctx, 3*time.Minute, certbotBin, args...); err != nil {
		return fmt.Errorf("certbot issuance failed for %s: %w", dom, err)
	}
	return nil
}

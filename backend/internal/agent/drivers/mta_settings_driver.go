/*
 * mta_settings_driver.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/execsafe"
)

var (
	validMTAHostRegex   = regexp.MustCompile(`^[a-zA-Z0-9.-]+$`)
	validPolicyURLRegex = regexp.MustCompile(`^[a-zA-Z0-9._:\-\/]+$`)
)

// RenderMTAMainCFDirectives compiles Postfix main.cf directives from Zimbra-parity MTA configuration.
func RenderMTAMainCFDirectives(req *agentv1.SyncMTAGlobalSettingsRequest) ([]string, error) {
	if req == nil {
		return nil, errors.New("nil sync mta request")
	}

	var directives []string

	// 1. Milter configuration
	if req.GetMilterEnabled() {
		port := req.GetMilterBindPort()
		if port <= 0 || port > 65535 {
			port = 10026
		}
		milterURL := fmt.Sprintf("inet:127.0.0.1:%d", port)
		directives = append(directives,
			"milter_default_action = accept",
			"milter_protocol = 6",
			"smtpd_milters = "+milterURL,
			"non_smtpd_milters = "+milterURL,
		)
	} else {
		directives = append(directives,
			"smtpd_milters =",
			"non_smtpd_milters =",
		)
	}

	// 2. Message Size Limits
	maxKB := req.GetMaxMessageSizeKb()
	if maxKB <= 0 {
		maxKB = 51200 // 50MB default
	}
	bytesLimit := int64(maxKB) * 1024
	directives = append(directives, fmt.Sprintf("message_size_limit = %d", bytesLimit))

	// 3. Client Restrictions & RBLs / RHSBLs
	var clientRestrictions []string
	clientRestrictions = append(clientRestrictions, "permit_mynetworks", "permit_sasl_authenticated")
	if req.GetRejectUnknownClientHostname() {
		clientRestrictions = append(clientRestrictions, "reject_unknown_client_hostname")
	}
	if req.GetRejectUnknownReverseClientHostname() {
		clientRestrictions = append(clientRestrictions, "reject_unknown_reverse_client_hostname")
	}
	for _, rbl := range req.GetClientRbls() {
		clean := strings.TrimSpace(rbl)
		if clean != "" && validMTAHostRegex.MatchString(clean) {
			clientRestrictions = append(clientRestrictions, "reject_rbl_client "+clean)
		}
	}
	for _, rhsbl := range req.GetClientRhsbls() {
		clean := strings.TrimSpace(rhsbl)
		if clean != "" && validMTAHostRegex.MatchString(clean) {
			clientRestrictions = append(clientRestrictions, "reject_rhsbl_client "+clean)
		}
	}
	for _, rrhsbl := range req.GetReverseClientRhsbls() {
		clean := strings.TrimSpace(rrhsbl)
		if clean != "" && validMTAHostRegex.MatchString(clean) {
			clientRestrictions = append(clientRestrictions, "reject_rhsbl_reverse_client "+clean)
		}
	}
	clientRestrictions = append(clientRestrictions, "permit")
	directives = append(directives, "smtpd_client_restrictions = "+strings.Join(clientRestrictions, ", "))

	// 4. HELO Restrictions
	var heloRestrictions []string
	if req.GetRejectInvalidHeloHostname() {
		heloRestrictions = append(heloRestrictions, "reject_invalid_helo_hostname")
	}
	if req.GetRejectNonFqdnHeloHostname() {
		heloRestrictions = append(heloRestrictions, "reject_non_fqdn_helo_hostname")
	}
	if req.GetRejectUnknownHeloHostname() {
		heloRestrictions = append(heloRestrictions, "reject_unknown_helo_hostname")
	}
	heloRestrictions = append(heloRestrictions, "permit")
	directives = append(directives, "smtpd_helo_restrictions = "+strings.Join(heloRestrictions, ", "))

	// 5. Sender Restrictions
	var senderRestrictions []string
	if req.GetRejectNonFqdnSender() {
		senderRestrictions = append(senderRestrictions, "reject_non_fqdn_sender")
	}
	if req.GetRejectUnknownSenderDomain() {
		senderRestrictions = append(senderRestrictions, "reject_unknown_sender_domain")
	}
	for _, srhsbl := range req.GetSenderRhsbls() {
		clean := strings.TrimSpace(srhsbl)
		if clean != "" && validMTAHostRegex.MatchString(clean) {
			senderRestrictions = append(senderRestrictions, "reject_rhsbl_sender "+clean)
		}
	}
	senderRestrictions = append(senderRestrictions, "permit")
	directives = append(directives, "smtpd_sender_restrictions = "+strings.Join(senderRestrictions, ", "))

	// 6. Policy Service Checks in smtpd_recipient_restrictions
	var recipRestrictions []string
	recipRestrictions = append(recipRestrictions,
		"permit_mynetworks",
		"permit_sasl_authenticated",
		"reject_unauth_destination",
	)
	for _, pol := range req.GetPolicyServiceUrls() {
		clean := strings.TrimSpace(pol)
		if clean != "" && validPolicyURLRegex.MatchString(clean) {
			recipRestrictions = append(recipRestrictions, "check_policy_service "+clean)
		}
	}
	recipRestrictions = append(recipRestrictions, "permit")
	directives = append(directives, "smtpd_recipient_restrictions = "+strings.Join(recipRestrictions, ", "))

	return directives, nil
}

// SyncMTAGlobalSettings applies Zimbra MTA configuration into Postfix main.cf and safely reloads the daemon.
func SyncMTAGlobalSettings(ctx context.Context, req *agentv1.SyncMTAGlobalSettingsRequest, skipReload bool) error {
	directives, err := RenderMTAMainCFDirectives(req)
	if err != nil {
		return err
	}

	if skipReload {
		return nil
	}

	postconf := firstAllowedBinary("/opt/sparkmail/postfix/sbin/postconf", "/usr/sbin/postconf")
	if postconf == "" {
		return nil // Non-Linux or non-MTA test environment
	}

	args := append([]string{"-e"}, directives...)
	if _, err := execsafe.RunDirect(ctx, 15*time.Second, postconf, args...); err != nil {
		return fmt.Errorf("postconf apply failed: %w", err)
	}

	postfix := firstAllowedBinary("/opt/sparkmail/postfix/sbin/postfix", "/usr/sbin/postfix")
	if postfix != "" {
		if _, err := execsafe.RunDirect(ctx, 10*time.Second, postfix, "check"); err != nil {
			return fmt.Errorf("postfix check failed after MTA settings update: %w", err)
		}
	}

	_ = reloadPreferredServiceUnit(ctx, "sparkmail-mta", "postfix")
	return nil
}

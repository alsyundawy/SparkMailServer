/*
 * dovecot_driver.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

// ParseDoveadmQuotaOutput parses `doveadm quota get -u *@domain` tab/space output cleanly.
func ParseDoveadmQuotaOutput(raw string) []*agentv1.MailboxQuotaUsageItem {
	byEmail := make(map[string]*agentv1.MailboxQuotaUsageItem)
	var order []string
	for line := range strings.SplitSeq(strings.TrimSpace(raw), "\n") {
		fields := strings.Fields(strings.TrimSpace(line))
		if len(fields) < 5 || strings.EqualFold(fields[0], "Username") {
			continue
		}
		email := strings.ToLower(fields[0])
		item, ok := byEmail[email]
		if !ok {
			item = &agentv1.MailboxQuotaUsageItem{Email: email}
			byEmail[email] = item
			order = append(order, email)
		}
		val, _ := strconv.ParseUint(fields[3], 10, 64)
		limit, _ := strconv.ParseUint(fields[4], 10, 64)
		switch strings.ToUpper(fields[2]) {
		case "STORAGE":
			item.UsedMb = float64(val) / 1024.0
			item.QuotaMb = limit / 1024
		case "MESSAGE":
			item.MessageCount = val
		}
	}
	out := make([]*agentv1.MailboxQuotaUsageItem, 0, len(order))
	for _, k := range order {
		out = append(out, byEmail[k])
	}
	return out
}

// GetMailboxQuotaUsage queries live Dovecot storage and message counts for a mail domain.
func GetMailboxQuotaUsage(ctx context.Context, domainName string) ([]*agentv1.MailboxQuotaUsageItem, error) {
	if err := ValidateDomain(domainName); err != nil {
		return nil, err
	}
	pattern := "*@" + strings.ToLower(strings.TrimSpace(domainName))
	out, err := execsafe.RunDirect(ctx, 10*time.Second, activeDoveadmBin(), "quota", "get", "-u", pattern)
	if err != nil {
		return nil, fmt.Errorf("doveadm quota query failed: %w", err)
	}
	return ParseDoveadmQuotaOutput(out), nil
}

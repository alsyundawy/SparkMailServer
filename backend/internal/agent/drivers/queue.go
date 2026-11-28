/*
 * queue.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"time"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/execsafe"
)

func postqueueBinPath() string {
	return firstAllowedBinary("/opt/sparkmail/postfix/sbin/postqueue", "/usr/sbin/postqueue")
}

func postsuperBinPath() string {
	return firstAllowedBinary("/opt/sparkmail/postfix/sbin/postsuper", "/usr/sbin/postsuper")
}

func postcatBinPath() string {
	return firstAllowedBinary("/opt/sparkmail/postfix/sbin/postcat", "/usr/sbin/postcat")
}

var validQueueIDRegex = regexp.MustCompile(`^[A-Za-z0-9]{6,20}$`)

type postqueueJSONEntry struct {
	QueueName   string `json:"queue_name"`
	QueueID     string `json:"queue_id"`
	ArrivalTime int64  `json:"arrival_time"`
	MessageSize int64  `json:"message_size"`
	Sender      string `json:"sender"`
	Recipients  []struct {
		Address     string `json:"address"`
		DelayReason string `json:"delay_reason"`
	} `json:"recipients"`
}

// ParsePostqueueJSON parses NDJSON output produced by `postqueue -j`.
func ParsePostqueueJSON(raw string) ([]*agentv1.PostfixQueueItem, error) {
	var items []*agentv1.PostfixQueueItem
	for line := range strings.SplitSeq(strings.TrimSpace(raw), "\n") {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}
		var entry postqueueJSONEntry
		if err := json.Unmarshal([]byte(trimmed), &entry); err != nil {
			return nil, fmt.Errorf("invalid postqueue json line: %w", err)
		}
		recip := ""
		reason := ""
		if len(entry.Recipients) > 0 {
			recip = entry.Recipients[0].Address
			reason = entry.Recipients[0].DelayReason
		}
		items = append(items, &agentv1.PostfixQueueItem{
			QueueId:     entry.QueueID,
			QueueName:   entry.QueueName,
			ArrivalTime: entry.ArrivalTime,
			MessageSize: entry.MessageSize,
			Sender:      entry.Sender,
			Recipient:   recip,
			DelayReason: reason,
		})
	}
	return items, nil
}

// ManagePostfixQueue lists, flushes, holds, releases, or deletes Postfix queue items safely.
func ManagePostfixQueue(ctx context.Context, action, queueID string) (*agentv1.ManagePostfixQueueResponse, error) {
	act := strings.ToLower(strings.TrimSpace(action))
	resp := &agentv1.ManagePostfixQueueResponse{Success: true}

	if act == "list" || act == "" {
		out, err := execsafe.RunDirect(ctx, 10*time.Second, postqueueBinPath(), "-j")
		if err != nil {
			return nil, err
		}
		items, pErr := ParsePostqueueJSON(out)
		if pErr != nil {
			return nil, pErr
		}
		resp.Items = items
		return resp, nil
	}

	if act == "flush" {
		if _, err := execsafe.RunDirect(ctx, 10*time.Second, postqueueBinPath(), "-f"); err != nil {
			return nil, err
		}
		resp.Message = "queue flush initiated"
		return resp, nil
	}

	if act == "repair" {
		if _, err := execsafe.RunDirect(ctx, 15*time.Second, postsuperBinPath(), "-s"); err != nil {
			return nil, err
		}
		resp.Message = "queue structure checked and repaired"
		return resp, nil
	}

	qid := strings.TrimSpace(queueID)
	if !validQueueIDRegex.MatchString(qid) {
		return nil, fmt.Errorf("invalid postfix queue_id %q", queueID)
	}

	if act == "inspect" {
		out, err := execsafe.RunDirect(ctx, 10*time.Second, postcatBinPath(), "-q", qid)
		if err != nil {
			return nil, fmt.Errorf("postcat failed for %s: %w", qid, err)
		}
		if len(out) > 65536 {
			out = out[:65536] + "\n... [truncated at 64KB for safety]"
		}
		resp.InspectOutput = out
		resp.Message = fmt.Sprintf("inspected queue item %s", qid)
		return resp, nil
	}

	var flag string
	switch act {
	case "hold":
		flag = "-h"
	case "release":
		flag = "-H"
	case "delete":
		flag = "-d"
	case "requeue":
		flag = "-r"
	default:
		return nil, fmt.Errorf("unsupported postfix queue action %q", action)
	}
	if _, err := execsafe.RunDirect(ctx, 10*time.Second, postsuperBinPath(), flag, qid); err != nil {
		return nil, err
	}
	resp.Message = fmt.Sprintf("queue item %s %s completed", qid, act)
	return resp, nil
}

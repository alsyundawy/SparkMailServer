/*
 * routing_repo.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package core

import (
	"context"
	"encoding/json"
	"fmt"
	"net/mail"
	"strings"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/drivers"
	"github.com/google/uuid"
)

type AliasRecord struct {
	ID                string   `json:"id"`
	DomainID          string   `json:"domain_id"`
	DomainName        string   `json:"domain_name"`
	SourceLocalPart   string   `json:"source_local_part"`
	DestinationEmails []string `json:"destination_emails"`
	KeepLocalCopy     bool     `json:"keep_local_copy"`
	SenderBCC         string   `json:"sender_bcc"`
	RecipientBCC      string   `json:"recipient_bcc"`
	Active            bool     `json:"active"`
}

// AliasUpsertInput holds alias provisioning parameters cleanly.
type AliasUpsertInput struct {
	DomainID        string
	SourceLocalPart string
	Destinations    []string
	KeepLocalCopy   bool
	SenderBCC       string
	RecipientBCC    string
	Active          bool
}

func validateAliasDestinations(srcEmail string, destinations []string) ([]string, error) {
	cleanDests := make([]string, 0, len(destinations))
	for _, rawDest := range destinations {
		parsed, err := mail.ParseAddress(strings.TrimSpace(rawDest))
		if err != nil {
			return nil, fmt.Errorf("invalid destination email %q", rawDest)
		}
		destEmail := strings.ToLower(parsed.Address)
		if destEmail == srcEmail {
			return nil, fmt.Errorf("routing loop detected: %s cannot forward to itself", srcEmail)
		}
		cleanDests = append(cleanDests, destEmail)
	}
	if len(cleanDests) == 0 {
		return nil, fmt.Errorf("alias requires at least one destination")
	}
	return cleanDests, nil
}

// UpsertAliasWithCycleCheck rejects self-loops and transitive alias loops (e.g. a->b->a) cleanly.
func (r *Repo) UpsertAliasWithCycleCheck(ctx context.Context, in AliasUpsertInput) (*AliasRecord, error) {
	if err := drivers.ValidateLocalPart(in.SourceLocalPart); err != nil {
		return nil, err
	}
	var domName string
	if err := r.Store.QueryRow(ctx, `SELECT domain_name FROM domains WHERE id = ?`, in.DomainID).Scan(&domName); err != nil {
		return nil, fmt.Errorf("domain lookup failed: %w", err)
	}
	localClean := strings.ToLower(strings.TrimSpace(in.SourceLocalPart))
	srcEmail := localClean + "@" + strings.ToLower(domName)

	cleanDests, err := validateAliasDestinations(srcEmail, in.Destinations)
	if err != nil {
		return nil, err
	}

	graph, err := r.loadActiveAliasGraph(ctx)
	if err != nil {
		return nil, err
	}

	graph[srcEmail] = cleanDests
	if hasReachablePath(graph, cleanDests, srcEmail) {
		return nil, fmt.Errorf("transitive alias forwarding loop detected targeting %s", srcEmail)
	}

	destJSON, err := json.Marshal(cleanDests)
	if err != nil {
		return nil, err
	}
	aliasID := uuid.NewString()
	_, err = r.Store.Exec(ctx,
		`INSERT INTO aliases (id, domain_id, source_local_part, destination_emails_json, keep_local_copy, sender_bcc, recipient_bcc, active)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(domain_id, source_local_part) DO UPDATE SET
			destination_emails_json = excluded.destination_emails_json,
			keep_local_copy = excluded.keep_local_copy,
			sender_bcc = excluded.sender_bcc,
			recipient_bcc = excluded.recipient_bcc,
			active = excluded.active`,
		aliasID, in.DomainID, localClean, string(destJSON),
		in.KeepLocalCopy, strings.ToLower(strings.TrimSpace(in.SenderBCC)), strings.ToLower(strings.TrimSpace(in.RecipientBCC)), in.Active,
	)
	if err != nil {
		return nil, err
	}
	return &AliasRecord{
		ID:                aliasID,
		DomainID:          in.DomainID,
		DomainName:        domName,
		SourceLocalPart:   localClean,
		DestinationEmails: cleanDests,
		KeepLocalCopy:     in.KeepLocalCopy,
		SenderBCC:         in.SenderBCC,
		RecipientBCC:      in.RecipientBCC,
		Active:            in.Active,
	}, nil
}

func (r *Repo) loadActiveAliasGraph(ctx context.Context) (map[string][]string, error) {
	graph := make(map[string][]string)
	rows, err := r.Store.Query(ctx,
		`SELECT d.domain_name, a.source_local_part, a.destination_emails_json
		 FROM aliases a JOIN domains d ON d.id = a.domain_id WHERE a.active = ?`,
		true,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var dn, slp, destJSON string
		if sErr := rows.Scan(&dn, &slp, &destJSON); sErr != nil {
			return nil, sErr
		}
		var dList []string
		_ = json.Unmarshal([]byte(destJSON), &dList)
		graph[strings.ToLower(slp+"@"+dn)] = dList
	}
	return graph, rows.Err()
}

func hasReachablePath(graph map[string][]string, starts []string, target string) bool {
	visited := make(map[string]bool)
	queue := append([]string(nil), starts...)
	for len(queue) > 0 {
		curr := queue[0]
		queue = queue[1:]
		if curr == target {
			return true
		}
		if visited[curr] {
			continue
		}
		visited[curr] = true
		queue = append(queue, graph[curr]...)
	}
	return false
}

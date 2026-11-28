/*
 * audit.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package core

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"sync"

	"github.com/google/uuid"
)

const genesisAuditHash = "0000000000000000000000000000000000000000000000000000000000000000"

var auditAppendMu sync.Mutex

type AuditEvent struct {
	ID             string `json:"id"`
	SeqNum         int64  `json:"seq_num"`
	ActorAccountID string `json:"actor_account_id"`
	ActorEmail     string `json:"actor_email"`
	Action         string `json:"action"`
	ResourceType   string `json:"resource_type"`
	ResourceID     string `json:"resource_id"`
	IPAddress      string `json:"ip_address"`
	DetailJSON     string `json:"detail_json"`
	PrevHash       string `json:"prev_hash"`
	EntryHash      string `json:"entry_hash"`
}

// AuditEventInput defines normalized inputs for appending an audit log entry.
type AuditEventInput struct {
	ActorID      string
	ActorEmail   string
	Action       string
	ResourceType string
	ResourceID   string
	IPAddress    string
	Detail       any
}

type auditHashInput struct {
	SeqNum       int64
	PrevHash     string
	ActorID      string
	ActorEmail   string
	Action       string
	ResourceType string
	ResourceID   string
	IPAddress    string
	DetailJSON   string
}

func computeAuditEntryHash(in auditHashInput) string {
	payload := fmt.Sprintf("%d|%s|%s|%s|%s|%s|%s|%s|%s",
		in.SeqNum, in.PrevHash, in.ActorID, in.ActorEmail, in.Action,
		in.ResourceType, in.ResourceID, in.IPAddress, in.DetailJSON)
	sum := sha256.Sum256([]byte(payload))
	return hex.EncodeToString(sum[:])
}

// AppendAuditLog writes an immutable SHA-256 hash-chained audit event linked cryptographically to the previous event.
func (r *Repo) AppendAuditLog(ctx context.Context, in AuditEventInput) (*AuditEvent, error) {
	auditAppendMu.Lock()
	defer auditAppendMu.Unlock()

	detailStr := "{}"
	if in.Detail != nil {
		raw, err := json.Marshal(in.Detail)
		if err != nil {
			return nil, err
		}
		detailStr = string(raw)
	}

	var prevSeq int64
	var prevHash string
	err := r.Store.QueryRow(ctx, `SELECT seq_num, entry_hash FROM audit_logs ORDER BY seq_num DESC LIMIT 1`).Scan(&prevSeq, &prevHash)
	if errors.Is(err, sql.ErrNoRows) {
		prevSeq = 0
		prevHash = genesisAuditHash
	} else if err != nil {
		return nil, err
	}

	nextSeq := prevSeq + 1
	entryHash := computeAuditEntryHash(auditHashInput{
		SeqNum:       nextSeq,
		PrevHash:     prevHash,
		ActorID:      in.ActorID,
		ActorEmail:   in.ActorEmail,
		Action:       in.Action,
		ResourceType: in.ResourceType,
		ResourceID:   in.ResourceID,
		IPAddress:    in.IPAddress,
		DetailJSON:   detailStr,
	})
	ev := &AuditEvent{
		ID:             uuid.NewString(),
		SeqNum:         nextSeq,
		ActorAccountID: in.ActorID,
		ActorEmail:     in.ActorEmail,
		Action:         in.Action,
		ResourceType:   in.ResourceType,
		ResourceID:     in.ResourceID,
		IPAddress:      in.IPAddress,
		DetailJSON:     detailStr,
		PrevHash:       prevHash,
		EntryHash:      entryHash,
	}

	_, err = r.Store.Exec(ctx,
		`INSERT INTO audit_logs (id, seq_num, actor_account_id, actor_email, action, resource_type, resource_id, ip_address, detail_json, prev_hash, entry_hash)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		ev.ID, ev.SeqNum, ev.ActorAccountID, ev.ActorEmail, ev.Action, ev.ResourceType, ev.ResourceID, ev.IPAddress, ev.DetailJSON, ev.PrevHash, ev.EntryHash,
	)
	if err != nil {
		return nil, err
	}
	return ev, nil
}

// VerifyAuditLogChain walks every record sequentially verifying prev_hash continuity and SHA-256 integrity.
func (r *Repo) VerifyAuditLogChain(ctx context.Context) (count int, valid bool, brokenAtSeq int64, err error) {
	rows, err := r.Store.Query(ctx,
		`SELECT seq_num, actor_account_id, actor_email, action, resource_type, resource_id, ip_address, detail_json, prev_hash, entry_hash
		 FROM audit_logs ORDER BY seq_num ASC`,
	)
	if err != nil {
		return 0, false, 0, err
	}
	defer func() { _ = rows.Close() }()

	expectedPrev := genesisAuditHash
	expectedSeq := int64(1)
	for rows.Next() {
		var seq int64
		var actorID, actorEmail, action, resType, resID, ip, detail, prev, hash string
		if sErr := rows.Scan(&seq, &actorID, &actorEmail, &action, &resType, &resID, &ip, &detail, &prev, &hash); sErr != nil {
			return count, false, seq, sErr
		}
		count++
		if seq != expectedSeq || prev != expectedPrev {
			return count, false, seq, nil
		}
		computed := computeAuditEntryHash(auditHashInput{
			SeqNum: seq, PrevHash: prev, ActorID: actorID, ActorEmail: actorEmail,
			Action: action, ResourceType: resType, ResourceID: resID, IPAddress: ip, DetailJSON: detail,
		})
		if computed != hash {
			return count, false, seq, nil
		}
		expectedPrev = hash
		expectedSeq++
	}
	return count, true, 0, rows.Err()
}

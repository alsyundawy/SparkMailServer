/*
 * engine.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package policyd

import (
	"context"
	"fmt"
	"strings"
	"sync/atomic"
	"time"

	"github.com/google/uuid"
	"mail-hostname/backend/internal/web/store"
)

// PolicyRequest carries all Postfix smtpd_access_policy protocol attributes.
type PolicyRequest struct {
	Request           string `json:"request"`
	ProtocolState     string `json:"protocol_state"`
	ClientAddress     string `json:"client_address"`
	ClientName        string `json:"client_name"`
	ReverseClientName string `json:"reverse_client_name"`
	HeloName          string `json:"helo_name"`
	Sender            string `json:"sender"`
	Recipient         string `json:"recipient"`
	Size              int64  `json:"size"`
	SASLUsername      string `json:"sasl_username"`
	SASLSender        string `json:"sasl_sender"`
	QueueID           string `json:"queue_id"`
}

// PolicyDecision summarizes mtpolicyd pipeline verdict + Postfix action string.
type PolicyDecision struct {
	Action    string   `json:"action"`
	Verdict   string   `json:"verdict"`
	Stage     string   `json:"stage"`
	Score     float64  `json:"score"`
	Reasons   []string `json:"reasons"`
	IPPrefix  string   `json:"ip_prefix"`
	DryRun    bool     `json:"dry_run"`
	LatencyMS int64    `json:"latency_ms"`
}

// Engine unifies policyd-weight, cbpolicyd, postgrey, Greyfix, and mtpolicyd in one modular pipeline.
type Engine struct {
	DB          *store.Store
	Resolver    DNSResolver
	Cache       *WeightCache
	NowFunc     func() time.Time
	ThreatCheck func(ctx context.Context, senderDomain string) (matched bool, feed string)

	EvaluatedCount atomic.Int64
	DeferredCount  atomic.Int64
	RejectedCount  atomic.Int64
}

// NewEngine builds an initialized multi-module sparkmail-policyd engine.
func NewEngine(db *store.Store, resolver DNSResolver) *Engine {
	if resolver == nil {
		resolver = NewUnboundResolver("127.0.0.1:53")
	}
	return &Engine{
		DB:       db,
		Resolver: resolver,
		Cache:    NewWeightCache(),
		NowFunc:  func() time.Time { return time.Now().UTC() },
	}
}

func (e *Engine) now() time.Time {
	if e.NowFunc != nil {
		return e.NowFunc()
	}
	return time.Now().UTC()
}

func (e *Engine) finalizeDecision(ctx context.Context, cfg PolicySettings, req PolicyRequest, dec PolicyDecision) PolicyDecision {
	e.EvaluatedCount.Add(1)
	if strings.HasPrefix(dec.Verdict, "DEFER") {
		e.DeferredCount.Add(1)
	} else if dec.Verdict == "REJECT" {
		e.RejectedCount.Add(1)
	}
	if cfg.DryRun && dec.Action != "DUNNO" && !strings.HasPrefix(dec.Action, "PREPEND ") {
		dec.DryRun = true
		dec.Action = fmt.Sprintf("PREPEND X-SparkMail-Policyd-DryRun: verdict=%s stage=%s score=%.2f", dec.Verdict, dec.Stage, dec.Score)
	}
	if e.DB != nil {
		_, _ = e.DB.Exec(ctx,
			`INSERT INTO policyd_events (id, client_address, ip_prefix, sender, recipient, sasl_username, stage, verdict, score, reason, dry_run, latency_ms)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			uuid.NewString(), req.ClientAddress, dec.IPPrefix, NormalizeEmailAddress(req.Sender),
			NormalizeEmailAddress(req.Recipient), req.SASLUsername, dec.Stage, dec.Verdict,
			dec.Score, strings.Join(dec.Reasons, "; "), dec.DryRun, dec.LatencyMS,
		)
	}
	return dec
}

func (e *Engine) evaluateACLAndQuota(
	ctx context.Context,
	cfg PolicySettings,
	req PolicyRequest,
	ipPrefix string,
	now time.Time,
	dec *PolicyDecision,
) bool {
	if listVerdict, listReason := CheckPolicyAccessLists(ctx, e.DB, req); listVerdict == "blacklist" {
		dec.Verdict = "REJECT"
		dec.Stage = "cbpolicyd_acl"
		dec.Reasons = []string{listReason}
		dec.Action = "REJECT 554 5.7.1 Access denied by SparkMail policy (" + listReason + ")"
		return true
	} else if listVerdict == "whitelist" {
		dec.Stage = "cbpolicyd_whitelist"
		dec.Reasons = []string{listReason}
		dec.Action = "PREPEND X-SparkMail-Policyd: stage=whitelist score=0.00"
		return true
	}

	scope := strings.TrimSpace(req.SASLUsername)
	if scope == "" {
		scope = ipPrefix
	}
	if exceeded, _, _, qReason, qErr := CheckAndIncrementQuota(ctx, e.DB, scope, req.Size, cfg, now); qErr == nil && exceeded {
		dec.Verdict = "DEFER_IF_PERMIT"
		dec.Stage = "cbpolicyd_quota"
		dec.Reasons = []string{qReason}
		dec.Action = "DEFER_IF_PERMIT 451 4.7.1 Rate limit exceeded: " + qReason
		return true
	}

	if cfg.BypassSASLAuth && strings.TrimSpace(req.SASLUsername) != "" {
		dec.Stage = "sasl_authenticated"
		dec.Reasons = []string{"sasl_user:" + req.SASLUsername}
		dec.Action = "PREPEND X-SparkMail-Policyd: stage=sasl_bypass score=0.00"
		return true
	}
	return false
}

func (e *Engine) evaluateWeightsAndGreylist(
	ctx context.Context,
	cfg PolicySettings,
	req PolicyRequest,
	now time.Time,
	dec *PolicyDecision,
) bool {
	score, reasons := EvaluateWeights(ctx, req, cfg, e.Resolver, e.Cache)
	if cfg.ThreatIntelEnabled && e.ThreatCheck != nil && cfg.ThreatIntelPenalty > 0 {
		if _, senderDom, ok := strings.Cut(NormalizeEmailAddress(req.Sender), "@"); ok && senderDom != "" {
			if hit, feed := e.ThreatCheck(ctx, senderDom); hit {
				score += cfg.ThreatIntelPenalty
				reasons = append(reasons, fmt.Sprintf("threat_intel_%s(+%.1f)", feed, cfg.ThreatIntelPenalty))
			}
		}
	}
	dec.Score = score
	dec.Reasons = append(dec.Reasons, reasons...)

	if score >= cfg.RejectThreshold {
		dec.Verdict = "REJECT"
		dec.Stage = "policyd_weight"
		dec.Action = fmt.Sprintf("REJECT 550 5.7.1 Rejected by sparkmail-policyd (score=%.2f >= %.2f)", score, cfg.RejectThreshold)
		return true
	}
	if score >= cfg.DeferThreshold {
		dec.Verdict = "DEFER_IF_PERMIT"
		dec.Stage = "policyd_weight"
		dec.Action = fmt.Sprintf("DEFER_IF_PERMIT 450 4.7.1 Temporarily deferred by sparkmail-policyd (score=%.2f)", score)
		return true
	}

	if strings.EqualFold(req.ProtocolState, "END-OF-MESSAGE") {
		return false
	}
	allowed, waitSec, gStage, gErr := CheckAndUpdateGreylist(ctx, e.DB, req.ClientAddress, req.Sender, req.Recipient, cfg, now)
	if gErr == nil && !allowed {
		dec.Verdict = "DEFER_IF_PERMIT"
		dec.Stage = "postgrey_greyfix"
		dec.Reasons = append(dec.Reasons, gStage)
		dec.Action = fmt.Sprintf("DEFER_IF_PERMIT 450 4.2.0 Greylisted by sparkmail-policyd, retry in %ds", waitSec)
		return true
	}
	if gStage != "" {
		dec.Reasons = append(dec.Reasons, gStage)
	}
	return false
}

// Evaluate runs all 5 merged policy modules sequentially with early allow/block/defer short-circuiting.
func (e *Engine) Evaluate(ctx context.Context, req PolicyRequest) PolicyDecision {
	start := time.Now()
	now := e.now()
	cfg, _ := LoadSettings(ctx, e.DB)
	ipPrefix := NormalizeClientPrefix(req.ClientAddress, cfg.IPv4PrefixLen, cfg.IPv6PrefixLen)
	dec := PolicyDecision{
		Action:   "DUNNO",
		Verdict:  "DUNNO",
		Stage:    "pass",
		IPPrefix: ipPrefix,
	}

	if !cfg.Enabled {
		dec.Stage = "disabled"
		dec.LatencyMS = time.Since(start).Milliseconds()
		return e.finalizeDecision(ctx, cfg, req, dec)
	}

	if e.evaluateACLAndQuota(ctx, cfg, req, ipPrefix, now, &dec) {
		dec.LatencyMS = time.Since(start).Milliseconds()
		return e.finalizeDecision(ctx, cfg, req, dec)
	}

	if e.evaluateWeightsAndGreylist(ctx, cfg, req, now, &dec) {
		dec.LatencyMS = time.Since(start).Milliseconds()
		return e.finalizeDecision(ctx, cfg, req, dec)
	}

	// Stage 4: mtpolicyd annotation header
	dec.Stage = "mtpolicyd_accept"
	dec.Action = fmt.Sprintf("PREPEND X-SparkMail-Policyd: stage=accept score=%.2f prefix=%s", dec.Score, ipPrefix)
	dec.LatencyMS = time.Since(start).Milliseconds()
	return e.finalizeDecision(ctx, cfg, req, dec)
}

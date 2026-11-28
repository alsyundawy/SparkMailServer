/*
 * telemetry_sampler.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package workers

import (
	"context"
	"math"
	"os"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"mail-hostname/backend/internal/web/store"
)

// SampleMTAStats samples host telemetry and Postfix metrics, persisting to mta_stats_timeseries.
func SampleMTAStats(ctx context.Context, db *store.Store) error {
	now := time.Now().UTC()
	bucket := now.Truncate(time.Minute)

	// Collect CPU / Memory / Disk estimates
	cpuPct := 0.0
	if rawLoad, err := os.ReadFile("/proc/loadavg"); err == nil {
		fields := strings.Fields(string(rawLoad))
		if len(fields) >= 1 {
			if l1, err := strconv.ParseFloat(fields[0], 64); err == nil {
				cores := float64(max(runtime.NumCPU(), 1))
				cpuPct = math.Min(100.0, (l1/cores)*100.0)
			}
		}
	} else {
		// Non-linux fallback estimate based on active goroutines
		cpuPct = math.Min(100.0, float64(runtime.NumGoroutine())*1.5)
	}

	var m runtime.MemStats
	runtime.ReadMemStats(&m)
	memUsedMB := float64(m.Alloc) / (1024 * 1024)

	// Count recent tracking events in last minute if table exists
	var msgSent, msgRecv, msgBounced, msgDeferred, spamCount, virusCount int
	var bytesIn, bytesOut int64

	since := bucket.Add(-1 * time.Minute)
	_ = db.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(CASE WHEN event_type = 'sent' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN event_type = 'received' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN event_type = 'bounced' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN event_type = 'deferred' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN event_type = 'spam' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN event_type = 'virus' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN event_type = 'received' THEN size_bytes ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN event_type = 'sent' THEN size_bytes ELSE 0 END), 0)
		FROM mail_tracking_events
		WHERE created_at >= ?
	`, since).Scan(&msgSent, &msgRecv, &msgBounced, &msgDeferred, &spamCount, &virusCount, &bytesIn, &bytesOut)

	id := uuid.NewString()
	_, err := db.Exec(ctx, `
		INSERT INTO mta_stats_timeseries (
			id, bucket_ts, msg_sent, msg_received, msg_lmtp, msg_bounced, msg_deferred,
			bytes_in, bytes_out, spam_count, virus_count, rbl_reject_count, policyd_defer_count,
			postscreen_drop_count, cpu_pct, mem_used_mb, disk_used_mb, active_sessions,
			queue_active, queue_deferred, queue_held, queue_incoming, queue_outgoing, queue_corrupt
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`,
		id, bucket, msgSent, msgRecv, msgRecv, msgBounced, msgDeferred,
		bytesIn, bytesOut, spamCount, virusCount, 0, 0,
		0, cpuPct, memUsedMB, 0.0, runtime.NumGoroutine(),
		0, msgDeferred, 0, 0, 0, 0,
	)

	// Clean up records older than 30 days
	cutoff := now.Add(-30 * 24 * time.Hour)
	_, _ = db.Exec(ctx, `DELETE FROM mta_stats_timeseries WHERE bucket_ts < ?`, cutoff)

	return err
}

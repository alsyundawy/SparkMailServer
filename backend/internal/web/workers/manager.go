/*
 * manager.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package workers

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"
	"mail-hostname/backend/internal/collab"
	"mail-hostname/backend/internal/mail"
	"mail-hostname/backend/internal/policyd"
	"mail-hostname/backend/internal/storage/blob"
	"mail-hostname/backend/internal/threatintel"
	"mail-hostname/backend/internal/web/store"
)

type Job struct {
	Name     string
	Interval time.Duration
	Run      func(ctx context.Context) error
}

// Manager supervises periodic background maintenance workers with clean shutdown and panic recovery.
type Manager struct {
	Logger *slog.Logger
	Jobs   []Job
}

func NewDefaultManager(db *store.Store, cas *blob.ContentAddressedStore, logger *slog.Logger) *Manager {
	if logger == nil {
		logger = slog.Default()
	}
	collabSvc := collab.NewService(db)
	return &Manager{
		Logger: logger,
		Jobs: []Job{
			{
				Name:     "collab_unsnooze",
				Interval: 1 * time.Minute,
				Run: func(ctx context.Context) error {
					_, err := collabSvc.UnsnoozeExpiredAssignments(ctx, time.Now().UTC())
					return err
				},
			},
			{
				Name:     "hsm_cold_tiering",
				Interval: 1 * time.Hour,
				Run: func(ctx context.Context) error {
					_, err := mail.MigrateColdMessagesToTier(ctx, db, 365, "cold_s3")
					return err
				},
			},
			{
				Name:     "folder_retention_purge",
				Interval: 6 * time.Hour,
				Run: func(ctx context.Context) error {
					_, err := mail.EnforceFolderRetention(ctx, db, time.Now().UTC())
					return err
				},
			},
			{
				Name:     "blob_refcount_gc",
				Interval: 6 * time.Hour,
				Run: func(ctx context.Context) error {
					if cas == nil {
						return nil
					}
					_, err := cas.RunGarbageCollect(ctx)
					return err
				},
			},
			{
				Name:     "rbl_monitor_scan",
				Interval: 30 * time.Minute,
				Run: func(ctx context.Context) error {
					pubIP, err := threatintel.DetectOutboundPublicIP()
					if err != nil {
						return nil
					}
					cfg, _ := policyd.LoadSettings(ctx, db)
					rep, rErr := threatintel.CheckIPAcrossRBLs(ctx, threatintel.NewUnboundResolver("127.0.0.1:53"), pubIP, cfg.SpamhausDQSKey, threatintel.DefaultServerRBLZones)
					if rErr != nil {
						return nil
					}
					now := time.Now().UTC()
					for _, item := range rep.Results {
						_, _ = db.Exec(ctx,
							`INSERT INTO rbl_monitor_checks (id, ip_address, rbl_zone, listed, return_code, reason, latency_ms, is_error_code, checked_at)
							 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
							uuid.NewString(), rep.ServerIP, item.Provider, item.Listed, "", item.Detail, item.LatencyMS, item.IsErrorCode, now,
						)
						if item.Listed {
							logger.Warn("server IP detected on RBL blocklist", "ip", rep.ServerIP, "provider", item.Provider, "detail", item.Detail)
						}
					}
					return nil
				},
			},
			{
				Name:     "queue_spike_monitor",
				Interval: 5 * time.Minute,
				Run: func(ctx context.Context) error {
					threshold := 250
					_ = db.QueryRow(ctx, `SELECT queue_alert_threshold FROM gateway_security_prefs WHERE id = 'default'`).Scan(&threshold)
					var recentDeferred int
					_ = db.QueryRow(ctx, `SELECT COUNT(*) FROM mail_tracking_events WHERE status = 'deferred'`).Scan(&recentDeferred)
					if threshold > 0 && recentDeferred >= threshold {
						logger.Warn("mail deferral spike exceeded threshold", "deferred", recentDeferred, "threshold", threshold)
					}
					return nil
				},
			},
			{
				Name:     "quarantine_digest_scheduler",
				Interval: 1 * time.Hour,
				Run: func(ctx context.Context) error {
					digestHour := 8
					_ = db.QueryRow(ctx, `SELECT quarantine_digest_hour FROM gateway_security_prefs WHERE id = 'default'`).Scan(&digestHour)
					if time.Now().UTC().Hour() != digestHour {
						return nil
					}
					var pending int
					_ = db.QueryRow(ctx, `SELECT COUNT(*) FROM quarantine_items q JOIN domains d ON d.id = q.domain_id WHERE q.status = 'quarantined' AND d.quarantine_digest_enabled = TRUE`).Scan(&pending)
					if pending > 0 {
						logger.Info("quarantine digest batch ready", "pending_items", pending)
					}
					return nil
				},
			},
			{
				Name:     "mta_stats_sampler",
				Interval: 1 * time.Minute,
				Run: func(ctx context.Context) error {
					return SampleMTAStats(ctx, db)
				},
			},
			{
				Name:     "noc_sla_probe",
				Interval: 1 * time.Minute,
				Run: func(ctx context.Context) error {
					return SampleNOCSLAProbes(ctx, db)
				},
			},
		},
	}
}

func (m *Manager) RunOnceAll(ctx context.Context) error {
	for _, job := range m.Jobs {
		if err := m.runSafe(ctx, job); err != nil {
			return err
		}
	}
	return nil
}

func (m *Manager) Start(ctx context.Context) {
	var wg sync.WaitGroup
	for _, job := range m.Jobs {
		wg.Add(1)
		go func(j Job) {
			defer wg.Done()
			ticker := time.NewTicker(j.Interval)
			defer ticker.Stop()
			for {
				select {
				case <-ctx.Done():
					return
				case <-ticker.C:
					_ = m.runSafe(ctx, j)
				}
			}
		}(job)
	}
	<-ctx.Done()
	wg.Wait()
}

func (m *Manager) runSafe(ctx context.Context, j Job) error {
	defer func() {
		if rec := recover(); rec != nil {
			m.Logger.Error("worker panic recovered", "job", j.Name, "panic", rec)
		}
	}()
	return j.Run(ctx)
}

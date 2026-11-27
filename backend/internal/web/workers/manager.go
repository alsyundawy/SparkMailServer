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

	"github.com/alsyundawy/SparkMailServer/backend/internal/collab"
	"github.com/alsyundawy/SparkMailServer/backend/internal/mail"
	"github.com/alsyundawy/SparkMailServer/backend/internal/storage/blob"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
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

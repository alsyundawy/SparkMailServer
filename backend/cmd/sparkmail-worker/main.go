/*
 * main.go (sparkmail-worker)
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package main

import (
	"context"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
	"github.com/alsyundawy/SparkMailServer/backend/internal/gateway"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/workers"
)

func runWorker(cfgPath, milterAddr string, logger *slog.Logger) error {
	cfg, err := config.LoadFromFile(cfgPath)
	if err != nil {
		return fmt.Errorf("config load failed: %w", err)
	}

	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer cancel()

	db, err := store.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return fmt.Errorf("database open failed: %w", err)
	}
	defer func() { _ = db.Close() }()

	if err := db.MigrateUp(ctx); err != nil {
		return fmt.Errorf("migration error: %w", err)
	}

	milter := gateway.NewDBMilterServer(db)
	lis, err := milter.ListenAndServe("tcp", milterAddr)
	if err != nil {
		return fmt.Errorf("milter bind failed (%s): %w", milterAddr, err)
	}
	defer func() { _ = lis.Close() }()
	logger.Info("sparkmail-worker & milter active", "milter", milterAddr)

	mgr := workers.NewDefaultManager(db, nil, logger)
	mgr.Start(ctx)
	logger.Info("sparkmail-worker shutdown completed")
	return nil
}

func main() {
	cfgPath := flag.String("config", "/etc/sparkmail/sparkmail.yaml", "Path to sparkmail YAML config")
	milterAddr := flag.String("milter-addr", "127.0.0.1:10026", "Loopback Postfix Milter bind address")
	flag.Parse()

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := runWorker(*cfgPath, *milterAddr, logger); err != nil {
		logger.Error("sparkmail-worker terminated with error", "error", err)
		os.Exit(1)
	}
}

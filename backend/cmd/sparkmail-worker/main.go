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
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
	"github.com/alsyundawy/SparkMailServer/backend/internal/gateway"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/workers"
)

func main() {
	cfgPath := flag.String("config", "/etc/sparkmail/sparkmail.yaml", "Path to sparkmail YAML config")
	milterAddr := flag.String("milter-addr", "127.0.0.1:10026", "Loopback Postfix Milter bind address")
	flag.Parse()

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg, err := config.LoadFromFile(*cfgPath)
	if err != nil {
		logger.Error("config load failed", "error", err)
		os.Exit(1)
	}

	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer cancel()

	db, err := store.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		logger.Error("database open failed", "error", err)
		os.Exit(1)
	}
	defer func() { _ = db.Close() }()

	if err := db.MigrateUp(ctx); err != nil {
		logger.Error("migration error", "error", err)
		os.Exit(1)
	}

	milter := &gateway.MilterServer{}
	lis, err := milter.ListenAndServe("tcp", *milterAddr)
	if err != nil {
		logger.Error("milter bind failed", "addr", *milterAddr, "error", err)
		os.Exit(1)
	}
	defer func() { _ = lis.Close() }()
	logger.Info("sparkmail-worker & milter active", "milter", *milterAddr)

	mgr := workers.NewDefaultManager(db, nil, logger)
	mgr.Start(ctx)
	logger.Info("sparkmail-worker shutdown completed")
}

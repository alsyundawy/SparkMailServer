/*
 * main.go (sparkmail-policyd)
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
	"github.com/alsyundawy/SparkMailServer/backend/internal/policyd"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func runPolicyd(cfgPath, listenAddr, dnsAddr string, logger *slog.Logger) error {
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

	eng := policyd.NewEngine(db, policyd.NewUnboundResolver(dnsAddr))
	srv := &policyd.Server{Engine: eng, Logger: logger}
	return srv.ListenAndServe(ctx, "tcp", listenAddr)
}

func main() {
	cfgPath := flag.String("config", "/etc/sparkmail/sparkmail.yaml", "Path to sparkmail YAML config")
	listenAddr := flag.String("listen", "127.0.0.1:10031", "Loopback Postfix policy service address")
	dnsAddr := flag.String("dns", "127.0.0.1:53", "Loopback Unbound DNSCache address")
	flag.Parse()

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := runPolicyd(*cfgPath, *listenAddr, *dnsAddr, logger); err != nil {
		logger.Error("sparkmail-policyd terminated with error", "error", err)
		os.Exit(1)
	}
}

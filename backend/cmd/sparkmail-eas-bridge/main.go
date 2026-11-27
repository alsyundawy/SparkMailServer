/*
 * main.go (sparkmail-eas-bridge)
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package main

import (
	"context"
	"errors"
	"flag"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/auth"
	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/eas"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func main() {
	cfgPath := flag.String("config", "/etc/sparkmail/sparkmail.yaml", "Path to sparkmail YAML config")
	listenAddr := flag.String("listen", "127.0.0.1:2084", "ActiveSync bridge loopback bind address")
	flag.Parse()

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg, err := config.LoadFromFile(*cfgPath)
	if err != nil {
		logger.Error("config load failed", "error", err)
		os.Exit(1)
	}

	ctx := context.Background()
	db, err := store.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		logger.Error("database open failed", "error", err)
		os.Exit(1)
	}
	defer func() { _ = db.Close() }()

	authMgr := auth.NewManager(db, core.NewRepo(db))
	bridge := eas.NewBridge(db)
	mux := http.NewServeMux()
	mux.HandleFunc("/Microsoft-Server-ActiveSync", bridge.ServeActiveSync(func(r *http.Request) (string, bool) {
		email, secret, ok := r.BasicAuth()
		if !ok {
			return "", false
		}
		var accID, hash string
		if qErr := db.QueryRow(r.Context(), `SELECT id, password_hash FROM accounts WHERE email = ? AND status = 'active' AND deleted_at IS NULL`, email).Scan(&accID, &hash); qErr != nil {
			return "", false
		}
		if valid, _ := authMgr.VerifyScopedAppPassword(r.Context(), accID, secret, "eas"); valid {
			return accID, true
		}
		if valid, _ := auth.VerifyPassword(secret, hash); valid {
			return accID, true
		}
		return "", false
	}))

	srv := &http.Server{
		Addr:              *listenAddr,
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      3600 * time.Second,
	}

	go func() {
		logger.Info("sparkmail-eas-bridge listening", "addr", *listenAddr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("eas bridge error", "error", err)
			os.Exit(1)
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh
	shutCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutCtx)
}

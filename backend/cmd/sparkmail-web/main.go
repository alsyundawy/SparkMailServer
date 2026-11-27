/*
 * main.go (sparkmail-web)
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package main

import (
	"context"
	"crypto/rand"
	"errors"
	"flag"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
	"github.com/alsyundawy/SparkMailServer/backend/internal/storage/blob"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/agentclient"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/api"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func loadOrInitMasterKey(keyPath string) ([]byte, error) {
	clean := filepath.Clean(keyPath)
	if raw, err := os.ReadFile(clean); err == nil && len(raw) == 32 { // #nosec G304 -- operator key path
		return raw, nil
	}
	if err := os.MkdirAll(filepath.Dir(clean), 0750); err != nil {
		return nil, err
	}
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		return nil, err
	}
	if err := os.WriteFile(clean, key, 0600); err != nil {
		return nil, err
	}
	return key, nil
}

func newSPAHandler(distDir string) http.Handler {
	cleanDist := filepath.Clean(distDir)
	distFS := os.DirFS(cleanDist)
	fileSrv := http.FileServer(http.FS(distFS))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rel := strings.TrimLeft(filepath.ToSlash(filepath.Clean("/"+r.URL.Path)), "/")
		if rel != "" && rel != "." {
			if info, err := fs.Stat(distFS, rel); err == nil && !info.IsDir() {
				fileSrv.ServeHTTP(w, r)
				return
			}
		}
		if _, err := fs.Stat(distFS, "index.html"); err == nil {
			indexBytes, rErr := fs.ReadFile(distFS, "index.html")
			if rErr == nil {
				// Advertise live SparkMail backend API capability synchronously to the SPA
				// so standalone static preview builds never fire unauthenticated /healthz probes.
				html := strings.Replace(
					string(indexBytes),
					"</head>",
					`<meta name="sparkmail-api" content="1" /></head>`,
					1,
				)
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				_, _ = w.Write([]byte(html)) // #nosec G705 -- static index.html read from distFS with constant meta tag
				return
			}
		}
		http.NotFound(w, r)
	})
}

func main() {
	cfgPath := flag.String("config", "/etc/sparkmail/sparkmail.yaml", "Path to sparkmail YAML config")
	staticDir := flag.String("static", "/usr/share/sparkmail/frontend/dist", "Path to compiled Vite SPA bundle")
	masterKeyPath := flag.String("master-key", "/var/lib/sparkmail/master.key", "Path to 32-byte AES-GCM master key")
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

	if err := db.MigrateUp(ctx); err != nil {
		logger.Error("migration checksum or execution failed", "error", err)
		os.Exit(1)
	}

	fsBackend, err := blob.NewFSBackend(cfg.BlobDir)
	if err != nil {
		logger.Error("blob storage init failed", "error", err)
		os.Exit(1)
	}
	masterKey, err := loadOrInitMasterKey(*masterKeyPath)
	if err != nil {
		logger.Error("master key init failed", "error", err)
		os.Exit(1)
	}
	cas, err := blob.NewContentAddressedStore(db, fsBackend, masterKey)
	if err != nil {
		logger.Error("CAS init failed", "error", err)
		os.Exit(1)
	}

	agent := agentclient.NewClient(cfg.AgentSocketPath)
	defer func() { _ = agent.Close() }()

	apiSrv := api.NewServer(cfg, db, agent, cas)
	apiSrv.StaticHandler = newSPAHandler(*staticDir)

	httpSrv := &http.Server{
		Addr:              cfg.ListenWebAddr,
		Handler:           apiSrv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	go func() {
		logger.Info("sparkmail-web listening", "addr", cfg.ListenWebAddr, "dialect", db.Dialect)
		if err := httpSrv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("http server crashed", "error", err)
			os.Exit(1)
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh
	logger.Info("gracefully shutting down sparkmail-web")
	shutCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	_ = httpSrv.Shutdown(shutCtx)
}

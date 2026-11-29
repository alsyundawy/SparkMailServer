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
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"mail-hostname/backend/internal/config"
	"mail-hostname/backend/internal/storage/blob"
	"mail-hostname/backend/internal/web/agentclient"
	"mail-hostname/backend/internal/web/api"
	"mail-hostname/backend/internal/web/store"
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

func newSPAHandler(distDir, workspacePlane string) http.Handler {
	cleanDist := filepath.Clean(distDir)
	distFS := os.DirFS(cleanDist)
	fileSrv := http.FileServer(http.FS(distFS))
	plane := "webmail"
	if workspacePlane == "admin" {
		plane = "admin"
	}
	metaInjection := fmt.Sprintf(`<meta name="sparkmail-api" content="1" /><meta name="sparkmail-workspace" content="%s" /></head>`, plane)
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
				// Advertise live SparkMail backend API capability and isolated workspace plane (webmail vs admin)
				// so port 80/443 strictly serves Webmail/Collab and port 19443 strictly serves Admin Console.
				html := strings.Replace(
					string(indexBytes),
					"</head>",
					metaInjection,
					1,
				)
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				w.Header().Set("Cache-Control", "no-store, max-age=0")
				_, _ = w.Write([]byte(html)) // #nosec G705 -- static index.html read from distFS with fixed plane meta tag
				return
			}
		}
		http.NotFound(w, r)
	})
}

func newHTTPServer(addr string, handler http.Handler) *http.Server {
	return &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
}

type httpListenerSpec struct {
	role string
	srv  *http.Server
}

func startHTTPListeners(listeners []httpListenerSpec, dialect store.Dialect, logger *slog.Logger) <-chan error {
	errCh := make(chan error, len(listeners))
	for _, l := range listeners {
		go func(spec httpListenerSpec) {
			logger.Info("sparkmail-web listening", "role", spec.role, "addr", spec.srv.Addr, "dialect", dialect)
			if lErr := spec.srv.ListenAndServe(); lErr != nil && !errors.Is(lErr, http.ErrServerClosed) {
				errCh <- fmt.Errorf("%s listener (%s) failed: %w", spec.role, spec.srv.Addr, lErr)
			}
		}(l)
	}
	return errCh
}

func shutdownHTTPListeners(listeners []httpListenerSpec, timeout time.Duration) error {
	shutCtx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	var firstErr error
	for _, l := range listeners {
		if sErr := l.srv.Shutdown(shutCtx); sErr != nil && firstErr == nil {
			firstErr = sErr
		}
	}
	return firstErr
}

func runWebServer(cfgPath, staticDir, masterKeyPath string, logger *slog.Logger) error {
	cfg, err := config.LoadFromFile(cfgPath)
	if err != nil {
		return fmt.Errorf("config load failed: %w", err)
	}

	ctx := context.Background()
	db, err := store.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return fmt.Errorf("database open failed: %w", err)
	}
	defer func() { _ = db.Close() }()

	if err := db.MigrateUp(ctx); err != nil {
		return fmt.Errorf("migration checksum or execution failed: %w", err)
	}

	fsBackend, err := blob.NewFSBackend(cfg.BlobDir)
	if err != nil {
		return fmt.Errorf("blob storage init failed: %w", err)
	}
	masterKey, err := loadOrInitMasterKey(masterKeyPath)
	if err != nil {
		return fmt.Errorf("master key init failed: %w", err)
	}
	cas, err := blob.NewContentAddressedStore(db, fsBackend, masterKey)
	if err != nil {
		return fmt.Errorf("CAS init failed: %w", err)
	}

	agent := agentclient.NewClient(cfg.AgentSocketPath)
	defer func() { _ = agent.Close() }()

	apiSrv := api.NewServer(cfg, db, agent, cas)
	apiSrv.StaticWebHandler = newSPAHandler(staticDir, "webmail")
	apiSrv.StaticAdminHandler = newSPAHandler(staticDir, "admin")

	listeners := []httpListenerSpec{
		{role: "webmail", srv: newHTTPServer(cfg.ListenWebAddr, apiSrv.WebHandler())},
	}
	if cfg.ListenAdminAddr != "" && cfg.ListenAdminAddr != cfg.ListenWebAddr {
		listeners = append(listeners, httpListenerSpec{
			role: "admin",
			srv:  newHTTPServer(cfg.ListenAdminAddr, apiSrv.AdminHandler()),
		})
	}

	errCh := startHTTPListeners(listeners, db.Dialect, logger)
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	select {
	case lErr := <-errCh:
		_ = shutdownHTTPListeners(listeners, 5*time.Second)
		return lErr
	case <-sigCh:
		logger.Info("gracefully shutting down sparkmail-web listeners")
		return shutdownHTTPListeners(listeners, 15*time.Second)
	}
}

func main() {
	cfgPath := flag.String("config", "/etc/sparkmail/sparkmail.yaml", "Path to sparkmail YAML config")
	staticDir := flag.String("static", "/usr/share/sparkmail/frontend/dist", "Path to compiled Vite SPA bundle")
	masterKeyPath := flag.String("master-key", "/var/lib/sparkmail/master.key", "Path to 32-byte AES-GCM master key")
	flag.Parse()

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := runWebServer(*cfgPath, *staticDir, *masterKeyPath, logger); err != nil {
		logger.Error("sparkmail-web terminated with error", "error", err)
		os.Exit(1)
	}
}

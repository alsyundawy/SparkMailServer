/*
 * main.go (sparkmail-agent)
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package main

import (
	"flag"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"os/user"
	"strconv"
	"strings"
	"syscall"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/drivers"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/fileops"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/server"
	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
)

func parseAllowedUIDs(raw string) []int {
	if strings.TrimSpace(raw) == "" {
		uids := []int{0}
		if cur := os.Getuid(); cur != 0 {
			uids = append(uids, cur)
		}
		if u, err := user.Lookup("sparkmail"); err == nil {
			if uid, pErr := strconv.Atoi(u.Uid); pErr == nil && uid > 0 && uid != os.Getuid() {
				uids = append(uids, uid)
			}
		}
		return uids
	}
	var out []int
	for tok := range strings.SplitSeq(raw, ",") {
		if u, err := strconv.Atoi(strings.TrimSpace(tok)); err == nil && u >= 0 {
			out = append(out, u)
		}
	}
	return out
}

func main() {
	cfgPath := flag.String("config", "/etc/sparkmail/sparkmail.yaml", "Path to sparkmail YAML config")
	allowedUIDsCSV := flag.String("allowed-uids", "", "Comma-separated UNIX socket peer UIDs authorized to invoke agent RPCs")
	flag.Parse()

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg, err := config.LoadFromFile(*cfgPath)
	if err != nil {
		logger.Error("failed loading config", "error", err)
		os.Exit(1)
	}
	if err := fileops.EnsureStagingRoot(cfg.StagingDir); err != nil {
		logger.Error("failed ensuring staging dir", "dir", cfg.StagingDir, "error", err)
		os.Exit(1)
	}

	srv := server.NewAgentServer(cfg.DistroProfile, drivers.DefaultMailMapPaths())
	allowed := parseAllowedUIDs(*allowedUIDsCSV)
	grpcSrv, lis, err := server.ListenAndServeUnix(cfg.AgentSocketPath, allowed, srv)
	if err != nil {
		logger.Error("failed starting privileged agent socket", "socket", cfg.AgentSocketPath, "error", err)
		os.Exit(1)
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("sparkmail-agent listening", "socket", cfg.AgentSocketPath, "distro", cfg.DistroProfile.Key, "allowed_uids", allowed)
		errCh <- grpcSrv.Serve(lis)
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	select {
	case sig := <-sigCh:
		logger.Info("shutting down sparkmail-agent cleanly", "signal", sig.String())
		grpcSrv.GracefulStop()
	case sErr := <-errCh:
		if sErr != nil {
			fmt.Fprintf(os.Stderr, "agent exited with error: %v\n", sErr)
			os.Exit(1)
		}
	}
}

/*
 * backup.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
)

const (
	resticCacheSub   = "restic-cache"
	restoreVerifySub = "restore-verify"
)

func activeResticBin() string {
	return firstAllowedBinary("/opt/sparkmail/restic/bin/restic", "/usr/bin/restic")
}

var snapshotIDRegex = regexp.MustCompile(`^[a-fA-F0-9]{6,64}|latest$`)

func resticBaseEnv(repoURL, repoPassword string) ([]string, error) {
	if strings.TrimSpace(repoURL) == "" || strings.HasPrefix(strings.TrimSpace(repoURL), "-") || strings.ContainsAny(repoURL, "\x00\r\n") {
		return nil, fmt.Errorf("invalid restic repository URL")
	}
	if strings.TrimSpace(repoPassword) == "" || strings.ContainsAny(repoPassword, "\x00\r\n") {
		return nil, fmt.Errorf("restic repository password is required")
	}
	cacheDir := filepath.Join(config.DefaultStagingDir, resticCacheSub)
	_ = os.MkdirAll(cacheDir, 0750)
	return []string{
		"RESTIC_REPOSITORY=" + strings.TrimSpace(repoURL),
		"RESTIC_PASSWORD=" + repoPassword,
		"RESTIC_CACHE_DIR=" + cacheDir,
		"TMPDIR=" + config.DefaultStagingDir,
	}, nil
}

// VerifyResticVersionFloor ensures Restic >= 0.20.0 (SMS-AUD-06 / SMS-1305).
func VerifyResticVersionFloor(ctx context.Context) error {
	out, err := execsafe.RunDirect(ctx, 5*time.Second, activeResticBin(), "version")
	if err != nil {
		return err
	}
	return VerifyEngineFloor("restic", out)
}

func stageBackupDatabaseDumps(ctx context.Context, dbs []*agentv1.BackupDatabaseTarget) (string, error) {
	dumpDir := filepath.Join(config.DefaultStagingDir, "db-dumps")
	if err := os.MkdirAll(dumpDir, 0750); err != nil {
		return "", err
	}
	for _, db := range dbs {
		if !dbIdentRegex.MatchString(db.GetDbName()) {
			return "", fmt.Errorf("invalid database name %q in backup target", db.GetDbName())
		}
		dumpFile := filepath.Join(dumpDir, fmt.Sprintf("%s_%s.sql", strings.ToLower(db.GetEngine()), db.GetDbName()))
		if strings.EqualFold(db.GetEngine(), "postgresql") || strings.EqualFold(db.GetEngine(), "postgres") {
			if _, err := execsafe.RunDirect(ctx, 60*time.Second, "/usr/bin/pg_dump", "-U", "postgres", "-f", dumpFile, db.GetDbName()); err != nil {
				return "", err
			}
		}
	}
	return dumpDir, nil
}

// CreateResticBackup runs encrypted deduplicated backup of maildirs, config, and databases via Restic >= 0.20.0.
func CreateResticBackup(ctx context.Context, req *agentv1.CreateBackupRequest) error {
	if req == nil {
		return fmt.Errorf("create backup request is nil")
	}
	env, err := resticBaseEnv(req.GetRepoUrl(), req.GetRepoPassword())
	if err != nil {
		return err
	}

	var paths []string
	if req.GetIncludeMail() {
		paths = append(paths, config.DefaultVmailDir, "/etc/postfix", "/etc/dovecot", "/etc/rspamd", "/etc/sparkmail")
	}
	if req.GetIncludeDatabases() {
		dumpDir, dErr := stageBackupDatabaseDumps(ctx, req.GetDatabases())
		if dErr != nil {
			return dErr
		}
		paths = append(paths, dumpDir)
	}
	if len(paths) == 0 {
		paths = []string{"/etc/sparkmail"}
	}

	args := append([]string{"backup", "--compression=max", "--tag", "sparkmail"}, paths...)
	if _, err := execsafe.RunWithEnv(ctx, 10*time.Minute, env, activeResticBin(), args...); err != nil {
		return fmt.Errorf("restic backup failed: %w", err)
	}
	return nil
}

// RestoreResticBackup restores a verified snapshot into a clean staging target.
func RestoreResticBackup(ctx context.Context, req *agentv1.RestoreBackupRequest) error {
	if req == nil || !snapshotIDRegex.MatchString(req.GetSnapshotId()) {
		return fmt.Errorf("invalid restic snapshot id")
	}
	env, err := resticBaseEnv(req.GetRepoUrl(), req.GetRepoPassword())
	if err != nil {
		return err
	}
	_, err = execsafe.RunWithEnv(ctx, 15*time.Minute, env, activeResticBin(), "restore", req.GetSnapshotId(), "--target", "/")
	return err
}

// TestRestoreResticBackup performs Restic integrity check (`--read-data-subset=5%`) + sandbox restore into /var/sparkmail/tmp.
func TestRestoreResticBackup(ctx context.Context, req *agentv1.TestRestoreBackupRequest) error {
	if req == nil || !snapshotIDRegex.MatchString(req.GetSnapshotId()) {
		return fmt.Errorf("invalid restic snapshot id")
	}
	env, err := resticBaseEnv(req.GetRepoUrl(), req.GetRepoPassword())
	if err != nil {
		return err
	}
	restic := activeResticBin()
	if _, err := execsafe.RunWithEnv(ctx, 5*time.Minute, env, restic, "check", "--read-data-subset=5%"); err != nil {
		return fmt.Errorf("restic integrity verification failed: %w", err)
	}
	verifyTarget := filepath.Join(config.DefaultStagingDir, restoreVerifySub, req.GetSnapshotId())
	_ = os.RemoveAll(verifyTarget)
	defer func() { _ = os.RemoveAll(verifyTarget) }()
	_, err = execsafe.RunWithEnv(ctx, 10*time.Minute, env, restic, "restore", req.GetSnapshotId(), "--target", verifyTarget)
	return err
}

// ListResticSnapshots returns parsed Restic JSON snapshot manifests safely.
func ListResticSnapshots(ctx context.Context, repoURL, repoPassword string) ([]*agentv1.ResticSnapshotItem, error) {
	env, err := resticBaseEnv(repoURL, repoPassword)
	if err != nil {
		return nil, err
	}
	out, err := execsafe.RunWithEnv(ctx, 30*time.Second, env, activeResticBin(), "snapshots", "--json")
	if err != nil {
		return nil, err
	}
	var raw []struct {
		ID       string   `json:"id"`
		ShortID  string   `json:"short_id"`
		Time     string   `json:"time"`
		Hostname string   `json:"hostname"`
		Paths    []string `json:"paths"`
		Tags     []string `json:"tags"`
	}
	if err := json.Unmarshal([]byte(out), &raw); err != nil {
		return nil, err
	}
	items := make([]*agentv1.ResticSnapshotItem, 0, len(raw))
	for _, s := range raw {
		items = append(items, &agentv1.ResticSnapshotItem{
			Id:       s.ID,
			ShortId:  s.ShortID,
			Time:     s.Time,
			Hostname: s.Hostname,
			Paths:    s.Paths,
			Tags:     s.Tags,
		})
	}
	return items, nil
}

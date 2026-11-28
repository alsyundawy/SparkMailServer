/*
 * config_editor.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/execsafe"
	"mail-hostname/backend/internal/config"
)

const defaultConfigBackupDir = "/var/sparkmail/config-backups"

// ConfigValidatorFunc checks staged service configs before committing to live daemon reload.
type ConfigValidatorFunc func(ctx context.Context, service string, targetPath string) error

// ServiceConfigSpec maps an admin service name to its safe root directory and default file.
type ServiceConfigSpec struct {
	RootDir     string
	DefaultFile string
}

// ResolveServiceConfigRoot returns canonical root directory & default file using DistroProfile (SMS-AUD-04).
func ResolveServiceConfigRoot(profile config.DistroProfile, service string) (ServiceConfigSpec, error) {
	switch strings.ToLower(strings.TrimSpace(service)) {
	case "postfix":
		return ServiceConfigSpec{RootDir: "/etc/postfix", DefaultFile: filepath.Base(profile.PostfixMainCF)}, nil
	case "dovecot":
		return ServiceConfigSpec{RootDir: "/etc/dovecot", DefaultFile: "conf.d/99-sparkmail.conf"}, nil
	case "rspamd":
		return ServiceConfigSpec{RootDir: "/etc/rspamd", DefaultFile: "local.d/worker-proxy.inc"}, nil
	case "unbound", "dnscache", "sparkmail-dnscache":
		return ServiceConfigSpec{RootDir: filepath.Dir(profile.UnboundConfPath), DefaultFile: filepath.Base(profile.UnboundConfPath)}, nil
	case "amavis", "amavisd", "sparkmail-amavis":
		return ServiceConfigSpec{RootDir: "/etc/amavis", DefaultFile: "amavisd.conf"}, nil
	case "nginx":
		return ServiceConfigSpec{RootDir: filepath.Dir(profile.NginxConfDir), DefaultFile: "sites-available/sparkmail"}, nil
	case "mariadb":
		return ServiceConfigSpec{RootDir: filepath.Dir(profile.MariaDBConfPath), DefaultFile: filepath.Base(profile.MariaDBConfPath)}, nil
	default:
		return ServiceConfigSpec{}, fmt.Errorf("unsupported service config target %q", service)
	}
}

// ResolveSafeConfigTarget resolves rootDir + subPath verifying zero path escape via filepath.Rel (CWE-22).
func ResolveSafeConfigTarget(rootDir, defaultFile, subPath string) (string, error) {
	cleanRoot := filepath.Clean(rootDir)
	targetRel := strings.TrimSpace(subPath)
	if targetRel == "" {
		targetRel = defaultFile
	}
	if filepath.IsAbs(targetRel) || strings.ContainsRune(targetRel, 0) {
		return "", fmt.Errorf("security violation: absolute or NUL sub_path rejected (%q)", subPath)
	}
	joined := filepath.Clean(filepath.Join(cleanRoot, targetRel))
	rel, err := filepath.Rel(cleanRoot, joined)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("security violation: sub_path %q escapes root %s", subPath, cleanRoot)
	}
	if resolvedRoot, rErr := filepath.EvalSymlinks(cleanRoot); rErr == nil {
		if resolvedTarget, tErr := filepath.EvalSymlinks(joined); tErr == nil {
			rRel, err := filepath.Rel(resolvedRoot, resolvedTarget)
			if err != nil || rRel == ".." || strings.HasPrefix(rRel, ".."+string(filepath.Separator)) {
				return "", fmt.Errorf("security violation: symlink target %s escapes root %s", resolvedTarget, resolvedRoot)
			}
		}
	}
	return joined, nil
}

// ReadServiceConfig reads a bounded service configuration file cleanly.
func ReadServiceConfig(profile config.DistroProfile, service, subPath string) (string, string, error) {
	spec, err := ResolveServiceConfigRoot(profile, service)
	if err != nil {
		return "", "", err
	}
	target, err := ResolveSafeConfigTarget(spec.RootDir, spec.DefaultFile, subPath)
	if err != nil {
		return "", "", err
	}
	raw, err := os.ReadFile(filepath.Clean(target)) // #nosec G304 -- bounded by ResolveSafeConfigTarget
	if err != nil {
		return target, "", err
	}
	return target, string(raw), nil
}

// DefaultConfigValidator runs the authoritative daemon configuration syntax checker before reload.
func DefaultConfigValidator(ctx context.Context, service string, _ string) error {
	switch strings.ToLower(strings.TrimSpace(service)) {
	case "postfix", "sparkmail-mta":
		bin := firstAllowedBinary("/opt/sparkmail/postfix/sbin/postfix", "/usr/sbin/postfix")
		_, err := execsafe.RunDirect(ctx, 15*time.Second, bin, "check")
		return err
	case "dovecot", "sparkmail-store":
		bin := firstAllowedBinary("/opt/sparkmail/dovecot/bin/doveconf", "/usr/bin/doveconf")
		_, err := execsafe.RunDirect(ctx, 15*time.Second, bin, "-n")
		return err
	case "rspamd", "sparkmail-antispam":
		bin := firstAllowedBinary("/opt/sparkmail/rspamd/bin/rspamadm", "/usr/bin/rspamadm")
		_, err := execsafe.RunDirect(ctx, 15*time.Second, bin, "configtest")
		return err
	case "nginx", "sparkmail-proxy":
		bin := firstAllowedBinary("/opt/sparkmail/nginx/sbin/nginx", "/usr/sbin/nginx", "/usr/local/bin/nginx")
		_, err := execsafe.RunDirectCombined(ctx, 15*time.Second, bin, "-t")
		return err
	case "amavis", "amavisd", "sparkmail-amavis":
		bin := firstAllowedBinary("/opt/sparkmail/amavis/sbin/amavisd", "/usr/sbin/amavisd-new")
		_, err := execsafe.RunDirectCombined(ctx, 15*time.Second, bin, "-c", amavisConfPath, "test-config")
		return err
	case "unbound", "dnscache", "sparkmail-dnscache":
		bin := firstAllowedBinary("/opt/sparkmail/unbound/sbin/unbound-checkconf", "/usr/sbin/unbound-checkconf")
		conf := "/etc/sparkmail/unbound/unbound.conf"
		if _, statErr := os.Stat(conf); statErr == nil {
			_, err := execsafe.RunDirect(ctx, 15*time.Second, bin, conf)
			return err
		}
		_, err := execsafe.RunDirect(ctx, 15*time.Second, bin)
		return err
	case "mariadb":
		_, err := execsafe.RunDirect(ctx, 15*time.Second, "/usr/sbin/mariadbd", "--validate-config")
		return err
	default:
		return fmt.Errorf("no config validator registered for %q", service)
	}
}

// ServiceConfigWriteInput configures bounded validated writes and rollbacks for host services.
type ServiceConfigWriteInput struct {
	RootDirOverride    string
	BackupRootOverride string
	Profile            config.DistroProfile
	Service            string
	SubPath            string
	Content            string
	Validator          ConfigValidatorFunc
}

func resolveBackupBaseDir(override string) string {
	if override != "" {
		return override
	}
	return defaultConfigBackupDir
}

func createPreWriteBackup(target, rootDir, serviceBackupDir string) (backupPath string, prevBytes []byte, hadPrev bool, err error) {
	prevBytes, readErr := os.ReadFile(filepath.Clean(target)) // #nosec G304 -- bounded target path
	if readErr != nil {
		if errors.Is(readErr, os.ErrNotExist) {
			return "", nil, false, nil
		}
		return "", nil, false, fmt.Errorf("failed reading existing config for backup: %w", readErr)
	}
	ts := time.Now().UTC().Format("20060102T150405Z")
	relSafe := strings.ReplaceAll(strings.TrimPrefix(target, rootDir), string(filepath.Separator), "_")
	relSafe = strings.TrimLeft(relSafe, "_")
	backupPath = filepath.Join(serviceBackupDir, fmt.Sprintf("%s.%s.bak", relSafe, ts))
	if wErr := WriteAtomic(backupPath, string(prevBytes), 0640); wErr != nil {
		return "", nil, false, fmt.Errorf("failed creating config backup: %w", wErr)
	}
	return backupPath, prevBytes, true, nil
}

// WriteServiceConfigValidated atomically writes content with backup and rolls back on native check failure (SMS-AUD-04).
func WriteServiceConfigValidated(ctx context.Context, in ServiceConfigWriteInput) (string, error) {
	spec, err := ResolveServiceConfigRoot(in.Profile, in.Service)
	if err != nil {
		return "", err
	}
	if in.RootDirOverride != "" {
		spec.RootDir = in.RootDirOverride
	}
	target, err := ResolveSafeConfigTarget(spec.RootDir, spec.DefaultFile, in.SubPath)
	if err != nil {
		return "", err
	}

	serviceBackupDir := filepath.Join(filepath.Clean(resolveBackupBaseDir(in.BackupRootOverride)), strings.ToLower(strings.TrimSpace(in.Service)))
	backupPath, prevBytes, hadPrev, err := createPreWriteBackup(target, spec.RootDir, serviceBackupDir)
	if err != nil {
		return "", err
	}

	if err := WriteAtomic(target, in.Content, 0644); err != nil {
		return "", err
	}

	valFn := in.Validator
	if valFn == nil {
		valFn = DefaultConfigValidator
	}
	if valErr := valFn(ctx, in.Service, target); valErr != nil {
		if hadPrev {
			_ = WriteAtomic(target, string(prevBytes), 0644)
		}
		return backupPath, fmt.Errorf("config validation failed for %s (rolled back cleanly): %w", in.Service, valErr)
	}
	return backupPath, nil
}

// ListServiceConfigBackups enumerates timestamped configuration snapshots cleanly.
func ListServiceConfigBackups(backupRootOverride, profileService, subPath string) ([]*agentv1.ConfigBackupEntry, error) {
	backupDir := backupRootOverride
	if backupDir == "" {
		backupDir = defaultConfigBackupDir
	}
	svc := strings.ToLower(strings.TrimSpace(profileService))
	if svc == "" || strings.ContainsAny(svc, "/\\..") {
		return nil, fmt.Errorf("invalid service name %q", profileService)
	}
	serviceBackupDir := filepath.Join(filepath.Clean(backupDir), svc)
	entries, err := os.ReadDir(serviceBackupDir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	prefix := ""
	if strings.TrimSpace(subPath) != "" {
		prefix = strings.ReplaceAll(strings.TrimSpace(subPath), "/", "_") + "."
	}
	var out []*agentv1.ConfigBackupEntry
	for _, ent := range entries {
		if ent.IsDir() || !strings.HasSuffix(ent.Name(), ".bak") {
			continue
		}
		if prefix != "" && !strings.HasPrefix(ent.Name(), prefix) {
			continue
		}
		info, iErr := ent.Info()
		if iErr != nil {
			continue
		}
		parts := strings.Split(strings.TrimSuffix(ent.Name(), ".bak"), ".")
		ts := ""
		if len(parts) > 0 {
			ts = parts[len(parts)-1]
		}
		out = append(out, &agentv1.ConfigBackupEntry{
			BackupFile: ent.Name(),
			Timestamp:  ts,
			SizeBytes:  info.Size(),
		})
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].Timestamp > out[j].Timestamp
	})
	return out, nil
}

// RollbackServiceConfig restores a validated snapshot by timestamp and validates it before completing.
func RollbackServiceConfig(ctx context.Context, in ServiceConfigWriteInput, timestamp string) error {
	if strings.ContainsAny(timestamp, "/\\..") || strings.TrimSpace(timestamp) == "" {
		return fmt.Errorf("invalid backup timestamp %q", timestamp)
	}
	backups, err := ListServiceConfigBackups(in.BackupRootOverride, in.Service, in.SubPath)
	if err != nil {
		return err
	}
	var matched string
	for _, b := range backups {
		if b.Timestamp == timestamp {
			matched = b.BackupFile
			break
		}
	}
	if matched == "" {
		return fmt.Errorf("backup snapshot %q not found for %s", timestamp, in.Service)
	}
	bakPath := filepath.Join(filepath.Clean(resolveBackupBaseDir(in.BackupRootOverride)), strings.ToLower(strings.TrimSpace(in.Service)), matched)
	raw, err := os.ReadFile(filepath.Clean(bakPath)) // #nosec G304 -- matched strictly against os.ReadDir listing
	if err != nil {
		return err
	}
	in.Content = string(raw)
	_, err = WriteServiceConfigValidated(ctx, in)
	return err
}

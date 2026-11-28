/*
 * config.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package config

import (
	"os"
	"strings"

	"gopkg.in/yaml.v3"
)

const (
	DefaultListenAdminAddr = "127.0.0.1:19440"
	DefaultListenWebAddr   = "127.0.0.1:12080"
	DefaultSocketPath      = "/run/sparkmail/agent.sock"
	DefaultStagingDir      = "/var/sparkmail/tmp"
	DefaultBackupDir       = "/var/sparkmail/backups"
	DefaultBlobDir         = "/var/sparkmail/blobs"
	DefaultVmailDir        = "/var/vmail"
	DefaultDatabasePath    = "/var/lib/sparkmail/sparkmail.db"
)

// ControlPlaneConfig holds runtime settings for sparkmail-web, sparkmail-agent, and sparkmail-worker.
type ControlPlaneConfig struct {
	ListenAdminAddr string        `yaml:"listen_admin_addr"`
	ListenWebAddr   string        `yaml:"listen_web_addr"`
	AgentSocketPath string        `yaml:"agent_socket_path"`
	DatabaseURL     string        `yaml:"database_url"`
	StagingDir      string        `yaml:"staging_dir"`
	BlobDir         string        `yaml:"blob_dir"`
	VmailDir        string        `yaml:"vmail_dir"`
	TrustedProxies  []string      `yaml:"trusted_proxies"`
	DistroID        string        `yaml:"distro_id"`
	DistroVersion   string        `yaml:"distro_version"`
	DistroProfile   DistroProfile `yaml:"-"`
}

// DefaultConfig returns secure defaults anchored on loopback trusted proxies and /var/sparkmail/tmp staging.
func DefaultConfig() ControlPlaneConfig {
	profile := DetectDistroProfileFromOSRelease("")
	return ControlPlaneConfig{
		ListenAdminAddr: DefaultListenAdminAddr,
		ListenWebAddr:   DefaultListenWebAddr,
		AgentSocketPath: DefaultSocketPath,
		DatabaseURL:     DefaultDatabasePath,
		StagingDir:      DefaultStagingDir,
		BlobDir:         DefaultBlobDir,
		VmailDir:        DefaultVmailDir,
		TrustedProxies:  []string{"127.0.0.1/32", "::1/128"},
		DistroID:        profile.ID,
		DistroVersion:   profile.VersionID,
		DistroProfile:   profile,
	}
}

// LoadFromFile reads YAML config from configPath (falling back to defaults when missing).
func LoadFromFile(configPath string) (ControlPlaneConfig, error) {
	cfg := DefaultConfig()
	if strings.TrimSpace(configPath) == "" {
		return cfg, nil
	}
	raw, err := os.ReadFile(configPath) // #nosec G304 -- operator-supplied config path at process boot
	if err != nil {
		if os.IsNotExist(err) {
			return cfg, nil
		}
		return cfg, err
	}
	if err := yaml.Unmarshal(raw, &cfg); err != nil {
		return cfg, err
	}
	if cfg.StagingDir == "" || strings.HasPrefix(cfg.StagingDir, "/tmp") {
		cfg.StagingDir = DefaultStagingDir
	}
	if cfg.AgentSocketPath == "" {
		cfg.AgentSocketPath = DefaultSocketPath
	}
	if len(cfg.TrustedProxies) == 0 {
		cfg.TrustedProxies = []string{"127.0.0.1/32", "::1/128"}
	}
	if strings.TrimSpace(cfg.ListenAdminAddr) == "" {
		cfg.ListenAdminAddr = DefaultListenAdminAddr
	}
	if strings.TrimSpace(cfg.ListenWebAddr) == "" {
		cfg.ListenWebAddr = DefaultListenWebAddr
	}
	if cfg.DistroID != "" {
		cfg.DistroProfile = ResolveDistroProfile(cfg.DistroID, cfg.DistroVersion)
	}
	return cfg, nil
}

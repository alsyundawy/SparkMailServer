/*
 * nginx.go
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
	"strings"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/config"
)

// RenderNginxVhostConfig renders an Nginx + Coraza >= v3.8.1 virtual host with Autodiscover & ActiveSync proxy support.
func RenderNginxVhostConfig(req *agentv1.SyncVirtualHostRequest) (string, error) {
	if req == nil {
		return "", errors.New("sync virtual host request is nil")
	}
	if err := ValidateDomain(req.GetDomainName()); err != nil {
		return "", err
	}
	dom := strings.ToLower(strings.TrimSpace(req.GetDomainName()))
	webPort := req.GetProxyPort()
	if webPort == 0 {
		webPort = 12080
	}
	adminUpstreamPort := uint32(19440)

	var b strings.Builder
	fmt.Fprintf(&b, "# Managed by SparkMailServer agent\nserver {\n  listen 80;\n  listen [::]:80;\n  server_name %s autodiscover.%s;\n", dom, dom)
	b.WriteString("  location ^~ /.well-known/acme-challenge/ { root /var/www/sparkmail-acme; }\n")
	if req.GetForceHttps() {
		b.WriteString("  location / { return 301 https://$host$request_uri; }\n")
	} else {
		fmt.Fprintf(&b, "  location / {\n    proxy_pass http://127.0.0.1:%d;\n    proxy_http_version 1.1;\n    proxy_set_header Host $host;\n    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n    proxy_set_header X-Forwarded-Proto $scheme;\n  }\n", webPort)
	}
	b.WriteString("}\n\n")

	if req.GetSslEnabled() {
		appendTLSBlock := func(listenSpec string, upstreamPort uint32, includeEAS bool) {
			fmt.Fprintf(&b, "server {\n  listen %s ssl;\n  listen [::]:%s ssl;\n  http2 on;\n  server_name %s autodiscover.%s;\n", listenSpec, listenSpec, dom, dom)
			fmt.Fprintf(&b, "  ssl_certificate /etc/letsencrypt/live/%s/fullchain.pem;\n", dom)
			fmt.Fprintf(&b, "  ssl_certificate_key /etc/letsencrypt/live/%s/privkey.pem;\n", dom)
			b.WriteString("  ssl_protocols TLSv1.2 TLSv1.3;\n")
			b.WriteString("  error_page 497 =301 https://$http_host$request_uri;\n")
			b.WriteString("  add_header Strict-Transport-Security \"max-age=63072000; includeSubDomains\" always;\n")
			b.WriteString("  add_header X-Frame-Options \"DENY\" always;\n")
			b.WriteString("  add_header X-Content-Type-Options \"nosniff\" always;\n")
			switch strings.ToLower(strings.TrimSpace(req.GetWafMode())) {
			case "enforcing", "on":
				b.WriteString("  coraza on;\n  coraza_rules_file /etc/nginx/coraza/sparkmail-coraza.conf;\n")
			case "detection":
				b.WriteString("  coraza on;\n  coraza_rules_file /etc/nginx/coraza/sparkmail-detection.conf;\n")
			}
			if includeEAS && req.GetEnableEasProxy() {
				b.WriteString("  location /Microsoft-Server-ActiveSync {\n    proxy_pass http://127.0.0.1:2084;\n    proxy_http_version 1.1;\n    proxy_read_timeout 3600s;\n    proxy_send_timeout 3600s;\n    proxy_set_header Host $host;\n    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n  }\n")
			}
			fmt.Fprintf(&b, "  location / {\n    proxy_pass http://127.0.0.1:%d;\n    proxy_http_version 1.1;\n    proxy_set_header Upgrade $http_upgrade;\n    proxy_set_header Connection \"upgrade\";\n    proxy_set_header Host $host;\n    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n    proxy_set_header X-Forwarded-Proto $scheme;\n  }\n}\n", upstreamPort)
		}
		appendTLSBlock("443", webPort, true)
		b.WriteByte('\n')
		appendTLSBlock("19443", adminUpstreamPort, false)
	}
	return b.String(), nil
}

// SyncVirtualHost atomically renders Nginx site configuration, tests with `nginx -t`, and reloads cleanly.
func SyncVirtualHost(ctx context.Context, profile config.DistroProfile, req *agentv1.SyncVirtualHostRequest) error {
	content, err := RenderNginxVhostConfig(req)
	if err != nil {
		return err
	}
	dom := strings.ToLower(strings.TrimSpace(req.GetDomainName()))
	confDir := profile.NginxConfDir
	if confDir == "" {
		confDir = "/etc/nginx/conf.d"
	}
	targetPath := filepath.Join(confDir, "sparkmail-"+dom+".conf")
	prev, readErr := os.ReadFile(filepath.Clean(targetPath)) // #nosec G304 -- validated domain filename in canonical NginxConfDir
	if err := WriteAtomic(targetPath, content, 0644); err != nil {
		return err
	}
	if err := DefaultConfigValidator(ctx, "nginx", targetPath); err != nil {
		if readErr == nil {
			_ = WriteAtomic(targetPath, string(prev), 0644)
		}
		return fmt.Errorf("nginx -t validation failed cleanly: %w", err)
	}
	return reloadPreferredServiceUnit(ctx, "sparkmail-proxy", "nginx")
}

const (
	corazaRulesDir           = "/etc/nginx/coraza"
	corazaMainRulesPath      = "/etc/nginx/coraza/sparkmail-coraza.conf"
	corazaDetectionRulesPath = "/etc/nginx/coraza/sparkmail-detection.conf"
	corazaThreatIPConfPath   = "/etc/nginx/coraza/sparkmail-threat-ip.conf"
	corazaThreatIPDataPath   = "/etc/nginx/coraza/threat-ips.data"
)

func ensureCorazaReadableDir(dir string) error {
	if err := os.MkdirAll(dir, 0o755); err != nil { // #nosec G301 -- unprivileged Nginx workers (www-data/nginx) read Coraza WAF rulesets post-fork
		return err
	}
	return os.Chmod(dir, 0o755) // #nosec G302 -- ensure upgraded 0750 directories become readable by Nginx workers
}

func ensureCorazaProfileFiles(corazaDir string, activeProfiles []string) []string {
	profilesDir := filepath.Join(corazaDir, "profiles")
	_ = ensureCorazaReadableDir(profilesDir)
	var includes []string
	seen := make(map[string]struct{}, len(activeProfiles))
	for _, p := range activeProfiles {
		clean := strings.TrimSpace(p)
		if clean == "" || strings.ContainsAny(clean, "/\\..\r\n") {
			continue
		}
		if _, dup := seen[clean]; dup {
			continue
		}
		seen[clean] = struct{}{}
		profPath := filepath.Join(profilesDir, clean+".conf")
		if _, err := os.Stat(profPath); os.IsNotExist(err) {
			_ = WriteAtomic(profPath, fmt.Sprintf("# SparkMailServer Coraza profile baseline (%s)\n", clean), 0644)
		}
		includes = append(includes, profPath)
	}
	return includes
}

func renderCorazaPolicyContent(engineMode string, profilePaths []string, threatIPConfPath string, includeThreatIP bool) string {
	var b strings.Builder
	b.WriteString("# SparkMailServer Coraza >= v3.8.1 Policy\n")
	b.WriteString(engineMode)
	b.WriteByte('\n')
	for _, profPath := range profilePaths {
		fmt.Fprintf(&b, "Include %s\n", profPath)
	}
	if includeThreatIP && threatIPConfPath != "" {
		fmt.Fprintf(&b, "Include %s\n", threatIPConfPath)
	}
	return b.String()
}

// SyncWAFRulesPolicy updates Coraza >= v3.8.1 mode policy cleanly.
func SyncWAFRulesPolicy(ctx context.Context, wafMode string, activeProfiles []string) error {
	mode := "SecRuleEngine DetectionOnly"
	if strings.EqualFold(wafMode, "enforcing") || strings.EqualFold(wafMode, "on") {
		mode = "SecRuleEngine On"
	} else if strings.EqualFold(wafMode, "off") {
		mode = "SecRuleEngine Off"
	}
	if err := ensureCorazaReadableDir(corazaRulesDir); err != nil {
		return err
	}
	profilePaths := ensureCorazaProfileFiles(corazaRulesDir, activeProfiles)
	includeThreat := false
	if _, err := os.Stat(corazaThreatIPConfPath); err == nil {
		includeThreat = true
	}
	mainContent := renderCorazaPolicyContent(mode, profilePaths, corazaThreatIPConfPath, includeThreat)
	detContent := renderCorazaPolicyContent("SecRuleEngine DetectionOnly", profilePaths, corazaThreatIPConfPath, includeThreat)
	if err := WriteAtomic(corazaMainRulesPath, mainContent, 0644); err != nil {
		return err
	}
	if err := WriteAtomic(corazaDetectionRulesPath, detContent, 0644); err != nil {
		return err
	}
	if err := DefaultConfigValidator(ctx, "nginx", ""); err != nil {
		return err
	}
	return reloadPreferredServiceUnit(ctx, "sparkmail-proxy", "nginx")
}

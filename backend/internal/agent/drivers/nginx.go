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
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
)

// RenderNginxVhostConfig renders an Nginx + Coraza >= v3.8.1 virtual host with Autodiscover & ActiveSync proxy support.
func RenderNginxVhostConfig(req *agentv1.SyncVirtualHostRequest) (string, error) {
	if req == nil {
		return "", fmt.Errorf("sync virtual host request is nil")
	}
	if err := ValidateDomain(req.GetDomainName()); err != nil {
		return "", err
	}
	dom := strings.ToLower(strings.TrimSpace(req.GetDomainName()))
	port := req.GetProxyPort()
	if port == 0 {
		port = 2083
	}

	var b strings.Builder
	fmt.Fprintf(&b, "# Managed by SparkMailServer agent\nserver {\n  listen 80;\n  listen [::]:80;\n  server_name %s autodiscover.%s;\n", dom, dom)
	b.WriteString("  location ^~ /.well-known/acme-challenge/ { root /var/www/sparkmail-acme; }\n")
	if req.GetForceHttps() {
		b.WriteString("  location / { return 301 https://$host$request_uri; }\n")
	}
	b.WriteString("}\n\n")

	if req.GetSslEnabled() {
		fmt.Fprintf(&b, "server {\n  listen 443 ssl;\n  listen [::]:443 ssl;\n  http2 on;\n  server_name %s autodiscover.%s;\n", dom, dom)
		fmt.Fprintf(&b, "  ssl_certificate /etc/letsencrypt/live/%s/fullchain.pem;\n", dom)
		fmt.Fprintf(&b, "  ssl_certificate_key /etc/letsencrypt/live/%s/privkey.pem;\n", dom)
		b.WriteString("  ssl_protocols TLSv1.2 TLSv1.3;\n")
		b.WriteString("  add_header Strict-Transport-Security \"max-age=63072000; includeSubDomains\" always;\n")
		b.WriteString("  add_header X-Frame-Options \"DENY\" always;\n")
		b.WriteString("  add_header X-Content-Type-Options \"nosniff\" always;\n")
		switch strings.ToLower(strings.TrimSpace(req.GetWafMode())) {
		case "enforcing", "on":
			b.WriteString("  coraza on;\n  coraza_rules_file /etc/nginx/coraza/sparkmail-coraza.conf;\n")
		case "detection":
			b.WriteString("  coraza on;\n  coraza_rules_file /etc/nginx/coraza/sparkmail-detection.conf;\n")
		}
		if req.GetEnableEasProxy() {
			b.WriteString("  location /Microsoft-Server-ActiveSync {\n    proxy_pass http://127.0.0.1:2084;\n    proxy_http_version 1.1;\n    proxy_read_timeout 3600s;\n    proxy_send_timeout 3600s;\n    proxy_set_header Host $host;\n    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n  }\n")
		}
		fmt.Fprintf(&b, "  location / {\n    proxy_pass http://127.0.0.1:%d;\n    proxy_http_version 1.1;\n    proxy_set_header Upgrade $http_upgrade;\n    proxy_set_header Connection \"upgrade\";\n    proxy_set_header Host $host;\n    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n    proxy_set_header X-Forwarded-Proto $scheme;\n  }\n}\n", port)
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
	_, err = execsafe.RunDirect(ctx, 10*time.Second, systemctlBin, actionReload, "nginx")
	return err
}

// SyncWAFRulesPolicy updates Coraza >= v3.8.1 mode policy cleanly.
func SyncWAFRulesPolicy(ctx context.Context, wafMode string, activeProfiles []string) error {
	mode := "SecRuleEngine DetectionOnly"
	if strings.EqualFold(wafMode, "enforcing") || strings.EqualFold(wafMode, "on") {
		mode = "SecRuleEngine On"
	} else if strings.EqualFold(wafMode, "off") {
		mode = "SecRuleEngine Off"
	}
	var b strings.Builder
	b.WriteString("# SparkMailServer Coraza >= v3.8.1 Policy\n")
	b.WriteString(mode)
	b.WriteByte('\n')
	for _, p := range activeProfiles {
		clean := strings.TrimSpace(p)
		if clean == "" || strings.ContainsAny(clean, "/\\..\r\n") {
			continue
		}
		fmt.Fprintf(&b, "Include /etc/nginx/coraza/profiles/%s.conf\n", clean)
	}
	if err := WriteAtomic("/etc/nginx/coraza/sparkmail-coraza.conf", b.String(), 0644); err != nil {
		return err
	}
	if err := DefaultConfigValidator(ctx, "nginx", ""); err != nil {
		return err
	}
	_, err := execsafe.RunDirect(ctx, 10*time.Second, systemctlBin, actionReload, "nginx")
	return err
}

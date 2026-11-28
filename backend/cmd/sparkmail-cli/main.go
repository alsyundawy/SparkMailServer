/*
 * main.go (sparkmail-cli)
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/auth"
	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
)

func generateBootstrapPassword() (string, error) {
	buf := make([]byte, 18)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

func runBootstrapAdminCLI(ctx context.Context, repo *core.Repo, args []string, stdout io.Writer) error {
	if len(args) < 3 {
		return fmt.Errorf("usage: prov bootstrap-admin <org_name> <domain> <admin_email> [password]")
	}
	orgName, domName, adminEmail := args[0], args[1], args[2]
	generated := false
	pass := ""
	if len(args) >= 4 {
		pass = args[3]
	} else {
		var err error
		pass, err = generateBootstrapPassword()
		if err != nil {
			return err
		}
		generated = true
	}

	localPart, _, _ := strings.Cut(adminEmail, "@")
	org, err := repo.CreateOrganization(ctx, orgName, strings.ToLower(strings.ReplaceAll(orgName, " ", "-")), 100, 5000)
	if err != nil {
		return err
	}
	dom, err := repo.CreateDomain(ctx, org.ID, domName, "default", "testing")
	if err != nil {
		return err
	}
	hash, err := auth.HashPasswordDovecot(pass)
	if err != nil {
		return err
	}
	accID, email, err := repo.CreateAccount(ctx, core.AccountInput{
		OrgID: org.ID, DomainID: dom.ID, LocalPart: localPart,
		DisplayName: "Global Admin", PasswordHash: hash, Role: core.RoleGlobalAdmin,
	})
	if err != nil {
		return err
	}
	_, _ = repo.AppendAuditLog(ctx, core.AuditEventInput{
		ActorID: accID, ActorEmail: email, Action: "cli.bootstrap_admin",
		ResourceType: "account", ResourceID: accID, IPAddress: "127.0.0.1",
	})
	payload := map[string]any{
		"org_id":     org.ID,
		"domain_id":  dom.ID,
		"account_id": accID,
		"email":      email,
	}
	if generated {
		payload["generated_bootstrap_password"] = pass
	}
	return json.NewEncoder(stdout).Encode(payload)
}

func runProvCLI(ctx context.Context, repo *core.Repo, args []string, stdout io.Writer) error {
	if len(args) < 1 {
		return fmt.Errorf("usage: prov <bootstrap-admin|domain>")
	}
	switch args[0] {
	case "bootstrap-admin":
		return runBootstrapAdminCLI(ctx, repo, args[1:], stdout)
	case "domain":
		if len(args) < 3 {
			return fmt.Errorf("usage: prov domain <org_id> <domain_name>")
		}
		dom, err := repo.CreateDomain(ctx, args[1], args[2], "default", "testing")
		if err != nil {
			return err
		}
		return json.NewEncoder(stdout).Encode(dom)
	default:
		return fmt.Errorf("unknown prov subcommand %q", args[0])
	}
}

var zimbraStyleServices = []string{
	"sparkmail-dnscache",
	"sparkmail-mta",
	"sparkmail-store",
	"sparkmail-antispam",
	"sparkmail-antivirus",
	"sparkmail-cache",
	"sparkmail-proxy",
	"sparkmail-agent",
	"sparkmail-web",
	"sparkmail-worker",
	"sparkmail-eas",
}

func resolveServiceUnitArg(name string) (string, error) {
	u := strings.ToLower(strings.TrimSpace(name))
	if u == "" || u == "all" {
		return "all", nil
	}
	if !strings.HasPrefix(u, "sparkmail-") {
		u = "sparkmail-" + u
	}
	for _, svc := range zimbraStyleServices {
		if svc == u {
			return svc, nil
		}
	}
	return "", fmt.Errorf("unknown SparkMail service %q", name)
}

func runCtlCLI(args []string, stdout io.Writer) error {
	if len(args) < 1 {
		return fmt.Errorf("usage: ctl <status|start|stop|restart|reload> [service|all]")
	}
	act := strings.ToLower(strings.TrimSpace(args[0]))
	switch act {
	case "status", "start", "stop", "restart", "reload":
	default:
		return fmt.Errorf("unsupported ctl action %q", act)
	}
	target := "all"
	if len(args) >= 2 {
		var err error
		target, err = resolveServiceUnitArg(args[1])
		if err != nil {
			return err
		}
	}
	units := zimbraStyleServices
	if target != "all" {
		units = []string{target}
	}
	sysAct := act
	if act == "status" {
		sysAct = "is-active"
	}
	results := make([]map[string]string, 0, len(units))
	for _, unit := range units {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		cmd := exec.CommandContext(ctx, "/usr/bin/systemctl", sysAct, unit) // #nosec G204 -- strictly allowlisted action and sparkmail-* systemd unit
		out, err := cmd.CombinedOutput()
		cancel()
		state := strings.TrimSpace(string(out))
		if err != nil && state == "" {
			state = err.Error()
		}
		if act == "status" && state == "" {
			state = "inactive"
		} else if act != "status" && err == nil {
			state = "ok"
		}
		results = append(results, map[string]string{"service": unit, "action": act, "status": state})
	}
	return json.NewEncoder(stdout).Encode(map[string]any{"services": results})
}

func runCLI(args []string, stdout io.Writer) error {
	fs := flag.NewFlagSet("sparkmail-cli", flag.ContinueOnError)
	fs.SetOutput(stdout)
	cfgPath := fs.String("config", "/etc/sparkmail/sparkmail.yaml", "Path to SparkMailServer config YAML")
	dbOverride := fs.String("db", "", "Database DSN override")
	if err := fs.Parse(args); err != nil {
		return err
	}
	rest := fs.Args()
	if len(rest) == 0 {
		_, _ = fmt.Fprintln(stdout, "Usage: sparkmail-cli [--db DSN] <prov|ctl|audit|migrate> ...")
		return nil
	}
	if strings.EqualFold(rest[0], "ctl") {
		return runCtlCLI(rest[1:], stdout)
	}

	cfg, _ := config.LoadFromFile(*cfgPath)
	if *dbOverride != "" {
		cfg.DatabaseURL = *dbOverride
	}

	ctx := context.Background()
	db, err := store.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer func() { _ = db.Close() }()
	if err := db.MigrateUp(ctx); err != nil {
		return err
	}
	repo := core.NewRepo(db)

	switch strings.ToLower(rest[0]) {
	case "prov":
		return runProvCLI(ctx, repo, rest[1:], stdout)
	case "audit":
		cnt, valid, broken, aErr := repo.VerifyAuditLogChain(ctx)
		if aErr != nil {
			return aErr
		}
		return json.NewEncoder(stdout).Encode(map[string]any{"count": cnt, "chain_valid": valid, "broken_at_seq": broken})
	case "migrate":
		_, _ = fmt.Fprintln(stdout, `{"migrated":true}`)
		return nil
	default:
		return fmt.Errorf("unknown subcommand %q", rest[0])
	}
}

func main() {
	if err := runCLI(os.Args[1:], os.Stdout); err != nil {
		fmt.Fprintf(os.Stderr, "sparkmail-cli error: %v\n", err)
		os.Exit(1)
	}
}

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
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
	"time"

	"mail-hostname/backend/internal/agent/drivers"
	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/config"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/web/store"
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
		return errors.New("usage: prov bootstrap-admin <org_name> <domain> <admin_email> [password]")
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
	_ = repo.EnsureDefaultMailboxes(ctx, accID)
	if os.Geteuid() == 0 {
		_, _ = syncRepoMapsToHost(ctx, repo, drivers.DefaultMailMapPaths())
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

type syncMailboxRow struct {
	accID, dom, lp, hash, status string
	cosQuota, overrideQuota      int64
}

func syncRepoDomains(ctx context.Context, repo *core.Repo, paths drivers.MailMapPaths) (int, error) {
	domains, err := repo.ListDomains(ctx, "")
	if err != nil {
		return 0, err
	}
	for _, dom := range domains {
		res, pErr := drivers.ProvisionMailDomain(ctx, paths, dom.DomainName, dom.DKIMSelector, dom.MTASTSMode)
		if pErr != nil {
			return 0, fmt.Errorf("sync domain %s: %w", dom.DomainName, pErr)
		}
		if res != nil && res.DKIMRSADNS != "" && dom.DKIMRSAPublic == "" {
			_, _ = repo.Store.Exec(ctx,
				`UPDATE domains SET dkim_rsa_public = ?, dkim_ed25519_public = ? WHERE id = ?`,
				res.DKIMRSADNS, res.DKIMEd25519DNS, dom.ID,
			)
		}
	}
	return len(domains), nil
}

func fetchSyncMailboxRows(ctx context.Context, repo *core.Repo) ([]syncMailboxRow, error) {
	rows, err := repo.Store.Query(ctx,
		`SELECT a.id, d.domain_name, a.local_part, a.password_hash, COALESCE(c.quota_mb, 10240), a.quota_override_mb, a.status
		 FROM accounts a
		 JOIN domains d ON d.id = a.domain_id
		 LEFT JOIN classes_of_service c ON c.id = a.cos_id
		 WHERE a.deleted_at IS NULL`,
	)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var items []syncMailboxRow
	for rows.Next() {
		var r syncMailboxRow
		if sErr := rows.Scan(&r.accID, &r.dom, &r.lp, &r.hash, &r.cosQuota, &r.overrideQuota, &r.status); sErr != nil {
			return nil, sErr
		}
		items = append(items, r)
	}
	return items, rows.Err()
}

func resolveEffectiveQuotaMB(overrideQuota, cosQuota int64) int64 {
	if overrideQuota > 0 {
		return overrideQuota
	}
	if cosQuota > 0 {
		return cosQuota
	}
	return 10240
}

func syncRepoMapsToHost(ctx context.Context, repo *core.Repo, paths drivers.MailMapPaths) (map[string]any, error) {
	domCount, err := syncRepoDomains(ctx, repo, paths)
	if err != nil {
		return nil, err
	}
	items, err := fetchSyncMailboxRows(ctx, repo)
	if err != nil {
		return nil, err
	}

	accCount := 0
	for _, r := range items {
		_ = repo.EnsureDefaultMailboxes(ctx, r.accID)
		q := resolveEffectiveQuotaMB(r.overrideQuota, r.cosQuota)
		if sErr := drivers.SyncMailboxWithPaths(ctx, paths, drivers.MailboxSyncConfig{
			DomainName:   r.dom,
			LocalPart:    r.lp,
			PasswordHash: r.hash,
			QuotaMB:      uint64(q), // #nosec G115 -- clamped positive quota above
			Active:       r.status == "active",
		}); sErr != nil {
			return nil, fmt.Errorf("sync mailbox %s@%s: %w", r.lp, r.dom, sErr)
		}
		accCount++
	}
	return map[string]any{"domains_synced": domCount, "mailboxes_synced": accCount}, nil
}

func runProvCLI(ctx context.Context, repo *core.Repo, args []string, stdout io.Writer) error {
	if len(args) < 1 {
		return errors.New("usage: prov <bootstrap-admin|create-user|set-password|domain|sync-mail-maps>")
	}
	switch args[0] {
	case "bootstrap-admin":
		return runBootstrapAdminCLI(ctx, repo, args[1:], stdout)
	case "create-user":
		return runProvCreateUserCLI(ctx, repo, args[1:], stdout)
	case "set-password":
		return runProvSetPasswordCLI(ctx, repo, args[1:], stdout)
	case "domain":
		if len(args) < 3 {
			return errors.New("usage: prov domain <org_id> <domain_name>")
		}
		dom, err := repo.CreateDomain(ctx, args[1], args[2], "default", "testing")
		if err != nil {
			return err
		}
		return json.NewEncoder(stdout).Encode(dom)
	case "sync-mail-maps":
		res, err := syncRepoMapsToHost(ctx, repo, drivers.DefaultMailMapPaths())
		if err != nil {
			return err
		}
		return json.NewEncoder(stdout).Encode(res)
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
	"sparkmail-amavis",
	"sparkmail-policyd",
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
		return errors.New("usage: ctl <status|start|stop|restart|reload> [service|all]")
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

func runQueueCLI(args []string, stdout io.Writer) error {
	act := "list"
	if len(args) > 0 {
		act = strings.ToLower(strings.TrimSpace(args[0]))
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	switch act {
	case "status", "list":
		res, err := drivers.ManagePostfixQueueBulk(ctx, "list", "")
		if err != nil {
			pq := "/opt/sparkmail/postfix/sbin/postqueue"
			if _, stErr := os.Stat(pq); stErr != nil {
				pq = "/usr/sbin/postqueue"
			}
			out, pErr := exec.CommandContext(ctx, pq, "-j").CombinedOutput() // #nosec G204 -- fixed postqueue binary
			if pErr != nil {
				return pErr
			}
			items, parseErr := drivers.ParsePostqueueJSON(string(out))
			if parseErr != nil {
				return parseErr
			}
			return json.NewEncoder(stdout).Encode(map[string]any{"count": len(items), "items": items})
		}
		return json.NewEncoder(stdout).Encode(res)
	case "flush":
		res, err := drivers.ManagePostfixQueueBulk(ctx, "flush", "")
		if err != nil {
			return err
		}
		return json.NewEncoder(stdout).Encode(res)
	case "repair":
		res, err := drivers.ManagePostfixQueueBulk(ctx, "repair_corrupt", "")
		if err != nil {
			return err
		}
		return json.NewEncoder(stdout).Encode(res)
	default:
		return errors.New("usage: queue <status|flush|repair>")
	}
}

func runDomainCLI(ctx context.Context, repo *core.Repo, args []string, stdout io.Writer) error {
	if len(args) == 0 || strings.EqualFold(args[0], "list") {
		list, err := repo.ListDomains(ctx, "")
		if err != nil {
			return err
		}
		return json.NewEncoder(stdout).Encode(map[string]any{"domains": list})
	}
	return errors.New("usage: domain list")
}

func runAccountCLI(ctx context.Context, repo *core.Repo, args []string, stdout io.Writer) error {
	if len(args) == 0 || strings.EqualFold(args[0], "list") {
		rows, err := repo.Store.Query(ctx,
			`SELECT id, email, role, status, quota_override_mb FROM accounts WHERE deleted_at IS NULL ORDER BY email ASC`,
		)
		if err != nil {
			return err
		}
		defer func() { _ = rows.Close() }()
		out := make([]map[string]any, 0)
		for rows.Next() {
			var id, email, role, status string
			var q int64
			if rows.Scan(&id, &email, &role, &status, &q) == nil {
				out = append(out, map[string]any{
					"id": id, "email": email, "role": role, "status": status, "quota_override_mb": q,
				})
			}
		}
		if err := rows.Err(); err != nil {
			return err
		}
		return json.NewEncoder(stdout).Encode(map[string]any{"accounts": out})
	}
	return errors.New("usage: account list")
}

var (
	// Version is stamped at build time via -ldflags.
	Version = "1.1.3"
	// Commit is stamped at build time via -ldflags.
	Commit = "dev"
)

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
		_, _ = fmt.Fprintln(stdout, "Usage: sparkmail-cli [--db DSN] <prov|ctl|domain|account|queue|audit|migrate|version> ...")
		return nil
	}
	switch strings.ToLower(rest[0]) {
	case "version":
		return json.NewEncoder(stdout).Encode(map[string]string{"version": Version, "commit": Commit})
	case "ctl":
		return runCtlCLI(rest[1:], stdout)
	case "queue":
		return runQueueCLI(rest[1:], stdout)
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
	case "domain":
		return runDomainCLI(ctx, repo, rest[1:], stdout)
	case "account":
		return runAccountCLI(ctx, repo, rest[1:], stdout)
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

/*
 * runner.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package execsafe

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"
	"time"
)

// #nosec G101 -- canonical allowlist of system binaries, not credentials
var allowedBinaries = map[string]string{
	"/usr/sbin/nginx":                               "/usr/sbin/nginx",
	"/usr/local/bin/nginx":                          "/usr/local/bin/nginx",
	"/opt/sparkmail/nginx/sbin/nginx":               "/opt/sparkmail/nginx/sbin/nginx",
	"/opt/sparkmail/common/bin/openssl":             "/opt/sparkmail/common/bin/openssl",
	"/usr/bin/openssl":                              "/usr/bin/openssl",
	"/usr/bin/systemctl":                            "/usr/bin/systemctl",
	"/bin/systemctl":                                "/bin/systemctl",
	"/usr/bin/systemd-run":                          "/usr/bin/systemd-run",
	"/usr/bin/journalctl":                           "/usr/bin/journalctl",
	"/bin/journalctl":                               "/bin/journalctl",
	"/usr/bin/chown":                                "/usr/bin/chown",
	"/usr/bin/chmod":                                "/usr/bin/chmod",
	"/usr/bin/rspamadm":                             "/usr/bin/rspamadm",
	"/usr/bin/rspamc":                               "/usr/bin/rspamc",
	"/opt/sparkmail/rspamd/bin/rspamadm":            "/opt/sparkmail/rspamd/bin/rspamadm",
	"/opt/sparkmail/rspamd/bin/rspamc":              "/opt/sparkmail/rspamd/bin/rspamc",
	"/opt/sparkmail/rspamd/bin/rspamd":              "/opt/sparkmail/rspamd/bin/rspamd",
	"/usr/bin/doveadm":                              "/usr/bin/doveadm",
	"/usr/bin/doveconf":                             "/usr/bin/doveconf",
	"/usr/bin/sievec":                               "/usr/bin/sievec",
	"/usr/sbin/dovecot":                             "/usr/sbin/dovecot",
	"/opt/sparkmail/dovecot/sbin/dovecot":           "/opt/sparkmail/dovecot/sbin/dovecot",
	"/opt/sparkmail/dovecot/bin/sievec":             "/opt/sparkmail/dovecot/bin/sievec",
	"/usr/bin/clamdscan":                            "/usr/bin/clamdscan",
	"/usr/sbin/clamd":                               "/usr/sbin/clamd",
	"/opt/sparkmail/clamav/bin/clamdscan":           "/opt/sparkmail/clamav/bin/clamdscan",
	"/opt/sparkmail/clamav/bin/clamscan":            "/opt/sparkmail/clamav/bin/clamscan",
	"/opt/sparkmail/clamav/sbin/clamd":              "/opt/sparkmail/clamav/sbin/clamd",
	"/opt/sparkmail/amavis/sbin/amavisd":            "/opt/sparkmail/amavis/sbin/amavisd",
	"/usr/sbin/amavisd-new":                         "/usr/sbin/amavisd-new",
	"/opt/sparkmail/policyd/sbin/sparkmail-policyd": "/opt/sparkmail/policyd/sbin/sparkmail-policyd",
	"/usr/local/bin/sparkmail-policyd":              "/usr/local/bin/sparkmail-policyd",
	"/opt/sparkmail/bin/sparkmail-ctl":              "/opt/sparkmail/bin/sparkmail-ctl",
	"/usr/local/bin/sparkmail-ctl":                  "/usr/local/bin/sparkmail-ctl",
	"/usr/sbin/postfix":                             "/usr/sbin/postfix",
	"/usr/sbin/postconf":                            "/usr/sbin/postconf",
	"/usr/sbin/postmap":                             "/usr/sbin/postmap",
	"/usr/sbin/postqueue":                           "/usr/sbin/postqueue",
	"/usr/sbin/postsuper":                           "/usr/sbin/postsuper",
	"/usr/sbin/postcat":                             "/usr/sbin/postcat",
	"/usr/sbin/sendmail":                            "/usr/sbin/sendmail",
	"/opt/sparkmail/postfix/sbin/postfix":           "/opt/sparkmail/postfix/sbin/postfix",
	"/opt/sparkmail/postfix/sbin/postconf":          "/opt/sparkmail/postfix/sbin/postconf",
	"/opt/sparkmail/postfix/sbin/postmap":           "/opt/sparkmail/postfix/sbin/postmap",
	"/opt/sparkmail/postfix/sbin/postqueue":         "/opt/sparkmail/postfix/sbin/postqueue",
	"/opt/sparkmail/postfix/sbin/postsuper":         "/opt/sparkmail/postfix/sbin/postsuper",
	"/opt/sparkmail/postfix/sbin/postcat":           "/opt/sparkmail/postfix/sbin/postcat",
	"/opt/sparkmail/postfix/sbin/sendmail":          "/opt/sparkmail/postfix/sbin/sendmail",
	"/opt/sparkmail/dovecot/bin/doveconf":           "/opt/sparkmail/dovecot/bin/doveconf",
	"/opt/sparkmail/dovecot/bin/doveadm":            "/opt/sparkmail/dovecot/bin/doveadm",
	"/opt/sparkmail/unbound/sbin/unbound":           "/opt/sparkmail/unbound/sbin/unbound",
	"/opt/sparkmail/unbound/sbin/unbound-checkconf": "/opt/sparkmail/unbound/sbin/unbound-checkconf",
	"/opt/sparkmail/unbound/sbin/unbound-control":   "/opt/sparkmail/unbound/sbin/unbound-control",
	"/opt/sparkmail/unbound/sbin/unbound-anchor":    "/opt/sparkmail/unbound/sbin/unbound-anchor",
	"/usr/sbin/unbound":                             "/usr/sbin/unbound",
	"/usr/sbin/unbound-checkconf":                   "/usr/sbin/unbound-checkconf",
	"/usr/sbin/unbound-control":                     "/usr/sbin/unbound-control",
	"/usr/sbin/unbound-anchor":                      "/usr/sbin/unbound-anchor",
	"/usr/bin/mariadb":                              "/usr/bin/mariadb",
	"/usr/sbin/mariadbd":                            "/usr/sbin/mariadbd",
	"/usr/bin/psql":                                 "/usr/bin/psql",
	"/usr/bin/pg_dump":                              "/usr/bin/pg_dump",
	"/usr/bin/certbot":                              "/usr/bin/certbot",
	"/opt/sparkmail/restic/bin/restic":              "/opt/sparkmail/restic/bin/restic",
	"/usr/bin/restic":                               "/usr/bin/restic",
	"/usr/bin/rclone":                               "/usr/bin/rclone",
	"/usr/sbin/nft":                                 "/usr/sbin/nft",
	"/usr/bin/firewall-cmd":                         "/usr/bin/firewall-cmd",
	"/usr/bin/cscli":                                "/usr/bin/cscli",
	"/usr/bin/ausearch":                             "/usr/bin/ausearch",
	"/usr/sbin/semodule":                            "/usr/sbin/semodule",
	"/usr/bin/chronyc":                              "/usr/bin/chronyc",
	"/bin/chronyc":                                  "/bin/chronyc",
	"/usr/bin/timedatectl":                          "/usr/bin/timedatectl",
	"/usr/bin/freshclam":                            "/usr/bin/freshclam",
	"/opt/sparkmail/clamav/bin/freshclam":           "/opt/sparkmail/clamav/bin/freshclam",
}

var cleanEnv = []string{
	"PATH=/usr/sbin:/usr/bin:/sbin:/bin",
	"LC_ALL=C.UTF-8",
	"LANG=C.UTF-8",
}

// prohibitedEnvKeys prevents dynamic-linker and shell-startup injection (CWE-426).
var prohibitedEnvKeys = map[string]bool{
	"PATH":            true,
	"LD_PRELOAD":      true,
	"LD_LIBRARY_PATH": true,
	"LD_AUDIT":        true,
	"BASH_ENV":        true,
	"ENV":             true,
	"IFS":             true,
	"GCONV_PATH":      true,
}

// IsBinaryAllowlisted reports whether binary is in the canonical zero-shell allowlist.
func IsBinaryAllowlisted(binary string) bool {
	_, ok := allowedBinaries[binary]
	return ok
}

// RunDirect executes an allowlisted binary with a deterministic clean environment.
func RunDirect(ctx context.Context, timeout time.Duration, binary string, args ...string) (string, error) {
	return runCommand(ctx, timeout, 0, 0, false, false, nil, nil, binary, args...)
}

// RunDirectCombined executes an allowlisted binary and returns combined stdout+stderr output cleanly.
func RunDirectCombined(ctx context.Context, timeout time.Duration, binary string, args ...string) (string, error) {
	return runCommand(ctx, timeout, 0, 0, false, true, nil, nil, binary, args...)
}

// RunDirectWithInput executes an allowlisted binary passing stdin safely without shell/cmdline secret leakage (CWE-214).
func RunDirectWithInput(ctx context.Context, timeout time.Duration, stdin []byte, binary string, args ...string) (string, error) {
	return runCommand(ctx, timeout, 0, 0, false, false, nil, stdin, binary, args...)
}

// RunWithEnv executes an allowlisted binary with clean defaults plus sanitized caller env vars.
func RunWithEnv(ctx context.Context, timeout time.Duration, extraEnv []string, binary string, args ...string) (string, error) {
	return runCommand(ctx, timeout, 0, 0, false, false, extraEnv, nil, binary, args...)
}

// RunAsUser executes an allowlisted binary dropped to a non-root UID/GID (>= 2000, or vmail 5000).
func RunAsUser(ctx context.Context, timeout time.Duration, uid, gid uint32, extraEnv []string, binary string, args ...string) (string, error) {
	if uid < 2000 || gid < 2000 {
		return "", fmt.Errorf("security violation: non-root execution requires UID/GID >= 2000 (got %d:%d)", uid, gid)
	}
	return runCommand(ctx, timeout, uid, gid, true, false, extraEnv, nil, binary, args...)
}

func sanitizeExtraEnv(extraEnv []string) ([]string, error) {
	merged := make([]string, 0, len(cleanEnv)+len(extraEnv))
	merged = append(merged, cleanEnv...)

	for _, kv := range extraEnv {
		if strings.ContainsAny(kv, "\x00\r\n") {
			return nil, errors.New("security violation: environment entry contains control characters")
		}
		eq := strings.IndexByte(kv, '=')
		if eq <= 0 {
			return nil, fmt.Errorf("security violation: invalid environment entry %q", kv)
		}
		key := strings.ToUpper(strings.TrimSpace(kv[:eq]))
		if prohibitedEnvKeys[key] || strings.HasPrefix(key, "LD_") {
			return nil, fmt.Errorf("security violation: forbidden environment override %q", key)
		}
		merged = append(merged, kv)
	}
	return merged, nil
}

func runCommand(ctx context.Context, timeout time.Duration, uid, gid uint32, dropPrivs, combineStderr bool, extraEnv []string, stdin []byte, binary string, args ...string) (string, error) {
	canonicalBin, ok := allowedBinaries[binary]
	if !ok {
		return "", fmt.Errorf("security violation: binary %q is not in allowlist", binary)
	}

	cleanArgs := make([]string, len(args))
	for i, arg := range args {
		if strings.ContainsAny(arg, "\x00\r\n") {
			return "", errors.New("security violation: argument contains control characters")
		}
		cleanArgs[i] = arg
	}

	env, err := sanitizeExtraEnv(extraEnv)
	if err != nil {
		return "", err
	}

	execCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	cmd := exec.CommandContext(execCtx, canonicalBin, cleanArgs...) // #nosec G204 -- strictly resolved against allowedBinaries map # nosemgrep: go.lang.security.audit.dangerous-exec-command.dangerous-exec-command
	cmd.Env = env
	if len(stdin) > 0 {
		cmd.Stdin = bytes.NewReader(stdin)
	}
	if dropPrivs {
		if cErr := applyProcessCredential(cmd, uid, gid); cErr != nil {
			return "", cErr
		}
	}

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	if combineStderr {
		cmd.Stderr = &stdout
	} else {
		cmd.Stderr = &stderr
	}

	if err := cmd.Run(); err != nil {
		errTxt := strings.TrimSpace(stderr.String())
		if combineStderr && errTxt == "" {
			errTxt = strings.TrimSpace(stdout.String())
		}
		return "", fmt.Errorf("execution %s failed (%w): %s", canonicalBin, err, errTxt)
	}
	return stdout.String(), nil
}

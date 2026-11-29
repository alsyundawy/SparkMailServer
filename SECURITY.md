# Security Policy

## Reporting a Vulnerability

**SparkMailServer** treats privilege boundary isolation, mail parsing safety, HTML XSS defense, TLS verification, and tenant isolation as non-negotiable invariants.

If you discover a security vulnerability, **please do not open a public GitHub issue or pull request**. Report it privately via the **[SparkMailServer Security Advisories](https://github.com/alsyundawy/SparkMailServer/security/advisories/new)** page or email `alsyundawy@gmail.com`.

Please include:

- A concise description of the vulnerability, affected subsystem, and potential impact.
- Target OS distribution (`Debian 11/12/13`, `Ubuntu 22.04/24.04/26.04`, `EL8/EL9/EL10`) and version/commit SHA.
- Minimal sanitized reproduction steps (no real customer emails, passwords, or private DKIM keys).

## Supported Versions

| Version                            | Supported | Notes                                                  |
| :--------------------------------- | :-------- | :----------------------------------------------------- |
| `main` (Pre-release / Development) | ✅        | Active architecture & implementation branch            |
| Future `1.x` releases              | ✅        | Latest stable minor series receives full CVE backports |

## Mandatory Security & Engine Floors

All implementations and PRs MUST enforce these non-negotiable baselines:

1. **Dual-Plane Privilege Separation (`CWE-269`)**: Unprivileged `sparkmail-web` runs with zero Linux capabilities; `sparkmail-agent` verifies callers via kernel `SO_PEERCRED`.
2. **Zero Shell Execution (`CWE-78` / `CWE-426`)**: No `/bin/sh -c`, no `eval`, no `swatchdog` log-pipe hooks; use `execsafe.RunDirect` canonical binary allowlists and clean `cmd.Env`.
3. **Filesystem Confinement (`CWE-22` / `CWE-59` / `CWE-362`)**: Confine tenant archive/file/blob writes via `unix.Openat2` (`RESOLVE_BENEATH | RESOLVE_NO_SYMLINKS`) in UID/GID-dropped subprocesses and stage temp files under `/var/sparkmail/tmp` (never `/tmp` RAM `tmpfs`).
4. **Sieve & Email XSS Isolation (`CWE-94` / `CWE-79`)**: Enforce RFC 5228 dot-stuffing + `sievec` pre-validation under `vmail`, dual Go + `DOMPurify` HTML mail sanitization with default remote image blocking, and strict non-SMTP separation for Shared Inbox `internal_comments`.
5. **Minimum Patched Component Baselines**:
   - `Postfix >= 3.11.8` (`smtpd_forbid_bare_newline = normalize` against SMTP smuggling)
   - `Dovecot >= 2.4.5` (explicit `dovecot_config_version` headers & strict `auth_username_chars`)
   - `Rspamd >= 4.3.0` & `ClamAV >= 1.4.7 LTS / 1.5.5`
   - `PowerDNS Authoritative >= 5.1.7` (mitigates `2026-11`, `2026-13` `CVE-2026-73206`, `2026-14` `CVE-2026-123756`–`123764`)
   - `Coraza WAF >= v3.8.1` (mitigates `CVE-2026-107825` & `CVE-2025-29914`)
   - `Restic >= 0.20.0` (enforces `Sec #22180/#22178` floor)
6. **Zero Credential Exposure (`CWE-214` / `CWE-598` / `CWE-312`)**: Pass SQL/provisioning secrets via stdin/fds rather than CLI arguments, keep SSO tokens out of GET query strings, verify TLS peer certificates strictly (`CWE-295`), and validate `X-Forwarded-For`/`X-Forwarded-Proto` strictly against trusted proxy CIDRs (`CWE-348`).

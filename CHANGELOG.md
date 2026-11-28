# Changelog

All notable changes to **SparkMailServer** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-11-28

### Changed

- **Zimbra-Style Architecture Refactor (`sparkmail-*`, `sparkmail-dnscache` Unbound `1.26.2`, Strict `:80/:443` Webmail vs `:19443` Admin Isolation, Automated Upstream Verification):**
  - Replaced PowerDNS (`pdns-server`/`pdnsutil`/port `53` public) completely with **`sparkmail-dnscache`** compiled from official **Unbound (`1.26.2`)** sources (`scripts/build_dnscache.sh`) bound strictly to `127.0.0.1:53` & `::1:53` with validating DNSSEC & DANE resolution; replaced `pdns_driver.go` with `dnscache_driver.go` and updated `agent.proto` (`unbound_version`).
  - Standardized every service under Zimbra-style systemd unit naming (`sparkmail-dnscache`, `sparkmail-mta`, `sparkmail-store`, `sparkmail-antispam`, `sparkmail-antivirus`, `sparkmail-cache`, `sparkmail-proxy`, `sparkmail-agent`, `sparkmail-web`, `sparkmail-worker`, `sparkmail-eas`) alongside `/usr/local/bin/sparkmail-ctl` and `sparkmail-cli ctl`.
  - Decommissioned legacy port `2083`; separated `sparkmail-web` into strict **`WebHandler()`** (`127.0.0.1:12080` behind `sparkmail-proxy` `:80/:443`, blocking `/api/v1/admin/*`, `/api/v1/overview`, `/api/v1/security/*` with HTTP `403` and injecting `<meta name="sparkmail-workspace" content="webmail" />`) and **`AdminHandler()`** (`127.0.0.1:19440` behind `sparkmail-proxy` `:19443`, blocking webmail endpoints with HTTP `403` and injecting `<meta name="sparkmail-workspace" content="admin" />`).
  - Added automated live upstream release verification (`scripts/check_upstream_versions.py`), `thirdparty/build_sources.sh`, and CI release enforcement across `thirdparty/versions.lock` (`Postfix 3.11.8`, `Dovecot 2.4.5`, `Unbound 1.26.2`, `Rspamd 4.3.1`, `ClamAV 1.5.5`, `Nginx 1.30.8`, `Coraza 3.8.1`, `Restic 0.20.0`).

### Added

- **Dual-Workspace Architecture & Control Plane (`backend/cmd/*`, `backend/internal/*`, `frontend/src/*`):**
  - Implemented `sparkmail-agent` (hardened root UNIX socket gRPC daemon with `SO_PEERCRED`/`LOCAL_PEERCRED` verification, zero-shell `execsafe`, `openat2` confinement, and SSRF-safe `netfetch`), `sparkmail-web` (strictly isolated Webmail/JMAP/DAV `:80/:443` `WebHandler` + Anti-Mainstream Admin Console `:19443` `AdminHandler`), `sparkmail-worker`, `sparkmail-eas` (`sparkmail-eas-bridge` `:2084`), `sparkmail-ctl`, and `sparkmail-cli`.
  - Delivered 34-table dual PostgreSQL `17/18` (`pgx/v5`, `GIN` `tsvector`, monthly declarative range partitioning) + SQLite `WAL` (`modernc.org/sqlite` + `FTS5`) migrations with paired `.up.sql`/`.down.sql` scripts and SHA-256 drift verification.
  - Built 30 routed workspaces across 29 lazy-loaded modules (23 Admin views + 7 Webmail/Shared Inbox/Groupware views with SMTP-isolated internal notes, CalDAV/CardDAV/Tasks/Briefcase, Visual Sieve, offline QR code TOTP setup via `qrcode`, and PWA offline support), EN/ID localization (`162` synchronized keys), and OLED Dark / WCAG AAA Light themes.
  - Added public `GET /api/v1/auth/session` session introspection endpoint, server-injected `<meta name="sparkmail-api" content="1" />` SPA capability tag in `sparkmail-web`, and interactive `LoginScreen` component for live-backend authentication without spurious unauthenticated `/api/v1/overview` `401` or static `/healthz` `404` requests.
- **Zimbra-Parity Firewall Matrix, IDE/Trunk/Sonar Hygiene, SBOM, Wiki & VM Automation (`docs/security/FIREWALL_PORT_MATRIX.md`, `docs/wiki/`, `docs/guides/`, `scripts/generate_sbom.sh`, `scripts/deploy_vm.sh`, `.vscode/settings.json`, `sonar-project.properties`, `.mega-linter.yml`):**
  - Authored `docs/security/FIREWALL_PORT_MATRIX.md` documenting all public ports (`25, 80, 110, 143, 443, 465, 587, 993, 995, 1688, 4190, 19443`), loopback-only IPC/UNIX sockets (`53 Unbound DNSCache, 2084, 3310, 5432, 6379, 8953, 10025, 10026, 11332–11334, 12080, 19440`, `/run/sparkmail/agent.sock`), outbound egress rules, and ready-to-apply `nftables`, `firewalld`, and `UFW` configurations.
  - Added `.vscode/settings.json` (`sonarlint.analyzerProperties`, Tailwind v4 CSS schema/associations, `eslint.workingDirectories`), `sonar-project.properties`, `.mega-linter.yml`, and `.yamllint.yaml` with exclusions for `node_modules/`, `dist/`, `backend/gen/`, `.trunk/`, and test outputs.
  - Added `scripts/generate_sbom.sh` producing CycloneDX `1.5` JSON manifests (`307` components) from Go modules and `frontend/package-lock.json`.
  - Added `docs/wiki/{Home,Security-and-Architecture,Mobile-UI-and-Testing,Deployment-and-Packaging}.md`, `docs/design/UI_UX_DESIGN_SYSTEM.md`, and bilingual guide `docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md`.
  - Hardened `scripts/deploy_vm.sh` for both `root` and non-root `sudo` deployment (`run_privileged_ssh`) and isolated HTTPS/HTTP loopback probes (Webmail `:80/:443` and Admin `:19443`).

### Security

- **Anti-Mainstream Admin Port Hardening (`:19443`) & All `SMS-AUD-01..10` Invariants Enforced:**
  - Replaced predictable hosting/mail admin ports (`2087` / `7071`) with dedicated anti-mainstream TCP port **`19443`** across Go defaults (`backend/internal/config/config.go`), `firewall.go`, `installer/nftables/sparkmail.nft` (preserving hardened SSH `1688` + `22`), `installer/firewalld/sparkmail.xml`, SELinux policy comments, OpenAPI specs, Vite proxy, EN/ID UI labels, and `SecurityFirewallPage`.
  - Fail-closed map edits under `flock`, exact-domain teardown preserving sibling subdomains, RFC 5228 Sieve dot-stuffing + non-root `sievec` (`5000:5000`), native pre-reload config validation with atomic rollback, loop-free `127.0.0.1:10025` quarantine release, engine version floors (`Unbound >= 1.26.2`, `Coraza >= v3.8.1`, `Restic >= 0.20.0`, `Dovecot >= 2.4.5`, `Postfix >= 3.11.8`, `Rspamd >= 4.3.1`), `TrustedProxyResolver`, Origin-checked WebSockets (`CWE-1385`), `open` array `maxItems: 500` caps (`checkov/CKV_OPENAPI_21`), CSPRNG CLI admin bootstrap password fallback, and zero global `gosec` rule excludes (`115` Go files scanned, `0` issues).
  - Enforced `HttpOnly`, `Secure`, `SameSite=Strict` cookies plus CSPRNG CSRF tokens (`issueCSRFToken`), `Sec-Fetch-Site: cross-site` mutation blocking (Fetch Metadata with `X-Requested-With`/`X-CSRF-Token` fallback), and bounded IP rate-limiter eviction (`maxRateBuckets = 4096`, CWE-400) in `backend/internal/web/api/`.

### Fixed

- **Dual Listener Startup, Dead-Code Cleanup, Cross-OS Build Tags & Strict Linter Compliance:**
  - Updated `backend/cmd/sparkmail-web/main.go` (`runWebServer`) to bind and gracefully shut down **both** `ListenWebAddr` (`127.0.0.1:12080` `WebHandler`, proxied by `:80/:443`) and `ListenAdminAddr` (`127.0.0.1:19440` `AdminHandler`, proxied by `:19443`).
  - Updated `installer/install.sh` to validate `nft -c -f /etc/nftables.conf`, append loop-free `127.0.0.1:10025` cleanly into `/etc/postfix/master.cf` when missing, pre-initialize `/etc/dovecot/users`, compile official `Unbound 1.26.2`, deploy Zimbra-style `sparkmail-*` units, and configure isolated `:80/:443` vs `:19443` Nginx virtual hosts.
  - Removed dead unused `frontend/src/components/ui/InfoBox.tsx`, wired `<CodeEditor />` into `ConfigEditorPage.tsx`, enabled `tseslint.configs.recommendedTypeChecked` cleanly in workspace runs (with automatic AST fallback inside Trunk's isolated per-file sandboxes), eliminated duplicate CSS `min-height` properties using `@supports` in `tokens.css`, resolved all TypeScript/SonarJS findings (`React.SubmitEvent`, `no-misused-promises`, `ErrorBoundary`), renamed `openat2_darwin.go` -> `openat2_other.go` + split OS helpers (`_unix.go`/`_windows.go`) so `gopls check`, Linux, and Windows `go vet` report zero diagnostics, and resolved all Go `gocritic`/`modernize` warnings.
  - Replaced stripped remote tracking `<img>` tags in `frontend/src/lib/sanitize.ts` with accessible `<span data-blocked-remote-src="true">` badges, added `aria-label` / `<th scope="col">` / `<h1>` / `>= 24x24px` WCAG 2.2 targets, and verified `92/92` Playwright checks (`Chromium`, `Firefox`, `WebKit`, `Google Chrome` x `21` viewports) + live dual-plane (`:443` & `:19443`) SQLite browser integration (`0` console errors, `0` HTTP `>= 400`).

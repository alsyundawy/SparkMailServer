# Changelog

All notable changes to **SparkMailServer** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-11-27

### Added

- **Dual-Workspace Architecture & Control Plane (`backend/cmd/*`, `backend/internal/*`, `frontend/src/*`):**
  - Implemented `sparkmail-agent` (hardened root UNIX socket gRPC daemon with `SO_PEERCRED`/`LOCAL_PEERCRED` verification, zero-shell `execsafe`, `openat2` confinement, and SSRF-safe `netfetch`), `sparkmail-web` (Admin `:2087`, Webmail/JMAP/DAV `:2083`), `sparkmail-worker`, `sparkmail-eas-bridge` (`:2084`), and `sparkmail-cli`.
  - Delivered 34-table dual PostgreSQL `17/18` (`pgx/v5`, `GIN` `tsvector`, monthly declarative range partitioning) + SQLite `WAL` (`modernc.org/sqlite` + `FTS5`) migrations with paired `.up.sql`/`.down.sql` scripts and SHA-256 drift verification.
  - Built 30 routed workspaces across 29 lazy-loaded modules (23 Admin views + 7 Webmail/Shared Inbox/Groupware views with SMTP-isolated internal notes, CalDAV/CardDAV/Tasks/Briefcase, Visual Sieve, offline QR code TOTP setup via `qrcode`, and PWA offline support), EN/ID localization (`162` synchronized keys), and OLED Dark / WCAG AAA Light themes.
  - Added public `GET /api/v1/auth/session` session introspection endpoint, server-injected `<meta name="sparkmail-api" content="1" />` SPA capability tag in `sparkmail-web`, and interactive `LoginScreen` component for live-backend authentication without spurious unauthenticated `/api/v1/overview` `401` or static `/healthz` `404` requests.
- **IDE, Linter, SBOM, Wiki, Bilingual Guide & VM Automation (`docs/wiki/`, `docs/guides/`, `scripts/generate_sbom.sh`, `scripts/deploy_vm.sh`, `.vscode/settings.json`, `sonar-project.properties`, `.mega-linter.yml`):**
  - Added `.vscode/settings.json`, `sonar-project.properties`, `.mega-linter.yml`, and `.yamllint.yaml` with exclusions for `node_modules/`, `dist/`, `backend/gen/`, `.trunk/`, and test output directories.
  - Added `scripts/generate_sbom.sh` producing CycloneDX `1.5` JSON manifests from Go modules and `frontend/package-lock.json`.
  - Added `docs/wiki/{Home,Security-and-Architecture,Mobile-UI-and-Testing,Deployment-and-Packaging}.md`, `docs/design/UI_UX_DESIGN_SYSTEM.md`, and bilingual guide `docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md`.
  - Added `.env.vm.example`, `scripts/deploy_vm.sh`, and `Makefile` `vm-deploy`/`vm-sync`/`vm-status`/`vm-logs`/`vm-verify`/`vm-ssh` targets.

### Security

- **All `SMS-AUD-01..10` & Full-Stack Audit Hardening Invariants Enforced:**
  - Fail-closed map edits under `flock`, exact-domain teardown preserving sibling subdomains, RFC 5228 Sieve dot-stuffing + non-root `sievec` (`5000:5000`), native pre-reload config validation with atomic rollback, loop-free `127.0.0.1:10025` quarantine release, engine version floors (`PowerDNS >= 5.1.7`, `Coraza >= v3.8.1`, `Restic >= 0.20.0`, `Dovecot >= 2.4.5`, `Postfix >= 3.11.8`, `Rspamd >= 4.3.0`), `TrustedProxyResolver`, Origin-checked WebSockets (`CWE-1385`), `open` array `maxItems: 500` caps (`checkov/CKV_OPENAPI_21`), CSPRNG CLI admin bootstrap password fallback, and zero global `gosec` rule excludes (`112` Go files, `0` issues).
  - Enforced `HttpOnly`, `Secure`, `SameSite=Strict` cookies plus CSPRNG CSRF tokens (`issueCSRFToken`), `Sec-Fetch-Site: cross-site` mutation blocking (Fetch Metadata with `X-Requested-With`/`X-CSRF-Token` fallback), and bounded IP rate-limiter eviction (`maxRateBuckets = 4096`, CWE-400) in `backend/internal/web/api/`.

### Fixed

- **Live UI/UX, Accessibility (WCAG 2.2 AA/AAA), Sanitizer & End-to-End Integration:**
  - Replaced stripped remote tracking `<img>` tags in `frontend/src/lib/sanitize.ts` with accessible `<span data-blocked-remote-src="true">` badges so blocked tracking pixels never render broken image icons in Chromium/Firefox/WebKit.
  - Added explicit `aria-label` attributes to all `14` previously unlabeled inputs/selects/textareas, `<th scope="col">` on `DataTable`, missing `<h1>` + empty folder state + controlled Compose (`POST /api/v1/mail/send`) on `MailWorkspacePage`, `>= 24x24px` interactive targets (WCAG 2.2 `2.5.8`), `<meta name="description">` + dynamic `<meta name="theme-color">`, `document.documentElement.lang` synchronization, non-truncating desktop navbar search placeholder, and OKLCH/OLED dark-mode contrast fixes (`text-accent-text`).
  - Wired `AccountsPage` (`Impersonate`), `DomainsPage`, `AdminOverviewPage`, `AuditLogsPage`, `MailWorkspacePage`, and `SettingsPortalPage` to live `sparkmail-web` REST endpoints alongside non-nil `[]` JSON slice serialization and `GET /api/v1/dav/briefcase`.
  - Updated `installer/install.sh` (`deploy_configs_and_services`) to install `dist/bin/sparkmail-*`, `dist/web` / `frontend/dist`, Postfix `master.cf` release fragment, default `sparkmail.yaml`, and enable `sparkmail-{agent,web,worker}`; fixed `Makefile` `lint` target script glob.
  - Verified across `92/92` Playwright checks (`Chromium`, `Firefox`, `WebKit`, `Google Chrome` x `21` viewports including VGA `640x480`, Xiaomi Redmi `360x800`, Xiaomi POCO `393x851` & `851x393`, iPhone `430x932`, Samsung `412x915`, to 4K `3840x2160`) and live `sparkmail-web` + SQLite end-to-end flows with zero console/HTTP errors.

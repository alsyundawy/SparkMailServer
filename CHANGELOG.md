# Changelog

All notable changes to **SparkMailServer** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-11-27

### Added

- **Dual-Workspace Architecture & Control Plane (`backend/cmd/*`, `backend/internal/*`, `frontend/src/*`):**
  - Implemented `sparkmail-agent` (hardened root UNIX socket gRPC daemon with `SO_PEERCRED`/`LOCAL_PEERCRED` verification, zero-shell `execsafe`, `openat2` confinement, and SSRF-safe `netfetch`), `sparkmail-web` (Admin `:2087`, Webmail/JMAP/DAV `:2083`), `sparkmail-worker`, `sparkmail-eas-bridge` (`:2084`), and `sparkmail-cli`.
  - Delivered 34-table dual PostgreSQL `17/18` (`pgx/v5`, `GIN` `tsvector`, monthly declarative range partitioning) + SQLite `WAL` (`modernc.org/sqlite` + `FTS5`) migrations with paired `.up.sql`/`.down.sql` scripts and SHA-256 drift verification.
  - Built 23 Admin views, 6 Webmail/Groupware views (Shared Inbox with SMTP-isolated internal notes, CalDAV/CardDAV/Tasks/Briefcase, Visual Sieve, PWA offline support), EN/ID localization (`153` synchronized keys), and OLED Dark / WCAG AAA Light themes.
- **IDE, Linter, Wiki, Bilingual Guide & VM Automation (`docs/wiki/`, `docs/guides/`, `scripts/deploy_vm.sh`, `.vscode/settings.json`, `sonar-project.properties`, `.mega-linter.yml`):**
  - Added `.vscode/settings.json`, `sonar-project.properties`, `.mega-linter.yml`, and `.yamllint.yaml` with complete exclusions for `node_modules/`, `dist/`, `backend/gen/`, `.trunk/`, and test output directories.
  - Added `docs/wiki/{Home,Security-and-Architecture,Mobile-UI-and-Testing,Deployment-and-Packaging}.md` and bilingual guide `docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md`.
  - Added `.env.vm.example`, `scripts/deploy_vm.sh`, and `Makefile` `vm-deploy`/`vm-sync`/`vm-status`/`vm-logs`/`vm-verify`/`vm-ssh` targets.

### Security

- **All `SMS-AUD-01..10` Audit Hardening Invariants Enforced:**
  - Fail-closed map edits under `flock`, exact-domain teardown preserving sibling subdomains, RFC 5228 Sieve dot-stuffing + non-root `sievec` (`5000:5000`), native pre-reload config validation with atomic rollback, loop-free `127.0.0.1:10025` quarantine release, engine version floors (`PowerDNS >= 5.1.7`, `Coraza >= v3.8.1`, `Restic >= 0.20.0`, `Dovecot >= 2.4.5`, `Postfix >= 3.11.8`, `Rspamd >= 4.3.0`), `TrustedProxyResolver`, Origin-checked WebSockets (`CWE-1385`), `open` array `maxItems: 500` caps (`checkov/CKV_OPENAPI_21`), CSPRNG CLI admin bootstrap password fallback (eliminating static literals), and zero global `gosec` rule excludes (`112` files, `0` issues).

### Fixed

- **Static Analysis, Trunk, SonarGo, OpenAPI & Python Hygiene:**
  - Refactored `AppendAuditLog`, `computeAuditEntryHash`, `UpsertAliasWithCycleCheck`, `RecordQuarantineItem`, `SyncAliasBCCMaps`, `WriteServiceConfigValidated`, `RollbackServiceConfig`, `IndexMessage`, and `WriteAndCompileMailboxSieve` onto structured input types (`<= 7` parameters, satisfying SonarGo `S107`) and decomposed high-complexity helpers across `mail.go`, `pdns_driver.go`, `mail_antispam.go`, `backup.go`, `telemetry.go`, `rule_engine.go`, `dns_checker.go`, `indexer.go`, and `sparkmail-cli/main.go`.
  - Eliminated duplicate virtual mailbox map branch in `drivers/mail.go`, wrapped `scripts/check_i18n_parity.py` to `<= 79` chars (`flake8`/`ruff`/`black`/`isort`/`mypy`/`pylint` clean), aligned `.trunk/trunk.yaml` across all enabled multi-language linters (`0` Trunk issues), and added `maxItems` constraints across `api/openapi/{gateway,user}-v1.yaml`.
- **i18n Key Parity, WCAG AAA Light Mode Contrast & Xiaomi Redmi/POCO Responsive UI:**
  - Fixed mismatched translation keys in `Sidebar.tsx` (`nav.self_service`), `AccountXRayDrawer.tsx` (`auth.login_as_user`), `ImpersonationBanner.tsx` (`auth.impersonation_banner`, `auth.exit_impersonation`), and `DataTable.tsx` (`common.empty`).
  - Replaced light-mode-unreadable `-300`/`-400` text utilities with semantic `--status-*` tokens (`text-status-success`, `text-status-warning`, `text-status-info`, `text-status-danger`) across `StatusBadge`, `MetricCard`, `SmimeBadge`, `SharedDraftBar`, and 15 admin/webmail pages (plus `#09090b` OLED background on `WebTerminalPage` and valid `hover:border-accent-primary/40` token on `MetricCard`).
  - Removed heading `truncate` clipping in `PageHeader` & `PanelCard` (`break-words`), added `env(safe-area-inset-*)` and `@media (max-height: 500px) and (orientation: landscape)` compact layout rules in `tokens.css`, `Navbar`, `Sidebar`, `Modal`, `CommandPalette` (`max-h-[min(20rem,55dvh)]`), and expanded Playwright responsive matrix across VGA (`640x480`), Xiaomi Redmi (`360x800`), Xiaomi POCO (`393x851`, landscape `851x393`), Samsung (`412x915`), mobile landscape (`800x360`), iPad, Laptop, 2K QHD, and 4K UHD across Chromium, Firefox, and WebKit.

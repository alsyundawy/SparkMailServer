# SparkMailServer

**Enterprise Unified Mail, Collaboration & Security Gateway Platform** (`v1.1.4`, `GPL-3.0-or-later`)

SparkMailServer unifies **Postfix 3.11.8** (`sparkmail-mta` with `postscreen` & `CVE-2023-51764` hardening), **Dovecot 2.4.5** + **Pigeonhole 2.4.5** (`sparkmail-store`), **Rspamd 4.3.3** (`sparkmail-antispam`), **ClamAV 1.5.5** (`sparkmail-antivirus`), **Amavisd-New 2.15.0** (`sparkmail-amavis`), **sparkmail-policyd** (unified 5-in-1 policy daemon + Spamhaus DQS + RPZ scoring), **Unbound 1.26.3** (`sparkmail-dnscache` with `respip` RPZ & `54`-feed threat-intel engine), **Nginx 1.30.9 + Coraza 3.8.2** (`sparkmail-proxy`), **CrowdSec + Country/NICE-IIX Geo-ACL**, **Restic 0.20.0**, **OpenSSL 3.5.10 LTS** (plus source-built `zlib 1.4`, `PCRE2 10.50`, `Expat 2.11.0`, `nghttp2 1.71.0`, `curl 8.24.0` isolated under `/opt/sparkmail/*`), **JMAP (RFC 8620/8621)**, **CalDAV/CardDAV/WebDAV**, **Exchange ActiveSync (`16.1`)** (`sparkmail-eas`), and a built-in **Shared Inbox Collaboration Engine** under a privilege-separated **Go 1.27.5 + React 19.3.1** control plane (`sparkmail-ctl`).

## Supported Linux Distributions

- **Debian**: 11 (`Bullseye`), 12 (`Bookworm`), 13 (`Trixie`)
- **Ubuntu**: 22.04 LTS (`Jammy`), 24.04 LTS (`Noble`), 26.04 LTS (`Resolute`)
- **Enterprise Linux**: RHEL / AlmaLinux / Rocky Linux 8, 9 & 10

## Workspace Verification & Build Commands

```bash
# Multi-language Trunk check & linters (ESLint/SonarJS, Go, Python, Shell, YAML, OpenAPI, Markdown)
trunk check --all --ci --no-progress
make lint
npm run lint && npm run typecheck && npm test && npm run build
python3 scripts/check_i18n_parity.py

# Responsive & accessibility Playwright verification (verified on Chromium & Chrome across 21 viewports 320px-3840px; Firefox/WebKit in CI)
PLAYWRIGHT_HEADLESS=1 PWTEST_WORKERS=1 npx playwright test tests/e2e/responsive.spec.ts

# Backend race tests, static Linux cross-compile, SAST/CVE gates, and CycloneDX SBOM
cd backend && go vet ./... && go test -race -count=1 ./... && \
  CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build ./... && \
  golangci-lint run ./... && staticcheck ./... && gosec -exclude-generated ./... && govulncheck ./...
cd .. && make build-all && make sbom

# Full security invariant verification & package builds
./tests/security/audit_suite.sh
./scripts/build_deb.sh && ./scripts/build_rpm.sh
```

## Documentation, Wiki & Bilingual Guides

- [Engineering Wiki Home](docs/wiki/Home.md) — Architecture, mobile UI testing, and deployment overview
- [Enterprise Firewall & Port Matrix (Zimbra Parity)](docs/security/FIREWALL_PORT_MATRIX.md) — Public (`25` Postscreen, `80/443` Webmail, `19443` Admin), loopback-only (`127.0.0.1` / UNIX socket), NICE-IIX/Country Geo-ACL, outbound egress, and `nftables`/`firewalld`/`UFW` rules
- [Bilingual Operator & User Guide (EN / ID)](docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md) — Complete Admin (`:19443`), Webmail (`:80/:443`), RBL/DQS/Postscreen/RPZ, DNS/DKIM Rollover/TLSRPT, `sparkmail-ctl`, CLI & VM runbook
- [UI/UX Design System & Glossary](docs/design/UI_UX_DESIGN_SYSTEM.md) — OLED Dark & WCAG AAA Light design tokens, `21` viewport breakpoints (`320px–3840px`), EN/ID terminology (`278` matched keys)
- [Security & Architecture Wiki](docs/wiki/Security-and-Architecture.md) — Dual-plane isolation, strict same-hostname/loopback CORS (`CWE-942`), Origin-verified WebSockets (`CWE-346`), `no-store` SPA headers, and `gosec`/`govulncheck` controls
- [Master Execution Tasklist](TASKLIST.md) — Tracked MVP + Zimbra Parity execution waves & verification gates
- [Changelog](CHANGELOG.md) · [Engineering Notes (DOCNOTE)](DOCNOTE.md) · [Disaster Recovery Runbook](docs/runbooks/DISASTER_RECOVERY.md)

## Architecture Highlights

- **Strict Privilege Separation (`sparkmail-web` -> `sparkmail-agent`):** Unprivileged HTTP/JMAP/DAV runtime communicates solely via UNIX domain socket gRPC verified by kernel `SO_PEERCRED` / `LOCAL_PEERCRED`.
- **Dual Database Backend:** First-class support for **PostgreSQL 17/18** (`pgx/v5`, `GIN` FTS, declarative monthly range partitioning) and **SQLite WAL** (`modernc.org/sqlite` + `FTS5`) across `001–006` paired migrations (`006` adding NOC SLA targets/probes/incidents, `mail_dns_zones`/`records`, `view_mail_tokens`, `migration_bundles`, and backup destinations/schedules).
- **NOC & SLA Center, Zimbra View Mail & Full-Server Migration:** Integrated `NOC & SLA Command Center` (`24h`/`7d`/`30d` availability, monthly error budget, MTTR incidents, and SSRF-safe `mail_auth`/`dns`/`smtp_starttls`/`tls`/`port`/`ping`/`traceroute`/`rbl` diagnostics), audited read-only Zimbra View Mail + single-use `:443` delegated token exchange, SHA-256 verified portable `.tar.gz` migration export/restore, 1-click Auto-DNS BIND export, 4-tier Rspamd per-domain scoring, and ACME Mail TLS wizard.
- **Zimbra-Style Service Naming, Source Prefix (`/opt/sparkmail/*`) & Isolated Planes:** All core engines compile from pinned upstream sources (`thirdparty/versions.lock`) into isolated `/opt/sparkmail/*` prefixes without mutating system shared library search paths, and run as unified `sparkmail-*` units (`sparkmail-dnscache`, `sparkmail-cache`, `sparkmail-mta`, `sparkmail-store`, `sparkmail-antispam`, `sparkmail-antivirus`, `sparkmail-amavis`, `sparkmail-policyd`, `sparkmail-agent`, `sparkmail-web`, `sparkmail-worker`, `sparkmail-eas`, `sparkmail-proxy`) managed via `sparkmail-ctl`. End-user Webmail runs strictly on `:80/:443` while Admin Control Plane runs strictly on `:19443` (`WebHandler` / `AdminHandler`).
- **Authoritative Admin COS Binding, Top-Tab Webmail Navigation & Profile Controls:** Webmail (`:80/:443`) replaces the left app sidebar with a single-page horizontal multi-tab bar (`Mail | Calendar | Contacts | Tasks | Briefcase | Settings`), synchronizes live mailbox quotas, protocol flags, allowed groupware modules, blocked extensions, max message size (`min(COS, MTA)`), max recipients, Sieve/S/MIME availability, and user preferences via `/api/v1/mail/client-config`, and pairs them with topbar **Quick Settings** (`SidebarQuickSettings`) and the top-right **`WebmailProfileMenu`**.
- **Enterprise Anti-Spam, RBL/DQS & Deliverability Suite:** Unbound-pinned (`127.0.0.1:53`) 7-provider RBL monitor with Spamhaus DQS and `127.255.255.*` diagnostic filtering, `54`-feed RPZ threat-intel aggregator with whitelist subtraction, NICE-IIX / country Geo-ACL, `8`-step live DNS & `FCrDNS` deliverability audit, zero-downtime dual-selector DKIM rollover, `TLSRPT` RFC 8460 ingestion, pre-DKIM domain disclaimers, bulk CSV provisioning with mandatory first-login password reset, IMAP/POP3 sync jobs, queue bulk actions, and quarantine digests.

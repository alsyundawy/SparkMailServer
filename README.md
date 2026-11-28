# SparkMailServer

**Enterprise Unified Mail, Collaboration & Security Gateway Platform** (`v1.0.0`, `GPL-3.0-or-later`)

SparkMailServer unifies **Postfix 3.11.8** (`sparkmail-mta`), **Dovecot 2.4.5** (`sparkmail-store`), **Rspamd 4.3.1** (`sparkmail-antispam`), **ClamAV 1.5.5** (`sparkmail-antivirus`), **Unbound >= 1.26.2** (`sparkmail-dnscache` compiled from official source), **Nginx + Coraza >= v3.8.1** (`sparkmail-proxy`), **CrowdSec**, **Restic >= 0.20.0**, **JMAP (RFC 8620/8621)**, **CalDAV/CardDAV/WebDAV**, **Exchange ActiveSync (`16.1`)** (`sparkmail-eas`), and a built-in **Shared Inbox Collaboration Engine** under a privilege-separated **Go 1.26 + React 19** control plane (`sparkmail-ctl`).

## Supported Linux Distributions

- **Debian**: 12 (`Bookworm`), 13 (`Trixie`)
- **Ubuntu**: 24.04 LTS (`Noble`), 26.04 LTS (`Resolute`)
- **Enterprise Linux**: RHEL / AlmaLinux / Rocky Linux 9 & 10

## Workspace Verification & Build Commands

```bash
# Multi-language Trunk check & linters (ESLint/SonarJS, Go, Python, Shell, YAML, OpenAPI, Markdown)
trunk check --all --ci --no-progress
make lint
npm run lint && npm run typecheck && npm test && npm run build

# Cross-browser responsive & accessibility Playwright suite (92 specs across 4 browsers x 21 viewports)
PLAYWRIGHT_HEADLESS=1 PWTEST_WORKERS=1 npx playwright test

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
- [Enterprise Firewall & Port Matrix (Zimbra Parity)](docs/security/FIREWALL_PORT_MATRIX.md) — Public, loopback-only (`127.0.0.1` / UNIX socket), outbound egress, `nftables`/`firewalld`/`UFW`, Zimbra-style `sparkmail-*` daemons, and anti-mainstream Admin (`:19443`) port reference
- [Bilingual Operator & User Guide (EN / ID)](docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md) — Complete Admin (`:19443`), Webmail (`:80/:443`), `sparkmail-ctl`, CLI & VM runbook
- [UI/UX Design System & Glossary](docs/design/UI_UX_DESIGN_SYSTEM.md) — OLED Dark & WCAG AAA Light design tokens, `21` viewport breakpoints, EN/ID terminology
- [Master Execution Tasklist](TASKLIST.md) — `99` tracked implementation & verification tasks
- [Changelog](CHANGELOG.md) · [Engineering Notes (DOCNOTE)](DOCNOTE.md) · [Disaster Recovery Runbook](docs/runbooks/DISASTER_RECOVERY.md)

## Architecture Highlights

- **Strict Privilege Separation (`sparkmail-web` -> `sparkmail-agent`):** Unprivileged HTTP/JMAP/DAV runtime communicates solely via UNIX domain socket gRPC verified by kernel `SO_PEERCRED` / `LOCAL_PEERCRED`.
- **Dual Database Backend:** First-class support for **PostgreSQL 17/18** (`pgx/v5`, `GIN` FTS, declarative monthly range partitioning) and **SQLite WAL** (`modernc.org/sqlite` + `FTS5`).
- **Zimbra-Style Service Naming & Isolated Planes:** All core services use unified `sparkmail-*` units (`sparkmail-dnscache`, `sparkmail-mta`, `sparkmail-store`, `sparkmail-antispam`, `sparkmail-antivirus`, `sparkmail-cache`, `sparkmail-proxy`, `sparkmail-agent`, `sparkmail-web`, `sparkmail-worker`, `sparkmail-eas`) managed via `sparkmail-ctl`; end-user Webmail runs strictly on `:80/:443` while Admin Control Plane runs strictly on `:19443` (`WebHandler` / `AdminHandler`).

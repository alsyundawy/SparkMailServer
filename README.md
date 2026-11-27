# SparkMailServer

**Enterprise Unified Mail, Collaboration & Security Gateway Platform** (`GPL-3.0-or-later`)

SparkMailServer unifies **Postfix 3.11.8**, **Dovecot 2.4.5**, **Rspamd 4.3.0**, **ClamAV 1.5.5**, **PowerDNS >= 5.1.7**, **Nginx + Coraza >= v3.8.1**, **CrowdSec**, **Restic >= 0.20.0**, **JMAP (RFC 8620/8621)**, **CalDAV/CardDAV/WebDAV**, **Exchange ActiveSync (`16.1`)**, and a built-in **Shared Inbox Collaboration Engine** under a privilege-separated **Go 1.26 + React 19** control plane.

## Supported Linux Distributions

- **Debian**: 12 (`Bookworm`), 13 (`Trixie`)
- **Ubuntu**: 24.04 LTS (`Noble`), 26.04 LTS (`Resolute`)
- **Enterprise Linux**: RHEL / AlmaLinux / Rocky Linux 9 & 10

## Workspace Verification & Build Commands

```bash
# Multi-language Trunk check & linters (ESLint/SonarJS, Go, Python, Shell, YAML, OpenAPI, Markdown)
trunk check --all --ci
python3 scripts/check_i18n_parity.py
npm run lint && npm run typecheck && npm run test && npm run build

# Cross-browser responsive Playwright matrix (Chromium, Firefox, WebKit: VGA, Xiaomi Redmi/POCO to 4K)
PLAYWRIGHT_HEADLESS=1 PWTEST_WORKERS=1 npx playwright test --project=chromium --project=firefox --project=webkit

# Backend race tests, static Linux cross-compile, and SAST/CVE gates
cd backend && go vet ./... && go test -race -count=1 ./... && \
  CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build ./... && \
  golangci-lint run ./... && staticcheck ./... && gosec -exclude-generated ./... && govulncheck ./...

# Full security invariant verification & package builds
./tests/security/audit_suite.sh
./scripts/build_deb.sh && ./scripts/build_rpm.sh
```

## Documentation, Wiki & Bilingual Guides

- [Engineering Wiki Home](docs/wiki/Home.md) — Architecture, mobile UI testing, and deployment overview
- [Bilingual Operator & User Guide (EN / ID)](docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md) — Complete Admin (`:2087`), Webmail (`:2083`), CLI & VM runbook
- [Master Execution Tasklist](TASKLIST.md) — `99` tracked implementation & verification tasks
- [Changelog](CHANGELOG.md) · [Engineering Notes (DOCNOTE)](DOCNOTE.md) · [Disaster Recovery Runbook](docs/runbooks/DISASTER_RECOVERY.md)

## Architecture Highlights

- **Strict Privilege Separation (`sparkmail-web` -> `sparkmail-agent`):** Unprivileged HTTP/JMAP/DAV runtime communicates solely via UNIX domain socket gRPC verified by kernel `SO_PEERCRED` / `LOCAL_PEERCRED`.
- **Dual Database Backend:** First-class support for **PostgreSQL 17/18** (`pgx/v5`, `GIN` FTS, declarative monthly range partitioning) and **SQLite WAL** (`modernc.org/sqlite` + `FTS5`).
- **Cross-Browser & Xiaomi Redmi/POCO Responsive UI:** Dual workspace switcher (**Admin Console `:2087`** & **Webmail & Groupware `:2083`**), Dark OLED & WCAG AAA Light themes, `env(safe-area-inset-*)` cutouts, landscape height rules (`800x360`, `851x393`), and verified EN/ID translations across `320px–3840px` viewports.

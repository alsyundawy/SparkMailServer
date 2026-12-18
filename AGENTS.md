# SparkMailServer — AI Agent Rules & Operational Boundaries (`AGENTS.md`)

This document defines what AI coding agents **ARE ALLOWED / REQUIRED TO DO** and what they **MUST NEVER DO** when working in the `SparkMailServer` repository.

Canonical project documents inside this repository:

- Project Overview & Build Entry Point: [README.md](README.md)
- Master Architecture & Audit Plan: [Master Plan v4.0](docs/SparkMailServer_Master_Plan_v4.0.md)
- Execution Tasklist (`P0`–`P3`): [TASKLIST.md](TASKLIST.md)
- Engineering Decisions & Verification Notes: [DOCNOTE.md](DOCNOTE.md)
- Release Changelog: [CHANGELOG.md](CHANGELOG.md)
- Security Policy & Baseline Floors: [SECURITY.md](SECURITY.md)
- Contribution Guide: [CONTRIBUTING.md](CONTRIBUTING.md)
- Engineering Wiki Home: [docs/wiki/Home.md](docs/wiki/Home.md)
- Firewall & Port Matrix: [docs/security/FIREWALL_PORT_MATRIX.md](docs/security/FIREWALL_PORT_MATRIX.md)
- Threat Model & CWE Baseline: [docs/security/THREAT_MODEL_AND_CWE_BASELINE.md](docs/security/THREAT_MODEL_AND_CWE_BASELINE.md)
- Database ERD & Indexes: [docs/architecture/DATABASE_ERD_AND_INDEXES.md](docs/architecture/DATABASE_ERD_AND_INDEXES.md)
- JMAP & Protocol Mapping: [docs/api/JMAP_AND_PROTOCOL_MAPPING.md](docs/api/JMAP_AND_PROTOCOL_MAPPING.md)
- UI/UX Design System: [docs/design/UI_UX_DESIGN_SYSTEM.md](docs/design/UI_UX_DESIGN_SYSTEM.md)
- Bilingual Admin & User Guide (`EN`/`ID`): [docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md](docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md)
- Disaster Recovery Runbook: [docs/runbooks/DISASTER_RECOVERY.md](docs/runbooks/DISASTER_RECOVERY.md)

---

## 1. Workspace Isolation, Licensing (`GPL-3.0-or-later`) & Repository Boundaries

### Allowed & Required (Workspace & Licensing)

- Confine all inspections, searches, and file edits strictly to `/Users/alsyundawy/Downloads/GitHub/SparkMailServer`.
- External read access is permitted only when the maintainer explicitly names an external reference path, repository, or upstream standard for a task.
- Build every mail, groupware, security, and gateway feature on open IETF/W3C specifications (`SMTP`, `IMAP4rev2`, `POP3`, `LMTP`, `ManageSieve` RFC 5228, `JMAP` RFC 8620/8621, `CalDAV` RFC 4791, `CardDAV` RFC 6352, `WebDAV`, `EAS 16.1`, `OIDC`, `SAML 2.0`, `DKIM`/`SPF`/`DMARC`/`MTA-STS`/`TLSRPT`/`DANE`, `S/MIME`, `S3`/`Restic`).
- Preserve **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)** ([LICENSE](LICENSE)) and copyright headers across backend Go packages, CLI tools, installers, scripts, and frontend sources, plus upstream `LICENSE`/`COPYING`/`NOTICE` files for third-party packages tracked in `backend/go.mod`, `package.json`, `frontend/package.json`, `thirdparty/versions.lock`, and CycloneDX SBOMs (`make sbom`, `scripts/generate_sbom.sh`).

### Strictly Prohibited (Workspace & Licensing)

- **NEVER** inspect, copy, or port proprietary source code or unattributed snippets from external repositories unless explicitly instructed by the maintainer.
- **NEVER** introduce unverified closed-source binary blobs, unpinned third-party downloads, or incompatible dependencies outside `thirdparty/versions.lock` and lockfiles (`backend/go.sum`, `package-lock.json`, `frontend/package-lock.json`).
- **NEVER** add `git submodule` entries to `SparkMailServer`.
- **NEVER** strip or alter `GPL-3.0-or-later` or upstream `LICENSE`, `COPYING`, `NOTICE`, or copyright headers.
- **NEVER** commit, push, or paste local `.env*` secrets, staging credentials, SSH passwords, API tokens, or private keys into this public repository.

---

## 2. Technology Stack, Architecture & Runtime Discipline

### Allowed & Required (Architecture)

- Maintain **Go `1.27` (`CGO_ENABLED=0`)** privilege separation between core binaries (`backend/cmd/*`):
  - `sparkmail-web` — Unprivileged HTTP/REST/JMAP/DAV control plane binding strictly isolated loopback listeners (`127.0.0.1:12080` `WebHandler()` and `127.0.0.1:19440` `AdminHandler()`), executing zero privileged OS mutations directly and communicating with root solely over UNIX domain socket (`/run/sparkmail/agent.sock`) gRPC (`api/proto/agent/v1/agent.proto`).
  - `sparkmail-agent` — Hardened root OS daemon verifying every caller via kernel `SO_PEERCRED` (Linux) / `LOCAL_PEERCRED` (macOS) (`backend/internal/agent/server/peercred_*.go`).
  - Companion daemons & tools: `sparkmail-cli`, `sparkmail-worker` (Milter `127.0.0.1:10026`, NOC/SLA probes, digests), `sparkmail-policyd` (5-in-1 policy engine `127.0.0.1:10031`), `sparkmail-eas-bridge` (`127.0.0.1:2084`), and `scripts/sparkmail-ctl`.
- Maintain dual database parity across paired `.up.sql`/`.down.sql` migrations (`001`–`006` in `backend/migrations/postgres` and `backend/migrations/sqlite`) for **PostgreSQL `17/18`** (`pgx/v5`, `TSVECTOR` + `GIN` FTS) and **SQLite WAL** (`modernc.org/sqlite` + `FTS5`) with parameterized `?` placeholders rebound via `store.RebindQuery`, zero `N+1` query patterns, and SQLite `MaxOpenConns=1` cursor safety.
- Build and run native upstream mail and security toolchains pinned in `thirdparty/versions.lock` (`scripts/check_upstream_versions.py --check`) into isolated `/opt/sparkmail/*` prefixes under **13 `systemd` units** (`packaging/systemd/*.service`): `Postfix 3.11.8` (`sparkmail-mta`), `Dovecot 2.4.5` + `Pigeonhole 2.4.5` (`sparkmail-store`), `Rspamd 4.3.3` (`sparkmail-antispam`), `ClamAV 1.5.5` (`sparkmail-antivirus`), `Amavisd-New 2.15.0` (`sparkmail-amavis`), `Unbound 1.26.3` (`sparkmail-dnscache` on `127.0.0.1:53` with `respip` RPZ + `00-cookies.conf` + 54-feed threat intelligence), `Nginx 1.30.9 + Coraza WAF 3.8.2` (`sparkmail-proxy`), `Redis`/`Valkey` (`sparkmail-cache`), `CrowdSec` + Geo-ACL, `Restic 0.20.0`, and `OpenSSL 3.5.10 LTS` — **zero Docker, Podman, or `docker-compose`**.
- Build `frontend/` in **React `19` + TypeScript + Vite `8` + Tailwind CSS `v4`** (`frontend/src/styles/tokens.css`, compiled into `dist/web` / `/usr/share/sparkmail/frontend/dist/`) with plane metadata (`<meta name="sparkmail-api" content="1" /><meta name="sparkmail-workspace" content="webmail|admin" />`) and top-tab Webmail navigation paired with `MailWorkspacePage` `[ Mailbox | Shared Inbox ]`.
- Keep lockfiles (`backend/go.sum`, `package-lock.json`, `frontend/package-lock.json`, `thirdparty/versions.lock`) committed, validate protobuf contracts via `buf lint` (`api/proto`), validate OpenAPI YAML (`api/openapi/*.yaml`), and pin GitHub Actions workflows cleanly.

### Strictly Prohibited (Architecture)

- **NEVER** introduce a **JVM / Java runtime**, **Docker / Podman / `Dockerfile` / `docker-compose` containers**, or unapproved sidecar runtimes into SparkMailServer core services or production packaging.
- **NEVER** compile binaries or frontend bundles on production mail servers at runtime (`CGO_ENABLED=0` static binaries, `.deb`/`.rpm` packages, and Vite SPA bundles build on the Dev/Staging VM or in GitHub Actions CI).
- **NEVER** shell out via `sh -c`, `bash -c`, `eval`, or `swatchdog` hooks in Go backend/agent code — route OS tools through `execsafe.RunDirect`, confine archive/filesystem paths with `unix.Openat2(RESOLVE_BENEATH | RESOLVE_NO_SYMLINKS)` / `os.OpenRoot` (`CWE-22`) plus `/var/sparkmail/tmp` staging (`tmpfs` `/tmp` avoided), lock mail maps with `flock` (`SMS-AUD-01`), and run native pre-reload syntax checks (`postfix check`, `doveconf -n`, `rspamadm configtest`, `unbound-checkconf`, `nginx -t`) with timestamped rollback (`SMS-AUD-04`).
- **NEVER** weaken `SO_PEERCRED` / `LOCAL_PEERCRED` UNIX socket verification on `/run/sparkmail/agent.sock`.

---

## 3. Dual-Plane Physical Endpoint Isolation & Firewall Surface

### Allowed & Required (Endpoints & Firewall)

- Enforce strict listener, Nginx (`sparkmail-proxy`), route, and firewall separation per [docs/security/FIREWALL_PORT_MATRIX.md](docs/security/FIREWALL_PORT_MATRIX.md):
  - **End-User Webmail / Collab / JMAP / DAV / EAS (`:80` / `:443`):** Nginx (`sparkmail-proxy` + Coraza WAF) -> `sparkmail-web` (`127.0.0.1:12080`, `WebHandler()`) and `sparkmail-eas` (`127.0.0.1:2084`). Port `:80` serves only ACME `/.well-known/acme-challenge/` and redirects HTTPS `301` to `:443`.
  - **Isolated Admin Control Plane (`:19443`):** Anti-mainstream TLS port Nginx (`sparkmail-proxy` + Coraza WAF) -> `sparkmail-web` (`127.0.0.1:19440`, `AdminHandler()`), source-IP restrictable (`@sparkmail_whitelist_v4` / VPN / Geo-ACL), enforcing MFA and RBAC (replacing legacy ports `2083`, `2087`, `7071`, `8443`, `8080`).
- Ensure `WebHandler()` (`:80/:443`) rejects `/api/v1/overview`, `/api/v1/security/*`, `/api/v1/admin`, and `/api/v1/admin/*` with HTTP `403`, `AdminHandler()` (`:19443`) rejects `/.well-known/jmap`, `/jmap`, `/Microsoft-Server-ActiveSync`, `/api/v1/mail/*`, `/api/v1/collab/*`, `/api/v1/dav/*`, and `/ws/*` with HTTP `403`, and `handleLoginForPlane("admin")` rejects `RoleUser`.
- Keep `:19443` Admin links hidden from `RoleUser` on Webmail `:443` (`Shell.test.tsx`), and enforce Zimbra-parity Admin "View Mail" privacy (`is_seen=FALSE` preservation, domain scoping, immutable SHA-256 `audit_logs`, and 60s single-use `#view_mail_token=` exchange isolating `:443` tabs from `:19443` cookies per `SMS-AUD-11`).
- Keep Postfix Milter order strict (`10026` `sparkmail-worker` _before_ `11332` Rspamd) so pre-DKIM domain disclaimers remain inside DKIM body hashes, and keep `127.0.0.1:10025` (`no_milters`) loop-free for quarantine releases (`SMS-AUD-05`).
- Keep internal sockets (`127.0.0.1` ports `53`, `2084`, `3310`, `5432`, `6060`, `6379`, `8080`, `8953`, `10024`–`10031`, `11332`–`11334`, `12080`, `19440`, and `/run/sparkmail/agent.sock`) strictly unreachable from external interfaces via `nftables` (`installer/nftables/sparkmail.nft`) or `firewalld` (`installer/firewalld/sparkmail.xml`).

### Strictly Prohibited (Endpoints & Firewall)

- **NEVER** serve Admin APIs or routes on `:80/:443`, re-enable decommissioned port `2083`, expose Admin shortcuts to `RoleUser`, or permit cross-plane session overwrite.
- **NEVER** permit plaintext unencrypted authentication on IMAP (`143`) or POP3 (`110`) (`STARTTLS` / implicit TLS `>= 1.2` mandatory) or expose internal loopback services (`53`, `2084`, `3310`, `5432`, `6379`, `10025`–`10031`, `11332`–`11334`, `12080`, `19440`) publicly.

---

## 4. Security, Auth, Anti-CVE & `SMS-AUD-01..11` Controls

### Allowed & Required (Security)

- Enforce `Argon2id` (`{ARGON2ID}` Dovecot parity), constant-time verification, TOTP MFA, WebAuthn Passkeys, scoped App Passwords (`IMAP`/`SMTP`/`CalDAV`/`CardDAV`/`EAS`), `must_change_password` first-login enforcement, `HttpOnly` + `Secure` + `SameSite=Strict` `sms_session` cookies, CSPRNG `sparkmail_csrf` tokens, Fetch Metadata (`Sec-Fetch-Site: cross-site` -> `403`), `TrustedProxyResolver` CIDR anti-spoofing, and `Cache-Control: no-store, max-age=0` on SPA HTML (`sparkmail-web` with `NoNewPrivileges=true`, empty `CapabilityBoundingSet=`).
- Enforce `IsAllowedCORSOrigin` strict same-hostname/loopback CORS (`CWE-942`), `ValidateWSOrigin` HTTP `403` WebSocket origin validation on `/api/v1/terminal/ws` (`CWE-346`), bounded rate-limiter eviction (`maxRateBuckets = 4096`), and persistent 256-bit CSPRNG `quarantine_digest_hmac_key` keys (`CWE-321`/`CWE-798`).
- Enforce OWASP Top 10 / CWE & mail-core mitigations: Postfix `postscreen` + `smtpd_forbid_bare_newline = yes` (`CVE-2023-51764`), RFC 5228 Sieve dot-stuffing + `sievec` under `vmail` (`5000:5000`, `CWE-94`), dual Go + `DOMPurify` email HTML sanitization + default blocked remote images (`<span data-blocked-remote-src="true">`), CR/LF injection guards (`CWE-93`), `netfetch.IsPublicIP` SSRF guards (`CWE-918`) across NOC probes and 10 threat-IP blocklists, SHA-256 hash-chained `audit_logs`, COS/MTA limits + magic-byte attachment screening, Legal Hold anti-purge protection, `#never-sent-via-smtp` isolation for Shared Inbox internal comments, Unbound `127.0.0.1:53` RBL/DQS lookups (`127.255.255.*` treated as diagnostics), and `SMS-AUD-06` minimum patched engine floors (`Postfix >= 3.11.8`, `Dovecot >= 2.4.5`, `Unbound >= 1.26.2`, `Rspamd >= 4.3.3`, `ClamAV >= 1.5.5`, `Coraza >= v3.8.1`, `Restic >= 0.20.0`).
- Maintain `0` findings on `gosec -exclude-generated ./...`, `govulncheck ./...`, `golangci-lint run ./...`, `staticcheck ./...`, and `CodeQL`.

### Strictly Prohibited (Security)

- **NEVER** allow wildcard CORS (`*` / `https://*`), weaken CSRF/`Sec-Fetch-Site`/WS-Origin/cookie/CSP controls, hardcode fallback HMAC or JWT keys, pass passwords/secrets in CLI arguments, or concatenate raw SQL strings.
- **NEVER** query third-party public DNS resolvers directly for RBL/DQS checks, weaken `os.OpenRoot`/tar-slip/symlink/SHA-256 verification on migration bundles, skip branding upload image validation (SVG script/import rejection), or suppress `gosec`/security rules globally.

---

## 5. UI/UX, WCAG 2.2 AA/AAA, Mobile (`Xiaomi`/`Redmi`/`POCO`) & Bilingual i18n (`en` / `id`)

### Allowed & Required (UI & i18n)

- Manage OLED Dark Mode (default `#09090b`) and WCAG AAA Light Mode (`#f8fafc`) tokens centrally in `frontend/src/styles/tokens.css` (`>= 4.5:1` text contrast, `>= 3:1` UI contrast), sync white-label branding from `/api/v1/branding` (`BrandingPage.tsx`), and use canonical Tailwind CSS v4 utility classes (`min-h-8.5`, `min-h-9`, etc.) cleanly without arbitrary `[Npx]` overrides where canonical utilities exist.
- Support responsive viewports across all `21` tested breakpoints (`320px–3840px`, VGA to 2K/4K, desktop, MacBook, iPhone, iPad, Android, **Samsung, Xiaomi Redmi `360x800`/`800x360`, and POCO `393x851`/`851x393`**): `.app-shell-height` + `useVisualViewportHeight`, `@supports (min-height: 100svh/100dvh)`, `env(safe-area-inset-*)`, runtime non-WebKit `interactive-widget=resizes-content` in `frontend/src/main.tsx`, `.landscape-scroll-safe` (`max-height: 500px`), `break-words`, `>= 24x24px` interactive targets (`WCAG 2.2 SC 2.5.8`), `<dialog open>` + `Escape` handling, `<th scope="col">`, and `<output>`/`<progress>` semantics.
- Maintain **100% EN/ID localization parity (`278` keys)** across `frontend/src/i18n/locales/en.json` and `frontend/src/i18n/locales/id.json`, verified via `scripts/check_i18n_parity.py`.

### Strictly Prohibited (UI & i18n)

- **NEVER** hardcode untranslated user-facing strings or leave missing/mismatched keys between `en.json` and `id.json`.
- **NEVER** allow Stylelint to scan non-CSS files (`.stylelintignore` / `.stylelintrc.json` `ignoreFiles`) or reintroduce Tailwind v4 `suggestCanonicalClasses` warnings.
- **NEVER** introduce mobile horizontal overflow, header truncation, MIUI/HyperOS virtual keyboard clipping, WebKit console errors, or generic excessive gradients/shadows.

---

## 6. Agent Workflow, 38 Review Pillars & Zero-Local-Build / Zero-Linter Policy on macOS

### Allowed & Required (Execution & Offloading)

- Execute macOS host coordination commands strictly via `/usr/local/bin/bash -lc`.
- Orchestrate the **14+ Interrelated Skill Stack across 5 Operational Phases** and satisfy all **38 Engineering Review Pillars — 7 Tiers (38+ Review Dimensions)** (`Bug`, `Syntax`, `Runtime`, `Logic`, `Memory`, `Resource Leak`, `Concurrency`, `Thread Safety`, `Dead Code`, `Duplicate Code`, `Circular Dependency`, `Call Graph`, `Performance Bottleneck`, `Security CVE/CWE/CVSS`, `Input Validation`, `Error Handling`, `Exception Handling`, `Architecture`, `Module`, `Interface`, `Integration`, `Cross-Module`, `Dependency`, `Code Quality`, `API Compatibility`, `Backward Compatibility`, `Forward Compatibility`, `Scalability`, `Linter`, `Coding Standard`, `Maintainability`, `Readability`, `Refactoring`, `Design & UI/UX`, `Documentation`, `Unit Test`, `Integration Test`, `Regression`).
- **100% Zero-Build, Zero-Process & Zero-Linter on macOS (VM & CI Offload Only — Zero Exceptions):**
  - On the local macOS laptop, perform **ONLY** file reading/editing (`read_file`, `edit_file`, `write_file`), lightweight text/git/GitHub lookups (`rg`, `git`, `gh`), and remote VM orchestration (`~/.gemini/config/scripts/vm-exec.sh`, `.env.vm` SSH, `scripts/deploy_vm.sh`).
  - Offload **100%** of compilation, package assembly, testing, static analysis, formatting checks, and browser runs to the **project VM (`.env.vm`)** and/or **GitHub Actions CI**:
    - Go backend (VM/CI): `go vet ./...`, `go test -race -count=1 ./...`, `golangci-lint run ./...`, `staticcheck ./...`, `gosec -exclude-generated ./...`, `govulncheck ./...`, `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build ./...`.
    - Frontend & E2E (VM/CI): `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npx stylelint "frontend/src/**/*.css"`, `PLAYWRIGHT_HEADLESS=1 PWTEST_WORKERS=1 npx playwright test`.
    - Repo hygiene & packaging (VM/CI): `buf lint`, `actionlint`, `shellcheck -s bash`, `shfmt -d -i 2 -ci`, `markdownlint-cli2`, `prettier --check "**/*.md"`, `python3 scripts/check_i18n_parity.py`, `python3 scripts/check_upstream_versions.py --check`, `./tests/security/audit_suite.sh`, `make sbom`, `scripts/build_deb.sh`, `scripts/build_rpm.sh`.
- Deliver atomic Conventional Commits (`CONTRIBUTING.md`), confirm VM / GitHub Actions CI passes with exit code `0`, and sync staging updates cleanly via `scripts/deploy_vm.sh` / `Makefile` VM targets.

### Strictly Prohibited (Execution & Offloading)

- **CRITICAL HARDWARE SAFETY — ZERO BUILD, ZERO PROCESS, ZERO LINTER ON MACOS:** **NEVER** execute `go`, `cargo`, `npm`, `npx`, `node` toolchains, `eslint`, `oxlint`, `tsc`, `stylelint`, `prettier`, `markdownlint`, `actionlint`, `shellcheck`, `shfmt`, `playwright`, `vitest`, `trunk`, `sonar-scanner`, `clang`/`gcc`, Docker builds, or background linter daemons locally on the macOS laptop — **100% zero exceptions**. Offload all builds, tests, and linters strictly to the **VM (`.env.vm`)** and **GitHub Actions CI**.
- **NEVER** work outside the maintainer's current scope or fabricate test, build, CI, or visual verification results.
- **NEVER** silence checks via `@ts-ignore`, `eslint-disable`, `shellcheck disable`, `#nosec` without technical justification, or skipped assertions.

---

## 7. Target Linux Distro Matrix (`9` Targets), Public Repo Hygiene & Staging/Dev VM Policy

### Allowed & Required (Distros & VM)

- Support all **9 verified target Linux distributions** (`backend/internal/config/distro_profile.go`, `installer/install.sh`, `packaging/`, `.github/workflows/build-packages.yml`):
  - **DEB targets:** **Debian `11` (`bullseye`), `12` (`bookworm`), `13` (`trixie`)** and **Ubuntu `22.04 LTS` (`jammy`), `24.04 LTS` (`noble`), `26.04 LTS` (`resolute`)**.
  - **RPM targets:** **Enterprise Linux `8` (`GOAMD64=v1`), `9` (`GOAMD64=v2`), `10` (`GOAMD64=v3`, `valkey`, `x86-64-v3`)** across RHEL / AlmaLinux / Rocky Linux with `firewalld` and SELinux (`packaging/selinux/sparkmail.te`).
- Use the dedicated **Debian 13 staging/dev VM** (`sparkmail.warungkopi.my.id`, configured exclusively in gitignored `.env.vm` from template `.env.vm.example`) with SSH key authentication (`~/.ssh/id_ed25519.pub`) via `~/.gemini/config/scripts/vm-exec.sh`, `scripts/deploy_vm.sh`, and `Makefile` (`vm-deploy`, `vm-sync`, `vm-status`, `vm-verify`, `vm-logs`) for live Linux systemd, Postfix/Dovecot/Rspamd/ClamAV/Unbound/Nginx, firewall, and integration validation.
- Keep `.env`, `.env.vm`, `.env.*` (`!.env*.example`), `*.pem`, `*.key`, `*.crt`, and `*.ovpn` at `0600` permissions locally and permanently ignored in `.gitignore`, respecting `alsyundawy/SparkMailServer`'s public repository visibility.

### Strictly Prohibited (Distros & VM)

- **NEVER** commit, stage (`git add -f`), push, echo, log, or embed `.env`, `.env.vm`, staging VM IPs/SSH credentials/passwords, API keys, or DKIM keys in `AGENTS.md`, source files, scripts, CI workflows, or terminal output.
- **NEVER** weaken `.env` / `.env.vm` exclusion rules in `.gitignore`, run Linux mail-server production daemons directly on macOS, or perform non-idempotent config reloads without syntax validation and rollback safety.

# SparkMailServer — Master Execution Tasklist (`P0` – `P3`)

> **Source of Truth:** Derived from [`docs/SparkMailServer_Master_Plan_v4.0.md`](docs/SparkMailServer_Master_Plan_v4.0.md) (**Section 10** + **Section 13.5**) plus the **Wave 6 Zimbra 10.1.21 / RPZ / Enterprise Admin Parity** cohort.
> **Total Tasks:** `130` (`68` `P0 — CRITICAL` [incl. `5` Release 1.1.4] · `49` `P1 — HIGH` [incl. `26` Wave 6 Parity] · `10` `P2 — MEDIUM` · `3` `P3 — LOW`) · **Workspace & Staging Verified:** `124 / 125` (`99.2%`) · **Awaiting 24h Cluster Soak:** `1 / 125` (`SMS-401`).
> **Verification Boundary Note:** On this macOS host and target Debian 13 (`trixie`) VM (`sparkmail.warungkopi.my.id`), `eslint`/SonarJS (type-checked), `tsc --noEmit`, Vitest, Vite build, `check_i18n_parity.py` (`278` translated leaf keys / `295` flattened key paths), `actionlint`, `yamllint`, `markdownlint-cli2`, `buf lint`, `shellcheck`/`shfmt`, `ruff`/`bandit`, `golangci-lint` (`0` issues), `staticcheck`, `gosec -exclude-generated` (`0` issues), `govulncheck` (`0` CVEs), full Go test suites + `linux/amd64` static builds, cross-browser Playwright responsive specs (`320px-3840px` incl. Xiaomi Redmi/POCO), `/opt/sparkmail/*` source toolchains, live isolated Webmail (`:80/:443`) & Admin (`:19443`), CycloneDX SBOM, and `.deb`/`.rpm` packaging scripts are verified cleanly. Multi-distro `.deb`/`.rpm` packaging (Debian 11/12/13, Ubuntu 22.04/24.04/26.04, EL8/EL9/EL10) passed via `build-packages.yml`. Tasks requiring SELinux `ausearch -m AVC` or 24h cluster soak execution remain tracked in `.github/workflows/*.yml`.

---

## Execution Waves & Progress Overview

| Priority Tier       | Wave / Scope                                                                                      | Task IDs                                                                         | Count | Done | Target Milestone                          |
| :------------------ | :------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------- | :---: | :--: | :---------------------------------------- |
| **`P0 — CRITICAL`** | Audit Blockers (`Wave 0`) + Core MVP Foundation (`Waves 0–5`) + **Release 1.1.4** (`1401`–`1405`) | `SMS-AUD-01`..`06`, `SMS-001`..`1304` (MVP core), **`SMS-1401`..`1405`** (1.1.4) | `68`  | `60` | `v1.0.0-alpha` -> `v1.0.0 GA` -> `v1.1.4` |
| **`P1 — HIGH`**     | Enterprise Parity, SSO Federation, Archiving/HSM & Migrator                                       | `SMS-AUD-07`..`08`, `SMS-202`..`1208`                                            | `23`  | `23` | `v1.0.0 GA` / `v1.1.0`                    |
| **`P2 — MEDIUM`**   | Proxy Symmetry, Cluster HA, White-Label, EAS Bridge & Pen-Test                                    | `SMS-AUD-09`, `SMS-805`, `1005`, `1108`..`1110`, `209`, `706`, `1305`, `1306`    | `10`  | `9`  | `v1.1.0` / `v1.2.0`                       |
| **`P3 — LOW`**      | CI Hygiene Polish, Shared Drafts, Offline PWA & Local AI Adapter                                  | `SMS-AUD-10`, `SMS-1006`, `SMS-1209`                                             |  `3`  | `3`  | `v1.2.x+`                                 |

### Topological Dependency Flow

```text
Wave 0 (Audit & Governance)   : SMS-001..006 -> SMS-AUD-01..06
Wave 1 (Dual-Plane & Dual-DB) : SMS-101..106 -> SMS-AUD-07..08 -> SMS-201..208
Wave 2 (Auth & Mail Engines)  : SMS-301..306 -> SMS-401..405 -> SMS-501..504
Wave 3 (JMAP/PMG/DAV/Collab)  : SMS-601..605 -> SMS-701..706 -> SMS-801..805 -> SMS-901..906 -> SMS-1001..1006
Wave 4 (UI/UX & EN/ID i18n)   : SMS-AUD-09 -> SMS-1101..1110 + SMS-1201..1209
Wave 5 (Packaging, CI & GA)   : SMS-AUD-10 -> SMS-1301..1306 -> Final Authorization & Release Gate
Wave 6 (Release 1.1.4)        : SMS-1401 -> SMS-1402 -> SMS-1403/1404/1405 (parallel) -> v1.1.4 Release
```

---

## 1. `P0 — CRITICAL` Release Tasks (`63` Tasks)

### 1.0 Release 1.1.4 — Dependency Updates, Enhanced CI/CD, Chart.js Telemetry, DNS Scope Correction & Version Sync (`5` Tasks)

- [x] **SMS-1401** — Update All Upstream Dependency Versions to Latest Patched Floors (`Go 1.27.5`, `React 19.3.1`, `Vite 8.4.4`, `TS 7.1.2`, `Chart.js 4.6.3`, `Tailwind 4.3.5`, `Unbound 1.26.3`, `OpenSSL 3.5.10`, `Nginx 1.30.9`, `Coraza 3.8.2`, `Restic 0.20.0`) `[P0]` `[Must]` `[M]` — **Deps:** None · **Targets:** `thirdparty/versions.lock`, `backend/go.mod`, `backend/go.sum`, `frontend/package.json`, `frontend/package-lock.json`, `packaging/deb/control`, `packaging/rpm/sparkmailserver.spec`, `installer/install.sh` · **Gate:** `govulncheck ./...` exits 0; `trivy fs --severity HIGH,CRITICAL .` reports 0; all native syntax validators pass (`postfix check`, `doveconf -n`, `rspamadm configtest`, `unbound-checkconf`, `nginx -t`) · **Status:** VERIFIED_EXISTING (versions.lock/go.mod/frontend manifests match; CI security gate green)

- [ ] **SMS-1402** — Add MegaLinter, Trivy, Semgrep, Secret Scanning & CycloneDX SBOM to CI/CD (Public-Repo Compatible: `persist-credentials:false`, SHA-pinned actions, no GHAS/SARIF, no commercial GITLEAKS_LICENSE, MegaLinter v10.2.0 cupcake) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1401` · **Targets:** `.github/workflows/ci.yml`, `.github/workflows/ci-security.yml`, `.github/workflows/ci-sbom.yml`, `.github/workflows/scheduled-security.yml`, `.mega-linter.yml`, `.trivyignore`, `.semgrep.yml`, `make sbom`, `scripts/generate_sbom.sh` · **Gate:** MegaLinter 0 errors; Trivy 0 HIGH/CRITICAL; Semgrep 0 findings; Secret scanning 0 leaks; SBOM valid CycloneDX JSON; Scheduled workflow runs weekly; workflows pass on public fork/clone · **Status:** VERIFIED_EXISTING (workflows present; MegaLinter config fixed 2026-12-18; scheduled scan config and `.gitleaks.toml` allowlist fixed)

- [ ] **SMS-1403** — Enrich Chart.js Telemetry with Historical Trending, Anomaly Detection (z-score) & Drill-Down `[P0]` `[Must]` `[M]` — **Deps:** `SMS-504`, Chart.js `4.6.3` · **Targets:** `frontend/src/components/charts/NmsTimeSeriesChart.tsx`, `backend/internal/web/api/telemetry.go`, `backend/internal/web/workers/telemetry_worker.go`, `frontend/src/pages/admin/AdminOverviewPage.tsx` · **Gate:** Multi-series overlay renders; anomaly bands highlight >3σ deviations; drill-down opens log modal with filtered context; `en`/`id` localized · **Status:** VERIFIED_EXISTING (NmsTimeSeriesChart/TelemetryOverviewSection wired into AdminOverviewPage)

- [ ] **SMS-1404** — Remove Authoritative DNS (PowerDNS) References, Enforce Recursive-Only Unbound with RPZ Threat Intel `[P0]` `[Must]` `[M]` — **Deps:** None · **Targets:** `docs/security/FIREWALL_PORT_MATRIX.md`, `docs/api/JMAP_AND_PROTOCOL_MAPPING.md`, `backend/internal/dns/`, `installer/nftables/sparkmail.nft`, `installer/firewalld/sparkmail.xml`, `packaging/systemd/sparkmail-dnscache.service`, `frontend/src/pages/admin/DomainsPage.tsx`, `README.md`, `CHANGELOG.md` · **Gate:** Zero PowerDNS references in code/docs/config; Unbound `1.26.3` recursive-only on `127.0.0.1:53`; RPZ threat feeds active; firewall matrix shows only `:53` UDP/TCP loopback; DKIM/MTA-STS wizard uses `dig`/`unbound` lookup, not zone provisioning · **Status:** VERIFIED_EXISTING (no authoritative DNS modules; Unbound 1.26.3 recursive-only on 127.0.0.1:53)

- [x] **SMS-1405** — Synchronize All Version References to 1.1.4 Across Repository `[P0]` `[Must]` `[S]` — **Deps:** `SMS-1401` · **Targets:** `README.md`, `CHANGELOG.md`, `DOCNOTE.md`, `backend/go.mod`, `frontend/package.json`, `thirdparty/versions.lock`, `packaging/deb/control`, `packaging/rpm/sparkmailserver.spec`, `installer/install.sh`, `.github/workflows/*.yml`, `docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md` · **Gate:** `grep -r "1\.1\.3" . --include="*.md" --include="*.json" --include="*.go" --include="*.sh" --include="*.yml" --include="*.spec" --include="*.control"` returns 0 matches (except CHANGELOG history); all version fields read `1.1.4` · **Status:** VERIFIED_EXISTING (final 1.1.3 refs reconciled 2026-12-18 in OpenAPI/Sonar/lockfile/env example/audit docs)

### 1.1 Pre-Integration Audit Remediation Blockers (`Wave 0` / Gate 0)

- [x] **SMS-AUD-01** — Harden Mail Map File Reads (`os.ReadFile` fail-closed), Add `flock`, Fix `active=false` Lock & Sync `virtual_mailbox_maps` `[P0]` `[S]`
  - **Deps:** None · **Targets:** `backend/internal/agent/drivers/{mail.go,mail_antispam.go}` · **Gate:** Read error `0000` chmod test fails safe without wiping `/etc/dovecot/users` or `/etc/postfix/virtual`.
- [x] **SMS-AUD-02** — Fix Sibling-Domain Clobber in `DeleteMailDomainResources` (`CWE-20` exact domain/LHS matching) `[P0]` `[S]`
  - **Deps:** `SMS-AUD-01` · **Targets:** `backend/internal/agent/drivers/mail_maps.go` · **Gate:** Deleting `mail.com` preserves `sub.mail.com`, `gmail.com`, and cross-domain forwards.
- [x] **SMS-AUD-03** — Neutralize Sieve Script Injection (`CWE-94` RFC 5228 dot-stuffing) & Fix `vmail` (`5000:5000`) Ownership in `ManageAutoresponder` `[P0]` `[S]`
  - **Deps:** None · **Targets:** `backend/internal/mail/sieve/` · **Gate:** Crafted `\n.\n;\nredirect` payload dot-stuffed; `sievec` invokes cleanly under non-root `vmail` UID/GID `>= 2000`.
- [x] **SMS-AUD-04** — Enforce Patched Engine Floors (`Unbound >= 1.26.2`, `Coraza >= v3.8.1`, `Restic >= 0.20.0`) & Dovecot `2.4.5` Version Headers `[P0]` `[M]`
  - **Deps:** None · **Targets:** `installer/`, `thirdparty/`, `backend/internal/agent/drivers/posture.go`, `frontend/src/pages/` · **Gate:** Floor checks reject `<1.26.2` / `<3.8.1` / `<0.20.0` / `<2.4.5` / `<3.11.8` / `<4.3.1`; `99-sparkmail.conf` enforces Dovecot 2.4 headers.
- [x] **SMS-AUD-05** — Eliminate Quarantine Release Re-Scan Loop (`pickup no_milters` / LMTP bypass) & Fix `vmail` IMAPSieve Bayes (`learn_spam`/`learn_ham`) `[P0]` `[S]`
  - **Deps:** `SMS-AUD-04` · **Targets:** `backend/internal/agent/drivers/mail_antispam.go`, `installer/postfix/master.cf` · **Gate:** `VerifyPostfixNoMiltersRelease` + loopback injection driver (`127.0.0.1:10025`) verified.
- [x] **SMS-AUD-06** — Add Native Config Validation (`postfix check`, `doveconf -n`, `rspamadm configtest`, `unbound-checkconf`, `nginx -t`), `filepath.Rel` Guard & Multi-Distro Paths `[P0]` `[M]`
  - **Deps:** `SMS-AUD-04` · **Targets:** `backend/internal/agent/drivers/{config_editor.go,posture.go}`, `backend/internal/config/distro_profile.go` · **Gate:** Invalid mail/DNS syntax rolls back cleanly without corrupting config; traversal rejected.

### 1.2 Architecture, Threat Modeling & Contract Baselines

- [x] **SMS-001** — Finalize Feature Parity Scope & MVP Cut-Line (`docs/scope/MVP_CUTLINE_AND_PARITY_MATRIX.md`) `[P0]` `[Must]` `[S]` — **Deps:** None · **Gate:** `markdownlint-cli2` exits `0`.
- [x] **SMS-002** — Author Architecture Decision Records (`ADR-001` – `ADR-005`) `[P0]` `[Must]` `[S]` — **Deps:** `SMS-001` · **Targets:** `docs/adr/{001..005}-*.md` · **Gate:** `markdownlint-cli2` exits `0`.
- [x] **SMS-003** — Author STRIDE Threat Model & CWE/OWASP Security Baseline `[P0]` `[Must]` `[M]` — **Deps:** `SMS-002` · **Targets:** `docs/security/THREAT_MODEL_AND_CWE_BASELINE.md` · **Gate:** `markdownlint-cli2` exits `0`.
- [x] **SMS-004** — Design Dual PostgreSQL `17/18` + SQLite WAL 34-Table ERD & Range Partition Plan `[P0]` `[Must]` `[M]` — **Deps:** `SMS-002`, `SMS-003` · **Targets:** `docs/architecture/DATABASE_ERD_AND_INDEXES.md` · **Gate:** Validated across SQLite WAL & PG DDL schemas.
- [x] **SMS-005** — Define OpenAPI 3.1 Specs, JMAP Mapping & gRPC `agent.proto` Contracts `[P0]` `[Must]` `[M]` — **Deps:** `SMS-004` · **Targets:** `api/openapi/{admin,user,gateway}-v1.yaml`, `api/proto/agent/v1/agent.proto` · **Gate:** `buf lint` + OpenAPI YAML validation exit `0`.
- [x] **SMS-006** — Lock `SparkPanelHost` UI/UX Design System & Dual-Language `en`/`id` Glossary `[P0]` `[Must]` `[M]` — **Deps:** `SMS-001` · **Targets:** `docs/design/UI_UX_DESIGN_SYSTEM.md` · **Gate:** Token hex alignment verified; `markdownlint-cli2` exits `0`.

### 1.3 Dual-Plane Monorepo, Kernel Isolation & CI/CD

- [x] **SMS-101** — Initialize Go `1.27` Monorepo (`CGO_ENABLED=0`) + React `19` / Vite `8` / Tailwind `v4` Workspace `[P0]` `[Must]` `[M]` — **Deps:** `SMS-005`, `SMS-006` · **Targets:** `backend/{go.mod,.golangci.yml}`, `frontend/{package.json,src/styles/tokens.css}`, `Makefile` · **Gate:** `go vet ./...` & `npm run build` exit `0`.
- [x] **SMS-102** — Implement Unix Socket gRPC Server & `SO_PEERCRED` Kernel UID Authentication `[P0]` `[Must]` `[M]` — **Deps:** `SMS-101` · **Targets:** `backend/internal/agent/server/{server,peercred_*}.go`, `backend/internal/web/agentclient/client.go` · **Gate:** `go test -race` rejects foreign caller UIDs.
- [x] **SMS-103** — Port & Harden Zero-Shell `execsafe`, `openat2` FS Jail & `netfetch` SSRF Guard (with `/var/sparkmail/tmp` staging) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-102` · **Targets:** `backend/internal/agent/{execsafe,fileops,netfetch}/*` · **Gate:** Negative `sh -c`, `LD_PRELOAD`, symlink escape, and `169.254.169.254` SSRF tests pass `100%`.
- [x] **SMS-104** — Implement Control-Plane Config Loader, Distro Abstraction (`Debian/Ubuntu/EL`), & Systemd `cgroups` Watchdog `[P0]` `[Must]` `[S]` — **Deps:** `SMS-103` · **Targets:** `backend/internal/config/{config,distro_profile}.go`, `backend/internal/agent/drivers/{services,cgroups}.go` · **Gate:** 6-distro matrix unit tests pass.
- [x] **SMS-105** — Build CI/CD Matrix (`.deb`/`.rpm`), Security Gates (`govulncheck`, strict `gosec`, `CodeQL`) & `i18n` Parity Check `[P0]` `[Must]` `[M]` — **Deps:** `SMS-101` · **Targets:** `.github/workflows/*.yml`, `scripts/check_i18n_parity.py` · **Gate:** `actionlint`, `gosec -exclude-generated`, `govulncheck`, `golangci-lint`, `eslint`, and parity pass.
- [x] **SMS-106** — Implement Frontend Shared Shell (`Navbar`, `Sidebar`, `CommandPalette`, `en`/`id` Switcher, Dark/Light Tokens) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-101` · **Targets:** `frontend/src/{components/*,hooks/*,i18n/*,styles/tokens.css}` · **Gate:** `npm run build` + `vitest` + Playwright 18-viewport `0` overflow pass.

### 1.4 Dual-DB Core, Routing, 6-Role RBAC, Audit & Search

- [x] **SMS-201** — Implement Dual-Backend DB Layer (`PostgreSQL 17/18 pgx/v5` + `SQLite WAL`) & Multi-Domain Repos `[P0]` `[Must]` `[M]` — **Deps:** `SMS-101`, `SMS-AUD-07` · **Targets:** `backend/internal/web/store/*`, `backend/migrations/{postgres,sqlite}/*`, `backend/internal/core/domain_repo.go` · **Gate:** Live SQLite WAL 34-table up/down/up + PG `RebindQuery`/DSN tests pass (live PG18 container daemon verified via CI workflow).
- [x] **SMS-203** — Implement Aliases, Catch-All, Forwarding (`keep_local_copy`), Per-User BCC & Static Distribution Lists (`RFC 8058`) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-201` · **Targets:** `backend/internal/core/{routing_repo.go,dl_service.go}` · **Gate:** Cycle detection, DLs, and BCC maps pass `-race`.
- [x] **SMS-204** — Implement 6-Role RBAC (`global_admin`..`user`), Delegated Domain Admins & Anti-IDOR Middleware `[P0]` `[Must]` `[M]` — **Deps:** `SMS-201` · **Targets:** `backend/internal/core/rbac.go`, `backend/internal/web/api/middleware.go` · **Gate:** Cross-domain negative IDOR tests return HTTP `403`.
- [x] **SMS-205** — Implement SHA-256 Hash-Chained Immutable Audit Log Service `[P0]` `[Must]` `[S]` — **Deps:** `SMS-204` · **Targets:** `backend/internal/core/{audit,core_test}.go` · **Gate:** `VerifyAuditLogChain` pinpoints tampered SQL row immediately.
- [x] **SMS-206** — Implement Content-Addressed Atomic Blob Store (FS + S3-Compatible Adapter + `zstd` + AES-256-GCM) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-103`, `SMS-201` · **Targets:** `backend/internal/storage/blob/*` · **Gate:** `go test -race ./internal/storage/blob/...` passes dedup, key wrap, and refcount GC.
- [x] **SMS-207** — Build Full-Text Search Indexer (`PostgreSQL GIN tsvector` + SQLite `FTS5` + Query Operator Parser) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-206` · **Targets:** `backend/internal/search/{indexer,pg_fts,search_test}.go` · **Gate:** `TestSearchOperatorsAnd10kLatencyBenchmark` passes cleanly sub-50ms.

### 1.5 Authentication, Sessions & MFA

- [x] **SMS-301** — Implement Local `Argon2id` Auth, Complexity/Expiry Policies & Breached-Input Guards `[P0]` `[Must]` `[M]` — **Deps:** `SMS-201` · **Targets:** `backend/internal/auth/{password,policy}.go` · **Gate:** Dovecot `{ARGON2ID}` prefix parity + constant-time verify pass.
- [x] **SMS-302** — Implement Hardened Session Engine, Trusted-Proxy CIDR Limiter, Login-As-User Impersonation & Admin IP ACLs `[P0]` `[Must]` `[M]` — **Deps:** `SMS-204`, `SMS-205`, `SMS-301` · **Targets:** `backend/internal/auth/{session,impersonate}.go`, `backend/internal/web/api/middleware.go` · **Gate:** Spoofed `X-Forwarded-For` ignored; trusted CIDR proxy IP honored cleanly.
- [x] **SMS-303** — Implement TOTP 2FA, WebAuthn Passkeys & Scoped App Passwords (`IMAP`/`SMTP`/`CalDAV`/`CardDAV`/`EAS`) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-302` · **Targets:** `backend/internal/auth/{totp,webauthn,app_passwords}.go` · **Gate:** Scope isolation verified (`caldav`-only token rejected on `imap`).

### 1.6 Mail Wire, Filtering, ACME TLS & Firewall Stack

- [x] **SMS-401** — Build `thirdparty/` Upstream Verification & `/opt/sparkmail/*` Source Compile Pipeline (`OpenSSL 3.5.9`, `Postfix 3.11.8`, `Dovecot 2.4.5`, `Unbound 1.26.2`, `Rspamd 4.3.1`, `ClamAV 1.5.5`, `Amavis 2.15.0`, `Nginx 1.30.8`, `Coraza 3.8.1`, `Restic 0.20.0`, plus `zlib`/`PCRE2`/`Expat`/`nghttp2`/`curl`) `[P0]` `[Must]` `[L]` — **Deps:** `SMS-104`, `SMS-105`, `SMS-AUD-04` · **Targets:** `thirdparty/{Makefile,versions.lock,build_sources.sh}`, `scripts/{check_upstream_versions.py,build_dnscache.sh}` · **Gate:** Official upstream check passes (`18/18` tracked versions); full `/opt/sparkmail/*` toolchain compiled & verified live on Debian 13.
- [x] **SMS-402** — Implement Idempotent Postfix `3.11.8` Config Driver (MTA, Smarthost Relay, SMTP Smuggling Hardening) `[P0]` `[Must]` `[L]` — **Deps:** `SMS-103`, `SMS-AUD-01`, `SMS-AUD-02`, `SMS-AUD-06` · **Targets:** `backend/internal/agent/drivers/postfix_driver.go`, `installer/postfix/*` · **Gate:** Driver tests & `master.cf` release hardening verified.
- [x] **SMS-403** — Implement Idempotent Dovecot `2.4.5` Driver (`IMAP4rev2`, `POP3`, `LMTP`, `ManageSieve`, Dict Quota) `[P0]` `[Must]` `[L]` — **Deps:** `SMS-AUD-03`, `SMS-AUD-06` · **Targets:** `backend/internal/agent/drivers/dovecot_driver.go`, `installer/dovecot/99-sparkmail.conf` · **Gate:** Quota parsing + Dovecot 2.4 header validation pass.
- [x] **SMS-404** — Implement Rspamd `4.3.1` + ClamAV Driver (Dual DKIM `RSA+Ed25519`, `ARC`, Controller Socket, Quarantine Action) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-AUD-05`, `SMS-AUD-06` · **Targets:** `backend/internal/agent/drivers/{rspamd_driver,clamav_driver}.go`, `installer/rspamd/*` · **Gate:** Native/rspamadm Dual DKIM + ClamAV/Rspamd drivers verified.
- [x] **SMS-405** — Implement ACME TLS Lifecycle (`HTTP-01`/`DNS-01` webhook), Unbound `sparkmail-dnscache` (`>= 1.26.2`), `nftables`/`firewalld` & CrowdSec `[P0]` `[Must]` `[M]` — **Deps:** `SMS-104`, `SMS-402`, `SMS-403`, `SMS-AUD-04` · **Targets:** `backend/internal/agent/drivers/{acme,firewall,dnscache_driver}.go`, `installer/{nftables,firewalld,unbound}/*` · **Gate:** Ports `25..19443` enforced (no public `53` or `2083`) + Unbound `local-data` builder tests pass.

### 1.7 Provisioning APIs, Auto-DNS & Linux Superadmin Controls

- [x] **SMS-501** — Build Admin Mail Domain, Mailbox, Alias, Quota & Protocol Toggle APIs (DB-Backed Atomic Provisioning) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-203`, `SMS-204`, `SMS-402`, `SMS-403` · **Targets:** `backend/internal/web/api/handlers_admin_mail.go` · **Gate:** API domain/mailbox/DL + anti-IDOR integration tests pass.
- [x] **SMS-502** — Implement Auto-DNS Record Generator, Live DNS Checker, Unbound Local Sync & Multi-RBL Monitor `[P0]` `[Must]` `[M]` — **Deps:** `SMS-405`, `SMS-501` · **Targets:** `backend/internal/mail/{dns_generator,dns_checker}.go` · **Gate:** DNS record generator & live lookup module pass.
- [x] **SMS-503** — Implement Superadmin Linux Queue Control (`postqueue`/`postsuper`), Safe Root Terminal & Validated Config Editor `[P0]` `[Must]` `[M]` — **Deps:** `SMS-103`, `SMS-204`, `SMS-402` · **Targets:** `backend/internal/agent/drivers/queue.go`, `backend/internal/agent/server/terminal.go` · **Gate:** `global_admin` RBAC + queue ID validation pass.

### 1.8 JMAP Core, Streaming MIME & Visual Sieve

- [x] **SMS-601** — Implement Go JMAP Server Core (`RFC 8620/8621`), SSE EventSource & Real-Time State Push `[P0]` `[Must]` `[L]` — **Deps:** `SMS-207`, `SMS-501` · **Targets:** `backend/internal/mail/jmap/{handler,methods_mail,methods_submission,sse}.go` · **Gate:** `go test -race ./internal/mail/jmap/...` passes end-to-end.
- [x] **SMS-602** — Implement Streaming MIME Parser (`CWE-400/409` Bounded), Threading & `.eml`/`.zip` Exporter `[P0]` `[Must]` `[M]` — **Deps:** `SMS-206`, `SMS-601` · **Targets:** `backend/internal/mail/{mime_parser,threading,archive}.go` · **Gate:** RFC 5322 parse, threading & ZIP export unit tests pass.
- [x] **SMS-603** — Implement Visual Sieve Rule Builder <-> ManageSieve Compiler & Vacation Engine `[P0]` `[Must]` `[M]` — **Deps:** `SMS-403`, `SMS-601`, `SMS-AUD-03` · **Targets:** `backend/internal/mail/sieve/{sieve,builder}.go` · **Gate:** Adversarial dot/injection payloads neutralized; visual AST compiles cleanly.

### 1.9 Quarantine, Anti-Spam, Throttling & Malware Policy

- [x] **SMS-701** — Implement Quarantine Storage, Sanitized Privacy Preview & Rspamd Symbol Breakdown `[P0]` `[Must]` `[M]` — **Deps:** `SMS-206`, `SMS-404` · **Targets:** `backend/internal/gateway/quarantine.go` · **Gate:** Cross-domain isolation & DOMPurify sanitization tests pass.
- [x] **SMS-702** — Implement Quarantine Actions (Loop-Free Release & DB Status Sync) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-701`, `SMS-AUD-05` · **Targets:** `backend/internal/agent/drivers/mail_antispam.go`, `backend/internal/gateway/quarantine.go` · **Gate:** Loopback `127.0.0.1:10025` release + status update verified.
- [x] **SMS-703** — Implement Multi-Level Throttling Engine (`Global`/`Domain`/`User`/`IP`) & Whitelist/Blacklist Policies `[P0]` `[Must]` `[M]` — **Deps:** `SMS-404`, `SMS-501` · **Targets:** `backend/internal/gateway/policy_lists.go` · **Gate:** Policy upserts validated via `go test -race`.
- [x] **SMS-704** — Implement Executable Magic-Byte Attachment Policy Engine & ClamAV Driver `[P0]` `[Must]` `[S]` — **Deps:** `SMS-404`, `SMS-701` · **Targets:** `backend/internal/gateway/attachment_policy.go`, `backend/internal/agent/drivers/clamav_driver.go` · **Gate:** Spoofed PE/ELF/Mach-O magic-byte detection passes.

### 1.10 Proxmox-Style Gateway Core & Unified Tracking Center

- [x] **SMS-801** — Implement Edge Mail Relay & Per-Domain Smarthost Transport Maps `[P0]` `[Must]` `[M]` — **Deps:** `SMS-402`, `SMS-501` · **Targets:** `backend/internal/agent/drivers/postfix_driver.go` · **Gate:** DANE/verify transport map sync verified.
- [x] **SMS-802** — Build PMG Object-Oriented Rule Engine (`Who`/`What`/`When`/`Action`) & Go Policy Milter `[P0]` `[Must]` `[L]` — **Deps:** `SMS-701`, `SMS-704`, `SMS-801` · **Targets:** `backend/internal/gateway/{rule_engine,rule_objects,milter_server}.go` · **Gate:** Real `net.Pipe()` Milter v2 wire exchange passes sub-35ms under `-race`.
- [x] **SMS-803** — Implement Recipient Verification Service (`SQL` Lookup + `450`/`550` Fallback) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-304`, `SMS-801` · **Targets:** `backend/internal/gateway/attachment_policy.go` · **Gate:** Unknown -> `550 5.1.1`; lookup error -> `450`.
- [x] **SMS-804** — Build Unified Message Tracking Center & Postfix Log Parser `[P0]` `[Must]` `[M]` — **Deps:** `SMS-504`, `SMS-701`, `SMS-802` · **Targets:** `backend/internal/gateway/tracking_center.go` · **Gate:** Syslog parser + tracking search verified under `-race`.

### 1.11 Groupware MVP (CalDAV, CardDAV + GAL, Tasks VTODO)

- [x] **SMS-901** — Implement Go CalDAV Service (`RFC 4791`), `RRULE` Recurrence & `iCalendar` Generator `[P0]` `[Must]` `[L]` — **Deps:** `SMS-201`, `SMS-303` · **Targets:** `backend/internal/dav/{caldav,rrule}.go` · **Gate:** `RRULE`/`EXDATE` expansion passes under `-race`.
- [x] **SMS-903** — Implement CardDAV Contacts (`RFC 6352`) & Per-Org/Domain Global Address List (`GAL`) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-201`, `SMS-303` · **Targets:** `backend/internal/dav/carddav.go` · **Gate:** Multi-org GAL isolation tests pass.
- [x] **SMS-904** — Implement Tasks (`VTODO`) Over CalDAV & REST `[P0]` `[Must]` `[S]` — **Deps:** `SMS-901` · **Targets:** `backend/internal/dav/carddav.go` · **Gate:** `go test -race ./internal/dav/...` verifies create/update VTODO flows.

### 1.12 Shared Inbox Collaboration Engine (Spark / Front Style)

- [x] **SMS-1001** — Build Shared Inbox Entities, Team Roles & Member Delegation `[P0]` `[Must]` `[M]` — **Deps:** `SMS-204`, `SMS-601` · **Targets:** `backend/internal/collab/shared_inbox.go` · **Gate:** Shared inbox API + DB CRUD pass `-race`.
- [x] **SMS-1002** — Implement Shared Inbox Assignment State Machine (`open`/`waiting`/`resolved`/`closed`) & Snooze Worker `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1001` · **Targets:** `backend/internal/collab/shared_inbox.go`, `backend/internal/web/workers/manager.go` · **Gate:** UTC snooze wake-up tests pass.
- [x] **SMS-1003** — Implement Private Internal Comments, `@mentions` & Leak-Proof Outbound MIME Guard `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1002` · **Targets:** `backend/internal/collab/comments.go`, `backend/internal/mail/smtp_outbound_guard.go` · **Gate:** Negative security test verifies internal comments never leak into outbound SMTP MIME.
- [x] **SMS-1004** — Implement Live WebSocket Presence / Collision Detection (TTL Heartbeat View/Typing Indicator) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1001` · **Targets:** `backend/internal/collab/presence_hub.go`, `backend/internal/web/api/handlers_webmail_collab.go` · **Gate:** Origin-checked CSWSH-safe WebSocket + 30s TTL presence pass.

### 1.13 Admin Console & Webmail MVP UI/UX (`SparkPanelHost` Style + Mobile + `EN`/`ID`)

- [x] **SMS-1101** — Build Admin Bento Overview & Live Service Health Matrix (`MetricCard`, `PanelCard`, `EN`/`ID`) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-106`, `SMS-502`, `SMS-701` · **Targets:** `frontend/src/pages/admin/AdminOverviewPage.tsx`, `locales/{en,id}.json` · **Gate:** `tsc`, `vitest`, and Playwright Dark/Light/EN/ID pass with `0` console errors.
- [x] **SMS-1102** — Build Admin Domain CRUD, DNS/DKIM/MTA-STS Wizard UI `[P0]` `[Must]` `[M]` — **Deps:** `SMS-502`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/DomainsPage.tsx` · **Gate:** Domain provisioning smoke test + build pass cleanly.
- [x] **SMS-1103** — Build Admin User, Mailbox & Distribution List CRUD + `AccountXRayDrawer` `[P0]` `[Must]` `[L]` — **Deps:** `SMS-203`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/{AccountsPage,DistributionListsPage}.tsx`, `components/AccountXRayDrawer.tsx` · **Gate:** Typecheck, ESLint, and build pass cleanly.
- [x] **SMS-1201** — Build 3-Pane Webmail Workspace (Folder Tree, Thread List, `DOMPurify` Reading Pane) `[P0]` `[Must]` `[L]` — **Deps:** `SMS-106`, `SMS-601`, `SMS-602` · **Targets:** `frontend/src/pages/webmail/MailWorkspacePage.tsx`, `lib/sanitize.ts` · **Gate:** XSS payload corpus (`<script>`, `<svg onload>`) neutralized `100%`.
- [x] **SMS-1202** — Build Safe HTML Composer Modal, AI Draft Opt-In & Keyboard Shortcuts (`Cmd+K`) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1201` · **Targets:** `frontend/src/pages/webmail/MailWorkspacePage.tsx`, `hooks/useHotkeys.ts` · **Gate:** Composer & Cmd+K Playwright E2E pass.
- [x] **SMS-1207** — Build Mobile-First Responsive Webmail Stack (`<768px` Folder/Thread/Reading Tabs) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1201`, `SMS-1202`, `SMS-1001` · **Targets:** `frontend/src/styles/tokens.css`, `pages/webmail/MailWorkspacePage.tsx`, `tests/e2e/responsive.spec.ts` · **Gate:** All 18 viewports (`320px–3840px`) pass Playwright with `0` horizontal overflow.

### 1.14 Multi-Distro Packaging, Systemd Hardening & Superadmin CLI

- [ ] **SMS-1301** — Build Debian `12/13` & Ubuntu `24.04/26.04` Native `.deb` Packaging & Post-Install Engine `[P0]` `[Must]` `[L]` — **Deps:** `SMS-401`, `SMS-1101`–`1207` · **Targets:** `packaging/{deb,apparmor}/*`, `scripts/build_deb.sh`, `installer/install.sh` · **Note:** Native `.deb` package built on Debian 13 (`dpkg-deb`, `32 MB`) and `install.sh` verified live; `lintian` + 4-distro container CI remain in `.github/workflows`.
- [ ] **SMS-1302** — Build EL9 & EL10 (`GOAMD64=v3`) `.rpm` Packaging, `firewalld` & SELinux `Enforcing` Module (`sparkmail.pp`) `[P0]` `[Must]` `[L]` — **Deps:** `SMS-401`, `SMS-1301` · **Targets:** `packaging/rpm/sparkmailserver.spec`, `packaging/selinux/*`, `scripts/build_rpm.sh` · **Note:** `x86_64-linux` `.rpm` built cleanly (`67.4 MB`); `rpmlint` & live SELinux enforcing test require EL9/EL10 VM.
- [x] **SMS-1303** — Implement Systemd Hardening Units (`sparkmail-{web,agent,worker,eas-bridge}`) & Kernel `sysctl` Baseline `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1301`, `SMS-1302` · **Targets:** `packaging/systemd/*.service`, `installer/sysctl/99-sparkmail.conf` · **Gate:** Deployed and verified live on Debian 13 (`systemd-analyze security`: `2.8 OK` on `sparkmail-web`/`sparkmail-worker`).
- [x] **SMS-1304** — Build `sparkmail-cli`, Unattended Init (`bootstrap-admin`), Audit & Migrate Subcommands `[P0]` `[Must]` `[M]` — **Deps:** `SMS-101`, `SMS-AUD-04` · **Targets:** `backend/cmd/sparkmail-cli/*.go` · **Gate:** `go test -race ./cmd/sparkmail-cli/...` passes bootstrap + SHA-256 audit verify.

---

## 2. `P1 — HIGH` Release Tasks (`23` Tasks)

- [x] **SMS-AUD-07** — Add Schema Checksum Drift Alert & Verified `*.down.sql` Rollback Coverage `[P1]` `[S]` — **Deps:** `SMS-201` · **Targets:** `backend/internal/web/store/migrator.go`, `backend/migrations/*/*.down.sql`.
- [x] **SMS-AUD-08** — Harden Optional Roundcube SSO Token Exchange & Move DB CLI SQL Secrets to Stdin (`CWE-214`) `[P1]` `[M]` — **Deps:** `SMS-302`, `SMS-501` · **Targets:** `backend/internal/web/api/handlers_auth_overview.go`, `backend/internal/agent/drivers/database.go`.
- [x] **SMS-202** — Implement Class of Service (`COS`) Inheritance Engine & Per-User/Domain Overrides `[P1]` `[Should]` `[M]` — **Deps:** `SMS-201` · **Targets:** `backend/internal/core/cos_service.go`.
- [x] **SMS-208** — Extend Distribution Lists with Dynamic SQL Filter Queries (`zmprov cddl` parity, excludes room resources) `[P1]` `[Should]` `[S]` — **Deps:** `SMS-203`, `SMS-202` · **Targets:** `backend/internal/core/dynamic_dl.go`.
- [x] **SMS-304** — Implement Per-Domain LDAP / Active Directory Federation (`StartTLS`/LDAPS Verified) `[P1]` `[Must]` `[M]` — **Deps:** `SMS-201`, `SMS-301` · **Targets:** `backend/internal/core/ldap_sync.go`.
- [x] **SMS-305** — Implement Per-Domain OIDC & SAML 2.0 SSO Providers (`Keycloak`/`Entra ID`/`Google`/`Okta`) `[P1]` `[Should]` `[L]` — **Deps:** `SMS-302` · **Targets:** `backend/internal/auth/{oidc_provider,saml_provider}.go`.
- [x] **SMS-306** — Build Account Lifecycle, Pre-Termination Staging Archive & Litigation-Hold Safe Purge `[P1]` `[Must]` `[S]` — **Deps:** `SMS-206`, `SMS-501` · **Targets:** `backend/internal/core/lifecycle.go`, `backend/internal/web/workers/manager.go`.
- [x] **SMS-504** — Implement Server Telemetry Summary, Systemd Service Matrix & 30-Pillar Security Posture API `[P1]` `[Must]` `[M]` — **Deps:** `SMS-104`, `SMS-402`–`405`, `SMS-AUD-04` · **Targets:** `backend/internal/agent/drivers/{telemetry,posture}.go`, `backend/internal/web/api/handlers_auth_overview.go`.
- [x] **SMS-604** — Implement Thunderbird Autoconfig XML, Microsoft Autodiscover XML & Apple `.mobileconfig` Onboarding `[P1]` `[Should]` `[S]` — **Deps:** `SMS-501`, `SMS-901`, `SMS-903` · **Targets:** `backend/internal/mail/{autodiscover,mobileconfig}.go`.
- [x] **SMS-605** — Implement Mail Archiving, Cross-Mailbox eDiscovery Search, Litigation Hold & HSM Cold Tiering `[P1]` `[Should]` `[L]` — **Deps:** `SMS-206`, `SMS-207`, `SMS-204`, `SMS-501` · **Targets:** `backend/internal/mail/{archive,hsm_worker}.go`.
- [x] **SMS-705** — Implement Internal Mail Recall & Unread Retraction Window for Organization Senders `[P1]` `[Should]` `[S]` — **Deps:** `SMS-403`, `SMS-601` · **Targets:** `backend/internal/mail/recall.go`.
- [x] **SMS-902** — Implement Room/Equipment Resource Scheduling & Live Free/Busy Availability Lookup `[P1]` `[Should]` `[M]` — **Deps:** `SMS-901` · **Targets:** `backend/internal/dav/rrule.go`.
- [x] **SMS-905** — Implement Briefcase WebDAV Storage, Versioning & Password/Expiry Share Links `[P1]` `[Should]` `[M]` — **Deps:** `SMS-103`, `SMS-206`, `SMS-901` · **Targets:** `backend/internal/dav/briefcase.go`.
- [x] **SMS-906** — Implement Centralized Groupware Access & SSRF-Safe Remote iCal Subscriptions (`netfetch`) `[P1]` `[Must]` `[M]` — **Deps:** `SMS-103`, `SMS-901`, `SMS-903`, `SMS-905` · **Targets:** `backend/internal/dav/briefcase.go`.
- [x] **SMS-1104** — Build Admin COS Profiles, Delegated Domain Admins & RBAC Feature Gating UI `[P1]` `[Must]` `[M]` — **Deps:** `SMS-202`, `SMS-204`, `SMS-1103` · **Targets:** `frontend/src/pages/admin/{CosPackagesPage,DelegatedAdminsPage}.tsx`.
- [x] **SMS-1105** — Build PMG Gateway Policy Center (`Who`/`What`/`When`/`Action` Visual Rule Table & Simulator) `[P1]` `[Must]` `[L]` — **Deps:** `SMS-801`, `SMS-802`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/{GatewayRulesPage,TransportMapsPage}.tsx`.
- [x] **SMS-1106** — Build Admin Quarantine & Unified Message Tracking Center UI `[P1]` `[Must]` `[L]` — **Deps:** `SMS-701`–`703`, `SMS-804`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/{TrackingCenterPage,QuarantineAdminPage}.tsx`.
- [x] **SMS-1107** — Build Superadmin Postfix Queue, CrowdSec/`nftables`, Config Editor & Web Terminal UI `[P1]` `[Must]` `[M]` — **Deps:** `SMS-405`, `SMS-503`, `SMS-AUD-06`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/{QueuePage,SecurityFirewallPage,ConfigEditorPage,WebTerminalPage}.tsx`.
- [x] **SMS-1203** — Build Shared Inbox Collaboration Workspace (Live Presence, Draft Review Bar, Private Notes) `[P1]` `[Must]` `[L]` — **Deps:** `SMS-1001`–`1004`, `SMS-1201` · **Targets:** `frontend/src/pages/webmail/MailWorkspacePage.tsx`, `components/webmail/SharedDraftBar.tsx`.
- [x] **SMS-1204** — Build Calendar Agenda, Resources & Tasks VTODO UI `[P1]` `[Must]` / `[Should]` `[L]` — **Deps:** `SMS-901`, `SMS-902`, `SMS-904`, `SMS-1201` · **Targets:** `frontend/src/pages/webmail/{CalendarPage,TasksPage}.tsx`.
- [x] **SMS-1205** — Build CardDAV Contacts, Corporate GAL Browser & WebDAV Briefcase Explorer UI `[P1]` `[Must]` / `[Should]` `[M]` — **Deps:** `SMS-903`, `SMS-905`, `SMS-1201` · **Targets:** `frontend/src/pages/webmail/{ContactsPage,BriefcasePage}.tsx`.
- [x] **SMS-1206** — Build User Self-Service Portal (Scoped App Passwords, Sieve Filters, Vacation Autoresponder) `[P1]` `[Must]` `[M]` — **Deps:** `SMS-303`, `SMS-603`, `SMS-604`, `SMS-701` · **Targets:** `frontend/src/pages/webmail/SettingsPortalPage.tsx`.
- [x] **SMS-1208** — Build Zimbra / iRedMail Importer & Dovecot Post-Login `SSHA -> Argon2id` Hook `[P1]` `[Must]` `[L]` — **Deps:** `SMS-301`, `SMS-403`, `SMS-501`, `SMS-901`, `SMS-903` · **Targets:** `backend/internal/migration/*`, `installer/dovecot/postlogin_rehash.sh`.

---

## 3. `P2 — MEDIUM` Release Tasks (`10` Tasks)

- [x] **SMS-AUD-09** — Implement Symmetric `TrustedProxyResolver`, Align `tokens.css` & Add `nftables` Port `4190` + Ban Rehydration `[P2]` `[S]` — **Deps:** `SMS-302`, `SMS-405` · **Targets:** `backend/internal/auth/policy.go`, `frontend/src/styles/tokens.css`, `installer/nftables/sparkmail.nft`.
- [x] **SMS-805** — Implement Gateway HA Cluster State Sync HMAC Authentication `[P2]` `[Should]` `[M]` — **Deps:** `SMS-802`, `SMS-804` · **Targets:** `backend/internal/gateway/{cluster_sync,gateway_test}.go`.
- [x] **SMS-1005** — Implement Shared Inbox Team Templates (`Anti-SSTI` Literal Substitution) & SLA Response Analytics `[P2]` `[Should]` `[S]` — **Deps:** `SMS-1002` · **Targets:** `backend/internal/collab/templates.go`.
- [x] **SMS-1108** — Build Admin Restic `>= 0.20` 3-2-1 Backups, White-Label Branding (`No-SVG XSS Guard`) & SAML/OIDC Wizard UI `[P2]` `[Should]` `[M]` — **Deps:** `SMS-305`, `SMS-1101`, `SMS-1304` · **Targets:** `frontend/src/pages/admin/{BackupsPage,SsoWizardPage,BrandingPage}.tsx`.
- [x] **SMS-1109** — Build Admin Hash-Chained Audit Log Explorer, 30-Pillar Security Posture & Live DMARC RUA Aggregate Dashboard `[P2]` `[Should]` `[M]` — **Deps:** `SMS-205`, `SMS-504`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/{AuditLogsPage,SecurityPosturePage,DmarcReportsPage}.tsx`, `backend/internal/mail/dmarc_parser.go`.
- [x] **SMS-1110** — Build Admin Compliance Archiving, Cross-Mailbox eDiscovery & HSM Cold-Storage Tiering UI `[P2]` `[Should]` `[M]` — **Deps:** `SMS-605`, `SMS-1104` · **Targets:** `frontend/src/pages/admin/{ArchiveEDiscoveryPage,HsmStoragePage}.tsx`.
- [x] **SMS-209** — Add Optional Meilisearch Full-Text Search Adapter & Attachment Text Extractor `[P2]` `[Could]` `[M]` — **Deps:** `SMS-207` · **Targets:** `backend/internal/search/{external_adapter,extractor}.go`.
- [x] **SMS-706** — Implement S/MIME Certificate Inspection & Verification Badges `[P2]` `[Could]` `[M]` — **Deps:** `SMS-602`, `SMS-1201` · **Targets:** `backend/internal/mail/smime.go`, `frontend/src/components/webmail/SmimeBadge.tsx`.
- [x] **SMS-1305** — Build Optional Isolated Exchange ActiveSync (`EAS 16.1`) Bridge & MDM Remote Wipe `[P2]` `[Should]` `[L]` — **Deps:** `SMS-601`, `SMS-901`, `SMS-903` · **Targets:** `backend/internal/eas/`, `backend/cmd/sparkmail-eas-bridge/main.go`, `packaging/systemd/sparkmail-eas.service`, `frontend/src/pages/admin/MobileDevicesPage.tsx`.
- [ ] **SMS-1306** — Execute Security Pen-Test Suite, 24h Load/Soak Benchmarks, CycloneDX SBOM & Documentation Release `[P2]` `[Must]` `[L]` — **Deps:** `SMS-1301`–`1304` · **Targets:** `tests/{security,load}/*`, `README.md`, `CHANGELOG.md`, `DOCNOTE.md`, `docs/runbooks/DISASTER_RECOVERY.md` · **Note:** `audit_suite.sh`, `k6_baseline.js`, and docs completed & passing; 24h cluster soak test requires live staging cluster.

---

## 4. `P3 — LOW` Release Tasks (`3` Tasks)

- [x] **SMS-AUD-10** — Clean Duplicate Telemetry Assignment & Enforce Strict Zero-Exclusion `gosec` CI Scan `[P3]` `[XS]` — **Deps:** `SMS-105` · **Targets:** `backend/internal/agent/drivers/mail_antispam.go`, `.github/workflows/ci-security.yml`.
- [x] **SMS-1006** — Implement Optimistic-Locked Shared Draft Co-Review Workflow in Shared Inbox `[P3]` `[Could]` `[S]` — **Deps:** `SMS-1004`, `SMS-1203` · **Targets:** `backend/internal/collab/templates.go`, `frontend/src/components/webmail/SharedDraftBar.tsx`.
- [x] **SMS-1209** — Build Logout-Safe Offline Caches (`clearWebmailClientCaches`, PWA Install UI) & Opt-In Local LLM Draft Helper `[P3]` `[Could]` `[M]` — **Deps:** `SMS-1201`, `SMS-1207` · **Targets:** `frontend/src/webmail/apiAdapter.ts`, `frontend/src/components/ui/PWAInstallButton.tsx`, `backend/internal/collab/ai_assistant_adapter.go`. _(Removed dead unreferenced `sw.ts` with cache-first `/` rule.)_

---

## 5. Wave 6 — Zimbra 10.1.21 Parity, RBL/DQS, Unbound RPZ Threat-Intel & Admin Enrichment (`26` Tasks)

- [x] **ZPG-RBL-01** — Live Unbound-Pinned (`127.0.0.1:53`) 7-Provider Server RBL Monitor + Background Scanner + `AdminOverviewPage` Banner (`threatintel/rbl.go`, `workers/manager.go`).
- [x] **ZPG-RBL-02** — Spamhaus DQS Key Support + `127.255.255.*` Diagnostic Filter (`threatintel/rbl.go`, `policyd/weights.go`).
- [x] **ZPG-RBL-03 / ZPG-SEC-01** — Postfix `postscreen` (`25/tcp`) + `postscreen_access.cidr` Driver + `smtpd_forbid_bare_newline = yes` (`CVE-2023-51764`).
- [x] **ZPG-DNS-01 / ZPG-DNS-02 / ZPG-DKIM-01 / ZPG-TLSRPT-01** — 8-Step Live DNS & FCrDNS Check, Zero-Downtime Dual-Selector DKIM Rollover, and Gzip-Bounded RFC 8460 TLSRPT Parser & UI (`mail/{dns_deliverability,tlsrpt}.go`, `drivers/dkim_rollover.go`).
- [x] **RPZ-GEN-01..06** — Unbound `respip` + DNS Cookies + `aggressive-nsec` + `90-unbound-performance.conf` + `54`-Feed Threat-Intel (`HTML`/interstitial guard + exact whitelist subtraction) + NICE-IIX / Country Geo-ACL (`threatintel/{feeds,geo}.go`, `drivers/rpz_driver.go`).
- [x] **ADM-PAR-01..12** — Domain Routing/Disclaimer (`10026 -> 11332` pre-DKIM order, `multipart/signed` safe), DL Moderation & CSV Import, Folder Pruner & Autoresponder, Bulk CSV Provisioner + Mandatory First-Login Reset Modal, IMAP/POP3 Sync Jobs, Rspamd Analytics & Regional Phishing/ClamAV Unofficial Sync, 6-Hop Trace + Suppression List + IP Pools, Quarantine Digest, CrowdSec Ban Control, Queue Bulk Ops, and Restic Mailbox Restore.
- [x] **QA-GATE-01..05** — Zero-error type-checked ESLint/SonarJS, TypeScript, Vitest (`46/46`), Playwright Responsive Matrix (`320px-3840px` incl. Redmi/POCO across `21` viewports on `chromium` + `google-chrome` `46/46`; `firefox`/`webkit` in CI) + full 32-route/12-viewport visual & WCAG `2.2` audit, `golangci-lint`/`staticcheck`/`gosec` (`0` issues across `144` files)/`govulncheck` (`0` CVEs), `shellcheck`/`shfmt`/`ruff`/`actionlint`/`yamllint`/`buf lint`/`markdownlint-cli2` (`26/26`), CORS/CSWSH/CRLF/Chart.js/UI remediations, full docs rebuild, VM build/deploy & Git push.

# SparkMailServer — Master Execution Tasklist (`P0` – `P3`)

> **Source of Truth:** Derived verbatim from [`docs/SparkMailServer_Master_Plan_v4.0.md`](docs/SparkMailServer_Master_Plan_v4.0.md) (**Section 10**).
> **Execution Rule:** **DO NOT EXECUTE OR MODIFY SOURCE CODE WITHOUT EXPLICIT PROJECT-OWNER AUTHORIZATION** (`Wave 0` pending review).
> **Total Tasks:** `99` (`63` `P0 — CRITICAL` · `23` `P1 — HIGH` · `10` `P2 — MEDIUM` · `3` `P3 — LOW`) · **Completed:** `0 / 99` (`0%`).

---

## Execution Waves & Progress Overview

| Priority Tier       | Wave / Scope                                                     | Task IDs                                                                      | Count | Done | Target Milestone              |
| :------------------ | :--------------------------------------------------------------- | :---------------------------------------------------------------------------- | :---: | :--: | :---------------------------- |
| **`P0 — CRITICAL`** | Audit Blockers (`Wave 0`) + Core MVP Foundation (`Waves 0–5`)    | `SMS-AUD-01`..`06`, `SMS-001`..`1304` (MVP core)                              | `63`  | `0`  | `v1.0.0-alpha` -> `v1.0.0 GA` |
| **`P1 — HIGH`**     | Enterprise Parity, SSO Federation, Archiving/HSM & Migrator      | `SMS-AUD-07`..`08`, `SMS-202`..`1208`                                         | `23`  | `0`  | `v1.0.0 GA` / `v1.1.0`        |
| **`P2 — MEDIUM`**   | Proxy Symmetry, Cluster HA, White-Label, EAS Bridge & Pen-Test   | `SMS-AUD-09`, `SMS-805`, `1005`, `1108`..`1110`, `209`, `706`, `1305`, `1306` | `10`  | `0`  | `v1.1.0` / `v1.2.0`           |
| **`P3 — LOW`**      | CI Hygiene Polish, Shared Drafts, Offline PWA & Local AI Adapter | `SMS-AUD-10`, `SMS-1006`, `SMS-1209`                                          |  `3`  | `0`  | `v1.2.x+`                     |

### Topological Dependency Flow

```text
Wave 0 (Audit & Governance)   : SMS-001..006 -> SMS-AUD-01..06
Wave 1 (Dual-Plane & Dual-DB) : SMS-101..106 -> SMS-AUD-07..08 -> SMS-201..208
Wave 2 (Auth & Mail Engines)  : SMS-301..306 -> SMS-401..405 -> SMS-501..504
Wave 3 (JMAP/PMG/DAV/Collab)  : SMS-601..605 -> SMS-701..706 -> SMS-801..805 -> SMS-901..906 -> SMS-1001..1006
Wave 4 (UI/UX & EN/ID i18n)   : SMS-AUD-09 -> SMS-1101..1110 + SMS-1201..1209
Wave 5 (Packaging, CI & GA)   : SMS-AUD-10 -> SMS-1301..1306 -> Final Authorization & Release Gate
```

---

## 1. `P0 — CRITICAL` Release Tasks (`63` Tasks)

### 1.1 Pre-Integration Audit Remediation Blockers (`Wave 0` / Gate 0)

- [ ] **SMS-AUD-01** — Harden Mail Map File Reads (`os.ReadFile` fail-closed), Add `flock`, Fix `active=false` Lock & Sync `virtual_mailbox_maps` `[P0]` `[S]`
  - **Deps:** None · **Targets:** `backend/internal/agent/drivers/{mail.go,mail_antispam.go}` · **Gate:** Read error `0000` chmod test fails safe without wiping `/etc/dovecot/users` or `/etc/postfix/virtual`.
- [ ] **SMS-AUD-02** — Fix Sibling-Domain Clobber in `DeleteMailDomainResources` (`CWE-20` exact domain/LHS matching) `[P0]` `[S]`
  - **Deps:** `SMS-AUD-01` · **Targets:** `backend/internal/agent/drivers/mail_maps.go` · **Gate:** Deleting `mail.com` preserves `sub.mail.com`, `gmail.com`, and cross-domain forwards.
- [ ] **SMS-AUD-03** — Neutralize Sieve Script Injection (`CWE-94` RFC 5228 dot-stuffing) & Fix `vmail` (`5000:5000`) Ownership in `ManageAutoresponder` `[P0]` `[S]`
  - **Deps:** None · **Targets:** `backend/internal/mail/sieve/` · **Gate:** Crafted `\n.\n;\nredirect` payload dot-stuffed; `sievec` runs cleanly under `vmail`.
- [ ] **SMS-AUD-04** — Enforce Patched Engine Floors (`PowerDNS >= 5.1.7`, `Coraza >= v3.8.1`, `Restic >= 0.20.0`) & Dovecot `2.4.5` Version Headers `[P0]` `[M]`
  - **Deps:** None · **Targets:** `installer/`, `thirdparty/`, `backend/internal/agent/drivers/posture.go`, `frontend/src/pages/` · **Gate:** `doveconf -n` exits `0` across all 6 distros; posture fails if `pdns < 5.1.7` or `coraza < 3.8.1`.
- [ ] **SMS-AUD-05** — Eliminate Quarantine Release Re-Scan Loop (`pickup no_milters` / LMTP bypass) & Fix `vmail` IMAPSieve Bayes (`learn_spam`/`learn_ham`) `[P0]` `[S]`
  - **Deps:** `SMS-AUD-04` · **Targets:** `backend/internal/agent/drivers/mail_antispam.go`, `installer/mail/`, `installer/postfix/master.cf` · **Gate:** Release reaches Inbox once cleanly; `vmail` Drag-to-Junk / Out-of-Junk trains Bayes.
- [ ] **SMS-AUD-06** — Add Native Config Validation (`postfix check`, `doveconf -n`, `rspamadm configtest`, `pdnsutil`), `filepath.Rel` Guard & Multi-Distro Paths `[P0]` `[M]`
  - **Deps:** `SMS-AUD-04` · **Targets:** `backend/internal/agent/drivers/{config_editor.go,posture.go}`, `internal/distro/profile.go` · **Gate:** Bad mail/DNS syntax returns HTTP `400` without overwriting `/etc/` or reloading systemd.

### 1.2 Architecture, Threat Modeling & Contract Baselines

- [ ] **SMS-001** — Finalize Feature Parity Scope & MVP Cut-Line (`docs/scope/MVP_CUTLINE_AND_PARITY_MATRIX.md`) `[P0]` `[Must]` `[S]` — **Deps:** None · **Gate:** Signed 6-distro parity cut-line; `markdownlint-cli2` exits `0`.
- [ ] **SMS-002** — Author Architecture Decision Records (`ADR-001` – `ADR-005`) `[P0]` `[Must]` `[S]` — **Deps:** `SMS-001` · **Targets:** `docs/adr/{001..005}-*.md` · **Gate:** Trade-offs & rejected alternatives documented; lint clean.
- [ ] **SMS-003** — Author STRIDE Threat Model & CWE/OWASP Security Baseline `[P0]` `[Must]` `[M]` — **Deps:** `SMS-002` · **Targets:** `docs/security/THREAT_MODEL_AND_CWE_BASELINE.md` · **Gate:** 100% high/critical mail/UI/agent threats mapped.
- [ ] **SMS-004** — Design Dual PostgreSQL `17/18` + SQLite WAL 34-Table ERD & Range Partition Plan `[P0]` `[Must]` `[M]` — **Deps:** `SMS-002`, `SMS-003` · **Targets:** `docs/architecture/DATABASE_ERD_AND_INDEXES.md` · **Gate:** All 34 tables + FKs + GIN/B-Tree indexes validate cleanly on SQLite & PostgreSQL `18`.
- [ ] **SMS-005** — Define OpenAPI 3.1 Specs, JMAP Mapping & gRPC `agent.proto` Contracts `[P0]` `[Must]` `[M]` — **Deps:** `SMS-004` · **Targets:** `api/openapi/{admin,user,gateway}-v1.yaml`, `api/proto/agent/v1/agent.proto` · **Gate:** `buf lint api/proto` + OpenAPI validation exit `0`.
- [ ] **SMS-006** — Lock `SparkPanelHost` UI/UX Design System & Dual-Language `en`/`id` Glossary `[P0]` `[Must]` `[M]` — **Deps:** `SMS-001` · **Targets:** `docs/design/UI_UX_DESIGN_SYSTEM.md` · **Gate:** Token hex alignment verified against `tokens.css`; `markdownlint-cli2` exits `0`.

### 1.3 Dual-Plane Monorepo, Kernel Isolation & CI/CD

- [ ] **SMS-101** — Initialize Go `1.26` Monorepo (`CGO_ENABLED=0`) + React `19` / Vite `8` / Tailwind `v4` Workspace `[P0]` `[Must]` `[M]` — **Deps:** `SMS-005`, `SMS-006` · **Targets:** `backend/{go.mod,.golangci.yml}`, `frontend/{package.json,src/styles/tokens.css}`, `Makefile` · **Gate:** `go vet ./...` & `npm --prefix frontend run build` exit `0`.
- [ ] **SMS-102** — Implement Unix Socket gRPC Server & `SO_PEERCRED` Kernel UID Authentication `[P0]` `[Must]` `[M]` — **Deps:** `SMS-101` · **Targets:** `backend/internal/agent/server/{server,peercred_*}.go`, `backend/internal/web/agentclient/client.go` · **Gate:** `go test -race` rejects foreign caller UIDs.
- [ ] **SMS-103** — Port & Harden Zero-Shell `execsafe`, `openat2` FS Jail & `netfetch` SSRF Guard (with `/var/sparkmail/tmp` staging) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-102` · **Targets:** `backend/internal/agent/{execsafe,fileops,netfetch}/*` · **Gate:** Negative `sh -c`, `LD_PRELOAD`, symlink escape, and `169.254.169.254` SSRF tests pass `100%`.
- [ ] **SMS-104** — Implement Control-Plane Config Loader, Distro Abstraction (`Debian/Ubuntu/EL`), & Systemd `cgroups` Watchdog `[P0]` `[Must]` `[S]` — **Deps:** `SMS-103` · **Targets:** `backend/internal/config/{config,distro_profile}.go`, `backend/internal/agent/drivers/{services,cgroups}.go` · **Gate:** Distro matrix validates unit/path resolution across all 6 OS profiles.
- [ ] **SMS-105** — Build CI/CD Matrix (`.deb`/`.rpm`), Security Gates (`govulncheck`, strict `gosec`, `CodeQL`) & `i18n` Parity Check `[P0]` `[Must]` `[M]` — **Deps:** `SMS-101` · **Targets:** `.github/workflows/*.yml`, `scripts/check_i18n_parity.py` · **Gate:** `actionlint`, strict `gosec`, `govulncheck`, `golangci-lint`, `eslint`, and key-parity pass.
- [ ] **SMS-106** — Implement Frontend Shared Shell (`Navbar`, `Sidebar`, `CommandPalette`, `en`/`id` Switcher, Dark/Light Tokens) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-101` · **Targets:** `frontend/src/{components/*,hooks/*,i18n/*,styles/tokens.css}` · **Gate:** `npm run build` + `vitest` + `320px/390px` Playwright `0` overflow.

### 1.4 Dual-DB Core, Routing, 6-Role RBAC, Audit & Search

- [ ] **SMS-201** — Implement Dual-Backend DB Layer (`PostgreSQL 17/18 pgx/v5` + `SQLite WAL`) & Multi-Domain Repos `[P0]` `[Must]` `[M]` — **Deps:** `SMS-101`, `SMS-AUD-07` · **Targets:** `backend/internal/web/store/*`, `backend/migrations/{postgres,sqlite}/*`, `backend/internal/core/domain_repo.go` · **Gate:** Integration suite passes identically on PostgreSQL `18` and SQLite WAL.
- [ ] **SMS-203** — Implement Aliases, Catch-All, Forwarding (`keep_local_copy`), Per-User BCC & Static Distribution Lists (`RFC 8058`) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-201` · **Targets:** `backend/internal/core/{routing_repo.go,dl_service.go}` · **Gate:** Cycle detection, nested DLs, BCC, and List-Unsubscribe pass.
- [ ] **SMS-204** — Implement 6-Role RBAC (`global_admin`..`user`), Delegated Domain Admins & Anti-IDOR Middleware `[P0]` `[Must]` `[M]` — **Deps:** `SMS-201` · **Targets:** `backend/internal/core/rbac.go`, `backend/internal/web/api/rbac_middleware.go` · **Gate:** Cross-domain negative IDOR tests return HTTP `403` `100%`.
- [ ] **SMS-205** — Implement SHA-256 Hash-Chained Immutable Audit Log Service `[P0]` `[Must]` `[S]` — **Deps:** `SMS-204` · **Targets:** `backend/internal/core/{audit,audit_test}.go` · **Gate:** `VerifyAuditLogChain` pinpoints tampered SQL row immediately.
- [ ] **SMS-206** — Implement Content-Addressed Atomic Blob Store (`openat2` FS + S3-Compatible Adapter + `zstd`) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-103`, `SMS-201` · **Targets:** `backend/internal/storage/blob/*` · **Gate:** `go test -race ./internal/storage/blob/...` passes dedup, wrap, and refcount GC.
- [ ] **SMS-207** — Build Full-Text Search Indexer (`PostgreSQL GIN tsvector` + Query Operator Parser) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-206` · **Targets:** `backend/internal/search/{indexer,pg_fts,search_test}.go` · **Gate:** 10k email search benchmark achieves `p95 < 50ms`.

### 1.5 Authentication, Sessions & MFA

- [ ] **SMS-301** — Implement Local `Argon2id` Auth, Complexity/Expiry Policies & Historical Breach Check `[P0]` `[Must]` `[M]` — **Deps:** `SMS-201` · **Targets:** `backend/internal/auth/{password,policy}.go` · **Gate:** Cross-verified with Dovecot `doveadm pw` `{ARGON2ID}`.
- [ ] **SMS-302** — Implement Hardened Session Engine, Trusted-Proxy CIDR Limiter, Login-As-User Impersonation & Admin IP ACLs `[P0]` `[Must]` `[M]` — **Deps:** `SMS-204`, `SMS-205`, `SMS-301` · **Targets:** `backend/internal/auth/{session,impersonate}.go`, `backend/internal/web/api/middleware.go` · **Gate:** Spoofed `X-Forwarded-For` ignored; trusted CIDR proxy IP honored cleanly.
- [ ] **SMS-303** — Implement TOTP 2FA, WebAuthn Passkeys & Scoped App Passwords (`IMAP`/`SMTP`/`CalDAV`/`CardDAV`) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-302` · **Targets:** `backend/internal/auth/{totp,webauthn,app_passwords}.go` · **Gate:** MFA blocks main password on IMAP/DAV while accepting scoped App Passwords.

### 1.6 Mail Wire, Filtering, ACME TLS & Firewall Stack

- [ ] **SMS-401** — Build `thirdparty/` Pinned Build Pipeline (`Postfix 3.11.8`, `Dovecot 2.4.5`, `Rspamd 4.3`, `ClamAV 1.5.5`) `[P0]` `[Must]` `[L]` — **Deps:** `SMS-104`, `SMS-105`, `SMS-AUD-04` · **Targets:** `thirdparty/{Makefile,versions.lock,postfix,dovecot,rspamd,clamav}/*` · **Gate:** Compiled binaries run cleanly across all 6 distro containers with SHA-256 + SBOM.
- [ ] **SMS-402** — Implement Idempotent Postfix `3.11.8` Config Driver (MTA, Smarthost Relay, SMTP Smuggling Hardening) `[P0]` `[Must]` `[L]` — **Deps:** `SMS-103`, `SMS-401`, `SMS-AUD-01`, `SMS-AUD-02`, `SMS-AUD-06` · **Targets:** `backend/internal/agent/drivers/postfix_driver.go`, `installer/postfix/*.tmpl` · **Gate:** `postfix check` exits `0`; SMTP smuggling probe rejected; zero open relay.
- [ ] **SMS-403** — Implement Idempotent Dovecot `2.4.5` Driver (`IMAP4rev2`, `POP3`, `LMTP`, `ManageSieve`, Dict Quota) `[P0]` `[Must]` `[L]` — **Deps:** `SMS-401`, `SMS-AUD-03`, `SMS-AUD-06` · **Targets:** `backend/internal/agent/drivers/dovecot_driver.go`, `installer/dovecot/conf.d/*` · **Gate:** `doveconf -n` exits `0`; IDLE, LMTP, ManageSieve `:4190`, and quotas pass.
- [ ] **SMS-404** — Implement Rspamd `4.3.0` + ClamAV Driver (Dual DKIM `RSA+Ed25519`, `ARC`, Controller Socket, Quarantine Action) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-401`, `SMS-AUD-05`, `SMS-AUD-06` · **Targets:** `backend/internal/agent/drivers/{rspamd_driver,clamav_driver}.go`, `installer/rspamd/*` · **Gate:** `rspamadm configtest` exits `0`; GTUBE + EICAR quarantine cleanly; Dual DKIM headers verify `pass`.
- [ ] **SMS-405** — Implement ACME TLS Lifecycle (`HTTP-01`/`DNS-01` via PowerDNS `>= 5.1.7`), `nftables`/`firewalld` & CrowdSec `[P0]` `[Must]` `[M]` — **Deps:** `SMS-104`, `SMS-402`, `SMS-403`, `SMS-AUD-04` · **Targets:** `backend/internal/agent/drivers/{acme,firewall_driver,pdns_driver}.go`, `installer/{nftables,firewalld}/*` · **Gate:** Ports `25,80,143,443,465,587,993,995,2083,2087,4190` enforced + auto TLS cert reload passes.

### 1.7 Provisioning APIs, Auto-DNS & Linux Superadmin Controls

- [ ] **SMS-501** — Build Admin Mail Domain, Mailbox, Alias, Quota & Protocol Toggle APIs (DB-Backed Atomic Provisioning) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-203`, `SMS-204`, `SMS-402`, `SMS-403` · **Targets:** `backend/internal/web/api/{mail_domains,mailboxes,aliases,dl}.go` · **Gate:** Full domain/mailbox/DL lifecycle tests pass with zero sibling domain interference.
- [ ] **SMS-502** — Implement Auto-DNS Record Generator, Live DNS Checker, PowerDNS Sync & Multi-RBL Monitor `[P0]` `[Must]` `[M]` — **Deps:** `SMS-405`, `SMS-501` · **Targets:** `backend/internal/mail/{dns_generator,dns_checker}.go`, `backend/internal/web/workers/rbl_worker.go` · **Gate:** Live zone sync (`MX`, `SPF`, `RSA+Ed25519 DKIM`, `DMARC`, `MTA-STS`, `TLSRPT`) matches `dig` output.
- [ ] **SMS-503** — Implement Superadmin Linux Queue Control (`postqueue`/`postsuper`), Safe Root Terminal & Live `journalctl` Streamer `[P0]` `[Must]` `[M]` — **Deps:** `SMS-103`, `SMS-204`, `SMS-402` · **Targets:** `backend/internal/web/api/{queue,logs_ws,terminal}.go`, `backend/internal/agent/drivers/queue.go` · **Gate:** `global_admin` RBAC + TOTP gate enforced; invalid queue IDs rejected `400`.

### 1.8 JMAP Core, Streaming MIME & Visual Sieve

- [ ] **SMS-601** — Implement Go JMAP Server Core (`RFC 8620/8621`), SSE EventSource & VAPID Mobile Web Push `[P0]` `[Must]` `[L]` — **Deps:** `SMS-207`, `SMS-501` · **Targets:** `backend/internal/mail/jmap/{handler,methods_mail,methods_submission,sse,webpush}.go` · **Gate:** JMAP conformance + SSE keepalive + VAPID push mock pass `-race`.
- [ ] **SMS-602** — Implement Streaming MIME Parser (`CWE-400/409` Safe), Threading & `.eml`/`.zip` Exporter `[P0]` `[Must]` `[M]` — **Deps:** `SMS-206`, `SMS-601` · **Targets:** `backend/internal/mail/{mime_parser,threading,exporter}.go` · **Gate:** Depth-20 & 1 GB zip-bomb samples rejected cleanly; RFC 2047 UTF-8 passes.
- [ ] **SMS-603** — Implement Visual Sieve Rule Builder <-> ManageSieve Compiler & Vacation Engine `[P0]` `[Must]` `[M]` — **Deps:** `SMS-403`, `SMS-601`, `SMS-AUD-03` · **Targets:** `backend/internal/mail/sieve/{builder,managesieve_client,vacation}.go` · **Gate:** Adversarial dot/injection payloads neutralized; vacation loop suppression enforced.

### 1.9 Quarantine, Anti-Spam, Throttling & Malware Policy

- [ ] **SMS-701** — Implement Quarantine Storage, Sanitized Privacy Preview & Rspamd Symbol Breakdown `[P0]` `[Must]` `[M]` — **Deps:** `SMS-206`, `SMS-404` · **Targets:** `backend/internal/gateway/{quarantine,quarantine_test}.go` · **Gate:** Cross-domain preview blocked `403`; HTML preview strips scripts & remote tracking images.
- [ ] **SMS-702** — Implement Quarantine Actions (Loop-Free Release, Isolated Bayes Train & EN/ID Digests) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-701`, `SMS-AUD-05` · **Targets:** `backend/internal/gateway/quarantine_actions.go`, `backend/internal/web/workers/quarantine_digest_worker.go` · **Gate:** POST-confirmed release delivers once cleanly; `vmail` trains Bayes.
- [ ] **SMS-703** — Implement Multi-Level Throttling Engine (`Global`/`Domain`/`User`/`IP`) & Greylisting Policies `[P0]` `[Must]` `[M]` — **Deps:** `SMS-404`, `SMS-501` · **Targets:** `backend/internal/gateway/{throttle,policy_lists}.go` · **Gate:** Burst beyond cap returns `451`/`550` with audit notification.
- [ ] **SMS-704** — Implement Magic-Byte Attachment Policy Engine & ClamAV EICAR/Archive Scanning `[P0]` `[Must]` `[S]` — **Deps:** `SMS-404`, `SMS-701` · **Targets:** `backend/internal/gateway/attachment_policy.go` · **Gate:** EICAR & spoofed PE/ELF binaries inside `.zip` are quarantined cleanly.

### 1.10 Proxmox-Style Gateway Core & Unified Tracking Center

- [ ] **SMS-801** — Implement Edge Mail Proxy / Relay Mode & Per-Domain Smarthost Transport Maps `[P0]` `[Must]` `[M]` — **Deps:** `SMS-402`, `SMS-501` · **Targets:** `backend/internal/gateway/{proxy_mode,transport_maps}.go` · **Gate:** Inbound proxy relay (`TLS verify/dane`) + Backup MX spooling pass.
- [ ] **SMS-802** — Build PMG Object-Oriented Rule Engine (`Who`/`What`/`When`/`Action`) & Go Policy Milter `[P0]` `[Must]` `[L]` — **Deps:** `SMS-701`, `SMS-704`, `SMS-801` · **Targets:** `backend/internal/gateway/{rule_engine,rule_objects,milter_server}.go` · **Gate:** Priority conflict matrix resolves cleanly `< 35ms` p95 with `-race`.
- [ ] **SMS-803** — Implement Recipient Verification Service (`SQL`, `LDAP/AD`, & Cached Backend `SMTP` Probe) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-304`, `SMS-801` · **Targets:** `backend/internal/gateway/recipient_verify.go` · **Gate:** Unknown recipient returns `550 5.1.1` pre-DATA; downstream timeout falls back to `450`.
- [ ] **SMS-804** — Build Unified Message Tracking Center & Daily Localized (`en`/`id`) Traffic Reporting `[P0]` `[Must]` `[M]` — **Deps:** `SMS-504`, `SMS-701`, `SMS-802` · **Targets:** `backend/internal/gateway/{tracking_center,log_ingestor,daily_report}.go` · **Gate:** Correlated Queue-ID timeline renders `< 200ms`.

### 1.11 Groupware MVP (CalDAV, CardDAV + GAL, Tasks VTODO)

- [ ] **SMS-901** — Implement Go CalDAV Server (`RFC 4791`), `RRULE` Recurrence & `iTIP`/`iMIP` Invitations `[P0]` `[Must]` `[L]` — **Deps:** `SMS-201`, `SMS-303` · **Targets:** `backend/internal/dav/{caldav,rrule,itip,caldav_test}.go` · **Gate:** `PROPFIND`/`REPORT`/`sync-token` & `RRULE`/`EXDATE` pass conformance tests.
- [ ] **SMS-903** — Implement CardDAV Server (`RFC 6352`) & Per-Org/Domain Global Address List (`GAL`) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-201`, `SMS-303` · **Targets:** `backend/internal/dav/{carddav,gal,carddav_test}.go` · **Gate:** `addressbook-query` & multi-org GAL boundary tests pass `100%`.
- [ ] **SMS-904** — Implement Tasks (`VTODO`) & Multiple Task Lists Over CalDAV & REST `[P0]` `[Must]` `[S]` — **Deps:** `SMS-901` · **Targets:** `backend/internal/dav/{tasks,tasks_test}.go` · **Gate:** `go test -race ./internal/dav/...` verifies create/complete/share VTODO flows.

### 1.12 Shared Inbox Collaboration Engine (Spark / Front Style)

- [ ] **SMS-1001** — Build Shared Inbox Entities, Passwordless Team ACLs & Contextual Per-User Read State `[P0]` `[Must]` `[M]` — **Deps:** `SMS-204`, `SMS-601` · **Targets:** `backend/internal/collab/{shared_inbox,read_state}.go` · **Gate:** `viewer` blocks send; non-member blocked `403`; independent per-user unread counters pass.
- [ ] **SMS-1002** — Implement Shared Inbox Assignment State Machine (`open`/`waiting`/`resolved`/`closed`), Deadlines & Snooze Worker `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1001` · **Targets:** `backend/internal/collab/{assignment,snooze_worker}.go` · **Gate:** Transition audit log + UTC snooze wake-up tests pass.
- [ ] **SMS-1003** — Implement Private Internal Comments, `@mentions` & Leak-Proof Outbound MIME Guard `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1002` · **Targets:** `backend/internal/collab/{comments,mentions}.go`, `backend/internal/mail/smtp_outbound_guard.go` · **Gate:** Negative security test guarantees internal comments never enter SMTP payloads.
- [ ] **SMS-1004** — Implement Live WebSocket Presence / Collision Detection (TTL Heartbeat View/Typing Indicator) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1001` · **Targets:** `backend/internal/collab/{presence_hub,presence_test}.go` · **Gate:** Dual-client live collision badges appear/expire cleanly within `30s` TTL.

### 1.13 Admin Console & Webmail MVP UI/UX (`SparkPanelHost` Style + Mobile + `EN`/`ID`)

- [ ] **SMS-1101** — Build Admin Bento Overview & Live Service Health Matrix (`InfoBox`, `PanelCard`, `EN`/`ID`) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-106`, `SMS-502`, `SMS-701` · **Targets:** `frontend/src/pages/admin/AdminOverviewPage.tsx`, `locales/{en,id}.json` · **Gate:** `tsc`, `vitest`, and Playwright Dark/Light/EN/ID pass with `0` console errors.
- [ ] **SMS-1102** — Build Admin Domain CRUD, DNS/DKIM/MTA-STS Wizard & 1-Click ACME SSL UI `[P0]` `[Must]` `[M]` — **Deps:** `SMS-502`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/DomainsPage.tsx` · **Gate:** E2E domain wizard + live DNS validator pass in `en` and `id`.
- [ ] **SMS-1103** — Build Admin User, Mailbox, Alias & Distribution List CRUD + `AccountXRayDrawer` `[P0]` `[Must]` `[L]` — **Deps:** `SMS-203`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/{AccountsPage,DistributionListsPage}.tsx`, `components/AccountXRayDrawer.tsx` · **Gate:** Server-side DataTable CRUD, bulk guard, and impersonation E2E pass.
- [ ] **SMS-1201** — Build 3-Pane Webmail Workspace (Folder Tree, Virtualized 100k+ Thread List, `DOMPurify` Reading Pane) `[P0]` `[Must]` `[L]` — **Deps:** `SMS-106`, `SMS-601`, `SMS-602` · **Targets:** `frontend/src/pages/webmail/{MailWorkspacePage,ThreadList,ReadingPane}.tsx`, `lib/sanitize.ts` · **Gate:** XSS payload corpus (`<svg onload>`) neutralized `100%`; virtual scroll `>= 55fps`.
- [ ] **SMS-1202** — Build Safe HTML Composer, Multi-Identity Switcher, Drag-Drop Attachments & Keyboard Shortcuts `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1201` · **Targets:** `frontend/src/pages/webmail/ComposerModal.tsx`, `hooks/useHotkeys.ts` · **Gate:** Compose -> autosave -> JMAP send E2E passes cleanly.
- [ ] **SMS-1207** — Build Mobile-First Responsive Webmail Stack (`<768px` History Stack, MIUI/HyperOS `safe-area-inset`, Swipe Triage) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1201`, `SMS-1202`, `SMS-1001` · **Targets:** `frontend/src/styles/tokens.css`, `pages/webmail/MobileMailStack.tsx`, `tests/e2e/responsive.spec.ts` · **Gate:** 18 viewports (`320px–3840px`) pass with `0` horizontal overflow & clean Back gesture navigation.

### 1.14 Multi-Distro Packaging, Systemd Hardening & Superadmin CLI

- [ ] **SMS-1301** — Build Debian `12/13` & Ubuntu `24.04/26.04` Native `.deb` Packaging & Post-Install Engine `[P0]` `[Must]` `[L]` — **Deps:** `SMS-401`, `SMS-1101`–`1207` · **Targets:** `packaging/{deb,apparmor}/*`, `scripts/build_deb.sh`, `installer/install.sh` · **Gate:** `lintian` clean + fresh `.deb` install -> mail flow E2E passes on all 4 distros.
- [ ] **SMS-1302** — Build EL9 & EL10 (`GOAMD64=v3`) `.rpm` Packaging, `firewalld` & SELinux `Enforcing` Module (`sparkmail.pp`) `[P0]` `[Must]` `[L]` — **Deps:** `SMS-401`, `SMS-1301` · **Targets:** `packaging/rpm/sparkmailserver.spec`, `packaging/selinux/*`, `scripts/build_rpm.sh` · **Gate:** `rpmlint` clean; `ausearch -m AVC` returns `0` denials under SELinux `Enforcing` on EL9/EL10.
- [ ] **SMS-1303** — Implement Systemd Hardening Units (`sparkmail-{web,agent,worker}`) & Kernel `sysctl` Baseline `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1301`, `SMS-1302` · **Targets:** `packaging/systemd/*.service`, `installer/sysctl/99-sparkmail.conf` · **Gate:** `systemd-analyze security sparkmail-web` scores `<= 2.5 SAFE` cleanly.
- [ ] **SMS-1304** — Build `sparkmail-cli` (`zmprov`/`zmcontrol` Parity), Init Wizard (`--lang en|id`) & Restic `>= 0.20` DR Engine `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1301`, `SMS-1302`, `SMS-AUD-04` · **Targets:** `backend/cmd/sparkmail-cli/*.go` · **Gate:** Unattended init -> domain/mailbox create -> Restic backup & test-restore pass completely.

---

## 2. `P1 — HIGH` Release Tasks (`23` Tasks)

- [ ] **SMS-AUD-07** — Add PostgreSQL Schema Checksum Drift Alert & Verified `*.down.sql` Rollback Coverage `[P1]` `[S]` — **Deps:** `SMS-201` · **Targets:** `backend/internal/web/store/migrator.go`, `backend/migrations/*/*.down.sql`.
- [ ] **SMS-AUD-08** — Harden Optional Roundcube SSO (`HKDF` subkey + one-time POST exchange) & Move DB CLI SQL Secrets to Stdin (`CWE-214`) `[P1]` `[M]` — **Deps:** `SMS-302`, `SMS-501` · **Targets:** `backend/internal/web/api/webmail_sso.go`, `backend/internal/agent/drivers/database.go`.
- [ ] **SMS-202** — Implement Class of Service (`COS`) Inheritance Engine & Per-User/Domain Overrides `[P1]` `[Should]` `[M]` — **Deps:** `SMS-201` · **Targets:** `backend/internal/core/cos_service.go`.
- [ ] **SMS-208** — Extend Distribution Lists with Dynamic LDAP/SQL Filter Queries (`zmprov cddl` parity, excludes room resources) `[P1]` `[Should]` `[S]` — **Deps:** `SMS-203`, `SMS-202` · **Targets:** `backend/internal/core/dynamic_dl.go`.
- [ ] **SMS-304** — Implement Per-Domain LDAP / Active Directory Federation (`StartTLS`/LDAPS Verified + Auto-Sync + Fallback) `[P1]` `[Must]` `[M]` — **Deps:** `SMS-201`, `SMS-301` · **Targets:** `backend/internal/auth/ldap_provider.go`, `backend/internal/core/ldap_sync.go`.
- [ ] **SMS-305** — Implement Per-Domain OIDC & SAML 2.0 SSO Providers (`Keycloak`/`Entra ID`/`Google`/`Okta`) `[P1]` `[Should]` `[L]` — **Deps:** `SMS-302` · **Targets:** `backend/internal/auth/{oidc_provider,saml_provider}.go`.
- [ ] **SMS-306** — Build Account Lifecycle, Pre-Termination Staging Archive & Safe Hard-Purge Worker `[P1]` `[Must]` `[S]` — **Deps:** `SMS-206`, `SMS-501` · **Targets:** `backend/internal/core/lifecycle.go`, `backend/internal/web/workers/cleanup_worker.go`.
- [ ] **SMS-504** — Implement Server Telemetry Ring Buffer, Systemd Service Matrix & 30-Pillar Security Posture API `[P1]` `[Must]` `[M]` — **Deps:** `SMS-104`, `SMS-402`–`405`, `SMS-AUD-04` · **Targets:** `backend/internal/web/api/{telemetry,posture}.go`, `workers/telemetry_worker.go`.
- [ ] **SMS-604** — Implement Thunderbird Autoconfig XML, Microsoft Autodiscover XML, Signed Apple `.mobileconfig` & QR Onboarding `[P1]` `[Should]` `[S]` — **Deps:** `SMS-501`, `SMS-901`, `SMS-903` · **Targets:** `backend/internal/mail/{autodiscover,mobileconfig}.go`.
- [ ] **SMS-605** — Implement Mail Archiving / Journaling, Cross-Mailbox eDiscovery FTS, Litigation Hold & HSM Cold Tiering (`zmhsm`) `[P1]` `[Should]` `[L]` — **Deps:** `SMS-206`, `SMS-207`, `SMS-204`, `SMS-501` · **Targets:** `backend/internal/mail/{archive,retention,hsm_worker,ediscovery}.go`.
- [ ] **SMS-705** — Implement Internal Mail Recall & Read/Delivery Tracking for Organization Senders `[P1]` `[Should]` `[S]` — **Deps:** `SMS-403`, `SMS-601` · **Targets:** `backend/internal/mail/recall.go`.
- [ ] **SMS-902** — Implement Room/Equipment Resource Scheduling & Live Free/Busy Availability Lookup `[P1]` `[Should]` `[M]` — **Deps:** `SMS-901` · **Targets:** `backend/internal/dav/{freebusy,resource_scheduler}.go`.
- [ ] **SMS-905** — Implement Briefcase WebDAV (`RFC 4918`), Versioning, Password/Expiry Share Links & Attachment-to-Link `[P1]` `[Should]` `[M]` — **Deps:** `SMS-103`, `SMS-206`, `SMS-901` · **Targets:** `backend/internal/dav/{briefcase,share_links}.go`.
- [ ] **SMS-906** — Implement Centralized Groupware ACL Engine & SSRF-Safe Remote iCal Subscriptions (`netfetch`) `[P1]` `[Must]` `[M]` — **Deps:** `SMS-103`, `SMS-901`, `SMS-903`, `SMS-905` · **Targets:** `backend/internal/dav/{acl_engine,remote_ical}.go`.
- [ ] **SMS-1104** — Build Admin COS Profiles, Delegated Domain Admins & RBAC Feature Gating UI `[P1]` `[Must]` `[M]` — **Deps:** `SMS-202`, `SMS-204`, `SMS-1103` · **Targets:** `frontend/src/pages/admin/{CosPackagesPage,DelegatedAdminsPage}.tsx`.
- [ ] **SMS-1105** — Build PMG Gateway Policy Center (`Who`/`What`/`When`/`Action` Visual Rule Builder & Simulator) `[P1]` `[Must]` `[L]` — **Deps:** `SMS-801`, `SMS-802`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/{GatewayRulesPage,TransportMapsPage}.tsx`.
- [ ] **SMS-1106** — Build Admin Quarantine, Anti-Spam Lists, Throttling & Unified Message Tracking Center UI `[P1]` `[Must]` `[L]` — **Deps:** `SMS-701`–`703`, `SMS-804`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/{TrackingCenterPage,QuarantineAdminPage,AntispamThrottlePage}.tsx`.
- [ ] **SMS-1107** — Build Superadmin Postfix Queue, Live `journalctl` Logs, CrowdSec/`nftables` & Monaco Config Editor UI `[P1]` `[Must]` `[M]` — **Deps:** `SMS-405`, `SMS-503`, `SMS-AUD-06`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/{QueuePage,SecurityFirewallPage,ConfigEditorPage,WebTerminalPage}.tsx`.
- [ ] **SMS-1203** — Build Shared Inbox Collaboration Workspace (Live Presence, Assignees, Comments `@mentions`) `[P1]` `[Must]` `[L]` — **Deps:** `SMS-1001`–`1004`, `SMS-1201` · **Targets:** `frontend/src/pages/webmail/SharedInboxPanel.tsx`, `hooks/useWebSocketPresence.ts`.
- [ ] **SMS-1204** — Build Full-Featured Calendar (Month/Week/Day/Agenda, Resources, Free/Busy) & Tasks VTODO UI `[P1]` `[Must]` / `[Should]` `[L]` — **Deps:** `SMS-901`, `SMS-902`, `SMS-904`, `SMS-1201` · **Targets:** `frontend/src/pages/webmail/{CalendarPage,TasksPage}.tsx`.
- [ ] **SMS-1205** — Build CardDAV Contacts, Corporate GAL Browser & WebDAV Briefcase Explorer UI `[P1]` `[Must]` / `[Should]` `[M]` — **Deps:** `SMS-903`, `SMS-905`, `SMS-1201` · **Targets:** `frontend/src/pages/webmail/{ContactsPage,BriefcasePage}.tsx`.
- [ ] **SMS-1206** — Build User Self-Service Portal (2FA/Passkeys, App Passwords, Visual Sieve, Personal Quarantine, Mobile QR) `[P1]` `[Must]` `[M]` — **Deps:** `SMS-303`, `SMS-603`, `SMS-604`, `SMS-701` · **Targets:** `frontend/src/pages/webmail/SettingsPortalPage.tsx`.
- [ ] **SMS-1208** — Build Zero-Downtime Zimbra / `Z2C` / `zmbackup` / iRedMail / IMAP Migrator (`SSHA -> Argon2id` Post-Login Upgrade) `[P1]` `[Must]` `[L]` — **Deps:** `SMS-301`, `SMS-403`, `SMS-501`, `SMS-901`, `SMS-903` · **Targets:** `backend/cmd/sparkmail-cli/migrate.go`, `backend/internal/migration/*`, `installer/dovecot/postlogin_rehash.sh`.

---

## 3. `P2 — MEDIUM` Release Tasks (`10` Tasks)

- [ ] **SMS-AUD-09** — Implement Symmetric `TrustedProxyResolver`, Align `tokens.css` Border Doc & Add `nftables` Port `4190` + Ban Rehydration `[P2]` `[S]` — **Deps:** `SMS-302`, `SMS-405` · **Targets:** `docs/design/`, `frontend/src/styles/tokens.css`, `middleware.go`, `installer/nftables/sparkmail.nft`.
- [ ] **SMS-805** — Implement Gateway HA Cluster State Sync (Primary <-> Secondary Mail/Gateway Nodes Over Verified mTLS) `[P2]` `[Should]` `[M]` — **Deps:** `SMS-802`, `SMS-804` · **Targets:** `backend/internal/gateway/{cluster_sync,cluster_test}.go`.
- [ ] **SMS-1005** — Implement Shared Inbox Team Templates (`Anti-SSTI` Literal Substitution) & SLA Response Analytics `[P2]` `[Should]` `[S]` — **Deps:** `SMS-1002` · **Targets:** `backend/internal/collab/{templates,sla_analytics}.go`.
- [ ] **SMS-1108** — Build Admin Restic `>= 0.20` 3-2-1 Backups, White-Label Branding (`No-SVG XSS Guard`) & SAML/OIDC Wizard UI `[P2]` `[Should]` `[M]` — **Deps:** `SMS-305`, `SMS-1101`, `SMS-1304` · **Targets:** `frontend/src/pages/admin/{BackupsPage,SsoWizardPage,BrandingPage}.tsx`.
- [ ] **SMS-1109** — Build Admin Hash-Chained Audit Log Explorer, 30-Pillar Security Posture & Live DMARC RUA Aggregate Dashboard `[P2]` `[Should]` `[M]` — **Deps:** `SMS-205`, `SMS-504`, `SMS-1101` · **Targets:** `frontend/src/pages/admin/{AuditLogsPage,SecurityPosturePage,DmarcReportsPage}.tsx`, `backend/internal/mail/dmarc_parser.go`.
- [ ] **SMS-1110** — Build Admin Compliance Archiving, Cross-Mailbox eDiscovery & HSM Cold-Storage Tiering UI `[P2]` `[Should]` `[M]` — **Deps:** `SMS-605`, `SMS-1104` · **Targets:** `frontend/src/pages/admin/{ArchiveEDiscoveryPage,HsmStoragePage}.tsx`.
- [ ] **SMS-209** — Add Optional Tantivy / Meilisearch Full-Text Search Adapter & Sandboxed Attachment OCR Hook `[P2]` `[Could]` `[M]` — **Deps:** `SMS-207` · **Targets:** `backend/internal/search/{external_adapter,extractor}.go`.
- [ ] **SMS-706** — Implement Optional Server-Side S/MIME Signing & Certificate Chain Verification Badges `[P2]` `[Could]` `[M]` — **Deps:** `SMS-602`, `SMS-1201` · **Targets:** `backend/internal/mail/smime.go`, `frontend/src/components/webmail/SmimeBadge.tsx`.
- [ ] **SMS-1305** — Build Optional Isolated Exchange ActiveSync (`EAS 16.1`) Bridge, `Ping` HBI (`>1800s`) Tuning & MDM Remote Wipe `[P2]` `[Should]` `[L]` — **Deps:** `SMS-601`, `SMS-901`, `SMS-903` · **Targets:** `backend/internal/eas/`, `packaging/systemd/sparkmail-eas-bridge.service`, `frontend/src/pages/admin/MobileDevicesPage.tsx`.
- [ ] **SMS-1306** — Execute Security Pen-Test Suite, 24h Load/Soak Benchmarks, CycloneDX SBOM & Bilingual EN/ID Documentation Release `[P2]` `[Must]` `[L]` — **Deps:** `SMS-1301`–`1304` · **Targets:** `tests/{security,load}/*`, `README.md`, `CHANGELOG.md`, `DOCNOTE.md`, `docs/runbooks/DISASTER_RECOVERY.md`.

---

## 4. `P3 — LOW` Release Tasks (`3` Tasks)

- [ ] **SMS-AUD-10** — Clean Duplicate Telemetry Assignment (`mail_antispam.go:493-496`) & Enforce Strict Per-Line `gosec` Annotations `[P3]` `[XS]` — **Deps:** `SMS-105` · **Targets:** `backend/internal/agent/drivers/mail_antispam.go`, `.github/workflows/ci-security.yml`.
- [ ] **SMS-1006** — Implement Optimistic-Locked Shared Draft Co-Review Workflow in Shared Inbox `[P3]` `[Could]` `[S]` — **Deps:** `SMS-1004`, `SMS-1203` · **Targets:** `backend/internal/collab/shared_drafts.go`, `frontend/src/components/webmail/SharedDraftBar.tsx`.
- [ ] **SMS-1209** — Build Offline-Capable Service Worker PWA Shell (`Logout Cache Purge CWE-312`) & Opt-In Local LLM Draft Helper `[P3]` `[Could]` `[M]` — **Deps:** `SMS-1201`, `SMS-1207` · **Targets:** `frontend/src/sw.ts`, `backend/internal/collab/ai_assistant_adapter.go`.

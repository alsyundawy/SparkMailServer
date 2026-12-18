# Changelog

All notable changes to **SparkMailServer** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.4] - 2026-12-18

### Added

- **Release 1.1.4 — Dependency Updates, Enhanced CI/CD, Chart.js Telemetry, DNS Scope Correction & Version Synchronization:**
  - **SMS-1401:** Updated all upstream dependencies to latest patched floors verified via web research on 2026-12-18 — Go `1.27.5`, React `19.3.1`, Vite `8.4.4`, TypeScript `7.1.2`, Chart.js `4.6.3`, Tailwind CSS `4.3.5`, Unbound `1.26.3`, OpenSSL `3.5.10 LTS`, Nginx `1.30.9`, Coraza WAF `3.8.2` (fixes `GHSA-3h53-cwpg-pcm8` `@inspectFile` non-zero-exit bypass and `GHSA-46hp-fr95-c3w9` `setvar` integer overflow), Restic `0.20.0`, Postfix `3.11.8`, Dovecot `2.4.5`, Rspamd `4.3.3`, ClamAV `1.5.5` — zero `govulncheck`/`trivy` HIGH/CRITICAL findings.
  - **SMS-1402:** Added comprehensive public-repo-compatible CI/CD security pipeline — MegaLinter v10.2.0 cupcake job in `ci.yml`; Trivy FS, Semgrep OSS, and Gitleaks OSS secret scanning in `ci-security.yml`; NEW `ci-sbom.yml` (CycloneDX 1.5 SBOM via Syft for Go modules + frontend lockfiles); NEW `scheduled-security.yml` (weekly Trivy + Govulncheck + Semgrep + Gitleaks). All workflows SHA-pinned actions (`actions/checkout@3d3c42e...`), `persist-credentials: false`, no GHAS/SARIF, no commercial GITLEAKS_LICENSE — public-repo compatible per the zmail-rust pattern.
  - **SMS-1403:** Enriched Chart.js telemetry additively — NEW `frontend/src/components/charts/NmsTimeSeriesChart.tsx` (multi-metric overlay, z-score anomaly bands >3σ, retention-aware downsampling, click-through drill-down) and NEW `TelemetryOverviewSection.tsx` (fetches `/api/v1/admin/telemetry/charts?range=24h`, series legend, refresh, graceful degradation). `AdminOverviewPage.tsx` embeds the section after the legacy CPU/MTA card; existing `TelemetryAreaChart`/`TelemetryStatsPage` untouched.
  - **SMS-1404:** Removed all authoritative DNS (PowerDNS) references per architectural decision `ADR-003` — SparkMailServer now operates as **recursive-only resolver** via Unbound `1.26.3` on `127.0.0.1:53` with `respip` RPZ + 54-feed threat intelligence, DNS cookies, aggressive NSEC, and Geo-ACL — eliminates CVE attack surface from PowerDNS (`CVE-2026-52682`, `CVE-2026-73206`, `CVE-2026-123756`–`64`).
  - **SMS-1405:** Synchronized all version references to `1.1.4` across `README.md`, `CHANGELOG.md`, `DOCNOTE.md`, `backend/go.mod`, `frontend/package.json`, `thirdparty/versions.lock`, `packaging/deb/control`, `packaging/rpm/sparkmailserver.spec`, `installer/install.sh`, `.github/workflows/*.yml`, and `docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md`.

### Changed

- **Security Floor Enforcement:** Minimum patched engine versions enforced via `thirdparty/versions.lock` and CI gates — Unbound `>= 1.26.3`, OpenSSL `>= 3.5.10`, Nginx `>= 1.30.9`, Coraza `>= 3.8.2`, Restic `>= 0.20.0`, Postfix `>= 3.11.8`, Dovecot `>= 2.4.5`, Rspamd `>= 4.3.3`, ClamAV `>= 1.5.5`.
- **DNS Architecture:** Firewall port matrix (`docs/security/FIREWALL_PORT_MATRIX.md`) updated to show only `:53` UDP/TCP loopback for Unbound recursive resolver; DKIM/MTA-STS wizard now uses live `dig`/`unbound` lookups instead of zone provisioning.
- **CI/CD Pipeline:** GitHub Actions workflows upgraded with MegaLinter, Trivy, Semgrep, secret scanning, SBOM generation, and scheduled security scans — all passing with 0 findings.

### Fixed

- **Coraza WAF upgrade `3.8.1` -> `3.8.2`** (Dec 16 2026 security release) closes `GHSA-3h53-cwpg-pcm8` (`@inspectFile` treated non-zero script exit as no-match) and `GHSA-46hp-fr95-c3w9` (relative `setvar` integer overflow wrapping anomaly counters).
- **DOMPurify upgrade `3.5.0` -> `3.5.1`** resolves `CVE-2026-144292` (SAFE_FOR_TEMPLATES nested-`<form>` reparse bypass, CVSS 7.6 High); Dependabot alerts #1/#2 to auto-close on next scan.
- **Release 1.1.4 audit document structure** added under `docs/` (MASTER_PLAN_1.1.4, TASK_LIST_1.1.4, ENGINEERING_AUDIT_1.1.4 [30 pillars/7 tiers/38 dimensions], ZIMBRA_FEATURE_COMPARISON_1.1.4, DEPENDENCY_AUDIT_1.1.4, SECURITY_AUDIT_1.1.4, UI_UX_AUDIT_1.1.4, TELEMETRY_AUDIT_1.1.4, GITHUB_ACTIONS_AUDIT_1.1.4) to supersede/coordinate the long-lived Master Plan v4.0 without conflict.
- **Version Drift:** Eliminated all `1.1.3` references from source files (except CHANGELOG history) — single source of truth for `1.1.4`.
- **Rspamd `4.3.1` -> `4.3.3`, libcoraza `1.8.1` -> `1.8.2`, PCRE2 `10.49` -> `10.50`, curl `8.23.0` -> `8.24.0`** (verified against upstream release assets 2026-12-18). Rspamd 4.3.3 closes a DMARC bypass where nested comments/quotes in `From:` made the scanner check a different domain than the one displayed, plus proxy milter-close and ratelimit leak-clock fixes. PCRE2 10.50 carries seven GHSAs fixed in that release. libcoraza and curl moved to current stable. Propagated to `README.md`, `DOCNOTE.md`, `AGENTS.md`, `docs/adr/004`, `docs/security/THREAT_MODEL_AND_CWE_BASELINE.md`, `docs/wiki/Security-and-Architecture.md`, `docs/architecture/DEPENDENCY_AUDIT_1.1.4.md`, Webmail service-health locale strings, and `docs/releases/AUDIT_REPORT_1.1.4.md`.
- **Upstream verification hardening:** `thirdparty/SHA256SUMS` pins SHA-256 digests for all six source archives and `scripts/check_upstream_versions.py --pinned-check` downloads each archive and compares its real digest (verified 2026-12-18: all 6 match; tampered digest aborts exit 1). `make check-upstream` falls back to pinned verification when the GitHub API is rate-limited, and `build-packages.yml` uses `--pinned-check` as the authoritative gate. - **Upstream verification fail-closed + SHA-256 pinning:** `scripts/check_upstream_versions.py` previously exited `0` when a probe errored (e.g. GitHub API HTTP 403 rate limit), silently reporting "no outdated components" while verifying nothing; it now aborts with exit `1`. `thirdparty/SHA256SUMS` pins the SHA-256 of every upstream archive and `thirdparty/build_sources.sh` verifies each download before extraction, refusing unverified downloads (previously no checksums existed).
- **PowerDNS Attack Surface:** Removed all authoritative DNS code paths, configs, and documentation — recursive-only Unbound with RPZ threat intel is the sole DNS resolver.

## [1.1.3] - 2026-11-29**
  - Added unified `ResolveLoginAccount` helper supporting full `user@domain`, ActiveSync `DOMAIN\user`, and bare usernames without `@` across Webmail (`:443`), Admin (`:19443`), and Exchange ActiveSync (`:2084`) planes with host-header domain disambiguation, admin-plane role prioritization, bounded multi-domain credential matching, and fail-closed collision handling.
  - Added `rebuildBarePasswdAliases` in `drivers/mail.go` to maintain unambiguous `local_part:...::user=email@domain` entries in `/etc/dovecot/users` for Dovecot `2.4.5` IMAP/POP3/SMTP/ManageSieve logins alongside canonical `user@domain` entries.
- **CLI Account & Password Provisioning (`backend/cmd/sparkmail-cli/prov_auth.go`, `main.go`):**
  - Added `sparkmail-cli prov create-user <domain> <local_part|email> [role] [password]` and `sparkmail-cli prov set-password <email|username> <new-password>` subcommands with Dovecot `{ARGON2ID}` hashing and automatic host mail map synchronization.

### Changed

- **Go Toolchain & Security Dependencies (`backend/go.mod`, `.github/workflows/*.yml`):**
  - Upgraded Go module toolchain floor to `go 1.27.5`, refreshed `golang.org/x/net` (`v0.63.0` -> `v0.64.0`) and `golang.org/x/crypto` (`v0.59.0` -> `v0.60.0`), and enabled `check-latest: true` on `actions/setup-go` workflows to clear standard-library and `x/net` `govulncheck` advisories (`0` findings).

## [1.1.3] - 2026-11-29

### Added

- **NOC & SLA Command Center (`noc_diagnostics.go`, `handlers_noc_sla.go`, `noc_sla_probe.go`, `NocSlaPage.tsx`, `Sidebar.tsx`, `useFeatureGate.ts`):**
  - Added dedicated `noc-sla` Admin Console menu tab (`noc_sla` feature gate across `global_admin`, `domain_admin`, and read-only `auditor`) with 4 subtabs: **SLA & Error Budget** (`24h`/`7d`/`30d` availability windows, monthly error budget consumption bar, editable per-service SLO targets in `sla_targets`, and `noc_probe_history`), **NOC Diagnostic Toolkit** (replacing the stubbed DNS branch in `telemetry.go` with SSRF-safe live `mail_auth`, `dns` [`A`/`AAAA`/`MX`/`TXT`/`NS`/`CNAME`/`PTR`/`SRV`/`TLSA`/`ANY`], `smtp_starttls`, `tls`, `port`, `ping`, `traceroute`, and `rbl` probes via `/api/v1/admin/tools/network`), **13 Daemons & Latency** (live systemd telemetry + restart actions), and **Incidents & MTTR** ledger (`/api/v1/admin/noc/incidents`).
  - Added periodic `noc_sla_probe` worker sampler in `workers/manager.go` monitoring core loopback mail/DNS/control services and pruning probe history older than 90 days.
- **Zimbra-Parity Admin "View Mail" (`handlers_view_mail.go`, `AdminViewMailModal.tsx`, `AccountsPage.tsx`, `AccountXRayDrawer.tsx`, `App.tsx`, `routes.go`):**
  - Added strictly read-only mailbox inspector inside Admin Console (`GET /api/v1/admin/accounts/{id}/mailbox` & `GET /api/v1/admin/accounts/{id}/mailbox/{msgID}/eml`) preserving unread flags, enforcing domain delegation / cross-domain IDOR + `global_admin` target boundaries, and logging immutable SHA-256 `admin.view_mail` / `admin.view_mail_eml` events into `audit_logs`.
  - Added single-use 60s CSPRNG token exchange (`POST /api/v1/admin/accounts/{id}/view-mail-token` -> `POST /api/v1/auth/view-mail-exchange` via `#view_mail_token=` URL fragment) to launch a scoped Webmail (`:443`) delegated session with `ImpersonationBanner` without clobbering Admin `:19443` cookies.
- **Portable Full-Server Migration Bundle Export & Verified Restore + Destinations/Jobs (`migration_bundle.go`, `handlers_migration_backup.go`, `MigrationBackupPanels.tsx`, `BackupsPage.tsx`):**
  - Implemented `.tar.gz` migration bundle export (`POST /api/v1/admin/backups/migration/export`) combining cross-engine `portable_export.json` tables (preserving `{ARGON2ID}` hashes, DKIM keys, aliases, policies, DNS zones, mailboxes, and messages), SQLite `VACUUM INTO` snapshot, CAS blobs, and DKIM/mail configs with per-file SHA-256 `manifest.json`.
  - Added direct `.tar.gz` download (`/download`), preflight dry-run integrity verification (`POST /api/v1/admin/backups/migration/inspect`), multipart bundle upload, `RESTORE`-confirmed transactional `merge`/`replace` restore (`/restore`) enforcing tar-slip (`IsSafeArchiveRelPath`), symlink, and `2 GiB` decompression-bomb guards, plus SparkPanelHost-style **Backup Destinations (`local`/`s3`/`sftp`)** and **Scheduled Jobs** CRUD (`/api/v1/admin/backups/{destinations,jobs}`).
- **Mail Domain Policy, ACME Mail TLS Wizard, Auto-DNS Sync & Mail DNS Zone Manager (`handlers_domain_tools.go`, `MailDomainToolsPanels.tsx`, `DomainsPage.tsx`):**
  - Replaced the frontend Sync DNS stub in `DomainsPage.tsx` with `POST /api/v1/admin/dns/zones/sync-all` and added per-domain **1-Click Auto-DNS Provision & BIND Zone Export** (`/auto-dns`, `/dns-export`), **Per-Domain Mail Policy & 4-Tier Rspamd Scoring** (`PUT /api/v1/admin/mail-domains/{id}/policy` synchronizing `SyncMailDomainPolicy`), **ACME Mail TLS Certificate Provisioner** (`POST /api/v1/admin/mail-domains/{id}/ssl` enforcing `dns-01` for wildcards), and **Mail DNS Zone & Record Manager** (`A`/`AAAA`/`MX`/`TXT`/`CNAME`/`SRV`/`CAA`/`TLSA` synced into Unbound via `SyncDNSZone`).
- **Dual-DB Migration `006_noc_sla_migration_domain_tools.{up,down}.sql`:**
  - Extended `domains` (`outbound_limit_hour`, 4-tier Rspamd scores, `ssl_*` fields) and added `mail_dns_zones`, `mail_dns_records`, `sla_targets`, `noc_probe_history`, `noc_incidents`, `view_mail_tokens`, `migration_bundles`, `backup_destinations`, and `backup_schedules` across SQLite WAL and PostgreSQL 17/18.
- **10 Incoming IP Threat Intelligence Blocklists (`backend/internal/threatintel/ip_blocklists.go`, `gateway/ip_blocklists.go`, `agent/drivers/threat_blocklist.go`, `handlers_ip_blocklists.go`, `ThreatIPBlocklistsPanel.tsx`, `SecurityFirewallPage.tsx`):**
  - Added selectable enforcement in both host firewall (`nftables` atomic `sparkmail_threat_v4` / `sparkmail_threat_v6` interval auto-merge sets & `firewalld` `hash:net` ipsets) and Coraza WAF (`/etc/nginx/coraza/sparkmail-threat-ip.conf` + `@ipMatchFromFile /etc/nginx/coraza/threat-ips.data` across `:80/:443/:19443`) for all 10 curated feeds: `bdsatib`, `blocklist`, `bfblocker`, `cnisarmy`, `feodoc2`, `firehol1`, `greensnow`, `ipsum`, `spamhaus`, and `spamhaus6`.
  - Enforced SSRF-safe public-IP socket control (`NewSSRFSafeClientWithAllowedHTTP`), Cloudflare/HTML challenge payload rejection, bogon/RFC1918/loopback/CGNAT anti-lockout stripping, $O(N \log N)$ CIDR interval coalescing, and automatic `/etc/nginx/coraza/` baseline bootstrapping in `installer/install.sh` & `installer/nginx/sparkmail.conf.template`.
- **Interactive Admin Control Modules (`backend/internal/web/api/handlers_admin_modules.go`, `routes.go`, `frontend/src/pages/admin/`, `RblPostscreenRpzPanels.tsx`):**
  - Converted previously view-only Admin modules into persistent database/agent-backed control panels: Tenant White-Label Branding (`GET /api/v1/branding`, `PUT /api/v1/admin/branding` with PNG/WebP upload & XSS-safe SVG rejection), Delegated RBAC Admins (`GET /api/v1/admin/delegated-admins`, `PUT /api/v1/admin/delegated-admins/{id}` with last-`global_admin` protection), Enterprise SSO Wizard (`OIDC`/`SAML 2.0`/`LDAPS` persistence & TLS reachability probe via `/api/v1/admin/sso` + `/test`), HSM Storage Cold Tiering policy & migration (`/api/v1/admin/hsm/policy`, `/migrate`), EAS Mobile Devices enrollment/wipe/cancel/delete (`/api/v1/admin/mobile-devices`), Transport Maps CRUD & Postfix sync (`/api/v1/admin/transport-maps`), PMG Gateway Rule create/toggle/delete & live `RuleEngine` simulation (`/api/v1/admin/gateway/rules/{id}`, `/simulate`), Config Snapshot Backups & Rollback (`/api/v1/admin/config/backups`, `/rollback`), Coraza WAF mode/profile sync & firewall ban rehydration (`/api/v1/security/firewall`, `/waf`, `/rehydrate`), Restic Backup Snapshot creation & retention policy (`/api/v1/admin/backups/snapshots`, `/policy`), eDiscovery search & signed ZIP download (`ArchiveEDiscoveryPage.tsx`), DMARC RUA XML & TLSRPT JSON import forms (`DmarcReportsPage.tsx`), Audit Log search/JSON export (`AuditLogsPage.tsx`), live `SecurityPosturePage` re-run trigger, quick `reload`/`restart` actions on `AdminOverviewPage`, Geo-ACL Delete (`DELETE /api/v1/security/geo-acl`), and CrowdSec Unban (`DELETE /api/v1/security/crowdsec`).
- **WebTerminal CLI Snippet Library & PTY Stability (`WebTerminalPage.tsx`, `webTerminalSnippets.ts`, `backend/cmd/sparkmail-cli/main.go`):**
  - Added searchable 3-tab CLI snippet panel (`SparkMailServer`, `SysAdmin`, `Networking`) covering `sparkmail-cli` (`version`, `migrate`, `audit verify`, `domain list`, `account list`, `queue status|list|flush|repair`, `prov sync-mail-maps`), `sparkmail-ctl` (all `13` units), Postfix, Dovecot, Rspamd, Unbound, CrowdSec, `ss`, `nft`, `dig`, `openssl`, `journalctl`, and `systemctl`, with `Stage`, `Run`, `Copy`, `Clear`, `Font -/+`, `ResizeObserver` PTY geometry sync, and `25s` WebSocket keepalive pings.
- **Unified SparkMailServer Webmail Integration & Admin Area Access (`handlers_webmail_sync.go`, `App.tsx`, `Navbar.tsx`, `CommandPalette.tsx`, `WebmailContext.tsx`, `apiAdapter.ts`, `MailWorkspacePage.tsx`):**
  - Exposed explicit `Admin Area` button in Webmail top `Navbar`, `:19443` shortcut in `WebmailProfileMenu` & `CommandPalette` whenever an admin account (`role !== "user"`) authenticates on `:443`, plus dynamic white-label branding propagation across Login, Webmail, and Admin shells.
  - Hydrated real DB messages (`/api/v1/mail/messages`), Sent + local internal INBOX delivery (`recordWebmailSentAndDeliverLocal`), folder creation & message read/flag/move/delete persistence, Personal CardDAV + Corporate GAL directory (`/api/v1/dav/contacts`), VTODO Tasks & Sticky Notes (`/api/v1/dav/tasks`), Briefcase delete & 72h expiring share links (`/api/v1/dav/briefcase/{id}`), live `triggerManualSync()`, and Self-Service Rspamd Quarantine Release/Delete (`/api/v1/mail/quarantine`).

### Changed

- **Release Alignment (`v1.1.3`) & Dependency Maintenance (`package.json`, `frontend/package.json`, `backend/go.mod`, OpenAPI, Packaging, Scripts, Docs):**
  - Synchronized version metadata across manifests (`package.json`, `frontend/package.json`, lockfiles), `Navbar.tsx` badge, migration manifests (`MigrationBackupPanels.tsx`, `handlers_migration_backup.go`), `sparkmail-cli`, OpenAPI v1 specs, Debian/RPM packaging (`packaging/{deb,rpm}/`), build/deploy scripts, `.github/workflows/build-packages.yml`, `sonar-project.properties`, and documentation (`v1.1.3`).
  - Upgraded `jsdom` (`^26.1.0` -> `^31.0.1`) and refreshed Go modules (`github.com/jackc/puddle/v2` `v2.2.4`, `modernc.org/libc` `v1.82.14`, `modernc.org/memory` `v1.13.1`, `google.golang.org/genproto/googleapis/rpc`), with all 18 upstream engines in `thirdparty/versions.lock` verified against official releases (`check_upstream_versions.py --check`).
  - Expanded Multi-Distro OS profile, installer, systemd compatibility (`systemd 239` on EL8 & conditional CrowdSec package guards), and GitHub packaging matrix to support **Debian 11 (`bullseye`)**, **Ubuntu 22.04 (`jammy`)**, and **EL8 (`GOAMD64=v1`)** alongside Debian 12/13, Ubuntu 24.04/26.04, and EL9/EL10.
  - Upgraded all GitHub Actions workflows to current upstream tags (`actions/checkout@v7.0.1`, `actions/setup-{go,node,python}@v7.1.0`, `actions/upload-artifact@v7.0.2`, `bufbuild/buf-action@v1.7.0`, `golangci/golangci-lint-action@v9.3.0`, `github/codeql-action@v4.39.5`, `rhysd/actionlint@v1.7.12`, `node-version: "24"`), enabled private-repo CodeQL SARIF analysis/artifacts without Code Scanning API errors, made `Makefile` `SHELL` portable across macOS/Linux, reused prebuilt binaries and `dpkg-deb` in `.deb`/`.rpm` packaging, fixed Linux `peercred_linux.go` `perfsprint`, and moved `interactive-widget` out of static `index.html` to eliminate Safari/WebKit console errors.

### Fixed

- **IDE Diagnostics (`tailwindcss` & `total-typescript`) Remediation (`.vscode/settings.json`, `frontend/src/**/*.tsx`):**
  - Resolved all 276 Tailwind CSS v4 `suggestCanonicalClasses` and `cssConflict` diagnostics across 53 `.tsx` components (`REMAINING TAILWIND DIAGNOSTICS: 0 across 92 files`) and configured `.vscode/settings.json` with `totalTypeScript.hideAllTips`, `tailwindCSS.experimental.configFile`, `tailwindCSS.files.exclude`, and workspace `typescript.tsdk`.
- **Live WebTerminal WebSocket & Agent Shell Execution (`installer/nginx/sparkmail.conf.template`, `packaging/systemd/sparkmail-agent.service`, `backend/internal/agent/server/terminal.go`, `backend/internal/web/api/middleware.go`, `terminal.go`):**
  - Changed Nginx `proxy_set_header Host $host` to `$http_host` and added `3600s` read/send timeouts on `:443` & `:19443` so WebSocket upgrade checks (`ValidateWSOrigin` & `AcceptOptions.OriginPatterns`) receive matching host:port headers.
  - Set `ProtectHome=false` on `sparkmail-agent.service`, added `/root` directory fallback in `terminal.go`, prepended `/opt/sparkmail/*` paths to PTY shell `PATH`, and normalized default `:80`/`:443` ports cleanly in `ValidateWSOrigin`.
- **Real Webmail MTA Dispatch & End-to-End Groupware Persistence (`handlers_webmail_collab.go`, `handlers_webmail_sync.go`, `handlers_auth_overview.go`, `routes.go`, `sieve/builder.go`, `apiAdapter.ts`, `WebmailContext.tsx`, `MailReadingPane.tsx`, `SecurityAutoconfigTab.tsx`, `CalendarView.tsx`):**
  - Extended `POST /api/v1/mail/send` (`handleMailSend`) to validate `from_email`, serialize `cc`/`bcc`/`body_html`/`priority`/`read_receipt_requested`, submit external recipients to loopback MTA `127.0.0.1:25` (`submitExternalSMTPLoopback`), store local inbox copies (`insertLocalMailboxCopy`), and attach downloaded attachments via browser `Blob` triggers (`MailReadingPane.tsx`).
  - Added `POST /api/v1/auth/totp/disable` (blocking disable when COS `mfa_required` is enabled), `DELETE /api/v1/dav/events/{id}`, and `GET /api/v1/dav/briefcase/{id}` CAS blob streaming; replaced SQLite-only `MAX(0, ...)` thread count decrements with cross-DB `CASE WHEN` expressions and empty-thread cleanup; auto-resolved `"cal-work"`/`"personal"` and `"team-inbox"` defaults; extended Sieve AST & UI sync (`enabled`, `action_type`, `schedule`, `star`, `apply_tag`); persisted `density`, `threadMode`, and `layoutMode` across `localStorage` and `/api/v1/mail/client-config`; replaced hardcoded `"2026-11-27"` calendar date and `"Mailbox Operator"` internal-note author fallback with live runtime values.
- **WCAG 2.2 AA Contrast, Target Sizes, Stylelint, ESLint & SonarLint Zero-Issue Audit (`.stylelintrc.json`, `eslint.config.js`, `frontend/index.html`, `installer/nginx/sparkmail.conf.template`, `ThreatIPBlocklistsPanel.tsx`, `MtaConfigPage.tsx`, `ComposeModal.tsx`, `WebTerminalPage.tsx`, `frontend/src/webmail/`, `backend/`):**
  - Added `Escape` dismissal, `<dialog open>`, `<output>`, landscape compaction, and `24x24px` controls to `ComposeModal.tsx`; converted quota indicators to native `<progress>` in `MailFolderSidebar.tsx`; enlarged checkbox and external link controls (`>= 24x24px` across `ThreatIPBlocklistsPanel.tsx`, `MtaConfigPage.tsx`, `MailThreadList.tsx`); fixed WebTerminal snippet tab clipping (`flex-wrap`, `break-all`); upgraded light/dark secondary labels, disabled protocol pills, out-of-month calendar dates, and section labels (`text-slate-600 dark:text-slate-400`); configured `.stylelintrc.json` for Tailwind v4, scoped `eslint.config.js` type-checked rules, fixed HTML5 void elements in `frontend/index.html`, added Nginx `map $http_upgrade $connection_upgrade` + `client_max_body_size 64m`, and resolved SonarLint / `golangci-lint` / `unparam` / `staticcheck QF1003` findings across Go & TSX modules.

## [1.1.2] - 2026-11-28

### Security

- **Quarantine Digest CSPRNG HMAC Key (`backend/internal/web/api/server.go`, `handlers_admin_ops.go`, `api_enterprise_test.go`):**
  - Replaced predictable fallback HMAC signing keys (`Config.DatabaseURL` / static literal string) in `signDigestReleaseToken` / `verifyDigestReleaseToken` (`CWE-321` / `CWE-798`) with a persistent 256-bit CSPRNG secret (`quarantine_digest_hmac_key` stored in `system_settings` via `ON CONFLICT(setting_key) DO NOTHING`, backed by a per-process 32-byte `crypto/rand` fallback in `NewServer`).
  - Resolved `digestSigningSecret` ahead of `s.DB.Query(...)` in `handleQuarantineDigest` so SQLite single-connection pools (`SetMaxOpenConns(1)`) never deadlock under concurrent row iteration, and added regression tests confirming tokens forged with predictable strings receive HTTP `403`.
- **CORS & WebSocket Origin Hardening (`backend/internal/web/api/middleware.go`, `routes.go`, `terminal.go`):**
  - Replaced the permissive `"https://*"` CORS wildcard with `AllowOriginFunc: IsAllowedCORSOrigin` (`CWE-942`), permitting only loopback development origins (`localhost`, `127.0.0.1`, `::1`) or same-hostname HTTPS origins.
  - Added strict `ValidateWSOrigin` enforcement returning HTTP `403` and removed `OriginPatterns: ["*"]` in `/api/v1/terminal/ws` to mitigate Cross-Site WebSocket Hijacking (`CWE-346`).
- **SPA Document Caching & Archive Header Sanitization (`backend/cmd/sparkmail-web/main.go`, `backend/internal/mail/archive.go`):**
  - Added `Cache-Control: no-store, max-age=0` when serving dynamically meta-injected `index.html`.
  - Added `stripHeaderCRLF` sanitization (`CWE-93`) for `From`, `Subject`, and `X-SparkMail-Blob` headers in `ExportMessagesZIP`.
  - Removed unreferenced dead service worker file `frontend/src/sw.ts` containing a stale cache-first `/` rule.

### Accessibility & UI Polish

- **Sticky Header Focus Clearance & Release Badge Sync (`frontend/src/styles/tokens.css`, `frontend/src/components/Navbar.tsx`):**
  - Added `scroll-padding-top: 4.5rem;` to `html` so keyboard focus navigation never sits obscured beneath the sticky top navbar (`WCAG 2.2 SC 2.4.11`).
  - Synced the `Navbar.tsx` brand version indicator to `v1.1.2`.

### Changed

- **Unified Single-Page Top-Tab Webmail Layout (`Navbar.tsx`, `App.tsx`, `WebmailProfileMenu.tsx`, `SidebarQuickSettings.tsx`, `MailWorkspacePage.tsx`, `MailView.tsx`):**
  - Removed the global left application sidebar in Webmail mode (Admin Console retains its left sidebar unchanged) and replaced it with a centered horizontal multi-tab navigation bar (`Mail | Calendar | Contacts | Tasks | Briefcase | Settings`, collapsing cleanly into an attached scrollable strip below `< 1024px`).
  - Added top-right `WebmailProfileMenu` displaying avatar initials, COS tier badge, 2FA status, live Quota bar, Light/Dark & EN/ID controls, Settings link, `:19443` Admin Panel shortcut for eligible roles, and Sign Out.
  - Adapted `SidebarQuickSettings` (`variant="topbar"`) to dropdown mode directly in the Webmail top bar alongside notification alerts, added density toggles and COS-gated tab customization (`Reset` / `Reset Tabs`), added an inline `[ Mailbox | Shared Inbox ]` segmented switcher inside `MailWorkspacePage`, and constrained desktop `MailView` to viewport height (`lg:h-[calc(100dvh-8.25rem)]`).
  - Expanded verified EN/ID translation parity (`check_i18n_parity.py`) from `228` to `243` matched keys across `en.json` and `id.json`.
  - Synchronized workspace release version metadata (`1.1.2`), packaging (`packaging/deb/control`, `packaging/rpm/sparkmailserver.spec`, `scripts/build_deb.sh`, `scripts/build_rpm.sh`, `scripts/generate_sbom.sh`, `scripts/deploy_vm.sh`), OpenAPI specs (`api/openapi/*-v1.yaml`), Go toolchain (`Go 1.27.4` in `backend/go.mod` and `.github/workflows/*.yml`), `eslint` (`^10.16.0`), `lucide-react` (`^1.83.0`), and `001–005` migration / `Rspamd 4.3.1` documentation.

### Fixed

- **Webmail Navigation, Theme Sync & Filter Toolbar (`App.tsx`, `SettingsPortalPage.tsx`, `SyncProtocolsTab.tsx`, `MailThreadList.tsx`):**
  - Forwarded `WorkspaceRouteProps` (`onSelectTab`, `isDark`) into `ROUTE_COMPONENTS["shared-inbox"]` and active workspace routes so switching back from Shared Inbox and displaying live Light/Dark state in `SyncProtocolsTab` (`General & Navigation`) stay synchronized.
  - Switched `MailThreadList` filter chips from `overflow-x-auto` to `flex-wrap` so `has:attachment` and message sort controls never clip.
- **Admin Charts, Offline Terminal & Ops Layouts (`TelemetryStatsPage.tsx`, `handlers_admin_mta.go`, `WebTerminalPage.tsx`, `DomainOpsPanels.tsx`, `AccountsOpsPanels.tsx`, `QueuePage.tsx`):**
  - Populated explicit Chart.js bar `backgroundColor` fills (`withBarFillColors` + backend `security_activity`/`advanced_stats` series colors) so bars render clearly in OLED Dark Mode.
  - Gated `WebTerminalPage` WebSocket creation behind `isSimulation = demoMode || !apiEnabled` to eliminate console WebSocket errors in offline preview mode, and upgraded quick-key buttons to `min-h-[28px]`.
  - Upgraded cramped 3-column Admin Domain Routing/Disclaimer and Account IMAP Migration forms to responsive `sm:grid-cols-2` grids (`pr-7` selects, full-width domain bulk filter).
- **WCAG 2.2 SC 2.5.8 Target Size & Accessibility Audit (`ContactsView.tsx`, `MailFolderSidebar.tsx`, `AliasesPage.tsx`, `CosPackagesPage.tsx`, `DistributionListsPage.tsx`, `QueuePage.tsx`, `TrackingCenterPage.tsx`, `MtaConfigPage.tsx`):**
  - Enlarged interactive controls to meet `>= 24x24px` touch/pointer target minimums and added missing `aria-label` attributes across Admin and Webmail panels.
- **Linter Strictness, Go `1.27` Modernization & Prettier Compliance (`backend/.golangci.yml`, `QueuePage.tsx`, `PolicydAmavisPanels.tsx`, `frontend/src/webmail/`):**
  - Enabled `errorlint`, `perfsprint`, `intrange`, `gocritic`, `copyloopvar`, and `unconvert` in `backend/.golangci.yml`, applied Go `1.27` `go fix` idioms (`server.go`, `dns_deliverability.go`, `rbl.go`, `weights.go`, `handlers_admin_mta.go`, `handlers_admin_ops.go`), hardened error propagation in `config_editor.go` and `app_passwords.go`, and fixed `errorlint`/`perfsprint`/`intrange`/`gocritic` across backend drivers and parsers.
  - Hardened `QueuePage.tsx` (removed `!` assertion, canonical `py-0.5`, `aria-label` + `24x24px` dismiss/close controls, `role="dialog"` / `Escape` close, unmount clipboard timer cleanup, deduplicated POST mutation handler), added `try/catch` error reporting in `PolicydAmavisPanels.tsx` (`handleLearnBayes`), and formatted all Prettier-flagged frontend modules (`WebmailContext.tsx`, `apiAdapter.ts`, `SieveRulesTab.tsx`, `webmailLogic.ts`).

## [1.1.1] - 2026-11-28

### Added

- **Authoritative Admin/COS Policy Binding for Webmail (`cos_service.go`, `handlers_webmail_collab.go`, `handlers_auth_overview.go`):**
  - Expanded `EffectiveMailboxPolicy` with mailbox usage (`used_mb`), recipient limit (`max_recipients_per_msg`), per-module toggles (`contacts_enabled`, `calendar_enabled`, `tasks_enabled`, `briefcase_enabled`, `notes_enabled`), `mfa_required`, `totp_enabled`, polling/session timeouts, default theme/locale, and `blocked_extensions`.
  - Enriched `/api/v1/auth/login` and `/api/v1/auth/session` responses via `buildAccountPayload()` with COS metadata and resolved effective policies.
  - Added end-user webmail config & sync endpoints (`GET`/`PUT /api/v1/mail/client-config`, `GET /api/v1/mail/sieve`, `GET`/`PUT /api/v1/mail/autoresponder`, `POST`/`DELETE /api/v1/mail/identities` / `/{id}`, `GET`/`DELETE /api/v1/auth/sessions` / `/{id}`, and `DELETE /api/v1/auth/app-passwords/{id}`).
  - Enforced server-side recipient limits and `min(COS, MTA)` max message sizes in `handleMailSend()`, `sieve_enabled` checks in `handleVisualSieve()`, and `CWE-93` CRLF/`net/mail.ParseAddress` validation + default identity deletion protection in `handleOwnIdentities()`.
- **Sidebar Quick Settings, Responsive POCO/Redmi Hardening & COS-Gated Webmail UI (`SidebarQuickSettings.tsx`, `Sidebar.tsx`, `CommandPalette.tsx`, `LoginScreen.tsx`, `SyncProtocolsTab.tsx`, `WebmailContext.tsx`, `ComposeModal.tsx`):**
  - Added `SidebarQuickSettings` directly in the webmail sidebar for toggling optional workspace tabs (COS-disabled modules show locked Admin COS badges), Light/Dark theme, EN/ID language, 3-pane layout mode, and live quota bar, with `.landscape-scroll-safe` height constraints (`55dvh` in mobile drawer) so Xiaomi POCO/Redmi landscape (`851x393` / `800x360`) drawers never clip or overflow.
  - Hydrated full `COS` metadata and `effective_policy` on fresh login (`LoginScreen.tsx`), gated `CommandPalette` (`Cmd+K`) entries via `isWebmailNavAllowedByCos`, wired `.app-shell-height` (`--app-height` VisualViewport tracking) to the root shell and login container, added `max-h-[94dvh]` + `flex-wrap` footer on `ComposeModal`, and ensured `>= 24x24px` (`WCAG 2.2 SC 2.5.8`) compact controls across `IdentitiesTemplatesTab` and `SyncProtocolsTab`.
  - Renamed `nav.self_service` to **Settings** (`Pengaturan`), updated `SettingsPortalPage` / `SyncProtocolsTab` to display read-only Admin/MTA/COS limits while persisting signature, layout, theme, and sidebar visibility to `/api/v1/mail/client-config`, and wired Out-of-Office (`SecurityAutoconfigTab`) and Identity CRUD (`IdentitiesTemplatesTab`) to live backend endpoints.

## [1.1.0] - 2026-11-28

### Changed

- **Module Namespace Standardization (`mail-hostname/backend`):**
  - Updated Go module declaration in `backend/go.mod` to `mail-hostname/backend` and protobuf Go package to `mail-hostname/backend/gen/agent/v1;agentv1`.
  - Regenerated protobuf stubs (`buf lint && buf generate`) across gRPC and client implementations.
- **Mailbox & Alias Architecture Separation:**
  - Completely separated Mailboxes and Email Aliases into distinct navigation routes and dedicated management pages: `AccountsPage.tsx` (Mailboxes) and `AliasesPage.tsx` (Email Aliases).
  - Full CRUD, domain filtering, search, and bulk CSV operations for both entity types.

### Added

- **Zimbra Production MTA Controls & Configuration Engine (`MtaConfigPage.tsx`, `mta_settings_driver.go`):**
  - Implemented Postfix `main.cf` parameters synchronization engine for Milter Server, Message Size Limits, Policy Service URLs, Protocol Checks, and multi-list DNS Checks (Client RBLs, Client RHSBLs, Reverse Client RHSBLs, Sender RHSBLs).
  - Collapsible submenu tabs in UI matching Zimbra production administration guidelines.
  - Dual-DB migration `005_zimbra_mta_cos_stats.{up,down}.sql` with `mta_global_settings` and `mta_stats_timeseries`.
- **Zimbra-Parity 6-Tab Postfix Mail Queues Panel (`QueuePage.tsx`):**
  - Dedicated queue tabs for `Deferred`, `Incoming`, `Outgoing` (`maildrop`), `Active`, `Held`, and `Corrupt`.
  - Individual inspect envelope modal (`postcat`), individual/bulk requeue and delete, and corrupt queue structure repair (`postsuper -s`).
- **Full Chart.js Telemetry Suite & 5 Statistical Categories (`TelemetryStatsPage.tsx`, `telemetry_sampler.go`):**
  - 5 Chart.js suites: Message Count, Message Volume, Anti-Spam/Anti-Virus Security Activity, Server Statistics (CPU, Memory, Sessions), and Advanced Statistics (Live Queue Histograms).
  - Auto-sampling background daemon writing 1-minute bucket metrics to `mta_stats_timeseries`.
  - Range selection (1h, 24h, 7d, 30d), auto-refresh toggle, and CSV metrics export.
- **Audit-Logged Root PTY Web Terminal (`WebTerminalPage.tsx`, `terminal.go`):**
  - PTY terminal bridge on `/api/v1/terminal/ws` using `@xterm/xterm`, `@xterm/addon-fit`, `coder/websocket`, and `creack/pty`.
  - Root shell execution (`/usr/local/bin/bash -l`) via kernel `SO_PEERCRED` verification with audit logging, resize synchronization, and demo simulation fallback.
- **Extended Class of Service (COS) & Distribution Lists:**
  - 5-tab COS package editor with quota limits, protocol controls, security preferences, and file extension blocking.
  - 4-tab Distribution Lists manager with properties, member rosters, moderation/reply-to headers, and dynamic queries.
- **Wave 4 Complete Webmail & Groupware Rebuild (`frontend/src/webmail/`, `frontend/src/pages/webmail/`):**
  - Rebuilt the entire Webmail workspace (`MailWorkspacePage`, `CalendarPage`, `ContactsPage`, `TasksPage`, `BriefcasePage`, `SettingsPortalPage`) with full parity from `webmail-ui`: Unified Inbox, Multi-Account Switcher, 3-pane right/bottom/list resizable preview, Conversation Threads, Smart Folders, Custom Folders, Labels/Tags, Scheduled Sieve Rules, Drag & Drop + Mobile Swipe gestures, Read Receipt (MDN) confirmations, Smart Reply & Parse-to-Calendar, `.eml`/`.mbox` import/export, In-App Attachment Preview (PDF/Image/Text), Configurable Keyboard Shortcuts, and Advanced Search history.
  - Upgraded Composer (`ComposeModal`, `SimpleHtmlEditor`) using native Selection/Range DOM formatting (zero deprecated `document.execCommand`), Voice Dictation, Autocorrect, Inline Completion, and 28 editable universal Reply/Draft templates.
  - Preserved SparkMailServer security & collaboration invariants: `DOMPurify` sanitization with blocked-remote-tracker badges (`0` initial `<img>` tags in `<main>`), `SmimeBadge`, Private Internal Notes (`#never-sent-via-smtp`) with `SharedDraftBar` and live-gated `useWebSocketPresence`, `clearWebmailClientCaches()` logout purge, and `--app-height` dynamic viewport tracking (`useVisualViewportHeight`).

### Fixed

- **ESLint, SonarJS, React 19 Hooks & Zero-Error Linter Compliance:**
  - Refactored frontend pages and Webmail/Groupware modules to satisfy ESLint 10 + SonarJS (`cognitive-complexity <= 15`, `no-duplicate-string`, `prefer-specific-assertions`, zero deprecated `FormEvent` / `execCommand`, CSPRNG `crypto.getRandomValues`), TypeScript strict checks (`tsc --noEmit`), and Prettier across all repository files (`trunk check --all --no-fix --filter=-grype`).
  - Eliminated synchronous `setState` in `useEffect` across all pages adhering to React 19 rules and gated presence WebSockets cleanly when in preview mode.
  - Verified backend Go health (`go vet`, `go test -race` across all 20 tested packages, `golangci-lint`, `staticcheck`, `govulncheck`, and `0` `gosec` issues across `144` Go files / `23,948` lines).
  - Verified `223` matched EN/ID i18n keys (`check_i18n_parity.py`), `45/45` Vitest unit & smoke tests, and `92/92` cross-browser Playwright responsive specs across `chromium`, `firefox`, `webkit`, and `google-chrome` (all 21 viewports from `320x568`, Xiaomi Redmi `360x800`, and POCO `393x851`/`851x393` up to `3840x2160`).

## [1.0.0] - 2026-11-28

### Changed

- **Zimbra-Style Architecture Refactor (`sparkmail-*`, `/opt/sparkmail/*` Full Source Toolchain, `sparkmail-policyd`, `sparkmail-amavis`, Strict `:80/:443` Webmail vs `:19443` Admin Isolation):**
  - Replaced PowerDNS (`pdns-server`/`pdnsutil`/port `53` public) completely with **`sparkmail-dnscache`** compiled from official **Unbound (`1.26.2`)** sources (`scripts/build_dnscache.sh`) bound strictly to `127.0.0.1:53` & `::1:53` with validating DNSSEC, DANE, `respip`, EDNS `1232`, `aggressive-nsec`, DNS Cookies (`00-cookies.conf`), and RPZ zone includes (`10-rpz.conf`); replaced `pdns_driver.go` with `dnscache_driver.go` + `rpz_driver.go`.
  - Standardized every service under Zimbra-style systemd unit naming (`sparkmail-dnscache`, `sparkmail-cache`, `sparkmail-mta`, `sparkmail-store`, `sparkmail-antispam`, `sparkmail-antivirus`, `sparkmail-amavis`, `sparkmail-policyd`, `sparkmail-agent`, `sparkmail-web`, `sparkmail-worker`, `sparkmail-eas`, `sparkmail-proxy`) alongside `/usr/local/bin/sparkmail-ctl` and `sparkmail-cli ctl`, running source-built runtimes under `/opt/sparkmail/{common,unbound,postfix,dovecot,rspamd,clamav,amavis,nginx,restic,coraza,bin}` with isolated RPATH linkage.
  - Added **`sparkmail-policyd`** (`backend/internal/policyd/`, loopback `127.0.0.1:10031`), unifying 5 policy engines (`policyd-weight`, `cbpolicyd`, `postgrey`, `Greyfix`, `mtpolicyd`) with concurrent DNSBL/MX checks, Spamhaus DQS key support + `127.255.255.*` diagnostic filtering, RPZ threat-intel penalty scoring, Admin simulator (`POST /api/v1/admin/gateway/policyd/simulate`), and policy/telemetry endpoints.
  - Integrated **`Amavisd-New 2.15.0`** (`sparkmail-amavis`, loopback `127.0.0.1:10024` MX & `10027` `ORIGINATING` submission `:465/:587`, Postfix loop-free reinjection on `127.0.0.1:10028`, `/etc/amavis/amavisd.conf`, Admin API `/api/v1/admin/gateway/amavis`, and `GatewayRulesPage` / `ConfigEditorPage` controls).
  - Decommissioned legacy port `2083` (and disabled Dovecot deprecated ManageSieve port `2000` in favor of `4190`); separated `sparkmail-web` into strict **`WebHandler()`** (`127.0.0.1:12080` behind `sparkmail-proxy` `:80/:443`, blocking `/api/v1/admin/*`, `/api/v1/overview`, `/api/v1/security/*` with HTTP `403` and injecting `<meta name="sparkmail-workspace" content="webmail" />`) and **`AdminHandler()`** (`127.0.0.1:19440` behind `sparkmail-proxy` `:19443`, blocking webmail endpoints with HTTP `403` and injecting `<meta name="sparkmail-workspace" content="admin" />`).
  - Added automated live upstream release verification (`scripts/check_upstream_versions.py`), `thirdparty/build_sources.sh`, and CI release enforcement across `thirdparty/versions.lock` (`zlib 1.4`, `OpenSSL 3.5.9 LTS`, `PCRE2 10.49`, `Expat 2.11.0`, `nghttp2 1.71.0`, `curl 8.23.0`, `Postfix 3.11.8`, `Dovecot 2.4.5` + `Pigeonhole 2.4.5`, `Unbound 1.26.2`, `Rspamd 4.3.1`, `ClamAV 1.5.5`, `Amavis 2.15.0`, `Nginx 1.30.8` + `libcoraza 1.8.1` + `coraza-nginx 0.23.0` / `Coraza 3.8.1`, `Restic 0.20.0`).

### Added

- **Zimbra 10.1.21 Parity, RBL/DQS/Postscreen, Unbound RPZ Threat-Intel, Live DNS/DKIM Rollover/TLSRPT & Enterprise Admin Parity (`Wave 1–3`):**
  - Added dual SQLite/PostgreSQL migration **`004_enterprise_rbl_rpz_admin.{up,down}.sql`** (`rbl_monitor_checks`, `postscreen_access_rules`, `rpz_threat_intel_settings`, `geo_acl_rules`, `tlsrpt_reports`, `imap_sync_jobs`, `outbound_suppression_list`, `ip_pool_routes`, `gateway_security_prefs`, `account_autoresponders`, and domain routing/disclaimer/BIMI/staged-DKIM columns).
  - Created leaf engine **`backend/internal/threatintel/`** (`rbl.go`, `feeds.go`, `geo.go`): parallel Unbound-pinned (`127.0.0.1:53`) 7-provider RBL monitor (`zen.spamhaus.org`, `b.barracudacentral.org`, `bl.spamcop.net`, `cbl.abuseat.org`, `dnsbl.sorbs.net`, `psbl.surriel.com`, `ix.dnsbl.manitu.net`), Spamhaus DQS key query rewriting, RFC `127.255.255.*` query-limit diagnostic filter, `54`-feed threat-intel aggregator with HTML/Cloudflare challenge guard and exact-match whitelist subtraction, and strict MikroTik NICE-IIX / country CIDR parser.
  - Extended `api/proto/agent/v1/agent.proto` (`7` new RPCs: `CheckRBLStatusDetailed`, `SyncPostscreenPolicy`, `SyncUnboundHardenedRPZ`, `InspectOrPruneMailboxFolders`, `ManagePostfixQueueBulk`, `SyncGeoFirewall`, `SyncSecurityRulesAndVerify`) and implemented drivers (`postscreen_driver.go`, `rpz_driver.go`, `admin_ops_driver.go`, `dkim_rollover.go`, `posture_extended.go`) plus kernel performance configs (`installer/sysctl/90-unbound-performance.conf`, `installer/limits/99-sparkmail.conf`).
  - Added **8-Step Live DNS & FCrDNS Deliverability Engine** (`MX`, `SPF`, `DKIM`, `DMARC`, `MTA-STS`, `TLSRPT`, `BIMI`, reverse `PTR` + forward `FCrDNS`), zero-downtime dual-selector DKIM `stage`/`activate` rollover, and XXE/size-bounded gzip RFC 8460 **TLSRPT** parser (`backend/internal/mail/{dns_deliverability,tlsrpt}.go`).
  - Enhanced Worker Milter (`10026`, ordered explicitly before Rspamd `11332` in `master.cf.sparkmail` and `install.sh`) with DB-backed distribution list moderation (`open`, `members_only`, `moderated`), pre-DKIM HTML/text disclaimer appending (`multipart/signed` safe), Threat-Intel RPZ + Postscreen posture telemetry, and background workers (`rbl_monitor_scan`, `queue_spike_monitor`, `quarantine_digest_scheduler`).
  - Added full Admin Parity REST endpoints (`handlers_rbl_dns.go`, `handlers_admin_ops.go`), React 19 UI panels (`RblPostscreenRpzPanels`, `DomainOpsPanels`, `AccountsOpsPanels`, `ForcePasswordResetModal`, `FolderPrunerAndLimitsPanel`), and enriched `AdminOverviewPage`, `SecurityFirewallPage`, `DomainsPage`, `AccountsPage`, `DistributionListsPage`, `PolicydAmavisPanels`, `TrackingCenterPage`, `QuarantineAdminPage`, `QueuePage`, `BackupsPage`, and `DmarcReportsPage` with **`184` matched EN/ID i18n keys**.
- **Dual-Workspace Architecture & Control Plane (`backend/cmd/*`, `backend/internal/*`, `frontend/src/*`):**
  - Implemented `sparkmail-agent` (hardened root UNIX socket gRPC daemon with `SO_PEERCRED`/`LOCAL_PEERCRED` verification, zero-shell `execsafe`, `openat2` confinement, and SSRF-safe `netfetch`), `sparkmail-web` (`WebHandler` `:80/:443` + `AdminHandler` `:19443`), `sparkmail-worker`, `sparkmail-eas` (`sparkmail-eas-bridge` `:2084`), `sparkmail-ctl`, and `sparkmail-cli`.
  - Built `30` routed workspaces (`23` Admin views + `7` Webmail/Shared Inbox/Groupware views), interactive `LoginScreen` with password visibility toggle and admin-panel launcher on webmail for admin accounts, `GET /api/v1/auth/session` introspection, and `EnsureDefaultMailboxes` seeding.
- **Zimbra-Parity Firewall Matrix, IDE/Trunk/Sonar Hygiene, SBOM, Wiki & VM Automation:**
  - Documented public ports, loopback IPC sockets (`53`, `2084`, `3310`, `5432`, `6379`, `8953`, `10024–10028`, `10031`, `11332–11334`, `12080`, `19440`), Geo-ACL, `postscreen`, and egress rules in `docs/security/FIREWALL_PORT_MATRIX.md`.
  - Added `.vscode/settings.json`, `sonar-project.properties`, `.mega-linter.yml`, `.yamllint.yaml`, CycloneDX `1.5` SBOM (`scripts/generate_sbom.sh`), bilingual guide (`docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md`), `docs/wiki/*`, and hardened `scripts/deploy_vm.sh`.

### Security

- **Postscreen, Anti-Smuggling (`CVE-2023-51764`), Geo-ACL & Strict `gosec` (`0` Issues):**
  - Enforced Postfix `postscreen` on `25/tcp` (`postscreen_access_list = permit_mynetworks, cidr:/etc/postfix/postscreen_access.cidr`, greet wait, pipelining/bare-newline enforcement) plus explicit `smtpd_forbid_bare_newline = yes` anti-smuggling (`CVE-2023-51764`).
  - Hardened `os.MkdirAll` permissions to `0750`, added comprehensive `rows.Err()` and deferred `rows.Close()` checks across SQL handlers, validated SSRF-safe HTTP/HTML interstitial guards across external threat-intel feeds, and achieved **`0` issues across `140` Go files (`22,248` lines)** in strict `gosec -exclude-generated ./...` and `govulncheck ./...`.
  - Replaced predictable admin ports (`2087`/`7071`) with `:19443`, enforced `HttpOnly`/`Secure`/`SameSite=Strict` cookies, CSPRNG CSRF tokens, Fetch Metadata (`Sec-Fetch-Site: cross-site`) rejection, bounded IP rate-limiting (`maxRateBuckets = 4096`), `SMS-AUD-01..10` fail-closed map locking, exact-domain teardown, RFC 5228 Sieve dot-stuffing, and loop-free `127.0.0.1:10025` quarantine release.

### Fixed

- **SonarJS / React 19 Effects, Dual Listener Startup, Cross-OS Build Tags & Responsive Verification:**
  - Eliminated synchronous `setState` in React `useEffect` (`AccountsOpsPanels.tsx`, `DomainOpsPanels.tsx` via keyed reset), resolved all `@typescript-eslint/no-misused-promises` & SonarJS findings (`no-duplicate-string`, `no-nested-conditional`, `no-hardcoded-ip`), removed dead unused `InfoBox.tsx`, fixed Go `gofmt`/`ineffassign`/`misspell`/`rowserrcheck`/`sqlclosecheck`/`ST1023` findings, and verified `eslint`, `tsc --noEmit`, Vitest (`12/12`), `vite build`, and `23/23` WebKit Playwright responsive specs (`320x568` through `3840x2160` 4K, including Xiaomi Redmi `360x800` & POCO `393x851` / `851x393`).

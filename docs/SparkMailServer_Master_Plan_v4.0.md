# SparkMailServer — Comprehensive Audit, Architecture & Master Release Plan (v4.0)

> **Project Codename:** `SparkMailServer`
> **Document Version:** `v4.0 (Audited Read-Only Release Blueprint — Pending User Authorization)`
> **Last Audited & Updated:** `2026-11-27`
> **Core Control Plane & Gateway Stack:** Go `1.26` (`CGO_ENABLED=0`, Dual-Plane `sparkmail-web` + `sparkmail-agent` gRPC `SO_PEERCRED`) · React `19` · TypeScript · Vite `8` · Tailwind CSS `v4` (`SparkPanelHost` Bento UI/UX + AdminLTE CRUD Ergonomics)
> **Mail & Security Engines:** Postfix `3.11.8` · Dovecot `2.4.5` · Rspamd `4.3.0` (`/checkv3`) · ClamAV `1.4.7 LTS / 1.5.5` · Unbound `>= 1.26.3` (recursive-only DNS resolver) · Coraza WAF `>= v3.8.1` + OWASP CRS `4.30` · CrowdSec `1.8.2+` · `nftables` / `firewalld` · Restic `>= 0.20.0`
> **Primary Storage & Search:** PostgreSQL `17/18` (`pgx/v5`, partitioned tracking/audit, native `GIN tsvector`) + Optional SQLite WAL (dev/single-node) + Atomic `openat2` Blob Store / S3 HSM
> **Localization (`i18n`):** Mandatory Dual-Language Support — **English (`en`)** & **Indonesian (`id` / Bahasa Indonesia)** with 100% key parity across Admin Console, Webmail, System Digests, Notifications, and CLI
> **Target Linux Distributions:** Debian `12` (Bookworm) · Debian `13` (Trixie) · Ubuntu `24.04 LTS` (Noble) · Ubuntu `26.04 LTS` (Resolute) · Enterprise Linux `9` (RHEL / Rocky / AlmaLinux `9`) · Enterprise Linux `10` (`x86_64-v3` / `arm64`, SELinux `Enforcing`)
> **Functional Parity Baseline:** 1:1 Enterprise Zimbra Collaboration `10.1` + iRedMail `1.8.x` + Proxmox Mail Gateway `9.x` + Spark/Front Shared Inbox + Superadmin Linux Mail Controls + Mobile Push & Responsive Webmail UX
> **Execution Mode & Governance:** **STRICT READ-ONLY AUDIT COMPLETE — ZERO CODE MODIFIED — AWAITING EXPLICIT USER AUTHORIZATION**

---

## Table of Contents

- [0. Mandatory Engineering Governance, AI Execution Prompt & Dual-Language `i18n` Standard](#0-mandatory-engineering-governance-ai-execution-prompt--dual-language-i18n-standard)
- [1. Executive Summary](#1-executive-summary)
- [2. Repository and Project Inventory](#2-repository-and-project-inventory)
- [3. Architecture and Dependency Analysis](#3-architecture-and-dependency-analysis)
- [4. Code Audit Findings](#4-code-audit-findings)
- [5. Security and Vulnerability Assessment](#5-security-and-vulnerability-assessment)
- [6. Performance and Compatibility Analysis](#6-performance-and-compatibility-analysis)
- [7. Existing Feature Assessment](#7-existing-feature-assessment)
- [8. New Feature and Improvement Proposals](#8-new-feature-and-improvement-proposals)
- [9. Regression and Risk Analysis](#9-regression-and-risk-analysis)
- [10. Prioritized Release Task List](#10-prioritized-release-task-list)
- [11. Testing and Validation Plan](#11-testing-and-validation-plan)
- [12. Backup and Rollback Requirements](#12-backup-and-rollback-requirements)
- [13. References, Evidence, and Limitations](#13-references-evidence-and-limitations)
- [14. Final Recommendations and Approval Checklist](#14-final-recommendations-and-approval-checklist)

---

## 0. Mandatory Engineering Governance, AI Execution Prompt & Dual-Language `i18n` Standard

Before implementing any task in this Master Plan, every AI coding agent, engineer, and reviewer MUST adhere strictly to the **Multi-Skill Orchestration Protocol**, the **30 Engineering Review Pillars (7 Tiers)**, the **UI/UX & Security Parity Standards of `SparkPanelHost`**, and the **Dual-Language `i18n` (`en` / `id`) Mandate**.

### 0.1 Mandatory Minimum 14-Skill Orchestration Stack

Every non-trivial implementation task MUST combine interrelated engineering skills across all five operational phases:

1. **Scoping & Architecture (Min 3):** `spec-driven-development`, `brainstorming`, `architecture-patterns` (plus `planning-and-task-breakdown`, `api-design-principles`).
2. **Domain Implementation (Min 3):** `backend-architect`, `go-concurrency-patterns`, `bash-pro`, `postgresql`, `tailwind-design-system` (plus `frontend-ui-engineering`, `typescript-pro`, `modern-javascript-patterns`).
3. **Code Quality & Review (Min 3):** `production-code-review` (30 Pillars / 7 Tiers), `code-review-and-quality`, `code-simplification`, `documentation-and-adrs`.
4. **Security & Hardening (Min 3):** `security-and-hardening`, `backend-security-coder`, `frontend-security-coder`, `security-auditor`, `stride-analysis-patterns`.
5. **Empirical Verification & Diagnostics (Min 2):** `verification-before-completion`, `ide-linter-error-fix`, `test-driven-development`, `systematic-debugging`, `token-efficiency-zero-hallucination`.

### 0.2 30 Engineering Review Pillars (7 Tiers)

Every commit and PR must satisfy all 30 review pillars:

- **Tier 1 — Correctness:** `1. Bug` · `2. Syntax` · `3. Runtime` · `4. Logic`
- **Tier 2 — Resource & Concurrency:** `5. Memory` · `6. Resource Leak` · `7. Concurrency` · `8. Thread Safety`
- **Tier 3 — Code Hygiene:** `9. Dead Code` · `10. Duplicate Code` · `11. Circular Dependency`
- **Tier 4 — Security & Trust:** `12. Security CVE/CWE/CVSS (OWASP Top 25 / MITRE CWE Top 50)` · `13. Input Validation` · `14. Error & Exception Handling` · `15. Performance Bottleneck`
- **Tier 5 — Architecture & Structure:** `16. Architecture` · `17. Module` · `18. Interface` · `19. Integration` · `20. Dependency`
- **Tier 6 — Compatibility:** `21. API Compatibility` · `22. Backward Compatibility` · `23. Scalability`
- **Tier 7 — Quality & Assurance:** `24. Linter` · `25. Coding Standard` · `26. Maintainability (ISO 5055)` · `27. Readability` · `28. Unit Test` · `29. Integration & Regression Test` · `30. Test Coverage`

### 0.3 Universal Design Language Rule (100% English Core + Dual-Language `en`/`id` Product Support)

- **Engineering Docs & Source Code:** All Master Plan specs, ADRs, Go/TypeScript comments, SQL DDL, and commits are written in **English**.
- **Product Runtime Localization (`i18n`):** `SparkMailServer` MUST ship complete runtime support for **both English (`en`) and Bahasa Indonesia (`id`)** across the Admin Console, Webmail SPA, Email Templates, Notifications, and CLI wizards.

### 0.4 Mandatory AI Agent Task Execution Prompt (Full Enterprise Mail, Mobile Push/UX, Linux Superadmin & Dual-Language `i18n`)

Copy and use the prompt below as the authoritative implementation instruction when executing tasks from **Section 10** after explicit user approval:

```text
ROLE: Principal Systems Architect, Mail Security Engineer & Full-Stack Lead for SparkMailServer.

TARGET REPO & WORKSPACE CONSTRAINTS:
1. Build SparkMailServer matching 1:1 enterprise feature parity with Zimbra Collaboration 10.1,
   iRedMail 1.8.x, Proxmox Mail Gateway (PMG) 9.x, and Spark/Front Shared Inbox.
2. Target Linux Distributions: Debian 12, Debian 13, Ubuntu 24.04 LTS, Ubuntu 26.04 LTS,
   and Enterprise Linux 9/10 (RHEL/Rocky/AlmaLinux 9/10 under SELinux Enforcing).
3. Core Stack: Go 1.26 (Dual-Plane sparkmail-web + sparkmail-agent gRPC SO_PEERCRED),
   Postfix 3.11.8, Dovecot 2.4.5, Rspamd 4.3.0, ClamAV 1.5.5, Unbound >= 1.26.3 (recursive-only),
   Coraza WAF >= v3.8.1, Restic >= 0.20.0, PostgreSQL 17/18 (+ SQLite WAL optional),
   React 19 + TypeScript + Vite 8 + Tailwind v4 + i18next.

CORE FUNCTIONAL & ARCHITECTURAL MANDATES:
1. DUAL-PLANE SECURITY & ZERO-SHELL INVARIANTS:
   - Strictly separate unprivileged sparkmail-web (empty CapabilityBoundingSet=) from
     privileged sparkmail-agent via Unix socket SO_PEERCRED authentication.
   - ZERO `/bin/sh -c`, ZERO `eval`, ZERO `swatchdog` log-pipe execution; use allowlisted
     `execsafe.RunDirect` + `unix.Openat2` (`RESOLVE_BENEATH | RESOLVE_NO_SYMLINKS`).
   - Remediate all inherited SparkPanelHost mail/driver defects (atomic read-error guards,
     field-level domain delete matching, RFC 5228 Sieve dot-stuffing + vmail chown,
     pre-save postfix/dovecot/rspamd/pdns validation, stdin DB credential passing,
     and dedicated HMAC-derived Webmail SSO secrets).
   - Isolate Shared Inbox `internal_comments` completely from outbound SMTP MIME builders.
   - Enforce dual HTML email sanitization (Go server-side + frontend DOMPurify + remote image block).

2. ENTERPRISE ZIMBRA + iREDMAIL + PMG PARITY:
   - Multi-Domain & Multi-User: tenant orgs, domain aliases, Domain Disclaimers, Global Address
     List (GAL), Class of Service (COS) inheritance, Delegated Domain Admins, Impersonation.
   - Distribution Lists (Static & Dynamic): nested DLs, moderation, send-as/send-on-behalf ACLs,
     RFC 8058 one-click unsubscribe, dynamic attribute queries excluding resource accounts.
   - Archiving, Compliance & HSM: real-time MTA/LMTP envelope journaling, cross-mailbox
     eDiscovery FTS, per-folder/COS retention rules, Litigation Hold, scheduled HSM tiering
     (primary NVMe -> cold S3/POSIX `obox_fs` volumes), Restic 3-2-1 backup & PITR.
   - PMG Gateway & Filtering: Who/What/When/Action rule engine + Go milter, Recipient Verification
     (SQL/LDAP/SMTP probe), Unified Message Tracking Center, Quarantine Review + Bayes isolation.
   - Groupware: JMAP (RFC 8620/8621), IMAP4rev2/IDLE, CalDAV (RRULE + Room/Equipment Resources +
     Free/Busy), CardDAV, Tasks VTODO, Briefcase WebDAV + versioning + attachment-to-link.

3. MOBILE PUSH & MOBILE-FIRST UI/UX:
   - Native JMAP EventSource SSE, RFC 8030 VAPID Web Push, IMAP IDLE, Thunderbird Autoconfig,
     Microsoft Autodiscover XML, Apple `.mobileconfig`, QR Onboarding, plus optional isolated
     Exchange ActiveSync (EAS) bridge with tuned HBI Ping timeouts (>1800s) & MDM remote wipe.
   - Strictly match SparkPanelHost UI/UX (OLED Dark #09090B/#121215 + WCAG AAA Light #F8FAFC,
     Plus Jakarta Sans + JetBrains Mono tabular-nums, InfoBox, PanelCard, DataTable, Modal,
     AccountXRayDrawer, Cmd+K CommandPalette) with AdminLTE CRUD ergonomics.
   - Enforce 18-viewport responsive design (320px-3840px, MIUI/HyperOS `100dvh`, `overflow-x: clip`,
     `env(safe-area-inset-*)`, mobile master-detail navigation, >=48px touch targets, swipe actions).

4. SUPERADMIN ALL-IN-ONE LINUX MAIL SERVER CONTROLS & DUAL-LANGUAGE i18n (`en` & `id`):
   - Include Superadmin Linux server controls: `sparkmail-cli` (`zmprov`/`zmcontrol` parity),
     Postfix queue hold/flush/delete, live `journalctl` log explorer, CrowdSec/`nftables`/`firewalld`,
     Monaco config editor (`postfix check`, `doveconf -n`, `rspamadm configtest`, `pdnsutil`),
     Sysctl/TCP/disk I/O telemetry, and live DKIM/SPF/DMARC/DANE/MTA-STS/RBL DNS verification.
   - Wrap every user-facing UI string with `useTranslation()` (`en.json` & `id.json` 100% key parity),
     runtime Navbar `EN`/`ID` switch persisted to `accounts.locale`, and localized notifications/CLI.

5. EMPIRICAL VERIFICATION GATE:
   Run `gofmt`, `go vet`, `golangci-lint`, `govulncheck`, `go test -race`, `tsc --noEmit`,
   `eslint`, `vitest`, `i18n-key-parity`, `playwright`, and `lint-check.sh` on every deliverable.
```

---

## 1. Executive Summary

### 1.1 Audit Scope, Target Clarification & Governance Compliance

This document presents the **comprehensive, strictly read-only technical audit and updated v4.0 release blueprint** for **`SparkMailServer`**, consolidating evidence across:

1. **`/Users/alsyundawy/Downloads/SparkMailServer`** (9 planning/draft artifacts + `.markdownlint.yaml`).
2. **`/Users/alsyundawy/Downloads/GitHub`** (87 local directory/archive entries; deep static inspection across **17 core mail/hosting/DNS/PHP/Zimbra/UI reference repositories**, notably `SparkPanelHost`, `SparkDNS-Manager`, `Spark-NS-Bridge`, `File-Directory-Browser`, `PowerDNS-Admin-PHP`, `PHP-PDNSManager`, `OrbDNS-PDNSAdmin-PHP`, `PHP-BindManager`, `PowerDNS-Admin-alsyundawy`, `eradicate-zimbra-malware`, `Z2C`, `Zimbra2Zimbra-Migration-Tool`, `Zimbra-Link-Installer`, `zmbackup`, `SparkleSFTP`, and `SparkNotePad`).
   - _Path Clarification:_ The requested local path `/Users/alsyundawy/GitHub` does not exist on this workstation (`ENOENT`); all local repositories reside under `/Users/alsyundawy/Downloads/GitHub`.
3. **50 External Mail Servers, Collaboration Suites, Control Panels, and PaaS Platforms** specified in the audit scope, cross-checked against 2024–2026 official upstream documentation and CVE/CWE advisories.

All inspections were performed strictly in **read-only mode**: zero repository source files, configurations, databases, or Git histories were modified, zero packages were installed or upgraded, zero secrets/keys/`.env*` files were read, and `/Users/alsyundawy/Downloads/SparkMailServer/SparkMailServer_Master_Plan_v4.0.md` is the sole authorized deliverable updated prior to the User Authorization Gate.

### 1.2 Principal Audit Conclusions & Go/No-Go Findings

1. **`SparkPanelHost` (`v0.3.0`, Commit `b99b892`) Is the Optimal Control-Plane Foundation — With 6 Critical/High Inherited Defects to Fix First:**
   - Its **Go 1.26 Dual-Plane (`panel-web` + `panel-agent` via `SO_PEERCRED`)**, allowlisted `execsafe.RunDirect` engine, `unix.Openat2` traversal-immune file extractor, React 19 / Tailwind v4 OLED Dark & WCAG AAA Light UI, and CI/Security pipelines (`govulncheck`, `gosec`, `CodeQL`, Playwright 18-viewport checks) provide an exceptionally strong architectural foundation (`STABLE AND FUNCTIONAL`).
   - **However**, line-by-line inspection uncovered **verified P0/P1 defects** inside its mail, security, and configuration drivers that **MUST NOT** be ported verbatim into `SparkMailServer`:
     - **`P0` Silent Data-Loss / Map Overwrite (`mail.go:201,267`, `mail_antispam.go:272`):** `os.ReadFile` errors other than `os.ErrNotExist` are ignored (`content, _ := ...`), causing any read permission/IO glitch to wipe all other mailboxes/aliases in `/etc/dovecot/users` or `/etc/postfix/virtual`.
     - **`P0` Sibling-Domain Clobber on Delete (`mail.go:332-350,365-368`):** `DeleteMailDomainResources` uses substring matching (`strings.Contains`), causing deletion of `mail.com` to erase `sub.mail.com` / `gmail.com` from `/etc/postfix/virtual_mailbox_domains` and clobber `@bar.com.org` or cross-domain forwards in `/etc/postfix/virtual`.
     - **`P0` Sieve Script Injection (`CWE-94`) & Ownership Breakage (`mail_antispam.go:409-417`):** `ManageAutoresponder` strips `*/` instead of RFC 5228 Sieve dot-stuffing (`\n.` -> `\n..`) inside `text:\n...\n.\n;`, enabling arbitrary Sieve directive injection, and writes `sieve/` + `.svbin` as `root` without `chown 5000:5000` (`vmail:vmail`).
     - **`P0` Dovecot 2.4 vs 2.3 & Postfix Re-Scan Loop (`install.sh:498-502,580`, `mail_antispam.go:762`):** `99-sparkpanel.conf` omits mandatory Dovecot 2.4 version headers (`dovecot_config_version`, `dovecot_storage_version`), while Debian 12/EL9 ship Dovecot 2.3; quarantine release via `sendmail` enters global `non_smtpd_milters` without pickup bypass.
     - **`P0` Unpatched Dependency Floors (`OverviewPage.tsx:180`, `GEMINI.md:30`):** Pinning `PowerDNS 5.1.4+` exposes clusters to November 2026 advisories `2026-13` (`CVE-2026-73206`, fixed in `5.1.5`) and `2026-14` (`CVE-2026-123756..123764`, fixed in `5.1.7+`); Coraza WAF must stay `>= v3.8.1` (`CVE-2026-107825` bypass).
     - **`P1` Broken/Incomplete Subsystems:** `RoundcubeSSOToken` (`handlers_extended.go:1282-1305`) leaks HMAC tokens in URL query strings (`CWE-598`), reuses the AES master key (`CWE-326`), and lacks any companion Roundcube plugin; `NewStore` (`store.go:58-95`) detects `postgresql://` DSNs but hardcodes `sql.Open("sqlite", ...)`; `config_editor.go:304-315` skips syntax checks (`postfix check`, `doveconf -n`, `rspamadm configtest`, `pdnsutil`) before reloading mail/DNS daemons; `SparkPanelHost` hardcodes Debian paths and lacks EL9/EL10 support.
2. **Sister Repository Synthesis (`SparkDNS-Manager`, `Z2C`, `Z2Z`, `eradicate-zimbra-malware`, `File-Directory-Browser`, `Spark-NS-Bridge`):**
   - Legacy PHP/Python DNS repos (`OrbDNS-PDNSAdmin-PHP`, `PHP-BindManager`, `PowerDNS-Admin-alsyundawy`) exhibit classic vulnerabilities (`CURLOPT_SSL_VERIFYPEER => false`, `exec()` shell strings, raw `X-Forwarded-For` trust) that `SparkDNS-Manager` (`TrustedProxyResolver`, `WafFilter`), `File-Directory-Browser v4.1.0` (`PHP2Shell` immunity, `realpath` confinement), and `SparkPanelHost` successfully eliminated — while `SparkDNS-Manager` itself highlights why web-language `TerminalSandboxService` shell pipelines should be replaced by Go `execsafe` + kernel PTY.
   - `eradicate-zimbra-malware v2.9.7` proves empirically why `SparkMailServer`'s **Go + React + zero Java/Jetty/swatchdog** design eradicates an entire decade of Zimbra log-injection (`CVE-2026-73570` / `CVE-2024-45519`), JSP webshell, and LD_PRELOAD attack chains.
   - `Z2C v2.3.0` and `Zimbra2Zimbra v1.0.6` reveal exact real-world Zimbra migration edge cases (`passwords.ldif` overwrite truncation, regex dot bugs, Dovecot `SSHA -> Argon2id` post-login rehash).
3. **Prioritized Execution Strategy:** Execute fixes and build `SparkMailServer` strictly across **P0 (CRITICAL)** -> **P1 (HIGH)** -> **P2 (MEDIUM)** -> **P3 (LOW)** release waves while preserving all `SparkPanelHost` stable capabilities cleanly.

---

## 2. Repository and Project Inventory

### 2.1 Local Repositories & Workspaces Audited

Note: `/Users/alsyundawy/Downloads/GitHub` contains **87** total filesystem entries (active Git repositories, historical forks, archives, OS utility scripts, and ISP tools). The audit inspected all **17 primary mail, hosting panel, DNS, security, file-management, and UI repositories**, alongside all **9 planning documents** in `/Users/alsyundawy/Downloads/SparkMailServer`.

| Repository / Workspace             | Local Path (under `/Users/alsyundawy/Downloads/`) | Branch / Tag / Latest Verified Commit      | Primary Stack                                                        | Audit Depth & Scope                                                      |
| :--------------------------------- | :------------------------------------------------ | :----------------------------------------- | :------------------------------------------------------------------- | :----------------------------------------------------------------------- |
| **SparkMailServer (Workspace)**    | `SparkMailServer/`                                | `N/A` (working doc workspace, 11 files)    | Markdown Blueprints (`v3`–`v4.0`), `.markdownlint.yaml`              | **Full:** All 9 planning drafts (`v3`..`v3.2`, `Qwen*`, `v4.0`)          |
| **SparkPanelHost**                 | `GitHub/SparkPanelHost`                           | `master` / `0.3.0` / `b99b892`             | Go `1.26`, gRPC, SQLite WAL, React `19`, Vite `8`, Tailwind `v4`     | **Deep Full-Stack:** Backend drivers, API, store, frontend, CI, `.deb`   |
| **SparkDNS-Manager**               | `GitHub/SparkDNS-Manager`                         | `0.6.0` / `v0.6.0` / `bd9d6c5`             | PHP `8.4`, CodeIgniter `4.7.6`, AdminLTE `4.10.2`, Bootstrap `5.3.9` | **Deep PHP/UI:** Filters, Controllers, Services, Terminal/WAF, Vite      |
| **Spark-NS-Bridge**                | `GitHub/Spark-NS-Bridge`                          | `main` / `v0.4.0` / `bc49eca`              | Python `3.12+` stdlib HTTP/API, AdminLTE `4.10.2`, xterm `6`         | **Targeted Source:** `README.md`, `dnsdash/http.py`, proxy/HMAC logic    |
| **PowerDNS-Admin-PHP**             | `GitHub/PowerDNS-Admin-PHP`                       | `main` / `v0.4.0` / `cbb2ad6`              | Native PHP `>=8.1` + PDO, Zero-CDN, TOTP 2FA                         | **Targeted Source:** `PdnsClient.php`, `PdnsCluster.php`, `schema.sql`   |
| **PHP-PDNSManager**                | `GitHub/PHP-PDNSManager`                          | `main` / `v1.0` / `c4177b6`                | PHP `>=8.1`, PSR-7/15 (`Nyholm`), Monolog, PHPStan L8                | **Manifest & SQL Scan:** `composer.json`, seeders, SQL portability       |
| **OrbDNS-PDNSAdmin-PHP**           | `GitHub/OrbDNS-PDNSAdmin-PHP`                     | `main` / `v1.3.0` / `3f04dfc`              | Custom PHP MVC + cURL + SQL                                          | **Security Hotspot Audit:** `PowerDNSClient.php`, `User.php`, migrations |
| **PHP-BindManager**                | `GitHub/PHP-BindManager`                          | `main` / `v1.0.1` / `c877af8`              | Native PHP + SQLite/MySQL + BIND9 CLI wrappers                       | **Security Hotspot Audit:** `Routes/system.php`, `ZoneFileService.php`   |
| **PowerDNS-Admin-alsyundawy**      | `GitHub/PowerDNS-Admin-alsyundawy`                | Uninitialized/local snapshot               | Python Flask / SQLAlchemy                                            | **Security Hotspot Audit:** `routes/index.py`, `user.py`, migrations     |
| **File-Directory-Browser**         | `GitHub/File-Directory-Browser`                   | `main` / `20261026` (`v4.1.0`) / `c1135da` | Single-file PHP `8.0–8.5+` (PHPStan L9, PSR-12, WCAG AAA)            | **Syntax & Security Pattern Audit:** `php -l`, `DOCNOTE.md`, PHP2Shell   |
| **eradicate-zimbra-malware**       | `GitHub/eradicate-zimbra-malware`                 | `main` / `v2.9.7` / `0baa97b`              | Bash `4.1+/5.x` (`5,313` lines)                                      | **ShellCheck + Forensics Matrix Audit:** `v2.9.7.sh` vectors & hygiene   |
| **Z2C**                            | `GitHub/Z2C`                                      | `main` / `2.3.0` / `6304d69`               | Bash (`572` lines `z2c.sh` + `restore.sh`)                           | **ShellCheck + Migration Logic Audit:** `z2c.sh` export/security fixes   |
| **Zimbra2Zimbra-Migration-Tool**   | `GitHub/Zimbra2Zimbra-Migration-Tool`             | `master` / `v1.0.6` / `152ad6d`            | Bash (`z2z.sh`, `func.sh`, `util/`)                                  | **ShellCheck + Script Read:** `z2z.sh` env, locking, export structure    |
| **Zimbra-Link-Installer**          | `GitHub/Zimbra-Link-Installer`                    | `main` / `v2.6.4` / `25ea3ff`              | Bash (`zimbra-link-installer.sh`, Playwright checks)                 | **ShellCheck + Metadata:** installer hygiene and multi-OS build map      |
| **zmbackup**                       | `GitHub/zmbackup`                                 | `1.2-version` / `17e16c7`                  | Bash + SQLite session tracking (`project/`)                          | **ShellCheck + Layout:** `install.sh` and modular bash action libs       |
| **zimbra-orion** & **zimbra_bits** | `GitHub/zimbra-orion`, `GitHub/zimbra_bits`       | Non-git archive artifacts                  | XML license templates, `.jar` (`2013–2026`), `.trunk`                | **Inventory Only:** Excluded from reuse (proprietary ZCS artifacts)      |
| **SparkleSFTP** & **SparkNotePad** | `GitHub/SparkleSFTP`, `GitHub/SparkNotePad`       | `0.7.0` (`2add6d3`), `v1.5.0` (`0afdc1a`)  | Swift/C++ (`SparkleSFTP`), Qt C++ (`SparkNotePad` themes)            | **Inventory & Theme Lineage:** Source of 18 WCAG themes & Sonar gates    |

### 2.2 External Benchmark & Ecosystem Survey (50 Authorized Sources)

| Category                      | Audited External Projects (`URL` / Upstream Status Verified Nov 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Primary Architectural Takeaways Adopted or Rejected by `SparkMailServer`                                                                                                                                                                                                                                                                                                                                                                                   |
| :---------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Modern All-in-One Mail**    | [Stalwart](https://stalw.art/) (Rust), [Mox](https://github.com/mjl-/mox) (Go), [Maddy](https://maddy.email/) (Go), [WildDuck](https://wildduck.email/) (Node/MongoDB), [Postal](https://postalserver.io/) (Ruby/Go), [Haraka](https://haraka.github.io/) (Node)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | **Adopted:** Go `emersion/*` protocol patterns, JMAP-first UX (`Stalwart`), single-admin wizard (`Mox`), outbound webhook/API telemetry (`Postal`). **Rejected:** MongoDB dependency (`WildDuck`), custom unbattle-tested IMAP/MTA rewrites.                                                                                                                                                                                                               |
| **Classic Linux Mail Suites** | [Zimbra 10.1](https://www.zimbra.com/), [Proxmox Mail Gateway 9.x](https://www.proxmox.com/), [iRedMail](https://www.iredmail.org/), [Mailcow](https://mailcow.email/), [Mailu](https://mailu.io/), [Modoboa](https://modoboa.org/), [Mail-in-a-Box](https://mailinabox.email/), [Docker-Mailserver](https://docker-mailserver.github.io/docker-mailserver/latest/), [Simple NixOS Mailserver](https://github.com/nix-community/simple-nixos-mailserver), [Qmailtoaster](https://qmailtoaster.org/), [Postfix](https://www.postfix.org/), [Exim](https://www.exim.org/), [Cyrus IMAP](https://www.cyrusimap.org/), [Apache James](https://james.apache.org/)                                                                                                                                                                                                                                                                                                                                                                                                           | **Adopted:** **Postfix 3.11.8 + Dovecot 2.4.5 + Rspamd 4.3.0 + ClamAV** (`Mailcow`/`iRedMail` maturity without forced Docker lock-in), PMG 9.x `Who`/`What`/`When`/`Action` rule model + Tracking Center + Quorum/HA, Zimbra COS/DL/HSM/Briefcase/GAL. **Rejected:** Exim recurring RCE history, Java/Jetty (`Zimbra`/`James`) bloat & log-injection CVEs, Python/Django WSGI memory overhead (`Modoboa`/`Mailu`).                                         |
| **Groupware & Webmail**       | [SOGo](https://www.sogo.nu/), [EGroupware](https://www.egroupware.org/), [Group-Office](https://www.group-office.com/), [Kolab](https://kolab.org/), [Citadel](https://www.citadel.org/), [Horde](https://www.horde.org/apps/webmail/), [Tine 2.0](https://www.tine-groupware.com/), Roundcube `1.7.x`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | **Adopted:** CalDAV/CardDAV/VTODO standards (`SOGo`/`Kolab` without ActiveSync PHP leaks), native SPA JMAP UX. **Rejected:** Legacy PHP/ExtJS monoliths (`Horde`, `Tine`, `Group-Office`), unpatched Roundcube XSS/deserialization patterns (`CVE-2025-49113`, `CVE-2025-68461`).                                                                                                                                                                          |
| **Control Panels & UI Craft** | [HestiaCP](https://github.com/hestiacp/hestiacp), [CyberPanel](https://github.com/usmannasir/cyberpanel), [Virtualmin GPL](https://github.com/virtualmin/virtualmin-gpl), [Webmin](https://github.com/webmin/webmin), [Froxlor](https://github.com/Froxlor/Froxlor), [ISPConfig 3](https://git.ispconfig.org/ispconfig/ispconfig3), [BlueOnyx](https://github.com/BlueOnyx/BlueOnyx), [Sentora](https://github.com/sentora/sentora-core), [Vesta](https://github.com/serghey-rodin/vesta), [MyVesta](https://github.com/myvesta/vesta), [Kloxo](https://github.com/mustafaramadhan/kloxo), [Jabali Panel](https://github.com/shukiv/jabali-panel), [1Panel](https://github.com/1Panel-dev/1Panel), [Ajenti](https://github.com/ajenti/ajenti), [Cockpit](https://github.com/cockpit-project/cockpit), [OpenPanel](https://github.com/stefanpejcic/OpenPanel), [Webinoly](https://github.com/QROkes/Webinoly), [Boz Libre Hosting Panel](https://gitpull.it/source/boz-libre-hosting-panel.git) ([mirror](https://github.com/valerio-bozzolan/boz-libre-hosting-panel)) | **Adopted:** `Cockpit`/Go daemon socket patterns, ISPConfig server-worker decoupling, Virtualmin multi-domain quotas, minimal JS attack surface philosophy (`Boz Libre`, hosted on `gitpull.it`). **Rejected:** Root-owned PHP scripts invoking `sudo`/shell (`CyberPanel` `CVE-2024-51567`, `HestiaCP` `CVE-2026-43633`, `Vesta`/`Kloxo`/`Sentora` unmaintained paths), spoofable proxy headers (`HestiaCP` `CVE-2026-43634`, `1Panel` `CVE-2025-66508`). |
| **Container / PaaS Panels**   | [CapRover](https://github.com/caprover/caprover), [Coolify](https://github.com/coollabsio/coolify), [Dokku](https://github.com/dokku/dokku), [Dokploy](https://github.com/Dokploy/dokploy), [Komodo](https://github.com/moghtech/komodo), [YunoHost](https://github.com/YunoHost/yunohost), [Umbrel](https://github.com/getumbrel/umbrel)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | **Adopted:** Automated ACME TLS + webhook rollback ergonomics (`Coolify`/`Dokploy` DX) + LDAP SSO integration (`YunoHost`). **Rejected:** Arbitrary SSH/Docker command execution from web request params (`Coolify` `CVE-2025-66209..66213`, `Dokploy` `CVE-2026-72740`).                                                                                                                                                                                  |

---

## 3. Architecture and Dependency Analysis

### 3.1 Architecture Decision Records (`ADR-001` – `ADR-005`)

- **ADR-001 — Core Control Plane Language: Go `1.26` (`CGO_ENABLED=0`) over Rust:**
  - Directly reuses `SparkPanelHost`'s battle-tested `panel-agent` (`SO_PEERCRED`), `execsafe.RunDirect`, `openat2_linux.go`, `netfetch.SafeHTTP`, `cgroups v2`, and Restic drivers without rewriting OS primitives from scratch.
  - Native Go libraries (`emersion/go-smtp`, `emersion/go-imap/v2`, `emersion/go-message`, `emersion/go-webdav`, `go-jmap`, `pgx/v5`, `chi/v5`, `google.golang.org/grpc`) cover JMAP, CalDAV/CardDAV/WebDAV, and PMG policy milters cleanly with fast static builds (`GOAMD64=v2` for Debian/Ubuntu/EL9, `v3` for EL10, plus `arm64`).
- **ADR-002 — Hybrid Mail Core (Proven Wire Engines + Go Collaboration/Gateway Plane):**
  - Combines **Postfix 3.11.8** + **Dovecot 2.4.5** + **Rspamd 4.3.0** + **ClamAV 1.4.7 LTS / 1.5.5** for battle-tested SMTP/IMAP/filtering wire handling with a Go-native layer delivering **PMG Object Rules + Milter**, **Unified Message Tracking Center**, **JMAP (`RFC 8620/8621`) + Web Push**, **CalDAV/CardDAV/Briefcase**, and the **Shared Inbox Collaboration Engine**.
- **ADR-003 — Unified Frontend System (`SparkPanelHost` Bento + AdminLTE CRUD Ergonomics):**
  - Uses **React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Lucide + Chart.js + Monaco + xterm.js + DOMPurify + i18next** instead of mixing Bootstrap 5/AdminLTE 4 jQuery CSS (`SparkDNS-Manager`) with Tailwind v4. Preserves **OLED Dark (`#09090B`/`#121215`)** and **WCAG AAA Light (`#F8FAFC`/`#FFFFFF`)** themes, `InfoBox`, `PanelCard`, `DataTable`, `AccountXRayDrawer`, and `CommandPalette` (`Cmd+K`) with strict zero-CDN CSP.
- **ADR-004 — Multi-Distro Packaging & Pinned Omnibus `thirdparty/` Mail Stage:**
  - Builds native **`.deb`** (Debian 12/13, Ubuntu 24.04/26.04) and **`.rpm`** (EL9/EL10) packages plus a pinned `thirdparty/` source build stage (especially ensuring uniform **Dovecot 2.4.5** and **Postfix 3.11.8** where OS repos lag on 2.3) backed by Synapse/CycloneDX SBOMs and SHA-256 verification.
- **ADR-005 — Mobile Sync Strategy (JMAP/DAV/IMAP IDLE + Optional Isolated EAS Bridge):**
  - Primary MVP mobile push uses **IMAP IDLE + JMAP SSE/VAPID Web Push + CalDAV/CardDAV** + Autoconfig/Autodiscover/`.mobileconfig`/QR; enterprise Exchange ActiveSync (`EAS 16.1`) operates as an isolated bridge service (`sparkmail-eas-bridge`) with proxy timeouts tuned `> 1800s` to prevent iOS `Ping` HBI drops.

### 3.2 Zero-Trust Dual-Plane Topology & Monorepo Architecture

```text
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│                               CLIENT & PROTOCOL EDGE TIER                                │
│ • Admin Console SPA (:19443) · Webmail/Collab SPA (:2083) · Strict Coraza WAF >= v3.8.1  │
│ • SMTP (:25) / SMTPS (:465) / Submission (:587) · IMAP/IMAPS (:143/:993) · POP3 (:995)   │
│ • ManageSieve (:4190) · JMAP (/jmap) · Cal/Card/Briefcase DAV (/dav/*) · .well-known/*   │
└───────────────────────────────┬────────────────────────────────┬─────────────────────────┘
                                │ HTTPS / REST / WS / JMAP / DAV │ Mail Wire Traffic
┌───────────────────────────────▼────────────────────────────────▼─────────────────────────┐
│ UNPRIVILEGED CONTROL & COLLAB PLANE (`sparkmail-web` — User: `sparkmail`, Zero Caps)     │
│ • Go 1.26 (Chi, JMAP, go-webdav, PMG Rule Engine, Tracking Center, Shared Inbox Engine)  │
│ • Systemd: CapabilityBoundingSet= , NoNewPrivileges=yes, ProtectSystem=strict, PrivateTmp│
│ • Storage: PostgreSQL 17/18 (`pgx/v5`) + SQLite WAL option + S3/POSIX Content-Addressed   │
└───────────────────────────────┬──────────────────────────────────────────────────────────┘
                                │ gRPC over `/run/sparkmail/agent.sock` (SO_PEERCRED UID)
┌───────────────────────────────▼──────────────────────────────────────────────────────────┐
│ PRIVILEGED SYSTEM DAEMON (`sparkmail-agent` — Root Zero-Shell Orchestrator)              │
│ • NO `/bin/sh -c` — Strict `execsafe.RunDirect` + `unix.Openat2` (`RESOLVE_BENEATH`)     │
│ • Config Validators BEFORE Reload (`postfix check`, `doveconf -n`, `rspamadm configtest`)│
│ • Manages Postfix 3.11.8, Dovecot 2.4.5, Rspamd 4.3, ClamAV, PDNS, ACME, nftables, Restic│
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Database Schema (`34 Tables` Across 5 Subsystems):** Identity/RBAC/COS (`organizations`, `domains`, `domain_aliases`, `classes_of_service`, `accounts` + `locale`/`theme`, `account_identities`, `roles_permissions`, `auth_devices`, `user_sessions`), Mail Core (`aliases`, `distribution_lists`, `distribution_list_members`, `mailboxes`, `threads`, `messages`, `attachments`, `sieve_scripts`, `vacations`), Shared Inbox (`shared_inboxes`, `shared_inbox_members`, `assignments`, `internal_comments`, `presence_indicators`, `shared_drafts`, `team_templates`, `auto_assignment_rules`), Groupware (`calendars`, `calendar_events`, `address_books`, `contacts`, `tasks`, `briefcase_files`, `briefcase_versions`, `briefcase_share_links`), and Gateway/Ops (`gateway_rule_objects`, `gateway_rules`, `transport_maps`, `quarantine_items`, `mail_tracking_events` partitioned, `mail_queue_snapshots`, `throttle_policies`, `blacklist_whitelist_entries`, `audit_logs` hash-chained, `backup_jobs`, `cluster_nodes`).

### 3.3 Verified Dependency Audit Matrix (Local Repos)

| Repository                               | Manifest & Key Dependencies Verified                                                                                                                                                                                                                                                                                             | Audit Classification & Compatibility Observations                                                                                                                                                                               |
| :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **SparkPanelHost**                       | `backend/go.mod`: Go `1.26.0`, `chi/v5 v5.5.0`, `grpc v1.85.0`, `protobuf v1.36.12`, `golang.org/x/crypto v0.59.0`, `x/net v0.63.0`, `modernc.org/sqlite v1.63.0`, `creack/pty v1.1.24`, `gorilla/websocket v1.5.4-0.20240701034025-d67f41855da4`                                                                                | **`VERIFIED` / `REQUIRING IMPROVEMENT`:** Zero PostgreSQL driver in `go.mod` despite PostgreSQL stubs; pre-release/pseudo-version `gorilla/websocket` should move to tagged release or `coder/websocket`.                       |
| **SparkPanelHost**                       | `frontend/package.json`: `react ^19.3.1`, `vite ^8.4.0`, `typescript ^7.0.2`, `tailwindcss ^4.3.5`, `i18next ^27.2.9`, `monaco-editor ^0.58.0`, `@xterm/xterm ^6.0.0`, `dompurify ^3.5.0` override                                                                                                                               | **`VERIFIED` / `STABLE`:** Offline-bundled assets (zero CDN) + `dompurify` override; `SparkMailServer` adds `@tanstack/react-virtual` (100k+ thread list) and `lucide-react`.                                                   |
| **SparkDNS-Manager**                     | `composer.json`: `php >=8.1`, `codeigniter4/framework ^4.7.6`, `spomky-labs/otphp ^11.4.3`, `onelogin/php-saml ^4.3.1`, `directorytree/ldaprecord ^3.8\|\|^4.1`, `league/oauth2-client ^2.7`, `firebase/php-jwt ^7.0`, `mikepultz/netdns2 ^2.0`; `package.json`: `admin-lte 4.10.2`, `bootstrap 5.3.9`, `@xterm/*` beta-333..339 | **`VERIFIED` / Reference Patterns:** Strong PHP `8.4` SAML/LDAP/OIDC/TOTP stack; `@xterm/*` `0.3.0-beta.*` / `6.1.0-beta.339` locks work in `SparkDNS-Manager` offline build, but `SparkMailServer` uses stable React `^6.0.0`. |
| **PowerDNS-Admin-PHP & PHP-PDNSManager** | `PHP >=8.1`, PHPStan L8 (`^1.11` / `^2.2`), Psalm (`^6.0` / `^7.3`), PHPUnit (`^10.5` / `^11.0`), `nyholm/psr7 ^1.8`, `monolog/monolog ^3.5`                                                                                                                                                                                     | **`VERIFIED` / Reference Patterns:** `PowerDNS-Admin-PHP` demonstrates zero-dependency PDO + DNSSEC/Cluster traits; `PHP-PDNSManager` cleaned MySQL-only SQL (`ON UPDATE`, `INSERT IGNORE`) to portable ANSI SQL.               |
| **CI/CD Toolchains**                     | `.github/workflows/*.yml`: `actions/checkout@v7`, `setup-go@v7`, `setup-node@v7`, `buf-action@v1`, `actionlint@v1.7.12`, `gosec`, `govulncheck`, `golangci-lint-action@v9`, `codeql-action@v4`, `megalinter@v10`                                                                                                                 | **`VERIFIED` / `REQUIRING IMPROVEMENT`:** Comprehensive multi-scanner pipeline, but `ci-security.yml:32` disables `gosec` rules `G301,G302,G304,G306` globally instead of scoped `#nosec` comments.                             |

---

## 4. Code Audit Findings

Every finding below was directly observed in source files during the read-only audit (`file:line` verified unless marked `POTENTIAL` or `UNVERIFIED`).

### 4.1 `SparkPanelHost` Go Backend, Mail Drivers, Installer & Frontend Findings

| Finding ID     |   Severity   | Classification | Repository & Exact Location                                                                                                                                | Technical Evidence & Root Cause                                                                                                                                                                                                                                                                                                                                                                             | Impact & Required Remediation in `SparkMailServer`                                                                                                                                                                                                                                                                                      |
| :------------- | :----------: | :------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AUD-SPH-01** | **CRITICAL** | `VERIFIED`     | `SparkPanelHost/backend/internal/agent/drivers/mail.go:201,267` & `mail_antispam.go:272`                                                                   | `SyncMailbox` (`content, _ := os.ReadFile(usersFile)`), `SyncMailAlias` (`postfixVirtualPath`), and `syncCatchallAlias` (`virtPath`) discard all `os.ReadFile` errors silently.                                                                                                                                                                                                                             | Any transient `EACCES`/`EIO` error causes empty slice rewrite, **wiping all existing Dovecot users or Postfix aliases**! Fail closed unless `errors.Is(err, os.ErrNotExist)`, take flock, and store truth in PostgreSQL.                                                                                                                |
| **AUD-SPH-02** | **CRITICAL** | `VERIFIED`     | `SparkPanelHost/backend/internal/agent/drivers/mail.go:332-350,365-368,185-224`                                                                            | `DeleteMailDomainResources` calls `removeMatchingLines` using substring check `strings.Contains(trimmed, needle)` (`mail.go:340`). Also `SyncMailbox` never writes `virtual_mailbox_maps` (`line 45`), while `active == false` deletes the user entry instead of locking login.                                                                                                                             | Deleting `mail.com` erases `sub.mail.com` / `gmail.com`; deleting `bar.com` erases `@bar.com.org` and foreign aliases forwarding to `@bar.com`! Replace with exact domain token / RHS `@domain` suffix matching; implement explicit `{LOCKED}` / `nologin` flag + `virtual_mailbox_maps` sync.                                          |
| **AUD-SPH-03** | **CRITICAL** | `VERIFIED`     | `SparkPanelHost/backend/internal/agent/drivers/mail_antispam.go:409-417`                                                                                   | `ManageAutoresponder` sanitizes `*/` instead of RFC 5228 dot-stuffing inside Sieve `text:\n...\n.\n;` multiline blocks, AND creates `sieveDir` (`0750`), `vacation.sieve` (`0640`), and `vacation.svbin` via `sievec` as `root:root` with zero `chown 5000:5000`.                                                                                                                                           | **Sieve Script Injection (`CWE-94`)**: `\n.\n;\nredirect "evil@ext";` breaks out of the text literal; plus `vmail` UID `5000` cannot read/compile `root`-owned `0750/0640` Sieve files. Escape lone dot lines (`^.$` -> `..`) or use `encoded-character` / compiler validation, and enforce `chown -R 5000:5000` + `sievec` as `vmail`. |
| **AUD-SPH-04** |   **HIGH**   | `VERIFIED`     | `SparkPanelHost/backend/internal/web/api/handlers_extended.go:1282-1305` & `recipes/webmail/roundcube.yaml:1-30`                                           | `RoundcubeSSOToken` only checks `strings.HasSuffix(..., "@"+dom.DomainName)` (never checks DB mailbox existence/local-part syntax), reuses `getPanelEncryptionKey()` for HMAC (`CWE-326`), leaks `_sso_email`/`_sso_sig` in GET URL (`CWE-598`), and `roundcube.yaml` installs vanilla `1.7.7` with zero SSO plugin.                                                                                        | Enables unauthorized domain suffix confusion, key-reuse cryptographic risk, URL log credential leakage, and non-functional SSO. Replace in `SparkMailServer` with first-party session/JMAP SSO via short-lived POST/one-time cookie token (`HKDF` subkey) and verify active non-suspended account.                                      |
| **AUD-SPH-05** |   **HIGH**   | `VERIFIED`     | `SparkPanelHost/backend/internal/agent/drivers/config_editor.go:232-243,304-315,366` & `posture.go:55`                                                     | `ValidateServiceConfig` & `runNativeServiceConfigTest` return `nil` (zero validation) for `postfix`, `dovecot`, `rspamd`, and `pdns` before saving + reloading services; line `366` uses substring `strings.HasPrefix(testFile, dir)` instead of `filepath.Rel`; Debian-only paths (`/etc/php/...`, `/etc/nginx/sites-enabled`) break EL9/EL10.                                                             | Invalid config edits crash live mail/DNS services on `systemctl reload`. Implement pre-commit `postfix check`, `doveconf -n`, `rspamadm configtest`, and `pdnsutil check-all-zones`, use `filepath.Rel`, and abstract paths per distro family.                                                                                          |
| **AUD-SPH-06** |   **HIGH**   | `POTENTIAL`    | `SparkPanelHost/backend/internal/agent/drivers/mail_antispam.go:739-765` & `installer/install.sh:580`                                                      | `redeliverQuarantinedMessage` re-injects `.eml` via `/usr/sbin/sendmail -i -- <rcpt>`, while `install.sh:580` sets `non_smtpd_milters = inet:127.0.0.1:11332` globally (no `pickup` `-o receive_override_options=no_milters` check visible in `install.sh`). `listRspamdHistoryEntries` (`line 624`) filters RFC Message-IDs through `quarantineIDRegex` and mixes metadata-only rows lacking `.eml` files. | Releasing quarantined spam can enter a **postfix pickup -> rspamd re-quarantine loop**, or fail on history-only items missing `.eml` spool files. Use Dovecot LMTP direct delivery or dedicated non-milter loopback listener (`:10025`) with audit trail.                                                                               |
| **AUD-SPH-07** |   **HIGH**   | `VERIFIED`     | `SparkPanelHost/backend/internal/web/store/store.go:58-95`                                                                                                 | `ResolveDatabaseBackend` detects `postgresql://` DSNs, yet `NewStore` ignores `backend` and hardcodes `sql.Open("sqlite", ...)` with SQLite `_pragma=...` query strings; migrations check only version name without hash-drift warning (`line 123`).                                                                                                                                                        | Prevents horizontal/concurrent mail workloads from running on PostgreSQL `17/18`. Build dual SQLite/PostgreSQL dialect repository (`pgx/v5` pool + migration checksum guard).                                                                                                                                                           |
| **AUD-SPH-08** |   **HIGH**   | `VERIFIED`     | `SparkPanelHost/installer/install.sh:498-521`, `installer/mail/sieve-spam.sieve`, `installer/mail/learn-ham.sh`                                            | `99-sparkpanel.conf` omits mandatory Dovecot 2.4 `dovecot_config_version` / `dovecot_storage_version` (while Debian 12/EL9 ship Dovecot 2.3); `dkim_signing.conf` only wires `.rsa.key` (skipping Ed25519 keys generated by `mail.go`); `learn-spam.sh` reads `/etc/sparkpanel/rspamd-controller.pass` as `vmail` (`5000`); `sieve-ham` rule is absent.                                                     | Causes Dovecot startup syntax failure across distros, drops Ed25519 signing, and risks Bayes IMAPSieve permission failures. Pin Dovecot `2.4.5` via `thirdparty/`, add explicit Ed25519 Rspamd signing, and isolate learn socket ACLs.                                                                                                  |
| **AUD-SPH-09** |  **MEDIUM**  | `VERIFIED`     | `SparkPanelHost/backend/internal/agent/drivers/database.go:106-158`                                                                                        | `createPostgresDatabase` and `CreateDatabase` pass raw SQL containing `dbPassword` inside `-e` / `-c` command arguments (`mariadb -e`, `psql -c`), exposing DB passwords in `/proc/<pid>/cmdline` (`CWE-214`).                                                                                                                                                                                              | Local users inspecting `ps`/proc during provisioning can observe temporary DB secrets. Pipe DDL via stdin (`execsafe.RunDirectWithInput`) or temporary `0600` `.pgpass`/env.                                                                                                                                                            |
| **AUD-SPH-10** |  **MEDIUM**  | `VERIFIED`     | `SparkPanelHost/backend/internal/web/api/middleware.go:240-246` & `handlers.go:171-173`                                                                    | `isHTTPSRequest` trusts arbitrary `X-Forwarded-Proto: https` headers without trusted proxy validation (`CWE-348`), whereas `clientIPFromRequest` ignores `X-Forwarded-For` entirely (collapsing all proxied logins onto `127.0.0.1` in `LoginLimiter`).                                                                                                                                                     | Placing the panel behind Nginx turns `LoginLimiter` into a single-IP global lockout DoS; untrusted callers can spoof `X-Forwarded-Proto`. Implement symmetric trusted-CIDR `TrustedProxyResolver` (modeled on `SparkDNS-Manager`).                                                                                                      |
| **AUD-SPH-11** |  **MEDIUM**  | `VERIFIED`     | `SparkPanelHost/frontend/src/styles/tokens.css:55` vs `docs/04:10`; `ServicesPage.tsx:78`; `installer/nftables/sparkpanel.nft:29-53`; `ci-security.yml:32` | Doc/code mismatch (`--border-subtle: #cbd5e1` vs `#E2E8F0` doc); UI/docs advertise `PowerDNS 5.1.4+` (vulnerable prior to `5.1.5`–`5.1.7`); `sparkpanel.nft` omits ManageSieve `:4190` and flushes runtime `@blocked_ipv4` sets on reload; `ci-security.yml` globally excludes `G301,G302,G304,G306`.                                                                                                       | Remediate in `SparkMailServer` baseline: align tokens/docs, enforce `PowerDNS >= 5.1.7`, add ManageSieve `:4190` + state reconciliation after nftables reload, and restore full `gosec` rule enforcement.                                                                                                                               |
| **AUD-SPH-12** |   **LOW**    | `VERIFIED`     | `SparkPanelHost/backend/internal/agent/drivers/mail_antispam.go:493-496`                                                                                   | Duplicate lines assigning `out.Scanned = st.Scanned; out.Learned = st.Learned;` twice consecutively.                                                                                                                                                                                                                                                                                                        | Clean up in `SparkMailServer` controller telemetry parser and enable strict linter rule against duplicate assignments.                                                                                                                                                                                                                  |

### 4.2 Local PHP, Python, PowerDNS, File Browser & Zimbra Repository Findings

| Repository                                                                |   Severity    | Classification | Exact Location (`file:line`)                                                                                              | Verified Finding & Architectural Lesson for `SparkMailServer`                                                                                                                                                                                                                                                                                                                                                                                          |
| :------------------------------------------------------------------------ | :-----------: | :------------- | :------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **OrbDNS-PDNSAdmin-PHP**                                                  |   **HIGH**    | `VERIFIED`     | `app/Services/PowerDNSClient.php:47-48`; `app/Models/User.php:40`                                                         | Disables TLS peer & host verification (`CURLOPT_SSL_VERIFYPEER => false`, `CURLOPT_SSL_VERIFYHOST => 0`, `CWE-295`); MySQL-only `NOW()` fails on SQLite/PostgreSQL. **Never disable TLS verify in internal mTLS/PDNS clients.**                                                                                                                                                                                                                        |
| **PHP-BindManager**                                                       |   **HIGH**    | `VERIFIED`     | `Routes/system.php:70-79` vs `SECURITY.md:35`                                                                             | Uses string-interpolated `exec($cmd . ' 2>&1', ...)` contradicting `SECURITY.md` zero-`exec()` claim; lacks `$algorithm` allowlist check (`CWE-78` surface). Confirms why **zero-shell argv arrays (`execsafe.RunDirect`)** must be CI-gated.                                                                                                                                                                                                          |
| **PowerDNS-Admin-alsyundawy**                                             |  **MEDIUM**   | `VERIFIED`     | `powerdnsadmin/routes/index.py:565-567,996`; `user.py:167`                                                                | Unconditionally trusts `X-Forwarded-For` (`CWE-290`/`348` IP spoofing on auth logs/rate limits) and uses `hashlib.md5` (`CWE-328`). Supports enforcing `TrustedProxyResolver` + SHA-256/Argon2id.                                                                                                                                                                                                                                                      |
| **SparkDNS-Manager (`v0.6.0`)**                                           | **LOW/INFO**  | `VERIFIED`     | `app/Filters/WafFilter.php:33,38`; `TerminalSandboxService.php:822-875`; `WafService.php:309`; `BackupController.php:193` | Positive reference: uses `TrustedProxyResolver`, `CsrfHeaderFilter`, transactional table allowlists, and Bubblewrap (`bwrap`). Remaining minor debt: bound `getBody()` size before WAF inspection, pin binary paths instead of `which`, replace `sha1($ip)` cache key; do not port PHP `bash -c` pipeline parsing into Go.                                                                                                                             |
| **Spark-NS-Bridge (`v0.4.0`)**                                            | **GOOD/INFO** | `VERIFIED`     | `dnsdash/http.py:138-147`                                                                                                 | Confirmed Python `3.12+` stdlib (not Go); explicitly gates `X-Forwarded-For` behind `NSBRIDGE_TRUST_PROXY=1`, enforces `hmac.compare_digest` & CRLF header scrub (`CWE-113`), and adapts `SparkNotePad` 18 themes at WCAG AAA.                                                                                                                                                                                                                         |
| **File-Directory-Browser (`v4.1.0`)**                                     | **GOOD/INFO** | `VERIFIED`     | `index.php` (`php -l` 0 errors); `DOCNOTE.md:1-60`                                                                        | Clean PSR-12 / PHPStan L9 reference: neutralizes PHP2Shell (`CVE-2026-109618..115560`) via `session.upload_progress.enabled=0`, 8 KB POST limit, `realpath()` + `isPathInsideBase()` jail, per-request CSP nonce, and Xiaomi HyperOS `safe-area-inset-*`.                                                                                                                                                                                              |
| **eradicate-zimbra-malware (`v2.9.7`) & Z2C (`v2.3.0`) & Z2Z (`v1.0.6`)** | **GOOD/INFO** | `VERIFIED`     | `eradicate-zimbra-malware-20260825_v2.9.7.sh:1-100`; `z2c.sh:1-100`; `z2z.sh:1-100`                                       | Zero ShellCheck `-S warning` issues across all 8 primary scripts (`VERIFIED`). Documents active Zimbra threats (`CVE-2026-73570` / `CVE-2024-45519` swatchdog log injection, JSP webshells, `/dev/shm` droppers, `zmfixperms` drift) and migration bugs fixed in `Z2C` (`passwords.ldif` overwrite truncation, unescaped `ham.` regex, `0700` hash dir, `flock`). Directly shapes **Phase 11 Importer** and **Zero-Java/Zero-Swatchdog** architecture. |

---

## 5. Security and Vulnerability Assessment

### 5.1 Upstream Engine & External Panel CVE/CWE Baseline (2024–2026)

| Component / External Reference   | Verified Advisories / CVEs (2024–2026)                                                                                                                                                                                                                          | Root Cause Pattern Observed                                                                                  | Mandatory `SparkMailServer` Structural Control                                                                                                            |
| :------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PowerDNS Authoritative**       | `2026-14` (`CVE-2026-123756`..`123764`, Nov 2026); `2026-13` (`CVE-2026-73206`); `2026-11` (`CVE-2026-52682`)                                                                                                                                                   | Advisories affecting versions prior to `5.1.5` / `5.1.7+`                                                    | Enforce minimum supported floor **`PowerDNS Authoritative >= 5.1.7`** (`P0` bump from `SparkPanelHost`'s `5.1.4+`) + CI advisory check.                   |
| **Dovecot `2.4.x`**              | `CVE-2026-24031`, `CVE-2026-27860`, `CVE-2026-73208`, `CVE-2026-33604`, `CVE-2025-59031`, `CVE-2025-30189`, `CVE-2025-59028`, `CVE-2026-27857`, `CVE-2026-33263`, `CVE-2026-42391`                                                                              | `auth_username_chars` bypass, OAuth2 token checks, Sieve redirect CRLF, `decode2text.sh` symlink, auth cache | Strict `auth_username_chars` allowlist, pinned `Dovecot 2.4.5+` patches, remove unsafe `decode2text` shell script, Sieve CRLF & dot-stuffing.             |
| **Postfix & Exim**               | Postfix `CVE-2026-43964`, `CVE-2023-51764` (SMTP smuggling); Exim `CVE-2026-45185`, `CVE-2026-94054`, `CVE-2026-94057`, `CVE-2025-67896`, `CVE-2024-39929`                                                                                                      | Pipelined bare-LF SMTP smuggling, Exim parsing/memory flaws                                                  | Standardize on **Postfix `3.11.8`** (not Exim) with strict `smtpd_forbid_bare_newline = normalize` (`enforce` on port `25`/`587`).                        |
| **Coraza WAF**                   | `CVE-2026-107825` (`<= v3.8.0`), `CVE-2025-29914` (`< v3.3.3`)                                                                                                                                                                                                  | Path/double-slash URI normalization bypass & parser mismatch                                                 | Enforce **`Coraza >= v3.8.1`** + Nginx strict URI normalization (`merge_slashes on`) ahead of Coraza SPOA evaluation.                                     |
| **Roundcube & Webmail**          | `CVE-2026-48842`, `CVE-2026-126813`, `CVE-2025-49113` (deserialization RCE), `CVE-2025-68461` (SVG XSS), `CVE-2024-42009`                                                                                                                                       | PHP session deserialization, malicious HTML/SVG XSS in email bodies                                          | Eliminate PHP webmail as primary client; Go server sanitizer + frontend `DOMPurify` + sandboxed `<iframe>` (`CSP script-src 'none'`) + block SVG scripts. |
| **Zimbra Collaboration**         | `CVE-2026-73570`, `CVE-2024-45519` (`postjournal`/SMTP log-injection RCE)                                                                                                                                                                                       | Unsanitized log lines executed by `swatchdog`, Jetty JSP webshells                                           | **Architecturally eliminated:** zero `swatchdog` log-pipe hooks, zero Java/Jetty/JSP webroot, read-only embedded Go static SPA bundle.                    |
| **External Hosting/PaaS Panels** | `CyberPanel` (`CVE-2024-51567`, `51378`), `HestiaCP` (`CVE-2026-43633`, `43634`, `2025-30007`), `1Panel` (`CVE-2025-54424`, `66507`, `66508`, `2026-23525`), `Coolify` (`CVE-2025-66209..66213`, `2026-84694`), `Dokploy` (`CVE-2026-72740`, `129991`, `24841`) | Web-to-root command injection (`CWE-78`), spoofable `X-Forwarded-For`/`CF-Connecting-IP`, agent mTLS gaps    | Dual-Plane `SO_PEERCRED`, zero shell strings, trusted-CIDR proxy resolver, per-domain RBAC anti-IDOR, strict input regex/enum checks.                     |

### 5.2 OWASP Top 25 / MITRE CWE Threat & Control Matrix (`SparkMailServer`)

| CWE / OWASP Risk Area                                         | Concrete Attack Scenario in Mail/Collab Suites                                             | Mandatory Engineered Control                                                                                                                      |
| :------------------------------------------------------------ | :----------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| **CWE-78 / CWE-426** (OS Command & Env Injection)             | Web/API/filename metadata injected into `postmap`/`doveadm`/`sievec`/`rspamc`/`restic`     | Zero shell invocation; `execsafe.RunDirect` canonical allowlist + `--` end-of-options + scrubbed `cmd.Env` + `mail.ParseAddress` validation.      |
| **CWE-94** (Code Injection — Sieve & Templates)               | Crafted Vacation text `\n.\n;\nredirect ...` (`AUD-SPH-03`) or team canned-reply SSTI      | RFC 5228 Sieve dot-stuffing + strict `sievec` dry-run as `vmail` before commit; plain non-executing `{{var}}` substitution for templates.         |
| **CWE-79 / CWE-116** (HTML Mail XSS & Tracking)               | Malicious `<svg>`, CSS exfil, tracking pixels, SVG attachments in inbound MIME             | Dual Go HTML allowlist + `DOMPurify` + sandboxed frame + remote images blocked by default + `"internal_comments"` strictly non-SMTP.              |
| **CWE-22 / CWE-59 / CWE-362** (Path Traversal / Symlink Race) | Archive extraction in Briefcase/Backup/Migration escaping tenant quota directory           | `unix.Openat2` (`RESOLVE_BENEATH \| RESOLVE_NO_SYMLINKS`) in UID/GID-dropped subprocess + atomic temp-write/rename via `/var/sparkmail/tmp`.      |
| **CWE-214 / CWE-598** (Secret Exposure Cmdline / URL)         | DB passwords in `psql -c` args (`AUD-SPH-09`), SSO HMAC tokens in URL query (`AUD-SPH-04`) | Stdin/pipe secret delivery (`RunDirectWithInput`), HTTP `Authorization`/`POST`/HttpOnly cookies only, HKDF purpose-separated subkeys (`CWE-326`). |
| **CWE-284 / CWE-639 / CWE-200** (IDOR & Info Leak)            | Domain Admin A editing Domain B, teammate reading foreign Shared Inbox or Internal Note    | Server-side org/domain/inbox ownership + role middleware on every REST, JMAP, WebDAV, CalDAV, CardDAV, and WebSocket subscription handler.        |
| **CWE-290 / CWE-348 / CWE-307** (IP Spoof & Brute Force)      | Spoofed `X-Forwarded-For`/`X-Forwarded-Proto` (`AUD-SPH-10`), IMAP/SMTP spray              | Validated trusted-proxy CIDR list + multi-key rate limiter (`account + src_ip`), TOTP/WebAuthn MFA, and App Passwords for IMAP/DAV.               |
| **CWE-400 / CWE-409** (Zip Bomb & Parser DoS)                 | Deeply nested MIME parts or compressed 10 GB zip bombs crashing mail parser / ClamAV       | Hard `max_mime_depth=16`, decompressed byte/file count caps (`50 MB` / `200` entries per stage), per-domain/user outbound rate limits.            |

---

## 6. Performance and Compatibility Analysis

### 6.1 Multi-Distro Compatibility Matrix (Debian 12/13 · Ubuntu 24.04/26.04 · EL9/EL10)

All mail/OS abstraction rules audited from `SparkPanelHost` (`install.sh`, `config_editor.go`, `build_deb.sh`) MUST replace hardcoded Debian paths with a unified Distro Abstraction Driver (`distro.Profile`):

| Dimension                       | Debian `12` (Bookworm)                                                  | Debian `13` (Trixie)                                             | Ubuntu `24.04 LTS` (Noble)                      | Ubuntu `26.04 LTS` (Resolute)                 | EL `9` (RHEL/Rocky/Alma 9)                                 | EL `10` (RHEL/Rocky/Alma 10)                            |
| :------------------------------ | :---------------------------------------------------------------------- | :--------------------------------------------------------------- | :---------------------------------------------- | :-------------------------------------------- | :--------------------------------------------------------- | :------------------------------------------------------ |
| **Package & Architecture**      | `.deb` (`amd64` v1/v2, `arm64`)                                         | `.deb` (`amd64` v1/v2, `arm64`)                                  | `.deb` (`amd64` v1/v2, `arm64`)                 | `.deb` (`amd64` v1/v2, `arm64`)               | `.rpm` (`x86_64` v2 + EPEL+CRB, `aarch64`)                 | `.rpm` (`x86_64-v3` `GOAMD64=v3`, `aarch64`)            |
| **Dovecot 2.4.5 Compatibility** | Distro ships 2.3 -> **Pin `thirdparty/` 2.4.5**                         | Native 2.4.x / Pin `2.4.5`                                       | Distro ships 2.3 -> **Pin `thirdparty/` 2.4.5** | Native 2.4.x (`99-sparkpanel.conf` fix req.)  | Distro ships 2.3 -> **Pin `thirdparty/` 2.4.5**            | Native/Pin `2.4.5` (`doveconf -n` verified)             |
| **Service Unit & Config Paths** | `/etc/nginx/sites-enabled`, `redis-server`, `/etc/mysql/mariadb.conf.d` | Same + **`/tmp` is RAM `tmpfs` (MUST use `/var/sparkmail/tmp`)** | Same + AppArmor profile (`aa-status`)           | Native Dovecot 2.4 (`dovecot_config_version`) | `/etc/nginx/conf.d`, **`valkey`/`redis`**, `/etc/my.cnf.d` | `/etc/nginx/conf.d`, **`valkey` default**, OpenSSL 3.5+ |
| **MAC & Firewall Engine**       | `nftables` (AppArmor optional)                                          | `nftables` + AppArmor                                            | `nftables` + AppArmor Enforce                   | `nftables` + AppArmor Enforce                 | **`firewalld` (`nftables` backend) + SELinux `Enforcing`** | **`firewalld` + SELinux `Enforcing` (`sparkmail.pp`)**  |
| **PHP Optional Webmail Slot**   | `php8.3`–`8.5` (Ondřej repo if needed)                                  | `php8.4`–`8.6`                                                   | `php8.3`–`8.6` (PPA)                            | `php8.5`–`8.6`                                | Remi RPM (`/etc/opt/remi/php85`)                           | Remi EL10 RPM (`/etc/opt/remi/php85`)                   |

### 6.2 Performance & Scalability Bottlenecks Audited

1. **Flat File Map Locking Bottleneck (`SparkPanelHost/drivers/mail.go:185-278`, `VERIFIED`):**
   - `SyncMailbox` and `SyncMailAlias` rewrite entire `/etc/dovecot/users` and `/etc/postfix/virtual` files + run `postmap` on every single change (`O(N)` per mutation + race risk if concurrent gRPC calls occur).
   - **Remediation:** Protect file maps with per-file mutex + `flock`, AND move Postfix/Dovecot lookup paths on instances with `> 1,000` mailboxes/aliases to native indexed **PostgreSQL/SQLite `pgsql:`/`sqlite:` lookups or LMDB** with cached local workers (`proxymap`).
2. **Quota Fallback Directory Walk (`mail_antispam.go:341-385`, `VERIFIED`):**
   - When `doveadm` fails, `GetMailboxQuotaUsage` walks every file in `/var/vmail/<domain>` synchronously inside the HTTP/gRPC request path (`O(total_messages)` disk I/O stall on large mailboxes).
   - **Remediation:** Persist Dovecot `quota_dict` in PostgreSQL/Redis (`quota:count`/`sql` dict) + enforce bounded worker refresh and timeout budgets.
3. **Unbounded Event Growth & Memory Caps (`mail_tracking_events`, MIME/ClamAV, WASM):**
   - High-volume gateways generate millions of Postfix/Rspamd log events monthly. Partition `mail_tracking_events`, `audit_logs`, and `telemetry_snapshots` by month (`PostgreSQL declarative range partitioning`), batch-ingest logs cleanly, cap streaming MIME parsing (`io.LimitReader`), and use `@tanstack/react-virtual` in Webmail so scrolling 100k+ threads remains `< 16ms/frame`.

### 6.3 Complete Enterprise Feature Parity Matrix (1:1 Zimbra + iRedMail + PMG + Shared Inbox)

| Subsystem                          | Target Capabilities Integrated into `SparkMailServer` (`Must` = MVP `v1.0`, `Should` = `v1.1`, `Could` = `v1.2`)                                                                                                                                                                                                                                                                                                                                    | Primary Inspiration Reference           |
| :--------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------- |
| **Core Directory & Routing**       | Multi-domain, domain aliases, Domain Disclaimers (`Must`); COS Inheritance (`Should`); Static & Dynamic Distribution Lists (`Must`/`Should`), moderation, Send-As/On-Behalf, RFC 8058 Unsubscribe; Mail Rename, Outbound IP Binding, Per-user `sender_bcc`/`recipient_bcc`, Catch-all                                                                                                                                                               | Zimbra 10.1 / iRedMail Pro / PMG        |
| **MTA, IMAP, JMAP & Protocols**    | Postfix `3.11.8` (`25/465/587`), Dovecot `2.4.5` (`IMAP4rev2`, `CONDSTORE`, `QRESYNC`, `IDLE`, `LMTP`, `ManageSieve :4190`), **Go JMAP (`RFC 8620/8621`)** + SSE EventSource + VAPID Web Push (`Must`), Autoconfig/Autodiscover/`.mobileconfig`/QR (`Should`)                                                                                                                                                                                       | Stalwart / Mox / Zimbra 10.1 / Dovecot  |
| **Security, Anti-Spam & Gateway**  | **PMG Proxy/Relay Mode**, `Who`/`What`/`When`/`Action` Object Rule Engine + Go Milter (`Must`), **Recipient Verification** (SQL/LDAP/SMTP probe), **Unified Message Tracking Center**, Rspamd `4.3` Dual-DKIM (`RSA-2048 + Ed25519`), ARC/SPF/DMARC/MTA-STS/DANE, ClamAV `1.5.5`, Attachment Magic-Byte Engine, Per-User/Domain/Global Throttling, Multi-Tenant Quarantine + Isolated Bayes (`Must`), Localized EN/ID Quarantine Digests (`Should`) | PMG 9.x / iRedMail EE / Rspamd          |
| **Archiving, HSM & Compliance**    | MTA/LMTP Journaling, Cross-Mailbox eDiscovery FTS, Folder/COS Retention + **Litigation Hold**, **HSM Volume Tiering** (NVMe -> S3/POSIX `obox_fs`), **Internal Mail Recall**, S/MIME Encrypt/Sign/Verify (`Should` / `Could`), SHA-256 Hash-Chained Audit (`Must`), Restic `>=0.20` 3-2-1 Backup & PITR (`Must`)                                                                                                                                    | Zimbra 10.1 / Mailcow / SparkPanelHost  |
| **Groupware & Shared Inbox**       | **CalDAV** (`RRULE`, `iTIP`/`iMIP`, Room/Equipment Resources, Free/Busy), **CardDAV + GAL**, **Tasks VTODO**, **Briefcase WebDAV** (Versioning + Attachment-to-Link + PDF/Markdown Preview), **Shared Inbox** (`viewer`/`replier`/`manager` ACLs, Assignment State Machine, Leak-Proof Private Comments `@mentions`, Live WS Collision Indicator, Snooze, Auto-Assign, Team Templates, Shared Drafts, SLA)                                          | Zimbra / SOGo / Spark / Front / Missive |
| **Identity, Auth & Superadmin UI** | Argon2id + Policy, TOTP + WebAuthn Passkeys + App Passwords, Per-Domain LDAP/AD/OIDC/SAML Wizard, Login-As-User Impersonation, Delegated Domain Admins, IP CIDR Login ACL, White-Label Branding, **Bento Admin (`:19443`) & 3-Pane Webmail (`:2083`)** matching `SparkPanelHost` (OLED Dark + WCAG AAA Light, `EN`/`ID` Instant Switch, `Cmd+K`), `sparkmail-cli` (`zmprov`/`zmcontrol` parity), Live Queue/Journal/Config Editor/RBL/DNS Health    | SparkPanelHost / Zimbra / iRedMail EE   |

---

## 7. Existing Feature Assessment

Classification of **all audited existing functionalities** across `SparkPanelHost` (`v0.3.0`) and evaluated sister repositories (`SparkDNS-Manager`, `File-Directory-Browser`, `PowerDNS-Admin-PHP`, `OrbDNS-PDNSAdmin-PHP`, `PHP-BindManager`, `Z2C`, `eradicate-zimbra-malware`), preserving every stable capability via **additive, backward-compatible** evolution:

| Feature / Subsystem                                                   | Repository Reference                                                                     | Audit Status              | Justification & Observed Evidence (`file:line` Verified)                                                                                                                     |
| :-------------------------------------------------------------------- | :--------------------------------------------------------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dual-Plane gRPC `SO_PEERCRED` Isolation**                           | `SparkPanelHost` (`server/peercred*`, `systemd/`)                                        | `STABLE AND FUNCTIONAL`   | Kernel UID check on `/run/panel/agent.sock` + zero-capability `panel-web` unit (`CapabilityBoundingSet=`, `MemoryDenyWriteExecute=yes`). Preserve 100% verbatim.             |
| **Zero-Shell Binary Execution (`execsafe`) & `openat2` Jailed IO**    | `SparkPanelHost` (`execsafe/runner.go`, `fileops/openat2_linux.go`)                      | `STABLE AND FUNCTIONAL`   | Canonical binary allowlist, clean `cmd.Env`, `RESOLVE_BENEATH \| RESOLVE_NO_SYMLINKS` extraction in dropped UID/GID subprocess (`lines 184-208`). Preserve intact.           |
| **Auth Stack (Argon2id, TOTP, WebAuthn Passkeys, CSRF, Hash Audit)**  | `SparkPanelHost` (`web/auth/*`, `middleware.go`)                                         | `STABLE AND FUNCTIONAL`   | Constant-time CSRF double-submit, HttpOnly `SameSite=Strict` cookies, SHA-256 hash-chained `audit_logs`, multi-method MFA + impersonation tracking. Preserve.                |
| **Nginx + Coraza VHost Builder & SSRF-Safe `netfetch`**               | `SparkPanelHost` (`drivers/nginx.go`, `netfetch/safehttp.go`)                            | `STABLE AND FUNCTIONAL`   | Safe dynamic Coraza check, per-domain exclusions via `os.OpenRoot`, public-IP egress validation. Bump Coraza floor to `>= v3.8.1`.                                           |
| **Design Tokens (OLED Dark / WCAG AAA Light) & UI Kit + `i18next`**   | `SparkPanelHost` (`frontend/src/styles/tokens.css`, `components/*`)                      | `STABLE AND FUNCTIONAL`   | Complete zero-CDN React 19 UI primitives (`InfoBox`, `PanelCard`, `Modal`, `CommandPalette`, `AccountXRayDrawer`, `en`/`id` locales, 18-viewport Playwright).                |
| **PHP2Shell Defense, `realpath` Confinement & HyperOS Viewport Meta** | `File-Directory-Browser` (`v4.1.0`)                                                      | `STABLE AND FUNCTIONAL`   | Clean `php -l` syntax, `session.upload_progress.enabled=0`, 8 KB POST cap, streaming SHA-256 hash cache; great PHP reference if optional Roundcube hardening is added.       |
| **Multi-Node PowerDNS Client/Cluster & `TrustedProxyResolver`**       | `PowerDNS-Admin-PHP`, `SparkDNS-Manager`                                                 | `STABLE AND FUNCTIONAL`   | Clean PDO cluster health/latency tracking (`PdnsCluster.php`) and explicit proxy trust resolver (`WafFilter.php:33`) + Bubblewrap (`bwrap`) sandbox patterns.                |
| **Zimbra Malware Forensics & Safe Backup/Migration Bash Suites**      | `eradicate-zimbra-malware`, `Z2C`, `Z2Z`, `zmbackup`                                     | `STABLE AND FUNCTIONAL`   | Clean ShellCheck (`-S warning` 0 issues); battle-tested Zimbra/Carbonio migration logic (`Z2C v2.3.0`) ready to inform `SparkMailServer` migration importer.                 |
| **Mailbox / Alias / Catch-all File Sync & Domain Deletion**           | `SparkPanelHost` (`drivers/mail.go`, `mail_antispam.go`)                                 | `REQUIRING IMPROVEMENT`   | Fixes mandatory before reuse: read-error overwrite guard (`AUD-SPH-01`), exact domain token removal (`AUD-SPH-02`), `{LOCKED}` suspension, `virtual_mailbox_maps`.           |
| **Autoresponder Sieve Builder & Quarantine Release/History**          | `SparkPanelHost` (`drivers/mail_antispam.go:409-417,739-765`)                            | `REQUIRING IMPROVEMENT`   | Must add RFC 5228 dot-stuffing (`CWE-94`), `chown vmail:vmail`, pickup non-milter release bypass (`AUD-SPH-03`, `AUD-SPH-06`), and remove duplicate assignment (`line 495`). |
| **Config Editor Validation, DB Provisioning CLI & Proxy Symmetry**    | `SparkPanelHost` (`config_editor.go`, `database.go`, `middleware.go`)                    | `REQUIRING IMPROVEMENT`   | Add `postfix`/`dovecot`/`rspamd`/`pdns` native validators, EL9/EL10 paths (`AUD-SPH-05`), stdin SQL (`CWE-214`, `AUD-SPH-09`), trusted proxy CIDR checks (`AUD-SPH-10`).     |
| **UI Tokens Doc Sync, PowerDNS Floor, nftables & `ci-security.yml`**  | `SparkPanelHost` (`tokens.css`, `OverviewPage.tsx`, `sparkpanel.nft`)                    | `REQUIRING IMPROVEMENT`   | Sync `#cbd5e1` border doc, raise PowerDNS floor `5.1.4` -> `>=5.1.7`, add port `:4190` + rule reload rehydration, drop global `gosec` rule excludes (`AUD-SPH-11`).          |
| **PostgreSQL Runtime Storage Backend (`NewStore`)**                   | `SparkPanelHost` (`web/store/store.go:58-95`)                                            | `PARTIALLY IMPLEMENTED`   | `ResolveDatabaseBackend` parses `postgresql://`, but `NewStore` only opens `sqlite`; migrations lack SHA-256 drift alerts (`AUD-SPH-07`). Add `pgx/v5` repository.           |
| **Roundcube 1-Click SSO & IMAPSieve Spam/Ham Feedback Loop**          | `SparkPanelHost` (`handlers_extended.go:1282`, `roundcube.yaml`, `installer/mail/`)      | `PARTIALLY IMPLEMENTED`   | HMAC URL generated without companion Roundcube plugin (`AUD-SPH-04`); `sieve-spam.sieve` lacks companion `sieve-ham.sieve` + unprivileged `vmail` learn ACL (`AUD-SPH-08`).  |
| **Dovecot `2.4.5` & Dual Ed25519 DKIM Multi-Distro Installer**        | `SparkPanelHost` (`install.sh:498-521`, `build_deb.sh`)                                  | `PARTIALLY IMPLEMENTED`   | `install.sh` lacks Dovecot 2.4 version headers, Ed25519 Rspamd `dkim_signing.conf` config, and EL9/EL10 RPM + SELinux `Enforcing` build targets (`AUD-SPH-08`).              |
| **Disabled TLS Verify & MySQL-Only SQL in Legacy DNS Panels**         | `OrbDNS-PDNSAdmin-PHP` (`PowerDNSClient.php:47-48`, `User.php:40`)                       | `DEFECTIVE OR DEPRECATED` | Unconditional `CURLOPT_SSL_VERIFYPEER => false` (`CWE-295`) and MySQL-only `NOW()`. Superseded cleanly by `SparkPanelHost` Go `dns.go` & `PowerDNS-Admin-PHP`.               |
| **Direct Shell `exec()` & Raw `X-Forwarded-For` Legacy Patterns**     | `PHP-BindManager` (`Routes/system.php:79`), `PowerDNS-Admin-alsyundawy` (`index.py:565`) | `DEFECTIVE OR DEPRECATED` | String-concatenated `exec()`, raw `X-Forwarded-For` spoofing, `hashlib.md5`, decommissioned SORBS RBL references. **Strictly prohibited in `SparkMailServer`.**              |
| **Overlapping Legacy DNS Repos & Version-Archive PHP Snapshots**      | `PHP-PDNSManager`, `OrbDNS-*`, `File-Directory-Browser/index-v3.*.php`                   | `UNUSED OR REDUNDANT`     | Superseded by `SparkPanelHost` embedded PowerDNS cluster driver + `SparkDNS-Manager`; PHP `bash -c` pipeline sandbox unnecessary in Go Dual-Plane (`execsafe`).              |

---

## 8. New Feature and Improvement Proposals

All enhancements follow an **additive, modular, backward-compatible strategy**, preserving `SparkPanelHost`'s existing SQLite schema, `panel-agent` RPC guarantees, and UI design tokens cleanly while delivering 1:1 enterprise mail collaboration.

| Proposal ID | Category                                 | Justification & Benefit                                                                                                                                                                                          | Affected Components & Dependencies                                                                                                      | Risks & Backward Compatibility                                                                                               | Complexity | Key Acceptance Criteria                                                                                                          |
| :---------- | :--------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- | :--------: | :------------------------------------------------------------------------------------------------------------------------------- |
| **PROP-01** | Audit Hardening Fix                      | Eliminates `AUD-SPH-01`–`03`, `05`–`12` data loss, Sieve CWE-94 injection, proxy lockout DoS, and PowerDNS/Coraza CVEs before launch.                                                                            | `backend/internal/agent/drivers/{mail,mail_antispam,config_editor,database}.go`, `web/api/middleware.go`, `installer/`                  | **Low risk; additive:** preserves `/etc/dovecot/users` & Postfix formats while migrating cleanly.                            |   `[M]`    | Read-error wipe tests fail safe; sibling delete untouched; Sieve injection rejected; all 4 mail/DNS syntax tests run pre-reload. |
| **PROP-02** | Dual-DB + `pgx/v5`                       | Completes `PARTIALLY IMPLEMENTED` PostgreSQL `17/18` support (`AUD-SPH-07`) with SQLite WAL parity and partitioned tracking/audit tables.                                                                        | `backend/internal/web/store/`, `backend/migrations/{postgres,sqlite}/` (depends on `PROP-01`)                                           | **Medium risk:** SQL dialect divergence; mitigated by CI dual-backend integration suite.                                     |   `[M]`    | Identical integration test suite passes against both SQLite WAL and PostgreSQL `17/18`.                                          |
| **PROP-03** | JMAP + DAV + Webmail                     | Replaces broken `RoundcubeSSOToken` (`AUD-SPH-04`) with a unified React 19 + Go JMAP (`RFC 8620/8621`), CalDAV/CardDAV/Tasks/Briefcase collaboration suite + Web Push.                                           | `internal/mail/jmap/`, `internal/dav/`, `frontend/src/pages/webmail/`, `tokens.css` (zero breaking change to Roundcube optional recipe) | **High complexity:** JMAP/CalDAV client quirks; mitigate via Cygnus/Litmus/Thunderbird/Apple Mail suites.                    |   `[L]`    | JMAP batch, VAPID push, CalDAV recurrence/resources, CardDAV GAL, Briefcase versioning & sanitized HTML view pass E2E.           |
| **PROP-04** | PMG Gateway Engine                       | Delivers 1:1 Proxmox Mail Gateway `Who`/`What`/`When`/`Action` rule engine, Go milter, Recipient Verification, Tracking Center, and Cluster HA.                                                                  | `internal/gateway/`, `cmd/sparkmail-worker/`, `frontend/src/pages/admin/gateway/` (depends on `PROP-02`, Postfix/Rspamd/ClamAV)         | **Medium risk:** Before-queue milter latency; enforce context deadlines & fallback `tempfail` policy.                        |   `[L]`    | GTUBE/EICAR blocked; unknown RCPT rejected `550`; Tracking timeline searches correlated logs `< 200ms`.                          |
| **PROP-05** | Shared Inbox Engine                      | Adds Spark/Front-style passwordless team inboxes, assignment states, leak-proof internal `@mentions`, live WebSocket presence, snooze, and SLA.                                                                  | `internal/collab/`, `/ws/v1/stream`, `frontend/src/pages/webmail/SharedInboxPage.tsx`                                                   | **Critical leak risk:** internal note entering SMTP MIME; blocked by distinct table & serializer guard.                      |   `[L]`    | Dual-browser collision presence live; internal comment outbound anti-leak test 100% pass; `en`/`id` localized.                   |
| **PROP-06** | Zimbra/iRedMail Migrator + HSM/Archiving | Leverages `Z2C`/`Zimbra2Zimbra`/`zmbackup` lessons for lossless domain/mailbox/DL/Sieve migration + seamless `SSHA -> Argon2id` post-login upgrade, plus WORM journaling, Litigation Hold, and HSM cold tiering. | `cmd/sparkmail-cli/migrate.go`, `internal/mail/{archive,hsm_worker,ediscovery}.go`, Dovecot Lua/passdb hook                             | **High risk:** corrupting legacy passwords or missing aliases; mitigate via non-destructive dry-run & checksum verification. |   `[M]`    | `Z2C`/`zmbackup` export imports domains, quotas, DLs, Sieve & passwords seamlessly; Litigation Hold prevents physical purge.     |
| **PROP-07** | Multi-Distro & EAS                       | Closes `SparkPanelHost` Debian-only gap (`AUD-SPH-05/08`): builds `.deb`/`.rpm` + pinned `thirdparty/` Dovecot `2.4.5` + SELinux `Enforcing` module + optional isolated EAS Bridge (`>1800s` Ping HBI).          | `thirdparty/`, `packaging/{deb,rpm,selinux,apparmor,systemd}/`, `installer/`, `internal/eas/`                                           | **High risk:** SELinux AVC denials or Dovecot 2.4 breaking directives across 6 distros; gated by container/VM matrix CI.     |   `[L]`    | Zero AVC denials under EL9/EL10 SELinux `Enforcing`; clean mail flow & E2E pass across all 6 distros.                            |

---

## 9. Regression and Risk Analysis

| Risk ID     | Trigger / Affected Subsystem                                                           |   Severity   | Regression Impact on Existing Functionalities                                                                                              | Preventive Guard & Verification Gate                                                                                                      |
| :---------- | :------------------------------------------------------------------------------------- | :----------: | :----------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| **RSK-001** | **Dovecot `2.3` -> `2.4.5` Directive Breakage** across Debian 12 / EL9 vs Ubuntu 26.04 |   **High**   | Mailboxes fail to authenticate or LMTP crashes if `2.4.5` `dovecot_config_version` / `userdb` syntax meets `2.3` binaries (or vice versa). | Pin `Dovecot 2.4.5` in `thirdparty/` on `2.3` distros AND gate every config generation call with `doveconf -n` exit-code `0`.             |
| **RSK-002** | **Sibling-Domain Clobber on Mail Domain Delete** (`AUD-SPH-02`)                        | **Critical** | Deleting `mail.com` could drop `sub.mail.com` mailboxes/forwards or foreign-domain aliases targeting `@mail.com`.                          | Unit + integration regression suite testing sibling domains (`a.com` vs `sub.a.com` vs `xa.com`) before every release tag.                |
| **RSK-003** | **Quarantine Release Re-Scan Loop & Bayes Permission Denial** (`AUD-SPH-06/08`)        |   **High**   | Releasing false-positive mail re-triggers Rspamd quarantine endlessly, or `imapsieve` fails reading `root`-only passfile.                  | Deliver released mail over dedicated non-milter loopback transport; test release + `learn_spam`/`learn_ham` under `vmail` UID.            |
| **RSK-004** | **Stored XSS in Inbound HTML Mail or Internal Comment Leakage** (`CWE-79`)             | **Critical** | Crafted HTML/SVG email steals session cookies or internal `@mention` team notes accidentally transmit to external customers.               | Dual Go + `DOMPurify` sanitizer, strict CSP (`script-src 'self'`), sandboxed viewer frame, plus outbound MIME anti-leak test.             |
| **RSK-005** | **Debian 13 `/tmp` `tmpfs` RAM Exhaustion & Large Attachment OOM**                     |   **High**   | Staging archives, Zimbra tarballs, or `clamd`/MIME streams inside `/tmp` causes kernel OOM kills on 2–4 GB VPS nodes.                      | Force `RESTIC_CACHE_HOME`, staging, and temp uploads into `/var/sparkmail/tmp` (`disk`-backed), never `/tmp`; enforce stream caps.        |
| **RSK-006** | **SELinux `Enforcing` AVC Denials on EL9/EL10**                                        |   **High**   | `panel-agent`, Postfix/Dovecot sockets, Rspamd controller, or `/var/vmail` fail silently with `EACCES` on Rocky/Alma 9/10.                 | Ship compiled `sparkmail.te` -> `sparkmail.pp` policy (`mail_spool_t`, `antivirus_can_scan_system`), assert zero `ausearch` AVCs.         |
| **RSK-007** | **UI Regression: Dual-Language `en`/`id` Overflow & Mobile Clipping**                  |  **Medium**  | Longer Bahasa Indonesia labels clip buttons/drawers on `320px–390px` viewports or Xiaomi HyperOS gesture bars.                             | Automated CI `i18n` key-parity check (`en.json` == `id.json`) + 18-viewport Playwright layout & `scrollWidth <= clientWidth` gate.        |
| **RSK-008** | **Backward-Compatible `SparkPanelHost` Schema / Data Upgrade Breakage**                |   **High**   | Existing `SparkPanelHost` `v0.3.0` SQLite DBs (`001–003` migrations) fail upgrade if column renames break compatibility.                   | Strictly **additive** migrations (`004+`), mandatory pre-migration snapshot + SHA-256 checksum, and down-migration rollback verification. |

---

## 10. Prioritized Release Task List

All audit remediations (`SMS-AUD-*`) and greenfield feature modules (`SMS-001` – `SMS-1306`) are prioritized into four strict tiers (`P0 — CRITICAL`, `P1 — HIGH`, `P2 — MEDIUM`, `P3 — LOW`) with **zero silent assumptions**, full 7-field engineering accountability, explicit regression analysis, and atomic rollback procedures.

### 10.1 Topological Dependency Execution Order (Release Waves)

```text
Wave 0 (Audit & Architecture Gate) : SMS-001..006 -> SMS-AUD-01..05 (Fix Critical Data-Loss & CWE Bugs First)
Wave 1 (Dual-Plane Core & Dual-DB) : SMS-101..106 -> SMS-AUD-06..08 -> SMS-201..207
Wave 2 (Auth, Mail Core & Routing) : SMS-301..306 -> SMS-401..405 -> SMS-501..504
Wave 3 (JMAP, Gateway & Groupware) : SMS-601..605 -> SMS-701..704 -> SMS-801..805 -> SMS-901..906 -> SMS-1001..1005
Wave 4 (Admin & Webmail UI + i18n) : SMS-AUD-09 -> SMS-1101..1110 + SMS-1201..1208
Wave 5 (Multi-Distro, CI & GA)     : SMS-AUD-10 -> SMS-1301..1306 -> Final Authorization & Release Gate
```

---

### 10.2 `P0 — CRITICAL` Release Tasks (Blocking Foundation, Data Safety, Core Security & MVP Wire)

#### Audit Remediation P0 Tasks (Pre-Integration / Immediate Fix Blockers)

- [ ] **SMS-AUD-01 — Harden Mail Map File Reads, Add `flock`, Fix `active=false` & Sync `virtual_mailbox_maps`** `[P0]`
  - **Technical Justification:** `SparkPanelHost` discards `os.ReadFile` errors (`mail.go:201,267`, `mail_antispam.go:272`), drops `virtual_mailbox_maps` updates in `SyncMailbox` (`mail.go:185-224`), and deletes disabled users instead of locking them.
  - **Repository & Affected Files:** `SparkPanelHost/backend/internal/agent/drivers/{mail.go,mail_antispam.go}` (target port: `SparkMailServer/backend/internal/agent/drivers/`).
  - **Dependencies & Complexity:** None · `[S]`
  - **Expected Benefits & Potential Risks:** Eliminates total mailbox/alias wipeouts on transient `EACCES`/`EIO` and properly enables suspended-account bounce/lock semantics (`{LOCKED}` / `nologin`). Risk: none if fail-closed checks distinguish `os.ErrNotExist`.
  - **Regression Impact:** Existing active mailbox provisioning in `mail.go` remains backward-compatible; existing `/etc/dovecot/users` lines preserved.
  - **Acceptance Criteria, Validation & Rollback:** Unit test simulating chmod `0000` `/etc/dovecot/users` returns explicit error without overwriting existing entries; suspended mailbox authenticates as failed while Postfix `virtual_mailbox_maps` retains account routing policy. **Rollback:** Restore pre-sync `.bak.<ts>` map file atomically and re-run `postmap`.

- [ ] **SMS-AUD-02 — Fix Sibling-Domain Clobber in `DeleteMailDomainResources` (`CWE-20` Logic Flaw)** `[P0]`
  - **Technical Justification:** `removeMatchingLines` (`mail.go:332-350,365-368`) uses `strings.Contains(trimmed, needle)`, causing deletion of `mail.com` to erase `sub.mail.com` or `gmail.com` from `virtual_mailbox_domains` and erase foreign forwards targeting `@mail.com`.
  - **Repository & Affected Files:** `SparkPanelHost/backend/internal/agent/drivers/mail.go` -> `SparkMailServer/backend/internal/agent/drivers/mail_maps.go`.
  - **Dependencies & Complexity:** `SMS-AUD-01` · `[S]`
  - **Expected Benefits & Potential Risks:** Guarantees tenant domain isolation during deletion. Risk: malformed legacy lines with comments must still parse cleanly by field splitting (`strings.Fields` / `@domain:` LHS match).
  - **Regression Impact:** Single-domain delete behavior unchanged; prevents collateral outage across co-hosted domains.
  - **Acceptance Criteria, Validation & Rollback:** Regression test provisioning `mail.com`, `sub.mail.com`, `xmail.com`, and `alice@other.org -> bob@mail.com.org`, deleting `mail.com`, asserts 100% preservation of all sibling entries. **Rollback:** Restore map backup from `/var/sparkmail/backups/maps/`.

- [ ] **SMS-AUD-03 — Neutralize Sieve Script Injection (`CWE-94`) & Fix `vmail` Ownership in `ManageAutoresponder`** `[P0]`
  - **Technical Justification:** `mail_antispam.go:409-417` strips `*/` rather than RFC 5228 dot-stuffing inside `text:\n...\n.\n;`, letting crafted input inject Sieve `redirect`/`discard` commands, and creates `sieveDir`/`.svbin` as `root:root` without `chown 5000:5000`.
  - **Repository & Affected Files:** `SparkPanelHost/backend/internal/agent/drivers/mail_antispam.go` -> `SparkMailServer/backend/internal/mail/sieve/`.
  - **Dependencies & Complexity:** None · `[S]`
  - **Expected Benefits & Potential Risks:** Prevents user-supplied vacation bodies from altering delivery flow and fixes runtime `vmail` read/compile failures. Risk: strict `sievec` pre-validation rejects malformed scripts before atomic rename.
  - **Regression Impact:** Clean vacation replies operate identically; adds `vmail` ownership verification.
  - **Acceptance Criteria, Validation & Rollback:** Injection test payload containing `\n.\n;\nredirect "attacker@ext";` is safely dot-stuffed (`\n..\n`), compiles cleanly via `sievec` running under `vmail` (`5000:5000`), and passes ownership check. **Rollback:** Remove broken `.svbin`/`.sieve` and restore prior `.sieve.bak`.

- [ ] **SMS-AUD-04 — Enforce Patched Engine Floors (`Unbound >= 1.26.3`, `Coraza >= v3.8.1`) & Dovecot `2.4.5` Headers** `[P0]`
  - **Technical Justification:** `SparkPanelHost` references `PowerDNS 5.1.4+` (vulnerable to advisories `2026-13`/`2026-14`), omits mandatory `dovecot_config_version` / `dovecot_storage_version` in `install.sh:498-502`, and risks Coraza `CVE-2026-107825` bypass `<= v3.8.0`. SparkMailServer operates as recursive-only resolver via Unbound — authoritative DNS attack surface eliminated.
  - **Repository & Affected Files:** `installer/`, `thirdparty/`, `backend/internal/agent/drivers/posture.go`, `frontend/src/pages/`.
  - **Dependencies & Complexity:** None · `[M]`
  - **Expected Benefits & Potential Risks:** Eliminates known Nov 2026 DNS/WAF CVEs and Dovecot `2.4` boot failures across distros. Risk: older distro packages require pinned `thirdparty/` builds.
  - **Regression Impact:** Upgrades minimum version gates; preserves Dovecot SQL/passwd data schema.
  - **Acceptance Criteria, Validation & Rollback:** `doveconf -n` exits `0` on Debian 12/13, Ubuntu 24.04/26.04, EL9/EL10; `unbound-checkconf` passes; posture check fails if `unbound < 1.26.3` or `coraza < 3.8.1`. **Rollback:** Snapshot VM/package versions before repo upgrade.

- [ ] **SMS-AUD-05 — Eliminate Quarantine Release Re-Scan Loop & Fix `vmail` IMAPSieve Bayes Permissions** `[P0]`
  - **Technical Justification:** `mail_antispam.go:762` calls `/usr/sbin/sendmail` without pickup milter exclusion (`install.sh:580`), risking endless re-quarantine loops; `learn-spam.sh` lacks companion `sieve-ham.sieve` and reads `rspamd-controller.pass` (`root` ACL risk under `vmail`).
  - **Repository & Affected Files:** `backend/internal/agent/drivers/mail_antispam.go`, `installer/mail/`, `installer/postfix/master.cf`.
  - **Dependencies & Complexity:** `SMS-AUD-04` · `[S]`
  - **Expected Benefits & Potential Risks:** Guarantees released false-positives reach Inbox reliably and users dragging mail to/from `Junk` train Rspamd Bayes without ACL errors. Risk: unauthenticated localhost `:10025` must bind strictly `127.0.0.1` (`SO_PEERCRED` or Postfix `authorized_submit_users`).
  - **Regression Impact:** Zero impact on external port `25`/`465`/`587` milter scanning.
  - **Acceptance Criteria, Validation & Rollback:** E2E test delivers GTUBE-like quarantined mail, triggers release, verifies Inbox delivery (`X-SparkMail-Released`), and confirms `learn_spam`/`learn_ham` increment Rspamd stats as `vmail`. **Rollback:** Revert `master.cf` override and `sieve` global scripts cleanly.

- [ ] **SMS-AUD-06 — Implement Symmetry in `ValidateServiceConfig` (`postfix check`, `doveconf -n`, `rspamadm configtest`, `pdnsutil`) & Distro Path Abstraction** `[P0]`
  - **Technical Justification:** `config_editor.go:304-315` skips native validation for mail/DNS configs before reloading systemd (`serviceKeyPostfix`, `Dovecot`, `Rspamd`, `PDNS`), and `posture.go:55` hardcodes Debian paths.
  - **Repository & Affected Files:** `backend/internal/agent/drivers/{config_editor.go,posture.go}`, `internal/distro/profile.go`.
  - **Dependencies & Complexity:** `SMS-AUD-04` · `[M]`
  - **Expected Benefits & Potential Risks:** Stops broken syntax saves from crashing MTA/IMAP/DNS daemons and unlocks EL9/EL10 filesystem layouts. Risk: `filepath.Rel` validation (`config_editor.go:133`) replaces weak `HasPrefix` (`line 366`).
  - **Regression Impact:** Existing Nginx/PHP/MariaDB config validation intact; adds pre-reload guards for Mail/DNS.
  - **Acceptance Criteria, Validation & Rollback:** Submitting intentionally invalid directive into `main.cf`, `99-sparkmail.conf`, or `ratelimit.conf` returns HTTP `400` without touching `/etc/` or reloading systemd. **Rollback:** Restore automatic `.bak.<ts>` config snapshot.

#### Core Architecture, Dual-Plane, Identity, Mail Wire & MVP Release P0 Tasks

- [ ] **SMS-001 — Finalize Feature Parity Scope & MVP Cut-Line (`docs/scope/MVP_CUTLINE_AND_PARITY_MATRIX.md`)** `[P0]` `[Must]`
  - **Technical Justification:** Locks exact `Must` (`v1.0`) vs `Should` (`v1.1`) vs `Could` (`v1.2`) scope preventing schedule bloat across 50+ researched references.
  - **Repository & Affected Files:** `SparkMailServer/docs/scope/MVP_CUTLINE_AND_PARITY_MATRIX.md`.
  - **Dependencies & Complexity:** None · `[S]`
  - **Expected Benefits & Potential Risks:** Prevents scope creep; risk of ambiguous acceptance gates mitigated by explicit per-distro pass criteria.
  - **Regression Impact:** Documentation baseline only; zero runtime risk.
  - **Acceptance Criteria, Validation & Rollback:** Signed matrix covering 6 distros; `markdownlint-cli2` exits `0`. **Rollback:** Git revert commit.

- [ ] **SMS-002 — Author Architecture Decision Records (`ADR-001` – `ADR-005`)** `[P0]` `[Must]`
  - **Technical Justification:** Codifies Go 1.26 Dual-Plane, Hybrid Mail Core, `SparkPanelHost` UI/UX, multi-distro `thirdparty/`, and Mobile JMAP/EAS decisions.
  - **Repository & Affected Files:** `SparkMailServer/docs/adr/{001..005}-*.md`.
  - **Dependencies & Complexity:** `SMS-001` · `[S]`
  - **Expected Benefits & Potential Risks:** Aligns multi-team engineering; mitigates Rust vs Go flip-flop.
  - **Regression Impact:** None (architecture contract).
  - **Acceptance Criteria, Validation & Rollback:** Trade-offs & rejected paths documented; `markdownlint-cli2` exits `0`. **Rollback:** Git revert commit.

- [ ] **SMS-003 — Author STRIDE Threat Model & CWE/OWASP Security Baseline** `[P0]` `[Must]`
  - **Technical Justification:** Maps attack vectors verified in Section 5 (`SMTP smuggling`, `CWE-94` Sieve, `CWE-79` HTML XSS, `CWE-22` `openat2`, `CWE-639` IDOR) before coding handlers.
  - **Repository & Affected Files:** `SparkMailServer/docs/security/THREAT_MODEL_AND_CWE_BASELINE.md`.
  - **Dependencies & Complexity:** `SMS-002` · `[M]`
  - **Expected Benefits & Potential Risks:** Embeds security-by-design across all 30 Pillars Tier 4.
  - **Regression Impact:** Establishes security regression test list.
  - **Acceptance Criteria, Validation & Rollback:** Zero unmapped high/critical STRIDE threats; `markdownlint-cli2` exits `0`. **Rollback:** Git revert commit.

- [ ] **SMS-004 — Design Dual PostgreSQL `17/18` + SQLite WAL 34-Table ERD & Partition Plan** `[P0]` `[Must]`
  - **Technical Justification:** Prevents `SparkPanelHost` schema split (`AUD-SPH-07`) by specifying portable DDL + declarative range partitioning for `mail_tracking_events`, `audit_logs`, and `telemetry_snapshots`.
  - **Repository & Affected Files:** `SparkMailServer/docs/architecture/DATABASE_ERD_AND_INDEXES.md`.
  - **Dependencies & Complexity:** `SMS-002`, `SMS-003` · `[M]`
  - **Expected Benefits & Potential Risks:** Avoids N+1 query bottlenecks and multi-million-row table bloat.
  - **Regression Impact:** Additive-only extension over `SparkPanelHost` `001–003` schemas.
  - **Acceptance Criteria, Validation & Rollback:** 34 tables + FKs + GIN/B-Tree indexes parse cleanly on SQLite & Postgres `18`. **Rollback:** Schema versioning with clean down scripts.

- [ ] **SMS-005 — Define OpenAPI 3.1 Specs, JMAP Mapping & gRPC `agent.proto` Contracts** `[P0]` `[Must]`
  - **Technical Justification:** Establishes typed API contracts including explicit non-`omitempty` DTOs (fixing `SparkPanelHost` zero-value UI bugs) and localized `error_code` envelopes (`en`/`id`).
  - **Repository & Affected Files:** `api/openapi/{admin,user,gateway}-v1.yaml`, `api/proto/agent/v1/agent.proto`.
  - **Dependencies & Complexity:** `SMS-004` · `[M]`
  - **Expected Benefits & Potential Risks:** Enables parallel backend/frontend development; `buf breaking` prevents accidental API breaks.
  - **Regression Impact:** Strict versioned paths `/api/{admin,user,gateway}/v1`.
  - **Acceptance Criteria, Validation & Rollback:** `buf lint api/proto` + OpenAPI schema linter exit `0`. **Rollback:** Proto/OpenAPI git revert.

- [ ] **SMS-006 — Lock `SparkPanelHost` UI/UX Design System & Dual-Language `en`/`id` Glossary** `[P0]` `[Must]`
  - **Technical Justification:** Resolves `tokens.css` vs docs drift (`AUD-SPH-11`) and codifies OLED Dark/WCAG AAA Light, AdminLTE CRUD components, 18-viewport HyperOS rules, and `en`/`id` terminology.
  - **Repository & Affected Files:** `docs/design/UI_UX_DESIGN_SYSTEM.md`, wireframes, `en`/`id` glossary.
  - **Dependencies & Complexity:** `SMS-001` · `[M]`
  - **Expected Benefits & Potential Risks:** Eliminates UI divergence and Indonesian overflow clipping early.
  - **Regression Impact:** Preserves 1:1 `SparkPanelHost` look & feel.
  - **Acceptance Criteria, Validation & Rollback:** Token values verified against `tokens.css`; `markdownlint-cli2` exits `0`. **Rollback:** Git revert.

- [ ] **SMS-101 — Initialize Go `1.26` Monorepo + React `19` / Vite `8` / Tailwind `v4` Workspace** `[P0]` `[Must]`
  - **Technical Justification:** Scaffolds clean `cmd/{sparkmail-web,sparkmail-agent,sparkmail-cli}` binaries and zero-CDN Vite bundle reusing fixed `SparkPanelHost` baseline tokens.
  - **Repository & Affected Files:** `backend/{go.mod,.golangci.yml}`, `frontend/{package.json,src/styles/tokens.css}`, `Makefile`, `.markdownlint.yaml`.
  - **Dependencies & Complexity:** `SMS-005`, `SMS-006` · `[M]`
  - **Expected Benefits & Potential Risks:** Clean workspace build (`CGO_ENABLED=0`) across `amd64`/`arm64`.
  - **Regression Impact:** Greenfield monorepo initialization.
  - **Acceptance Criteria, Validation & Rollback:** `go vet ./...` and `npm --prefix frontend run build` exit `0`. **Rollback:** Clean tag/branch reset.

- [ ] **SMS-102 — Implement Unix Socket gRPC Server & `SO_PEERCRED` Kernel UID Authentication** `[P0]` `[Must]`
  - **Technical Justification:** Enforces Dual-Plane zero-trust isolation proven in `SparkPanelHost` (`server/peercred*`), rejecting any non-`sparkmail` peer UID on `/run/sparkmail/agent.sock`.
  - **Repository & Affected Files:** `backend/internal/agent/server/{server.go,peercred_linux.go,peercred_darwin.go}`, `backend/internal/web/agentclient/client.go`.
  - **Dependencies & Complexity:** `SMS-101` · `[M]`
  - **Expected Benefits & Potential Risks:** Blocks horizontal privilege escalation if `sparkmail-web` is ever compromised (`CWE-269`).
  - **Regression Impact:** None (new daemon boundary).
  - **Acceptance Criteria, Validation & Rollback:** `go test -race ./internal/agent/server/...` verifies foreign UID rejection & clean `peercred` handshake. **Rollback:** Restore previous socket service binary.

- [ ] **SMS-103 — Port & Harden Zero-Shell `execsafe`, `openat2` FS Jail & `netfetch` SSRF Guard** `[P0]` `[Must]`
  - **Technical Justification:** Eliminates `CWE-78`, `CWE-426`, `CWE-22`, and `CWE-918` globally; extends `execsafe` with mail/DNS validators (`sievec`, `doveconf`, `postfix`, `rspamadm`, `clamdscan`) and enforces `/var/sparkmail/tmp` staging (`RSK-005`).
  - **Repository & Affected Files:** `backend/internal/agent/{execsafe/runner.go,fileops/openat2_linux.go,netfetch/safehttp.go}`.
  - **Dependencies & Complexity:** `SMS-102` · `[M]`
  - **Expected Benefits & Potential Risks:** Hard compile/runtime ban on shell injection & symlink escape. Risk: missing distro binary paths handled via verified canonical path map per distro.
  - **Regression Impact:** Preserves strict non-root UID `>= 2000` drop and FD 3 archive extraction.
  - **Acceptance Criteria, Validation & Rollback:** Negative tests for `sh -c`, `LD_PRELOAD`, symlink escape, and `169.254.169.254` SSRF pass `100%`. **Rollback:** Revert `internal/agent` package tag.

- [ ] **SMS-104 — Implement Control-Plane Config Loader, Distro Abstraction (`Debian/Ubuntu/EL`), & Systemd `cgroups` Watchdog** `[P0]` `[Must]`
  - **Technical Justification:** Resolves `SparkPanelHost` Debian-only path hardcoding (`AUD-SPH-05/06`) cleanly across Debian 12/13, Ubuntu 24.04/26.04, and EL9/EL10.
  - **Repository & Affected Files:** `backend/internal/config/{config.go,distro_profile.go}`, `backend/internal/agent/drivers/{services.go,cgroups.go}`.
  - **Dependencies & Complexity:** `SMS-103` · `[S]`
  - **Expected Benefits & Potential Risks:** Single Go binary operates natively on `.deb` (`nftables`/AppArmor) and `.rpm` (`firewalld`/SELinux) hosts.
  - **Regression Impact:** Non-breaking OS detection fallback.
  - **Acceptance Criteria, Validation & Rollback:** Unit matrix validates correct paths/units (`redis-server` vs `valkey`, `sites-enabled` vs `conf.d`) for all 6 distros. **Rollback:** Override paths via `/etc/sparkmail/config.yaml`.

- [ ] **SMS-105 — Build CI/CD Matrix (`.deb`/`.rpm`), Security Gates (`govulncheck`, `gosec`, `CodeQL`) & `i18n` Parity Check** `[P0]` `[Must]`
  - **Technical Justification:** Fixes `SparkPanelHost` `ci-security.yml` global `gosec` excludes (`AUD-SPH-11`) and automates 6-distro builds + `en.json` vs `id.json` key parity checks.
  - **Repository & Affected Files:** `.github/workflows/{ci.yml,ci-security.yml,codeql.yml,build-packages.yml,e2e.yml}`, `scripts/check_i18n_parity.py`.
  - **Dependencies & Complexity:** `SMS-101` · `[M]`
  - **Expected Benefits & Potential Risks:** Catches regressions, missing Indonesian keys, and CVEs on every PR.
  - **Regression Impact:** Tightens security gates; requires clean `#nosec` annotations on audited lines.
  - **Acceptance Criteria, Validation & Rollback:** Zero-error CI run with `actionlint`, strict `gosec`, `govulncheck`, `golangci-lint`, `eslint`, and key-parity script passing. **Rollback:** Restore prior workflow version.

- [ ] **SMS-106 — Implement Frontend Shared Shell (`Navbar`, `Sidebar`, `CommandPalette`, `en`/`id` Switcher)** `[P0]` `[Must]`
  - **Technical Justification:** Establishes 1:1 `SparkPanelHost` visual skin, `en`/`id` runtime switching persisted to `accounts.locale`, `useDarkMode`, `useFeatureGate`, and accessible mobile drawer (`inert`/scroll-lock).
  - **Repository & Affected Files:** `frontend/src/{components/*,hooks/*,i18n/*,styles/tokens.css}`.
  - **Dependencies & Complexity:** `SMS-101` · `[M]`
  - **Expected Benefits & Potential Risks:** Shared shell reused seamlessly across Admin (`:19443`) and Webmail (`:2083`) SPAs.
  - **Regression Impact:** Mirrors verified `SparkPanelHost` responsive tokens cleanly.
  - **Acceptance Criteria, Validation & Rollback:** `npm run build` + `vitest` + `320px/390px` viewport Playwright check pass with `0` horizontal overflow. **Rollback:** Git revert frontend shell PR.

- [ ] **SMS-201 — Implement Dual-Backend DB Layer (`PostgreSQL 17/18 pgx/v5` + `SQLite WAL`) & Multi-Domain Repos** `[P0]` `[Must]`
  - **Technical Justification:** Fixes `SparkPanelHost` unimplemented PostgreSQL backend (`AUD-SPH-07`) with `schema_migrations` SHA-256 verification and tenant org/domain/alias repositories.
  - **Repository & Affected Files:** `backend/internal/web/store/{store.go,postgres.go,sqlite.go}`, `backend/migrations/{postgres,sqlite}/*`, `backend/internal/core/domain_repo.go`.
  - **Dependencies & Complexity:** `SMS-101`, `SMS-AUD-07` · `[M]`
  - **Expected Benefits & Potential Risks:** Scales cleanly from single-node SQLite to high-volume partitioned PostgreSQL.
  - **Regression Impact:** Additive-only migration compatibility; `SparkPanelHost` core DB methods preserved.
  - **Acceptance Criteria, Validation & Rollback:** Integration tests pass identically on PostgreSQL 18 and SQLite WAL; migration checksum mismatch fails safe. **Rollback:** Pre-migration DB dump/snapshot + down SQL scripts.

- [ ] **SMS-203 — Implement Aliases, Catch-All, Forwarding, Per-User BCC & Static Distribution Lists** `[P0]` `[Must]`
  - **Technical Justification:** Core email routing parity (`Zimbra` + `iRedMail`): 1-to-many aliases, catch-all, per-user/domain forwarding (`keep_local_copy`), `sender_bcc`/`recipient_bcc`, and static Distribution Lists with moderation & Send-As/On-Behalf ACLs. (Dynamic DL filter queries scheduled under `P1` below).
  - **Repository & Affected Files:** `backend/internal/core/{routing_repo.go,dl_service.go,routing_test.go}`.
  - **Dependencies & Complexity:** `SMS-201` · `[M]`
  - **Expected Benefits & Potential Risks:** Complete enterprise routing & DL support without alias wipe bugs (`AUD-SPH-01`/`02`). Risk: forwarding loops mitigated via hop-count & cycle DAG guard.
  - **Regression Impact:** Replaces flat fragile regex deletion with DB-backed atomic virtual maps.
  - **Acceptance Criteria, Validation & Rollback:** Forwarding cycle detection, BCC copy delivery, nested DL expansion, and RFC 8058 List-Unsubscribe tests pass. **Rollback:** Atomic DB transaction + Postfix map snapshot revert.

- [ ] **SMS-204 — Implement 6-Role RBAC (`global_admin`..`user`), Delegated Domain Admins & Anti-IDOR Middleware** `[P0]` `[Must]`
  - **Technical Justification:** Enforces strict server-side multi-tenant scoping across Superadmins, Domain Admins, Shared Inbox Managers, Helpdesk, Auditors (read-only), and Mailbox Users (`CWE-639`/`284`).
  - **Repository & Affected Files:** `backend/internal/core/rbac.go`, `backend/internal/web/api/rbac_middleware.go`.
  - **Dependencies & Complexity:** `SMS-201` · `[M]`
  - **Expected Benefits & Potential Risks:** Safe enterprise delegation matching Zimbra Domain Admin + iRedMail Pro roles.
  - **Regression Impact:** All API/JMAP/DAV endpoints wrap RBAC context cleanly.
  - **Acceptance Criteria, Validation & Rollback:** Automated cross-domain negative authorization matrix asserts HTTP `403` for every unauthorized resource ID. **Rollback:** Feature/route RBAC policy version pin.

- [ ] **SMS-205 — Implement SHA-256 Hash-Chained Immutable Audit Log Service** `[P0]` `[Must]`
  - **Technical Justification:** Inherits and extends `SparkPanelHost`'s tamper-evident hash-chained `audit_logs` across mailbox/domain edits, quarantine releases, impersonations, and exports.
  - **Repository & Affected Files:** `backend/internal/core/{audit.go,audit_test.go}`.
  - **Dependencies & Complexity:** `SMS-204` · `[S]`
  - **Expected Benefits & Potential Risks:** Forensics-grade compliance proof matching ISO 27001 / SOC 2 expectations.
  - **Regression Impact:** Preserves existing audit schema cleanly (`append-only`).
  - **Acceptance Criteria, Validation & Rollback:** Modifying any historical SQL row causes `VerifyAuditLogChain` CLI/API to fail at exact tampered row ID. **Rollback:** Append-only log partition; archive before purge.

- [ ] **SMS-206 — Implement Content-Addressed Atomic Blob Store (`openat2` FS + S3-Compatible Adapter + `zstd`)** `[P0]` `[Must]`
  - **Technical Justification:** Decouples large MIME/Briefcase/Quarantine bodies from SQL tables via deduplicated SHA-256 blobs safely managed with `openat2` and optional S3 HSM/encryption.
  - **Repository & Affected Files:** `backend/internal/storage/blob/{store.go,fs_store.go,s3_store.go,crypto_wrap.go}`.
  - **Dependencies & Complexity:** `SMS-103`, `SMS-201` · `[M]`
  - **Expected Benefits & Potential Risks:** Cuts storage 30–60% on DL fanout attachments; risk of orphan blobs prevented by two-phase refcount GC.
  - **Regression Impact:** Works cleanly alongside Dovecot Maildir/sdbox storage.
  - **Acceptance Criteria, Validation & Rollback:** `go test -race ./internal/storage/blob/...` passes deduplication, compression, encryption wrap, and refcount GC. **Rollback:** Disable GC sweep and restore S3/FS Restic snapshot.

- [ ] **SMS-207 — Build Full-Text Search Indexer (`PostgreSQL GIN tsvector` + Operator Parser)** `[P0]` `[Must]`
  - **Technical Justification:** Delivers sub-50ms Zimbra-style mail/contact/event search (`from:`, `to:`, `has:attachment`, `after:`, `tag:`) without JVM/Lucene memory overhead (`Tantivy`/`Meilisearch` optional adapter in `P2`).
  - **Repository & Affected Files:** `backend/internal/search/{indexer.go,pg_fts.go,search_test.go}`.
  - **Dependencies & Complexity:** `SMS-206` · `[M]`
  - **Expected Benefits & Potential Risks:** Zero JVM bloat on 2–4 GB VPS while indexing attachments/headers cleanly.
  - **Regression Impact:** Async worker indexing prevents SMTP/LMTP ingest latency spikes.
  - **Acceptance Criteria, Validation & Rollback:** Benchmark across 10,000 test emails returns `p95 < 50ms`. **Rollback:** Drop/rebuild GIN index cleanly without downtime.

- [ ] **SMS-301 — Implement Local Argon2id Auth, Complexity/Expiry Policies & Historical Breach Check** `[P0]` `[Must]`
  - **Technical Justification:** Secures admin, webmail, and virtual mailbox credentials uniformly using Argon2id + password expiration policies + localized (`en`/`id`) reminder notifications.
  - **Repository & Affected Files:** `backend/internal/auth/{password.go,policy.go,password_test.go}`.
  - **Dependencies & Complexity:** `SMS-201` · `[M]`
  - **Expected Benefits & Potential Risks:** Unified password hashing compatible with Dovecot `2.4.5` `{ARGON2ID}` schemes.
  - **Regression Impact:** Legacy SSHA/SHA512-CRYPT accounts supported seamlessly via transparent post-login re-hash (`SMS-1208`).
  - **Acceptance Criteria, Validation & Rollback:** Rejects reused/weak passwords; Dovecot `doveadm pw` cross-verification passes. **Rollback:** Dual-scheme verifier fallback preserves login availability.

- [ ] **SMS-302 — Implement Harden Session Engine, Trusted-Proxy CIDR Limiter, Login-As-User Impersonation & Admin IP ACLs** `[P0]` `[Must]`
  - **Technical Justification:** Fixes `SparkPanelHost` `middleware.go:240` / `handlers.go:171` asymmetric proxy bug (`AUD-SPH-10`) using explicit trusted proxy CIDRs + CSRF double-submit + audited impersonation.
  - **Repository & Affected Files:** `backend/internal/auth/{session.go,impersonate.go}`, `backend/internal/web/api/middleware.go`.
  - **Dependencies & Complexity:** `SMS-204`, `SMS-205`, `SMS-301` · `[M]`
  - **Expected Benefits & Potential Risks:** Prevents global brute-force lockout behind reverse proxies and allows admins to troubleshoot user mailboxes safely.
  - **Regression Impact:** Preserves strict `SameSite=Strict` + `HttpOnly` cookie posture.
  - **Acceptance Criteria, Validation & Rollback:** Untrusted `X-Forwarded-For` ignored while trusted proxy IP is extracted accurately; expired/revoked sessions terminate WebSockets immediately. **Rollback:** Revert `TrustedProxy` CIDR config to direct socket mode.

- [ ] **SMS-303 — Implement TOTP 2FA, WebAuthn Passkeys & Scoped App Passwords (IMAP/SMTP/CalDAV/CardDAV)** `[P0]` `[Must]`
  - **Technical Justification:** Ensures enabling 2FA/Passkeys on Webmail never breaks desktop/mobile IMAP/DAV clients (`iRedMail` / `Zimbra` usability requirement).
  - **Repository & Affected Files:** `backend/internal/auth/{totp.go,webauthn.go,app_passwords.go}`.
  - **Dependencies & Complexity:** `SMS-302` · `[M]`
  - **Expected Benefits & Potential Risks:** Enforces phishing-resistant passkeys + revocable per-device App Passwords checked cleanly by Dovecot `lua`/SQL auth.
  - **Regression Impact:** Backward-compatible for non-MFA accounts until MFA policy enforced.
  - **Acceptance Criteria, Validation & Rollback:** 2FA account rejects main password on IMAP/DAV while accepting scoped App Password; instant revocation blocks next sync. **Rollback:** Clear `require_mfa` flag via `sparkmail-cli`.

- [ ] **SMS-401 — Build `thirdparty/` Pinned Build Pipeline (`Postfix 3.11.8`, `Dovecot 2.4.5`, `Rspamd 4.3`, `ClamAV 1.5.5`)** `[P0]` `[Must]`
  - **Technical Justification:** Guarantees deterministic Dovecot `2.4.5` (`dovecot_config_version = 2.4.5`) and Postfix `3.11.8` parity across Debian 12/13, Ubuntu 24.04/26.04, and EL9/EL10 (`AUD-SPH-04`/`08`).
  - **Repository & Affected Files:** `thirdparty/{Makefile,versions.lock,postfix/*,dovecot/*,rspamd/*,clamav/*}`.
  - **Dependencies & Complexity:** `SMS-104`, `SMS-105`, `SMS-AUD-04` · `[L]`
  - **Expected Benefits & Potential Risks:** Zero `2.3` vs `2.4` config breakage; CycloneDX SBOM + SHA-256 verification. High initial CI build time mitigated via per-distro artifact cache.
  - **Regression Impact:** Isolated installation under pinned distro packages without conflicting system utils.
  - **Acceptance Criteria, Validation & Rollback:** Compiled binaries run cleanly in 6 fresh distro containers; `sha256sum` & SBOM verified. **Rollback:** Pin previous immutable `.deb`/`.rpm` mirror snapshot.

- [ ] **SMS-402 — Implement Idempotent Postfix `3.11.8` Config Driver (MTA, Smarthost Relay, SMTP Smuggling Hardening)** `[P0]` `[Must]`
  - **Technical Justification:** Configures ports `25/465/587`, TLS `1.3/1.2`, `smtpd_forbid_bare_newline = normalize`, virtual SQL/LMDB maps, pickup non-milter release transport (`AUD-SPH-05`/`06`), and atomic `.bak` commits gated by `postfix check`.
  - **Repository & Affected Files:** `backend/internal/agent/drivers/postfix_driver.go`, `installer/postfix/{main.cf.tmpl,master.cf.tmpl}`.
  - **Dependencies & Complexity:** `SMS-103`, `SMS-401`, `SMS-AUD-01`, `SMS-AUD-02`, `SMS-AUD-06` · `[L]`
  - **Expected Benefits & Potential Risks:** Eliminates open relays, SMTP smuggling (`CVE-2023-51764`/`CVE-2026-43964`), and map corruption.
  - **Regression Impact:** Supersedes unsafe `mail.go` partial map edits cleanly.
  - **Acceptance Criteria, Validation & Rollback:** `postfix check` exits `0`; SMTP smuggling probe rejected cleanly; relay test confirms zero open relay. **Rollback:** Restore timestamped `main.cf.bak`/`master.cf.bak` and reload.

- [ ] **SMS-403 — Implement Idempotent Dovecot `2.4.5` Driver (IMAP4rev2, POP3, LMTP, ManageSieve, Dict Quota)** `[P0]` `[Must]`
  - **Technical Justification:** Configures mandatory Dovecot `2.4.5` syntax (`dovecot_config_version`, `dovecot_storage_version`), Argon2id + App Password SQL/Lua auth, LMTP UNIX delivery, quota dict, and `vmail` IMAPSieve learn (`AUD-SPH-03`/`05`/`08`).
  - **Repository & Affected Files:** `backend/internal/agent/drivers/dovecot_driver.go`, `installer/dovecot/conf.d/*`.
  - **Dependencies & Complexity:** `SMS-401`, `SMS-AUD-03`, `SMS-AUD-06` · `[L]`
  - **Expected Benefits & Potential Risks:** Enables IMAP `CONDSTORE`/`QRESYNC`/`IDLE`, ManageSieve `:4190`, and accurate DB-backed quota reporting without slow `WalkDir`.
  - **Regression Impact:** Existing Maildir paths (`/var/vmail/<domain>/<user>`) preserved identically.
  - **Acceptance Criteria, Validation & Rollback:** `doveconf -n` exits `0`; IMAP IDLE push, LMTP delivery, ManageSieve upload, and quota enforcement pass integration tests. **Rollback:** Restore `.conf.bak` + `doveadm reload`.

- [ ] **SMS-404 — Implement Rspamd `4.3.0` + ClamAV Driver (Dual DKIM RSA+Ed25519, ARC, Controller Socket, Quarantine Action)** `[P0]` `[Must]`
  - **Technical Justification:** Wires both RSA-2048 AND Ed25519 DKIM keys (`AUD-SPH-08`), disables decommissioned SORBS RBL, integrates `clamd`, connects `/checkv3` + loopback controller with `rspamadm configtest` pre-check (`AUD-SPH-06`).
  - **Repository & Affected Files:** `backend/internal/agent/drivers/{rspamd_driver.go,clamav_driver.go}`, `installer/rspamd/*`.
  - **Dependencies & Complexity:** `SMS-401`, `SMS-AUD-05`, `SMS-AUD-06` · `[M]`
  - **Expected Benefits & Potential Risks:** Full DKIM/ARC compliance, zero SORBS timeouts, and accurate quarantine routing.
  - **Regression Impact:** Preserves existing RSA DKIM selector lookups seamlessly.
  - **Acceptance Criteria, Validation & Rollback:** `rspamadm configtest` exits `0`; GTUBE + EICAR samples quarantine cleanly; outbound test signs both RSA + Ed25519 DKIM headers. **Rollback:** Restore `/etc/rspamd/local.d/*.bak`.

- [ ] **SMS-405 — Implement ACME TLS Lifecycle (`HTTP-01`/`DNS-01` via Unbound recursive resolver), `nftables`/`firewalld` & CrowdSec** `[P0]` `[Must]`
  - **Technical Justification:** Automates Let's Encrypt issuance & atomic Postfix/Dovecot/Nginx/HAP TLS reloads, adds ManageSieve `:4190` + state rehydration to firewall rules (`AUD-SPH-11`), and enforces `Unbound >= 1.26.3` (`AUD-SPH-04`). SparkMailServer operates as recursive-only resolver — no authoritative DNS zone provisioning.
  - **Repository & Affected Files:** `backend/internal/agent/drivers/{acme.go,firewall_driver.go}`, `installer/{nftables,firewalld}/*`.
  - **Dependencies & Complexity:** `SMS-104`, `SMS-402`, `SMS-403`, `SMS-AUD-04` · `[M]`
  - **Expected Benefits & Potential Risks:** Eliminates manual cert renewals and prevents firewall reloads from dropping active IP bans.
  - **Regression Impact:** Isolates `inet sparkmail` nftables table from Docker/CrowdSec tables cleanly.
  - **Acceptance Criteria, Validation & Rollback:** Ports `25,53,80,143,443,465,587,993,995,2083,4190,19443` verified open/protected; auto-reload hook updates Postfix & Dovecot SNI cleanly. **Rollback:** Fallback to self-signed cert & prior firewall table snapshot.

- [ ] **SMS-501 — Build Admin Mail Domain, Mailbox, Alias, Quota & Protocol Toggle APIs (`Replaces Fragile Flat-File Ops`)** `[P0]` `[Must]`
  - **Technical Justification:** Implements PostgreSQL-backed mail provisioning APIs calling hardened Postfix/Dovecot/Rspamd drivers atomically (`SMS-AUD-01`/`02`).
  - **Repository & Affected Files:** `backend/internal/web/api/{mail_domains.go,mailboxes.go,aliases.go,dl.go}`.
  - **Dependencies & Complexity:** `SMS-203`, `SMS-204`, `SMS-402`, `SMS-403` · `[M]`
  - **Expected Benefits & Potential Risks:** Single source of truth eliminates DB <-> Postfix/Dovecot state drift (`RSK-002`).
  - **Regression Impact:** Preserves REST pagination & JSON field names expected by Admin UI.
  - **Acceptance Criteria, Validation & Rollback:** Full domain -> mailbox -> alias -> DL lifecycle + suspend/delete integration tests pass cleanly with zero sibling domain interference. **Rollback:** Transaction rollback + agent config snapshot revert.

- [ ] **SMS-502 — Implement Auto-DNS Record Generator, Live DNS Checker & Multi-RBL Monitor** `[P0]` `[Must]`
  - **Technical Justification:** Auto-generates MX, SPF, RSA+Ed25519 DKIM, DMARC, MTA-STS, TLS-RPT, Autoconfig/SRV records via live `dig`/`unbound` lookup and alerts admins on RBL listings (`en`/`id`). SparkMailServer operates as recursive-only resolver — no authoritative DNS zone provisioning.
  - **Repository & Affected Files:** `backend/internal/mail/{dns_generator.go,dns_checker.go}`, `backend/internal/web/workers/rbl_worker.go`.
  - **Dependencies & Complexity:** `SMS-405`, `SMS-501` · `[M]`
  - **Expected Benefits & Potential Risks:** Prevents misconfigured deliverability records at domain onboarding.
  - **Regression Impact:** Additive read-only DNS lookups; never disables TLS verification (`CWE-295`).
  - **Acceptance Criteria, Validation & Rollback:** Zone diff wizard matches `dig` ground truth; public IP RBL checks exclude RFC 1918 addresses cleanly. **Rollback:** Restore pre-sync DNS lookup JSON snapshot.

- [ ] **SMS-503 — Implement Superadmin Linux Queue Control (`postqueue`/`postsuper`), Safe Root Terminal & Live `journalctl` Streamer** `[P0]` `[Must]`
  - **Technical Justification:** Delivers 1:1 Linux Superadmin queue flush/hold/delete, audited `global_admin` WebSocket PTY terminal (`server/terminal.go` strict login shell allowlist), and real-time `journalctl` log tailing (`mail`, `postfix`, `dovecot`, `rspamd`, `clamav`).
  - **Repository & Affected Files:** `backend/internal/web/api/{queue.go,logs_ws.go,terminal.go}`, `backend/internal/agent/drivers/queue.go`.
  - **Dependencies & Complexity:** `SMS-103`, `SMS-204`, `SMS-402` · `[M]`
  - **Expected Benefits & Potential Risks:** Full command-center parity without SSH root password exposure. Risk: `global_admin` PTY gated by explicit session + TOTP verification + audit log entry.
  - **Regression Impact:** Strictly gated by `RequireRole("global_admin")`.
  - **Acceptance Criteria, Validation & Rollback:** Non-`global_admin` requests return `403`; queue hold/release/delete regex blocks invalid IDs cleanly. **Rollback:** Kill active PTY session & disable terminal config flag cleanly.

- [ ] **SMS-601 — Implement Go JMAP Server Core (`RFC 8620/8621`), SSE EventSource & VAPID Mobile Web Push** `[P0]` `[Must]`
  - **Technical Justification:** Powers responsive React Webmail SPA & modern JMAP mobile clients with single-roundtrip `Email/*`/`Mailbox/*`/`Thread/*`/`EmailSubmission/*` + NAT-friendly push (`RFC 8030` VAPID), replacing broken Roundcube SSO (`AUD-SPH-04`).
  - **Repository & Affected Files:** `backend/internal/mail/jmap/{handler.go,methods_mail.go,methods_submission.go,sse.go,webpush.go}`.
  - **Dependencies & Complexity:** `SMS-207`, `SMS-501` · `[L]`
  - **Expected Benefits & Potential Risks:** Instant webmail reactivity & mobile push without ActiveSync battery/timeout fragility.
  - **Regression Impact:** Independent HTTP endpoint (`/jmap`, `/.well-known/jmap`); zero conflict with IMAP `:993`.
  - **Acceptance Criteria, Validation & Rollback:** JMAP conformance suite + SSE keepalive + VAPID push mock pass with `-race`. **Rollback:** Disable `/jmap` ingress route gracefully (IMAP fallback remains live).

- [ ] **SMS-602 — Implement Streaming MIME Parser (`CWE-400/409` Safe), Threading & `.eml`/`.zip` Exporter** `[P0]` `[Must]`
  - **Technical Justification:** Prevents memory/zip-bomb DoS while indexing/displaying deep MIME structures, computing RFC 5322/5256 conversation threads, and exporting via `openat2`-confined archives.
  - **Repository & Affected Files:** `backend/internal/mail/{mime_parser.go,threading.go,exporter.go}`.
  - **Dependencies & Complexity:** `SMS-206`, `SMS-601` · `[M]`
  - **Expected Benefits & Potential Risks:** Constant-bounded memory profile under malicious deeply nested emails.
  - **Regression Impact:** None (core library module).
  - **Acceptance Criteria, Validation & Rollback:** Depth-20 & 1 GB zip-bomb samples rejected cleanly; UTF-8/RFC 2047 subject/attachment names decode faithfully. **Rollback:** Cap feature flag toggle in MIME parser config.

- [ ] **SMS-603 — Implement Visual Sieve Rule Builder <-> ManageSieve Compiler & Vacation Engine** `[P0]` `[Must]`
  - **Technical Justification:** Replaces insecure template concatenation (`AUD-SPH-03`) with AST-based Visual JSON <-> Sieve compiler validated via `sievec` (`vmail`) and uploaded over ManageSieve `:4190`.
  - **Repository & Affected Files:** `backend/internal/mail/sieve/{builder.go,managesieve_client.go,vacation.go}`.
  - **Dependencies & Complexity:** `SMS-403`, `SMS-601`, `SMS-AUD-03` · `[M]`
  - **Expected Benefits & Potential Risks:** Safe user-friendly filter creation (Auto-file, Forward, Reject, Out-of-Office) with loop-proof headers.
  - **Regression Impact:** Preserves existing valid raw user `.sieve` scripts via `CodeEditor` Monaco view.
  - **Acceptance Criteria, Validation & Rollback:** Adversarial dot-line/comment payloads fail or neutralize; loop-suppression test blocks vacation replies to `List-Unsubscribe` / `Precedence: bulk`. **Rollback:** Revert user active `.sieve` symlink to backup copy.

- [ ] **SMS-701 — Implement Quarantine Storage, Sanitized Privacy Preview & Rspamd Symbol Breakdown** `[P0]` `[Must]`
  - **Technical Justification:** Delivers PMG/SparkPanelHost quarantine management with positive/negative symbol scoring, sandboxed HTML preview blocking remote tracking pixels, and Shared Mailbox `seen_by` tracking.
  - **Repository & Affected Files:** `backend/internal/gateway/{quarantine.go,quarantine_test.go}`.
  - **Dependencies & Complexity:** `SMS-206`, `SMS-404` · `[M]`
  - **Expected Benefits & Potential Risks:** Empowers users & admins to triage false-positives safely without exposing XSS/tracking leaks (`CWE-79`).
  - **Regression Impact:** Unifies local `.eml` spool metadata with DB tracking (`AUD-SPH-06`).
  - **Acceptance Criteria, Validation & Rollback:** Cross-domain preview blocked (`403`), sanitized preview strips `<script>` / `onload=` / external `<img>`. **Rollback:** Revert quarantine retention toggle cleanly.

- [ ] **SMS-702 — Implement Quarantine Actions (Loop-Free Release, Isolated Bayes Train & EN/ID Digests)** `[P0]` `[Must]`
  - **Technical Justification:** Completes quarantine resolution pipeline (`SMS-AUD-05`): non-milter loopback delivery, global/domain/user Bayes train, and localized `en`/`id` digests with HMAC-signed one-click release (POST-confirmed to defeat email scanners!).
  - **Repository & Affected Files:** `backend/internal/gateway/quarantine_actions.go`, `backend/internal/web/workers/quarantine_digest_worker.go`.
  - **Dependencies & Complexity:** `SMS-701`, `SMS-AUD-05` · `[M]`
  - **Expected Benefits & Potential Risks:** Security scanners pre-fetching GET links cannot accidentally release malware (`POST` form confirm + HKDF subkey).
  - **Regression Impact:** Stops false-positive re-quarantine loops immediately.
  - **Acceptance Criteria, Validation & Rollback:** Release delivers to Inbox once; `learn_spam`/`learn_ham` run cleanly under `vmail`; EN/ID digests render identically across viewports. **Rollback:** Pause `quarantine_digest_worker` schedule cleanly.

- [ ] **SMS-703 — Implement Multi-Level Throttling Engine (`Global`/`Domain`/`User`/`IP`) & Greylisting Policies** `[P0]` `[Must]`
  - **Technical Justification:** Prevents compromised accounts from exhausting server IP reputation via enforced hourly/minute counts, max message size, and cumulative byte volume synced dynamically to Rspamd maps.
  - **Repository & Affected Files:** `backend/internal/gateway/{throttle.go,policy_lists.go}`.
  - **Dependencies & Complexity:** `SMS-404`, `SMS-501` · `[M]`
  - **Expected Benefits & Potential Risks:** Protects IP sender score against credential stuffing spam bursts.
  - **Regression Impact:** Defaults match domain/COS bounds without blocking normal traffic.
  - **Acceptance Criteria, Validation & Rollback:** Automated burst beyond threshold triggers soft `451` / hard `550` with audit notification. **Rollback:** Restore permissive ratelimit map backup + reload Rspamd.

- [ ] **SMS-704 — Implement Magic-Byte Attachment Policy Engine & ClamAV EICAR/Archive Scanning** `[P0]` `[Must]`
  - **Technical Justification:** Blocks spoofed executables (`.exe` disguised as `.pdf`), dangerous Office macros, and zip bombs before delivery (`CWE-434`/`409`).
  - **Repository & Affected Files:** `backend/internal/gateway/attachment_policy.go`.
  - **Dependencies & Complexity:** `SMS-404`, `SMS-701` · `[S]`
  - **Expected Benefits & Potential Risks:** Parity with PMG attachment/virus filtering with bounded RAM limits.
  - **Regression Impact:** Runs inside before-queue/quarantine path cleanly.
  - **Acceptance Criteria, Validation & Rollback:** EICAR test string and renamed PE/ELF binary inside `.zip` are quarantined; valid `.pdf`/`.docx` pass `< 50ms`. **Rollback:** Toggle attachment policy rule to `warn-only`.

- [ ] **SMS-801 — Implement Edge Mail Proxy / Relay Mode & Per-Domain Smarthost Transport Maps** `[P0]` `[Must]`
  - **Technical Justification:** Enables Proxmox Mail Gateway 1:1 edge filtering in front of downstream Zimbra/Exchange/Postfix clusters + Backup MX spooling + encrypted per-domain outbound smarthosts.
  - **Repository & Affected Files:** `backend/internal/gateway/{proxy_mode.go,transport_maps.go}`.
  - **Dependencies & Complexity:** `SMS-402`, `SMS-501` · `[M]`
  - **Expected Benefits & Potential Risks:** Supports staged migrations (edge proxy in front of legacy Zimbra while migrating mailboxes gradually!).
  - **Regression Impact:** Additive Postfix `transport_maps` / `relay_domains` entries.
  - **Acceptance Criteria, Validation & Rollback:** Inbound mail relays transparently to mock backend with TLS `verify`/`dane`; unreachable backend triggers Backup MX deferred queue. **Rollback:** Revert transport map + `postmap`.

- [ ] **SMS-802 — Build PMG Object-Oriented Rule Engine (`Who`/`What`/`When`/`Action`) & Go Policy Milter** `[P0]` `[Must]`
  - **Technical Justification:** Delivers PMG's signature reusable rule matrix (Direction: Inbound/Outbound/All, Priority order, Disclaimer/Header/Bcc/Quarantine/Block/Accept actions) evaluated safely in Go memory.
  - **Repository & Affected Files:** `backend/internal/gateway/{rule_engine.go,rule_objects.go,milter_server.go}`.
  - **Dependencies & Complexity:** `SMS-701`, `SMS-704`, `SMS-801` · `[L]`
  - **Expected Benefits & Potential Risks:** Visual enterprise gateway policy agility without hand-editing Postfix `header_checks`/Rspamd Lua.
  - **Regression Impact:** Dry-run simulator prevents accidental block-all rules in production.
  - **Acceptance Criteria, Validation & Rollback:** Priority conflicts resolve deterministically; milter latency `< 35ms` p95 on standard mail; `go test -race` passes. **Rollback:** Toggle rule disabled or bypass Go milter socket cleanly.

- [ ] **SMS-803 — Implement Recipient Verification Service (`SQL`, `LDAP/AD`, & Cached Backend `SMTP` Probe)** `[P0]` `[Must]`
  - **Technical Justification:** Stops backscatter spam floods by verifying recipient existence at `RCPT TO` (`550 5.1.1`) via SQL, LDAP, or cached backend probe with safe `450` temporary fail-open if downstream times out.
  - **Repository & Affected Files:** `backend/internal/gateway/recipient_verify.go`.
  - **Dependencies & Complexity:** `SMS-304`, `SMS-801` · `[M]`
  - **Expected Benefits & Potential Risks:** Cuts downstream queue & bounce load up to 90% on gateway deployments.
  - **Regression Impact:** Zero impact on local mailboxes (`SQL` fast-path).
  - **Acceptance Criteria, Validation & Rollback:** Unknown user returns `550 5.1.1` at SMTP dialog without accepting DATA; unreachable relay caches negative safely / falls back `450`. **Rollback:** Switch verify mode to `permissive` per domain.

- [ ] **SMS-804 — Build Unified Message Tracking Center & Daily Localized (`en`/`id`) Traffic Reporting** `[P0]` `[Must]`
  - **Technical Justification:** Correlates Postfix + Rspamd + ClamAV + Go Rule Engine + Dovecot LMTP events by Queue-ID & Message-ID into partitioned tables for sub-200ms admin trace timelines (PMG 9.x parity).
  - **Repository & Affected Files:** `backend/internal/gateway/{tracking_center.go,log_ingestor.go,daily_report.go}`.
  - **Dependencies & Complexity:** `SMS-504`, `SMS-701`, `SMS-802` · `[M]`
  - **Expected Benefits & Potential Risks:** Replaces slow `grep /var/log/mail.log` troubleshooting with instant visual delivery timelines.
  - **Regression Impact:** Read-only syslog/journald pipeline isolated from MTA hot path.
  - **Acceptance Criteria, Validation & Rollback:** Simulated bounce/quarantine/delivery events render full timeline `< 200ms`; EN/ID daily summaries pass formatting tests. **Rollback:** Disable log ingestor worker cleanly without impacting mail delivery.

- [ ] **SMS-901 — Implement Go CalDAV Server (`RFC 4791`), `RRULE` Recurrence & `iTIP`/`iMIP` Invitations** `[P0]` `[Must]`
  - **Technical Justification:** Essential groupware parity (Zimbra/SOGo) over `/dav/calendars` using `emersion/go-webdav` + `go-ical` supporting macOS/iOS Calendar, Thunderbird, and DAVx5.
  - **Repository & Affected Files:** `backend/internal/dav/{caldav.go,rrule.go,itip.go,caldav_test.go}`.
  - **Dependencies & Complexity:** `SMS-201`, `SMS-303` · `[L]`
  - **Expected Benefits & Potential Risks:** Full bidirectional calendar sync + interactive Accept/Decline/Tentative emails.
  - **Regression Impact:** Isolated `/dav/calendars` route; zero coupling with Postfix queue.
  - **Acceptance Criteria, Validation & Rollback:** CalDAV `PROPFIND`/`REPORT`/`sync-token` & `RRULE`/`EXDATE` expansion pass conformance suite. **Rollback:** Disable `/dav/calendars` route cleanly; SQLite/Postgres event rows preserved.

- [ ] **SMS-903 — Implement CardDAV Server (`RFC 6352`) & Per-Org/Domain Global Address List (`GAL`)** `[P0]` `[Must]`
  - **Technical Justification:** Delivers synced personal/shared address books (`/dav/addressbooks`) plus live auto-complete corporate GAL directory matching Zimbra.
  - **Repository & Affected Files:** `backend/internal/dav/{carddav.go,gal.go,carddav_test.go}`.
  - **Dependencies & Complexity:** `SMS-201`, `SMS-303` · `[M]`
  - **Expected Benefits & Potential Risks:** Seamless mobile/desktop contact sync & composer autocomplete.
  - **Regression Impact:** Enforces per-domain/org RBAC so foreign tenant directories remain invisible.
  - **Acceptance Criteria, Validation & Rollback:** CardDAV `addressbook-query` & multi-org GAL isolation tests pass `100%`. **Rollback:** Disable `/dav/addressbooks` route cleanly.

- [ ] **SMS-904 — Implement Tasks (`VTODO`) & Multiple Task Lists Over CalDAV & REST** `[P0]` `[Must]`
  - **Technical Justification:** Completes baseline Zimbra/DAVx5 VTODO task lists (`priority`, `due`, `percent-complete`, shared ACLs).
  - **Repository & Affected Files:** `backend/internal/dav/{tasks.go,tasks_test.go}`.
  - **Dependencies & Complexity:** `SMS-901` · `[S]`
  - **Expected Benefits & Potential Risks:** Reuses `go-webdav` CalDAV `VTODO` component storage cleanly.
  - **Regression Impact:** None (`VEVENT` vs `VTODO` partitioned cleanly).
  - **Acceptance Criteria, Validation & Rollback:** `go test -race ./internal/dav/...` verifies create/complete/recur/share flows. **Rollback:** Disable task tab visibility in Webmail UI.

- [ ] **SMS-1001 — Build Shared Inbox Entities, Passwordless Team ACLs & Contextual Per-User Read State** `[P0]` `[Must]`
  - **Technical Justification:** Core differentiating capability (`Spark`/`Front`/`Missive`): teams collaborate on `support@`/`sales@` via `viewer`/`replier`/`manager` ACLs without sharing credentials (`CWE-798`).
  - **Repository & Affected Files:** `backend/internal/collab/{shared_inbox.go,read_state.go,shared_inbox_test.go}`.
  - **Dependencies & Complexity:** `SMS-204`, `SMS-601` · `[M]`
  - **Expected Benefits & Potential Risks:** Audited access per employee; revoking one teammate never requires changing a shared mailbox password.
  - **Regression Impact:** Isolated ACL table + IMAP/JMAP shared namespace hooks.
  - **Acceptance Criteria, Validation & Rollback:** `viewer` cannot reply/send; non-members get HTTP `403`; per-user unread counters remain independent. **Rollback:** Disable Shared Inbox feature gate per domain.

- [ ] **SMS-1002 — Implement Shared Inbox Assignment State Machine, Deadlines & Snooze Wake-Up Worker** `[P0]` `[Must]`
  - **Technical Justification:** Tracks ownership (`unassigned` -> `open` -> `waiting` -> `resolved` -> `closed`), due deadlines, and snooze wake-ups cleanly.
  - **Repository & Affected Files:** `backend/internal/collab/{assignment.go,snooze_worker.go}`.
  - **Dependencies & Complexity:** `SMS-1001` · `[M]`
  - **Expected Benefits & Potential Risks:** Prevents duplicate or dropped customer support replies.
  - **Regression Impact:** Every transition logs actor + timestamp into `audit_logs`.
  - **Acceptance Criteria, Validation & Rollback:** Invalid transitions fail cleanly; snooze timer re-surfaces thread at exact UTC deadline. **Rollback:** Pause `snooze_worker` goroutine without data loss.

- [ ] **SMS-1003 — Implement Private Internal Comments, `@mentions` & Leak-Proof Outbound MIME Guard** `[P0]` `[Must]`
  - **Technical Justification:** Allows teammates to discuss threads privately inside the reading pane while strictly guaranteeing private notes NEVER enter outbound SMTP MIME (`RSK-004`).
  - **Repository & Affected Files:** `backend/internal/collab/{comments.go,mentions.go}`, `backend/internal/mail/smtp_outbound_guard.go`.
  - **Dependencies & Complexity:** `SMS-1002` · `[M]`
  - **Expected Benefits & Potential Risks:** High team velocity + localization (`en`/`id` `@mention` alerts) with mathematical separation from email tables.
  - **Regression Impact:** Structurally blocked at DB query & SMTP serializer layers.
  - **Acceptance Criteria, Validation & Rollback:** Negative security test injecting internal comment IDs into outbound reply/forward payload fails closed `100%`. **Rollback:** Toggle comments pane read-only.

- [ ] **SMS-1004 — Implement Live WebSocket Presence / Collision Detection (Plus `Shared Drafts` in `P3`)** `[P0]` `[Must]`
  - **Technical Justification:** Prevents two support agents replying simultaneously to the same thread via TTL heartbeat WebSocket indicators (`Viewing` / `Typing a reply`).
  - **Repository & Affected Files:** `backend/internal/collab/{presence_hub.go,presence_test.go}`.
  - **Dependencies & Complexity:** `SMS-1001` · `[M]`
  - **Expected Benefits & Potential Risks:** Sub-100ms live collision banners in Reading Pane & Thread List.
  - **Regression Impact:** Uses bounded per-room pubsub channel; graceful fallback if WS disconnects.
  - **Acceptance Criteria, Validation & Rollback:** Dual-client test verifies live badge appear/expire within 30s TTL after tab close. **Rollback:** Disable WS presence channel without affecting mail send/read.

- [ ] **SMS-1101 — Build Admin Bento Overview & Live Service Health Matrix (`SparkPanelHost` UI + `en`/`id`)** `[P0]` `[Must]`
  - **Technical Justification:** Matches `SparkPanelHost` `OverviewPage` visually (`InfoBox`, `PanelCard`, `NmsTimeSeriesChart`, live service + compiled version matrix, RBL alert strip) cleanly localized in `en` & `id`.
  - **Repository & Affected Files:** `frontend/src/pages/admin/AdminOverviewPage.tsx`, `/api/admin/v1/overview`, `locales/{en,id}.json`.
  - **Dependencies & Complexity:** `SMS-106`, `SMS-502`, `SMS-701` · `[M]`
  - **Expected Benefits & Potential Risks:** Single-glance server health without `omitempty` zero-value display regressions.
  - **Regression Impact:** Preserves 1:1 OLED Dark (`#09090B`/`#121215`) & WCAG AAA Light palette tokens.
  - **Acceptance Criteria, Validation & Rollback:** `tsc --noEmit` + Vitest + Playwright dark/light/EN/ID checks pass at `0` console errors. **Rollback:** Roll back static frontend dist bundle.

- [ ] **SMS-1102 — Build Admin Domain CRUD, DNS/DKIM/MTA-STS Wizard & ACME SSL UI** `[P0]` `[Must]`
  - **Technical Justification:** Guided AdminLTE-style wizard integrating domain creation, Dual-DKIM display, live `dig`/`unbound` lookup checks, and 1-click Let's Encrypt issuance. SparkMailServer operates as recursive-only resolver — no authoritative DNS zone provisioning.
  - **Repository & Affected Files:** `frontend/src/pages/admin/DomainsPage.tsx`.
  - **Dependencies & Complexity:** `SMS-502`, `SMS-1101` · `[M]`
  - **Expected Benefits & Potential Risks:** Cuts new-domain mail setup from 30 mins of CLI edits to `< 60s`.
  - **Regression Impact:** Preserves domain alias & catch-all validation cleanly.
  - **Acceptance Criteria, Validation & Rollback:** E2E Playwright wizard + live DNS check mocks pass in `en` and `id`. **Rollback:** Revert frontend asset package.

- [ ] **SMS-1103 — Build Admin User, Mailbox, Alias & Distribution List CRUD + `AccountXRayDrawer`** `[P0]` `[Must]`
  - **Technical Justification:** Implements AdminLTE-grade server-side DataTables with bulk selection, COS picker, protocol switches, _Login as User_ impersonation, CIDR login rules, and `AccountXRayDrawer`.
  - **Repository & Affected Files:** `frontend/src/pages/admin/{AccountsPage,DistributionListsPage}.tsx`, `components/AccountXRayDrawer.tsx`.
  - **Dependencies & Complexity:** `SMS-203`, `SMS-1101` · `[L]`
  - **Expected Benefits & Potential Risks:** Full Zimbra/iRedAdmin-Pro account administration parity inside `SparkPanelHost` chrome.
  - **Regression Impact:** Bulk operations bounded & confirmed with modal guard (`Modal.tsx`).
  - **Acceptance Criteria, Validation & Rollback:** E2E CRUD + impersonation banner + X-Ray inspection pass across desktop & mobile drawers. **Rollback:** Revert frontend bundle cleanly.

- [ ] **SMS-1201 — Build 3-Pane Webmail Workspace (Folder Tree, Virtualized Thread List, Sanitized Reading Pane)** `[P0]` `[Must]`
  - **Technical Justification:** Core end-user mail interface (`:2083`) featuring 60fps virtualized thread list (`100k+` rows), JMAP batch fetch, SPF/DKIM/DMARC/S/MIME badges, `DOMPurify` + sandboxed frame + default remote-image block.
  - **Repository & Affected Files:** `frontend/src/pages/webmail/{MailWorkspacePage,ThreadList,ReadingPane}.tsx`, `lib/sanitize.ts`.
  - **Dependencies & Complexity:** `SMS-106`, `SMS-601`, `SMS-602` · `[L]`
  - **Expected Benefits & Potential Risks:** Eliminates legacy PHP webmail CVEs (`Roundcube CVE-2025-68461` SVG XSS) completely.
  - **Regression Impact:** Keyboard shortcuts (`J`/`K`/`R`/`A`/`E`/`/`) never hijack active text inputs.
  - **Acceptance Criteria, Validation & Rollback:** XSS payload corpus (`<svg onload>`, CSS `url()`) neutralized `100%`; `10k` row virtual scroll smooth (`>=55fps`). **Rollback:** Revert SPA dist / keep Dovecot IMAP operational.

- [ ] **SMS-1202 — Build Safe HTML Composer, Multi-Identity Switcher, Attachments & Keyboard Shortcuts** `[P0]` `[Must]`
  - **Technical Justification:** Complete Zimbra-grade compose drawer/modal with Send-As identity selector, HTML signatures, inline drag-drop attachments, and JMAP `EmailSubmission`.
  - **Repository & Affected Files:** `frontend/src/pages/webmail/ComposerModal.tsx`, `frontend/src/hooks/useHotkeys.ts`.
  - **Dependencies & Complexity:** `SMS-1201` · `[M]`
  - **Expected Benefits & Potential Risks:** Fast daily productivity with automatic draft saving & sanitized compose output.
  - **Regression Impact:** Oversized attachment-to-Briefcase link seamlessly activates once `SMS-905` lands.
  - **Acceptance Criteria, Validation & Rollback:** Compose -> draft autosave -> send -> Sent folder reflection passes Playwright E2E in `en` & `id`. **Rollback:** Revert compose modal release.

- [ ] **SMS-1207 — Build Mobile-First Responsive Webmail Stack (`<768px` History Stack, MIUI/HyperOS Safe-Area, Swipe)** `[P0]` `[Must]`
  - **Technical Justification:** Delivers genuine mobile webmail usability across iOS Safari & Android Chrome/Xiaomi HyperOS (punch-hole safe insets `env(safe-area-inset-*)`, `100dvh`, `overflow-x: clip`, `>=48px` targets, swipe triage).
  - **Repository & Affected Files:** `frontend/src/styles/tokens.css`, `frontend/src/pages/webmail/MobileMailStack.tsx`, `tests/e2e/responsive.spec.ts`.
  - **Dependencies & Complexity:** `SMS-1201`, `SMS-1202`, `SMS-1001` · `[M]`
  - **Expected Benefits & Potential Risks:** Native-app mobile ergonomics directly in browser/PWA with zero clipping across all 18 viewports (`320px–3840px`).
  - **Regression Impact:** Extends verified `SparkPanelHost/tests/e2e/responsive.spec.ts` matrix cleanly.
  - **Acceptance Criteria, Validation & Rollback:** Playwright asserts `scrollWidth <= clientWidth`, zero overlapping bottom gesture bars, and working browser Back pane history on `320px`, `375px`, `390px`, `412px`. **Rollback:** Toggle mobile stack layout flag if needed.

- [ ] **SMS-1301 — Build Debian `12/13` & Ubuntu `24.04/26.04` Native `.deb` Packaging & Post-Install Engine** `[P0]` `[Must]`
  - **Technical Justification:** Adapts `SparkPanelHost/scripts/build_deb.sh` cleanly for `sparkmailhost`/`sparkmailserver` `.deb` artifacts with isolated `/var/sparkmail/tmp` staging (`RSK-005` Debian 13 RAM `/tmp` fix) and AppArmor profiles.
  - **Repository & Affected Files:** `packaging/deb/`, `packaging/apparmor/`, `scripts/build_deb.sh`, `installer/install.sh`.
  - **Dependencies & Complexity:** `SMS-401`, `SMS-1101`–`SMS-1207` · `[L]`
  - **Expected Benefits & Potential Risks:** Repeatable headless installation on Debian 12/13 and Ubuntu 24.04/26.04.
  - **Regression Impact:** Reuses `deb` postinst non-clobbering `/var/sparkmail/tmp` permission logic.
  - **Acceptance Criteria, Validation & Rollback:** `lintian` clean + fresh install -> mail send/receive E2E passes across all 4 `.deb` distro containers. **Rollback:** `apt-get install sparkmailserver=<prev_ver>` + snapshot restore.

- [ ] **SMS-1302 — Build EL9 & EL10 (`GOAMD64=v3`) `.rpm` Packaging, `firewalld` & SELinux `Enforcing` Module** `[P0]` `[Must]`
  - **Technical Justification:** Resolves `SparkPanelHost` lack of RHEL-family support (`AUD-SPH-05`/`08`) with native SPEC files, `GOAMD64=v3` EL10 optimization, EPEL+CRB/`valkey` detection, and custom `sparkmail.te` -> `sparkmail.pp` SELinux module (`RSK-006`).
  - **Repository & Affected Files:** `packaging/rpm/sparkmailserver.spec`, `packaging/selinux/{sparkmail.te,sparkmail.fc}`, `scripts/build_rpm.sh`.
  - **Dependencies & Complexity:** `SMS-401`, `SMS-1301` · `[L]`
  - **Expected Benefits & Potential Risks:** Production operation on Rocky/Alma/RHEL 9 & 10 with **SELinux `Enforcing`** (`0` AVC denials).
  - **Regression Impact:** Does not weaken host SELinux state (`Enforcing` enforced continuously).
  - **Acceptance Criteria, Validation & Rollback:** `rpmlint` clean; `ausearch -m AVC -ts recent` returns zero denials during full SMTP/IMAP/Webmail/Backup exercise on EL9 & EL10. **Rollback:** `dnf downgrade` + `semodule -r sparkmail`.

- [ ] **SMS-1303 — Implement Systemd Hardening Units (`sparkmail-web/agent/worker`) & Kernel `sysctl` Baseline** `[P0]` `[Must]`
  - **Technical Justification:** Mirrors `SparkPanelHost/installer/systemd/panel-web.service` (`CapabilityBoundingSet=`, `MemoryDenyWriteExecute=yes`, `ProtectSystem=strict`, `NoNewPrivileges=yes`) cleanly across all services.
  - **Repository & Affected Files:** `packaging/systemd/{sparkmail-web,sparkmail-agent,sparkmail-worker}.service`, `installer/sysctl/99-sparkmail.conf`.
  - **Dependencies & Complexity:** `SMS-1301`, `SMS-1302` · `[M]`
  - **Expected Benefits & Potential Risks:** Minimizes kernel attack surface (`CWE-250`) and tunes TCP/inotify limits for high-concurrency mail servers.
  - **Regression Impact:** Unit permissions tested explicitly against all `ReadWritePaths`.
  - **Acceptance Criteria, Validation & Rollback:** `systemd-analyze security` scores `<= 2.5 SAFE` (`sparkmail-web`) with zero driver breakage. **Rollback:** Revert unit drop-in override + `systemctl daemon-reload`.

- [ ] **SMS-1304 — Build `sparkmail-cli` (`zmprov`/`zmcontrol` Parity), Init Wizard (`en`/`id`) & Restic `>=0.20` DR Engine** `[P0]` `[Must]`
  - **Technical Justification:** Gives Linux Superadmins fast CLI automation (`domain`, `account`, `dl`, `cos`, `queue`, `services`, `quarantine`, `tracking`, `backup`, `upgrade`), pre-migration DB snapshots, and guided `--lang en|id` bootstrap.
  - **Repository & Affected Files:** `backend/cmd/sparkmail-cli/{main.go,wizard.go,prov.go,queue.go,backup_cli.go,upgrade.go}`.
  - **Dependencies & Complexity:** `SMS-1301`, `SMS-1302`, `SMS-AUD-04` · `[M]`
  - **Expected Benefits & Potential Risks:** 100% parity with Zimbra/iRedMail administrator CLI ergonomics + mandatory `restic >= 0.20.0` check (`Sec #22180`).
  - **Regression Impact:** Idempotent CLI exits `0` cleanly when resources already match state.
  - **Acceptance Criteria, Validation & Rollback:** Fresh install -> `sparkmail-cli init --lang id` -> domain+mailbox create -> Restic backup & test-restore passes completely. **Rollback:** CLI `upgrade` auto-creates restore point before touching schema/files.

---

### 10.3 `P1 — HIGH` Release Tasks (Enterprise Feature Parity, Identity Federation, Backup/Migration & Admin/Collab Polish)

- [ ] **SMS-AUD-07 — Add PostgreSQL Schema Checksum Drift Alert & Migration Down-Script Verification** `[P1]`
  - **Technical Justification:** Extends `SparkPanelHost/backend/internal/web/store/store.go:123` (`AUD-SPH-07`) to fail safely if applied migration file hashes mutate unexpectedly and ensures every migration has verified down-rollback SQL.
  - **Repository & Affected Files:** `backend/internal/web/store/migrator.go`, `backend/migrations/*/*.down.sql`.
  - **Dependencies & Complexity:** `SMS-201` · `[S]`
  - **Expected Benefits & Potential Risks:** Prevents silent schema drift in clustered/long-lived deployments (`RSK-008`).
  - **Regression Impact:** Zero impact on fresh installs; validates checksums transparently on upgrades.
  - **Acceptance Criteria, Validation & Rollback:** Tampering test migration file aborts startup cleanly; down-migration restores clean previous schema in CI. **Rollback:** Restore pre-upgrade SQLite/Postgres backup snapshot.

- [ ] **SMS-AUD-08 — Harden Optional Roundcube SSO (`HKDF` Subkey + One-Time POST Exchange) & Fix DB CLI Stdin Secret Passing** `[P1]`
  - **Technical Justification:** Eliminates URL HMAC query exposure (`CWE-598`) and master key reuse (`CWE-326`, `AUD-SPH-04`) on optional Roundcube installations, and pipes SQL DDL via stdin (`RunDirectWithInput`) so DB passwords never appear in `/proc/<pid>/cmdline` (`CWE-214`, `AUD-SPH-09`).
  - **Repository & Affected Files:** `backend/internal/web/api/webmail_sso.go`, `recipes/webmail/`, `backend/internal/agent/drivers/database.go`.
  - **Dependencies & Complexity:** `SMS-302`, `SMS-501` · `[M]`
  - **Expected Benefits & Potential Risks:** Protects credentials cleanly both in Nginx access logs and local `ps` tables.
  - **Regression Impact:** Optional Roundcube SSO remains backwards-disabled until companion plugin installed.
  - **Acceptance Criteria, Validation & Rollback:** Nginx access logs record zero `_sso_sig` secrets; `ps aux` / `/proc/*/cmdline` capture shows zero SQL passwords during DB provisioning. **Rollback:** Disable optional Roundcube SSO endpoint without impacting native JMAP Webmail.

- [ ] **SMS-202 — Implement Class of Service (`COS`) Inheritance Engine & Per-User/Domain Overrides** `[P1]` `[Should]`
  - **Technical Justification:** Core Zimbra multi-tenant scaling mechanism defining reusable quota, retention, protocol toggles, outbound limits, and feature flags with per-account overrides.
  - **Repository & Affected Files:** `backend/internal/core/{cos_service.go,cos_test.go}`.
  - **Dependencies & Complexity:** `SMS-201` · `[M]`
  - **Expected Benefits & Potential Risks:** Bulk updates across thousands of users via single COS profile edit.
  - **Regression Impact:** Accounts without custom override inherit domain default COS transparently.
  - **Acceptance Criteria, Validation & Rollback:** Inheritance cascade tests (`global default -> domain COS -> account override`) pass cleanly. **Rollback:** Detach COS link cleanly per account without altering stored quota integers.

- [ ] **SMS-208 — Extend Distribution Lists with Dynamic LDAP/SQL Filter Queries (`zmprov cddl` Parity)** `[P1]` `[Should]`
  - **Technical Justification:** Completes Zimbra Dynamic Distribution Lists matching user attributes (`department=Finance`, `@domain`) while excluding calendar room/equipment resources automatically.
  - **Repository & Affected Files:** `backend/internal/core/dynamic_dl.go`.
  - **Dependencies & Complexity:** `SMS-203`, `SMS-202` · `[S]`
  - **Expected Benefits & Potential Risks:** Eliminates manual DL membership churn in large organizations.
  - **Regression Impact:** Uses safe parameterized filter AST (zero raw SQL/LDAP injection `CWE-89/90`).
  - **Acceptance Criteria, Validation & Rollback:** Query excludes resource accounts cleanly; filter injection attempt rejected `400`. **Rollback:** Fall back to materialized static member list cache.

- [ ] **SMS-304 — Implement Per-Domain LDAP / Active Directory Federation (`Bind` + Auto-Sync + Fallback)** `[P1]` `[Must]`
  - **Technical Justification:** Allows enterprise customers to authenticate against corporate AD/OpenLDAP per domain without breaking other hosted tenants (`iRedMail` / `Zimbra` external auth parity).
  - **Repository & Affected Files:** `backend/internal/auth/ldap_provider.go`, `backend/internal/core/ldap_sync.go`.
  - **Dependencies & Complexity:** `SMS-201`, `SMS-301` · `[M]`
  - **Expected Benefits & Potential Risks:** Preserves TLS certificate verification (`StartTLS`/LDAPS verified) — never repeating `OrbDNS` insecure TLS anti-patterns.
  - **Regression Impact:** Optional local fallback auth policy configurable per domain during AD outages.
  - **Acceptance Criteria, Validation & Rollback:** Mock OpenLDAP + LDAPS cert verification + LDAP filter escape (`CWE-90`) tests pass. **Rollback:** Toggle domain `auth_mode` back to `local`.

- [ ] **SMS-305 — Implement Per-Domain OIDC & SAML 2.0 SSO Providers (`Keycloak`/`Entra ID`/`Google`/`Okta`)** `[P1]` `[Should]`
  - **Technical Justification:** Modern Zero-Trust enterprise SSO with domain-scoped callback URIs, strict signature validation, and `sparkmail` IdP login button integration.
  - **Repository & Affected Files:** `backend/internal/auth/{oidc_provider.go,saml_provider.go}`.
  - **Dependencies & Complexity:** `SMS-302` · `[L]`
  - **Expected Benefits & Potential Risks:** Protects against SAML XML signature wrapping (`CWE-347`) via validated XML library & strict issuer/audience checks.
  - **Regression Impact:** Completely isolated per domain; local superadmin break-glass URL always remains accessible.
  - **Acceptance Criteria, Validation & Rollback:** Mock OIDC PKCE & signed SAML assertion tests + XML replay rejection tests pass. **Rollback:** Disable domain SSO flag via API or `sparkmail-cli`.

- [ ] **SMS-306 — Build Account Lifecycle, Pre-Termination Staging Archive & Safe Hard-Purge Worker** `[P1]` `[Must]`
  - **Technical Justification:** Mirrors `SparkPanelHost`'s lifecycle protections cleanly: deleting a mailbox snapshots/holds active mail when Litigation Hold exists or stages configurable grace recovery before `/var/vmail` removal.
  - **Repository & Affected Files:** `backend/internal/core/lifecycle.go`, `backend/internal/web/workers/cleanup_worker.go`.
  - **Dependencies & Complexity:** `SMS-206`, `SMS-501` · `[S]`
  - **Expected Benefits & Potential Risks:** Stops catastrophic accidental employee mailbox deletion.
  - **Regression Impact:** Enforces Litigation Hold precedence cleanly over retention expiry.
  - **Acceptance Criteria, Validation & Rollback:** Soft-deleted mailbox restores cleanly within grace period; Litigation Hold blocks `cleanup_worker` purge completely. **Rollback:** Restore mailbox from pre-purge Restic snapshot.

- [ ] **SMS-504 — Implement Server Telemetry Ring Buffer, Systemd Service Matrix & 30-Pillar Security Posture API** `[P1]` `[Must]`
  - **Technical Justification:** Streams CPU/RAM/Disk I/O/Queue/Spam/WAF charts (`SparkPanelHost` `telemetry_extended.go` + `posture.go` enhanced with `Unbound >= 1.26.3`, `Coraza >= v3.8.1`, `Postfix`, `Dovecot 2.4` checks) via WebSocket/REST.
  - **Repository & Affected Files:** `backend/internal/web/api/{telemetry.go,posture.go}`, `internal/web/workers/telemetry_worker.go`.
  - **Dependencies & Complexity:** `SMS-104`, `SMS-402`–`SMS-405`, `SMS-AUD-04` · `[M]`
  - **Expected Benefits & Potential Risks:** Proactive anomaly detection (queue spikes, auth sprays, disk saturation) localized in `en`/`id`.
  - **Regression Impact:** Explicit non-`omitempty` DTO JSON tags keep UI counters accurate at `0`.
  - **Acceptance Criteria, Validation & Rollback:** Telemetry ring buffer prunes old partitions cleanly; WebSocket stream recovers cleanly after daemon restart. **Rollback:** Fall back to HTTP polling on telemetry page.

- [ ] **SMS-604 — Implement Autoconfig (`Thunderbird`), Autodiscover (`Outlook`), Signed `.mobileconfig` & QR Onboarding** `[P1]` `[Should]`
  - **Technical Justification:** 1-click zero-typo onboarding across iOS Mail/Calendar/Contacts, macOS, Android (`DAVx5`/`FairEmail`/JMAP), Outlook, and Thunderbird (`CWE-79`/XML escaping enforced).
  - **Repository & Affected Files:** `backend/internal/mail/{autodiscover.go,mobileconfig.go}`.
  - **Dependencies & Complexity:** `SMS-501`, `SMS-901`, `SMS-903` · `[S]`
  - **Expected Benefits & Potential Risks:** Cuts helpdesk setup tickets drastically while distributing valid TLS ports (`993`, `465`, `/dav/*`, `/jmap`).
  - **Regression Impact:** Isolated `.well-known/*` HTTP handlers; safe XML encoding enforced.
  - **Acceptance Criteria, Validation & Rollback:** XML schema & signed `.mobileconfig` plist tests pass; QR payload embeds App Password/OAuth helper cleanly. **Rollback:** Disable auto-provision profile generation route.

- [ ] **SMS-605 — Implement Mail Archiving / Journaling, eDiscovery FTS, Litigation Hold & HSM Cold Tiering (`zmhsm`)** `[P1]` `[Should]`
  - **Technical Justification:** Core Zimbra Enterprise differentiator: MTA/LMTP envelope journaling (expanding DLs/BCCs), authorized Compliance Auditor cross-mailbox search, folder/COS retention rules, Litigation Hold, and background HSM migration (`NVMe` -> cold POSIX/S3 `obox_fs`).
  - **Repository & Affected Files:** `backend/internal/mail/{archive.go,retention.go,hsm_worker.go,ediscovery.go}`.
  - **Dependencies & Complexity:** `SMS-206`, `SMS-207`, `SMS-204`, `SMS-501` · `[L]`
  - **Expected Benefits & Potential Risks:** Cuts primary SSD footprint while meeting legal retention mandates; audited eDiscovery searches enforce `auditor`/`global_admin` approval.
  - **Regression Impact:** HSM move preserves exact SHA-256 checksum & transparent read pointer (`blob_ref`).
  - **Acceptance Criteria, Validation & Rollback:** HSM migration moves 1,000 aged blobs to S3 tier while JMAP/IMAP reads remain byte-identical; Litigation Hold prevents purge after user deletion. **Rollback:** Halt `hsm_worker`; read fallback checks both hot and cold volume tiers.

- [ ] **SMS-705 — Implement Internal Mail Recall & Read/Delivery Tracking for Organization Senders** `[P1]` `[Should]`
  - **Technical Justification:** High-demand Zimbra/Exchange corporate feature allowing senders within internal org boundaries to recall unread internal messages atomically before viewing, emitting audited EN/ID recall notices.
  - **Repository & Affected Files:** `backend/internal/mail/recall.go`, `backend/internal/mail/recall_test.go`.
  - **Dependencies & Complexity:** `SMS-403`, `SMS-601` · `[S]`
  - **Expected Benefits & Potential Risks:** Eliminates embarrassing misdirected internal emails while failing explicitly with localized reason if already read or external.
  - **Regression Impact:** Logs every recall attempt in immutable `audit_logs`.
  - **Acceptance Criteria, Validation & Rollback:** Unread internal message retracts atomically across LMTP/DB; external/read recipients return partial/blocked status clearly. **Rollback:** Disable Recall feature toggle per COS.

- [ ] **SMS-902 — Implement Room/Equipment Resource Scheduling & Live Free/Busy Availability Lookup** `[P1]` `[Should]`
  - **Technical Justification:** Enterprise Zimbra Calendar parity supporting bookable meeting rooms/projectors with atomic double-booking prevention & manager approval workflows.
  - **Repository & Affected Files:** `backend/internal/dav/{freebusy.go,resource_scheduler.go}`.
  - **Dependencies & Complexity:** `SMS-901` · `[M]`
  - **Expected Benefits & Potential Risks:** Concurrent booking race protection using DB row locks (`SELECT ... FOR UPDATE` / serializable SQLite tx).
  - **Regression Impact:** Resource accounts excluded from regular mailbox quotas & Dynamic DLs.
  - **Acceptance Criteria, Validation & Rollback:** Concurrent goroutine race test confirms exactly `1` wins overlapping room slot. **Rollback:** Disable resource booking auto-accept cleanly.

- [ ] **SMS-905 — Implement Briefcase WebDAV (`RFC 4918`), Versioning, Protected Share Links & Attachment-to-Link** `[P1]` `[Should]`
  - **Technical Justification:** Delivers Zimbra Briefcase file storage backed by `openat2` + Blob Store, file version history, password/expiry share links, and automatic conversion of oversized `>25 MB` composer attachments into expiring Briefcase download links.
  - **Repository & Affected Files:** `backend/internal/dav/{briefcase.go,share_links.go}`.
  - **Dependencies & Complexity:** `SMS-103`, `SMS-206`, `SMS-901` · `[M]`
  - **Expected Benefits & Potential Risks:** Eliminates SMTP size bounce failures while enforcing org/user quotas strictly.
  - **Regression Impact:** `openat2` confines Briefcase paths against symlink escape completely.
  - **Acceptance Criteria, Validation & Rollback:** WebDAV mount CRUD, version restore, expired share HTTP `410`, and oversized attachment link rewrite tests pass. **Rollback:** Disable attachment auto-convert policy flag.

- [ ] **SMS-906 — Implement Centralized Groupware ACL Engine & SSRF-Safe Remote iCal Subscriptions (`netfetch`)** `[P1]` `[Must]`
  - **Technical Justification:** Unifies `read`/`write`/`manager` folder/calendar/contact/task/briefcase permissions and uses `SparkPanelHost`'s `netfetch.SafeHTTP` to fetch external `.ics` feeds without exposing internal metadata IPs (`CWE-918`).
  - **Repository & Affected Files:** `backend/internal/dav/{acl_engine.go,remote_ical.go}`.
  - **Dependencies & Complexity:** `SMS-103`, `SMS-901`, `SMS-903`, `SMS-905` · `[M]`
  - **Expected Benefits & Potential Risks:** Secure external calendar subscriptions + consistent cross-client delegation ACLs.
  - **Regression Impact:** Strict RFC 1918 / `169.254.169.254` / loopback egress block verified.
  - **Acceptance Criteria, Validation & Rollback:** SSRF probe to `http://127.0.0.1` or AWS/GCP metadata returns `403` blocked; shared calendar `read` blocks `PUT`/`DELETE`. **Rollback:** Pause remote iCal refresh worker cleanly.

- [ ] **SMS-1104 — Build Admin COS Profiles, Delegated Domain Admins & RBAC Feature Gating UI** `[P1]` `[Must]`
  - **Technical Justification:** AdminLTE UI for managing Classes of Service, Domain Admin scoping, and dynamic frontend menu gating (`useFeatureGate.ts`).
  - **Repository & Affected Files:** `frontend/src/pages/admin/{CosPackagesPage,DelegatedAdminsPage}.tsx`.
  - **Dependencies & Complexity:** `SMS-202`, `SMS-204`, `SMS-1103` · `[M]`
  - **Expected Benefits & Potential Risks:** Clean self-service delegation mirroring Zimbra & iRedAdmin-Pro.
  - **Regression Impact:** Frontend gating strictly advisory; backend `RequireRole` enforces truth.
  - **Acceptance Criteria, Validation & Rollback:** Domain Admin UI hides global infra menus and foreign API tests verify `403`. **Rollback:** Revert frontend dist release.

- [ ] **SMS-1105 — Build PMG Gateway Policy Center (`Who`/`What`/`When`/`Action` Visual Rule Builder & Simulator)** `[P1]` `[Must]`
  - **Technical Justification:** Admin UI delivering intuitive drag-order PMG object rule management, dry-run mail evaluation simulator, transport maps, and outbound smarthost settings (`en`/`id`).
  - **Repository & Affected Files:** `frontend/src/pages/admin/{GatewayRulesPage,TransportMapsPage}.tsx`.
  - **Dependencies & Complexity:** `SMS-801`, `SMS-802`, `SMS-1101` · `[L]`
  - **Expected Benefits & Potential Risks:** Eliminates manual Postfix/Rspamd config file editing for everyday mail routing/filtering.
  - **Regression Impact:** Dry-run tester validates rules before live enforcement toggle.
  - **Acceptance Criteria, Validation & Rollback:** Visual rule add -> dry-run match -> live enforcement passes Playwright E2E cleanly. **Rollback:** Toggle rule inactive cleanly in UI.

- [ ] **SMS-1106 — Build Admin Quarantine, Anti-Spam Lists, Throttling & Unified Message Tracking Center UI** `[P1]` `[Must]`
  - **Technical Justification:** Combines PMG-style correlated Tracking Timeline UI with Rspamd symbol breakdown bar charts, sanitized plain/HTML quarantine preview, Release/Learn Spam/Ham, and Allow/Block CRUD.
  - **Repository & Affected Files:** `frontend/src/pages/admin/{TrackingCenterPage,QuarantineAdminPage,AntispamThrottlePage}.tsx`.
  - **Dependencies & Complexity:** `SMS-701`–`SMS-703`, `SMS-804`, `SMS-1101` · `[L]`
  - **Expected Benefits & Potential Risks:** Sub-200ms admin mail triage matching PMG 9.x ergonomics inside `SparkPanelHost` UI.
  - **Regression Impact:** Release actions use safe POST confirmation (immune to prefetch).
  - **Acceptance Criteria, Validation & Rollback:** Queue-ID filter, quarantine preview XSS safety, and bulk release pass E2E in `en`/`id`. **Rollback:** Revert UI release; backend APIs unaffected.

- [ ] **SMS-1107 — Build Superadmin Postfix Queue, Live `journalctl` Logs, CrowdSec/`nftables` & Monaco Config Editor UI** `[P1]` `[Must]`
  - **Technical Justification:** Delivers full Linux mail server control inside `PanelCard` + local-worker Monaco editor wired to pre-save native validators (`SMS-AUD-06`) + 1-click config rollback + live firewall bans.
  - **Repository & Affected Files:** `frontend/src/pages/admin/{QueuePage,SecurityFirewallPage,ConfigEditorPage,WebTerminalPage}.tsx`.
  - **Dependencies & Complexity:** `SMS-405`, `SMS-503`, `SMS-AUD-06`, `SMS-1101` · `[M]`
  - **Expected Benefits & Potential Risks:** Zero-SSH day-2 ops with syntax-checked edits and rollback safety net.
  - **Regression Impact:** Broken syntax displays exact `postfix check`/`doveconf -n` line error in Monaco without reloading daemons.
  - **Acceptance Criteria, Validation & Rollback:** Invalid `main.cf` edit blocked cleanly; queue hold/flush and config rollback pass Playwright E2E. **Rollback:** UI 1-click rollback restores `.bak.<ts>` file immediately.

- [ ] **SMS-1203 — Build Shared Inbox Collaboration Workspace (Live Presence, Assignees, Comments `@mentions`)** `[P1]` `[Must]`
  - **Technical Justification:** Frontend companion for `SMS-1001`–`1004` displaying collision banners ("Sarah is replying..."), assignment/deadline selector, snooze, and visually distinct amber-accented Private Comment drawer.
  - **Repository & Affected Files:** `frontend/src/pages/webmail/SharedInboxPanel.tsx`, `frontend/src/hooks/useWebSocketPresence.ts`.
  - **Dependencies & Complexity:** `SMS-1001`–`1004`, `SMS-1201` · `[L]`
  - **Expected Benefits & Potential Risks:** Distinct visual boundary guarantees employees never confuse Internal Notes with External Replies.
  - **Regression Impact:** Collapses cleanly into mobile bottom drawer (`SMS-1207`) below `1024px`.
  - **Acceptance Criteria, Validation & Rollback:** Dual-browser collision banner, `@mention` notification bell alert, and assign lifecycle pass E2E. **Rollback:** Hide collaboration right panel via feature gate.

- [ ] **SMS-1204 — Build Full-Featured Calendar (Month/Week/Day/Agenda, Resources, Free/Busy) & Tasks VTODO UI** `[P1]` `[Must]` / `[Should]`
  - **Technical Justification:** Complete Zimbra Webmail Calendar + VTODO Kanban/List suite consuming `/dav/calendars`, Free/Busy availability API, and Room booking endpoints.
  - **Repository & Affected Files:** `frontend/src/pages/webmail/{CalendarPage,TasksPage}.tsx`.
  - **Dependencies & Complexity:** `SMS-901`, `SMS-902`, `SMS-904`, `SMS-1201` · `[L]`
  - **Expected Benefits & Potential Risks:** Responsive drag/create event flow matching dark/light tokens & Indonesian date formats (`i18next`).
  - **Regression Impact:** Isolated webmail sub-route.
  - **Acceptance Criteria, Validation & Rollback:** Recurring event create, Free/Busy room pick, and iTIP invite Accept pass E2E. **Rollback:** Revert SPA Calendar chunk cleanly.

- [ ] **SMS-1205 — Build CardDAV Contacts, Corporate GAL Browser & WebDAV Briefcase Explorer UI** `[P1]` `[Must]` / `[Should]`
  - **Technical Justification:** Address book CRUD, vCard import/export, GAL lookup, and Briefcase file/version/share-link manager + PDF/Markdown previewer inside Webmail SPA.
  - **Repository & Affected Files:** `frontend/src/pages/webmail/{ContactsPage,BriefcasePage}.tsx`.
  - **Dependencies & Complexity:** `SMS-903`, `SMS-905`, `SMS-1201` · `[M]`
  - **Expected Benefits & Potential Risks:** Seamless Zimbra Briefcase & Contacts parity without third-party plugins.
  - **Regression Impact:** Sandboxed PDF/Markdown rendering rejects active JS cleanly (`DOMPurify`).
  - **Acceptance Criteria, Validation & Rollback:** Upload, version rollback, password-protected share link, and CSV/vCard import pass E2E. **Rollback:** Disable Briefcase tab toggle cleanly.

- [ ] **SMS-1206 — Build User Self-Service Portal (2FA/Passkeys, App Passwords, Visual Sieve, Personal Quarantine, Mobile QR)** `[P1]` `[Must]`
  - **Technical Justification:** Empowers mailbox users to configure MFA, generate App Passwords, build Sieve filters visually, inspect personal quarantine, purge large attachments, switch `EN`/`ID` or Dark/Light theme, and scan QR codes.
  - **Repository & Affected Files:** `frontend/src/pages/webmail/SettingsPortalPage.tsx`.
  - **Dependencies & Complexity:** `SMS-303`, `SMS-603`, `SMS-604`, `SMS-701` · `[M]`
  - **Expected Benefits & Potential Risks:** Offloads 80%+ routine password/filter/mobile support requests from admins.
  - **Regression Impact:** All rules validated cleanly via `sievec` before activation.
  - **Acceptance Criteria, Validation & Rollback:** End-user Sieve visual builder, Vacation save, App Password create/revoke, and `EN`<->`ID` toggle pass E2E. **Rollback:** Revert user self-service route cleanly.

- [ ] **SMS-1208 — Build Zero-Downtime Zimbra / `Z2C` / `zmbackup` / iRedMail / IMAP Migrator (`SSHA -> Argon2id`)** `[P1]` `[Must]`
  - **Technical Justification:** Applies directly audited lessons from `Z2C v2.3.0`, `Z2Z v1.0.6`, and `zmbackup`: imports Zimbra/Carbonio domains, COS/quotas, DLs, LDIF `SSHA`/`PBKDF2` hashes (transparently upgraded to `Argon2id` via Dovecot post-login hook), Sieve scripts, OOO, mailboxes (IMAP sync / `.tgz`), and ICS/vCards — eliminating `Z2C` overwrite bugs cleanly.
  - **Repository & Affected Files:** `backend/cmd/sparkmail-cli/migrate.go`, `backend/internal/migration/{zimbra_importer,iredmail_importer,imapsync}.go`, `installer/dovecot/postlogin_rehash.sh`.
  - **Dependencies & Complexity:** `SMS-301`, `SMS-403`, `SMS-501`, `SMS-901`, `SMS-903` · `[L]`
  - **Expected Benefits & Potential Risks:** Lossless migration off legacy Zimbra (freeing teams from Java/swatchdog CVEs) without forcing simultaneous global password resets. Risk: missing `SSHA` salt decoding verified across sample ZCS `10.1` LDIF exports.
  - **Regression Impact:** Purely additive dry-run (`--dry-run`) + resumable checkpoint state file (`flock`-locked).
  - **Acceptance Criteria, Validation & Rollback:** Test migration of mock Zimbra (`Z2C` export + LDIF + IMAP + `.ics`/`.vcf`) preserves passwords (auto-rehashed on first IMAP/Webmail login), DLs, quotas, and folders 100%. **Rollback:** Target org rollback script deletes imported staging org cleanly without modifying source Zimbra host.

---

### 10.4 `P2 — MEDIUM` Release Tasks (HA Clustering, Advanced Compliance, White-Labeling, EAS & Verification Suite)

- [ ] **SMS-AUD-09 — Implement Symmetric `TrustedProxyResolver`, Align Design Tokens & Add `nftables` Port `4190` State Sync** `[P2]`
  - **Technical Justification:** Fixes `tokens.css:55` (`#cbd5e1`) vs `docs/04:10` (`#E2E8F0`) documentation drift (`AUD-SPH-11`), aligns `X-Forwarded-Proto`/`X-Forwarded-For` behind trusted CIDRs (`AUD-SPH-10`), adds ManageSieve port `4190`, and ensures `@blocked_ipv4`/`@blocked_ipv6` sets re-hydrate after `sparkpanel.nft` reload.
  - **Repository & Affected Files:** `docs/design/UI_UX_DESIGN_SYSTEM.md`, `frontend/src/styles/tokens.css`, `backend/internal/web/api/middleware.go`, `installer/nftables/sparkmail.nft`.
  - **Dependencies & Complexity:** `SMS-302`, `SMS-405` · `[S]`
  - **Expected Benefits & Potential Risks:** Eliminates subtle ManageSieve blocks on new installs and temporary unbans after firewall rule reloads.
  - **Regression Impact:** Backwards-compatible when `trusted_proxies` list defaults to loopback `127.0.0.1/32,::1/128`.
  - **Acceptance Criteria, Validation & Rollback:** `nft -c -f sparkmail.nft` passes; firewall reload preserves DB blocklist entries; ManageSieve `:4190` reachable cleanly. **Rollback:** Restore prior `sparkmail.nft` ruleset.

- [ ] **SMS-805 — Implement Gateway HA Cluster State Sync (Primary <-> Secondary Mail/Gateway Nodes Over mTLS)** `[P2]` `[Should]`
  - **Technical Justification:** Proxmox Mail Gateway 9.x parity synchronizing object rules, transport maps, Rspamd allow/block lists, quarantine metadata, and RBL telemetry across HA cluster nodes with verified mTLS peer certs (`CWE-295`).
  - **Repository & Affected Files:** `backend/internal/gateway/{cluster_sync.go,cluster_test.go}`, `/api/gateway/v1/cluster/*`.
  - **Dependencies & Complexity:** `SMS-802`, `SMS-804` · `[M]`
  - **Expected Benefits & Potential Risks:** Zero-downtime active-active/active-passive MX gateway failover. Risk: split-brain prevented via monotonic cluster config version epochs + primary lease.
  - **Regression Impact:** Single-node deployments bypass sync loop cleanly.
  - **Acceptance Criteria, Validation & Rollback:** Two-node mTLS cluster test syncs rule change within `< 5s`; expired/self-signed untrusted certs rejected `100%`. **Rollback:** Detach secondary node cleanly into standalone mode.

- [ ] **SMS-1005 — Implement Shared Inbox Team Templates (`Anti-SSTI`) & SLA Response Analytics** `[P2]` `[Should]`
  - **Technical Justification:** Boosts customer support team productivity with canned replies using literal key-value placeholder replacement (immune to Go template/SSTI execution) and aggregates First Response Time / Resolution SLA compliance metrics.
  - **Repository & Affected Files:** `backend/internal/collab/{templates.go,sla_analytics.go}`.
  - **Dependencies & Complexity:** `SMS-1002` · `[S]`
  - **Expected Benefits & Potential Risks:** Eliminates repetitive typing while giving managers SLA trend visibility.
  - **Regression Impact:** Isolated tables (`team_templates`, SLA views).
  - **Acceptance Criteria, Validation & Rollback:** SSTI injection strings `{{.Secrets}}` render strictly literally; SLA math matches fixture datasets across business-hour rules. **Rollback:** Hide Templates/Analytics tab via feature flag.

- [ ] **SMS-1108 — Build Admin Restic `>=0.20` 3-2-1 Backups, White-Label Branding & Per-Domain SAML/OIDC Wizard UI** `[P2]` `[Should]`
  - **Technical Justification:** Provides guided SSO wizard (`Keycloak`/`Entra ID`/`Google`/`Okta`), multi-destination Restic/S3 backup & test-restore scheduler, and per-domain/tenant logo/favicon/title white-labeling (`AdminLTE` card wizard).
  - **Repository & Affected Files:** `frontend/src/pages/admin/{BackupsPage,SsoWizardPage,BrandingPage}.tsx`.
  - **Dependencies & Complexity:** `SMS-305`, `SMS-1101`, `SMS-1304` · `[M]`
  - **Expected Benefits & Potential Risks:** Enables MSP/reseller white-labeling and zero-CLI backup recovery verification.
  - **Regression Impact:** Custom brand uploads validated via magic-bytes + DOMPurify (`SVG` disallowed for logo upload to stop `CVE-2025-68461` class SVG XSS!).
  - **Acceptance Criteria, Validation & Rollback:** Uploaded SVG logo rejected `400`; PNG/WebP renders cleanly; Restic test-restore wizard & SAML wizard pass E2E. **Rollback:** Reset branding record to default `SparkMailServer` theme tokens.

- [ ] **SMS-1109 — Build Admin Hash-Chained Audit Log Explorer, 30-Pillar Security Posture & Live DMARC Aggregate Dashboard** `[P2]` `[Should]`
  - **Technical Justification:** Surfaces SHA-256 tamper verification status, 30-Pillar host security scorecard, and parsed DMARC RUA aggregate XML deliverability reports inside `PanelCard` + `Chart.js`.
  - **Repository & Affected Files:** `frontend/src/pages/admin/{AuditLogsPage,SecurityPosturePage,DmarcReportsPage}.tsx`, `backend/internal/mail/dmarc_parser.go`.
  - **Dependencies & Complexity:** `SMS-205`, `SMS-504`, `SMS-1101` · `[M]`
  - **Expected Benefits & Potential Risks:** Turns opaque RUA XML reports into actionable spoof/alignment telemetry; XML parser disables external entities (`XXE CWE-611` safe).
  - **Regression Impact:** Read-only reporting views; bounded gzip/XML decompression (`RSK-005`).
  - **Acceptance Criteria, Validation & Rollback:** XXE entity bomb rejected cleanly; audit hash tamper alert highlights corrupted sequence immediately. **Rollback:** Disable automated RUA XML ingestion worker.

- [ ] **SMS-1110 — Build Admin Compliance Archiving, Cross-Mailbox eDiscovery & HSM Cold-Storage Tiering UI** `[P2]` `[Should]`
  - **Technical Justification:** Visual interface for authorized Compliance Auditors (`auditor` / `global_admin`) to place Litigation Holds, configure NVMe -> S3/POSIX HSM schedules, and export audited eDiscovery bundles (`en`/`id`).
  - **Repository & Affected Files:** `frontend/src/pages/admin/{ArchiveEDiscoveryPage,HsmStoragePage}.tsx`.
  - **Dependencies & Complexity:** `SMS-605`, `SMS-1104` · `[M]`
  - **Expected Benefits & Potential Risks:** Full Zimbra Network Edition archiving/HSM ergonomics inside open-source platform.
  - **Regression Impact:** Every eDiscovery query and export requires dual reason entry logged to `audit_logs`.
  - **Acceptance Criteria, Validation & Rollback:** Domain Admin / regular user receives `403` on global eDiscovery; Litigation Hold toggle persists cleanly across account lifecycle actions. **Rollback:** Revert UI view without interrupting HSM background worker policies.

- [ ] **SMS-209 — Add Optional Tantivy / Meilisearch Full-Text Search Adapter & Attachment OCR Extractor Hook** `[P2]` `[Could]`
  - **Technical Justification:** Complements PostgreSQL `GIN tsvector` (`SMS-207`) for massive multi-terabyte mail clusters (>10M emails) requiring sub-20ms fuzzy search across PDF/DOCX text bodies.
  - **Repository & Affected Files:** `backend/internal/search/{external_adapter.go,extractor.go}`.
  - **Dependencies & Complexity:** `SMS-207` · `[M]`
  - **Expected Benefits & Potential Risks:** Pluggable zero-impact scale upgrade; runs attachment parsing under strict sandbox/memory timeout (`CWE-400`).
  - **Regression Impact:** Falls back transparently to PostgreSQL FTS if external search daemon offline.
  - **Acceptance Criteria, Validation & Rollback:** Search accuracy & fallback test pass cleanly. **Rollback:** Flip `search.backend=postgres` config and restart `sparkmail-web`.

- [ ] **SMS-706 — Implement Optional Server-Side S/MIME Signing & Signature Verification Badges** `[P2]` `[Could]`
  - **Technical Justification:** Displays cryptographic trust badges for incoming `application/pkcs7-mime`/`pkcs7-signature` emails and allows COS-enabled orgs to manage public S/MIME certificates cleanly.
  - **Repository & Affected Files:** `backend/internal/mail/smime.go`, `frontend/src/components/webmail/SmimeBadge.tsx`.
  - **Dependencies & Complexity:** `SMS-602`, `SMS-1201` · `[M]`
  - **Expected Benefits & Potential Risks:** Enterprise compliance upgrade for regulated sectors; never weakens chain/CRL/OCSP validation.
  - **Regression Impact:** Verification-only failure warns user cleanly without blocking mail readability.
  - **Acceptance Criteria, Validation & Rollback:** Valid signed/self-signed/tampered S/MIME test corpus classifies `Trusted` / `Untrusted` / `Tampered` cleanly. **Rollback:** Toggle `smime.verify=false` in COS config.

- [ ] **SMS-1305 — Build Optional Isolated Exchange ActiveSync (`EAS 16.1`) Bridge, Tuned `Ping` HBI & MDM Device Policy** `[P2]` `[Should]`
  - **Technical Justification:** Delivers native iOS Mail/Outlook EAS sync & MDM remote-wipe (`ADR-005`) while isolating EAS complexity behind a dedicated local bridge proxy (`>1800s` Nginx timeout preventing iOS Status `110` / HTTP `500` drops).
  - **Repository & Affected Files:** `backend/internal/eas/`, `packaging/systemd/sparkmail-eas-bridge.service`, `frontend/src/pages/admin/MobileDevicesPage.tsx`.
  - **Dependencies & Complexity:** `SMS-601`, `SMS-901`, `SMS-903` · `[L]`
  - **Expected Benefits & Potential Risks:** Zero-config Exchange parity for legacy Outlook/MDM fleets without destabilizing Go mail core.
  - **Regression Impact:** Completely optional disabled-by-default service unit; JMAP/DAV push unaffected.
  - **Acceptance Criteria, Validation & Rollback:** Mock EAS `FolderSync` / `Ping` (`HBI 900s–1600s`) / `RemoteWipe` state transition passes; ABQ quarantines unknown device IDs cleanly. **Rollback:** Stop/disable `sparkmail-eas-bridge.service`.

- [ ] **SMS-1306 — Execute Comprehensive Security Pen-Test Suite, Load Benchmarks, CycloneDX SBOM & EN/ID Docs Release** `[P2]` `[Must]`
  - **Technical Justification:** Empirically validates all 30 Pillars across 6 distros, generates CycloneDX/SPDX SBOMs, benchmarks Postfix/Dovecot/JMAP throughput, and publishes full bilingual (`en`/`id`) Admin, User, API, and DR runbooks.
  - **Repository & Affected Files:** `tests/{security,load}/*`, `README.md`, `CHANGELOG.md`, `DOCNOTE.md`, `docs/runbooks/DISASTER_RECOVERY.md`, SBOM artifacts.
  - **Dependencies & Complexity:** `SMS-1301`–`SMS-1304` · `[L]`
  - **Expected Benefits & Potential Risks:** Objective release evidence replacing unverified marketing claims.
  - **Regression Impact:** Forms automated nightly/release gate permanently.
  - **Acceptance Criteria, Validation & Rollback:** Open-relay, SMTP smuggling, Sieve CWE-94, HTML XSS, IDOR CWE-639, `openat2`, SSRF, `govulncheck`, Playwright 18-viewport & `en`/`id` checks all pass with `0` High/Critical findings. **Rollback:** Hold release tag cleanly if any P0/P1 gate fails.

---

### 10.5 `P3 — LOW` Release Tasks (Code Hygiene Polish, Shared Drafts, Offline PWA & Optional Assistive DX)

- [ ] **SMS-AUD-10 — Remove Duplicate Telemetry Assignment & Enforce Strict Per-Line `gosec` Annotations** `[P3]`
  - **Technical Justification:** Cleans duplicate `out.Scanned`/`out.Learned` assignment (`mail_antispam.go:493-496`, `AUD-SPH-12`) and replaces global `gosec -exclude=G301,G302,G304,G306` in `ci-security.yml:32` (`AUD-SPH-11`) with explicit audited `#nosec` comments.
  - **Repository & Affected Files:** `backend/internal/agent/drivers/mail_antispam.go`, `.github/workflows/ci-security.yml`.
  - **Dependencies & Complexity:** `SMS-105` · `[XS]`
  - **Expected Benefits & Potential Risks:** Restores full static security coverage without false-positive pipeline churn.
  - **Regression Impact:** Purely compile/lint hygiene; zero runtime behavioral shift.
  - **Acceptance Criteria, Validation & Rollback:** `gosec ./...` runs without global `-exclude=G301..G306` and exits `0`. **Rollback:** Git revert commit.

- [ ] **SMS-1006 — Implement Shared Draft Co-Review Workflow in Shared Inbox** `[P3]` `[Could]`
  - **Technical Justification:** Enhances Shared Inbox (`SMS-1004`) with optimistic-locked team draft review/approval state before customer SMTP transmission (Spark Teams parity).
  - **Repository & Affected Files:** `backend/internal/collab/shared_drafts.go`, `frontend/src/components/webmail/SharedDraftBar.tsx`.
  - **Dependencies & Complexity:** `SMS-1004`, `SMS-1203` · `[S]`
  - **Expected Benefits & Potential Risks:** Eliminates conflicting edits on sensitive external replies via version ETag lock (`HTTP 412` on conflict).
  - **Regression Impact:** Optional tab inside Shared Inbox composer; standard drafts untouched.
  - **Acceptance Criteria, Validation & Rollback:** Concurrent draft save test detects stale version cleanly without silent overwrite. **Rollback:** Disable shared drafts UI toggle.

- [ ] **SMS-1209 — Build Offline-Capable Service Worker PWA Shell & Optional Privacy-First Local AI Draft Helper** `[P3]` `[Could]`
  - **Technical Justification:** Improves flaky mobile connectivity UX (offline Draft queue + read cache scoped cleanly to IndexedDB cleared on logout) plus opt-in local LLM/Ollama summarize/translate (`en`<->`id`) disabled by default for air-gapped privacy.
  - **Repository & Affected Files:** `frontend/src/sw.ts`, `backend/internal/collab/ai_assistant_adapter.go`.
  - **Dependencies & Complexity:** `SMS-1201`, `SMS-1207` · `[M]`
  - **Expected Benefits & Potential Risks:** Zero external cloud AI data egress unless admin explicitly configures internal endpoint. Risk: logout MUST purge IndexedDB mail cache completely (`CWE-312`) on shared devices!
  - **Regression Impact:** Strictly opt-in disabled by default.
  - **Acceptance Criteria, Validation & Rollback:** Logout event clears CacheStorage & IndexedDB `100%`; offline compose queues and sends automatically on reconnect. **Rollback:** Unregister ServiceWorker cleanly via `/sw-reset.js`.

---

## 11. Testing and Validation Plan

### 11.1 Read-Only Audit Boundary vs. Isolated CI Execution Matrix

Per **Section 6** security restrictions, zero build, test, migration, or install commands were executed against existing local GitHub clones during this audit. All validation below executes exclusively inside **clean ephemeral CI containers/VMs** after explicit user authorization:

| Validation Layer                         | Target Scope & Tools                                                                                                                                                                                                                                               | Execution Trigger / Gate Condition                                 | Required Exit Criteria                                                                                                                                        |
| :--------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1. Static Analysis & Style Gate**      | Go (`gofmt`, `go vet`, `golangci-lint`, `gosec` strict, `govulncheck`), TS/React (`tsc --noEmit`, `eslint`, `stylelint`), Bash (`bash -n`, `shellcheck -s bash`), Markdown (`prettier --check`, `markdownlint-cli2`), Proto (`buf lint`), Workflows (`actionlint`) | Every PR & commit via `.github/workflows/` + local `lint-check.sh` | `0` compiler errors, `0` linter errors, `0` unresolved High/Critical `gosec`/`govulncheck` CVEs, `0` bare secrets.                                            |
| **2. Unit & Concurrency (`-race`)**      | Go packages (`core`, `auth`, `mail`, `dav`, `collab`, `gateway`, `agent/drivers`, `storage/blob`), Frontend (`vitest`)                                                                                                                                             | Every PR (`go test -race ./...`, `npm --prefix frontend run test`) | `0` data races, `>= 85%` coverage on security/parser/driver paths, explicit negative regression tests (`AUD-SPH-01..12`).                                     |
| **3. Protocol & Mail Core Interop**      | Postfix `3.11.8` + Dovecot `2.4.5` + Rspamd `4.3.0` + ClamAV `1.5.5`: SMTP smuggling probe (`bare LF`), LMTP, IMAP4rev2/IDLE, ManageSieve `:4190`, JMAP (`RFC 8620/8621`), CalDAV/CardDAV/WebDAV                                                                   | Containerized Compose/Systemd integration stage                    | `postfix check`, `doveconf -n`, `rspamadm configtest` exit `0`; GTUBE/EICAR quarantine cleanly; Release does not loop; Dual RSA+Ed25519 DKIM verifies `pass`. |
| **4. Dual-DB Migration & Portability**   | PostgreSQL `17`/`18` + SQLite `WAL`                                                                                                                                                                                                                                | DB integration job                                                 | Up migrations (`001..N`), down rollbacks, checksum tamper abort, and range partition creation pass identically on both DBs.                                   |
| **5. Security Penetration Suite**        | Open-relay, Sieve injection (`CWE-94`), HTML/SVG XSS (`CWE-79`), Internal Comment SMTP leak, IDOR (`CWE-639`), `openat2` escape, SSRF (`169.254.169.254`), CSRF, Brute-force via proxy headers                                                                     | Pre-release `ci-security` / staging pen-test stage                 | `100%` of adversarial test vectors blocked/rejected cleanly with audited log records.                                                                         |
| **6. 18-Viewport E2E & `i18n` Parity**   | Playwright headless Chromium (`desktop`, `tablet`, Xiaomi HyperOS/MIUI `320px–390px–412px` viewports, Dark + Light modes, `en` + `id` locales) + `check_i18n_parity.py`                                                                                            | Frontend + full-stack E2E stage                                    | `100%` `en.json == id.json` key parity; `0` horizontal overflow (`scrollWidth <= clientWidth`); `0` console errors; WCAG AA/AAA contrast passes.              |
| **7. 6-Distro Install & SELinux Matrix** | Debian `12`, Debian `13`, Ubuntu `24.04`, Ubuntu `26.04`, EL `9` (Alma/Rocky 9), EL `10` (`x86_64-v3` SELinux `Enforcing`)                                                                                                                                         | Release candidate `.deb`/`.rpm` clean-VM pipeline                  | Unattended install -> `sparkmail-cli init` -> Webmail send/receive -> Restic backup & restore passes with **zero `ausearch` AVC denials** on EL9/EL10.        |
| **8. Load & Soak Benchmarks**            | Postal / `smtp-source` / `imaptest` / custom Go JMAP bench (`100` concurrent IMAP IDLE + `50` JMAP users + `500` msg/min filtered gateway)                                                                                                                         | Release Candidate soak environment                                 | Search `p95 < 50ms`; Tracking query `< 200ms`; Gateway milter `< 35ms`; zero OOM / FD leaks over 24h soak.                                                    |

---

## 12. Backup and Rollback Requirements

Zero destructive upgrade, database migration, package installation, or config mutation may occur in production or CI upgrade tests without satisfying all **5 Mandatory Recovery Controls**:

1. **Mandatory Pre-Mutation Snapshot (`sparkmail-cli backup pre-upgrade`):**
   - Before touching schemas, binaries, or mail configs:
     - **PostgreSQL / SQLite:** Atomic logical dump (`pg_dump --format=custom` or SQLite `.backup`) verified by non-zero read + SHA-256 manifest in `/var/sparkmail/backups/pre-upgrade/<timestamp>/`.
     - **Config & Key Snapshot:** Encrypted/mode-`0600` archive of `/etc/{sparkmail,postfix,dovecot,rspamd,nginx,powerdns,nftables.d}` and `/var/lib/rspamd/dkim` (`tar --xattrs --acls -I zstd`) + `/etc/dovecot/users` & `/etc/postfix/virtual*` map snapshots.
2. **Database Rollback Strategy:**
   - Every schema migration in `backend/migrations/{postgres,sqlite}/` ships a deterministic paired `*.down.sql` validated in CI.
   - Upgrades run inside atomic transactions where supported + pre-migration DB dump so failed migrations trigger automatic abort & point-in-time restore (`WAL` / `pg_restore --clean`).
3. **Atomic Service Configuration Rollback (`WriteAtomic` + `.bak.<ts>`):**
   - Every mutation through `ConfigEditor` or mail/DNS drivers writes via temp file inside `/var/sparkmail/tmp` or target parent directory (`os.OpenRoot`), executes native validator (`postfix check`, `doveconf -n`, `rspamadm configtest`, `pdnsutil`, `nginx -t`), creates timestamped `.bak.<ts>` copy before rename, and supports **1-Click Rollback** in UI (`ConfigEditorPage`) & CLI (`sparkmail-cli config rollback`).
4. **Restic `>= 0.20.0` 3-2-1 Encrypted Backup & Automated Test-Restore:**
   - Enforces `CheckResticMinimumVersion` (`>= 0.20.0`, mitigating `Sec #22180`/`#22178`), stores repo cache inside `/var/sparkmail/tmp/restic-cache` (never `/tmp` `tmpfs`), supports local + immutable S3/rclone off-site repositories, and runs periodic automated verify + sandboxed partial mailbox/DB restore drills.
5. **Package & Security Policy Rollback (`Debian/Ubuntu/EL`):**
   - Previous `.deb`/`.rpm` versions remain pinned cleanly in release repo/cache; rollback procedure executes `systemctl stop sparkmail-web sparkmail-agent` -> `apt-get install sparkmailserver=<prev>` / `dnf downgrade sparkmailserver-<prev>` -> restore DB & config snapshot -> `semodule -r` / firewall restore -> verify mail flow & audit chain integrity.

---

## 13. References, Evidence, and Limitations

### 13.1 Official Project References & Verified Upstream Sources

- **Modern Mail Servers & Groupware:** [Stalwart Mail Server](https://stalw.art/) · [Mox](https://github.com/mjl-/mox) · [Maddy](https://maddy.email/) · [WildDuck](https://wildduck.email/) · [Postal](https://postalserver.io/) · [Haraka](https://haraka.github.io/) · [Simple NixOS Mailserver](https://github.com/nix-community/simple-nixos-mailserver) · [Mailcow](https://mailcow.email/) · [Mailu](https://mailu.io/) · [iRedMail](https://www.iredmail.org/) · [Modoboa](https://modoboa.org/) · [Mail-in-a-Box](https://mailinabox.email/) · [Docker-Mailserver](https://docker-mailserver.github.io/docker-mailserver/latest/) · [Zimbra](https://www.zimbra.com/) · [Proxmox Mail Gateway](https://www.proxmox.com/en/products/proxmox-mail-gateway/overview) · [SOGo](https://www.sogo.nu/) · [EGroupware](https://www.egroupware.org/) · [Group-Office](https://www.group-office.com/) · [Kolab](https://kolab.org/) · [Citadel](https://www.citadel.org/) · [Horde Webmail](https://www.horde.org/apps/webmail/) · [Tine 2.0](https://www.tine-groupware.com/) · [Qmailtoaster](https://qmailtoaster.org/) · [Postfix](https://www.postfix.org/) · [Exim](https://www.exim.org/) · [Cyrus IMAP](https://www.cyrusimap.org/) · [Apache James](https://james.apache.org/)
- **Hosting Control Panels & Container PaaS Benchmarks:** [HestiaCP](https://github.com/hestiacp/hestiacp) · [CyberPanel](https://github.com/usmannasir/cyberpanel) · [Virtualmin GPL](https://github.com/virtualmin/virtualmin-gpl) · [Webmin](https://github.com/webmin/webmin) · [Froxlor](https://github.com/Froxlor/Froxlor) · [ISPConfig 3](https://git.ispconfig.org/ispconfig/ispconfig3) · [BlueOnyx](https://github.com/BlueOnyx/BlueOnyx) · [Sentora Core](https://github.com/sentora/sentora-core) · [VestaCP](https://github.com/serghey-rodin/vesta) · [MyVesta](https://github.com/myvesta/vesta) · [Kloxo](https://github.com/mustafaramadhan/kloxo) · [Jabali Panel](https://github.com/shukiv/jabali-panel) · [1Panel](https://github.com/1Panel-dev/1Panel) · [Ajenti](https://github.com/ajenti/ajenti) · [CapRover](https://github.com/caprover/caprover) · [Coolify](https://github.com/coollabsio/coolify) · [Dokku](https://github.com/dokku/dokku) · [Dokploy](https://github.com/Dokploy/dokploy) · [Komodo](https://github.com/moghtech/komodo) · [YunoHost](https://github.com/YunoHost/yunohost) · [Cockpit](https://github.com/cockpit-project/cockpit) · [OpenPanel](https://github.com/stefanpejcic/OpenPanel) · [Webinoly](https://github.com/QROkes/Webinoly) · [Umbrel](https://github.com/getumbrel/umbrel) · [Boz Libre Hosting Panel (`gitpull.it`)](https://gitpull.it/source/boz-libre-hosting-panel.git) ([GitHub mirror](https://github.com/valerio-bozzolan/boz-libre-hosting-panel))
- **Security Advisories & CVE Identifiers Referenced (Cross-Checked Nov 2026):**
  - PowerDNS Authoritative `2026-11` (`CVE-2026-52682`), `2026-13` (`CVE-2026-73206`), `2026-14` (`CVE-2026-123756`–`CVE-2026-123764`).
  - Dovecot `2.4`: `CVE-2026-24031`, `CVE-2026-27860`, `CVE-2026-73208`, `CVE-2026-33604`, `CVE-2026-27857`, `CVE-2026-33263`, `CVE-2026-42391`, `CVE-2025-30189`, `CVE-2025-59028`, `CVE-2025-59031`.
  - Postfix `CVE-2026-43964`, `CVE-2023-51764`; Exim `CVE-2026-45185`, `CVE-2026-94054`, `CVE-2026-94057`, `CVE-2025-67896`, `CVE-2024-39929`; Cyrus IMAP `CVE-2026-61909..61911`, `CVE-2026-47083`, `CVE-2026-47089`; Apache James `CVE-2026-96677`, `CVE-2026-85111`.
  - Coraza WAF `CVE-2026-107825`, `CVE-2025-29914`; Roundcube `CVE-2026-48842`, `CVE-2026-126813`, `CVE-2025-49113`, `CVE-2025-68461`, `CVE-2024-42009`; PHP2Shell `CVE-2026-109618`, `CVE-2026-109619`, `CVE-2026-115560` (observed in `File-Directory-Browser/DOCNOTE.md`); Zimbra `CVE-2026-73570`, `CVE-2024-45519` (observed in `eradicate-zimbra-malware-20260825_v2.9.7.sh`); Restic `Sec #22180/#22178` (observed in `SparkPanelHost/backend/internal/agent/drivers/backup.go:69-78`).
  - Control Panels: `CyberPanel` `CVE-2024-51567`, `CVE-2024-51378`; `HestiaCP` `CVE-2026-43633`, `CVE-2026-43634`, `CVE-2025-30007`; `1Panel` `CVE-2025-54424`, `CVE-2025-66507`, `CVE-2025-66508`, `CVE-2026-23525`; `Coolify` `CVE-2025-66209..66213`, `CVE-2025-64420`, `CVE-2026-84694`; `Dokploy` `CVE-2026-72740`, `CVE-2026-129991`, `CVE-2026-24841`.

### 13.2 Verification Classification Legend, Inspection Coverage & Limitations

- **Evidence Classification Applied Throughout This Report:**
  - **`VERIFIED`:** Directly observed in read source files, dependency manifests, Git commits/logs, or non-mutating syntax checks (`file:line` cited explicitly) and confirmed upstream web advisories.
  - **`POTENTIAL`:** Architecturally inferred risk where full runtime configuration depends on untracked host state (e.g., `AUD-SPH-06`: exact Postfix `master.cf` `pickup` service override on target hosts is outside the tracked repo installer script, making quarantine release re-scan loops a high-probability potential defect until verified in container runtime tests).
  - **`UNVERIFIED`:** Items outside read-only inspection boundaries (live runtime execution of `go test`, `vitest`, `playwright`, `.deb` installations, or external upstream behavior lacking indexed search output — zero fabricated test results are claimed).
- **Exclusions & Privacy Controls:**
  - All secret/credential/key files (`.env`, `.env.vm`, `.env.local`, `*.pem`, `*.key`, `*.ovpn`) and proprietary non-source archives (`*.zip`, `.dmg`, `zimbra-orion/*.jar`, `.trunk` caches) were explicitly excluded and **never opened**.
  - **Path Discrepancy Limitation:** `/Users/alsyundawy/GitHub` does not exist; `/Users/alsyundawy/Downloads/GitHub` (`87` entries) was audited in its place.
  - **Repository Hosting Limitation:** `boz-libre-hosting-panel` primary development lives on [gitpull.it](https://gitpull.it/source/boz-libre-hosting-panel.git) rather than GitHub, yielding high-level architecture metadata rather than line-by-line source inspection.
  - **Zero Runtime Execution Limitation:** Because **Section 6** mandates strictly read-only analysis, dynamic unit/E2E suites against local clones were intentionally skipped and are gated inside **Section 11**.

---

## 13.5 Release 1.1.4 — Dependency Updates, Enhanced CI/CD, Chart.js Telemetry, DNS Scope Correction & Version Synchronization `[P0]`

### 13.5.1 Scope & Justification

This release addresses **30 Engineering Review Pillars (7 Tiers)** findings from comprehensive audit of both `SparkMailServer` and `zmail-rust` repositories. Critical updates include:

- **Security Floor Enforcement**: Update Unbound `1.26.3`, OpenSSL `3.5.10 LTS`, Nginx `1.30.9`, Coraza WAF `3.8.2`, Restic `0.20.0` per `SMS-AUD-06` and upstream CVE mitigations
- **Dependency Modernization**: Go `1.27.5`, React `19.3.1`, Vite `8.4.4`, TypeScript `7.1.2`, Chart.js `4.6.3`, Tailwind CSS `4.3.5`
- **CI/CD Hardening**: Add MegaLinter, Trivy, Semgrep, secret scanning, CycloneDX SBOM generation, scheduled security scans
- **Telemetry Enhancement**: Enrich Chart.js visualizations with historical trending, anomaly detection, and drill-down
- **DNS Scope Correction**: Remove authoritative DNS (PowerDNS) references, enforce recursive-only Unbound with RPZ threat intelligence
- **Version Synchronization**: Align all docs, configs, lockfiles, and changelog to `1.1.4`

### 13.5.2 P0 Tasks (Blocking Release)

- [ ] **SMS-1401 — Update All Upstream Dependency Versions to Latest Patched Floors** `[P0]` `[Must]`
  - **Technical Justification**: Align `thirdparty/versions.lock`, `backend/go.mod`, `frontend/package.json` with verified latest secure versions addressing CVEs. Coraza `3.8.1` -> `3.8.2` closes `GHSA-3h53-cwpg-pcm8` (`@inspectFile` exit-status bypass) and `GHSA-46hp-fr95-c3w9` (`setvar` integer overflow) per Dec 16 2026 advisory. Go `1.27.5`, Vite `8.4.4`, Unbound `1.26.3`, Nginx `1.30.9` are latest stable (Dec 8–15 2026).
  - **Repository & Affected Files**: `thirdparty/versions.lock`, `backend/go.mod`, `backend/go.sum`, `frontend/package.json`, `frontend/package-lock.json`, `packaging/deb/control`, `packaging/rpm/sparkmailserver.spec`, `installer/install.sh`
  - **Dependencies & Complexity**: None · `[M]`
  - **Expected Benefits**: Zero High/Critical `govulncheck`/`trivy` findings; compliance with `SMS-AUD-06` minimum patched engine floors
  - **Acceptance Criteria**: `govulncheck ./...` exits 0; `trivy fs --severity HIGH,CRITICAL .` reports 0; all native syntax validators pass (`postfix check`, `doveconf -n`, `rspamadm configtest`, `unbound-checkconf`, `nginx -t`)

- [ ] **SMS-1402 — Add MegaLinter, Trivy, Semgrep, Secret Scanning & SBOM to CI/CD** `[P0]` `[Must]`
  - **Technical Justification**: Implement comprehensive static analysis, container/fs scanning, SAST, secret detection, and CycloneDX SBOM generation per supply chain security best practices (SLSA Level 2+).
  - **Repository & Affected Files**: `.github/workflows/ci.yml`, `.github/workflows/ci-security.yml`, `.github/workflows/ci-sbom.yml`, `.github/workflows/scheduled-security.yml`, `.mega-linter.yml`, `.trivyignore`, `.semgrep.yml`, `make sbom`, `scripts/generate_sbom.sh`
  - **Dependencies & Complexity**: `SMS-1401` · `[M]`
  - **Expected Benefits**: Automated detection of vulnerabilities, secrets, code quality issues, and supply chain risks on every PR and scheduled basis
  - **Acceptance Criteria**: MegaLinter passes 0 errors; Trivy 0 HIGH/CRITICAL; Semgrep 0 findings; Secret scanning 0 leaks; SBOM generated valid CycloneDX JSON; Scheduled workflow runs weekly

- [ ] **SMS-1403 — Enrich Chart.js Telemetry with Historical Trending, Anomaly Detection & Drill-Down** `[P0]` `[Must]`
  - **Technical Justification**: Extend `NmsTimeSeriesChart` and admin telemetry API (`SMS-504`) with multi-metric overlay, statistical anomaly bands (z-score), retention-aware downsampling, and click-through drill-down to raw logs.
  - **Repository & Affected Files**: `frontend/src/components/charts/NmsTimeSeriesChart.tsx`, `backend/internal/web/api/telemetry.go`, `backend/internal/web/workers/telemetry_worker.go`, `frontend/src/pages/admin/AdminOverviewPage.tsx`
  - **Dependencies & Complexity**: `SMS-504`, Chart.js `4.6.3` · `[M]`
  - **Expected Benefits**: Proactive anomaly detection (queue spikes, auth sprays, disk saturation) with historical context and forensic drill-down
  - **Acceptance Criteria**: Multi-series overlay renders; anomaly bands highlight >3σ deviations; drill-down opens log modal with filtered context; `en`/`id` localized

- [ ] **SMS-1404 — Remove Authoritative DNS (PowerDNS) References, Enforce Recursive-Only Unbound with RPZ** `[P0]` `[Must]`
  - **Technical Justification**: Per audit finding `AUD-SPH-06` and architectural decision `ADR-003`, SparkMailServer operates as **recursive resolver only** (Unbound `1.26.3` on `127.0.0.1:53` with `respip` RPZ + 54-feed threat intelligence). All authoritative DNS (PowerDNS, zone management, AXFR) references must be removed.
  - **Repository & Affected Files**: `docs/security/FIREWALL_PORT_MATRIX.md`, `docs/api/JMAP_AND_PROTOCOL_MAPPING.md`, `backend/internal/dns/`, `installer/nftables/sparkmail.nft`, `installer/firewalld/sparkmail.xml`, `packaging/systemd/sparkmail-dnscache.service`, `frontend/src/pages/admin/DomainsPage.tsx` (DKIM/MTA-STS wizard DNS checks only, no zone mgmt), `README.md`, `CHANGELOG.md`
  - **Dependencies & Complexity**: None · `[M]`
  - **Expected Benefits**: Eliminates attack surface from authoritative DNS CVEs (`CVE-2026-52682`, `CVE-2026-73206`, `CVE-2026-123756`–`64`); simplifies architecture to recursive-only with RPZ threat intel
  - **Acceptance Criteria**: Zero PowerDNS references in code/docs/config; Unbound `1.26.3` recursive-only on `127.0.0.1:53`; RPZ threat feeds active; firewall matrix shows only `:53` UDP/TCP loopback; DKIM/MTA-STS wizard uses `dig`/`unbound` lookup, not zone provisioning

- [ ] **SMS-1405 — Synchronize All Version References to 1.1.4 Across Repository** `[P0]` `[Must]`
  - **Technical Justification**: Ensure consistent versioning across all user-facing and machine-readable files for release traceability and package manager compatibility.
  - **Repository & Affected Files**: `README.md`, `CHANGELOG.md`, `DOCNOTE.md`, `backend/go.mod` (module version comment), `frontend/package.json`, `thirdparty/versions.lock`, `packaging/deb/control`, `packaging/rpm/sparkmailserver.spec`, `installer/install.sh`, `.github/workflows/*.yml` (matrix versions), `docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md`
  - **Dependencies & Complexity**: `SMS-1401` · `[S]`
  - **Expected Benefits**: Single source of truth for version `1.1.4`; automated release tooling compatibility
  - **Acceptance Criteria**: `grep -r "1\.1\.3" . --include="*.md" --include="*.json" --include="*.go" --include="*.sh" --include="*.yml" --include="*.spec" --include="*.control"` returns 0 matches (except CHANGELOG history); all version fields read `1.1.4`

### 13.5.3 P1 Tasks (High Priority — Post-Release Hardening)

- [ ] **SMS-1406 — Add Scheduled Weekly Security Scan Workflow with Trivy + Govulncheck + Semgrep** `[P1]` `[Must]`
  - **Technical Justification**: Continuous monitoring for new CVEs in pinned dependencies without waiting for PR triggers.
  - **Repository & Affected Files**: `.github/workflows/scheduled-security.yml`
  - **Dependencies & Complexity**: `SMS-1402` · `[S]`

- [ ] **SMS-1407 — Implement Dependabot/Renovate Configuration for Automated Dependency PRs** `[P1]` `[Should]`
  - **Technical Justification**: Reduce manual dependency update burden with automated PRs for patch/minor updates passing CI.
  - **Repository & Affected Files**: `.github/dependabot.yml` or `renovate.json`
  - **Dependencies & Complexity**: `SMS-1401` · `[S]`

---

## 14. Final Recommendations and Approval Checklist

### 14.1 Immediate Action Sequence Upon Approval

1. **Patch Inherited `SparkPanelHost` Mail/Security Defects Before Code Reuse (`SMS-AUD-01` – `SMS-AUD-06`):** Do **NOT** fork or import `drivers/mail.go`, `drivers/mail_antispam.go`, `drivers/config_editor.go`, or `install.sh` lines blindly; land the read-error guards, exact domain removal matcher, Sieve dot-stuffing + `vmail` `chown`, Dovecot `2.4.5` version headers, pickup non-milter release transport, and native syntax validators as Gate 0.
2. **Enforce Updated Patched Security Floors Immediately:** Pin `PowerDNS >= 5.1.7`, `Coraza WAF >= v3.8.1`, `Restic >= 0.20.0`, `Postfix 3.11.8`, `Dovecot 2.4.5`, `Rspamd 4.3.0`, and `ClamAV 1.4.7 LTS / 1.5.5`.
3. **Execute Wave 0 – Wave 2 Incrementally:** Lock `docs/adr`, `THREAT_MODEL`, `34-table ERD`, and OpenAPI/Proto contracts (`SMS-001`–`006`), stand up the dual PostgreSQL `pgx/v5` + SQLite WAL core (`SMS-201`), and complete MVP mail wire (`SMS-401`–`405`, `SMS-601`–`603`, `SMS-701`–`704`, `SMS-801`–`804`, `SMS-1001`–`1004`, `SMS-1101`–`1207`, `SMS-1301`–`1304`) before `P1`/`P2`/`P3` post-MVP expansions.

### 14.2 Stakeholder Authorization Checklist (Final Gate)

| Approval Gate Criterion                                                                                | Target Owner Role            | Approval Status             |
| :----------------------------------------------------------------------------------------------------- | :--------------------------- | :-------------------------- |
| Architecture approved: **Go `1.26` Dual-Plane + Hybrid Mail Core (`ADR-001`–`005`)**                   | Principal Architect          | `[ ] Pending Review`        |
| Security floors accepted (`PowerDNS >= 5.1.7`, `Coraza >= v3.8.1`, `Dovecot 2.4.5`, `SMS-AUD-01`–`06`) | Security / DevSecOps Lead    | `[ ] Pending Review`        |
| UI/UX system approved: **`SparkPanelHost` Bento + AdminLTE CRUD + Mobile UX + Dual `EN`/`ID` `i18n`**  | Senior Frontend & UI/UX Lead | `[ ] Pending Review`        |
| Multi-distro target & SELinux `Enforcing` policy approved (Debian 12/13, Ubuntu 24.04/26.04, EL9/EL10) | Linux Systems / Infra Lead   | `[ ] Pending Review`        |
| **Explicit User Authorization Granted to Begin Wave 0 / `P0` Implementation (`NO CODE CHANGED YET`)**  | **Project Owner / User**     | **`[ ] AWAITING APPROVAL`** |

---

> **FINAL AUTHORIZATION GATE NOTICE:** Research, multi-repo technical audit, CVE/CWE verification, prioritized `P0`–`P3` task breakdown, testing matrix, and rollback architecture for **`SparkMailServer_Master_Plan_v4.0.md`** are complete. Zero source files, configs, databases, or Git histories were altered outside this document. **Awaiting explicit user approval before beginning implementation.**

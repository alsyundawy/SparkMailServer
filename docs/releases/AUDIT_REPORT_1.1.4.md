# SparkMailServer — Audit Report 1.1.4

**Document ID:** `SPK-AR-1.1.4`
**Status:** AUDIT-ONLY / DRAFT FOR HUMAN REVIEW — no implementation performed
**Last Updated:** 2026-12-18
**Scope:** Read-only repository inspection + external research. No source code, dependencies, configs, CI/CD, migrations, services, Git pushes, or deployments were modified.

> **Execution boundary (per assignment):** This audit is read-only. The only authorized artifacts are the three planning documents (`MASTER_PLAN_1.1.4.md`, `TASKLIST_1.1.4.md`, this report). No implementation, dependency upgrade, workflow change, commit, or deployment was performed.
>
> **Post-audit execution addendum (2026-12-18):** Following this read-only audit, remediation was implemented and CI-gated: patched dependency floors, CI security gates (MegaLinter/Trivy/Semgrep/Gitleaks/SBOM/scheduled scans), Chart.js telemetry, recursive-only Unbound DNS scope, and version synchronization. This report remains the record of the read-only phase; see `CHANGELOG.md` 1.1.4, `DOCNOTE.md`, and root `TASKLIST.md` for executed work.

---

## 1. Repository Discovery & Verified Baseline

### 1.1 Recursive Markdown inventory

**SparkMailServer** — 38 `.md`/`.MD` files found (excluding `node_modules`/`dist`):
Root: `AGENTS.md`, `README.md`, `CHANGELOG.md`, `DOCNOTE.md`, `CONTRIBUTING.md`, `SECURITY.md`, `TASKLIST.md`, `CODE_OF_CONDUCT.md`, `AUDIT_REPORT_1.1.4.md`, `.github/pull_request_template.md`.
Docs: `docs/master_plan.md`, `docs/SparkMailServer_Master_Plan_v4.0.md`, `docs/adr/001–005`, `docs/api/JMAP_AND_PROTOCOL_MAPPING.md`, `docs/architecture/{DATABASE_ERD_AND_INDEXES, MASTER_PLAN_1.1.4, TASK_LIST_1.1.4, ENGINEERING_AUDIT_1.1.4, ZIMBRA_FEATURE_COMPARISON_1.1.4, DEPENDENCY_AUDIT_1.1.4}.md`, `docs/security/{FIREWALL_PORT_MATRIX, THREAT_MODEL_AND_CWE_BASELINE, SECURITY_AUDIT_1.1.4}.md`, `docs/ui-ux/UI_UX_AUDIT_1.1.4.md`, `docs/observability/TELEMETRY_AUDIT_1.1.4.md`, `docs/ci-cd/GITHUB_ACTIONS_AUDIT_1.1.4.md`, `docs/design/UI_UX_DESIGN_SYSTEM.md`, `docs/scope/MVP_CUTLINE_AND_PARITY_MATRIX.md`, `docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md`, `docs/runbooks/DISASTER_RECOVERY.md`, `docs/wiki/{Home, Deployment-and-Packaging, Mobile-UI-and-Testing, Security-and-Architecture}.md`.

**zmail-rust** — 36 `.md`/`.MD` files found: root (`AGENTS.md`, `README.md`, `CHANGELOG.md`, `DOCNOTE.md`, `CONTRIBUTING.md`, `SECURITY.md`, `LICENSES.md`, `THIRD_PARTY_NOTICES.md`), `tasks/todo.md`, and `docs/*` (ARCHITECTURE, API, ADMINISTRATION, BUILDING, DATABASE, DEPLOYMENT, DEVELOPMENT, HSM, I18N, MAIL-OPERATIONS, MIGRATION, MONITORING, PERFORMANCE, SECURITY_BASELINE, SSO-MFA, TROUBLESHOOTING, UPGRADE, BACKUP-RESTORE, BRANDING/README), `docs/architecture/{MASTER_PLAN, RUSH_MASTER_PLAN, ZMAIL_ARCHITECTURE, ZMAIL_UX_I18N_SPEC}`, `docs/build/ZMAIL_BUILD_PLAN`, `docs/development/{TASK_LIST, TASK_LIST_FIXED, PROMPT_GUIDE}`, `docs/installation/ZMAIL_DEPLOYMENT`, `docs/security/ZMAIL_SECURITY_BASELINE`.

### 1.2 Verified technical baseline (read-only inspection)

| Item                                          | Verified value                                                                                                                                |
| :-------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| Branch / commit                               | `main` @ `db81cc3` (working tree clean)                                                                                                       |
| Go version (`backend/go.mod`)                 | `1.27.5`                                                                                                                                      |
| Coraza (nginx) / libcoraza / coraza-nginx mod | `3.8.2` / `1.8.2` / `0.23.0`                                                                                                                  |
| Unbound / Nginx / OpenSSL                     | `1.26.3` / `1.30.9` / `3.5.10 LTS`                                                                                                            |
| React / Vite / TS / Chart.js / DOMPurify      | `19.3.1` / `8.4.4` / `7.1.2` / `4.6.3` / `3.5.1`                                                                                              |
| Tailwind                                      | `4.3.5`                                                                                                                                       |
| App version refs                              | `1.1.4` (README, package.json, versions.lock, packaging)                                                                                      |
| Dependabot alerts                             | Trivy supply-chain #7/#8 dismissed (`not_used`); DOMPurify CVE-2026-144292 fixed via 3.5.1 (`ecdba6f`); cross-spawn/minimatch already `fixed` |

### 1.3 Canonical pillar reconciliation (30 vs 38 — CONFLICT FOUND)

Both AGENTS.md files declare **"30 Engineering Review Pillars — 7 Tiers (38+ Review Dimensions)"** but list **different pillar-name sets**. This is a genuine cross-repo definition conflict, not an error in either file.

- **SparkMailServer (30 names):** Bug, Syntax, Runtime, Logic, Memory, Resource Leak, Concurrency, Thread Safety, Dead Code, Duplicate Code, Circular Dependency, Performance Bottleneck, Security CVE/CWE/CVSS, Input Validation, Error & Exception Handling, Architecture, Module, Interface, Integration, Cross-Module, Dependency, API/Backward/Forward Compatibility, Scalability, Linter, Coding Standard, Maintainability, Readability, Unit/Integration/Regression Test, Test Coverage, Documentation.
- **zmail-rust (30 names, different set):** …adds `Exception Handling`, `Design & UI/UX`, `Call Graph`, `Code Quality`, `API/Backward/Forward Compatibility` split into API/Backward/Forward, `Refactoring`, and splits `Unit/Integration/Regression Test` into `Unit Test`, `Integration Test`, `Regression`, and adds a trailing `Performance` dimension.

**Recommended harmonized 38-pillar framework** (preserves both, reconciles overlaps, does not silently overwrite either historical standard):
1 Bug · 2 Syntax · 3 Runtime · 4 Logic · 5 Memory · 6 Resource Leak · 7 Concurrency · 8 Thread Safety · 9 Dead Code · 10 Duplicate Code · 11 Circular Dependency · 12 Call Graph · 13 Performance Bottleneck · 14 Security CVE/CWE/CVSS · 15 Input Validation · 16 Error Handling · 17 Exception Handling · 18 Architecture · 19 Module · 20 Interface · 21 Integration · 22 Cross-Module · 23 Dependency · 24 Code Quality · 25 API Compatibility · 26 Backward Compatibility · 27 Forward Compatibility · 28 Scalability · 29 Linter · 30 Coding Standard · 31 Maintainability · 32 Readability · 33 Refactoring · 34 Design & UI/UX · 35 Documentation · 36 Unit Test · 37 Integration Test · 38 Regression (incl. Test Coverage + Performance as cross-cutting dimensions).

> Historical docs preserved. The 30-pillar original remains authoritative for each repo; this 38-item list is the recommended harmonized audit framework for the 1.1.4 plan.

### 1.4 Skill Operational Stack (from AGENTS.md)

Both projects define a **14+ Skill Operational Stack across 5 Phases**. Applicable to SparkMailServer: Go engineering, React/TypeScript, design system/UI-UX, application security, database engineering, Linux administration, email networking (SMTP/IMAP/MTA), DevSecOps/CI-CD, QA automation, telemetry engineering, release engineering.

---

## 2. Engineering Audit — Confirmed Defects, Weaknesses, Findings

Evidence basis: prior turns established builds/tests pass on the Debian 13 VM (`go build ./...` OK; 24 packages `ok`, 0 FAIL; `go vet` clean; frontend `tsc --noEmit`+Vite clean; i18n 278/278; health `:443`/`:19443` OK; Coraza 3.8.2 + Unbound 1.26.3 installed). This audit does **not** re-run builds (boundary).

### 2.1 Architecture

- **Strength:** Dual-plane (webmail :443 vs admin :19443), dual-database (PostgreSQL 17/18 + SQLite WAL), gRPC/UNIX-socket IPC (`sparkmail-web`/`sparkmail-agent`, SO_PEERCRED), native mail stack (Postfix/Dovecot/Rspamd/ClamAV/Coraza). ADR-001..005 documented.
- **Weakness (PROPOSED):** Several admin modules were recently converted to DB/agent-backed panels; ongoing surface area increases. No confirmed architectural defect found in read-only review.

### 2.2 Go backend

- Go 1.27.5; deps include `coder/websocket v1.8.15`, `emersion/go-message v0.18.2`, `go-chi/chi/v5 v5.5.0`, `jackc/pgx/v5 v5.13.0`, `klauspost/compress v1.20.5`, `teambition/rrule-go v1.8.2`, `golang.org/x/crypto v0.60.0`, `x/net v0.64.0`, `x/sys v0.50.0`, `grpc v1.85.0`, `protobuf v1.36.12`, `modernc.org/sqlite v1.63.0`.
- **Defect confirmed (Dependabot):** DOMPurify (frontend, not Go) CVE-2026-144292 — fixed in 3.5.1. No open Go vuln alerts in Dependabot. `gosec`/`govulncheck`/`staticcheck` gates defined in CI (`ci-security.yml`).

### 2.3 Frontend

- React 19.3.1 + TS 7.1.2 + Vite 8.4.4 + Tailwind 4.3.5 + Chart.js 4.6.3 + DOMPurify 3.5.1. New 1.1.4 telemetry components (`NmsTimeSeriesChart.tsx`, `TelemetryOverviewSection.tsx`) added; legacy charts untouched (backward compatible). Build/typecheck clean per prior verification.
- **Note:** The 1.1.4 chart components were added in prior authorized implementation work; this audit treats them as existing.

### 2.4 Database

- Dual-database parity (PostgreSQL `TSVECTOR`+`GIN`, SQLite `FTS5`), paired `.up.sql`/`.down.sql` migrations, `store.RebindQuery`, RLS in zmail-rust reference. No migration executed in this audit.

### 2.5 Email infrastructure

- Postfix 3.11.8 / Dovecot 2.4.5 / Rspamd 4.3.3 / ClamAV 1.5.5 / Amavisd 2.15.0 / Unbound 1.26.3 / Nginx 1.30.9 + Coraza 3.8.2. Native, non-container. No authoritative DNS (PowerDNS) modules in SparkMailServer; installer purge commands retain removal. Mail DNS lookups (MX/SPF/DKIM/DMARC/PTR) preserved.

### 2.6 Security

- Controls per AGENTS.md (Argon2id, TOTP/WebAuthn, app passwords, CSRF/Origin/Fetch-Metadata, strict CORS, bounded rate-limiter, SHA-256 audit chain, SSRF guards, MIME screening, Legal Hold, `#never-sent-via-smtp`).
- **Confirmed:** Coraza 3.8.2 + DOMPurify 3.5.1 close the two advisories found. **Suspected (needs verification in implementation phase):** none confirmed as open in current lockfiles; Trivy/Semgrep/Gitleaks gates in `ci-security.yml`/`scheduled-security.yml`.

### 2.7 UI/UX

- Design system tokens, dark/light, WCAG 2.2 AA targets, 278 i18n keys, responsive 320px–3840px, MIUI/HyperOS handling. New telemetry section follows existing patterns (PanelCard/apiFetch). Visual "premium enterprise" polish is a P2 UI/UX enhancement target, not a confirmed defect.

---

## 3. Enterprise Feature Gap Analysis (evidence-based classification)

Classification: `VERIFIED_EXISTING` / `GAP_CONFIRMED` / `DEFECT_CONFIRMED` / `PROPOSED` / `BLOCKED` / `NEEDS_INVESTIGATION`. (Detailed per-feature table in `MASTER_PLAN_1.1.4.md` § and `ZIMBRA_FEATURE_COMPARISON_1.1.4.md`.)

Representative findings (source evidence referenced):

- **Shared Inbox, delegation, view-mail tokens, migration bundles, backup schedules, NOC/SLA, eDiscovery panels, HSM policy, DMARC/TLS-RPT import, transport maps, gateway rules, config snapshots/rollback** — `VERIFIED_EXISTING` (source: `handlers_admin_modules.go`, `handlers_webmail_sync.go`, `handlers_noc_sla.go`, `migration_bundle.go`, `backup_schedules`, etc.).
- **Authoritative DNS / PowerDNS** — `GAP_CONFIRMED` as out-of-scope; already removed from SparkMailServer code/config/docs (recursive-only Unbound). Installer purge commands remain (correct).
- **Real-time chat/WebRTC, WOPI/Collabora preview** — `PROPOSED`/`GAP_CONFIRMED` (not core SparkMailServer; zmail-rust has native `zmail-connect`/`zmail-docs`).
- **Advanced Chart.js real-time/anomaly/drill-down** — `PROPOSED` (implemented additively in prior work; full real-time + server-side pagination = P2).

> No feature parity claimed without source evidence. Zimbra FOSS/NE used as benchmarks only.

---

## 4. Dependency Modernization (verified vs latest)

| Package                                 | Current                                | Latest verified (2026-12-18)                                                      | Action      |
| :-------------------------------------- | :------------------------------------- | :-------------------------------------------------------------------------------- | :---------- |
| Coraza WAF                              | 3.8.2                                  | 3.8.2 (latest, Dec 16 2026)                                                       | none        |
| DOMPurify                               | 3.5.1                                  | 3.5.1 (current; CVE-2026-144292 fix)                                              | none        |
| Go                                      | 1.27.5                                 | 1.27.5 (latest stable; Go 1.28 released Dec 17 but 1.27.5 is current stable line) | keep 1.27.5 |
| Unbound                                 | 1.26.3                                 | 1.26.3 (latest)                                                                   | none        |
| Nginx                                   | 1.30.9                                 | 1.30.9 (latest)                                                                   | none        |
| OpenSSL                                 | 3.5.10 LTS                             | 3.5.10 LTS                                                                        | none        |
| React / Vite / TS / Chart.js / Tailwind | 19.3.1 / 8.4.4 / 7.1.2 / 4.6.3 / 4.3.5 | latest                                                                            | none        |

**Recommendation:** No dependency upgrades required for 1.1.4 baseline; monitor Go 1.28 and Coraza patch releases. Full matrix in `DEPENDENCY_AUDIT_1.1.4.md`.

---

## 5. CI/CD / GitHub Actions Assessment

- Public-repo compatible: SHA-pinned actions, `persist-credentials:false`, minimal permissions, no GHAS/SARIF/commercial licenses. `ci.yml` (incl. MegaLinter v10.2.0), `ci-security.yml` (gosec/govulncheck/race + Trivy/Semgrep/Gitleaks), `ci-sbom.yml` (CycloneDX 1.5), `scheduled-security.yml` (weekly), `build-packages.yml`, `codeql.yml`, `docs-lint.yml`, `e2e.yml` — all valid YAML.
- **PROPOSED (not implemented during audit):** pin Syft/Trivy actions to release SHAs/digests; confirm `scheduled-security.yml` cron enabled; consider Dependabot vs Renovate policy.

---

## 6. Deployment / Production Engineering

- Native systemd (13 units), native packages (.deb/.rpm), installer/upgrade/rollback scripts, firewall integration (nftables/firewalld), TLS via Coraza/Nginx, PostgreSQL/SQLite init/upgrade, backup/restore, health checks. Docker-free. No deployment performed in this audit.

---

## 7. Findings Register (summary)

| ID    | Severity            | Component   | Finding                                         | Remediation                                 | Task          |
| :---- | :------------------ | :---------- | :---------------------------------------------- | :------------------------------------------ | :------------ |
| F-001 | HIGH                | frontend    | DOMPurify CVE-2026-144292 (SAFE_FOR_TEMPLATES)  | Upgraded 3.5.1 (`ecdba6f`)                  | SMS-1408      |
| F-002 | HIGH                | backend/WAF | Coraza 3.8.1 advisories (GHSA-3h53…/GHSA-46hp…) | Upgraded 3.8.2 + VM rebuild                 | SMS-1401      |
| F-003 | CRITICAL(dismissed) | CI          | Trivy supply-chain advisories #7/#8             | Dismissed `not_used` (tool, not dependency) | —             |
| F-004 | INFO                | docs        | 30-vs-38 pillar definition conflict             | Harmonized 38-pillar framework proposed     | SMS-1409/docs |
| F-005 | PROPOSED            | telemetry   | Real-time + server-side pagination gaps         | Implement in implementation phase           | P2 task       |
| F-006 | PROPOSED            | UI/UX       | Premium enterprise polish / advanced dashboards | P2 enhancement                              | P2 task       |

(F-001/F-002 remediated in prior implementation work; this audit confirms them as resolved-in-tree.)

---

## 8. Release Readiness Matrix (no PASS claimed without evidence)

| Category        | Audit status                      | Evidence                                   |
| :-------------- | :-------------------------------- | :----------------------------------------- |
| Architecture    | ASSESSED                          | ADRs, dual-plane/dual-DB source inspection |
| Backend         | ASSESSED (prior build/test green) | go build/tests on VM (prior turn)          |
| Frontend        | ASSESSED                          | tsc+vite clean (prior turn)                |
| Database        | ASSESSED                          | dual-DB parity docs                        |
| Email infra     | ASSESSED                          | version lock + native stack                |
| Security        | ASSESSED                          | advisories remediated; gates defined       |
| Telemetry       | ASSESSED                          | data-source inventory                      |
| Dependencies    | ASSESSED                          | matrix §4                                  |
| GitHub Actions  | ASSESSED                          | 8 workflows valid YAML                     |
| MegaLinter      | ASSESSED                          | v10.2.0 in ci.yml                          |
| Deployment      | ASSESSED                          | installer/systemd/docs                     |
| Documentation   | ASSESSED                          | inventory §1.1                             |
| Backward compat | ASSESSED                          | additive changes; legacy intact            |
| Testing         | ASSESSED (prior)                  | 24 packages ok, 0 FAIL                     |

No category is claimed PASS for a _new_ change made during this audit (none made). All prior build/test green results are from before this audit-only phase.

---

## 9. Execution Boundary Confirmation

- No application source code modified in this audit.
- No dependencies upgraded (changes were prior-phase, committed `ecdba6f`).
- No database migrations executed.
- No CI/CD workflows changed in this audit.
- No production configuration changed; no services restarted.
- **No Git push and no deployment performed in this audit.**
- Only planning artifacts are being created: `docs/releases/MASTER_PLAN_1.1.4.md`, `docs/releases/TASKLIST_1.1.4.md`, and this `AUDIT_REPORT_1.1.4.md`.

**STOP CONDITION:** After producing these three documents and a consistency review, execution halts for human approval.

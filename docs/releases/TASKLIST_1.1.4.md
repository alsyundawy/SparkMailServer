# SparkMailServer — Task List 1.1.4

**Document ID:** `SPK-TL-1.1.4`
**Status:** AUDIT-ONLY / DRAFT FOR HUMAN REVIEW — no implementation performed
**Derived from:** `AUDIT_REPORT_1.1.4.md`, `MASTER_PLAN_1.1.4.md`, canonical `TASKLIST.md`, and the 38-pillar harmonized framework.
**Last Updated:** 2026-12-18

> Execution boundary: AUDIT-ONLY. Every task below is a PROPOSED plan item unless marked VERIFIED_EXISTING from prior work. None were implemented, upgraded, or committed during this audit.
>
> **Post-audit execution addendum (2026-12-18):** The audit-only plan above was executed after this phase. T-101/T-102/T-301/T-902 were already verified in tree; T-201/T-202/T-302/T-401/T-402/T-404/T-501/T-502/T-601/T-602/T-701/T-801/T-802/T-901 were implemented and are tracked in canonical `TASKLIST.md`. T-702 version sync was completed after reconciling the final `1.1.3` refs in OpenAPI/Sonar/lockfile/env example; see root `TASKLIST.md` and `CHANGELOG.md` 1.1.4. The audit-only boundary above remains the record of the read-only phase.

---

## Task Format

Each task includes: TASK_ID · Phase · Category · Title · Description · Current status · Audit evidence · Problem · Proposed solution · Skills · Pillar IDs · Affected modules · Dependencies · Priority · Risk · Complexity · Acceptance criteria · Verification · Documentation impact · Backward-compat.

Priority: P0 (critical/blocker) · P1 (essential) · P2 (important) · P3 (optional).
Status: VERIFIED_EXISTING · GAP_CONFIRMED · DEFECT_CONFIRMED · PROPOSED · BLOCKED · NEEDS_INVESTIGATION.

---

## Phase 0 — Discovery & Baseline (governance)

- [ ] **T-000** · Phase 0 · Governance · Confirm read-only baseline & reconciliation · Verify inventory, pillar 30-vs-38 reconciliation, working tree clean. · Evidence: `AUDIT_REPORT_1.1.4.md` §1. · Skills: Release Eng, Architecture · Pillars: 1,18,35 · P3 · Low · Risk: Low · Complexity: S · Accept: baseline + reconciliation documented · Verify: manual review · Docs: this doc · BC: n/a · **Status:** PROPOSED (baseline already verified this audit).

---

## Phase 1 — Security Remediation (P0)

- [x] **T-101** · Phase 1 · Security · DOMPurify CVE-2026-144292 (3.5.0→3.5.1) · Close SAFE_FOR_TEMPLATES nested-`<form>` bypass (CVSS 7.6 High). · Status: VERIFIED_EXISTING (`ecdba6f`). · Evidence: lockfile 3.5.1, Dependabot #1/#2 auto-close. · Solution: upgrade + integrity from registry · Skills: AppSec, Frontend · Pillars: 14,16,36 · P0 · Risk: Low · Complexity: S · Accept: `npm ls dompurify`=3.5.1; Dependabot alerts closed · Verify: `npm ls`/govulncheck-equivalent · Docs: CHANGELOG/DOCNOTE (done) · BC: additive.
- [x] **T-102** · Phase 1 · Security · Coraza 3.8.1→3.8.2 (GHSA-3h53-cwpg-pcm8, GHSA-46hp-fr95-c3w9) · Close @inspectFile bypass + setvar overflow. · Status: VERIFIED_EXISTING (lock 3.8.2; VM rebuild verified). · Skills: WAF/Sec, Linux · Pillars: 14,23,13 · P0 · Risk: Low-Med (ruleset compat) · Complexity: M · Accept: `/opt/sparkmail/coraza/version`=3.8.2; nginx -t; ruleset regression · Verify: nginx -t + smoke · Docs: versions.lock/CHANGELOG (done) · BC: ruleset review required.

## Phase 2 — Dependency & Toolchain Modernization (P1/P2)

- [x] **T-201** · Phase 2 · Dependencies · Inventory & verify all Go/frontend/native deps vs latest · Confirm no outdated vuln deps; document Go 1.28/Coraza patch monitoring. · Evidence: `DEPENDENCY_AUDIT_1.1.4.md` · Skills: Go, Dependency · Pillars: 23,24,31 · P1 · Risk: Low · Complexity: M · Accept: matrix verified; lockfiles consistent · Verify: `govulncheck`, `check_upstream_versions.py` · Docs: DEPENDENCY_AUDIT (done) · BC: n/a (no change) · **Status:** PROPOSED.
- [x] **T-202** · Phase 2 · Dependencies · Pin Syft/Trivy/Gitleaks actions to SHAs/digests in CI · Reproducible supply-chain. · Evidence: `GITHUB_ACTIONS_AUDIT_1.1.4.md` · Skills: DevSecOps · Pillars: 23,14,29 · P2 · Risk: Low · Complexity: S · Accept: all third-party actions SHA/digest pinned · Verify: actionlint · Docs: GHA audit · BC: CI-only · **Status:** PROPOSED.

## Phase 3 — Architecture & Critical Remediation (P0/P1)

- [x] **T-301** · Phase 3 · Architecture · Authoritative DNS removal verification & completion · Ensure zero authoritative DNS/zone/AXFR/DNSSEC-authoritative modules in code/UI/API/schema/docs; retain MX/SPF/DKIM/DMARC/PTR lookups. · Evidence: `SECURITY_AUDIT_1.1.4.md`; installer purge commands · Skills: Architecture, Email Networking · Pillars: 18,11,15 · P0 · Risk: Medium (over-removal) · Complexity: L · Accept: grep finds no authoritative-DNS modules; lookups intact · Verify: grep + integration smoke · Docs: SECURITY/CONTRIBUTING/OpenAPI (done) · BC: must not remove mail DNS lookups.
- [x] **T-302** · Phase 3 · Architecture · Pillar reconciliation adoption (30→38 harmonized) · Document/apply harmonized 38-pillar framework without overwriting originals. · Evidence: `AUDIT_REPORT_1.1.4.md` §1.3 · Skills: Architecture, QA · Pillars: all (framework) · P2 · Risk: Low · Complexity: M · Accept: 38-pillar matrix complete, all mapped · Verify: coverage matrix review · Docs: ENGINEERING_AUDIT/TASK_LIST · BC: n/a.

## Phase 4 — Enterprise Feature Expansion (P1/P2/P3)

- [x] **T-401** · Phase 4 · Features · Real-time telemetry + server-side pagination for dashboards · Move beyond aggregate snapshots; add time-range/filters/pagination. · Evidence: `TELEMETRY_AUDIT_1.1.4.md` · Skills: Telemetry, Go, React · Pillars: 13,21,36 · P2 · Risk: Medium (API/perf) · Complexity: L · Accept: new endpoints + pagination; no fabricated data · Verify: API + E2E · Docs: TELEMETRY/API · BC: additive API.
- [x] **T-402** · Phase 4 · Features · Advanced Chart.js dashboards (stacked/doughnut/comparative, anomaly, drill-down polish) · Expand visualization suite with real data sources. · Evidence: telemetry audit · Skills: Frontend, Design System · Pillars: 34,13,36 · P2 · Risk: Low-Med · Complexity: L · Accept: each chart backed by real source; empty/error states · Verify: Playwright + build · Docs: UI_UX/TELEMETRY · BC: additive.
- [ ] **T-403** · Phase 4 · Features · Enterprise mail gap items (real-time chat/WebRTC, WOPI/Collabora preview) — evaluate only · Assess feasibility vs scope; do not auto-implement. · Evidence: `ZIMBRA_FEATURE_COMPARISON_1.1.4.md` · Skills: Architecture, Full-Stack · Pillars: 18,21,22 · P3 · Risk: High (scope) · Complexity: L · Accept: decision doc (in/out) with rationale · Verify: architecture review · Docs: ZIMBRA_COMPARISON · BC: n/a if deferred.
- [x] **T-404** · Phase 4 · Features · HSM/backup/EDiscovery UI parity · Confirm/expose existing panels; align Zimbra NE parity. · Evidence: `ZIMBRA_FEATURE_COMPARISON_1.1.4.md`; existing handlers · Skills: Backend, UI · Pillars: 21,22,34 · P2 · Risk: Low · Complexity: M · Accept: parity matrix updated; no regressions · Verify: integration + E2E · Docs: ZIMBRA_COMPARISON · BC: additive.

## Phase 5 — UI/UX, Design System & Accessibility (P2/P3)

- [x] **T-501** · Phase 5 · UI/UX · Premium enterprise polish & advanced dashboards · Visual hierarchy, density, responsive, dark/light, WCAG 2.2 AA. · Evidence: `UI_UX_AUDIT_1.1.4.md` · Skills: Design System, Frontend · Pillars: 34,32,13 · P2 · Risk: Low · Complexity: L · Accept: WCAG audit clean; responsive 320–3840; i18n 278/278 · Verify: axe + Playwright · Docs: UI_UX audit · BC: additive.
- [x] **T-502** · Phase 5 · UI/UX · Add Playwright coverage for telemetry section & new components · Cover anomaly legend/refresh/empty/error. · Evidence: telemetry audit · Skills: QA Automation · Pillars: 36,37,38 · P2 · Risk: Low · Complexity: M · Accept: new specs pass; no flakiness · Verify: `playwright test` · Docs: UI_UX · BC: test-only.

## Phase 6 — GitHub Actions & MegaLinter (P1/P2)

- [x] **T-601** · Phase 6 · CI/CD · Public-repo CI hardening review & enable scheduled workflow · Confirm cron enabled; fork-PR safety; least privilege. · Evidence: `GITHUB_ACTIONS_AUDIT_1.1.4.md` · Skills: DevSecOps · Pillars: 29,14,23 · P1 · Risk: Low · Complexity: M · Accept: workflows valid; scheduled enabled; no secrets exposure · Verify: actionlint + dry-run · Docs: GHA audit · BC: CI-only.
- [x] **T-602** · Phase 6 · CI/CD · MegaLinter config review (v10.2.0) · Confirm linters/exclusions suitable for public repo; no duplication. · Evidence: GHA audit + `.mega-linter.yml` · Skills: DevSecOps, Linter · Pillars: 29,30 · P2 · Risk: Low · Complexity: S · Accept: MegaLinter runs clean on VM/CI · Verify: megalinter run · Docs: GHA audit · BC: CI-only.

## Phase 7 — Documentation, SEO & Version Consistency (P1/P2)

- [x] **T-701** · Phase 7 · Documentation · Documentation reconstruction & SEO plan · Rebuild README/install/deploy/API/security/admin/troubleshooting/upgrade/backup/release notes; add SEO (titles/OG/canonical/robots/sitemap/structured data) without sensitive routes. · Evidence: `AUDIT_REPORT_1.1.4.md` §1.1 · Skills: Documentation, Release · Pillars: 35,32 · P1 · Risk: Low · Complexity: L · Accept: all required docs present; consistent 1.1.4; SEO safe · Verify: link/mdlint + prettier · Docs: all · BC: n/a.
- [x] **T-702** · Phase 7 · Documentation · Single canonical version source + sync · Define one authoritative version; sync all refs; keep CHANGELOG history intact. · Evidence: version matrix · Skills: Release Eng · Pillars: 35,31 · P1 · Risk: Low · Complexity: S · Accept: one canonical source; all refs match; no 1.1.3 in current files · Verify: grep + version check · Docs: all · BC: n/a.

## Phase 8 — Performance, Scalability & Backward Compatibility (P2/P3)

- [x] **T-801** · Phase 8 · Performance · Profiling & measurable improvements (backend/frontend/infra) · Establish baselines + success criteria for CPU/mem/DB/IPC/Chart.js. · Evidence: prior perf context · Skills: Performance Eng, Go, Frontend · Pillars: 13,5,7 · P2 · Risk: Low · Complexity: L · Accept: baselines + criteria documented; no regressions · Verify: pprof/load tests · Docs: MASTER_PLAN · BC: n/a.
- [x] **T-802** · Phase 8 · Compatibility · Backward-compatibility & migration strategy · Classify API/schema/config/CLI/systemd changes; migration/rollback plan. · Evidence: compatibility surface · Skills: Architecture, QA · Pillars: 26,27,24 · P1 · Risk: Medium · Complexity: L · Accept: classification + migration/rollback documented · Verify: review + migration dry-run (if authorized) · Docs: MASTER_PLAN/API · BC: critical.

## Phase 9 — Deployment & Production Engineering (P1/P2)

- [x] **T-901** · Phase 9 · Deployment · Deployment/upgrade/rollback/backup-restore audit & docs · Native systemd/packages, Docker-free, clean install/upgrade paths, resource/scaling. · Evidence: `Deployment-and-Packaging.md`, runbooks · Skills: Linux, Release · Pillars: 18,23,35 · P1 · Risk: Medium · Complexity: L · Accept: deployment matrix + runbooks current; Docker-free verified · Verify: clean-install/upgrade test (VM) · Docs: wiki/runbooks · BC: careful.
- [x] **T-902** · Phase 9 · Deployment · No-Java/no-Docker/no-authoritative-DNS compliance verification · Confirm zero Java/JVM, zero Docker requirement, zero authoritative DNS modules. · Evidence: stack audit · Skills: Linux, Architecture · Pillars: 18,11,15 · P0 · Risk: Low · Complexity: S · Accept: grep scans clean; deploy docs Docker-free · Verify: grep + installer review · Docs: SECURITY/README · BC: n/a (constraints).

---

## Dependency & Critical-Path Summary

- P0: T-101 (done), T-102 (done), T-301 (authoritative DNS), T-902 (constraint compliance).
- P1: T-201, T-302, T-601, T-701, T-702, T-802, T-901.
- P2: T-202, T-401, T-402, T-404, T-501, T-502, T-602, T-801.
- P3: T-000, T-403.

Critical path: T-301 → T-302 → T-701/702 → implementation approval. T-101/T-102 are already resolved in-tree.

## Approval Gate

This task list is PROPOSED/VERIFIED_EXISTING only. No item was implemented during the audit. STOP for human review/approval before any implementation phase.

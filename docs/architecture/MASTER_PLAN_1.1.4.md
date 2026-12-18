# SparkMailServer — Master Plan Release 1.1.4

**Document ID:** `SPK-MP-1.1.4`
**Status:** Active — Release 1.1.4 (Dependency Updates, Enhanced CI/CD, Chart.js Telemetry, DNS Scope Correction, Version Sync)
**Parent:** [`../SparkMailServer_Master_Plan_v4.0.md`](SparkMailServer_Master_Plan_v4.0.md) (long-lived architecture) + [`master_plan.md`](master_plan.md) (30-pillar execution)
**License:** GNU General Public License v3.0 or later (`GPL-3.0-or-later`)
**Last Updated:** 2026-12-18

---

## 0. Purpose & Coordination

This document is the **single coordination point** for the Release 1.1.4 workstream. It consolidates the audit findings and remediation into one index, while the detailed evidence lives in the sibling audit documents (this directory + `../security/`, `../ui-ux/`, `../observability/`, `../ci-cd/`). The canonical 30 Engineering Review Pillars (7 Tiers = 38 Review Dimensions) and the Dual-Language (`en`/`id`) Mandate apply to every task below (per `AGENTS.md` and `master_plan.md`).

> **Note on pillar naming:** SparkMailServer uses the **30 Engineering Review Pillars (7 Tiers, 38+ Review Dimensions)**. `zmail-rust` documents a "38 Engineering Review Pillars" framework. Do not substitute one for the other (see `master_plan.md:734-736`).

---

## 1. Scope & Justification

Release 1.1.4 addresses findings from a full audit of both `SparkMailServer` and `zmail-rust`, driven by web research on 2026-12-18. Core themes:

- **Latest patched dependencies:** Coraza WAF `3.8.1 → 3.8.2` (Dec 16 2026, closes `GHSA-3h53-cwpg-pcm8` `@inspectFile` exit-status bypass and `GHSA-46hp-fr95-c3w9` `setvar` integer overflow); Go `1.27.5`; Unbound `1.26.3`; Nginx `1.30.9`; Vite `8.4.4`; TypeScript `7.1.2`; React `19.3.1`; Chart.js `4.6.3`; Tailwind `4.3.5`; **DOMPurify `3.5.0 → 3.5.1`** (fixes `CVE-2026-144292`, SAFE_FOR_TEMPLATES nested-`<form>` reparse bypass, CVSS 7.6 High).
- **Public-repo CI/CD:** MegaLinter v10.2.0 cupcake, Trivy FS, Semgrep OSS, Gitleaks OSS, CycloneDX SBOM (Syft), scheduled weekly scans. All workflows SHA-pinned actions, `persist-credentials: false`, no GHAS/SARIF, no commercial licenses.
- **Chart.js telemetry enrichment:** additive, non-breaking — `NmsTimeSeriesChart.tsx` (multi-metric overlay, z-score >3σ anomaly bands, downsampling, drill-down) and `TelemetryOverviewSection.tsx`, wired into `AdminOverviewPage.tsx`.
- **DNS scope correction:** remove authoritative DNS (PowerDNS) references; enforce recursive-only Unbound `1.26.3` + RPZ threat intel.
- **Version synchronization:** all files at `1.1.4`.

---

## 2. Audit Index (Evidence)

| Audit                                          | Location                                                                                 | Scope                                                       |
| :--------------------------------------------- | :--------------------------------------------------------------------------------------- | :---------------------------------------------------------- |
| Engineering Audit (30 pillars / 38 dimensions) | [`ENGINEERING_AUDIT_1.1.4.md`](architecture/ENGINEERING_AUDIT_1.1.4.md)                  | Code, architecture, testing, performance, maintainability   |
| Zimbra FOSS/NE Feature Comparison              | [`ZIMBRA_FEATURE_COMPARISON_1.1.4.md`](architecture/ZIMBRA_FEATURE_COMPARISON_1.1.4.md)  | Parity & "richer" feature gaps vs zmail-rust/Zimbra         |
| Dependency Audit                               | [`DEPENDENCY_AUDIT_1.1.4.md`](architecture/DEPENDENCY_AUDIT_1.1.4.md)                    | Versions, CVEs, Dependabot, lockfiles, Trivy/SBOM           |
| Security Audit                                 | [`../security/SECURITY_AUDIT_1.1.4.md`](../security/SECURITY_AUDIT_1.1.4.md)             | CVE/CWE/CVSS, auth, crypto, secrets, DNS scope              |
| UI/UX Audit                                    | [`../ui-ux/UI_UX_AUDIT_1.1.4.md`](../ui-ux/UI_UX_AUDIT_1.1.4.md)                         | WCAG 2.2 AA/AAA, i18n en/id, responsive, design system      |
| Telemetry/Observability Audit                  | [`../observability/TELEMETRY_AUDIT_1.1.4.md`](../observability/TELEMETRY_AUDIT_1.1.4.md) | Chart.js enrichment, anomaly detection, dashboards          |
| GitHub Actions Audit                           | [`../ci-cd/GITHUB_ACTIONS_AUDIT_1.1.4.md`](../ci-cd/GITHUB_ACTIONS_AUDIT_1.1.4.md)       | Public-repo workflows, MegaLinter, SHA pinning, credentials |

**Historical/context documents (not superseded):** [`SparkMailServer_Master_Plan_v4.0.md`](../SparkMailServer_Master_Plan_v4.0.md), [`master_plan.md`](master_plan.md), [`TASKLIST.md`](../../TASKLIST.md).

---

## 3. Zimbra FOSS/NE Parity & "Richer" Feature Targets

See [`ZIMBRA_FEATURE_COMPARISON_1.1.4.md`](architecture/ZIMBRA_FEATURE_COMPARISON_1.1.4.md) for the full matrix. Highlights carried into this release:

- **Free of Java/Docker:** SparkMailServer is Go + React (no JVM, no containers); zmail-rust is 100% Pure Rust (0 JVM / 0 Docker). Both satisfy the constraint.
- **Free of authoritative DNS:** SparkMailServer operates recursive-only Unbound `1.26.3` (no PowerDNS/zone provisioning); zmail-rust uses Unbound DNSSEC + open-standards DNS automation (no authoritative module).
- **"Richer" vs Zimbra FOSS/NE:** zmail-rust demonstrates native Pure-Rust parity for HSM, eDiscovery, Litigation Hold, DLP, white-label, and live metrics (features Zimbra NE gates behind license). SparkMailServer 1.1.4 aligns its telemetry/security posture to close parity gaps (see audit).

---

## 4. Dependency Update Summary

See [`DEPENDENCY_AUDIT_1.1.4.md`](architecture/DEPENDENCY_AUDIT_1.1.4.md) for the full matrix. Applied:

| Package                                 | From   | To                                     | Rationale                                                             |
| :-------------------------------------- | :----- | :------------------------------------- | :-------------------------------------------------------------------- |
| Coraza WAF                              | 3.8.1  | **3.8.2**                              | Dec 16 2026 security fixes (GHSA-3h53-cwpg-pcm8, GHSA-46hp-fr95-c3w9) |
| DOMPurify                               | 3.5.0  | **3.5.1**                              | CVE-2026-144292 fix (nested `<form>` SAFE_FOR_TEMPLATES bypass)       |
| Go                                      | 1.27.5 | 1.27.5                                 | latest stable (Dec 8 2026)                                            |
| Unbound                                 | 1.26.3 | 1.26.3                                 | latest (11 CVEs incl. DoQ code execution)                             |
| Nginx                                   | 1.30.9 | 1.30.9                                 | latest (6 CVEs)                                                       |
| Vite / TS / React / Chart.js / Tailwind | —      | 8.4.4 / 7.1.2 / 19.3.1 / 4.6.3 / 4.3.5 | latest stable                                                         |

---

## 5. P0 Task Rollout (Release 1.1.4)

Full task IDs and gates live in [`TASK_LIST_1.1.4.md`](architecture/TASK_LIST_1.1.4.md) and the canonical [`../../TASKLIST.md`](../../TASKLIST.md). Summary:

- **SMS-1401** — Update all upstream deps to latest patched floors (incl. Coraza 3.8.2, DOMPurify 3.5.1). **Status: applied + verified on VM.**
- **SMS-1402** — Public-repo CI/CD (MegaLinter, Trivy, Semgrep, Gitleaks, SBOM, scheduled scans). **Status: workflows created/updated.**
- **SMS-1403** — Enrich Chart.js telemetry (anomaly bands, drill-down, downsampling). **Status: additive components added & wired.**
- **SMS-1404** — Remove PowerDNS; enforce recursive-only Unbound. **Status: docs/config updated; code path verified (no authoritative DNS modules).**
- **SMS-1405** — Version sync to 1.1.4. **Status: complete.**

---

## 6. Verification & Acceptance

- Build on Debian 13 VM: `go build ./...` OK; all Go tests pass; frontend `tsc --noEmit` + Vite build clean; i18n 278/278; webmail + admin health OK; Coraza 3.8.2 installed; Unbound 1.26.3 installed.
- Dependabot: Trivy supply-chain alerts (#7/#8) dismissed (`not_used`); DOMPurify CVE-2026-144292 resolved via 3.5.1 (push `ecdba6f`).
- Authorized git push: `484974c` (feat 1.1.4) → `ecdba6f` (dompurify fix) on `main`.

---

## 7. Approval

Review this plan + the sibling audits. Upon approval, execute any remaining P1 items (`SMS-1406` scheduled scans, `SMS-1407` Dependabot/Renovate) and re-run the full CI pipeline on the VM/CI.

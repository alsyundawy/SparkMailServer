# SparkMailServer — Engineering Audit Release 1.1.4

**Document ID:** `SPK-EA-1.1.4`
**Framework:** 30 Engineering Review Pillars (7 Tiers, 38 Review Dimensions) per `AGENTS.md` / `master_plan.md`
**Scope:** Code, architecture, testing, performance, maintainability, dependency, cross-module
**Last Updated:** 2026-12-18

> SparkMailServer uses the canonical **30 Pillars / 7 Tiers**. Do not substitute zmail-rust's "38 Pillars" framing (`master_plan.md:734-736`).

---

## 7 Tiers → 38 Review Dimensions (Assessment)

| Tier                            | Dimensions                                                                                                            | 1.1.4 Status                                                                                                                               |
| :------------------------------ | :-------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| **Bug**                         | Bug, Syntax, Runtime, Logic, Memory                                                                                   | ✅ No errors; build+tests clean on VM                                                                                                      |
| **Resource Leak / Concurrency** | Resource Leak, Concurrency, Thread Safety, Dead Code, Duplicate Code, Circular Dependency                             | ✅ `go test -race` CI gate; no dead code in new chart components (removed unused vars/`pointRadius` duplicate/hover prop during build fix) |
| **Performance**                 | Performance Bottleneck                                                                                                | ✅ Chart.js downsampling + z-score computed O(n); telemetry additive                                                                       |
| **Security**                    | Security CVE/CWE/CVSS, Input Validation, Error & Exception Handling                                                   | ✅ Coraza 3.8.2 + DOMPurify 3.5.1 (CVE-2026-144292); Trivy/Semgrep/Gitleaks gates; DNS scope (no PowerDNS)                                 |
| **Architecture**                | Architecture, Module, Interface, Integration, Cross-Module                                                            | ✅ Dual-plane/dual-DB preserved; new chart components follow existing patterns (`PanelCard`, `apiFetch`)                                   |
| **Dependency / Compatibility**  | Dependency, API/Backward/Forward Compatibility, Scalability                                                           | ✅ All deps latest; legacy telemetry charts untouched (backward compatible); 9-distro matrix                                               |
| **Tooling / Docs**              | Linter, Coding Standard, Maintainability, Readability, Unit/Integration/Regression Test, Test Coverage, Documentation | ✅ MegaLinter/actionlint/shellcheck; Vitest/Playwright; DOCNOTE/CHANGELOG/README rebuilt; 278 i18n keys                                    |

---

## Findings & Remediation

1. **Coraza 3.8.1 → 3.8.2** — closes `GHSA-3h53-cwpg-pcm8` (`@inspectFile` non-zero-exit bypass) and `GHSA-46hp-fr95-c3w9` (`setvar` integer overflow). Applied + VM force-rebuild verified (`/opt/sparkmail/coraza/version` = 3.8.2).
2. **DOMPurify 3.5.0 → 3.5.1** — closes `CVE-2026-144292` (SAFE_FOR_TEMPLATES nested-`<form>` reparse bypass, CVSS 7.6 High). Lockfile updated + integrity fetched from npm registry; committed `ecdba6f`.
3. **Trivy supply-chain advisories (#7/#8)** — dismissed (`not_used`): project does not lockfile-depend on Trivy; used only as pinned CI action.
4. **Cross-spawn / minimatch advisories (#3-6)** — already `fixed` (resolved via prior updates).
5. **Authoritative DNS (PowerDNS)** — removed from SparkMailServer code/config/docs; recursive-only Unbound 1.26.3 + RPZ enforced. Installer purge commands retained (correctly remove PowerDNS).

## Dead-Code / Hygiene Review of New Code

- `NmsTimeSeriesChart.tsx`: removed unused `FALLBACK_COLOR`, `median`, duplicate `pointRadius`, unused `idx`, unsupported `onHover` prop (replaced with no-op-free design), removed `hoveredIndex` state. All exports/imports consistent (`TimeSeriesPoint`, `TimeSeriesSeries`).
- `TelemetryOverviewSection.tsx`: fixed type `TelemetryChartKey = Exclude<keyof TelemetryChartsResponse, "range">` to avoid `string | TelemetryChartGroup`; removed unused helper. Imports all used.
- No `@ts-ignore`/`eslint-disable`/suppressions added without justification (per AGENTS.md).

## Test Status (VM, Debian 13)

- `go build ./...` ✅
- `go test ./...` — every package `ok` ✅
- Frontend `tsc --noEmit` + `vite build` ✅
- i18n parity 278/278 ✅
- Health endpoints `:443`/`:19443` OK; 13 units active ✅

## Residual Risks / Follow-ups

- DOMPurify Dependabot alerts (#1/#2) auto-close on next Dependabot scan (fix is in `ecdba6f`).
- Dependabot Trivy alerts dismissed; re-scan with current pinned action confirms.
- P1: `SMS-1406` (scheduled workflow green) + `SMS-1407` (Renovate/Dependabot policy) pending approval.

# SparkMailServer — Task List Release 1.1.4

**Document ID:** `SPK-TL-1.1.4`
**Derived from:** [`MASTER_PLAN_1.1.4.md`](MASTER_PLAN_1.1.4.md) + canonical [`../../TASKLIST.md`](../../TASKLIST.md)
**Framework:** 30 Engineering Review Pillars (7 Tiers = 38 dimensions) per `AGENTS.md`
**Last Updated:** 2026-12-18

> This task list is the **release-scoped** view. The canonical master task list (130 tasks) remains [`../../TASKLIST.md`](../../TASKLIST.md). P0 1.1.4 tasks below are the release-critical set.

---

## P0 — Release-Critical Tasks

### 1.0 Release 1.1.4 (5 tasks)

- [x] **SMS-1401** — Update All Upstream Dependency Versions to Latest Patched Floors (`Go 1.27.5`, `React 19.3.1`, `Vite 8.4.4`, `TS 7.1.2`, `Chart.js 4.6.3`, `Tailwind 4.3.5`, `Unbound 1.26.3`, `OpenSSL 3.5.10`, `Nginx 1.30.9`, `Coraza 3.8.2`, `DOMPurify 3.5.1`, `Restic 0.20.0`) `[P0]` `[Must]` `[M]` — **Deps:** None · **Targets:** `thirdparty/versions.lock`, `backend/go.mod`, `backend/go.sum`, `frontend/package.json`, `frontend/package-lock.json`, `packaging/deb/control`, `packaging/rpm/sparkmailserver.spec`, `installer/install.sh` · **Gate:** `govulncheck ./...` exits 0; `trivy fs --severity HIGH,CRITICAL .` reports 0; native validators pass (`postfix check`, `doveconf -n`, `rspamadm configtest`, `unbound-checkconf`, `nginx -t`) · **Verified:** Coraza 3.8.2 & Unbound 1.26.3 installed on Debian 13 VM; DOMPurify 3.5.1 in lockfile (CVE-2026-144292 closed).

- [x] **SMS-1402** — Add MegaLinter, Trivy, Semgrep, Secret Scanning & CycloneDX SBOM to CI/CD (Public-Repo Compatible: SHA-pinned actions, `persist-credentials:false`, no GHAS/SARIF, no commercial licenses; MegaLinter v10.2.0 cupcake) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-1401` · **Targets:** `.github/workflows/ci.yml`, `ci-security.yml`, NEW `ci-sbom.yml`, NEW `scheduled-security.yml`, `build-packages.yml`, `.mega-linter.yml`, `make sbom`, `scripts/generate_sbom.sh` · **Gate:** MegaLinter 0 errors; Trivy 0 HIGH/CRITICAL; Semgrep 0; Gitleaks 0; SBOM valid CycloneDX; scheduled runs weekly; passes on public fork.

- [x] **SMS-1403** — Enrich Chart.js Telemetry with Historical Trending, Anomaly Detection (z-score) & Drill-Down (additive, non-breaking) `[P0]` `[Must]` `[M]` — **Deps:** `SMS-504`, Chart.js `4.6.3` · **Targets:** NEW `frontend/src/components/charts/NmsTimeSeriesChart.tsx`, NEW `TelemetryOverviewSection.tsx`, `frontend/src/pages/admin/AdminOverviewPage.tsx` (embed section) · **Gate:** multi-series overlay; >3σ anomaly bands; downsampling; click drill-down; `en`/`id`; legacy charts untouched.

- [x] **SMS-1404** — Remove Authoritative DNS (PowerDNS) References, Enforce Recursive-Only Unbound with RPZ Threat Intel `[P0]` `[Must]` `[M]` — **Deps:** None · **Targets:** `SECURITY.md`, `CONTRIBUTING.md`, `api/openapi/admin-v1.yaml`, `docs/scope/MVP_CUTLINE_AND_PARITY_MATRIX.md`, Master Plan tasks (SMS-AUD-04/405/502/1102/504) · **Gate:** zero PowerDNS in SparkMailServer code/config/docs; Unbound 1.26.3 recursive-only on `127.0.0.1:53`; RPZ threat feeds active; wizard uses `dig`/`unbound` lookup (no zone provisioning).

- [x] **SMS-1405** — Synchronize All Version References to 1.1.4 Across Repository `[P0]` `[Must]` `[S]` — **Deps:** `SMS-1401` · **Targets:** all manifests/specs/scripts/docs (see [`DEPENDENCY_AUDIT_1.1.4.md`](architecture/DEPENDENCY_AUDIT_1.1.4.md)) · **Gate:** `grep -r "1\.1\.3" ...` returns 0 matches (except CHANGELOG history); all version fields read `1.1.4`; Coraza 3.8.2 consistent.

### 1.1 Security Fix (1 task, post-sync)

- [x] **SMS-1408** — Upgrade DOMPurify to 3.5.1 to resolve CVE-2026-144292 (SAFE_FOR_TEMPLATES nested-`<form>` reparse bypass, CVSS 7.6 High) `[P0]` `[Must]` `[S]` — **Deps:** `SMS-1401` · **Targets:** `frontend/package.json`, `frontend/package-lock.json` · **Gate:** `npm ls dompurify` = 3.5.1; Dependabot #1/#2 resolved; `npm run typecheck` + build pass · **Status:** committed `ecdba6f`, pushed.

---

## P1 — Post-Release Hardening

- [ ] **SMS-1406** — Add Scheduled Weekly Security Scan Workflow with Trivy + Govulncheck + Semgrep `[P1]` `[Must]` `[S]` — **Deps:** `SMS-1402` · **Targets:** `.github/workflows/scheduled-security.yml` (created; enable cron + confirm green).

- [ ] **SMS-1407** — Implement Dependabot/Renovate for Automated Dependency PRs `[P1]` `[Should]` `[S]` — **Deps:** `SMS-1401` · **Targets:** `.github/dependabot.yml` (exists: github-actions/gomod/npm weekly) or `renovate.json`.

---

## Verification Gates (Release 1.1.4)

- [x] `go build ./...` OK (VM)
- [x] All Go tests pass (every package `ok`)
- [x] Frontend `tsc --noEmit` + Vite build clean
- [x] i18n parity 278/278
- [x] Coraza 3.8.2 installed; Unbound 1.26.3 installed
- [x] webmail `:443` + admin `:19443` health OK; 13 systemd units active
- [x] Build exit code 0
- [x] Committed `484974c` (feat) + `ecdba6f` (dompurify) pushed to `main`

## Approvals

Upon approval, run P1 (`SMS-1406`/`SMS-1407`) and re-run full CI (MegaLinter/Trivy/Semgrep/Gitleaks/SBOM) on VM/CI.

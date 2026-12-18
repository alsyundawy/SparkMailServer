# SparkMailServer — Master Plan 1.1.4

**Document ID:** `SPK-MP-1.1.4`
**Status:** AUDIT-ONLY / DRAFT FOR HUMAN REVIEW — no implementation performed
**Complements (not replaces):** `docs/SparkMailServer_Master_Plan_v4.0.md`, `docs/master_plan.md`, canonical `TASKLIST.md`
**Last Updated:** 2026-12-18

> Execution boundary: AUDIT-ONLY. This master plan is a planning artifact. No source/deps/config/CI/CD/migrations/services were changed; no push or deployment performed.

---

## 1. Executive Summary

SparkMailServer is an independent Go + React mail/collaboration platform (free of Java/JVM and Docker; recursive-only Unbound, no authoritative DNS). As of 2026-12-18 the tree is clean at `main` @ `db81cc3`, version 1.1.4, with Coraza 3.8.2 and DOMPurify 3.5.1 (CVE-2026-144292) applied, and prior VM builds/tests green. This audit found two high-severity advisories already remediated, a 30-vs-38 pillar definition conflict (reconciled), and a set of P0/P1/P2/P3 opportunities (authoritative-DNS compliance verification, telemetry pagination/real-time, UI/UX polish, CI hardening, docs/SEO, performance/compatibility/deployment). Recommended path: execute P0 compliance verification → P1 architecture/docs/CI → P2 telemetry/UI/perf → P3 optional, preserving backward compatibility.

## 2. Product Vision

A comprehensive, secure, enterprise-grade mail server and collaboration platform competitive with Zimbra FOSS/NE, native Linux (Docker-free, Java-free), recursive-only DNS, with rich real telemetry and a polished enterprise UI/UX — without copying proprietary Zimbra code/assets.

## 3. Current Architecture

Go backend (`sparkmail-web` unprivileged loopback :12080/:19440 behind Nginx/Coraza :80/:443/:19443; `sparkmail-agent` root via UNIX socket + SO_PEERCRED), dual-plane, dual-database (PostgreSQL 17/18 + SQLite WAL), native mail stack (Postfix/Dovecot/Rspamd/ClamAV/Amavisd/policyd), Unbound 1.26.3 recursive-only, Nginx 1.30.9 + Coraza 3.8.2, React 19 + TS 7.1.2 + Vite 8.4.4 + Tailwind 4.3.5, Chart.js 4.6.3, DOMPurify 3.5.1. ADRs 001–005 documented. zmail-rust is a separate Pure-Rust reference (Apache-2.0/MIT), not merged.

## 4. Existing Feature Inventory (evidence-verified, non-exhaustive)

Shared Inbox/collab, delegation, view-mail tokens, migration bundles, backup schedules, NOC/SLA probes, eDiscovery panels, HSM policy, DMARC/TLS-RPT import, transport maps, gateway rules, config snapshots/rollback, Geo-ACL, CrowdSec bans, RBL/postscreen/RPZ panels, security posture, service controls. See `ZIMBRA_FEATURE_COMPARISON_1.1.4.md` and `AUDIT_REPORT_1.1.4.md` §3.

## 5. Technical Debt

Growing admin-module surface (recent DB/agent conversions); pillar-definition drift (30 vs 38); some docs are stale relative to code; CI action pinning mostly tag-based in places (to harden). See findings F-004/F-005.

## 6. Engineering Audit Findings

See `AUDIT_REPORT_1.1.4.md` §2/§7: F-001 DOMPurify (fixed), F-002 Coraza (fixed), F-003 Trivy supply-chain (dismissed), F-004 pillar conflict (reconciled), F-005 telemetry pagination/real-time (proposed), F-006 UI/UX polish (proposed). No confirmed open defect in current tree beyond those remediated.

## 7. All 38 Engineering Review Pillars (harmonized framework)

1 Bug · 2 Syntax · 3 Runtime · 4 Logic · 5 Memory · 6 Resource Leak · 7 Concurrency · 8 Thread Safety · 9 Dead Code · 10 Duplicate Code · 11 Circular Dependency · 12 Call Graph · 13 Performance Bottleneck · 14 Security CVE/CWE/CVSS · 15 Input Validation · 16 Error Handling · 17 Exception Handling · 18 Architecture · 19 Module · 20 Interface · 21 Integration · 22 Cross-Module · 23 Dependency · 24 Code Quality · 25 API Compatibility · 26 Backward Compatibility · 27 Forward Compatibility · 28 Scalability · 29 Linter · 30 Coding Standard · 31 Maintainability · 32 Readability · 33 Refactoring · 34 Design & UI/UX · 35 Documentation · 36 Unit Test · 37 Integration Test · 38 Regression (incl. Test Coverage & Performance as cross-cutting).
Reconciliation note: both repos declare "30 Pillars — 7 Tiers (38+ Dimensions)" with different name lists; this harmonized 38-item list is recommended for the 1.1.4 audit framework, originals preserved.

## 8. Skill Operational Stack Mapping

14+ skills / 5 phases (Go, React/TS, Design System/UI-UX, AppSec, DB, Linux, Email Networking, DevSecOps/CI-CD, QA, Telemetry, Release). See `AUDIT_REPORT_1.1.4.md` §1.4 and `TASK_LIST_1.1.4.md` per-task skills.

## 9. Architecture Improvements

T-301 (authoritative-DNS compliance), T-302 (pillar adoption), optional telemetry API decomposition (T-401). Preserve dual-plane/dual-DB/IPC.

## 10. Java-free Requirements

Zero Java/JVM mandatory components/deps/builds. Verify via T-902. No Java introduced.

## 11. Docker-free Requirements

Native systemd/packages; no Docker/Compose/orchestration mandatory. Verified via T-901/T-902.

## 12. Authoritative DNS Removal Scope

Remove authoritative server/zone/AXFR/IXFR/authoritative DNSSEC signing/admin interfaces/APIs/schemas/services. Retain mail DNS lookups (MX/SPF/DKIM/DMARC/PTR/propagation). T-301/T-902.

## 13. Enterprise Mail Feature Expansion

Per `ZIMBRA_FEATURE_COMPARISON_1.1.4.md`: prioritize practical enterprise requirements (admin, collaboration, security, ops, extensibility); defer high-scope/low-fit items (T-403). P1/P2/P3 in task list.

## 14. Zimbra FOSS Capability Comparison

See comparison doc; SparkMailServer existing vs FOSS vs NE with gap classification (no parity claim without evidence).

## 15. Zimbra NE Capability Comparison

NE-gated items (HSM, eDiscovery/Litigation Hold/DLP, white-label, live metrics, chat/WOPI) map to existing panels/parity targets (T-404) or deferred (T-403).

## 16. UI/UX Redesign

T-501 premium polish + advanced dashboards; WCAG 2.2 AA, responsive, dark/light, i18n 278/278; additive to existing design system.

## 17. Design System Improvements

Extend tokens/components for telemetry charts and advanced dashboards; maintain consistency; T-501/T-502.

## 18. Telemetry Architecture

T-401 real-time + server-side pagination; T-402 advanced charts. Data-source inventory in `TELEMETRY_AUDIT_1.1.4.md`; no fabricated metrics.

## 19. Chart.js Dashboard Expansion

Series overlay, z-score anomaly bands, downsampling, drill-down (existing additive work); add stacked/doughnut/comparative with real sources (T-402).

## 20. Coraza and Application Security

Coraza 3.8.2 (current). Maintain CRS compatibility, audit logging, FP management, detection/blocking modes. T-102 verified; further rule review in implementation.

## 21. Go and Dependency Modernization

Go 1.27.5 (current; monitor 1.28). No upgrades required for baseline (T-201). Monitor Coraza patches.

## 22. GitHub Actions Modernization

Public-repo compatible: SHA pinning (T-202), scheduled enablement (T-601), MegaLinter v10.2.0 review (T-602). All 8 workflows valid YAML.

## 23. MegaLinter Configuration

v10.2.0 cupcake in `ci.yml`; review linters/exclusions for public repo (T-602); no Docker mandatory for local dev.

## 24. Database Improvements

Maintain dual-DB parity, migrations, indexes, RLS (zmail-rust reference), backups; T-802 compatibility/migration planning.

## 25. API Improvements

Additive telemetry endpoints (T-401); versioning/back-compat (T-802); OpenAPI sync.

## 26. Performance Optimization

T-801 profiling + measurable criteria (backend/frontend/infra). No regressions.

## 27. Accessibility

WCAG 2.2 AA targets; keyboard/screen-reader; T-501/T-502; axe + Playwright.

## 28. Deployment Architecture

Native systemd/packages; Docker-free; clean install/upgrade/rollback; T-901/T-902. 9-distro matrix.

## 29. Backup and Recovery

Existing backup schedules/bundles/DR verify; document/runbook currency (T-901).

## 30. Upgrade and Rollback

Upgrade/rollback scripts; compatibility classification (T-802); dry-run in implementation.

## 31. Backward Compatibility

T-802 classification; additive changes; legacy telemetry/charts untouched; no removals without migration plan.

## 32. Security Risk Assessment

F-001/F-002 remediated; F-003 dismissed; residual: keep Trivy/Semgrep/Gitleaks/SBOM gates (T-202/T-601); dependency monitoring (T-201).

## 33. Testing Strategy

Unit/integration/E2E/regression/security/performance; prior green results (24 packages ok, 0 FAIL; tsc/vite clean; i18n 278/278) from before this audit; T-502 adds coverage.

## 34. Release Acceptance Criteria

Build OK; tests pass (0 FAIL); lint/static/security clean; i18n parity; no dead code; constraints (no Java/Docker/authoritative DNS) verified; docs consistent; CI green; no regressions.

## 35. Release Dependencies

T-101/T-102 (done) → T-301 → T-302 → T-701/702 → implementation approval → P2/P3. External: none blocking.

## 36. Implementation Phases

After approval only: Phase 3 (architecture/critical), Phase 4 (features), Phase 5 (UI/UX/deps/CI), Phase 6 (QA/production). See assignment §17.

## 37. Risks and Mitigations

Over-removal of DNS (T-301 scope guard); dependency/CI drift (T-201/T-202); perf regressions (T-801); compatibility breaks (T-802); scope creep (T-403 defer).

## 38. Future Release Roadmap

Post-1.1.4: real-time telemetry scale, advanced analytics, optional chat/WOPI (T-403 decision), Go 1.28/Coraza patch tracking, deeper Zimbra NE parity.

---

## Consistency Review (STOP gate)

This master plan, `TASKLIST_1.1.4.md`, and `AUDIT_REPORT_1.1.4.md` are mutually consistent: findings → tasks → plan sections align; versions (1.1.4, Coraza 3.8.2, DOMPurify 3.5.1) consistent; execution boundary (audit-only, no implementation/push/deploy) stated in all three.

**STOP:** Await explicit human approval before any implementation, dependency upgrade, CI/CD change, Git push, or deployment.

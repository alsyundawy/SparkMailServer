# SparkMailServer — UI/UX Audit Release 1.1.4

**Document ID:** `SPK-UX-1.1.4`
**Standards:** WCAG 2.2 AA/AAA; EN/ID i18n (278 keys); responsive 320px–3840px (incl. Xiaomi/Redmi/POCO viewports); Design System tokens (`frontend/src/styles/tokens.css`).
**Last Updated:** 2026-12-18

---

## Scope

- New telemetry components (`NmsTimeSeriesChart.tsx`, `TelemetryOverviewSection.tsx`) integrated into `AdminOverviewPage.tsx` — additive, legacy charts (`TelemetryAreaChart`, `TelemetryStatsPage`) untouched.
- Version badge (`Navbar.tsx` v1.1.4) and migration backup version labels (`MigrationBackupPanels.tsx`) consistent with 1.1.4.

## Accessibility (WCAG 2.2 AA/AAA)

- Contrast: text ≥4.5:1, UI ≥3:1 via centralized tokens (OLED dark `#09090b`, light `#f8fafc`).
- Interactive targets ≥24×24px (SC 2.5.8); `<dialog>`+Escape; `<th scope="col">`; `<output>`/`<progress>` semantics; `aria-label` coverage.
- Sticky-header focus clearance (`scroll-padding-top: 4.5rem`, SC 2.4.11); safe-area insets; landscape compact (`max-height: 500px`, `.landscape-scroll-safe`).

## i18n

- 278/278 keys matched `en.json`/`id.json` (verified on VM). New telemetry text uses existing `common`/`admin` namespaces; no hardcoded untranslated user strings added.

## Responsive / Performance

- `useVisualViewportHeight`, `100svh/dvh`, safe-area, MIUI/HyperOS keyboard handling; no horizontal overflow; Core Web Vitals (LCP/INP/CLS) via existing Playwright specs.
- Chart.js: `maintainAspectRatio:false`, `responsive:true`, downsampling for long ranges (retention-aware), z-score O(n).

## New Telemetry UX

- Multi-metric series legend (Messages/Volume/Security/Server/Advanced) with color swatches; anomaly band indicator (>3σ, window size); hover/focus tooltip with formatted values; click-through drill-down callback; refresh action; graceful degradation (placeholder when API disabled/empty/error).
- All interactive controls have accessible labels; loading/error/empty states use `role="status"`/`role="alert"`.

## Verified

- Frontend `tsc --noEmit` + Vite build clean; i18n 278/278; no horizontal overflow in existing specs.

## Follow-ups

- Add explicit Playwright coverage for the new telemetry section (anomaly legend, refresh, empty/error states) once P1 test additions are approved.

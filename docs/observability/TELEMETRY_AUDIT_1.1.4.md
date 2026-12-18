# SparkMailServer — Telemetry / Observability Audit Release 1.1.4

**Document ID:** `SPK-TEL-1.1.4`
**Last Updated:** 2026-12-18

---

## Scope

- Existing: `TelemetryStatsPage.tsx` (5 Chart.js suites: message_count, message_volume, security_activity, server_stats, advanced_stats), `TelemetryAreaChart.tsx` (SVG mini-chart), NOC/SLA (`noc_diagnostics.go`, `noc_sla_probe.go`), `mta_stats_timeseries`, telemetry ring buffer (`SMS-504`).
- New (SMS-1403): `NmsTimeSeriesChart.tsx` (Chart.js) + `TelemetryOverviewSection.tsx` (data hook), wired into `AdminOverviewPage.tsx`.

## Enrichment Applied (additive, non-breaking)

- **Multi-metric overlay** on a shared x-axis (5 series, aligned by index).
- **Z-score anomaly detection:** compute window mean/std; flag points with |z| > 3σ into a red anomaly dataset; display mean/σ and band threshold in the header.
- **Retention-aware downsampling:** cap series to `downsampleFactor` (default 120) preserving first/last for long ranges.
- **Click-through drill-down:** onClick builds the raw window (`start`/`end`/points) and invokes `onDrillDown` hook.
- **Section UX:** series legend with color swatches, refresh button (spinning while loading), last-updated timestamp, loading/empty/error states, `role="status"`/`role="alert"`.

## Data Contract

- Source: `GET /api/v1/admin/telemetry/charts?range=24h` → `{ range, message_count, message_volume, security_activity, server_stats, advanced_stats }` where each group has `labels: string[]` and `datasets[]`.
- New component maps each group to a `TimeSeriesSeries { label, color, data: TimeSeriesPoint[] }`; `TelemetryChartKey = Exclude<keyof TelemetryChartsResponse, "range">` prevents `string`/group type mixing.

## Performance

- Z-score/mean/std O(n) over downsampled points; downsampling before detection; `pointRadius:0` + `pointHitRadius:8` for cheap hover; no per-frame recomputation beyond `useMemo` on `[series, downsampleFactor, sigmaThreshold]`.

## Backward Compatibility

- Legacy `TelemetryAreaChart` and `TelemetryStatsPage` unchanged; new section renders alongside them. If the telemetry API is unavailable/empty, the section degrades to a placeholder (no crash).

## Verified (VM)

- Frontend `tsc --noEmit` + Vite build clean; i18n 278/278; webmail/admin health OK.

## Follow-ups

- Add unit tests for `downsample`, mean/std/z-score helpers, and anomaly dataset construction; add Playwright coverage for the telemetry section (P1).

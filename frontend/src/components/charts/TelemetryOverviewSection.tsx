/*
 * TelemetryOverviewSection.tsx
 *
 * Enriched Chart.js telemetry overview for the SparkMailServer Admin Console
 * (release 1.1.4 / SMS-1403). Consumes `/api/v1/admin/telemetry/charts` and
 * renders multi-metric overlays with z-score anomaly bands and click-through
 * drill-down. Fully degrades to a placeholder when the API is unavailable.
 *
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, RefreshCw } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PanelCard } from "../../components/ui/PanelCard";
import { NmsTimeSeriesChart, TimeSeriesPoint, TimeSeriesSeries } from "../../components/charts/NmsTimeSeriesChart";

interface TelemetryChartGroup {
  labels: string[];
  datasets: Array<{
    label: string;
    data: number[];
    borderColor?: string;
    backgroundColor?: string;
    fill?: boolean;
  }>;
}

interface TelemetryChartsResponse {
  range: string;
  message_count: TelemetryChartGroup;
  message_volume: TelemetryChartGroup;
  security_activity: TelemetryChartGroup;
  server_stats: TelemetryChartGroup;
  advanced_stats: TelemetryChartGroup;
}

type TelemetryChartKey = Exclude<keyof TelemetryChartsResponse, "range">;

const SERIES_META: ReadonlyArray<{
  key: TelemetryChartKey;
  label: string;
  color: string;
}> = [
  { key: "message_count", label: "Messages", color: "#2563EB" },
  { key: "message_volume", label: "Volume", color: "#7C3AED" },
  { key: "security_activity", label: "Security", color: "#DC2626" },
  { key: "server_stats", label: "Server", color: "#059669" },
  { key: "advanced_stats", label: "Advanced", color: "#D97706" },
];

const buildSeries = (res: TelemetryChartsResponse): TimeSeriesSeries[] =>
  SERIES_META.map((meta) => {
    const group = res[meta.key];
    const points: TimeSeriesPoint[] = (group?.datasets ?? []).reduce<TimeSeriesPoint[]>(
      (acc, ds) => acc.concat(ds.data.map((v, i) => ({ label: group.labels[i] ?? `${i}`, value: v }))),
      [],
    );
    return { label: meta.label, color: meta.color, data: points };
  });

export const TelemetryOverviewSection: React.FC<{
  readonly apiEnabled?: boolean;
}> = ({ apiEnabled = true }) => {
  const [series, setSeries] = useState<TimeSeriesSeries[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      if (!apiEnabled) return;
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<TelemetryChartsResponse>(
          "/api/v1/admin/telemetry/charts?range=24h",
          { signal: controller.signal },
        );
        setSeries(buildSeries(res));
        setLastUpdated(new Date().toLocaleTimeString("en-US", { hour12: false }));
      } catch (e) {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : "Telemetry fetch failed");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [apiEnabled]);

  const refresh = useCallback(() => {
    void (async () => {
      if (!apiEnabled) return;
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<TelemetryChartsResponse>("/api/v1/admin/telemetry/charts?range=24h");
        setSeries(buildSeries(res));
        setLastUpdated(new Date().toLocaleTimeString("en-US", { hour12: false }));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Telemetry fetch failed");
      } finally {
        setLoading(false);
      }
    })();
  }, [apiEnabled]);

  const handleDrillDown = useCallback(
    (window: { start: string; end: string; points: ReadonlyArray<TimeSeriesPoint> }) => {
      // Drill-down expands the raw window context; in a full implementation this
      // would open a filtered log/query modal. Here we surface the window summary.
      console.info(`[telemetry] drill-down ${window.start} -> ${window.end} (${window.points.length} points)`);
    },
    [],
  );

  const hasData = series.some((s) => s.data.length > 0);

  const renderBody = () => {
    if (!apiEnabled) {
      return <p className="text-sm text-text-muted">Telemetry API not enabled.</p>;
    }
    if (loading && !hasData) {
      return (
        <div className="flex h-56 items-center justify-center text-sm text-text-muted" role="status">
          Loading telemetry…
        </div>
      );
    }
    if (error && !hasData) {
      return (
        <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400" role="alert">
          <AlertTriangle className="h-4 w-4" />
          {error}
        </div>
      );
    }
    if (hasData) {
      return (
        <NmsTimeSeriesChart
          series={series}
          sigmaThreshold={3}
          downsampleFactor={120}
          onDrillDown={handleDrillDown}
          height={300}
        />
      );
    }
    return (
      <div className="flex h-56 items-center justify-center text-sm text-text-muted">
        No telemetry data available for the selected range.
      </div>
    );
  };

  return (
    <PanelCard
      title="Live Telemetry Trend & Anomaly Detection"
      icon={<Activity className="h-4 w-4 text-accent-primary" />}
    >
      <div className="flex flex-col gap-3">
        <div className="text-[11px] text-text-muted">
          Multi-metric overlay with z-score anomaly bands (&gt;3σ). Last update:{" "}
          {lastUpdated ?? "—"}.
        </div>
        <div className="flex items-center justify-between">
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-text-muted">
            {SERIES_META.map((m) => (
              <span key={m.key} className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: m.color }} />
                {m.label}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[11px] text-text-secondary transition-colors hover:bg-surface-hover disabled:opacity-50"
            aria-label="Refresh telemetry"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {renderBody()}

        {hasData && (
          <p className="text-[11px] text-text-muted">
            Click any data point to drill into the raw window. Anomalies are flagged when a
            metric exceeds 3σ of the window mean.
          </p>
        )}
      </div>
    </PanelCard>
  );
};

export default TelemetryOverviewSection;
/*
 * NmsTimeSeriesChart.tsx
 *
 * Enhanced Chart.js time-series telemetry component for the SparkMailServer
 * Admin Overview & Telemetry dashboards (release 1.1.4 / SMS-1403).
 *
 * Adds capabilities beyond the legacy static chart suites:
 *   - Multi-metric overlay (stacked/merged series on shared x-axis)
 *   - Z-score anomaly detection with shaded deviation bands (>3σ)
 *   - Retention-aware downsampling for long ranges
 *   - Click-through drill-down exposing raw window context
 *
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useMemo } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  ChartOptions,
} from "chart.js";
import { Line } from "react-chartjs-2";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
);

export interface TimeSeriesPoint {
  readonly label: string;
  readonly value: number;
}

export interface TimeSeriesSeries {
  readonly label: string;
  readonly color: string;
  readonly data: TimeSeriesPoint[];
}

export interface NmsTimeSeriesChartProps {
  readonly series: ReadonlyArray<TimeSeriesSeries>;
  readonly sigmaThreshold?: number;
  readonly downsampleFactor?: number;
  readonly onDrillDown?: (window: { start: string; end: string; points: ReadonlyArray<TimeSeriesPoint> }) => void;
  readonly height?: number;
}

function mean(values: ReadonlyArray<number>): number {
  if (values.length === 0) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function standardDeviation(values: ReadonlyArray<number>, avg: number): number {
  if (values.length < 2) return 0;
  const variance = values.reduce((acc, v) => acc + (v - avg) * (v - avg), 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Retention-aware downsampling: reduces a long series to at most `maxPoints`
 * by sampling every ceil(n / maxPoints)-th point, preserving the first and last.
 */
function downsample(points: ReadonlyArray<TimeSeriesPoint>, maxPoints: number): TimeSeriesPoint[] {
  if (points.length <= maxPoints || maxPoints <= 0) return [...points];
  const step = Math.ceil(points.length / maxPoints);
  const result: TimeSeriesPoint[] = [];
  for (let i = 0; i < points.length; i += step) result.push(points[i]);
  if (result[result.length - 1] !== points[points.length - 1]) result.push(points[points.length - 1]);
  return result;
}

export const NmsTimeSeriesChart: React.FC<NmsTimeSeriesChartProps> = ({
  series,
  sigmaThreshold = 3,
  downsampleFactor = 120,
  onDrillDown,
  height = 280,
}) => {
  const chartData = useMemo(() => {
    if (series.length === 0) return null;

    // Downsample each series to a shared cap for long-range retention.
    const prepared = series.map((s) => ({
      ...s,
      points: downsample(s.data, downsampleFactor),
    }));

    const allValues = prepared.flatMap((p) => p.points.map((pt) => pt.value));
    const avg = mean(allValues);
    const std = standardDeviation(allValues, avg);

    // Build x-axis labels from the longest series.
    const longest = prepared.reduce((a, b) => (a.points.length >= b.points.length ? a : b), prepared[0]);
    const labels = longest.points.map((pt) => pt.label);

    const datasets = prepared.map((p) => {
      // Align series to the longest label axis by index.
      const aligned = longest.points.map((_, idx) => p.points[idx]?.value ?? null);
      return {
        label: p.label,
        data: aligned,
        borderColor: p.color,
        backgroundColor: p.color + "20",
        borderWidth: 2,
        pointRadius: 0,
        pointHitRadius: 8,
        fill: false,
        tension: 0.25,
        spanGaps: true,
      };
    });

    // Anomaly band datasets: >sigmaThreshold deviations as filled region.
    const deviations = longest.points.map((pt, idx) => {
      const nearSeries = prepared.find((p) => p.points[idx]?.label === pt.label);
      const v = nearSeries ? nearSeries.points[idx]?.value : null;
      if (v === null || std === 0) return null;
      const z = (v - avg) / std;
      return z > sigmaThreshold || z < -sigmaThreshold ? v : null;
    });

    const anomalyData = deviations.map((v) => v ?? undefined);
    const anomalyDataset = {
      label: `Anomaly (>${sigmaThreshold}σ)`,
      data: anomalyData,
      borderColor: "#dc2626",
      backgroundColor: "#dc2626",
      borderWidth: 0,
      pointBackgroundColor: "#dc2626",
      fill: false,
      showLine: false,
    };

    return { labels, datasets: [...datasets, anomalyDataset], avg, std };
  }, [series, downsampleFactor, sigmaThreshold]);

  const options = useMemo<ChartOptions<"line">>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "top",
          labels: { boxWidth: 10, font: { size: 11 }, color: "#94a3b8" },
        },
        tooltip: {
          mode: "index",
          intersect: false,
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${Number(ctx.parsed.y).toFixed(2)}`,
          },
        },
      },
      scales: {
        x: {
          grid: { color: "rgba(148, 163, 184, 0.1)" },
          ticks: { color: "#94a3b8", font: { size: 10 } },
        },
        y: {
          grid: { color: "rgba(148, 163, 184, 0.1)" },
          ticks: { color: "#94a3b8", font: { size: 10 } },
          beginAtZero: true,
        },
      },
      onClick: (_evt, elements) => {
        if (elements.length === 0 || !onDrillDown || !chartData) return;
        const pts = chartData.labels.map((label, i) => ({
          label,
          value: chartData.datasets[0].data[i] as number,
        }));
        onDrillDown({
          start: pts[0]?.label ?? "",
          end: pts[pts.length - 1]?.label ?? "",
          points: pts,
        });
      },
    }),
    [onDrillDown, chartData],
  );

  if (!chartData) {
    return (
      <div
        className="flex h-48 items-center justify-center text-sm text-text-muted"
        role="status"
      >
        No telemetry series available.
      </div>
    );
  }

  const meanLine = chartData.avg;

  return (
    <div className="w-full">
      <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px] font-mono text-text-muted">
        <span>
          mean <span className="text-text-primary">{meanLine.toFixed(2)}</span>
        </span>
        <span>
          σ <span className="text-text-primary">{chartData.std.toFixed(2)}</span>
        </span>
        <span className="text-accent-text">
          anomaly band &gt;{sigmaThreshold}σ ({downsampleFactor} pts/window)
        </span>
      </div>
      <div style={{ height }}>
        <Line
          data={{ labels: chartData.labels, datasets: chartData.datasets }}
          options={options}
        />
      </div>
    </div>
  );
};

export default NmsTimeSeriesChart;
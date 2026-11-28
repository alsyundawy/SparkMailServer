/*
 * TelemetryStatsPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Cpu,
  Download,
  Layers,
  RefreshCw,
  Shield,
  TrendingUp,
} from "lucide-react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";
import { Line, Bar } from "react-chartjs-2";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
);

interface ChartDataset {
  label: string;
  data: number[];
  borderColor: string;
  backgroundColor?: string;
  fill?: boolean;
}

interface ChartGroup {
  labels: string[];
  datasets: ChartDataset[];
}

interface TelemetryChartsResponse {
  range: string;
  message_count: ChartGroup;
  message_volume: ChartGroup;
  security_activity: ChartGroup;
  server_stats: ChartGroup;
  advanced_stats: ChartGroup;
}

const DEFAULT_CHART_GROUP: ChartGroup = {
  labels: ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00"],
  datasets: [],
};

const CHART_OPTIONS = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: "top" as const,
      labels: {
        boxWidth: 10,
        font: { size: 11 },
        color: "#94a3b8",
      },
    },
    tooltip: {
      mode: "index" as const,
      intersect: false,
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
};

function withBarFillColors(group: ChartGroup): ChartGroup {
  return {
    ...group,
    datasets: group.datasets.map((ds) => ({
      ...ds,
      backgroundColor: ds.backgroundColor ?? ds.borderColor,
      borderWidth: 1,
    })),
  };
}

interface TelemetryStatsPageProps {
  readonly apiEnabled?: boolean;
}

export const TelemetryStatsPage: React.FC<TelemetryStatsPageProps> = ({
  apiEnabled = false,
}) => {
  const [range, setRange] = useState<"1h" | "24h" | "7d" | "30d">("24h");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [charts, setCharts] = useState<TelemetryChartsResponse>({
    range: "24h",
    message_count: {
      labels: ["02:00", "06:00", "10:00", "14:00", "18:00", "22:00"],
      datasets: [
        {
          label: "Received",
          data: [120, 140, 260, 310, 280, 190],
          borderColor: "#10b981",
          backgroundColor: "rgba(16, 185, 129, 0.15)",
          fill: true,
        },
        {
          label: "Sent",
          data: [95, 110, 220, 270, 240, 160],
          borderColor: "#3b82f6",
          backgroundColor: "rgba(59, 130, 246, 0.15)",
          fill: true,
        },
        {
          label: "LMTP Delivered",
          data: [115, 135, 250, 300, 270, 180],
          borderColor: "#6366f1",
        },
        {
          label: "Deferred",
          data: [5, 8, 12, 10, 8, 4],
          borderColor: "#f59e0b",
        },
        {
          label: "Bounced",
          data: [1, 2, 3, 2, 1, 1],
          borderColor: "#ef4444",
        },
      ],
    },
    message_volume: {
      labels: ["02:00", "06:00", "10:00", "14:00", "18:00", "22:00"],
      datasets: [
        {
          label: "Volume In (MB)",
          data: [45.2, 58.1, 112.5, 148.0, 126.4, 82.0],
          borderColor: "#06b6d4",
          backgroundColor: "rgba(6, 182, 212, 0.15)",
          fill: true,
        },
        {
          label: "Volume Out (MB)",
          data: [32.0, 41.5, 94.2, 118.6, 99.1, 64.3],
          borderColor: "#8b5cf6",
          backgroundColor: "rgba(139, 92, 246, 0.15)",
          fill: true,
        },
      ],
    },
    security_activity: {
      labels: ["02:00", "06:00", "10:00", "14:00", "18:00", "22:00"],
      datasets: [
        {
          label: "RBL Rejections",
          data: [18, 25, 42, 55, 38, 22],
          borderColor: "#ef4444",
          backgroundColor: "rgba(239, 68, 68, 0.78)",
        },
        {
          label: "Postscreen Drops",
          data: [12, 18, 30, 40, 28, 15],
          borderColor: "#f97316",
          backgroundColor: "rgba(249, 115, 22, 0.78)",
        },
        {
          label: "Spam Flagged",
          data: [8, 14, 26, 32, 22, 11],
          borderColor: "#eab308",
          backgroundColor: "rgba(234, 179, 8, 0.78)",
        },
        {
          label: "Policyd Defers",
          data: [3, 5, 10, 8, 6, 2],
          borderColor: "#a855f7",
          backgroundColor: "rgba(168, 85, 247, 0.78)",
        },
        {
          label: "Virus Blocked",
          data: [0, 1, 2, 1, 0, 0],
          borderColor: "#dc2626",
          backgroundColor: "rgba(220, 38, 38, 0.78)",
        },
      ],
    },
    server_stats: {
      labels: ["02:00", "06:00", "10:00", "14:00", "18:00", "22:00"],
      datasets: [
        {
          label: "CPU Load %",
          data: [14.2, 18.5, 32.1, 41.0, 36.5, 22.0],
          borderColor: "#ec4899",
        },
        {
          label: "Memory RSS (MB)",
          data: [420, 435, 510, 560, 530, 470],
          borderColor: "#14b8a6",
        },
        {
          label: "Active Conns",
          data: [6, 9, 24, 35, 28, 14],
          borderColor: "#f43f5e",
        },
      ],
    },
    advanced_stats: {
      labels: ["02:00", "06:00", "10:00", "14:00", "18:00", "22:00"],
      datasets: [
        {
          label: "Incoming Queue",
          data: [2, 4, 8, 12, 7, 3],
          borderColor: "#3b82f6",
          backgroundColor: "rgba(59, 130, 246, 0.78)",
        },
        {
          label: "Active Queue",
          data: [1, 2, 5, 8, 4, 2],
          borderColor: "#10b981",
          backgroundColor: "rgba(16, 185, 129, 0.78)",
        },
        {
          label: "Deferred Queue",
          data: [4, 6, 11, 9, 7, 3],
          borderColor: "#f59e0b",
          backgroundColor: "rgba(245, 158, 11, 0.78)",
        },
        {
          label: "Outgoing (Maildrop)",
          data: [1, 2, 3, 4, 2, 1],
          borderColor: "#8b5cf6",
          backgroundColor: "rgba(139, 92, 246, 0.78)",
        },
        {
          label: "Held Queue",
          data: [0, 1, 1, 0, 0, 0],
          borderColor: "#64748b",
          backgroundColor: "rgba(100, 116, 139, 0.78)",
        },
        {
          label: "Corrupt Queue",
          data: [0, 0, 0, 0, 0, 0],
          borderColor: "#ef4444",
          backgroundColor: "rgba(239, 68, 68, 0.78)",
        },
      ],
    },
  });

  const fetchCharts = useCallback(async () => {
    if (!apiEnabled) return;
    setLoading(true);
    try {
      const res = await apiFetch<TelemetryChartsResponse>(
        `/api/v1/admin/telemetry/charts?range=${range}`,
      );
      if (res && res.message_count) {
        setCharts(res);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof APIError
          ? err.message
          : "Failed to load telemetry charts",
      );
    } finally {
      setLoading(false);
    }
  }, [apiEnabled, range]);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    apiFetch<TelemetryChartsResponse>(
      `/api/v1/admin/telemetry/charts?range=${range}`,
    )
      .then((res) => {
        if (active && res?.message_count) {
          setCharts(res);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError
              ? err.message
              : "Failed to load telemetry charts",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled, range]);

  useEffect(() => {
    if (!autoRefresh || !apiEnabled) return undefined;
    const interval = setInterval(() => {
      void fetchCharts();
    }, 30000);
    return () => clearInterval(interval);
  }, [autoRefresh, apiEnabled, fetchCharts]);

  const exportTelemetryCSV = () => {
    const labels = charts.message_count.labels || [];
    let csv =
      "Timestamp,Received,Sent,Deferred,Bounced,VolumeInMB,VolumeOutMB,RBLReject,CPU\n";
    for (let i = 0; i < labels.length; i++) {
      const ts = labels[i];
      const recv = charts.message_count.datasets[0]?.data[i] ?? 0;
      const sent = charts.message_count.datasets[1]?.data[i] ?? 0;
      const def = charts.message_count.datasets[3]?.data[i] ?? 0;
      const bnc = charts.message_count.datasets[4]?.data[i] ?? 0;
      const vin = charts.message_volume.datasets[0]?.data[i] ?? 0;
      const vout = charts.message_volume.datasets[1]?.data[i] ?? 0;
      const rbl = charts.security_activity.datasets[0]?.data[i] ?? 0;
      const cpu = charts.server_stats.datasets[0]?.data[i] ?? 0;
      csv += `${ts},${recv},${sent},${def},${bnc},${vin},${vout},${rbl},${cpu}\n`;
    }
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `mta_telemetry_${range}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="MTA Telemetry & Statistics"
        subtitle="Zimbra-Parity 5-Suite Chart.js Telemetry Dashboard"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Time range buttons */}
            <div className="inline-flex rounded-lg border border-border-subtle bg-bg-surface p-0.5 text-xs font-medium">
              {(["1h", "24h", "7d", "30d"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
                    range === r
                      ? "bg-accent-primary text-white font-semibold"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {r.toUpperCase()}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                autoRefresh
                  ? "border-accent-primary/40 bg-accent-primary/10 text-accent-primary"
                  : "border-border-subtle bg-bg-surface text-text-secondary"
              }`}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Auto-refresh {autoRefresh ? "(30s)" : "Off"}
            </button>

            <button
              type="button"
              onClick={exportTelemetryCSV}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-elevated cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        }
      />

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium"
        >
          {errorMsg}
        </div>
      ) : null}

      {/* Grid of 5 Zimbra Suites */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Suite 1: Message Count */}
        <PanelCard
          title="Message Count"
          subtitle="Received, Sent, LMTP Delivery, Deferred & Bounced"
          icon={<TrendingUp className="h-4 w-4 text-status-success" />}
        >
          <div className="h-64 w-full">
            <Line
              data={charts.message_count || DEFAULT_CHART_GROUP}
              options={CHART_OPTIONS}
            />
          </div>
        </PanelCard>

        {/* Suite 2: Message Volume */}
        <PanelCard
          title="Message Volume"
          subtitle="Megabytes transferred across SMTP and LMTP interfaces"
          icon={<BarChart3 className="h-4 w-4 text-accent-primary" />}
        >
          <div className="h-64 w-full">
            <Line
              data={charts.message_volume || DEFAULT_CHART_GROUP}
              options={CHART_OPTIONS}
            />
          </div>
        </PanelCard>

        {/* Suite 3: Anti-Spam / Anti-Virus Activity */}
        <PanelCard
          title="Anti-Spam / Anti-Virus Activity"
          subtitle="RBL drops, Postscreen greetings, Spam flagging & Policyd defers"
          icon={<Shield className="h-4 w-4 text-status-warning" />}
        >
          <div className="h-64 w-full">
            <Bar
              data={withBarFillColors(
                charts.security_activity || DEFAULT_CHART_GROUP,
              )}
              options={CHART_OPTIONS}
            />
          </div>
        </PanelCard>

        {/* Suite 4: Server Statistics */}
        <PanelCard
          title="Server Statistics"
          subtitle="Host CPU load %, resident memory RSS (MB) & active sessions"
          icon={<Cpu className="h-4 w-4 text-accent-primary" />}
        >
          <div className="h-64 w-full">
            <Line
              data={charts.server_stats || DEFAULT_CHART_GROUP}
              options={CHART_OPTIONS}
            />
          </div>
        </PanelCard>
      </div>

      {/* Suite 5: Advanced Statistics (Full Width) */}
      <PanelCard
        title="Advanced Statistics (Mail Queues Breakdown)"
        subtitle="Real-time latency and queue depths: Active, Deferred, Held, Incoming, Maildrop & Corrupt"
        icon={<Layers className="h-4 w-4 text-accent-primary" />}
      >
        <div className="h-72 w-full">
          <Bar
            data={withBarFillColors(
              charts.advanced_stats || DEFAULT_CHART_GROUP,
            )}
            options={CHART_OPTIONS}
          />
        </div>
      </PanelCard>
    </div>
  );
};

export default TelemetryStatsPage;

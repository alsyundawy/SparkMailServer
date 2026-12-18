/*
 * AdminOverviewPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, RefreshCw, RotateCw } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import type { OverviewMetrics, ServiceStatusItem } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { safeFixed } from "../../lib/format";
import { MetricCard } from "../../components/ui/MetricCard";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { TelemetryAreaChart } from "../../components/charts/TelemetryAreaChart";
import { TelemetryOverviewSection } from "../../components/charts/TelemetryOverviewSection";

const DEFAULT_SERVICES: ReadonlyArray<ServiceStatusItem> = [
  {
    unit: "sparkmail-mta",
    display_name: "SparkMail Postfix MTA",
    active_state: "active",
    sub_state: "running",
    version: "3.11.8",
    port: "25/465/587",
    memory_bytes: 67108864,
  },
  {
    unit: "sparkmail-store",
    display_name: "SparkMail Dovecot Store",
    active_state: "active",
    sub_state: "running",
    version: "2.4.5",
    port: "993/4190",
    memory_bytes: 50331648,
  },
  {
    unit: "sparkmail-antispam",
    display_name: "SparkMail Rspamd Antispam",
    active_state: "active",
    sub_state: "running",
    version: "4.3.1",
    port: "11332",
    memory_bytes: 134217728,
  },
  {
    unit: "sparkmail-antivirus",
    display_name: "SparkMail ClamAV Scanner",
    active_state: "active",
    sub_state: "running",
    version: "1.5.5",
    port: "3310",
    memory_bytes: 805306368,
  },
  {
    unit: "sparkmail-amavis",
    display_name: "SparkMail Amavisd-New Filter",
    active_state: "active",
    sub_state: "running",
    version: "2.15.0",
    port: "10024/10027",
    memory_bytes: 94371840,
  },
  {
    unit: "sparkmail-policyd",
    display_name: "SparkMail Unified Policyd",
    active_state: "active",
    sub_state: "running",
    version: "3.2.0",
    port: "127.0.0.1:10031",
    memory_bytes: 25165824,
  },
  {
    unit: "sparkmail-dnscache",
    display_name: "SparkMail Unbound DNSCache",
    active_state: "active",
    sub_state: "running",
    version: "1.26.2",
    port: "127.0.0.1:53",
    memory_bytes: 41943040,
  },
  {
    unit: "sparkmail-proxy",
    display_name: "SparkMail Nginx + Coraza WAF",
    active_state: "active",
    sub_state: "running",
    version: "3.8.1",
    port: "80/443/19443",
    memory_bytes: 33554432,
  },
];

const CPU_HISTORY = [
  { label: "-5m", value: 14 },
  { label: "-4m", value: 19 },
  { label: "-3m", value: 12 },
  { label: "-2m", value: 24 },
  { label: "-1m", value: 16 },
  { label: "Now", value: 15 },
];

interface AdminOverviewPageProps extends WorkspaceRouteProps {
  readonly metrics?: OverviewMetrics | null;
  readonly rblListedProvider?: string | null;
}

export const AdminOverviewPage: React.FC<AdminOverviewPageProps> = ({
  apiEnabled = false,
  metrics = null,
  rblListedProvider = null,
}) => {
  const { t } = useTranslation();
  const [busyUnit, setBusyUnit] = useState<string | null>(null);
  const [svcNotice, setSvcNotice] = useState<string | null>(null);
  const [svcError, setSvcError] = useState<string | null>(null);

  const effectiveListed =
    rblListedProvider ?? metrics?.rbl_listed_provider ?? null;
  const rblStatus = metrics?.rbl_status;

  const triggerServiceAction = async (
    unit: string,
    action: "reload" | "restart",
  ) => {
    setSvcError(null);
    setSvcNotice(null);
    if (!apiEnabled) {
      setSvcNotice(`Simulated ${action} executed for ${unit} cleanly.`);
      return;
    }
    setBusyUnit(`${unit}:${action}`);
    try {
      await apiFetch(`/api/v1/admin/services/${encodeURIComponent(unit)}`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      setSvcNotice(
        `Dispatched ${action} to ${unit} via sparkmail-agent & recorded audit log.`,
      );
    } catch (err) {
      setSvcError(
        err instanceof APIError ? err.message : `Failed to ${action} ${unit}`,
      );
    } finally {
      setBusyUnit(null);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.overview")}
        subtitle={t("admin.service_health_subtitle")}
      />

      {effectiveListed ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-danger/40 bg-status-danger/10 px-4 py-3 text-xs text-status-danger font-medium">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{t("admin.rbl_listed", { provider: effectiveListed })}</span>
          </div>
          {rblStatus && (
            <span className="font-mono text-[11px] opacity-85">
              {rblStatus.server_ip} · {rblStatus.last_checked}
            </span>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-success/35 bg-status-success/10 px-4 py-3 text-xs text-status-success font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{t("admin.rbl_clean")}</span>
          </div>
          {rblStatus && (
            <span className="font-mono text-[11px] opacity-85">
              {rblStatus.server_ip} · {rblStatus.last_checked}
            </span>
          )}
        </div>
      )}

      {svcError ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium"
        >
          {svcError}
        </div>
      ) : null}
      {svcNotice ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {svcNotice}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <MetricCard
          label={t("admin.kpi_domains")}
          value={metrics?.domains_total ?? 4}
        />
        <MetricCard
          label={t("admin.kpi_accounts")}
          value={metrics?.accounts_total ?? 42}
        />
        <MetricCard
          label={t("admin.kpi_queue")}
          value={metrics?.queue_depth ?? 0}
          tone="success"
        />
        <MetricCard
          label={t("admin.kpi_quarantine")}
          value={metrics?.quarantined_count ?? 3}
          tone="warning"
        />
        <MetricCard
          label={t("admin.kpi_spam_24h")}
          value={metrics?.spam_blocked_24h ?? 184}
        />
        <MetricCard
          label={t("admin.kpi_waf_bans")}
          value={metrics?.crowdsec_active_bans ?? 12}
          tone="danger"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <PanelCard
          title={t("admin.service_health_title")}
          subtitle={`CPU ${safeFixed(metrics?.cpu_percent ?? 14.8, 1)}%`}
          className="lg:col-span-2"
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(metrics?.services && metrics.services.length > 0
              ? metrics.services
              : DEFAULT_SERVICES
            ).map((svc) => (
              <div
                key={svc.unit}
                className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-text-primary truncate">
                    {svc.display_name}
                  </p>
                  <p className="text-[11px] font-mono text-text-muted truncate">
                    {[
                      svc.version ? `v${svc.version}` : svc.unit,
                      svc.port ? `:${svc.port}` : svc.sub_state,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <StatusBadge
                    label={svc.active_state}
                    tone={svc.active_state === "active" ? "ok" : "warn"}
                  />
                  <button
                    type="button"
                    disabled={busyUnit !== null}
                    onClick={() =>
                      void triggerServiceAction(svc.unit, "reload")
                    }
                    title={`Reload ${svc.unit}`}
                    aria-label={`Reload ${svc.display_name}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-border-subtle bg-bg-surface text-text-secondary hover:text-text-primary hover:border-accent-primary/50 disabled:opacity-40"
                  >
                    <RefreshCw className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={busyUnit !== null}
                    onClick={() =>
                      void triggerServiceAction(svc.unit, "restart")
                    }
                    title={`Restart ${svc.unit}`}
                    aria-label={`Restart ${svc.display_name}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-border-subtle bg-bg-surface text-text-secondary hover:text-status-warning hover:border-status-warning/50 disabled:opacity-40"
                  >
                    <RotateCw className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </PanelCard>

        <PanelCard
          title="CPU & MTA Telemetry"
          subtitle="Live rolling host load"
          className="flex flex-col"
        >
          <TelemetryAreaChart points={CPU_HISTORY} />
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border-subtle pt-3 text-xs">
            <div className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2">
              <div className="text-[11px] uppercase text-text-muted">
                Memory
              </div>
              <div className="mt-0.5 font-mono font-semibold tabular-nums text-text-primary">
                {metrics?.ram_used_mb ?? 1024} / {metrics?.ram_total_mb ?? 8192}{" "}
                MB
              </div>
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2">
              <div className="text-[11px] uppercase text-text-muted">
                Active Sessions
              </div>
              <div className="mt-0.5 font-mono font-semibold tabular-nums text-text-primary">
                {metrics?.active_sessions ?? 1}
              </div>
            </div>
          </div>
        </PanelCard>

        <TelemetryOverviewSection />
      </div>
    </div>
  );
};

export default AdminOverviewPage;

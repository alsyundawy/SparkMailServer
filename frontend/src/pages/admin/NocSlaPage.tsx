import React, { useCallback, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Globe,
  Network,
  Play,
  Radar,
  RefreshCw,
  RotateCw,
  Server,
  Shield,
  Wrench,
} from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import { APIError, apiFetch } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { MetricCard } from "../../components/ui/MetricCard";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import type {
  MailDomainItem,
  NocIncidentItem,
  NocProbeItem,
  NocServiceDaemonItem,
  NocSlaSummary,
  NocSlaTargetItem,
} from "../../types";

type NocSubTab = "sla" | "diagnostics" | "daemons" | "incidents";
type DiagToolKind =
  | "dns"
  | "mail_auth"
  | "smtp_starttls"
  | "tls"
  | "port"
  | "ping"
  | "traceroute"
  | "rbl";

const DEFAULT_SERVICE_UNIT = "sparkmail-mta";

function formatDiagScalar(value: unknown, fallback = "—"): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }
  if (value == null) return fallback;
  return JSON.stringify(value) ?? fallback;
}

const SUBTABS: ReadonlyArray<{
  readonly id: NocSubTab;
  readonly labelKey: string;
  readonly fallback: string;
  readonly icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "sla", labelKey: "noc.tab_sla", fallback: "SLA & Error Budget", icon: Radar },
  { id: "diagnostics", labelKey: "noc.tab_tools", fallback: "NOC Diagnostic Toolkit", icon: Wrench },
  { id: "daemons", labelKey: "noc.tab_daemons", fallback: "13 Daemons & Latency", icon: Server },
  { id: "incidents", labelKey: "noc.tab_incidents", fallback: "Incidents & MTTR", icon: AlertTriangle },
];

const PREVIEW_SUMMARY: NocSlaSummary = {
  target_slo_pct: 99.96,
  availability_24h_pct: 100.0,
  availability_7d_pct: 99.99,
  availability_30d_pct: 99.98,
  probes_24h: 1680,
  avg_latency_ms: 8.4,
  active_daemons: 13,
  total_daemons: 13,
  open_incidents: 0,
  resolved_incidents_30d: 1,
  mttr_minutes: 3.5,
  error_budget_total_min: 17.28,
  error_budget_consumed_min: 3.5,
  error_budget_remaining_min: 13.78,
  error_budget_remaining_pct: 79.7,
  computed_at: "2026-11-29T02:00:00Z",
};

const PREVIEW_TARGETS: ReadonlyArray<NocSlaTargetItem> = [
  { id: "sla-1", service_name: DEFAULT_SERVICE_UNIT, display_name: "SparkMail Postfix MTA", check_kind: "tcp", target_endpoint: "127.0.0.1:25", target_slo_pct: 99.95, latency_budget_ms: 250, enabled: true, uptime_24h_pct: 100.0, uptime_30d_pct: 99.99, probes_30d: 43200, avg_latency_ms: 6.2, live_state: "active" },
  { id: "sla-2", service_name: "sparkmail-store", display_name: "SparkMail Dovecot IMAP", check_kind: "tcp", target_endpoint: "127.0.0.1:143", target_slo_pct: 99.95, latency_budget_ms: 150, enabled: true, uptime_24h_pct: 100.0, uptime_30d_pct: 99.98, probes_30d: 43200, avg_latency_ms: 4.1, live_state: "active" },
  { id: "sla-3", service_name: "sparkmail-web", display_name: "SparkMail Web & JMAP", check_kind: "tcp", target_endpoint: "127.0.0.1:19440", target_slo_pct: 99.99, latency_budget_ms: 120, enabled: true, uptime_24h_pct: 100.0, uptime_30d_pct: 100.0, probes_30d: 43200, avg_latency_ms: 2.8, live_state: "active" },
  { id: "sla-4", service_name: "sparkmail-dnscache", display_name: "SparkMail Unbound DNSCache", check_kind: "tcp", target_endpoint: "127.0.0.1:53", target_slo_pct: 99.99, latency_budget_ms: 50, enabled: true, uptime_24h_pct: 100.0, uptime_30d_pct: 99.99, probes_30d: 43200, avg_latency_ms: 1.9, live_state: "active" },
];

const PREVIEW_DAEMONS: ReadonlyArray<NocServiceDaemonItem> = [
  { unit: DEFAULT_SERVICE_UNIT, display_name: "SparkMail Postfix MTA", active_state: "active", sub_state: "running", main_pid: 1201, memory_bytes: 96 * 1024 * 1024 },
  { unit: "sparkmail-store", display_name: "SparkMail Dovecot Store", active_state: "active", sub_state: "running", main_pid: 1202, memory_bytes: 142 * 1024 * 1024 },
  { unit: "sparkmail-antispam", display_name: "SparkMail Rspamd Antispam", active_state: "active", sub_state: "running", main_pid: 1203, memory_bytes: 210 * 1024 * 1024 },
  { unit: "sparkmail-dnscache", display_name: "SparkMail Unbound DNSCache", active_state: "active", sub_state: "running", main_pid: 1204, memory_bytes: 48 * 1024 * 1024 },
  { unit: "sparkmail-proxy", display_name: "SparkMail Nginx Coraza WAF", active_state: "active", sub_state: "running", main_pid: 1205, memory_bytes: 72 * 1024 * 1024 },
];

const PREVIEW_INCIDENTS: ReadonlyArray<NocIncidentItem> = [
  {
    id: "inc-demo-1",
    service_name: "sparkmail-antispam",
    title: "Rspamd bayes worker reload spike",
    severity: "warning",
    status: "resolved",
    root_cause: "Upstream RBL map refresh contention",
    resolution_note: "Pinned local Unbound forwarder and flushed cache",
    started_at: "2026-11-28T03:10:00Z",
    resolved_at: "2026-11-28T03:13:30Z",
    duration_min: 3.5,
    created_by: "postmaster@sparkmail.local",
  },
];

function toneForState(state: string): "ok" | "warn" | "error" {
  const s = state.toLowerCase();
  if (s === "active" || s === "healthy" || s === "resolved") return "ok";
  if (s === "reloading" || s === "warning" || s === "acknowledged" || s === "maintenance") return "warn";
  return "error";
}

function getBudgetTone(remainingPct: number): "success" | "warning" | "danger" {
  if (remainingPct >= 50) return "success";
  if (remainingPct >= 20) return "warning";
  return "danger";
}

function getBudgetBarClass(remainingPct: number): string {
  if (remainingPct >= 50) return "bg-status-success";
  if (remainingPct >= 20) return "bg-status-warning";
  return "bg-status-danger";
}

function getScoreBadgeTone(score: number): "ok" | "warn" | "error" {
  if (score >= 80) return "ok";
  if (score >= 50) return "warn";
  return "error";
}

function defaultPortForTool(tool: DiagToolKind): number {
  switch (tool) {
    case "smtp_starttls":
    case "port":
      return 25;
    case "tls":
    case "ping":
      return 443;
    default:
      return 0;
  }
}

export const NocSlaPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
  account,
}) => {
  const { t } = useTranslation();
  const isGlobalAdmin = account?.role === "global_admin";
  const canMutate = isGlobalAdmin || account?.role === "domain_admin";

  const [subTab, setSubTab] = useState<NocSubTab>("sla");
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<NocSlaSummary>(PREVIEW_SUMMARY);
  const [targets, setTargets] = useState<ReadonlyArray<NocSlaTargetItem>>(PREVIEW_TARGETS);
  const [services, setServices] = useState<ReadonlyArray<NocServiceDaemonItem>>(PREVIEW_DAEMONS);
  const [probes, setProbes] = useState<ReadonlyArray<NocProbeItem>>([]);
  const [incidents, setIncidents] = useState<ReadonlyArray<NocIncidentItem>>(PREVIEW_INCIDENTS);
  const [domains, setDomains] = useState<ReadonlyArray<MailDomainItem>>([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errBanner, setErrBanner] = useState<string | null>(null);

  const [diagTool, setDiagTool] = useState<DiagToolKind>("mail_auth");
  const [diagTarget, setDiagTarget] = useState("sparkmail.warungkopi.my.id");
  const [diagPort, setDiagPort] = useState<number>(25);
  const [diagRecordType, setDiagRecordType] = useState("MX");
  const [diagRunning, setDiagRunning] = useState(false);
  const [diagResult, setDiagResult] = useState<Record<string, unknown> | null>(null);

  const [incService, setIncService] = useState(DEFAULT_SERVICE_UNIT);
  const [incTitle, setIncTitle] = useState("");
  const [incSeverity, setIncSeverity] = useState<"warning" | "major" | "critical" | "maintenance">("warning");
  const [incRootCause, setIncRootCause] = useState("");

  const [editingTargetId, setEditingTargetId] = useState<string | null>(null);
  const [editSloPct, setEditSloPct] = useState(99.95);
  const [editLatencyBudget, setEditLatencyBudget] = useState(250);

  const fetchAllNocPayloads = useCallback(async () => {
    return Promise.all([
      apiFetch<{
        summary: NocSlaSummary;
        targets: NocSlaTargetItem[];
        services: NocServiceDaemonItem[];
      }>("/api/v1/admin/noc/sla"),
      apiFetch<{ probes: NocProbeItem[] }>("/api/v1/admin/noc/probes"),
      apiFetch<{ incidents: NocIncidentItem[] }>("/api/v1/admin/noc/incidents"),
      apiFetch<{ domains: MailDomainItem[] }>("/api/v1/admin/mail-domains"),
    ]);
  }, []);

  const refreshNocData = useCallback(async () => {
    if (!apiEnabled) return;
    setLoading(true);
    setErrBanner(null);
    try {
      const [slaRes, probeRes, incRes, domRes] = await fetchAllNocPayloads();
      if (slaRes.summary) setSummary(slaRes.summary);
      if (Array.isArray(slaRes.targets)) setTargets(slaRes.targets);
      if (Array.isArray(slaRes.services)) setServices(slaRes.services);
      if (Array.isArray(probeRes.probes)) setProbes(probeRes.probes);
      if (Array.isArray(incRes.incidents)) setIncidents(incRes.incidents);
      if (Array.isArray(domRes.domains)) setDomains(domRes.domains);
    } catch (err) {
      setErrBanner(err instanceof APIError ? err.message : "Failed loading NOC telemetry");
    } finally {
      setLoading(false);
    }
  }, [apiEnabled, fetchAllNocPayloads]);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void fetchAllNocPayloads()
      .then(([slaRes, probeRes, incRes, domRes]) => {
        if (!active) return;
        if (slaRes.summary) setSummary(slaRes.summary);
        if (Array.isArray(slaRes.targets)) setTargets(slaRes.targets);
        if (Array.isArray(slaRes.services)) setServices(slaRes.services);
        if (Array.isArray(probeRes.probes)) setProbes(probeRes.probes);
        if (Array.isArray(incRes.incidents)) setIncidents(incRes.incidents);
        if (Array.isArray(domRes.domains)) setDomains(domRes.domains);
      })
      .catch((err) => {
        if (active) {
          setErrBanner(err instanceof APIError ? err.message : "Failed loading NOC telemetry");
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled, fetchAllNocPayloads]);

  const handleProbeNow = async () => {
    setErrBanner(null);
    setStatusBanner(null);
    if (!apiEnabled) {
      setStatusBanner("Simulated live SLA probe completed (13/13 active).");
      return;
    }
    try {
      await apiFetch("/api/v1/admin/noc/probe-now", { method: "POST", body: JSON.stringify({}) });
      await refreshNocData();
      setStatusBanner(t("noc.probe_completed", "Live SLA probe completed and persisted."));
    } catch (err) {
      setErrBanner(err instanceof APIError ? err.message : "Failed executing live SLA probe");
    }
  };

  const handleRunDiagnostic = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setDiagRunning(true);
    setErrBanner(null);
    if (!apiEnabled) {
      setDiagResult({
        tool: diagTool,
        target: diagTarget,
        score: 90,
        status: "preview_ok",
        mx: [`10 mail.${diagTarget}`],
        spf: `v=spf1 mx a:mail.${diagTarget} ~all`,
        dmarc: `v=DMARC1; p=quarantine; rua=mailto:dmarc-rua@${diagTarget}`,
      });
      setDiagRunning(false);
      return;
    }
    try {
      const res = await apiFetch<{ result: Record<string, unknown> }>("/api/v1/admin/tools/network", {
        method: "POST",
        body: JSON.stringify({
          tool: diagTool,
          target: diagTarget.trim(),
          port: diagPort || defaultPortForTool(diagTool),
          record_type: diagRecordType,
        }),
      });
      setDiagResult(res.result ?? {});
    } catch (err) {
      setErrBanner(err instanceof APIError ? err.message : "NOC diagnostic failed");
    } finally {
      setDiagRunning(false);
    }
  };

  const handleSaveSloTarget = async (target: NocSlaTargetItem) => {
    if (!apiEnabled) {
      setTargets((prev) =>
        prev.map((item) =>
          item.id === target.id
            ? { ...item, target_slo_pct: editSloPct, latency_budget_ms: editLatencyBudget }
            : item,
        ),
      );
      setEditingTargetId(null);
      return;
    }
    try {
      await apiFetch(`/api/v1/admin/noc/sla/targets/${target.id}`, {
        method: "PUT",
        body: JSON.stringify({
          target_slo_pct: Number(editSloPct),
          latency_budget_ms: Number(editLatencyBudget),
          enabled: target.enabled,
        }),
      });
      setEditingTargetId(null);
      await refreshNocData();
      setStatusBanner(`Updated SLO policy for ${target.service_name}.`);
    } catch (err) {
      setErrBanner(err instanceof APIError ? err.message : "Failed updating SLO target");
    }
  };

  const handleCreateIncident = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!incTitle.trim()) return;
    setErrBanner(null);
    const nextStatus = incSeverity === "maintenance" ? "maintenance" : "open";
    if (!apiEnabled) {
      setIncidents((prev) => [
        {
          id: `inc-${Date.now()}`,
          service_name: incService,
          title: incTitle.trim(),
          severity: incSeverity,
          status: nextStatus,
          root_cause: incRootCause.trim(),
          resolution_note: "",
          started_at: new Date().toISOString(),
          resolved_at: "",
          duration_min: 0,
          created_by: account?.email ?? "admin",
        },
        ...prev,
      ]);
      setIncTitle("");
      setIncRootCause("");
      return;
    }
    try {
      await apiFetch("/api/v1/admin/noc/incidents", {
        method: "POST",
        body: JSON.stringify({
          service_name: incService,
          title: incTitle.trim(),
          severity: incSeverity,
          status: nextStatus,
          root_cause: incRootCause.trim(),
        }),
      });
      setIncTitle("");
      setIncRootCause("");
      await refreshNocData();
    } catch (err) {
      setErrBanner(err instanceof APIError ? err.message : "Failed creating incident");
    }
  };

  const handleIncidentState = async (id: string, nextStatus: "acknowledged" | "resolved") => {
    if (!apiEnabled) {
      setIncidents((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                status: nextStatus,
                resolved_at: nextStatus === "resolved" ? new Date().toISOString() : item.resolved_at,
              }
            : item,
        ),
      );
      return;
    }
    try {
      await apiFetch(`/api/v1/admin/noc/incidents/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: nextStatus,
          resolution_note: nextStatus === "resolved" ? "Verified service recovery via NOC console" : "",
        }),
      });
      await refreshNocData();
    } catch (err) {
      setErrBanner(err instanceof APIError ? err.message : "Failed updating incident");
    }
  };

  const handleRestartService = async (unit: string) => {
    if (!apiEnabled) {
      setStatusBanner(`Simulated reload dispatched to ${unit}.`);
      return;
    }
    try {
      await apiFetch(`/api/v1/admin/services/${encodeURIComponent(unit)}`, {
        method: "POST",
        body: JSON.stringify({ action: "restart" }),
      });
      await refreshNocData();
      setStatusBanner(`Dispatched restart for ${unit}.`);
    } catch (err) {
      setErrBanner(err instanceof APIError ? err.message : `Failed restarting ${unit}`);
    }
  };

  const budgetTone = getBudgetTone(summary.error_budget_remaining_pct);
  const barCls = getBudgetBarClass(summary.error_budget_remaining_pct);
  const diagScoreTone =
    typeof diagResult?.score === "number" ? getScoreBadgeTone(diagResult.score) : "info";
  const showPortField =
    diagTool === "port" || diagTool === "tls" || diagTool === "smtp_starttls" || diagTool === "ping";

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("noc.title", "NOC & SLA Command Center")}
        subtitle={t(
          "noc.subtitle",
          "Live 30-day mailplane SLA availability, monthly error budget, MTTR incident tracker, and SSRF-safe network/mail diagnostics.",
        )}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canMutate && (
              <button
                type="button"
                onClick={() => void handleProbeNow()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover transition-colors"
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                {t("noc.probe_now", "Run Live Probe")}
              </button>
            )}
            <button
              type="button"
              onClick={() => void refreshNocData()}
              disabled={loading}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-accent-primary transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              {t("common.refresh", "Refresh")}
            </button>
          </div>
        }
      />

      {errBanner ? (
        <div role="alert" className="rounded-xl border border-status-danger/40 bg-status-danger/10 px-4 py-2.5 text-xs text-status-danger">
          {errBanner}
        </div>
      ) : null}
      {statusBanner ? (
        <div role="status" className="rounded-xl border border-status-success/40 bg-status-success/10 px-4 py-2.5 text-xs text-status-success">
          {statusBanner}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label={t("noc.kpi_availability_30d", "30d SLA Availability")}
          value={`${summary.availability_30d_pct.toFixed(2)}%`}
          hint={`SLO ${summary.target_slo_pct.toFixed(2)}% · 24h ${summary.availability_24h_pct.toFixed(2)}%`}
          tone={summary.availability_30d_pct >= summary.target_slo_pct ? "success" : "danger"}
        />
        <MetricCard
          label={t("noc.kpi_error_budget", "Monthly Error Budget")}
          value={`${summary.error_budget_remaining_min.toFixed(1)} min`}
          hint={`${summary.error_budget_remaining_pct.toFixed(1)}% left (${summary.error_budget_consumed_min.toFixed(1)} / ${summary.error_budget_total_min.toFixed(1)}m)`}
          tone={budgetTone}
        />
        <MetricCard
          label={t("noc.kpi_mttr", "MTTR (30d) & Incidents")}
          value={`${summary.mttr_minutes.toFixed(1)} min`}
          hint={`${summary.open_incidents} open · ${summary.resolved_incidents_30d} resolved`}
          tone={summary.open_incidents > 0 ? "warning" : "success"}
        />
        <MetricCard
          label={t("noc.kpi_daemons", "Daemons & Avg Probe RTT")}
          value={`${summary.active_daemons}/${Math.max(summary.total_daemons, 1)}`}
          hint={`Avg RTT ${summary.avg_latency_ms.toFixed(1)} ms (${summary.probes_24h} checks/24h)`}
          tone={summary.active_daemons === summary.total_daemons ? "success" : "warning"}
        />
      </div>

      <div role="tablist" aria-label={t("noc.title", "NOC & SLA views")} className="flex flex-wrap gap-2 border-b border-border-subtle pb-2">
        {SUBTABS.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-accent-primary text-white shadow-xs"
                  : "border border-border-subtle bg-bg-elevated text-text-secondary hover:text-text-primary"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {t(tab.labelKey, tab.fallback)}
            </button>
          );
        })}
      </div>

      {subTab === "sla" && (
        <div className="space-y-4">
          <PanelCard
            title={t("noc.slo_matrix_title", "Service Level Objectives & Error Budget Breakdown")}
            subtitle={t("noc.slo_matrix_sub", "Rolling 24h / 30d availability measured from sparkmail-worker loopback & daemon probes.")}
            accentTop="blue"
          >
            <div className="mb-4 rounded-lg border border-border-subtle bg-bg-elevated p-3">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-semibold text-text-primary">
                  {t("noc.error_budget_bar", "30-Day Monthly Error Budget Consumption")}
                </span>
                <span className="font-mono text-text-secondary">
                  {summary.error_budget_remaining_min.toFixed(2)} min remaining ({summary.error_budget_remaining_pct.toFixed(1)}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-bg-card border border-border-subtle">
                <div
                  className={`h-full transition-all ${barCls}`}
                  style={{ width: `${Math.min(100, Math.max(0, summary.error_budget_remaining_pct))}%` }}
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-text-muted">
                  <tr>
                    <th className="py-2 pr-3">Service</th>
                    <th className="py-2 pr-3">Endpoint</th>
                    <th className="py-2 pr-3">SLO Target</th>
                    <th className="py-2 pr-3">24h Uptime</th>
                    <th className="py-2 pr-3">30d Uptime</th>
                    <th className="py-2 pr-3">Avg RTT / Budget</th>
                    <th className="py-2 pr-3">State</th>
                    {isGlobalAdmin && <th className="py-2 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {targets.map((tgt) => {
                    const editing = editingTargetId === tgt.id;
                    return (
                      <tr key={tgt.id} className="hover:bg-bg-elevated/40">
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-text-primary">{tgt.display_name}</div>
                          <div className="font-mono text-[11px] text-text-muted">{tgt.service_name}</div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-text-secondary">{tgt.target_endpoint}</td>
                        <td className="py-2.5 pr-3 font-mono">
                          {editing ? (
                            <input
                              type="number"
                              step="0.01"
                              min="50"
                              max="100"
                              value={editSloPct}
                              onChange={(e) => setEditSloPct(Number(e.target.value))}
                              aria-label="Target SLO percentage"
                              className="w-20 rounded border border-border-subtle bg-bg-card px-2 py-1 text-xs font-mono text-text-primary"
                            />
                          ) : (
                            `${tgt.target_slo_pct.toFixed(2)}%`
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono">{tgt.uptime_24h_pct.toFixed(2)}%</td>
                        <td className="py-2.5 pr-3 font-mono font-semibold">{tgt.uptime_30d_pct.toFixed(2)}%</td>
                        <td className="py-2.5 pr-3 font-mono text-text-secondary">
                          {editing ? (
                            <input
                              type="number"
                              min="5"
                              max="30000"
                              value={editLatencyBudget}
                              onChange={(e) => setEditLatencyBudget(Number(e.target.value))}
                              aria-label="Latency budget ms"
                              className="w-20 rounded border border-border-subtle bg-bg-card px-2 py-1 text-xs font-mono text-text-primary"
                            />
                          ) : (
                            `${tgt.avg_latency_ms.toFixed(1)} ms / ${tgt.latency_budget_ms} ms`
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge label={tgt.live_state} tone={toneForState(tgt.live_state)} />
                        </td>
                        {isGlobalAdmin && (
                          <td className="py-2.5 text-right">
                            {editing ? (
                              <div className="inline-flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleSaveSloTarget(tgt)}
                                  className="min-h-[28px] rounded bg-accent-primary px-2.5 py-1 text-[11px] font-semibold text-white"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTargetId(null)}
                                  className="min-h-[28px] rounded border border-border-subtle px-2.5 py-1 text-[11px] text-text-secondary"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTargetId(tgt.id);
                                  setEditSloPct(tgt.target_slo_pct);
                                  setEditLatencyBudget(tgt.latency_budget_ms);
                                }}
                                className="min-h-[28px] rounded-md border border-border-subtle bg-bg-elevated px-2.5 py-1 text-[11px] font-medium text-text-secondary hover:text-text-primary"
                              >
                                Tune SLO
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </PanelCard>

          <PanelCard title={t("noc.recent_probes", "Recent Probe Samples")} subtitle="Latest recorded availability and latency checks">
            {probes.length === 0 ? (
              <p className="text-xs text-text-secondary">
                No probe samples logged yet. Click &ldquo;Run Live Probe&rdquo; above to capture an immediate baseline.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border-subtle text-[11px] uppercase text-text-muted">
                    <tr>
                      <th className="py-1.5 pr-3">Timestamp</th>
                      <th className="py-1.5 pr-3">Service</th>
                      <th className="py-1.5 pr-3">Target</th>
                      <th className="py-1.5 pr-3">Latency</th>
                      <th className="py-1.5 pr-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {probes.slice(0, 30).map((p) => (
                      <tr key={p.id}>
                        <td className="py-1.5 pr-3 font-mono text-[11px] text-text-muted">
                          {new Date(p.checked_at).toLocaleString()}
                        </td>
                        <td className="py-1.5 pr-3 font-semibold text-text-primary">{p.service_name}</td>
                        <td className="py-1.5 pr-3 font-mono text-text-secondary">{p.target}</td>
                        <td className="py-1.5 pr-3 font-mono">{p.latency_ms} ms</td>
                        <td className="py-1.5 pr-3">
                          <StatusBadge
                            label={p.healthy ? p.status_detail || "healthy" : p.status_detail || "down"}
                            tone={p.healthy ? "ok" : "error"}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </PanelCard>
        </div>
      )}

      {subTab === "diagnostics" && (
        <PanelCard
          title={t("noc.tools_title", "NOC Network & Mail Deliverability Toolkit")}
          subtitle={t("noc.tools_sub", "SSRF-guarded live probes against public mail servers: DNS, SPF/DMARC/MTA-STS/BIMI, SMTP STARTTLS, TLS cert chain, Port banner, Ping & Path Matrix.")}
          icon={<Network className="h-4 w-4 text-accent-text" aria-hidden="true" />}
          accentTop="emerald"
        >
          <form onSubmit={(e) => void handleRunDiagnostic(e)} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="md:col-span-3">
                <label htmlFor="noc-tool-select" className="mb-1 block text-xs font-medium text-text-secondary">
                  Diagnostic Probe
                </label>
                <select
                  id="noc-tool-select"
                  value={diagTool}
                  onChange={(e) => {
                    const next = e.target.value as DiagToolKind;
                    setDiagTool(next);
                    const defPort = defaultPortForTool(next);
                    if (defPort > 0) setDiagPort(defPort);
                  }}
                  className="w-full min-h-[36px] rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary"
                >
                  <option value="mail_auth">Mail Auth Audit (MX/SPF/DMARC/MTA-STS/BIMI)</option>
                  <option value="dns">DNS Resolver (A/AAAA/MX/TXT/NS/PTR/SRV/TLSA)</option>
                  <option value="smtp_starttls">SMTP EHLO + STARTTLS Handshake</option>
                  <option value="tls">TLS / SSL Certificate Inspector</option>
                  <option value="port">TCP Port &amp; Service Banner Probe</option>
                  <option value="ping">TCP RTT Reachability (3 Samples)</option>
                  <option value="traceroute">Mail Edge Multi-Port Path &amp; PTR</option>
                  <option value="rbl">DNSBL / RBL IP Reputation Check</option>
                </select>
              </div>
              <div className="md:col-span-5">
                <label htmlFor="noc-target-input" className="mb-1 block text-xs font-medium text-text-secondary">
                  Public Hostname, Mail Domain, or IP
                </label>
                <input
                  id="noc-target-input"
                  type="text"
                  required
                  value={diagTarget}
                  onChange={(e) => setDiagTarget(e.target.value)}
                  placeholder="e.g. gmail.com or mail.yourdomain.com"
                  className="w-full min-h-[36px] rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 font-mono text-xs text-text-primary"
                />
              </div>

              {showPortField && (
                <div className="md:col-span-2">
                  <label htmlFor="noc-port-input" className="mb-1 block text-xs font-medium text-text-secondary">
                    TCP Port
                  </label>
                  <input
                    id="noc-port-input"
                    type="number"
                    min="1"
                    max="65535"
                    value={diagPort}
                    onChange={(e) => setDiagPort(Number(e.target.value))}
                    className="w-full min-h-[36px] rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 font-mono text-xs text-text-primary"
                  />
                </div>
              )}

              {diagTool === "dns" && (
                <div className="md:col-span-2">
                  <label htmlFor="noc-rtype-select" className="mb-1 block text-xs font-medium text-text-secondary">
                    DNS Record Type
                  </label>
                  <select
                    id="noc-rtype-select"
                    value={diagRecordType}
                    onChange={(e) => setDiagRecordType(e.target.value)}
                    className="w-full min-h-[36px] rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 font-mono text-xs text-text-primary"
                  >
                    {["ANY", "MX", "TXT", "A", "AAAA", "NS", "CNAME", "PTR", "SRV", "TLSA"].map((rt) => (
                      <option key={rt} value={rt}>{rt}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={diagRunning || !canMutate}
                  className="w-full inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-accent-primary px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {diagRunning ? "Probing..." : "Execute Probe"}
                </button>
              </div>
            </div>

            {domains.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
                <span>Quick Fill Hosted Domain:</span>
                {domains.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDiagTarget(d.domain_name)}
                    className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-border-subtle bg-bg-elevated px-2 py-0.5 font-mono text-text-secondary hover:border-accent-primary hover:text-text-primary"
                  >
                    <Globe className="h-3 w-3" aria-hidden="true" />
                    {d.domain_name}
                  </button>
                ))}
              </div>
            )}
          </form>

          {diagResult && (
            <div className="mt-4 space-y-3 rounded-xl border border-border-subtle bg-bg-elevated p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-text-primary">
                  <Shield className="h-4 w-4 text-accent-text" aria-hidden="true" />
                  <span>Probe Result: {formatDiagScalar(diagResult.tool, diagTool)}</span>
                  <span className="font-mono text-text-secondary">
                    {formatDiagScalar(diagResult.target ?? diagResult.domain, diagTarget)}
                  </span>
                </div>
                {typeof diagResult.score === "number" && (
                  <StatusBadge label={`Score ${diagResult.score}/100`} tone={diagScoreTone} />
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                {Object.entries(diagResult).map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-border-subtle bg-bg-card p-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">{k}</div>
                    <div className="mt-1 font-mono text-[11px] text-text-primary break-all">
                      {formatDiagScalar(v, "—")}
                    </div>
                  </div>
                ))}
              </div>

              <details className="text-xs">
                <summary className="cursor-pointer font-semibold text-text-secondary hover:text-text-primary">
                  Raw JSON Output
                </summary>
                <pre className="mt-2 max-h-64 overflow-auto rounded-lg border border-border-subtle bg-bg-card p-3 font-mono text-[11px] text-text-primary">
                  {JSON.stringify(diagResult, null, 2)}
                </pre>
              </details>
            </div>
          )}
        </PanelCard>
      )}

      {subTab === "daemons" && (
        <PanelCard
          title={t("noc.daemons_title", "Mail & Security Daemon Matrix")}
          subtitle={t("noc.daemons_sub", "Live systemd service states, PIDs, resident memory footprint, and controlled restarts.")}
          accentTop="blue"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-subtle text-[11px] uppercase text-text-muted">
                <tr>
                  <th className="py-2 pr-3">Daemon Unit</th>
                  <th className="py-2 pr-3">Component</th>
                  <th className="py-2 pr-3">State</th>
                  <th className="py-2 pr-3">PID</th>
                  <th className="py-2 pr-3">Memory</th>
                  {canMutate && <th className="py-2 text-right">Control</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {services.map((svc) => (
                  <tr key={svc.unit} className="hover:bg-bg-elevated/40">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-text-primary">{svc.unit}</td>
                    <td className="py-2.5 pr-3 text-text-secondary">{svc.display_name}</td>
                    <td className="py-2.5 pr-3">
                      <StatusBadge label={`${svc.active_state} (${svc.sub_state})`} tone={toneForState(svc.active_state)} />
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-text-secondary">{svc.main_pid || "—"}</td>
                    <td className="py-2.5 pr-3 font-mono text-text-secondary">
                      {svc.memory_bytes > 0 ? `${(svc.memory_bytes / (1024 * 1024)).toFixed(1)} MB` : "—"}
                    </td>
                    {canMutate && (
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleRestartService(svc.unit)}
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-border-subtle bg-bg-elevated px-2.5 py-1 text-[11px] font-medium text-text-secondary hover:border-accent-primary hover:text-text-primary"
                        >
                          <RotateCw className="h-3 w-3" aria-hidden="true" />
                          Restart
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PanelCard>
      )}

      {subTab === "incidents" && (
        <div className="space-y-4">
          {canMutate && (
            <PanelCard
              title={t("noc.log_incident", "Log Incident or Maintenance Window")}
              subtitle="Tracked incidents compute 30-day MTTR and monthly error budget burn automatically."
              accentTop="amber"
            >
              <form onSubmit={(e) => void handleCreateIncident(e)} className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="md:col-span-3">
                  <label htmlFor="inc-service" className="mb-1 block text-xs font-medium text-text-secondary">
                    Affected Service
                  </label>
                  <select
                    id="inc-service"
                    value={incService}
                    onChange={(e) => setIncService(e.target.value)}
                    className="w-full min-h-[34px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-xs text-text-primary"
                  >
                    {targets.map((tgt) => (
                      <option key={tgt.service_name} value={tgt.service_name}>{tgt.service_name}</option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="inc-sev" className="mb-1 block text-xs font-medium text-text-secondary">
                    Severity
                  </label>
                  <select
                    id="inc-sev"
                    value={incSeverity}
                    onChange={(e) => setIncSeverity(e.target.value as typeof incSeverity)}
                    className="w-full min-h-[34px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-xs text-text-primary"
                  >
                    <option value="warning">Warning</option>
                    <option value="major">Major Degradation</option>
                    <option value="critical">Critical Outage</option>
                    <option value="maintenance">Scheduled Maintenance</option>
                  </select>
                </div>
                <div className="md:col-span-4">
                  <label htmlFor="inc-title" className="mb-1 block text-xs font-medium text-text-secondary">
                    Summary Title
                  </label>
                  <input
                    id="inc-title"
                    type="text"
                    required
                    value={incTitle}
                    onChange={(e) => setIncTitle(e.target.value)}
                    placeholder="Brief description of event"
                    className="w-full min-h-[34px] rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary"
                  />
                </div>
                <div className="md:col-span-3 flex items-end">
                  <button
                    type="submit"
                    className="w-full min-h-[34px] rounded-lg bg-accent-primary px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                  >
                    Record Event
                  </button>
                </div>
                <div className="md:col-span-12">
                  <input
                    type="text"
                    value={incRootCause}
                    onChange={(e) => setIncRootCause(e.target.value)}
                    placeholder="Initial root cause or maintenance notes (optional)"
                    aria-label="Root cause notes"
                    className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary"
                  />
                </div>
              </form>
            </PanelCard>
          )}

          <PanelCard title={t("noc.incident_history", "Incident & Maintenance Ledger")}>
            {incidents.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-status-success">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Zero incidents logged in the active SLA window.
              </div>
            ) : (
              <div className="space-y-2.5">
                {incidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-elevated p-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge label={inc.status} tone={toneForState(inc.status)} />
                        <span className="font-mono text-[11px] font-semibold text-accent-text">{inc.service_name}</span>
                        <span className="font-semibold text-text-primary">{inc.title}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-text-secondary">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {new Date(inc.started_at).toLocaleString()}
                        </span>
                        {inc.duration_min > 0 && (
                          <span className="font-mono">MTTR: {inc.duration_min.toFixed(1)} min</span>
                        )}
                        {inc.root_cause && <span>Cause: {inc.root_cause}</span>}
                      </div>
                    </div>
                    {canMutate && inc.status !== "resolved" && (
                      <div className="flex items-center gap-2">
                        {inc.status === "open" && (
                          <button
                            type="button"
                            onClick={() => void handleIncidentState(inc.id, "acknowledged")}
                            className="min-h-[30px] rounded-lg border border-border-subtle bg-bg-card px-3 py-1 text-xs font-medium text-text-primary hover:border-accent-primary"
                          >
                            Acknowledge
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleIncidentState(inc.id, "resolved")}
                          className="min-h-[30px] rounded-lg bg-status-success px-3 py-1 text-xs font-semibold text-white"
                        >
                          Resolve
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </PanelCard>
        </div>
      )}
    </div>
  );
};

export default NocSlaPage;

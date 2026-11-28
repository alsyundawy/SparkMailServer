import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, Ban, Network, Route, Trash2 } from "lucide-react";
import type { TrackingEventRecord } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

interface HopStage {
  readonly stage: string;
  readonly label: string;
  readonly status: string;
  readonly detail: string;
}

interface SuppressionRow {
  readonly id: string;
  readonly address: string;
  readonly reason: string;
  readonly dsn_code: string;
}

interface IPPoolRow {
  readonly id: string;
  readonly name: string;
  readonly ip_address: string;
  readonly helo_hostname: string;
  readonly weight: number;
  readonly active: boolean;
}

const SUPPRESSION_ENDPOINT = "/api/v1/admin/suppression-list";
const IP_POOLS_ENDPOINT = "/api/v1/admin/ip-pools";
const DEFAULT_HELO_HOST = "mail.sparkmail.example.com";

const DEFAULT_HOPS: ReadonlyArray<HopStage> = [
  {
    stage: "postscreen",
    label: "Postfix Postscreen (25/tcp)",
    status: "passed",
    detail: "Greet & DNSBL screen",
  },
  {
    stage: "policyd",
    label: "SparkMail Policyd (10031)",
    status: "passed",
    detail: "Weight & rate check",
  },
  {
    stage: "milter",
    label: "Worker Milter (10026)",
    status: "passed",
    detail: "DL & pre-DKIM policy",
  },
  {
    stage: "rspamd",
    label: "Rspamd & DKIM (11332)",
    status: "passed",
    detail: "Spam & cryptographic sign",
  },
  {
    stage: "amavis",
    label: "Amavis + ClamAV (10024)",
    status: "passed",
    detail: "Content & AV scan",
  },
  {
    stage: "delivery",
    label: "LMTP / Remote MX",
    status: "delivered",
    detail: "250 2.0.0 Ok",
  },
];

const EVENTS: ReadonlyArray<TrackingEventRecord> = [
  {
    id: "tr-1",
    queue_id: "9A1B2C3D4E",
    rfc_message_id: "<msg-1@sparkmail.example.com>",
    sender: "alice@sparkmail.example.com",
    recipient: "partner@client.example.org",
    stage: "postfix_out",
    verdict: "delivered",
    detail: "250 2.0.0 Ok: queued cleanly (TLS 1.3 Verified)",
    latency_ms: 28,
    created_at: "2026-11-27T12:10:02Z",
  },
];

const COLS: ReadonlyArray<DataColumn<TrackingEventRecord>> = [
  {
    key: "queue_id",
    header: "Queue ID",
    render: (r) => <span className="font-mono text-xs">{r.queue_id}</span>,
  },
  {
    key: "sender",
    header: "Sender",
    render: (r) => <span className="text-xs">{r.sender}</span>,
  },
  {
    key: "recipient",
    header: "Recipient",
    render: (r) => <span className="text-xs">{r.recipient}</span>,
  },
  {
    key: "verdict",
    header: "Verdict",
    render: (r) => (
      <StatusBadge label={`${r.verdict} (${r.latency_ms}ms)`} tone="ok" />
    ),
  },
  {
    key: "detail",
    header: "Trace",
    render: (r) => (
      <span className="font-mono text-xs text-text-secondary">{r.detail}</span>
    ),
  },
];

interface TrackingCenterPageProps {
  readonly apiEnabled?: boolean;
}

export const TrackingCenterPage: React.FC<TrackingCenterPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [events, setEvents] =
    useState<ReadonlyArray<TrackingEventRecord>>(EVENTS);
  const [filter, setFilter] = useState("");
  const [hops, setHops] = useState<ReadonlyArray<HopStage>>(DEFAULT_HOPS);
  const [traceQid, setTraceQid] = useState("4X8K2M1Z9L");
  const [suppressions, setSuppressions] = useState<SuppressionRow[]>([
    {
      id: "sup-1",
      address: "bounced@invalid.example.net",
      reason: "hard_bounce",
      dsn_code: "5.1.1",
    },
  ]);
  const [supAddr, setSupAddr] = useState("");
  const [ipPools, setIpPools] = useState<IPPoolRow[]>([
    {
      id: "pool-1",
      name: "primary-transactional",
      ip_address: "198.51.100.25",
      helo_hostname: DEFAULT_HELO_HOST,
      weight: 100,
      active: true,
    },
  ]);
  const [poolName, setPoolName] = useState("");
  const [poolIP, setPoolIP] = useState("");
  const [poolHelo, setPoolHelo] = useState("");
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void Promise.all([
      apiFetch<{ events?: TrackingEventRecord[] }>(
        `/api/v1/admin/tracking?q=${encodeURIComponent(filter)}`,
      ),
      apiFetch<{ items?: SuppressionRow[] }>(SUPPRESSION_ENDPOINT),
      apiFetch<{ pools?: IPPoolRow[] }>(IP_POOLS_ENDPOINT),
    ])
      .then(([tRes, sRes, pRes]) => {
        if (!active) return;
        if (Array.isArray(tRes.events)) setEvents(tRes.events);
        if (Array.isArray(sRes.items)) setSuppressions(sRes.items);
        if (Array.isArray(pRes.pools)) setIpPools(pRes.pools);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled, filter]);

  const inspectTrace = async () => {
    setErrMsg(null);
    if (!apiEnabled) return;
    try {
      const res = await apiFetch<{ hops?: HopStage[] }>(
        `/api/v1/admin/tracking/trace?queue_id=${encodeURIComponent(traceQid)}`,
      );
      if (Array.isArray(res.hops)) setHops(res.hops);
    } catch (err) {
      setErrMsg(
        err instanceof APIError ? err.message : "Failed tracing Queue ID",
      );
    }
  };

  const addSuppression = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrMsg(null);
    const email = supAddr.trim().toLowerCase();
    if (!email.includes("@")) return;
    if (apiEnabled) {
      try {
        await apiFetch(SUPPRESSION_ENDPOINT, {
          method: "POST",
          body: JSON.stringify({
            address: email,
            reason: "hard_bounce",
            dsn_code: "5.1.1",
          }),
        });
        const listRes = await apiFetch<{ items?: SuppressionRow[] }>(
          SUPPRESSION_ENDPOINT,
        );
        if (Array.isArray(listRes.items)) setSuppressions(listRes.items);
        setSupAddr("");
        return;
      } catch (err) {
        setErrMsg(
          err instanceof APIError ? err.message : "Failed adding suppression",
        );
        return;
      }
    }
    setSuppressions((prev) => [
      {
        id: `sup-${Date.now()}`,
        address: email,
        reason: "hard_bounce",
        dsn_code: "5.1.1",
      },
      ...prev,
    ]);
    setSupAddr("");
  };

  const removeSuppression = async (id: string) => {
    if (apiEnabled) {
      await apiFetch(
        `/api/v1/admin/suppression-list?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
        },
      ).catch(() => undefined);
    }
    setSuppressions((prev) => prev.filter((it) => it.id !== id));
  };

  const addIPPool = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrMsg(null);
    if (!poolName.trim() || !poolIP.trim()) return;
    if (apiEnabled) {
      try {
        await apiFetch(IP_POOLS_ENDPOINT, {
          method: "POST",
          body: JSON.stringify({
            name: poolName.trim(),
            ip_address: poolIP.trim(),
            helo_hostname: poolHelo.trim() || DEFAULT_HELO_HOST,
            weight: 100,
            active: true,
          }),
        });
        const listRes = await apiFetch<{ pools?: IPPoolRow[] }>(
          IP_POOLS_ENDPOINT,
        );
        if (Array.isArray(listRes.pools)) setIpPools(listRes.pools);
        setPoolName("");
        setPoolIP("");
        setPoolHelo("");
        return;
      } catch (err) {
        setErrMsg(
          err instanceof APIError ? err.message : "Failed saving IP pool",
        );
        return;
      }
    }
    setIpPools((prev) => [
      {
        id: `pool-${Date.now()}`,
        name: poolName.trim(),
        ip_address: poolIP.trim(),
        helo_hostname: poolHelo.trim() || DEFAULT_HELO_HOST,
        weight: 100,
        active: true,
      },
      ...prev,
    ]);
    setPoolName("");
    setPoolIP("");
    setPoolHelo("");
  };

  const filtered = events.filter(
    (e) =>
      !filter ||
      e.queue_id.includes(filter.toUpperCase()) ||
      e.sender.includes(filter.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.tracking")}
        subtitle="Real-Time Postfix, Rspamd & Dovecot Delivery Trace Explorer"
      />
      {errMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium"
        >
          {errMsg}
        </div>
      ) : null}
      <PanelCard
        title="Delivery Telemetry"
        icon={<Activity className="h-4 w-4 text-accent-primary" />}
        actions={
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter Queue ID / Email..."
            aria-label="Filter tracking events by Queue ID or email"
            className="w-full sm:w-52 max-w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs outline-none focus:border-accent-primary"
          />
        }
      >
        <DataTable rows={filtered} columns={COLS} getRowId={(r) => r.id} />
      </PanelCard>

      <PanelCard
        title="6-Hop MTA & Policy Pipeline Trace"
        subtitle="Postscreen -> Policyd -> Milter -> Rspamd -> Amavis -> Delivery"
        icon={<Route className="h-4 w-4 text-accent-primary" />}
        actions={
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={traceQid}
              onChange={(e) => setTraceQid(e.target.value)}
              aria-label="Trace Queue ID"
              className="w-32 rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => void inspectTrace()}
              className="rounded-lg border border-border-subtle px-2.5 py-1 text-xs font-medium hover:border-accent-primary"
            >
              Trace
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {hops.map((h, i) => (
            <div
              key={h.stage}
              className="rounded-lg border border-border-subtle bg-bg-elevated p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {i + 1}. {h.label}
                </span>
                <StatusBadge label={h.status} tone="ok" />
              </div>
              <div className="mt-1 font-mono text-[11px] text-text-muted">
                {h.detail}
              </div>
            </div>
          ))}
        </div>
      </PanelCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PanelCard
          title={t("admin.suppression_list")}
          subtitle="Auto-Suppress Hard Bounces & Spamtrap Complaints"
          icon={<Ban className="h-4 w-4 text-accent-primary" />}
        >
          <form
            onSubmit={(e) => void addSuppression(e)}
            className="mb-3 flex gap-2 text-xs"
          >
            <input
              type="email"
              value={supAddr}
              onChange={(e) => setSupAddr(e.target.value)}
              placeholder="recipient@invalid.example"
              aria-label="Suppress email address"
              className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono"
            />
            <button
              type="submit"
              className="rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-white"
            >
              Add
            </button>
          </form>
          <div className="space-y-1.5 text-xs">
            {suppressions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5"
              >
                <span className="font-mono">{s.address}</span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-text-muted">
                    {s.reason} ({s.dsn_code})
                  </span>
                  <button
                    type="button"
                    onClick={() => void removeSuppression(s.id)}
                    aria-label={`Remove ${s.address}`}
                    className="min-h-[24px] min-w-[24px] inline-flex items-center justify-center rounded text-status-danger hover:bg-status-danger/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </PanelCard>

        <PanelCard
          title={t("admin.ip_pools")}
          subtitle="Weighted Dedicated Outbound Binding & HELO Reputation"
          icon={<Network className="h-4 w-4 text-accent-primary" />}
        >
          <form
            onSubmit={(e) => void addIPPool(e)}
            className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-4 text-xs"
          >
            <input
              type="text"
              value={poolName}
              onChange={(e) => setPoolName(e.target.value)}
              placeholder="pool-name"
              aria-label="IP pool name"
              className="rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1.5"
            />
            <input
              type="text"
              value={poolIP}
              onChange={(e) => setPoolIP(e.target.value)}
              placeholder="IPv4 / IPv6"
              aria-label="IP pool address"
              className="rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1.5 font-mono"
            />
            <input
              type="text"
              value={poolHelo}
              onChange={(e) => setPoolHelo(e.target.value)}
              placeholder="helo hostname"
              aria-label="IP pool HELO hostname"
              className="rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1.5 font-mono"
            />
            <button
              type="submit"
              className="rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-white"
            >
              Save IP Pool
            </button>
          </form>
          <div className="space-y-1.5 text-xs">
            {ipPools.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5"
              >
                <span className="font-semibold">{p.name}</span>
                <span className="font-mono text-text-secondary">
                  {p.ip_address} · {p.helo_hostname}
                </span>
                <StatusBadge
                  label={`w=${p.weight}`}
                  tone={p.active ? "ok" : "warn"}
                />
              </div>
            ))}
          </div>
        </PanelCard>
      </div>
    </div>
  );
};

export default TrackingCenterPage;

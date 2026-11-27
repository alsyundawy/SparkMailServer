import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity } from "lucide-react";
import type { TrackingEventRecord } from "../../types";
import { apiFetch } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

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

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{ events?: TrackingEventRecord[] }>(
      `/api/v1/admin/tracking?q=${encodeURIComponent(filter)}`,
    )
      .then((res) => {
        if (active && Array.isArray(res.events)) {
          setEvents(res.events);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled, filter]);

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
    </div>
  );
};

export default TrackingCenterPage;

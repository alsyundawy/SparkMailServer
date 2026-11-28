import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Server,
  Trash2,
} from "lucide-react";
import type { PostfixQueueEntry } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

const ADMIN_QUEUE_ENDPOINT = "/api/v1/admin/queue";

const SAMPLE_QUEUE: PostfixQueueEntry[] = [
  {
    queue_id: "4X8K2M1Z9L",
    queue_name: "deferred",
    arrival_time: 1732701200,
    message_size: 48200,
    sender: "notify@sparkmail.example.com",
    recipient: "slow-mx@legacy.example.net",
    delay_reason: "451 4.7.1 Greylisted, please retry shortly",
  },
];

const COLS: ReadonlyArray<DataColumn<PostfixQueueEntry>> = [
  {
    key: "queue_id",
    header: "Queue ID",
    render: (r) => <span className="font-mono text-xs">{r.queue_id}</span>,
  },
  {
    key: "queue_name",
    header: "Queue",
    render: (r) => <StatusBadge label={r.queue_name} tone="warn" />,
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
    key: "delay_reason",
    header: "Delay Reason",
    render: (r) => (
      <span className="text-xs text-text-secondary">
        {r.delay_reason ?? "-"}
      </span>
    ),
  },
];

interface QueuePageProps {
  readonly apiEnabled?: boolean;
}

export const QueuePage: React.FC<QueuePageProps> = ({ apiEnabled = false }) => {
  const { t } = useTranslation();
  const [queueItems, setQueueItems] =
    useState<ReadonlyArray<PostfixQueueEntry>>(SAMPLE_QUEUE);
  const [domainFilter, setDomainFilter] = useState("");
  const [flashMsg, setFlashMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    if (!apiEnabled) return;
    try {
      const res = await apiFetch<{ items?: PostfixQueueEntry[] }>(
        ADMIN_QUEUE_ENDPOINT,
      );
      if (Array.isArray(res.items)) {
        setQueueItems(res.items);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to inspect queue",
      );
    }
  }, [apiEnabled]);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{ items?: PostfixQueueEntry[] }>(ADMIN_QUEUE_ENDPOINT)
      .then((res) => {
        if (active && Array.isArray(res.items)) {
          setQueueItems(res.items);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const triggerFlush = async () => {
    setErrorMsg(null);
    if (!apiEnabled) {
      setFlashMsg(
        "Triggered `postqueue -f` flush cleanly across deferred messages.",
      );
      return;
    }
    try {
      await apiFetch(ADMIN_QUEUE_ENDPOINT, {
        method: "POST",
        body: JSON.stringify({ action: "flush" }),
      });
      setFlashMsg("Triggered `postqueue -f` flush cleanly.");
      await loadQueue();
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "Queue flush failed");
    }
  };

  const triggerBulk = async (
    action: "hold_all" | "release_all" | "delete_by_domain",
  ) => {
    setErrorMsg(null);
    if (action === "delete_by_domain" && !domainFilter.trim()) {
      setErrorMsg("Enter target sender/recipient domain before bulk delete.");
      return;
    }
    if (!apiEnabled) {
      setFlashMsg(`Simulated bulk queue action: ${action}.`);
      return;
    }
    try {
      await apiFetch("/api/v1/admin/queue/bulk", {
        method: "POST",
        body: JSON.stringify({
          action,
          filter_value: domainFilter.trim(),
        }),
      });
      setFlashMsg(`Completed bulk queue operation: ${action}.`);
      await loadQueue();
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Bulk queue action failed",
      );
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.queue")}
        subtitle="Postfix Active, Deferred & Hold Queue Controller"
        actions={
          <button
            type="button"
            onClick={() => void triggerFlush()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("admin.queue_flush")}
          </button>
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
      {flashMsg ? (
        <div className="rounded-lg border border-status-info/35 bg-status-info/10 px-3 py-2 text-xs text-status-info font-medium">
          {flashMsg}
        </div>
      ) : null}
      <PanelCard
        title="Bulk Queue Intervention"
        subtitle="iRedAdmin / WHM Queue Operations"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => void triggerBulk("hold_all")}
            className="inline-flex items-center gap-1 rounded-lg border border-border-subtle px-3 py-1.5 hover:border-status-warning"
          >
            <PauseCircle className="h-3.5 w-3.5" />
            Hold All Active/Deferred
          </button>
          <button
            type="button"
            onClick={() => void triggerBulk("release_all")}
            className="inline-flex items-center gap-1 rounded-lg border border-border-subtle px-3 py-1.5 hover:border-status-success"
          >
            <PlayCircle className="h-3.5 w-3.5" />
            Release Held Queue
          </button>
          <input
            type="text"
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            placeholder="domain.example (bulk delete)"
            aria-label="Bulk delete domain filter"
            className="flex-1 min-w-[160px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono"
          />
          <button
            type="button"
            onClick={() => void triggerBulk("delete_by_domain")}
            className="inline-flex items-center gap-1 rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-1.5 font-medium text-status-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete by Domain
          </button>
        </div>
      </PanelCard>
      <PanelCard
        title="Queued Messages"
        icon={<Server className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable
          rows={queueItems}
          columns={COLS}
          getRowId={(r) => r.queue_id}
        />
      </PanelCard>
    </div>
  );
};

export default QueuePage;

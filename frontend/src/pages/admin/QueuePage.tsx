import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { RefreshCw, Server } from "lucide-react";
import type { PostfixQueueEntry } from "../../types";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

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

export const QueuePage: React.FC = () => {
  const { t } = useTranslation();
  const [queueItems] = useState(SAMPLE_QUEUE);
  const [flashMsg, setFlashMsg] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.queue")}
        subtitle="Postfix Active, Deferred & Hold Queue Controller"
        actions={
          <button
            type="button"
            onClick={() =>
              setFlashMsg(
                "Triggered `postqueue -f` flush cleanly across deferred messages.",
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("admin.queue_flush")}
          </button>
        }
      />
      {flashMsg ? (
        <div className="rounded-lg border border-status-info/35 bg-status-info/10 px-3 py-2 text-xs text-status-info font-medium">
          {flashMsg}
        </div>
      ) : null}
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

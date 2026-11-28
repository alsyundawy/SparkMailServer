/*
 * QueuePage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  CheckCircle,
  Copy,
  Eye,
  FileText,
  Inbox,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCw,
  Send,
  Server,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import type { PostfixQueueEntry } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge, type BadgeTone } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

const ADMIN_QUEUE_ENDPOINT = "/api/v1/admin/queue";

type QueueTabKey =
  "deferred" | "incoming" | "outgoing" | "active" | "held" | "corrupt";

interface QueueTabDef {
  key: QueueTabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: BadgeTone;
  postfixNames: string[];
}

const QUEUE_TABS: QueueTabDef[] = [
  {
    key: "deferred",
    label: "Deferred",
    icon: AlertTriangle,
    tone: "warn",
    postfixNames: ["deferred"],
  },
  {
    key: "incoming",
    label: "Incoming",
    icon: Inbox,
    tone: "info",
    postfixNames: ["incoming"],
  },
  {
    key: "outgoing",
    label: "Outgoing",
    icon: Send,
    tone: "info",
    postfixNames: ["maildrop", "outgoing"],
  },
  {
    key: "active",
    label: "Active",
    icon: RefreshCw,
    tone: "ok",
    postfixNames: ["active"],
  },
  {
    key: "held",
    label: "Held",
    icon: PauseCircle,
    tone: "warn",
    postfixNames: ["hold", "held"],
  },
  {
    key: "corrupt",
    label: "Corrupt",
    icon: ShieldAlert,
    tone: "error",
    postfixNames: ["corrupt"],
  },
];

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
  {
    queue_id: "3Y9N1P8Q2M",
    queue_name: "active",
    arrival_time: 1732701260,
    message_size: 15400,
    sender: "alice@sparkmail.example.com",
    recipient: "charlie@partner.example",
    delay_reason: "",
  },
  {
    queue_id: "2H5J8K3L9X",
    queue_name: "hold",
    arrival_time: 1732701100,
    message_size: 120500,
    sender: "marketing@suspicious.biz",
    recipient: "hr@sparkmail.example.com",
    delay_reason: "Policy hold by amavis/milter engine",
  },
  {
    queue_id: "1M4N7P2Q5V",
    queue_name: "incoming",
    arrival_time: 1732701290,
    message_size: 24300,
    sender: "billing@vendor.cloud",
    recipient: "finance@sparkmail.example.com",
    delay_reason: "",
  },
];

interface QueuePageProps {
  readonly apiEnabled?: boolean;
}

export const QueuePage: React.FC<QueuePageProps> = ({ apiEnabled = false }) => {
  const { t } = useTranslation();
  const [queueItems, setQueueItems] =
    useState<ReadonlyArray<PostfixQueueEntry>>(SAMPLE_QUEUE);
  const [activeTab, setActiveTab] = useState<QueueTabKey>("deferred");
  const [searchFilter, setSearchFilter] = useState("");
  const [domainFilter, setDomainFilter] = useState("");
  const [flashMsg, setFlashMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Inspect Modal state
  const [inspectModalOpen, setInspectModalOpen] = useState(false);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectQID, setInspectQID] = useState<string>("");
  const [inspectContent, setInspectContent] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!inspectModalOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setInspectModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspectModalOpen]);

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

  // Tab counts
  const tabCounts = useMemo(() => {
    const counts: Record<QueueTabKey, number> = {
      deferred: 0,
      incoming: 0,
      outgoing: 0,
      active: 0,
      held: 0,
      corrupt: 0,
    };
    for (const item of queueItems) {
      const qname = (item.queue_name ?? "").toLowerCase();
      for (const tab of QUEUE_TABS) {
        if (tab.postfixNames.includes(qname)) {
          counts[tab.key]++;
          break;
        }
      }
    }
    return counts;
  }, [queueItems]);

  // Filtered rows for current tab
  const currentTabDef =
    QUEUE_TABS.find((t) => t.key === activeTab) ?? QUEUE_TABS[0];
  const filteredRows = useMemo(() => {
    return queueItems.filter((item) => {
      const qname = (item.queue_name ?? "").toLowerCase();
      if (!currentTabDef.postfixNames.includes(qname)) {
        return false;
      }
      if (searchFilter.trim()) {
        const q = searchFilter.toLowerCase();
        const matchesQID = (item.queue_id ?? "").toLowerCase().includes(q);
        const matchesSender = (item.sender ?? "").toLowerCase().includes(q);
        const matchesRecip = (item.recipient ?? "").toLowerCase().includes(q);
        const matchesDelay = (item.delay_reason ?? "")
          .toLowerCase()
          .includes(q);
        if (!matchesQID && !matchesSender && !matchesRecip && !matchesDelay) {
          return false;
        }
      }
      return true;
    });
  }, [queueItems, currentTabDef, searchFilter]);

  const postQueueMutation = async (
    endpoint: string,
    payload: unknown,
    successMsg: string,
    fallbackErr: string,
  ) => {
    try {
      await apiFetch(endpoint, {
        method: "POST",
        ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
      });
      setFlashMsg(successMsg);
      await loadQueue();
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : fallbackErr);
    }
  };

  // Queue actions
  const triggerItemAction = async (
    action: "hold" | "release" | "requeue" | "delete",
    qid: string,
  ) => {
    setErrorMsg(null);
    if (!apiEnabled) {
      setFlashMsg(`Simulated ${action} on message ${qid}`);
      return;
    }
    await postQueueMutation(
      ADMIN_QUEUE_ENDPOINT,
      { action, queue_id: qid },
      `Message ${qid} action '${action}' completed successfully.`,
      `Failed to execute ${action} on ${qid}`,
    );
  };

  const triggerInspect = async (qid: string) => {
    setInspectQID(qid);
    setInspectContent("");
    setInspectModalOpen(true);
    setInspectLoading(true);
    setCopied(false);

    if (!apiEnabled) {
      setInspectLoading(false);
      setInspectContent(
        `*** ENVELOPE RECORDS /var/spool/postfix/deferred/${qid} ***\n` +
          `message_size: 48200\n` +
          `sender: notify@sparkmail.example.com\n` +
          `recipient: slow-mx@legacy.example.net\n` +
          `arrival_time: ${new Date().toISOString()}\n` +
          `*** MESSAGE CONTENTS ***\n` +
          `Received: by mx1.sparkmail.example.com with ESMTPS\n` +
          `Subject: Order Confirmation #82914\n` +
          `From: notify@sparkmail.example.com\n` +
          `To: slow-mx@legacy.example.net\n` +
          `Date: ${new Date().toUTCString()}\n\n` +
          `Thank you for your order. Details are enclosed.`,
      );
      return;
    }

    try {
      const res = await apiFetch<{ output?: string }>(
        `/api/v1/admin/queue/inspect?id=${encodeURIComponent(qid)}`,
      );
      setInspectContent(res.output ?? "(No output returned by postcat)");
    } catch (err) {
      setInspectContent(
        `Error inspecting queue item ${qid}: ${
          err instanceof APIError ? err.message : String(err)
        }`,
      );
    } finally {
      setInspectLoading(false);
    }
  };

  const triggerFlush = async () => {
    setErrorMsg(null);
    if (!apiEnabled) {
      setFlashMsg(
        "Triggered `postqueue -f` flush cleanly across deferred messages.",
      );
      return;
    }
    await postQueueMutation(
      ADMIN_QUEUE_ENDPOINT,
      { action: "flush" },
      "Triggered `postqueue -f` flush cleanly.",
      "Queue flush failed",
    );
  };

  const triggerRequeueAll = async () => {
    setErrorMsg(null);
    if (!apiEnabled) {
      setFlashMsg("Triggered `postsuper -r ALL` requeue across all messages.");
      return;
    }
    await postQueueMutation(
      "/api/v1/admin/queue/bulk",
      { action: "requeue_all" },
      "Triggered `postsuper -r ALL` requeue successfully.",
      "Requeue all failed",
    );
  };

  const triggerRepair = async () => {
    setErrorMsg(null);
    if (!apiEnabled) {
      setFlashMsg("Triggered `postsuper -s` structure repair cleanly.");
      return;
    }
    await postQueueMutation(
      "/api/v1/admin/queue/repair",
      undefined,
      "Triggered Postfix queue structure check & repair cleanly.",
      "Queue repair failed",
    );
  };

  const triggerBulk = async (
    action: "hold_all" | "release_all" | "delete_by_domain" | "delete_all",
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
    await postQueueMutation(
      "/api/v1/admin/queue/bulk",
      {
        action,
        filter_value: action === "delete_all" ? activeTab : domainFilter.trim(),
      },
      `Completed bulk queue operation: ${action}.`,
      "Bulk queue action failed",
    );
  };

  const copyToClipboard = () => {
    void navigator.clipboard.writeText(inspectContent);
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 2000);
  };

  const columns: ReadonlyArray<DataColumn<PostfixQueueEntry>> = [
    {
      key: "queue_id",
      header: "Queue ID",
      render: (r) => (
        <button
          type="button"
          onClick={() => void triggerInspect(r.queue_id)}
          className="min-h-[24px] font-mono text-xs font-semibold text-accent-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          <FileText className="h-3 w-3" />
          {r.queue_id}
        </button>
      ),
    },
    {
      key: "queue_name",
      header: "Queue",
      render: (r) => {
        const qname = (r.queue_name ?? "").toLowerCase();
        const tab = QUEUE_TABS.find((t) => t.postfixNames.includes(qname));
        return (
          <StatusBadge
            label={r.queue_name ?? "unknown"}
            tone={tab ? tab.tone : "info"}
          />
        );
      },
    },
    {
      key: "sender",
      header: "Sender",
      render: (r) => (
        <span className="font-mono text-xs text-text-primary">
          {r.sender || "<>"}
        </span>
      ),
    },
    {
      key: "recipient",
      header: "Recipient",
      render: (r) => (
        <span className="font-mono text-xs text-text-primary">
          {r.recipient || "-"}
        </span>
      ),
    },
    {
      key: "message_size",
      header: "Size",
      render: (r) => {
        const kb = Math.round((r.message_size ?? 0) / 1024);
        return (
          <span className="font-mono text-xs text-text-secondary">{kb} KB</span>
        );
      },
    },
    {
      key: "delay_reason",
      header: "Reason / Status",
      render: (r) => (
        <span className="text-xs text-text-secondary truncate max-w-xs block">
          {r.delay_reason ||
            (r.queue_name === "active" ? "In transit" : "Queued")}
        </span>
      ),
    },
    {
      key: "actions",
      header: t("common.actions"),
      render: (r) => {
        const isHeld = (r.queue_name ?? "").toLowerCase() === "hold";
        return (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void triggerInspect(r.queue_id)}
              title="Inspect Headers & Envelope"
              aria-label="Inspect Headers & Envelope"
              className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded p-1.5 text-text-secondary hover:bg-bg-elevated hover:text-text-primary cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void triggerItemAction("requeue", r.queue_id)}
              title="Requeue Message"
              aria-label="Requeue Message"
              className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded p-1.5 text-text-secondary hover:bg-bg-elevated hover:text-accent-primary cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            {isHeld ? (
              <button
                type="button"
                onClick={() => void triggerItemAction("release", r.queue_id)}
                title="Release Message from Hold"
                aria-label="Release Message from Hold"
                className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded p-1.5 text-text-secondary hover:bg-bg-elevated hover:text-status-success cursor-pointer"
              >
                <PlayCircle className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void triggerItemAction("hold", r.queue_id)}
                title="Put Message on Hold"
                aria-label="Put Message on Hold"
                className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded p-1.5 text-text-secondary hover:bg-bg-elevated hover:text-status-warning cursor-pointer"
              >
                <PauseCircle className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void triggerItemAction("delete", r.queue_id)}
              title="Delete from Queue"
              aria-label="Delete from Queue"
              className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded p-1.5 text-text-secondary hover:bg-bg-elevated hover:text-status-danger cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.queue")}
        subtitle="Zimbra-Parity 6-Tab Postfix Mail Queues & Diagnostic Controller"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadQueue()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-elevated cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void triggerFlush()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-primary/90 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Flush Queue
            </button>
            <button
              type="button"
              onClick={() => void triggerRequeueAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-primary hover:border-accent-primary cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
              Requeue All
            </button>
            <button
              type="button"
              onClick={() => void triggerRepair()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-primary hover:border-status-warning cursor-pointer"
            >
              <Wrench className="h-3.5 w-3.5" />
              Repair Queue
            </button>
          </div>
        }
      />

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium flex justify-between items-center"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Dismiss error"
            className="min-h-[24px] min-w-[24px] inline-flex items-center justify-center rounded text-text-secondary hover:text-text-primary cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {flashMsg ? (
        <div className="rounded-lg border border-status-info/35 bg-status-info/10 px-3 py-2 text-xs text-status-info font-medium flex justify-between items-center">
          <span>{flashMsg}</span>
          <button
            type="button"
            onClick={() => setFlashMsg(null)}
            aria-label="Dismiss notification"
            className="min-h-[24px] min-w-[24px] inline-flex items-center justify-center rounded text-text-secondary hover:text-text-primary cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* 6 Zimbra Queue Tabs */}
      <div className="flex border-b border-border-subtle overflow-x-auto gap-1">
        {QUEUE_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          const count = tabCounts[tab.key];
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                isActive
                  ? "border-accent-primary text-accent-primary"
                  : "border-transparent text-text-secondary hover:text-text-primary"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono font-semibold ${
                  isActive
                    ? "bg-accent-primary/20 text-accent-primary"
                    : "bg-bg-elevated text-text-secondary"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter and Bulk Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2">
        <div className="flex items-center gap-2 flex-1">
          <input
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder={`Filter ${currentTabDef.label} queue...`}
            aria-label="Filter queue"
            className="w-full sm:w-64 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            placeholder="domain.example (bulk purge)"
            aria-label="Bulk delete domain filter"
            className="w-full sm:w-56 rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1.5 text-xs font-mono outline-none focus:border-accent-primary"
          />
          <button
            type="button"
            onClick={() => void triggerBulk("delete_by_domain")}
            className="inline-flex items-center gap-1 rounded-lg border border-status-danger/40 bg-status-danger/10 px-2.5 py-1.5 text-xs font-medium text-status-danger hover:bg-status-danger/20 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            Delete by Domain
          </button>
          <button
            type="button"
            onClick={() => void triggerBulk("delete_all")}
            className="inline-flex items-center gap-1 rounded-lg border border-status-danger/40 bg-status-danger/10 px-2.5 py-1.5 text-xs font-medium text-status-danger hover:bg-status-danger/20 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            Purge {currentTabDef.label} Tab
          </button>
        </div>
      </div>

      {/* Main Queue DataTable */}
      <PanelCard
        title={`${currentTabDef.label} Queue Messages (${filteredRows.length})`}
        icon={<Server className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable
          rows={filteredRows}
          columns={columns}
          getRowId={(r) => r.queue_id}
        />
      </PanelCard>

      {/* Inspect Envelope & Headers Modal */}
      {inspectModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="queue-inspect-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-3xl rounded-xl border border-border-subtle bg-bg-surface p-5 shadow-xl space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center border-b border-border-subtle pb-3">
              <div>
                <h3
                  id="queue-inspect-title"
                  className="text-sm font-semibold text-text-primary flex items-center gap-1.5"
                >
                  <FileText className="h-4 w-4 text-accent-primary" />
                  Inspect Message Envelope: {inspectQID}
                </h3>
                <p className="text-[11px] text-text-secondary">
                  Raw envelope records and headers extracted via Postfix postcat
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={copyToClipboard}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-subtle px-2.5 py-1 text-xs text-text-secondary hover:text-text-primary hover:bg-bg-elevated cursor-pointer"
                >
                  {copied ? (
                    <CheckCircle className="h-3.5 w-3.5 text-status-success" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? "Copied!" : "Copy Raw"}
                </button>
                <button
                  type="button"
                  onClick={() => setInspectModalOpen(false)}
                  aria-label="Close message inspection modal"
                  className="min-h-[24px] min-w-[24px] inline-flex items-center justify-center rounded text-text-secondary hover:text-text-primary cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto rounded-lg border border-border-subtle bg-bg-elevated p-3">
              {inspectLoading ? (
                <div className="flex items-center justify-center h-48 text-xs text-text-secondary">
                  <RefreshCw className="h-4 w-4 animate-spin mr-2" />
                  Reading message envelope from Postfix spool...
                </div>
              ) : (
                <pre className="font-mono text-xs text-text-primary whitespace-pre-wrap break-all select-text">
                  {inspectContent}
                </pre>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
              <button
                type="button"
                onClick={() => setInspectModalOpen(false)}
                className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-elevated cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default QueuePage;

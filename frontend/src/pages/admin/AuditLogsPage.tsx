/*
 * AuditLogsPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Download, History, Search } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import type { AuditLogEntry } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

const SAMPLE_LOGS: ReadonlyArray<AuditLogEntry> = [
  {
    id: 1,
    actor_user_id: "postmaster@sparkmail.local",
    action: "domain.create",
    target_resource: "domain:dom-1",
    source_ip: "127.0.0.1",
    entry_hash: "7e9c41f0b238a9...",
    created_at: "2026-11-27T08:00:00Z",
  },
  {
    id: 2,
    actor_user_id: "postmaster@sparkmail.local",
    action: "quarantine.release",
    target_resource: "quarantine:Q-98412A",
    source_ip: "127.0.0.1",
    entry_hash: "a104f920bc31d2...",
    created_at: "2026-11-27T09:15:00Z",
  },
];

const COLS: ReadonlyArray<DataColumn<AuditLogEntry>> = [
  {
    key: "id",
    header: "Seq #",
    render: (r) => <span className="font-mono text-xs">{r.id}</span>,
  },
  {
    key: "actor_user_id",
    header: "Actor",
    render: (r) => <span className="text-xs">{r.actor_user_id}</span>,
  },
  {
    key: "action",
    header: "Action",
    render: (r) => <span className="font-mono text-xs">{r.action}</span>,
  },
  {
    key: "target_resource",
    header: "Resource",
    render: (r) => (
      <span className="font-mono text-xs text-text-secondary">
        {r.target_resource}
      </span>
    ),
  },
  {
    key: "source_ip",
    header: "Source IP",
    render: (r) => <span className="font-mono text-xs">{r.source_ip}</span>,
  },
  {
    key: "entry_hash",
    header: "SHA-256 Chain",
    render: (r) => (
      <span className="font-mono text-xs text-status-success">
        {r.entry_hash}
      </span>
    ),
  },
];

interface RawAuditLogRow {
  id: string;
  seq_num: number;
  actor_email: string;
  action: string;
  resource_type: string;
  resource_id: string;
  ip_address: string;
  entry_hash: string;
  created_at: string;
}

export const AuditLogsPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<ReadonlyArray<AuditLogEntry>>(SAMPLE_LOGS);
  const [query, setQuery] = useState("");
  const [chainValid, setChainValid] = useState(false);
  const [verifiedCount, setVerifiedCount] = useState(SAMPLE_LOGS.length);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{ logs?: RawAuditLogRow[] }>("/api/v1/admin/audit-logs")
      .then((res) => {
        if (active && Array.isArray(res.logs)) {
          setLogs(
            res.logs.map((r) => ({
              id: r.seq_num,
              actor_user_id: r.actor_email,
              action: r.action,
              target_resource: `${r.resource_type}:${r.resource_id}`,
              source_ip: r.ip_address,
              entry_hash: r.entry_hash,
              created_at: r.created_at,
            })),
          );
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError ? err.message : "Failed to load audit logs",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (r) =>
        r.actor_user_id.toLowerCase().includes(q) ||
        r.action.toLowerCase().includes(q) ||
        r.target_resource.toLowerCase().includes(q) ||
        r.source_ip.toLowerCase().includes(q) ||
        r.entry_hash.toLowerCase().includes(q),
    );
  }, [logs, query]);

  const handleVerifyChain = async () => {
    setErrorMsg(null);
    if (apiEnabled) {
      try {
        const res = await apiFetch<{
          count: number;
          chain_valid: boolean;
          broken_at_seq: number;
        }>("/api/v1/admin/audit-logs/verify");
        setVerifiedCount(res.count);
        setChainValid(Boolean(res.chain_valid));
        if (!res.chain_valid) {
          setErrorMsg(
            `Audit log SHA-256 chain mismatch detected at seq #${res.broken_at_seq}`,
          );
        }
      } catch (err) {
        setErrorMsg(
          err instanceof APIError
            ? err.message
            : "Failed to verify SHA-256 chain",
        );
      }
      return;
    }
    setVerifiedCount(logs.length);
    setChainValid(true);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(filteredLogs, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sparkmail-audit-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.audit_logs")}
        subtitle="Immutable SHA-256 Hash-Chained Security Audit Ledger"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-primary hover:border-accent-primary"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => void handleVerifyChain()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t("admin.verify_audit_chain")}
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
      {chainValid ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {t("admin.audit_chain_valid", { count: verifiedCount })}
        </div>
      ) : null}
      <PanelCard
        title="Cryptographic Audit Trail"
        icon={<History className="h-4 w-4 text-accent-primary" />}
        actions={
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-text-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter actor, action, IP..."
              aria-label="Filter audit logs"
              className="rounded-lg border border-border-subtle bg-bg-elevated pl-8 pr-3 py-1 text-xs text-text-primary outline-none focus:border-accent-primary"
            />
          </div>
        }
      >
        <DataTable
          rows={filteredLogs}
          columns={COLS}
          getRowId={(r) => String(r.id)}
        />
      </PanelCard>
    </div>
  );
};

export default AuditLogsPage;

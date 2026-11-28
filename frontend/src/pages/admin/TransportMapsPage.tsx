/*
 * TransportMapsPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, RefreshCw, Route, Trash2 } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

interface TransportRow {
  readonly id: string;
  readonly pattern: string;
  readonly nexthop: string;
  readonly tls_policy: "may" | "encrypt" | "verify" | "dane" | "dane-only";
  readonly backup_mx: boolean;
}

const SAMPLE_TRANSPORTS: ReadonlyArray<TransportRow> = [
  {
    id: "tr-1",
    pattern: "partner-bank.co.id",
    nexthop: "smtp:[mx.partner-bank.co.id]:25",
    tls_policy: "dane-only",
    backup_mx: false,
  },
  {
    id: "tr-2",
    pattern: "branch.sparkmail.example.com",
    nexthop: "smtp:[10.20.0.12]:25",
    tls_policy: "encrypt",
    backup_mx: true,
  },
];

export const TransportMapsPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [rows, setRows] =
    useState<ReadonlyArray<TransportRow>>(SAMPLE_TRANSPORTS);
  const [pattern, setPattern] = useState("");
  const [nexthop, setNexthop] = useState("smtp:[relay.example.com]:25");
  const [tlsPolicy, setTlsPolicy] =
    useState<TransportRow["tls_policy"]>("dane-only");
  const [backupMx, setBackupMx] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchTransportList = useCallback(async () => {
    const res = await apiFetch<{ transports?: TransportRow[] }>(
      "/api/v1/admin/transport-maps",
    );
    return Array.isArray(res.transports) ? res.transports : [];
  }, []);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void fetchTransportList()
      .then((list) => {
        if (active) setRows(list);
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError
              ? err.message
              : "Failed to load transport maps",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled, fetchTransportList]);

  const handleCreate = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    const pat = pattern.trim().toLowerCase();
    const nh = nexthop.trim();
    if (!pat || !nh) {
      setErrorMsg("Enter both domain pattern and next-hop relay.");
      return;
    }
    if (!apiEnabled) {
      setRows((prev) => [
        {
          id: `tr-${Date.now()}`,
          pattern: pat,
          nexthop: nh,
          tls_policy: tlsPolicy,
          backup_mx: backupMx,
        },
        ...prev.filter((r) => r.pattern !== pat),
      ]);
      setPattern("");
      setNotice(`Added transport route for ${pat} in preview mode.`);
      return;
    }
    try {
      await apiFetch("/api/v1/admin/transport-maps", {
        method: "POST",
        body: JSON.stringify({
          pattern: pat,
          nexthop: nh,
          tls_policy: tlsPolicy,
          backup_mx: backupMx,
        }),
      });
      setPattern("");
      setRows(await fetchTransportList());
      setNotice(`Saved & synced transport route for ${pat} to Postfix MTA.`);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to save transport map",
      );
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setRows((prev) => prev.filter((r) => r.id !== id));
      return;
    }
    try {
      await apiFetch(`/api/v1/admin/transport-maps/${id}`, {
        method: "DELETE",
      });
      setRows(await fetchTransportList());
      setNotice("Deleted transport rule and re-indexed Postfix maps.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to delete route",
      );
    }
  };

  const handleSyncNow = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setNotice(
        "Synced transport_maps and tls_policy maps to Postfix cleanly.",
      );
      return;
    }
    setSyncing(true);
    try {
      await apiFetch("/api/v1/admin/transport-maps/sync", { method: "POST" });
      setNotice("Synced Postfix transport_maps and tls_policy via agent.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Postfix map sync failed",
      );
    } finally {
      setSyncing(false);
    }
  };

  const cols: ReadonlyArray<DataColumn<TransportRow>> = [
    {
      key: "pattern",
      header: "Destination Pattern",
      render: (r) => <span className="font-mono text-xs">{r.pattern}</span>,
    },
    {
      key: "nexthop",
      header: "Next-Hop Relay",
      render: (r) => (
        <span className="font-mono text-xs text-text-secondary">
          {r.nexthop}
        </span>
      ),
    },
    {
      key: "tls_policy",
      header: "TLS Policy",
      render: (r) => <StatusBadge label={r.tls_policy} tone="ok" />,
    },
    {
      key: "backup_mx",
      header: "Backup MX",
      render: (r) => (
        <StatusBadge
          label={r.backup_mx ? "Spooling" : "Direct"}
          tone={r.backup_mx ? "warn" : "info"}
        />
      ),
    },
    {
      key: "act",
      header: t("common.actions"),
      render: (r) => (
        <button
          type="button"
          onClick={() => void handleDelete(r.id)}
          aria-label={`Delete transport ${r.pattern}`}
          className="inline-flex items-center gap-1 rounded border border-status-danger/40 px-2 py-1 text-xs font-medium text-status-danger hover:bg-status-danger/10"
        >
          <Trash2 className="h-3 w-3" />
          {t("common.delete")}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.transport_maps")}
        subtitle="Postfix transport_maps, DANE-Only Mandatory TLS & Backup MX Store-and-Forward"
        actions={
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncNow()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-accent-primary disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {syncing ? "Syncing..." : "Sync Postfix Maps"}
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
      {notice ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {notice}
        </div>
      ) : null}

      <PanelCard title="Add / Update Relay Route">
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="grid grid-cols-1 gap-2 sm:grid-cols-5 text-xs"
        >
          <input
            type="text"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            placeholder="partner.example.com"
            aria-label="Destination domain pattern"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 font-mono text-text-primary"
          />
          <input
            type="text"
            value={nexthop}
            onChange={(e) => setNexthop(e.target.value)}
            placeholder="smtp:[10.10.0.5]:25"
            aria-label="Next-hop relay transport"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 font-mono text-text-primary"
          />
          <select
            value={tlsPolicy}
            onChange={(e) =>
              setTlsPolicy(e.target.value as TransportRow["tls_policy"])
            }
            aria-label="Postfix TLS policy"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 text-text-primary"
          >
            <option value="dane-only">dane-only</option>
            <option value="dane">dane</option>
            <option value="verify">verify</option>
            <option value="encrypt">encrypt</option>
            <option value="may">may</option>
          </select>
          <label className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={backupMx}
              onChange={(e) => setBackupMx(e.target.checked)}
            />
            <span>Backup MX</span>
          </label>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent-primary px-3 py-2 font-semibold text-white hover:bg-accent-hover"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Route
          </button>
        </form>
      </PanelCard>

      <PanelCard
        title="Configured Relay & Transport Maps"
        icon={<Route className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={rows} columns={cols} getRowId={(r) => r.id} />
      </PanelCard>
    </div>
  );
};

export default TransportMapsPage;

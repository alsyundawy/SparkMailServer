/*
 * ArchiveEDiscoveryPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Archive, Download, Search } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

interface EDiscoveryHit {
  readonly message_id: string;
  readonly account_id: string;
  readonly from_addr: string;
  readonly subject: string;
  readonly snippet: string;
  readonly blob_sha256: string;
  readonly received_at: string;
}

const SAMPLE_HITS: ReadonlyArray<EDiscoveryHit> = [
  {
    message_id: "msg-demo-1",
    account_id: "acc-admin-01",
    from_addr: "legal@partner.example.com",
    subject: "Invoice & Contract Retention Compliance Archive",
    snippet: "Signed Master Services Agreement & quarterly invoice archive.",
    blob_sha256: "e3b0c44298fc1c149afbf4c8996fb924",
    received_at: "2026-11-27T08:30:00Z",
  },
];

const COLS: ReadonlyArray<DataColumn<EDiscoveryHit>> = [
  {
    key: "from_addr",
    header: "Sender",
    render: (r) => <span className="font-mono text-xs">{r.from_addr}</span>,
  },
  {
    key: "subject",
    header: "Subject & Excerpt",
    render: (r) => (
      <div className="min-w-0">
        <p className="font-medium text-xs text-text-primary">{r.subject}</p>
        <p className="text-[11px] text-text-secondary truncate max-w-md">
          {r.snippet}
        </p>
      </div>
    ),
  },
  {
    key: "blob_sha256",
    header: "SHA-256 Digest",
    render: (r) => (
      <span className="font-mono text-[11px] text-accent-text">
        {r.blob_sha256.slice(0, 16)}
      </span>
    ),
  },
  {
    key: "received_at",
    header: "Archived (UTC)",
    render: (r) => <span className="font-mono text-xs">{r.received_at}</span>,
  },
];

export const ArchiveEDiscoveryPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState("invoice");
  const [hits, setHits] = useState<ReadonlyArray<EDiscoveryHit>>(SAMPLE_HITS);
  const [searching, setSearching] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSearch = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    const q = query.trim();
    if (!apiEnabled) {
      const lower = q.toLowerCase();
      const matched = lower
        ? SAMPLE_HITS.filter(
            (h) =>
              h.subject.toLowerCase().includes(lower) ||
              h.from_addr.toLowerCase().includes(lower) ||
              h.snippet.toLowerCase().includes(lower),
          )
        : SAMPLE_HITS;
      setHits(matched);
      setNotice(
        `Found ${matched.length} matching compliance archive record(s).`,
      );
      return;
    }
    setSearching(true);
    try {
      const res = await apiFetch<{ hits?: EDiscoveryHit[] }>(
        `/api/v1/admin/ediscovery?q=${encodeURIComponent(q)}`,
      );
      const list = Array.isArray(res.hits) ? res.hits : [];
      setHits(list);
      setNotice(
        `Matched ${list.length} compliance archive record(s) for "${q || "*"}".`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "eDiscovery search failed",
      );
    } finally {
      setSearching(false);
    }
  };

  const handleExport = async () => {
    setErrorMsg(null);
    setNotice(null);
    const q = query.trim();
    if (!apiEnabled) {
      const blob = new Blob([JSON.stringify(hits, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ediscovery-preview-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Downloaded legal preview bundle for "${q}".`);
      return;
    }
    setExporting(true);
    try {
      const res = await fetch(
        `/api/v1/admin/ediscovery?q=${encodeURIComponent(q)}&export=zip`,
        {
          method: "GET",
          credentials: "same-origin",
        },
      );
      if (!res.ok) {
        throw new Error(`Export returned HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sparkmail-ediscovery-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Downloaded signed eDiscovery ZIP bundle for "${q || "*"}".`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Legal ZIP download failed",
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.archive_ediscovery")}
        subtitle="Compliance Journaling, Litigation Hold Locks & Legal ZIP/EML Export"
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
      <PanelCard
        title="Global eDiscovery Search & Export"
        icon={<Archive className="h-4 w-4 text-accent-primary" />}
      >
        <form
          onSubmit={(e) => void handleSearch(e)}
          className="flex flex-col gap-2 sm:flex-row mb-4"
        >
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search subject, sender, or body text..."
            aria-label="eDiscovery compliance search query"
            className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-primary"
          />
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-4 py-2 text-xs font-semibold text-text-primary hover:border-accent-primary"
          >
            <Search className="h-3.5 w-3.5" />
            {searching ? "Searching..." : "Search Archive"}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? "Building ZIP..." : "Export Legal ZIP"}
          </button>
        </form>
        <DataTable rows={hits} columns={COLS} getRowId={(r) => r.message_id} />
      </PanelCard>
    </div>
  );
};

export default ArchiveEDiscoveryPage;

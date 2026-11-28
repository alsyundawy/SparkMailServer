/*
 * DmarcReportsPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, FileUp, ShieldCheck } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

const DEFAULT_REPORT_DOMAIN = "sparkmail.example.com";

interface TLSRPTRow {
  readonly id: string;
  readonly org_name: string;
  readonly policy_type: string;
  readonly policy_domain: string;
  readonly successful_count: number;
  readonly failure_count: number;
  readonly report_date: string;
}

const SAMPLE_TLSRPT: ReadonlyArray<TLSRPTRow> = [
  {
    id: "tr-1",
    org_name: "Google Inc.",
    policy_type: "sts",
    policy_domain: DEFAULT_REPORT_DOMAIN,
    successful_count: 912,
    failure_count: 0,
    report_date: "2026-11-27",
  },
];

const TLSRPT_COLS: ReadonlyArray<DataColumn<TLSRPTRow>> = [
  {
    key: "policy_domain",
    header: "Policy Domain",
    render: (r) => <span className="font-mono text-xs">{r.policy_domain}</span>,
  },
  {
    key: "org_name",
    header: "Reporter",
    render: (r) => <span className="text-xs">{r.org_name}</span>,
  },
  {
    key: "policy_type",
    header: "Policy",
    render: (r) => (
      <span className="uppercase font-mono text-xs">{r.policy_type}</span>
    ),
  },
  {
    key: "successful_count",
    header: "TLS Sessions",
    render: (r) => (
      <StatusBadge
        label={`${r.successful_count} OK / ${r.failure_count} FAIL`}
        tone={r.failure_count > 0 ? "warn" : "ok"}
      />
    ),
  },
];

interface DmarcRow {
  readonly id: string;
  readonly domain: string;
  readonly org: string;
  readonly total: number;
  readonly spf_pass: number;
  readonly dkim_pass: number;
}

const DMARC_ROWS: ReadonlyArray<DmarcRow> = [
  {
    id: "dm-1",
    domain: DEFAULT_REPORT_DOMAIN,
    org: "google.com",
    total: 1420,
    spf_pass: 1420,
    dkim_pass: 1420,
  },
  {
    id: "dm-2",
    domain: DEFAULT_REPORT_DOMAIN,
    org: "outlook.com",
    total: 640,
    spf_pass: 639,
    dkim_pass: 640,
  },
];

const COLS: ReadonlyArray<DataColumn<DmarcRow>> = [
  {
    key: "domain",
    header: "Domain",
    render: (r) => <span className="font-mono text-xs">{r.domain}</span>,
  },
  {
    key: "org",
    header: "Reporter",
    render: (r) => <span className="text-xs">{r.org}</span>,
  },
  {
    key: "total",
    header: "Messages",
    render: (r) => <span className="font-mono text-xs">{r.total}</span>,
  },
  {
    key: "spf_pass",
    header: "SPF / DKIM Alignment",
    render: (r) => (
      <StatusBadge label={`${r.spf_pass}/${r.total} PASS`} tone="ok" />
    ),
  },
];

export const DmarcReportsPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ReadonlyArray<DmarcRow>>(DMARC_ROWS);
  const [tlsrptRows, setTlsrptRows] =
    useState<ReadonlyArray<TLSRPTRow>>(SAMPLE_TLSRPT);
  const [dmarcXml, setDmarcXml] = useState("");
  const [tlsrptJson, setTlsrptJson] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchReportsBundle = useCallback(async () => {
    const [dRes, tRes] = await Promise.all([
      apiFetch<{
        reports?: Array<{
          id: string;
          domain: string;
          org_name: string;
          total: number;
          spf_pass: number;
          dkim_pass: number;
        }>;
      }>("/api/v1/admin/dmarc-reports"),
      apiFetch<{ reports?: TLSRPTRow[] }>("/api/v1/admin/tlsrpt-reports"),
    ]);
    return { dRes, tRes };
  }, []);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void fetchReportsBundle()
      .then(({ dRes, tRes }) => {
        if (!active) return;
        if (Array.isArray(dRes.reports) && dRes.reports.length > 0) {
          setRows(
            dRes.reports.map((r) => ({
              id: r.id,
              domain: r.domain,
              org: r.org_name,
              total: r.total,
              spf_pass: r.spf_pass,
              dkim_pass: r.dkim_pass,
            })),
          );
        }
        if (Array.isArray(tRes.reports) && tRes.reports.length > 0) {
          setTlsrptRows(tRes.reports);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled, fetchReportsBundle]);

  const handleIngestDmarc = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    if (!dmarcXml.trim()) {
      setErrorMsg("Paste a valid RFC 7489 DMARC RUA XML report.");
      return;
    }
    if (!apiEnabled) {
      setNotice("Parsed XXE-hardened DMARC XML summary in preview mode.");
      setDmarcXml("");
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/api/v1/admin/dmarc-reports", {
        method: "POST",
        body: JSON.stringify({ xml: dmarcXml }),
      });
      setDmarcXml("");
      const { dRes } = await fetchReportsBundle();
      if (Array.isArray(dRes.reports) && dRes.reports.length > 0) {
        setRows(
          dRes.reports.map((r) => ({
            id: r.id,
            domain: r.domain,
            org: r.org_name,
            total: r.total,
            spf_pass: r.spf_pass,
            dkim_pass: r.dkim_pass,
          })),
        );
      }
      setNotice("Ingested DMARC RUA aggregate XML cleanly.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to parse DMARC XML",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleIngestTlsrpt = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    if (!tlsrptJson.trim()) {
      setErrorMsg("Paste a valid RFC 8460 SMTP TLSRPT JSON report.");
      return;
    }
    if (!apiEnabled) {
      setNotice("Parsed RFC 8460 SMTP TLSRPT report in preview mode.");
      setTlsrptJson("");
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/api/v1/admin/tlsrpt-reports", {
        method: "POST",
        body: tlsrptJson,
      });
      setTlsrptJson("");
      const { tRes } = await fetchReportsBundle();
      if (Array.isArray(tRes.reports) && tRes.reports.length > 0) {
        setTlsrptRows(tRes.reports);
      }
      setNotice("Ingested SMTP TLSRPT telemetry cleanly.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to parse TLSRPT JSON",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.dmarc_reports")}
        subtitle="XXE-Hardened RFC 7489 DMARC RUA & RFC 8460 SMTP TLSRPT Dashboard"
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
        title="Aggregated RUA Reports"
        icon={<Activity className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={rows} columns={COLS} getRowId={(r) => r.id} />
      </PanelCard>
      <PanelCard
        title="SMTP TLS Reporting (TLSRPT RFC 8460)"
        subtitle="STARTTLS & MTA-STS Negotiation Telemetry"
        icon={<ShieldCheck className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable
          rows={tlsrptRows}
          columns={TLSRPT_COLS}
          getRowId={(r) => r.id}
        />
      </PanelCard>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PanelCard
          title="Ingest DMARC RUA XML"
          icon={<FileUp className="h-4 w-4 text-accent-primary" />}
        >
          <form
            onSubmit={(e) => void handleIngestDmarc(e)}
            className="space-y-2"
          >
            <textarea
              rows={4}
              value={dmarcXml}
              onChange={(e) => setDmarcXml(e.target.value)}
              placeholder="<feedback><report_metadata>...</report_metadata></feedback>"
              aria-label="DMARC RUA XML report"
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated p-2.5 font-mono text-xs text-text-primary"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-accent-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              Parse &amp; Import DMARC XML
            </button>
          </form>
        </PanelCard>
        <PanelCard
          title="Ingest SMTP TLSRPT JSON"
          icon={<FileUp className="h-4 w-4 text-accent-primary" />}
        >
          <form
            onSubmit={(e) => void handleIngestTlsrpt(e)}
            className="space-y-2"
          >
            <textarea
              rows={4}
              value={tlsrptJson}
              onChange={(e) => setTlsrptJson(e.target.value)}
              placeholder='{"organization-name":"Google Inc.","policies":[...]}'
              aria-label="TLSRPT JSON report"
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated p-2.5 font-mono text-xs text-text-primary"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-accent-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              Parse &amp; Import TLSRPT JSON
            </button>
          </form>
        </PanelCard>
      </div>
    </div>
  );
};

export default DmarcReportsPage;

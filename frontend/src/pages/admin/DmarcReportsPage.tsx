import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, ShieldCheck } from "lucide-react";
import { apiFetch } from "../../lib/api";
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

interface DmarcReportsPageProps {
  readonly apiEnabled?: boolean;
}

export const DmarcReportsPage: React.FC<DmarcReportsPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ReadonlyArray<DmarcRow>>(DMARC_ROWS);
  const [tlsrptRows, setTlsrptRows] =
    useState<ReadonlyArray<TLSRPTRow>>(SAMPLE_TLSRPT);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void Promise.all([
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
    ])
      .then(([dRes, tRes]) => {
        if (!active) return;
        if (Array.isArray(dRes.reports)) {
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
  }, [apiEnabled]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.dmarc_reports")}
        subtitle="XXE-Hardened RFC 7489 DMARC RUA & RFC 8460 SMTP TLSRPT Dashboard"
      />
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
    </div>
  );
};

export default DmarcReportsPage;

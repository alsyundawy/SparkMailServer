import React from "react";
import { useTranslation } from "react-i18next";
import { Activity } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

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
    domain: "sparkmail.example.com",
    org: "google.com",
    total: 1420,
    spf_pass: 1420,
    dkim_pass: 1420,
  },
  {
    id: "dm-2",
    domain: "sparkmail.example.com",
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

export const DmarcReportsPage: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.dmarc_reports")}
        subtitle="XXE-Hardened RFC 7489 DMARC RUA XML Ingestion & Alignment Dashboard"
      />
      <PanelCard
        title="Aggregated RUA Reports"
        icon={<Activity className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={DMARC_ROWS} columns={COLS} getRowId={(r) => r.id} />
      </PanelCard>
    </div>
  );
};

export default DmarcReportsPage;

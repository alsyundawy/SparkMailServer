import React from "react";
import { useTranslation } from "react-i18next";
import { Route } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

interface TransportRow {
  readonly id: string;
  readonly pattern: string;
  readonly nexthop: string;
  readonly tls_policy: string;
  readonly backup_mx: boolean;
}

const TRANSPORTS: ReadonlyArray<TransportRow> = [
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

const COLS: ReadonlyArray<DataColumn<TransportRow>> = [
  {
    key: "pattern",
    header: "Destination Pattern",
    render: (r) => <span className="font-mono text-xs">{r.pattern}</span>,
  },
  {
    key: "nexthop",
    header: "Next-Hop Relay",
    render: (r) => (
      <span className="font-mono text-xs text-text-secondary">{r.nexthop}</span>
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
      <StatusBadge label={r.backup_mx ? "Spooling" : "Direct"} tone="info" />
    ),
  },
];

export const TransportMapsPage: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.transport_maps")}
        subtitle="Postfix transport_maps, DANE-Only Mandatory TLS & Backup MX Store-and-Forward"
      />
      <PanelCard
        title="Configured Relay & Transport Maps"
        icon={<Route className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={TRANSPORTS} columns={COLS} getRowId={(r) => r.id} />
      </PanelCard>
    </div>
  );
};

export default TransportMapsPage;

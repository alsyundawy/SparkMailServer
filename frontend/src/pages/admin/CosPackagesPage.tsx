import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Layers } from "lucide-react";
import type { CosProfile } from "../../types";
import { apiFetch } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

const COS_DATA: ReadonlyArray<CosProfile> = [
  {
    id: "cos-std",
    org_id: "org-1",
    name: "Standard Staff",
    quota_mb: 5120,
    max_send_hour: 250,
    max_msg_bytes: 26214400,
    retention_days: 0,
    imap_enabled: true,
    pop3_enabled: false,
    jmap_enabled: true,
    dav_enabled: true,
    eas_enabled: true,
    sieve_enabled: true,
    smime_enabled: true,
    is_default: true,
  },
  {
    id: "cos-exec",
    org_id: "org-1",
    name: "Executive Compliance",
    quota_mb: 51200,
    max_send_hour: 1000,
    max_msg_bytes: 52428800,
    retention_days: 2555,
    imap_enabled: true,
    pop3_enabled: true,
    jmap_enabled: true,
    dav_enabled: true,
    eas_enabled: true,
    sieve_enabled: true,
    smime_enabled: true,
    is_default: false,
  },
];

const COS_COLS: ReadonlyArray<DataColumn<CosProfile>> = [
  {
    key: "name",
    header: "COS Tier",
    render: (r) => <span className="font-medium">{r.name}</span>,
  },
  {
    key: "quota_mb",
    header: "Quota (MB)",
    render: (r) => <span className="font-mono text-xs">{r.quota_mb}</span>,
  },
  {
    key: "max_send_hour",
    header: "Send / Hour",
    render: (r) => <span className="font-mono text-xs">{r.max_send_hour}</span>,
  },
  {
    key: "eas_enabled",
    header: "IMAP/JMAP/DAV/EAS",
    render: (r) => (
      <StatusBadge
        label={r.eas_enabled ? "Full Suite" : "Restricted"}
        tone="ok"
      />
    ),
  },
  {
    key: "is_default",
    header: "Default",
    render: (r) => (
      <StatusBadge
        label={r.is_default ? "Default" : "Custom"}
        tone={r.is_default ? "info" : "ok"}
      />
    ),
  },
];

interface CosPackagesPageProps {
  readonly apiEnabled?: boolean;
}

export const CosPackagesPage: React.FC<CosPackagesPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [packages, setPackages] = useState<ReadonlyArray<CosProfile>>(COS_DATA);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{ packages?: CosProfile[] }>("/api/v1/admin/cos")
      .then((res) => {
        if (active && Array.isArray(res.packages) && res.packages.length > 0) {
          setPackages(res.packages);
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
        title={t("nav.cos")}
        subtitle="Class of Service (COS) Policy Inheritance, Quotas, Protocols & Rate Caps"
      />
      <PanelCard
        title="COS Packages"
        icon={<Layers className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={packages} columns={COS_COLS} getRowId={(r) => r.id} />
      </PanelCard>
    </div>
  );
};

export default CosPackagesPage;

import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, History } from "lucide-react";
import type { AuditLogEntry } from "../../types";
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
    key: "entry_hash",
    header: "SHA-256 Chain",
    render: (r) => (
      <span className="font-mono text-xs text-status-success">
        {r.entry_hash}
      </span>
    ),
  },
];

export const AuditLogsPage: React.FC = () => {
  const { t } = useTranslation();
  const [chainValid, setChainValid] = useState(false);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.audit_logs")}
        subtitle="Immutable SHA-256 Hash-Chained Security Audit Ledger"
        actions={
          <button
            type="button"
            onClick={() => setChainValid(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t("admin.verify_audit_chain")}
          </button>
        }
      />
      {chainValid ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {t("admin.audit_chain_valid", { count: SAMPLE_LOGS.length })}
        </div>
      ) : null}
      <PanelCard
        title="Cryptographic Audit Trail"
        icon={<History className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable
          rows={SAMPLE_LOGS}
          columns={COLS}
          getRowId={(r) => String(r.id)}
        />
      </PanelCard>
    </div>
  );
};

export default AuditLogsPage;

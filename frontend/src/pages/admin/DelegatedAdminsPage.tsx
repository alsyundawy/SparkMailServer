import React from "react";
import { useTranslation } from "react-i18next";
import { UserCheck } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

interface RoleGrantRow {
  readonly id: string;
  readonly account: string;
  readonly role: string;
  readonly scope: string;
  readonly mfa: boolean;
}

const ROLE_GRANTS: ReadonlyArray<RoleGrantRow> = [
  {
    id: "rg-1",
    account: "postmaster@sparkmail.local",
    role: "global_admin",
    scope: "Global Cluster",
    mfa: true,
  },
  {
    id: "rg-2",
    account: "alice@sparkmail.example.com",
    role: "domain_admin",
    scope: "sparkmail.example.com",
    mfa: true,
  },
  {
    id: "rg-3",
    account: "finance-audit@sparkmail.example.com",
    role: "auditor",
    scope: "Read-Only eDiscovery & Logs",
    mfa: true,
  },
];

const COLS: ReadonlyArray<DataColumn<RoleGrantRow>> = [
  {
    key: "account",
    header: "Administrator",
    render: (r) => <span className="font-mono text-xs">{r.account}</span>,
  },
  {
    key: "role",
    header: "RBAC Role",
    render: (r) => <StatusBadge label={r.role} tone="info" />,
  },
  {
    key: "scope",
    header: "Delegated Scope",
    render: (r) => <span className="text-xs">{r.scope}</span>,
  },
  {
    key: "mfa",
    header: "TOTP/WebAuthn",
    render: (r) => (
      <StatusBadge
        label={r.mfa ? "Verified" : "Unenrolled"}
        tone={r.mfa ? "ok" : "warn"}
      />
    ),
  },
];

export const DelegatedAdminsPage: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.delegated_admins")}
        subtitle="6-Role RBAC Matrix with Anti-IDOR Scope Enforcement (CWE-639)"
      />
      <PanelCard
        title="Scoped Administrative Grants"
        icon={<UserCheck className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={ROLE_GRANTS} columns={COLS} getRowId={(r) => r.id} />
      </PanelCard>
    </div>
  );
};

export default DelegatedAdminsPage;

import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Eye, Users } from "lucide-react";
import type { MailboxAccount } from "../../types";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";
import { AccountXRayDrawer } from "../../components/AccountXRayDrawer";

const SAMPLE_ACCOUNTS: ReadonlyArray<MailboxAccount> = [
  {
    id: "acc-1",
    org_id: "org-1",
    domain_id: "dom-1",
    email: "alice@sparkmail.example.com",
    local_part: "alice",
    display_name: "Alice Wijaya",
    role: "domain_admin",
    locale: "en",
    theme: "dark",
    status: "active",
    quota_mb: 10240,
    used_mb: 1420.5,
    outbound_limit_hour: 500,
    totp_enabled: true,
    litigation_hold: false,
    created_at: "2026-11-27T00:00:00Z",
  },
  {
    id: "acc-2",
    org_id: "org-1",
    domain_id: "dom-1",
    email: "finance-audit@sparkmail.example.com",
    local_part: "finance-audit",
    display_name: "Finance Compliance",
    role: "auditor",
    locale: "id",
    theme: "dark",
    status: "active",
    quota_mb: 20480,
    used_mb: 5110.0,
    outbound_limit_hour: 250,
    totp_enabled: true,
    litigation_hold: true,
    created_at: "2026-11-27T00:00:00Z",
  },
];

export const AccountsPage: React.FC = () => {
  const { t } = useTranslation();
  const [xrayAccount, setXrayAccount] = useState<MailboxAccount | null>(null);

  const columns: ReadonlyArray<DataColumn<MailboxAccount>> = [
    {
      key: "email",
      header: "Mailbox",
      render: (r) => <span className="font-mono text-xs">{r.email}</span>,
    },
    {
      key: "display_name",
      header: "Name",
      render: (r) => <span>{r.display_name}</span>,
    },
    {
      key: "role",
      header: "Role",
      render: (r) => <StatusBadge label={r.role} tone="info" />,
    },
    {
      key: "litigation_hold",
      header: t("admin.litigation_hold"),
      render: (r) => (
        <StatusBadge
          label={r.litigation_hold ? "HOLD" : "Normal"}
          tone={r.litigation_hold ? "warn" : "ok"}
        />
      ),
    },
    {
      key: "xray",
      header: t("common.actions"),
      render: (r) => (
        <button
          type="button"
          onClick={() => setXrayAccount(r)}
          className="inline-flex items-center gap-1 rounded-md border border-border-subtle px-2 py-1 text-xs hover:border-accent-primary"
        >
          <Eye className="h-3 w-3" />
          X-Ray
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.accounts")}
        subtitle="Mailbox Directory, Argon2id Hashing, COS Overrides & Account X-Ray"
      />
      <PanelCard
        title="Mailbox Directory"
        icon={<Users className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable
          rows={SAMPLE_ACCOUNTS}
          columns={columns}
          getRowId={(r) => r.id}
        />
      </PanelCard>
      <AccountXRayDrawer
        account={xrayAccount}
        onClose={() => setXrayAccount(null)}
      />
    </div>
  );
};

export default AccountsPage;

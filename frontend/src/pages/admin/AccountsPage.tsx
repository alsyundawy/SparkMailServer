import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Eye, Users } from "lucide-react";
import type { MailboxAccount } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";
import { AccountXRayDrawer } from "../../components/AccountXRayDrawer";
import { BulkCSVAndImapSyncPanel } from "../../components/admin/AccountsOpsPanels";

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

interface AccountsPageProps {
  readonly apiEnabled?: boolean;
  readonly onImpersonateAccount?: (account: MailboxAccount) => void;
}

export const AccountsPage: React.FC<AccountsPageProps> = ({
  apiEnabled = false,
  onImpersonateAccount,
}) => {
  const { t } = useTranslation();
  const [accounts, setAccounts] =
    useState<ReadonlyArray<MailboxAccount>>(SAMPLE_ACCOUNTS);
  const [xrayAccount, setXrayAccount] = useState<MailboxAccount | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mapAccountsResponse = useCallback(
    (
      rows: Array<{
        id: string;
        org_id: string;
        domain_id: string;
        email: string;
        display_name: string;
        role: MailboxAccount["role"];
        status: MailboxAccount["status"];
        quota_override_mb: number;
        outbound_limit_hour?: number;
        ratelimit_burst?: number;
        must_change_password?: boolean;
        litigation_hold: boolean;
      }>,
    ): MailboxAccount[] =>
      rows.map((a) => ({
        id: a.id,
        org_id: a.org_id,
        domain_id: a.domain_id,
        email: a.email,
        local_part: a.email.split("@")[0] ?? a.email,
        display_name: a.display_name,
        role: a.role,
        locale: "en",
        theme: "dark",
        status: a.status,
        quota_mb: a.quota_override_mb > 0 ? a.quota_override_mb : 10240,
        used_mb: 0,
        outbound_limit_hour: a.outbound_limit_hour ?? 500,
        ratelimit_burst: a.ratelimit_burst ?? 30,
        must_change_password: Boolean(a.must_change_password),
        totp_enabled: true,
        litigation_hold: a.litigation_hold,
        created_at: new Date().toISOString(),
      })),
    [],
  );

  const reloadAccounts = useCallback(async () => {
    if (!apiEnabled) return;
    try {
      const res = await apiFetch<{
        accounts?: Parameters<typeof mapAccountsResponse>[0];
      }>("/api/v1/admin/accounts");
      if (Array.isArray(res.accounts)) {
        setAccounts(mapAccountsResponse(res.accounts));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to load mailboxes",
      );
    }
  }, [apiEnabled, mapAccountsResponse]);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{
      accounts?: Parameters<typeof mapAccountsResponse>[0];
    }>("/api/v1/admin/accounts")
      .then((res) => {
        if (active && Array.isArray(res.accounts)) {
          setAccounts(mapAccountsResponse(res.accounts));
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError ? err.message : "Failed to load mailboxes",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled, mapAccountsResponse]);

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
      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium"
        >
          {errorMsg}
        </div>
      ) : null}
      <PanelCard
        title="Mailbox Directory"
        icon={<Users className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={accounts} columns={columns} getRowId={(r) => r.id} />
      </PanelCard>
      <BulkCSVAndImapSyncPanel
        apiEnabled={apiEnabled}
        accounts={accounts}
        onReload={() => void reloadAccounts()}
      />
      <AccountXRayDrawer
        account={xrayAccount}
        apiEnabled={apiEnabled}
        onClose={() => setXrayAccount(null)}
        onImpersonate={(acc) => {
          onImpersonateAccount?.(acc);
          setXrayAccount(null);
        }}
      />
    </div>
  );
};

export default AccountsPage;

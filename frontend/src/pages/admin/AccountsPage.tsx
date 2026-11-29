import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Eye, MailOpen, Pencil, Users, X } from "lucide-react";
import type { CosProfile, MailboxAccount } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";
import { AccountXRayDrawer } from "../../components/AccountXRayDrawer";
import { BulkCSVAndImapSyncPanel } from "../../components/admin/AccountsOpsPanels";
import { AdminViewMailModal } from "../../components/admin/AdminViewMailModal";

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
  const [viewMailAccount, setViewMailAccount] = useState<MailboxAccount | null>(
    null,
  );
  const [editingAccount, setEditingAccount] = useState<MailboxAccount | null>(
    null,
  );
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
      key: "actions",
      header: t("common.actions"),
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEditingAccount(r)}
            className="inline-flex items-center gap-1 rounded-md border border-border-subtle px-2 py-1 text-xs hover:border-accent-primary"
            title="Edit Mailbox"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setViewMailAccount(r)}
            className="inline-flex items-center gap-1 rounded-md border border-border-subtle px-2 py-1 text-xs hover:border-accent-primary"
            title={t("admin.view_mail_title", "Zimbra View Mail (Read-Only)")}
          >
            <MailOpen className="h-3 w-3" />
            {t("admin.view_mail_short", "View Mail")}
          </button>
          <button
            type="button"
            onClick={() => setXrayAccount(r)}
            className="inline-flex items-center gap-1 rounded-md border border-border-subtle px-2 py-1 text-xs hover:border-accent-primary"
            title="Account X-Ray"
          >
            <Eye className="h-3 w-3" />
            X-Ray
          </button>
        </div>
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
        onViewMail={(acc) => {
          setXrayAccount(null);
          setViewMailAccount(acc);
        }}
        onImpersonate={(acc) => {
          onImpersonateAccount?.(acc);
          setXrayAccount(null);
        }}
      />
      <AdminViewMailModal
        account={viewMailAccount}
        apiEnabled={apiEnabled}
        onClose={() => setViewMailAccount(null)}
      />
      {editingAccount ? (
        <EditMailboxModal
          account={editingAccount}
          apiEnabled={apiEnabled}
          onClose={() => setEditingAccount(null)}
          onSaved={() => {
            setEditingAccount(null);
            void reloadAccounts();
          }}
        />
      ) : null}
    </div>
  );
};

interface EditMailboxModalProps {
  readonly account: MailboxAccount;
  readonly apiEnabled: boolean;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}

const EditMailboxModal: React.FC<EditMailboxModalProps> = ({
  account,
  apiEnabled,
  onClose,
  onSaved,
}) => {
  const [displayName, setDisplayName] = useState(account.display_name ?? "");
  const [status, setStatus] = useState<MailboxAccount["status"]>(
    account.status,
  );
  const [quotaMB, setQuotaMB] = useState(account.quota_mb);
  const [outboundLimit, setOutboundLimit] = useState(
    account.outbound_limit_hour,
  );
  const [rateLimitBurst, setRateLimitBurst] = useState(account.ratelimit_burst);
  const [litigationHold, setLitigationHold] = useState(account.litigation_hold);
  const [mustChangePassword, setMustChangePassword] = useState(
    account.must_change_password,
  );
  const [cosList, setCosList] = useState<ReadonlyArray<CosProfile>>([]);
  const [cosID, setCosID] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return;
    void apiFetch<{ packages?: CosProfile[] }>("/api/v1/admin/cos")
      .then((res) => {
        if (Array.isArray(res.packages)) {
          setCosList(res.packages);
        }
      })
      .catch(() => {});
  }, [apiEnabled]);

  const submitAccountUpdate = async (
    body: Record<string, unknown>,
  ): Promise<void> => {
    try {
      await apiFetch(`/api/v1/admin/accounts/${account.id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      });
      onSaved();
    } catch (error) {
      setErr(
        error instanceof APIError ? error.message : "Failed to update mailbox",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    setErr(null);
    const body = {
      display_name: (displayName ?? "").trim(),
      cos_id: cosID,
      status,
      quota_override_mb: Number(quotaMB),
      outbound_limit_hour: Number(outboundLimit),
      ratelimit_burst: Number(rateLimitBurst),
      litigation_hold: litigationHold,
      must_change_password: mustChangePassword,
    };
    if (apiEnabled) {
      submitAccountUpdate(body).catch(() => undefined);
    } else {
      onSaved();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-xl border border-border-subtle bg-bg-surface p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-border-subtle pb-3">
          <div>
            <h3 className="text-sm font-semibold text-text-primary">
              Edit Mailbox
            </h3>
            <p className="text-[11px] font-mono text-text-secondary">
              {account.email}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-text-secondary hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {err ? (
          <div className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger">
            {err}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="edit-acc-name"
              className="block text-xs font-medium text-text-secondary mb-1"
            >
              Display Name
            </label>
            <input
              id="edit-acc-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-acc-cos"
                className="block text-xs font-medium text-text-secondary mb-1"
              >
                Class of Service (COS)
              </label>
              <select
                id="edit-acc-cos"
                value={cosID}
                onChange={(e) => setCosID(e.target.value)}
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
              >
                <option value="">Default (Inherited)</option>
                {cosList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="edit-acc-status"
                className="block text-xs font-medium text-text-secondary mb-1"
              >
                Account Status
              </label>
              <select
                id="edit-acc-status"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as MailboxAccount["status"])
                }
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
              >
                <option value="active">Active</option>
                <option value="locked">Locked</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="edit-acc-quota"
                className="block text-xs font-medium text-text-secondary mb-1"
              >
                Quota (MB)
              </label>
              <input
                id="edit-acc-quota"
                type="number"
                min="0"
                value={quotaMB}
                onChange={(e) => setQuotaMB(Number(e.target.value))}
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
              />
            </div>
            <div>
              <label
                htmlFor="edit-acc-outbound"
                className="block text-xs font-medium text-text-secondary mb-1"
              >
                Limit (msg/hr)
              </label>
              <input
                id="edit-acc-outbound"
                type="number"
                min="0"
                value={outboundLimit}
                onChange={(e) => setOutboundLimit(Number(e.target.value))}
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
              />
            </div>
            <div>
              <label
                htmlFor="edit-acc-burst"
                className="block text-xs font-medium text-text-secondary mb-1"
              >
                Burst Limit
              </label>
              <input
                id="edit-acc-burst"
                type="number"
                min="0"
                value={rateLimitBurst}
                onChange={(e) => setRateLimitBurst(Number(e.target.value))}
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1 border-t border-border-subtle">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary">
              <input
                type="checkbox"
                checked={litigationHold}
                onChange={(e) => setLitigationHold(e.target.checked)}
                className="rounded border-border-subtle text-accent-primary"
              />
              Litigation Hold (Blocks Hard Mailbox Purge)
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary">
              <input
                type="checkbox"
                checked={mustChangePassword}
                onChange={(e) => setMustChangePassword(e.target.checked)}
                className="rounded border-border-subtle text-accent-primary"
              />
              Force Password Reset on Next Login
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border-subtle">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-text-secondary hover:text-text-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-accent-primary px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-primary/90 disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AccountsPage;

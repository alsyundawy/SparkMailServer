/*
 * DelegatedAdminsPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ShieldPlus, UserCheck, UserMinus } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import type { MailDomainItem, UserRole } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

interface DelegatedAccountRow {
  readonly id: string;
  readonly email: string;
  readonly display_name?: string;
  readonly role: UserRole;
  readonly status: string;
  readonly domain_id: string;
  readonly domain_name?: string;
  readonly mfa: boolean;
}

const ADMIN_ROLES: ReadonlyArray<{
  readonly value: UserRole;
  readonly label: string;
}> = [
  { value: "global_admin", label: "global_admin (Cluster Full)" },
  { value: "domain_admin", label: "domain_admin (Scoped Domain)" },
  { value: "inbox_manager", label: "inbox_manager (Shared Mail)" },
  { value: "helpdesk", label: "helpdesk (Support & Reset)" },
  { value: "auditor", label: "auditor (Read-Only Compliance)" },
];

const SAMPLE_ADMINS: ReadonlyArray<DelegatedAccountRow> = [
  {
    id: "acc-admin-01",
    email: "postmaster@sparkmail.local",
    role: "global_admin",
    status: "active",
    domain_id: "dom-default",
    domain_name: "Global Cluster",
    mfa: true,
  },
];

export const DelegatedAdminsPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
  account,
}) => {
  const { t } = useTranslation();
  const [admins, setAdmins] =
    useState<ReadonlyArray<DelegatedAccountRow>>(SAMPLE_ADMINS);
  const [accounts, setAccounts] =
    useState<ReadonlyArray<DelegatedAccountRow>>(SAMPLE_ADMINS);
  const [domains, setDomains] = useState<ReadonlyArray<MailDomainItem>>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [assignRole, setAssignRole] = useState<UserRole>("domain_admin");
  const [assignDomainId, setAssignDomainId] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const canMutate = !account || account.role === "global_admin";

  const fetchGrants = useCallback(async () => {
    return apiFetch<{
      admins?: DelegatedAccountRow[];
      accounts?: DelegatedAccountRow[];
      domains?: MailDomainItem[];
    }>("/api/v1/admin/delegated-admins");
  }, []);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void fetchGrants()
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res.admins)) setAdmins(res.admins);
        if (Array.isArray(res.accounts)) {
          setAccounts(res.accounts);
          const first =
            res.accounts.find((a) => a.role === "user") ?? res.accounts[0];
          setSelectedAccountId((prev) => prev || first?.id || "");
        }
        if (Array.isArray(res.domains)) {
          setDomains(res.domains);
          const firstDom = res.domains[0];
          setAssignDomainId((prev) => prev || firstDom?.id || "");
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError
              ? err.message
              : "Failed to load admin grants",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled, fetchGrants]);

  const updateAccountRole = async (
    targetId: string,
    role: UserRole,
    domainId = "",
  ) => {
    setErrorMsg(null);
    setNotice(null);
    if (!canMutate) {
      setErrorMsg("Only global_admin can modify RBAC delegations.");
      return;
    }
    if (!apiEnabled) {
      setAdmins((prev) => {
        if (role === "user") return prev.filter((a) => a.id !== targetId);
        const existing = prev.find((a) => a.id === targetId);
        if (existing) {
          return prev.map((a) => (a.id === targetId ? { ...a, role } : a));
        }
        const cand = accounts.find((a) => a.id === targetId);
        return cand ? [...prev, { ...cand, role }] : prev;
      });
      setNotice(`Updated preview RBAC role to ${role}.`);
      return;
    }
    setBusyId(targetId);
    try {
      await apiFetch(`/api/v1/admin/delegated-admins/${targetId}`, {
        method: "PUT",
        body: JSON.stringify({ role, domain_id: domainId }),
      });
      const refreshed = await fetchGrants();
      if (Array.isArray(refreshed.admins)) setAdmins(refreshed.admins);
      if (Array.isArray(refreshed.accounts)) setAccounts(refreshed.accounts);
      setNotice(`Updated account role to ${role} & recorded SHA-256 audit.`);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to update role",
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleGrantSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedAccountId) return;
    void updateAccountRole(
      selectedAccountId,
      assignRole,
      assignRole === "domain_admin" || assignRole === "inbox_manager"
        ? assignDomainId
        : "",
    );
  };

  const cols: ReadonlyArray<DataColumn<DelegatedAccountRow>> = [
    {
      key: "email",
      header: "Administrator",
      render: (r) => (
        <div className="min-w-0">
          <p className="font-mono text-xs text-text-primary">{r.email}</p>
          {r.display_name ? (
            <p className="text-[11px] text-text-muted">{r.display_name}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "role",
      header: "RBAC Role",
      render: (r) => (
        <select
          aria-label={`Change role for ${r.email}`}
          value={r.role}
          disabled={!canMutate || busyId === r.id}
          onChange={(e) =>
            void updateAccountRole(
              r.id,
              e.target.value as UserRole,
              r.domain_id,
            )
          }
          className="rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 text-xs font-mono text-text-primary"
        >
          {ADMIN_ROLES.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.value}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: "domain_name",
      header: "Delegated Scope",
      render: (r) => (
        <span className="text-xs text-text-secondary">
          {r.role === "global_admin"
            ? "Global Cluster"
            : r.domain_name || r.domain_id || "Global"}
        </span>
      ),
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
    {
      key: "actions",
      header: t("common.actions"),
      render: (r) => (
        <button
          type="button"
          disabled={!canMutate || busyId === r.id}
          onClick={() => void updateAccountRole(r.id, "user", r.domain_id)}
          className="inline-flex items-center gap-1 rounded border border-status-danger/40 px-2 py-1 text-xs font-medium text-status-danger hover:bg-status-danger/10 disabled:opacity-40"
        >
          <UserMinus className="h-3 w-3" />
          Revoke
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.delegated_admins")}
        subtitle="6-Role RBAC Matrix with Anti-IDOR Scope Enforcement (CWE-639)"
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
        title="Grant or Delegate Administrative Role"
        icon={<ShieldPlus className="h-4 w-4 text-accent-primary" />}
      >
        <form
          onSubmit={handleGrantSubmit}
          className="grid grid-cols-1 gap-2 sm:grid-cols-4 text-xs"
        >
          <select
            value={selectedAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            aria-label="Account to promote"
            disabled={!canMutate}
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 font-mono text-text-primary"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.email} ({a.role})
              </option>
            ))}
          </select>
          <select
            value={assignRole}
            onChange={(e) => setAssignRole(e.target.value as UserRole)}
            aria-label="Target RBAC role"
            disabled={!canMutate}
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 text-text-primary"
          >
            {ADMIN_ROLES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <select
            value={assignDomainId}
            onChange={(e) => setAssignDomainId(e.target.value)}
            aria-label="Domain scope"
            disabled={
              !canMutate ||
              (assignRole !== "domain_admin" && assignRole !== "inbox_manager")
            }
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 text-text-primary disabled:opacity-50"
          >
            {domains.length === 0 ? (
              <option value="">Account home domain</option>
            ) : (
              domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.domain_name}
                </option>
              ))
            )}
          </select>
          <button
            type="submit"
            disabled={!canMutate || !selectedAccountId || busyId !== null}
            className="rounded-lg bg-accent-primary px-3 py-2 font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
          >
            Apply Role Grant
          </button>
        </form>
      </PanelCard>

      <PanelCard
        title="Scoped Administrative Grants"
        icon={<UserCheck className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={admins} columns={cols} getRowId={(r) => r.id} />
      </PanelCard>
    </div>
  );
};

export default DelegatedAdminsPage;

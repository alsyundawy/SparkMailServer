import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FolderKanban, Plus, Upload } from "lucide-react";
import type { DistributionListItem } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

const INITIAL_LISTS: DistributionListItem[] = [
  {
    id: "dl-1",
    domain_id: "dom-1",
    address: "engineering@sparkmail.example.com",
    display_name: "Engineering Team",
    dl_type: "static",
    moderation_mode: "open",
    members_count: 14,
    active: true,
  },
  {
    id: "dl-2",
    domain_id: "dom-1",
    address: "all-staff@sparkmail.example.com",
    display_name: "All Active Employees (Dynamic, Excludes Rooms)",
    dl_type: "dynamic",
    moderation_mode: "moderated",
    members_count: 120,
    active: true,
  },
];

const DL_COLS: ReadonlyArray<DataColumn<DistributionListItem>> = [
  {
    key: "address",
    header: "List Address",
    render: (r) => <span className="font-mono text-xs">{r.address}</span>,
  },
  {
    key: "display_name",
    header: "Display Name",
    render: (r) => <span>{r.display_name}</span>,
  },
  {
    key: "dl_type",
    header: "Type",
    render: (r) => (
      <StatusBadge
        label={r.dl_type}
        tone={r.dl_type === "dynamic" ? "info" : "ok"}
      />
    ),
  },
  {
    key: "moderation_mode",
    header: "Moderation",
    render: (r) => (
      <span className="text-xs font-mono">{r.moderation_mode}</span>
    ),
  },
  {
    key: "members_count",
    header: "Members",
    render: (r) => (
      <span className="font-mono text-xs text-text-secondary">
        {r.members_count}
      </span>
    ),
  },
];

interface DistributionListsPageProps {
  readonly apiEnabled?: boolean;
}

export const DistributionListsPage: React.FC<DistributionListsPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [lists, setLists] = useState(INITIAL_LISTS);
  const [domainID, setDomainID] = useState("dom-1");
  const [domains, setDomains] = useState<
    Array<{ id: string; domain_name: string }>
  >([]);
  const [addr, setAddr] = useState("");
  const [dlType, setDlType] = useState<"static" | "dynamic">("static");
  const [selectedDL, setSelectedDL] = useState(INITIAL_LISTS[0].id);
  const [memberCSV, setMemberCSV] = useState(
    "alice@sparkmail.example.com,member\nbob@sparkmail.example.com,owner",
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void Promise.all([
      apiFetch<{ lists?: DistributionListItem[] }>(
        "/api/v1/admin/distribution-lists",
      ),
      apiFetch<{ domains?: Array<{ id: string; domain_name: string }> }>(
        "/api/v1/admin/mail-domains",
      ),
    ])
      .then(([dlRes, domRes]) => {
        if (!active) return;
        if (Array.isArray(dlRes.lists) && dlRes.lists.length > 0) {
          setLists(dlRes.lists);
          setSelectedDL(dlRes.lists[0].id);
        }
        if (Array.isArray(domRes.domains) && domRes.domains.length > 0) {
          setDomains(domRes.domains);
          setDomainID(domRes.domains[0].id);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const addList = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    const trimmed = addr.trim().toLowerCase();
    if (!trimmed.includes("@")) return;
    if (apiEnabled) {
      try {
        const created = await apiFetch<DistributionListItem>(
          "/api/v1/admin/distribution-lists",
          {
            method: "POST",
            body: JSON.stringify({
              domain_id: domainID,
              address: trimmed,
              display_name: trimmed,
              dl_type: dlType,
            }),
          },
        );
        setLists((prev) => [{ ...created, members_count: 0 }, ...prev]);
        setSelectedDL(created.id);
        setAddr("");
        setNotice(`Created distribution list ${trimmed}.`);
        return;
      } catch (err) {
        setErrorMsg(
          err instanceof APIError
            ? err.message
            : "Failed to create distribution list",
        );
        return;
      }
    }
    const id = `dl-${Date.now()}`;
    setLists((prev) => [
      {
        ...INITIAL_LISTS[0],
        id,
        domain_id: domainID,
        address: trimmed,
        display_name: trimmed,
        dl_type: dlType,
        members_count: 1,
      },
      ...prev,
    ]);
    setSelectedDL(id);
    setAddr("");
  };

  const changeModeration = async (
    dlId: string,
    mode: DistributionListItem["moderation_mode"],
  ) => {
    setErrorMsg(null);
    if (apiEnabled) {
      try {
        await apiFetch(`/api/v1/admin/distribution-lists/${dlId}`, {
          method: "PATCH",
          body: JSON.stringify({ moderation_mode: mode }),
        });
      } catch (err) {
        setErrorMsg(
          err instanceof APIError
            ? err.message
            : "Failed updating moderation mode",
        );
        return;
      }
    }
    setLists((prev) =>
      prev.map((d) => (d.id === dlId ? { ...d, moderation_mode: mode } : d)),
    );
    setNotice(`Updated moderation policy to ${mode}.`);
  };

  const importMembersCSV = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedDL) return;
    if (!apiEnabled) {
      setNotice("Simulated CSV distribution list member import.");
      return;
    }
    try {
      const res = await apiFetch<{ imported?: number }>(
        `/api/v1/admin/distribution-lists/${selectedDL}/import-csv`,
        {
          method: "POST",
          body: JSON.stringify({ csv_text: memberCSV }),
        },
      );
      setNotice(`Imported ${res.imported ?? 0} list member(s).`);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "CSV member import failed",
      );
    }
  };

  const cols: ReadonlyArray<DataColumn<DistributionListItem>> = [
    ...DL_COLS,
    {
      key: "mod_ctrl",
      header: "Policy",
      render: (r) => (
        <select
          aria-label={`Moderation policy for ${r.address}`}
          value={r.moderation_mode}
          onChange={(e) =>
            void changeModeration(
              r.id,
              e.target.value as DistributionListItem["moderation_mode"],
            )
          }
          className="rounded border border-border-subtle bg-bg-elevated px-2 py-1 text-xs"
        >
          <option value="open">open</option>
          <option value="members_only">members_only</option>
          <option value="moderated">moderated</option>
        </select>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.distribution_lists")}
        subtitle="Static & Dynamic Distribution Lists with Moderation Enforcement & RFC 8058 One-Click Unsubscribe"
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
      <PanelCard title="Create Distribution List">
        <form
          onSubmit={(e) => void addList(e)}
          className="flex flex-col gap-2 sm:flex-row"
        >
          {domains.length > 0 && (
            <select
              value={domainID}
              onChange={(e) => setDomainID(e.target.value)}
              aria-label="Target domain"
              className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 text-xs"
            >
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.domain_name}
                </option>
              ))}
            </select>
          )}
          <input
            type="email"
            value={addr}
            onChange={(e) => setAddr(e.target.value)}
            placeholder="sales@sparkmail.example.com"
            aria-label="Distribution list email address"
            className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-mono text-text-primary outline-none focus:border-accent-primary"
          />
          <select
            value={dlType}
            onChange={(e) => setDlType(e.target.value as "static" | "dynamic")}
            aria-label="List type"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 text-xs"
          >
            <option value="static">static</option>
            <option value="dynamic">dynamic</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("common.create")}
          </button>
        </form>
      </PanelCard>
      <PanelCard
        title="Configured Distribution Lists"
        icon={<FolderKanban className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={lists} columns={cols} getRowId={(r) => r.id} />
      </PanelCard>
      <PanelCard
        title="Bulk CSV Member Import"
        subtitle="Add email,role lines directly into an existing Distribution List"
        icon={<Upload className="h-4 w-4 text-accent-primary" />}
      >
        <form
          onSubmit={(e) => void importMembersCSV(e)}
          className="space-y-2 text-xs"
        >
          <select
            value={selectedDL}
            onChange={(e) => setSelectedDL(e.target.value)}
            aria-label="Target distribution list"
            className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono"
          >
            {lists.map((d) => (
              <option key={d.id} value={d.id}>
                {d.address}
              </option>
            ))}
          </select>
          <textarea
            rows={3}
            value={memberCSV}
            onChange={(e) => setMemberCSV(e.target.value)}
            aria-label="Member CSV rows"
            className="w-full rounded-lg border border-border-subtle bg-bg-elevated p-2 font-mono"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-white hover:bg-accent-hover"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Members CSV
          </button>
        </form>
      </PanelCard>
    </div>
  );
};

export default DistributionListsPage;

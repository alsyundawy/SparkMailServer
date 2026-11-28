import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FolderKanban, Plus } from "lucide-react";
import type { DistributionListItem } from "../../types";
import { apiFetch } from "../../lib/api";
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
  const [addr, setAddr] = useState("");

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{ lists?: DistributionListItem[] }>(
      "/api/v1/admin/distribution-lists",
    )
      .then((res) => {
        if (active && Array.isArray(res.lists)) {
          setLists(res.lists);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const addList = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!addr.includes("@")) return;
    setLists((prev) => [
      {
        ...INITIAL_LISTS[0],
        id: `dl-${Date.now()}`,
        address: addr.trim().toLowerCase(),
        display_name: addr.trim(),
        members_count: 1,
      },
      ...prev,
    ]);
    setAddr("");
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.distribution_lists")}
        subtitle="Static & Dynamic Distribution Lists with RFC 8058 One-Click Unsubscribe"
      />
      <PanelCard title="Create Distribution List">
        <form onSubmit={addList} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="email"
            value={addr}
            onChange={(e) => setAddr(e.target.value)}
            placeholder="sales@sparkmail.example.com"
            aria-label="Distribution list email address"
            className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-mono text-text-primary outline-none focus:border-accent-primary"
          />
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
        <DataTable rows={lists} columns={DL_COLS} getRowId={(r) => r.id} />
      </PanelCard>
    </div>
  );
};

export default DistributionListsPage;

import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Briefcase, Link2 } from "lucide-react";
import type { BriefcaseFileRecord } from "../../types";
import { apiFetch } from "../../lib/api";
import { formatBytes } from "../../lib/format";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

const FILES: ReadonlyArray<BriefcaseFileRecord> = [
  {
    id: "bf-1",
    filename: "SLA-2026.pdf",
    content_type: "application/pdf",
    size_bytes: 2840100,
    version_num: 2,
    updated_at: "2026-11-27T09:00:00Z",
  },
];

interface BriefcasePageProps {
  readonly apiEnabled?: boolean;
}

export const BriefcasePage: React.FC<BriefcasePageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [files, setFiles] = useState<ReadonlyArray<BriefcaseFileRecord>>(FILES);
  const [shareURL, setShareURL] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{ files?: BriefcaseFileRecord[] }>("/api/v1/dav/briefcase")
      .then((res) => {
        if (active && Array.isArray(res.files) && res.files.length > 0) {
          setFiles(res.files);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const cols: ReadonlyArray<DataColumn<BriefcaseFileRecord>> = [
    {
      key: "filename",
      header: "File",
      render: (r) => <span className="font-mono text-xs">{r.filename}</span>,
    },
    {
      key: "version_num",
      header: "Version",
      render: (r) => (
        <span className="font-mono text-xs">v{r.version_num}</span>
      ),
    },
    {
      key: "size_bytes",
      header: "Size",
      render: (r) => (
        <span className="font-mono text-xs">{formatBytes(r.size_bytes)}</span>
      ),
    },
    {
      key: "share",
      header: t("common.actions"),
      render: (r) => (
        <button
          type="button"
          onClick={() =>
            setShareURL(`${window.location.origin}/share/${r.id}?ttl=24h`)
          }
          className="inline-flex items-center gap-1 rounded-md border border-border-subtle px-2 py-1 text-xs hover:border-accent-primary"
        >
          <Link2 className="h-3 w-3" />
          {t("groupware.create_share_link")}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.briefcase")}
        subtitle="Versioned Encrypted CAS Briefcase & Expiring Share Links (WebDAV + Composer >25MB)"
      />
      {shareURL ? (
        <div className="rounded-lg border border-status-info/35 bg-status-info/10 px-3 py-2 font-mono text-xs text-status-info break-all">
          {shareURL}
        </div>
      ) : null}
      <PanelCard
        title="Stored Briefcase Files"
        icon={<Briefcase className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={files} columns={cols} getRowId={(r) => r.id} />
      </PanelCard>
    </div>
  );
};

export default BriefcasePage;

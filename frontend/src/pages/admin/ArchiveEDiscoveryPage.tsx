import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Archive, Download } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

export const ArchiveEDiscoveryPage: React.FC = () => {
  const { t } = useTranslation();
  const [query, setQuery] = useState("invoice litigation");
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.archive_ediscovery")}
        subtitle="Compliance Journaling, Litigation Hold Locks & Legal ZIP/EML Export"
      />
      <PanelCard
        title="Global eDiscovery Search"
        icon={<Archive className="h-4 w-4 text-accent-primary" />}
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-primary"
          />
          <button
            type="button"
            onClick={() =>
              setNotice(
                `Prepared encrypted-transport eDiscovery ZIP archive for "${query}".`,
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white"
          >
            <Download className="h-3.5 w-3.5" />
            Export Legal ZIP
          </button>
        </div>
        {notice ? (
          <p className="mt-2 text-xs text-status-success font-medium">
            {notice}
          </p>
        ) : null}
      </PanelCard>
    </div>
  );
};

export default ArchiveEDiscoveryPage;

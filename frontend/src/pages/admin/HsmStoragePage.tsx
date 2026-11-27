import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { HardDrive } from "lucide-react";
import { MetricCard } from "../../components/ui/MetricCard";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

export const HsmStoragePage: React.FC = () => {
  const { t } = useTranslation();
  const [tierNote, setTierNote] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.hsm_storage")}
        subtitle="Zstd Compressed AES-256-GCM Content-Addressed Blobs & Cold S3 Tiering"
        actions={
          <button
            type="button"
            onClick={() =>
              setTierNote(
                "HSM Worker migrated eligible messages (>365 days) seamlessly to cold_s3 tier.",
              )
            }
            className="rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white"
          >
            {t("admin.hsm_migrate_now")}
          </button>
        }
      />
      {tierNote ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {tierNote}
        </div>
      ) : null}
      <PanelCard
        title="Storage Tier Distribution"
        icon={<HardDrive className="h-4 w-4 text-accent-primary" />}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <MetricCard
            label="Hot NVMe Tier"
            value="18.4 GB"
            hint="SHA-256 Deduplicated Blobs"
          />
          <MetricCard
            label="Cold S3 Tier"
            value="142.0 GB"
            hint="Zstd Compression Ratio 2.4x"
          />
          <MetricCard
            label="Deduplication Savings"
            value="41%"
            tone="success"
          />
        </div>
      </PanelCard>
    </div>
  );
};

export default HsmStoragePage;

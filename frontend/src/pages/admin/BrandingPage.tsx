import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Palette } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

export const BrandingPage: React.FC = () => {
  const { t } = useTranslation();
  const [brandName, setBrandName] = useState("SparkMail Enterprise");
  const [notice, setNotice] = useState<string | null>(null);

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (
      file.type === "image/svg+xml" ||
      file.name.toLowerCase().endsWith(".svg")
    ) {
      setNotice(t("admin.svg_blocked_notice"));
      e.target.value = "";
      return;
    }
    setNotice(`Accepted safe raster asset: ${file.name}`);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.branding")}
        subtitle="Multi-Tenant Portal Titles, WCAG AAA Accents & XSS-Safe Logo Uploads"
      />
      <PanelCard
        title="Tenant White-Label Identity"
        icon={<Palette className="h-4 w-4 text-accent-primary" />}
      >
        <div className="space-y-3">
          <input
            type="text"
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            aria-label="Portal brand title"
            className="w-full max-w-md rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-primary"
          />
          <div>
            <input
              type="file"
              accept="image/png,image/webp"
              onChange={onFileSelect}
              aria-label="Upload raster logo (PNG or WebP)"
              className="text-xs text-text-secondary"
            />
          </div>
          {notice ? (
            <p className="text-xs text-status-warning font-medium">{notice}</p>
          ) : null}
        </div>
      </PanelCard>
    </div>
  );
};

export default BrandingPage;

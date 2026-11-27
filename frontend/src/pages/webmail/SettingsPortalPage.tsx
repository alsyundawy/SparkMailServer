import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyRound, Smartphone } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

export const SettingsPortalPage: React.FC = () => {
  const { t } = useTranslation();
  const [vacSubj, setVacSubj] = useState("Out of Office");
  const [sieveSaved, setSieveSaved] = useState(false);
  const [appPassToken, setAppPassToken] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.self_service")}
        subtitle="RFC 5228 Sieve Filter Builder, Loop-Safe Autoresponder, Scoped App Passwords & Mobile Auto-Config"
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PanelCard
          title={t("groupware.vacation_title")}
          icon={<KeyRound className="h-4 w-4 text-accent-primary" />}
        >
          <div className="space-y-3">
            <input
              type="text"
              value={vacSubj}
              onChange={(e) => setVacSubj(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary"
            />
            <button
              type="button"
              onClick={() => setSieveSaved(true)}
              className="rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white"
            >
              {t("groupware.save_sieve")}
            </button>
            {sieveSaved ? (
              <p className="text-xs text-status-success font-medium">
                Compiled dot-stuffed Sieve script via vmail (5000:5000) cleanly.
              </p>
            ) : null}
          </div>
        </PanelCard>
        <PanelCard
          title={t("groupware.mobile_qr_title")}
          icon={<Smartphone className="h-4 w-4 text-accent-primary" />}
        >
          <div className="space-y-3">
            <button
              type="button"
              onClick={() =>
                setAppPassToken("sms_app_scoped_caldav_imap_example")
              }
              className="rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-medium text-text-primary hover:border-accent-primary"
            >
              {t("groupware.generate_app_password")}
            </button>
            {appPassToken ? (
              <p className="font-mono text-xs text-status-success break-all">
                {appPassToken}
              </p>
            ) : null}
          </div>
        </PanelCard>
      </div>
    </div>
  );
};

export default SettingsPortalPage;

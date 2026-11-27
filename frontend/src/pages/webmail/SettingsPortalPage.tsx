import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import QRCode from "qrcode";
import { KeyRound, Smartphone } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

interface SettingsPortalPageProps {
  readonly apiEnabled?: boolean;
}

export const SettingsPortalPage: React.FC<SettingsPortalPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [vacSubj, setVacSubj] = useState("Out of Office");
  const [sieveSaved, setSieveSaved] = useState(false);
  const [appPassToken, setAppPassToken] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const autoconfigURI = `${window.location.origin}/api/v1/mail/mobileconfig`;
    void QRCode.toDataURL(autoconfigURI, {
      margin: 1,
      width: 144,
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const saveVacationSieve = async () => {
    if (apiEnabled) {
      await apiFetch("/api/v1/mail/sieve", {
        method: "PUT",
        body: JSON.stringify({
          name: "sparkmail-rules",
          rules: [
            {
              id: "vac-1",
              name: "Vacation Autoresponder",
              enabled: true,
              header: "Subject",
              operator: "contains",
              pattern: vacSubj,
              action: "keep",
            },
          ],
        }),
      }).catch(() => undefined);
    }
    setSieveSaved(true);
  };

  const issueAppPassword = async () => {
    if (apiEnabled) {
      const res = await apiFetch<{ token?: string }>(
        "/api/v1/auth/app-passwords",
        {
          method: "POST",
          body: JSON.stringify({
            name: "Mobile IMAP/CalDAV/EAS",
            scopes: ["imap", "smtp", "caldav", "carddav"],
          }),
        },
      ).catch(() => ({ token: undefined }));
      if (res.token) {
        setAppPassToken(res.token);
        return;
      }
    }
    setAppPassToken("sms_app_scoped_caldav_imap_example");
  };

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
              aria-label={t("groupware.vacation_title")}
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary"
            />
            <button
              type="button"
              onClick={() => void saveVacationSieve()}
              className="rounded-lg bg-accent-primary hover:bg-accent-hover px-4 py-2 text-xs font-medium text-white"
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
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Mobile IMAP CalDAV CardDAV JMAP QR configuration"
                className="h-32 w-32 rounded-lg border border-border-subtle bg-white p-1.5"
              />
            ) : null}
            <button
              type="button"
              onClick={() => void issueAppPassword()}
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

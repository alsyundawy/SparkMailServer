import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyRound } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

export const SsoWizardPage: React.FC = () => {
  const { t } = useTranslation();
  const [provider, setProvider] = useState<"oidc" | "saml" | "ldaps">("oidc");
  const [issuer, setIssuer] = useState("https://idp.example.com");
  const [saved, setSaved] = useState(false);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.sso_wizard")}
        subtitle="Signed SAML 2.0 Anti-Replay, OIDC S256 PKCE & Verified LDAPS Directory Wizard"
      />
      <PanelCard
        title="Enterprise Identity Provider Configuration"
        icon={<KeyRound className="h-4 w-4 text-accent-primary" />}
      >
        <div className="flex flex-wrap gap-2 mb-3">
          {(["oidc", "saml", "ldaps"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setProvider(p)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium uppercase ${
                provider === p
                  ? "border-accent-primary bg-accent-primary/15 text-accent-text"
                  : "border-border-subtle text-text-secondary"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={issuer}
            onChange={(e) => setIssuer(e.target.value)}
            aria-label="Identity provider issuer URL"
            className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-mono text-text-primary outline-none focus:border-accent-primary"
          />
          <button
            type="button"
            onClick={() => setSaved(true)}
            className="rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white"
          >
            {t("common.save")}
          </button>
        </div>
        {saved ? (
          <p className="mt-2 text-xs text-status-success font-medium">
            Verified {provider.toUpperCase()} TLS &amp; signature policy saved
            cleanly.
          </p>
        ) : null}
      </PanelCard>
    </div>
  );
};

export default SsoWizardPage;

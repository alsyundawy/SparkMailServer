import React from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";

const PROTECTED_PORTS = [
  {
    port: "25 / 465 / 587",
    service: "Postfix SMTP + Submission",
    status: "open",
  },
  {
    port: "993 / 4190",
    service: "Dovecot IMAPS & ManageSieve",
    status: "open",
  },
  {
    port: "80 / 443",
    service: "Nginx + Coraza v3.8.1 WAF",
    status: "waf-protected",
  },
  {
    port: "2083 / 2087",
    service: "SparkMail Webmail & Admin",
    status: "rate-limited",
  },
];

export const SecurityFirewallPage: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.security_firewall")}
        subtitle="CrowdSec Engine, nftables/firewalld Dynamic Bans, Port 4190 & Coraza WAF"
      />
      <PanelCard
        title="Exposed Service & Firewall Matrix"
        icon={<ShieldCheck className="h-4 w-4 text-accent-primary" />}
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {PROTECTED_PORTS.map((item) => (
            <div
              key={item.port}
              className="flex items-center justify-between rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2.5"
            >
              <div>
                <p className="text-xs font-mono font-medium text-text-primary">
                  {item.port}
                </p>
                <p className="text-xs text-text-secondary">{item.service}</p>
              </div>
              <StatusBadge label={item.status} tone="ok" />
            </div>
          ))}
        </div>
      </PanelCard>
    </div>
  );
};

export default SecurityFirewallPage;

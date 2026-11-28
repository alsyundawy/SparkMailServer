import React from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { RblPostscreenRpzPanels } from "../../components/admin/RblPostscreenRpzPanels";

const PROTECTED_PORTS = [
  {
    port: "25 / 465 / 587 (TCP)",
    service: "Postfix SMTP Inbound, SMTPS & Submission",
    status: "open",
  },
  {
    port: "143 / 993 / 110 / 995 (TCP)",
    service: "Dovecot IMAP/IMAPS & POP3/POP3S",
    status: "open",
  },
  {
    port: "4190 (TCP)",
    service: "Dovecot ManageSieve Visual Filter Compiler",
    status: "open",
  },
  {
    port: "80 / 443 (TCP)",
    service:
      "SparkMail Webmail (:80/:443), JMAP, CalDAV/CardDAV, EAS & Coraza v3.8.1 WAF",
    status: "waf-protected",
  },
  {
    port: "19443 (TCP)",
    service: "SparkMail Admin Control Plane (:19443 HTTPS + Coraza WAF)",
    status: "rate-limited",
  },
  {
    port: "1688 / 22 (TCP)",
    service: "Hardened OpenSSH Bastion / Management",
    status: "restricted",
  },
  {
    port: "127.0.0.1:53 / 2084 / 10025–10026 / 11332–11334 / 12080 / 19440",
    service:
      "Internal Loopback (Unbound DNSCache, EAS, Milter, Rspamd, Web/Admin Upstreams)",
    status: "loopback-only",
  },
];

interface SecurityFirewallPageProps {
  readonly apiEnabled?: boolean;
}

export const SecurityFirewallPage: React.FC<SecurityFirewallPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.security_firewall")}
        subtitle="CrowdSec Engine, nftables/firewalld Dynamic Bans, Postscreen, Unbound RPZ & Coraza WAF"
      />
      <RblPostscreenRpzPanels apiEnabled={apiEnabled} />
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

import React from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";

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
    port: "53 (TCP / UDP)",
    service: "PowerDNS Authoritative DNS & DNSSEC",
    status: "open",
  },
  {
    port: "80 / 443 (TCP)",
    service: "Nginx + Coraza v3.8.1 WAF, JMAP, DAV & EAS",
    status: "waf-protected",
  },
  {
    port: "2083 / 19443 (TCP)",
    service: "SparkMail Webmail (:2083) & Admin Console (:19443)",
    status: "rate-limited",
  },
  {
    port: "1688 / 22 (TCP)",
    service: "Hardened OpenSSH Bastion / Management",
    status: "restricted",
  },
  {
    port: "127.0.0.1:2084, 10025, 10026, 11332–11334",
    service: "Internal Loopback (EAS, Milter, Rspamd, PostgreSQL)",
    status: "loopback-only",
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

/*
 * webTerminalSnippets.ts
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

export type TerminalSnippetCategory =
  "sysadmin" | "networking" | "sparkmailserver";

export interface TerminalSnippet {
  readonly id: string;
  readonly category: TerminalSnippetCategory;
  readonly title: string;
  readonly description: string;
  readonly command: string;
  readonly mutating?: boolean;
}

export const TERMINAL_SNIPPET_TABS: ReadonlyArray<{
  readonly id: TerminalSnippetCategory;
  readonly label: string;
  readonly badge: string;
}> = [
  { id: "sparkmailserver", label: "SparkMailServer", badge: "CLI & MTA" },
  { id: "sysadmin", label: "SysAdmin", badge: "Host & Logs" },
  { id: "networking", label: "Networking", badge: "DNS & Firewall" },
];

export const TERMINAL_SNIPPETS: ReadonlyArray<TerminalSnippet> = [
  // === SparkMailServer CLI & Stack ===
  {
    id: "sms-ctl-status",
    category: "sparkmailserver",
    title: "Service Stack Status (All 13 Units)",
    description:
      "Inspect systemd active state across Postfix, Dovecot, Rspamd, ClamAV, Amavis, Policyd, Unbound, Proxy & Web",
    command: "sparkmail-ctl status all",
  },
  {
    id: "sms-ctl-reload-proxy",
    category: "sparkmailserver",
    title: "Reload Nginx + Coraza WAF",
    description:
      "Gracefully reload :80/:443 webmail and :19443 admin gateway without dropping active TLS streams",
    command: "nginx -t && sparkmail-ctl reload sparkmail-proxy",
    mutating: true,
  },
  {
    id: "sms-ctl-restart-mail",
    category: "sparkmailserver",
    title: "Restart MTA & Store Services",
    description:
      "Restart sparkmail-mta (Postfix) and sparkmail-store (Dovecot IMAP/LMTP/Sieve)",
    command:
      "sparkmail-ctl restart sparkmail-mta && sparkmail-ctl restart sparkmail-store",
    mutating: true,
  },
  {
    id: "sms-cli-version",
    category: "sparkmailserver",
    title: "CLI Binary & Build Version",
    description: "Display SparkMailServer release version and commit revision",
    command: "sparkmail-cli version",
  },
  {
    id: "sms-cli-audit",
    category: "sparkmailserver",
    title: "Verify SHA-256 Audit Log Chain",
    description:
      "Cryptographically verify tamper-evident append-only admin audit ledger integrity",
    command: "sparkmail-cli audit verify",
  },
  {
    id: "sms-cli-migrate",
    category: "sparkmailserver",
    title: "Run SQLite Database Migrations",
    description: "Ensure all SQLite schema migrations are applied idempotently",
    command: "sparkmail-cli migrate",
    mutating: true,
  },
  {
    id: "sms-cli-domain-list",
    category: "sparkmailserver",
    title: "List Provisioned Mail Domains",
    description: "Output JSON inventory of all tenant domains registered in DB",
    command: "sparkmail-cli domain list",
  },
  {
    id: "sms-cli-account-list",
    category: "sparkmailserver",
    title: "List Provisioned Mailbox Accounts",
    description: "Output JSON inventory of accounts, RBAC roles, and quotas",
    command: "sparkmail-cli account list",
  },
  {
    id: "sms-cli-queue-status",
    category: "sparkmailserver",
    title: "Inspect Postfix Mail Queue",
    description: "Display Postfix spool status and queued envelope list",
    command: "sparkmail-cli queue status && sparkmail-cli queue list",
  },
  {
    id: "sms-cli-queue-flush",
    category: "sparkmailserver",
    title: "Flush Postfix Mail Queue",
    description: "Trigger immediate outbound retry delivery for deferred mail",
    command: "sparkmail-cli queue flush",
    mutating: true,
  },
  {
    id: "sms-cli-queue-repair",
    category: "sparkmailserver",
    title: "Repair & Requeue Spool",
    description: "Run postsuper repair/requeue via SparkMailServer queue CLI",
    command: "sparkmail-cli queue repair",
    mutating: true,
  },
  {
    id: "sms-cli-sync-maps",
    category: "sparkmailserver",
    title: "Resync Postfix Virtual & Transport Maps",
    description:
      "Regenerate Postfix virtual domains, mailboxes, aliases, and transport maps from SQLite",
    command: "sparkmail-cli prov sync-mail-maps",
    mutating: true,
  },
  {
    id: "sms-cli-prov-domain",
    category: "sparkmailserver",
    title: "Provision Domain (CLI Template)",
    description:
      "Stage template for registering a domain under an organization ID",
    command: "sparkmail-cli prov domain <org_id> <domain.tld>",
    mutating: true,
  },
  {
    id: "sms-cli-bootstrap",
    category: "sparkmailserver",
    title: "Bootstrap Org & Global Admin (Template)",
    description:
      "Stage CLI template for creating initial tenant org, domain, and global_admin",
    command:
      "sparkmail-cli prov bootstrap-admin <org_name> <domain.tld> <admin_email>",
    mutating: true,
  },
  {
    id: "sms-postconf",
    category: "sparkmailserver",
    title: "Postfix Check & Active Overrides",
    description: "Run postfix check and inspect non-default main.cf directives",
    command: "postfix check && postconf -n",
  },
  {
    id: "sms-dovecot",
    category: "sparkmailserver",
    title: "Dovecot Sessions & Telemetry",
    description: "List active IMAP/LMTP sessions and Dovecot metric counters",
    command: "doveadm who && doveadm stats dump",
  },
  {
    id: "sms-rspamd",
    category: "sparkmailserver",
    title: "Rspamd DKIM/ARC & Spam Stats",
    description: "Print Rspamd scan counts, Bayes tokens, and action metrics",
    command: "rspamc stat",
  },
  {
    id: "sms-unbound",
    category: "sparkmailserver",
    title: "Unbound Validating DNSSEC Stats",
    description: "Inspect recursive resolver cache hit rate and RPZ blocks",
    command: "unbound-control stats_noreset | head -n 35",
  },

  // === SysAdmin ===
  {
    id: "sys-uname-uptime",
    category: "sysadmin",
    title: "Host OS, Kernel & Uptime",
    description: "Verify OS release, kernel version, load average, and host",
    command: "uname -a && uptime && hostnamectl",
  },
  {
    id: "sys-df",
    category: "sysadmin",
    title: "Disk Space & Inode Health",
    description:
      "Check NVMe/SSD capacity, filesystem types, and inode exhaustion",
    command: "df -hT && df -i",
  },
  {
    id: "sys-mem",
    category: "sysadmin",
    title: "Memory, Swap & VM Pressure",
    description: "Inspect physical RAM, swap usage, and short vmstat sample",
    command: "free -h && vmstat 1 3",
  },
  {
    id: "sys-top-procs",
    category: "sysadmin",
    title: "Top Memory & CPU Processes",
    description: "List top 20 resident memory consumers across the mail host",
    command: "ps aux --sort=-%mem | head -n 20",
  },
  {
    id: "sys-journal-core",
    category: "sysadmin",
    title: "SparkMail Web & Agent Logs",
    description:
      "Show the latest 60 journald entries from sparkmail-agent and sparkmail-web",
    command: "journalctl -u sparkmail-agent -u sparkmail-web -n 60 --no-pager",
  },
  {
    id: "sys-journal-mta",
    category: "sysadmin",
    title: "Postfix & Dovecot Mail Logs",
    description:
      "Tail 60 journald entries across sparkmail-mta and sparkmail-store",
    command: "journalctl -u sparkmail-mta -u sparkmail-store -n 60 --no-pager",
  },
  {
    id: "sys-failed-units",
    category: "sysadmin",
    title: "Failed Systemd Services Check",
    description: "Identify any degraded or crashed systemd units immediately",
    command: "systemctl --failed --no-pager",
  },
  {
    id: "sys-lsblk",
    category: "sysadmin",
    title: "Block Devices & Mount Points",
    description: "Inspect disks, partitions, UUIDs, and HSM volume mounts",
    command: "lsblk -f",
  },
  {
    id: "sys-who-last",
    category: "sysadmin",
    title: "Active Logins & SSH History",
    description: "Audit currently signed-in shell users and last 10 logins",
    command: "who && last -n 10",
  },

  // === Networking ===
  {
    id: "net-ports",
    category: "networking",
    title: "Listening Mail, Web & Admin Sockets",
    description:
      "Verify bound processes on SMTP(25/465/587), IMAP(143/993), POP3(110/995), Sieve(4190), HTTPS(443/19443)",
    command:
      "ss -tulpn | grep -E ':(25|80|110|143|443|465|587|993|995|4190|19443)\\b'",
  },
  {
    id: "net-ip-route",
    category: "networking",
    title: "Network Interfaces & Routing Table",
    description: "Display IPv4/IPv6 addresses, link state, and default gateway",
    command: "ip -br addr && ip route",
  },
  {
    id: "net-ss-summary",
    category: "networking",
    title: "TCP Socket Connection Summary",
    description: "View total established, TIME_WAIT, and SYN socket pressure",
    command: "ss -s",
  },
  {
    id: "net-nginx-test",
    category: "networking",
    title: "Nginx & Coraza WAF Syntax Check",
    description:
      "Validate Nginx sites and WebSocket proxy headers for :443 & :19443",
    command: "nginx -t",
  },
  {
    id: "net-nft-ufw",
    category: "networking",
    title: "Firewall Ruleset (nftables / UFW)",
    description:
      "Inspect live nftables chains, CrowdSec dynamic sets, and port policy",
    command: "nft list ruleset | head -n 80 || ufw status verbose",
  },
  {
    id: "net-dnssec",
    category: "networking",
    title: "Unbound DNSSEC Validation Query",
    description: "Test local validating resolver at 127.0.0.1 with DNSSEC",
    command: "dig @127.0.0.1 cloudflare.com A +dnssec +short",
  },
  {
    id: "net-mx-dmarc",
    category: "networking",
    title: "Host MX, SPF & DMARC DNS Records",
    description:
      "Resolve MX, SPF TXT, and DMARC policy for primary mail domain",
    command:
      'DOMAIN="$(hostname -d)" && dig +short MX "$DOMAIN" && dig +short TXT "$DOMAIN" "_dmarc.$DOMAIN"',
  },
  {
    id: "net-smtp-tls",
    category: "networking",
    title: "SMTP Port 25 STARTTLS Certificate Check",
    description:
      "Verify live Postfix STARTTLS handshake, certificate CN, and expiry dates",
    command:
      "openssl s_client -starttls smtp -connect 127.0.0.1:25 </dev/null 2>/dev/null | openssl x509 -noout -subject -issuer -dates",
  },
  {
    id: "net-https-tls",
    category: "networking",
    title: "HTTPS :443 & :19443 TLS Certificate Check",
    description:
      "Verify live Nginx TLS certificate validity on webmail :443 and admin :19443",
    command:
      "openssl s_client -connect 127.0.0.1:443 </dev/null 2>/dev/null | openssl x509 -noout -subject -issuer -dates",
  },
  {
    id: "net-crowdsec",
    category: "networking",
    title: "CrowdSec Active Decisions & Metrics",
    description:
      "Review active IP bans and CrowdSec parser acquisition metrics",
    command: "cscli decisions list && cscli metrics",
  },
];

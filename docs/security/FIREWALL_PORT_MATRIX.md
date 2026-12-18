# SparkMailServer Enterprise Firewall & Network Port Matrix (Zimbra-Parity Reference)

> Comprehensive inbound, loopback-only IPC, and outbound firewall architecture reference for **SparkMailServer v1.1.4** across Debian `11/12/13` (`nftables` / `UFW`), Ubuntu `22.04/24.04/26.04`, and RHEL / Rocky / AlmaLinux `8/9/10` (`firewalld`).

## 1. Security Design: Anti-Mainstream Admin Console Port (`:19443`)

Legacy mail appliances and hosting panels expose administrative interfaces on heavily scanned default ports such as **Zimbra Admin (`7071`)**, **cPanel WHM (`2087`)**, **Plesk (`8443`)**, or **ISPConfig (`8080`)**. Automated botnets continuously fingerprint those ports for credential stuffing and zero-day probes.

SparkMailServer strictly separates end-user Webmail/Groupware/JMAP/DAV/EAS on standard **HTTP/HTTPS (`80`/`443`)** from its Administrative Control Plane (`AdminHandler` & Gateway API) on the **unassigned, non-ephemeral anti-mainstream TCP port `19443`**, intended to be source-IP restricted (`@sparkmail_whitelist_v4` / VPN / bastion CIDR) at the host firewall. Port `2083` is decommissioned, and internal validating DNS resolution (`sparkmail-dnscache` via compiled Unbound `>= 1.26.2`) runs strictly on loopback (`127.0.0.1:53` / `::1:53`).

---

## 2. External Inbound Ports Matrix (Public & Bastion Exposure)

| Service / Protocol                  | Port(s)          | Transport | SparkMail Service Unit                 | Security / TLS Requirement                                                                                                                            | Firewall Exposure Policy                                     | Zimbra Comparison |
| :---------------------------------- | :--------------- | :-------- | :------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------- | :---------------- |
| **SMTP Inbound MTA (`postscreen`)** | `25`             | `TCP`     | `sparkmail-mta` (`postfix` `3.11.8`)   | `postscreen` (`postscreen_access.cidr`) + `smtpd_forbid_bare_newline = yes` (`CVE-2023-51764`) + `STARTTLS` + `DANE` / `MTA-STS` + `policyd` `:10031` | **Public Internet (`Any` / Geo-ACL optional)** — MX delivery | Same (`25`)       |
| **SMTPS Implicit TLS**              | `465`            | `TCP`     | `sparkmail-mta` (`submissions`)        | Mandatory Implicit TLS (`>= TLS 1.2`), SASL + `amavis` `ORIGINATING` `:10027`                                                                         | **Public (`Any` / MUA clients)** — Recommended submission    | Same (`465`)      |
| **SMTP Submission (`STARTTLS`)**    | `587`            | `TCP`     | `sparkmail-mta` (`submission`)         | Mandatory `STARTTLS` (`>= TLS 1.2`), SASL + `amavis` `ORIGINATING` `:10027`                                                                           | **Public (`Any` / MUA clients)**                             | Same (`587`)      |
| **IMAP (`STARTTLS`)**               | `143`            | `TCP`     | `sparkmail-store` (`dovecot` `2.4.5`)  | `STARTTLS` required before auth (`ssl = required`)                                                                                                    | **Public (`Any`)** — Disable if only `993` is permitted      | Same (`143`)      |
| **IMAPS Implicit TLS**              | `993`            | `TCP`     | `sparkmail-store` (`imap-login`)       | Mandatory Implicit TLS (`>= TLS 1.2`)                                                                                                                 | **Public (`Any` / MUA + mobile)**                            | Same (`993`)      |
| **POP3 (`STARTTLS`)**               | `110`            | `TCP`     | `sparkmail-store` (`pop3-login`)       | `STARTTLS` required before auth (optional legacy)                                                                                                     | **Optional Public** — Close if legacy POP3 is unused         | Same (`110`)      |
| **POP3S Implicit TLS**              | `995`            | `TCP`     | `sparkmail-store` (`pop3-login`)       | Mandatory Implicit TLS (`>= TLS 1.2`)                                                                                                                 | **Optional Public**                                          | Same (`995`)      |
| **ManageSieve Filter Service**      | `4190`           | `TCP`     | `sparkmail-store` (`managesieved`)     | `STARTTLS` + SASL auth (`vmail` UID `5000`)                                                                                                           | **Public / Trusted Internal** (`installer/nftables`)         | Same / `7025`     |
| **HTTP / ACME Challenge**           | `80`             | `TCP`     | `sparkmail-proxy` (`nginx`)            | Serves `/.well-known/acme-challenge/` + `301` HTTPS                                                                                                   | **Public (`Any`)**                                           | Same (`80`)       |
| **HTTPS Webmail/JMAP/DAV/EAS**      | `443`            | `TCP`     | `sparkmail-proxy` + `sparkmail-web`    | TLS `1.2/1.3`, HSTS, CSP; proxies `12080` & EAS `2084`                                                                                                | **Public (`Any`)** — Webmail & collab ONLY (blocks Admin)    | Same (`443`)      |
| **Admin Console & Gateway API**     | **`19443`**      | `TCP`     | `sparkmail-proxy` -> `127.0.0.1:19440` | **Anti-mainstream Admin port**, RBAC + MFA + CrowdSec                                                                                                 | **Restrict to Admin/VPN CIDRs** (replaces `2087` / `7071`)   | Replaces `7071`   |
| **Hardened OpenSSH Bastion**        | `1688` _(or 22)_ | `TCP`     | `sshd`                                 | Key/hardened auth, non-standard SSH port supported                                                                                                    | **Restrict to Bastion / Admin IPs** (`sparkmail.nft`)        | Site Admin Policy |

---

## 3. Loopback-Only Internal Service & IPC Ports (`127.0.0.1` / `UNIX Sockets`)

These sockets MUST remain bound exclusively to `127.0.0.1` / `[::1]` or protected UNIX paths and MUST NOT be exposed on external network interfaces:

| Internal Component                   | Bind Address / Socket Path                   | Transport  | Caller -> Callee                           | Architectural Role                                                                                        |
| :----------------------------------- | :------------------------------------------- | :--------- | :----------------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| **Privileged System Agent IPC**      | `/run/sparkmail/agent.sock`                  | `UNIX`     | `sparkmail-web` -> `sparkmail-agent`       | Kernel `SO_PEERCRED` / `LOCAL_PEERCRED` verified gRPC orchestration                                       |
| **Postfix -> Dovecot Delivery**      | `/var/spool/postfix/private/dovecot-lmtp`    | `UNIX`     | `postfix` -> `dovecot` (`lmtp`)            | Atomic local Maildir delivery (`SMS-AUD-06`)                                                              |
| **Postfix -> Dovecot Auth**          | `/var/spool/postfix/private/auth`            | `UNIX`     | `postfix` -> `dovecot` (`auth`)            | Unified `{ARGON2ID}` SASL authentication for `465/587`                                                    |
| **Quarantine Loop-Free Release**     | `127.0.0.1:10025`                            | `TCP`      | `sparkmail-agent` -> `postfix`             | Dedicated `no_milters,no_header_body_checks` smtpd re-injection (`SMS-AUD-05`)                            |
| **Policy & Attachment Milter**       | `127.0.0.1:10026`                            | `TCP`      | `postfix` -> `sparkmail-worker`            | Ordered _before_ `11332`: PMG `Who/What/When/Action` rules, DL moderation & pre-DKIM disclaimer injection |
| **Amavis Content Filter (MX/MSA)**   | `127.0.0.1:10024`, `127.0.0.1:10027`         | `TCP`      | `postfix` -> `sparkmail-amavis`            | Inbound MX (`10024`) & ORIGINATING submission (`10027`) Amavisd-New `2.15.0`                              |
| **Amavis Post-Filter Reinjection**   | `127.0.0.1:10028`                            | `TCP`      | `sparkmail-amavis` -> `postfix`            | Post-Amavis re-injection `smtpd` (`no_milters` prevents double-filtering)                                 |
| **5-in-1 Unified Policy Daemon**     | `127.0.0.1:10031`                            | `TCP`      | `postfix` -> `sparkmail-policyd`           | Weighted DNSBL/DQS/HELO, Postgrey/Greyfix greylisting, RPZ threat-intel score & quota                     |
| **Rspamd Milter Proxy**              | `127.0.0.1:11332`, `[::1]:11332`             | `TCP`      | `postfix` -> `rspamd`                      | Ordered _after_ `10026`: Dual-DKIM (`RSA-2048 + Ed25519`), ARC, SPF, DMARC & `/checkv3` inspection        |
| **Rspamd Normal Scanner**            | `127.0.0.1:11333`, `[::1]:11333`             | `TCP`      | Internal `rspamd` workers                  | Local scanning worker socket                                                                              |
| **Rspamd Controller HTTP API**       | `127.0.0.1:11334`                            | `TCP`      | `sparkmail-agent` / `rspamc`               | Quarantine stats, whitelist/blacklist maps & Bayes ham/spam learning                                      |
| **Exchange ActiveSync Bridge**       | `127.0.0.1:2084`                             | `TCP`      | `sparkmail-proxy` -> `sparkmail-eas`       | Long-poll EAS `16.1` mobile push proxy (`/Microsoft-Server-ActiveSync`)                                   |
| **ClamAV Antivirus Daemon**          | `127.0.0.1:3310` / `/run/clamav/clamd.ctl`   | `TCP/UNIX` | `amavis`/`rspamd` -> `sparkmail-antivirus` | Malware & EICAR scanning (`1.5.5`)                                                                        |
| **Redis / Valkey State Cache**       | `127.0.0.1:6379`                             | `TCP`      | `rspamd` -> `sparkmail-cache`              | Bayes tokens, greylisting & rate-limit counters                                                           |
| **Validating DNSCache & RPZ Engine** | `127.0.0.1:53`, `[::1]:53`, `127.0.0.1:8953` | `UDP/TCP`  | `postfix`/`rspamd` -> `sparkmail-dnscache` | Unbound `>= 1.26.2` validating DNSSEC, DANE, `respip` RPZ (`10-rpz.conf`), Cookies & RBL queries          |
| **CrowdSec LAPI & Metrics**          | `127.0.0.1:8080`, `127.0.0.1:6060`           | `TCP`      | `cscli` / `bouncer` -> `crowdsec`          | CrowdSec Local API & Prometheus telemetry (strictly loopback-bound)                                       |
| **Webmail & Admin Backends**         | `127.0.0.1:12080`, `127.0.0.1:19440`         | `TCP`      | `sparkmail-proxy` -> `sparkmail-web`       | Isolated `WebHandler` (`:443`) & `AdminHandler` (`:19443`) loopback upstreams                             |
| **PostgreSQL Database** _(optional)_ | `127.0.0.1:5432`                             | `TCP`      | `sparkmail-web` -> `postgresql`            | Dual-DB mode (`pgx/v5`), alternative to local SQLite WAL (`sparkmail.db`)                                 |

---

## 4. Mandatory Outbound (Egress) Firewall Rules

| Destination Protocol / Port | Purpose                                                                                          |
| :-------------------------- | :----------------------------------------------------------------------------------------------- |
| `25/tcp`                    | Outbound SMTP delivery to remote MX servers (MTA-STS / DANE opportunistic TLS)                   |
| `465/tcp`, `587/tcp`        | Optional outbound authenticated smarthost relay                                                  |
| `53/udp`, `53/tcp`          | Recursive DNS, DNSSEC validation, DANE TLSA & RBL DNSBL queries                                  |
| `80/tcp`, `443/tcp`         | ACME/Let's Encrypt, Rspamd/ClamAV signature updates, S3/Restic backups, OIDC/SAML IdPs, Webhooks |
| `636/tcp` _(or `389/tcp`)_  | External LDAPS / StartTLS Active Directory identity federation                                   |
| `123/udp`                   | NTP time synchronization (mandatory for DKIM, TOTP, SAML & OIDC JWTs)                            |

---

## 5. Firewall Implementation Snippets

### 5.1 Debian 11/12/13 & Ubuntu 22.04/24.04/26.04 (`nftables` — Shipped in `installer/nftables/sparkmail.nft`)

```nft
# Apply syntax validation first before reloading live tables:
sudo nft -c -f /etc/nftables.conf && sudo nft -f /etc/nftables.conf

# Optional: restrict Anti-Mainstream Admin Console (:19443) & SSH (:1688) to management CIDRs:
# tcp dport { 1688, 19443 } ip saddr { 10.0.0.0/8, 203.0.113.10/32 } accept

# Dynamic Country / NICE-IIX Geo-ACL rules managed atomically by sparkmail-agent:
# POST /api/v1/security/geo-acl syncs ipset/nftables sets for :19443, SSH (:1688/22), and :25 postscreen.
```

> **Note:** Always verify active SSH ports (`ss -tulnp | grep sshd`) before enabling any `policy drop` input chain. `installer/nftables/sparkmail.nft` explicitly includes both `22` and hardened bastion SSH `1688`.

### 5.2 Enterprise Linux 8/9/10 (`firewalld` — Shipped in `installer/firewalld/sparkmail.xml`)

```bash
sudo install -m 0644 installer/firewalld/sparkmail.xml /etc/firewalld/services/sparkmail.xml
sudo firewall-cmd --permanent --add-service=sparkmail
sudo firewall-cmd --reload
sudo firewall-cmd --list-all
```

### 5.3 UFW Profile Equivalent (When Using UFW Frontend on Debian/Ubuntu)

```bash
sudo ufw allow 1688/tcp comment 'Hardened OpenSSH Bastion'
sudo ufw allow 25,465,587/tcp comment 'Postfix SMTP / SMTPS / Submission'
sudo ufw allow 143,993,110,995,4190/tcp comment 'Dovecot IMAP/POP3/ManageSieve'
sudo ufw allow 80,443/tcp comment 'SparkMail Webmail HTTPS + ACME + Coraza WAF'
sudo ufw allow 19443/tcp comment 'SparkMail Admin Console (Anti-Mainstream Port)'
```

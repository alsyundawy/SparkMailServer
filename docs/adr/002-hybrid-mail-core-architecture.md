# ADR-002: Hybrid Mail Core (Proven Wire Engines + Go Collaboration & Gateway Plane)

## Status

Accepted

## Date

2026-11-27

## Context

Enterprise mail parity with Zimbra Collaboration `10.1`, iRedMail `1.8.x`, and Proxmox Mail Gateway `9.x` demands decades-hardened SMTP/IMAP/ManageSieve wire protocol handling (DSN queueing, TLS DANE/MTA-STS negotiation, IMAP4rev2 `CONDSTORE`/`QRESYNC`/`IDLE`, Maildir/sdbox quotas, Dual DKIM + ARC + Bayes) alongside modern REST/JMAP/CalDAV/CardDAV/Shared Inbox collaboration workflows.

## Decision

Adopt a **Hybrid Mail Core**:

1. **Wire Mail & Filtering Engines:** **Postfix `3.11.8`** (SMTP smuggling-hardened `smtpd_forbid_bare_newline = normalize`), **Dovecot `2.4.5`** (`IMAP4rev2`, `POP3`, `LMTP`, `ManageSieve :4190`, `IMAPSieve`, dict quota), **Rspamd `4.3.0`** (`/checkv3`, Dual `RSA-2048 + Ed25519` DKIM, `ARC`, `SPF`, `DMARC`, `MTA-STS`, Bayes), and **ClamAV `1.4.7 LTS / 1.5.5`**.
2. **Go Collaboration & Gateway Plane (`sparkmail-web` + `sparkmail-worker`):** Native **JMAP (`RFC 8620/8621`) + SSE/VAPID**, **CalDAV/CardDAV/VTODO/WebDAV**, **PMG Object Rule Engine (`Who`/`What`/`When`/`Action`) + Go Policy Milter**, **Unified Message Tracking Center**, and **Shared Inbox Collaboration Engine**.
3. **Strict Remediation Mandate:** Never port `SparkPanelHost` mail drivers verbatim; enforce `SMS-AUD-01`..`06` (fail-closed reads + `flock`, exact domain deletion, Sieve RFC 5228 dot-stuffing + `vmail` `chown`, pre-reload native syntax checks, and non-milter quarantine release).

## Alternatives Considered

### Pure Greenfield MTA/IMAP Rewrite (Mox / Stalwart Style)

- **Pros:** Single binary without external C/C++ daemons.
- **Cons:** Re-implementing every edge case of Postfix queue scheduling/DSN/DANE/milter interop and Dovecot `CONDSTORE`/`QRESYNC`/Sieve/IMAPSieve in greenfield code introduces years of RFC compatibility tail risk against Outlook, Apple Mail, Thunderbird, and enterprise relays.
- **Rejected:** Proven Postfix + Dovecot + Rspamd + ClamAV wire engines deliver immediate production reliability when isolated behind `sparkmail-agent`.

### Legacy Exim + Roundcube + PHP Stack

- **Pros:** Familiar in legacy shared hosting panels (`HestiaCP`, `cPanel`).
- **Cons:** Exim's recurring parser/memory RCE history (`CVE-2024-39929`, `CVE-2025-67896`, `CVE-2026-45185`) and Roundcube PHP session/SVG XSS CVEs (`CVE-2025-49113`, `CVE-2025-68461`) expand the high-severity attack surface.
- **Rejected:** Replaced by Postfix `3.11.8` and native Go JMAP + React `19` Webmail.

## Consequences

- Every mutation to Postfix, Dovecot, Rspamd, Unbound (`sparkmail-dnscache`), or Nginx is validated by native syntax checks (`postfix check`, `doveconf -n`, `rspamadm configtest`, `unbound-checkconf`, `nginx -t`) prior to atomic commit and service reload.
- Quarantine release routes through a dedicated non-milter loopback transport (`127.0.0.1:10025` / LMTP) rather than global `non_smtpd_milters` pickup, preventing re-quarantine loops.
- Optional Roundcube compatibility remains strictly non-default and hardened (`HKDF` subkey + POST token exchange).

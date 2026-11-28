# ADR-005: Mobile Sync Strategy (JMAP/DAV/IMAP IDLE + Optional Isolated EAS Bridge)

## Status

Accepted

## Date

2026-11-27

## Context

Enterprise users expect push email, calendar/contact sync, and rapid mobile onboarding across iOS, Android, macOS, Thunderbird, and Outlook without ActiveSync battery drain or reverse-proxy timeout failures (`Ping` Heartbeat Interval HTTP `500` / iOS Status `110` drops observed in legacy PHP Z-Push deployments).

## Decision

1. **Primary Native Sync Stack (`Must`):**
   - **JMAP (`RFC 8620/8621`) + SSE EventSource + RFC 8030 VAPID Web Push** powering mobile-first Webmail/PWA and modern JMAP clients.
   - **IMAP4rev2 (`IDLE`, `CONDSTORE`, `QRESYNC`) + CalDAV (`RFC 4791`) + CardDAV (`RFC 6352`)** for native Apple Mail/Calendar/Contacts, Thunderbird, and Android `DAVx5`/`FairEmail`.
2. **Zero-Typo Onboarding (`Should`):** Thunderbird Autoconfig XML, Microsoft Autodiscover XML, cryptographically signed Apple `.mobileconfig` profiles, and scoped App Password QR onboarding.
3. **Optional Isolated EAS Bridge (`Should`):** Run Exchange ActiveSync (`EAS 16.1` + MDM remote wipe + ABQ device quarantine) in a standalone Zimbra-style service (`sparkmail-eas.service` running `sparkmail-eas-bridge`) behind dedicated Nginx (`sparkmail-proxy`) `proxy_read_timeout 3600s` (`>1800s` HBI margin).

## Alternatives Considered

### Making PHP Z-Push / Embedded ActiveSync Mandatory for All Nodes

- **Pros:** Single protocol for legacy Outlook/MDM devices.
- **Cons:** Couples PHP runtime vulnerabilities (`CWE-502` / PHP2Shell) into the core mail control plane, increases RAM footprint, and forces long-lived `Ping` HTTP worker locks on every web server restart.
- **Rejected:** Isolate EAS in an optional Go bridge (`internal/eas/`) while serving primary mobile users over JMAP SSE/VAPID and IMAP/CalDAV/CardDAV.

### Polling-Only Webmail Without VAPID Web Push or SSE

- **Pros:** Simpler HTTP handlers.
- **Cons:** High battery/network drain and delayed notifications on mobile browsers.
- **Rejected:** Native SSE EventSource + VAPID Web Push deliver instant low-overhead notifications.

## Consequences

- Disabling or restarting `sparkmail-eas` never interrupts core JMAP, IMAP, SMTP, or DAV operations.
- Every client protocol respects MFA enforcement via scoped App Passwords (`SMS-303`) and per-user/COS protocol feature toggles (`imap_enabled`, `pop3_enabled`, `jmap_enabled`, `dav_enabled`, `eas_enabled`).

# SparkMailServer vs zmail-rust vs Zimbra FOSS/NE — Feature Comparison 1.1.4

**Document ID:** `SPK-ZF-1.1.4`
**Purpose:** Assess parity and "richer" capability gaps vs Zimbra FOSS / Zimbra NE, using zmail-rust as the Pure-Rust reference implementation (Phase 0–6 complete, 23/23 acceptance PASS, 6/6 CI green).
**Last Updated:** 2026-12-18

---

## Constraints (both repos)

- **No Java/JVM** and **no Docker/Podman** — SparkMailServer is Go + React; zmail-rust is 100% Pure Rust (`0 JVM`, `0 Docker`).
- **No authoritative DNS modules** — SparkMailServer uses recursive-only Unbound 1.26.3 + RPZ; zmail-rust uses Unbound DNSSEC + open-standards DNS automation (MX/SPF/DKIM/DMARC/MTA-STS/TLS-RPT/BIMI/DANE via live lookups, no zone-provisioning daemon).
- **Open standards** (RFC 5228 Sieve, JMAP 8620/8621, CalDAV 4791, CardDAV 6352, EAS 16.1, DKIM/SPF/DMARC/MTA-STS/TLSRPT/DANE, etc.).

---

## Capability Matrix (High-level)

Legend: ✅ full · ⚠️ partial/parity-target · ❌ absent (NE-gated in Zimbra) · — n/a

| Capability                                 | Zimbra FOSS | Zimbra NE | SparkMailServer 1.1.4                           | zmail-rust 0.1.0                               |
| :----------------------------------------- | :---------: | :-------: | :---------------------------------------------- | :--------------------------------------------- |
| Mail (SMTP/IMAP/JMAP/CalDAV/CardDAV/EAS)   |     ✅      |    ✅     | ✅                                              | ✅                                             |
| Shared Inbox / Collaboration               |     ✅      |    ✅     | ✅ (core)                                       | ✅                                             |
| HSM (Hot→Warm→Cold tiering, AES-GCM)       |     ❌      |    ✅     | ✅ (S3/OpenDAL tiering via agent/backup)        | ✅ (`zmail-hsm`, OpenDAL)                      |
| eDiscovery / Litigation Hold / DLP         |     ❌      |    ✅     | ✅ (`zmail-audit`/EDiscovery panels)            | ✅ (`zmail-audit`, Litigation Hold anti-purge) |
| White-label / branding                     |     ⚠️      |    ✅     | ✅ (`branding.json`, `/api/v1/branding`)        | ✅ (`branding.json` SVG sanitize)              |
| Live metrics / NOC / SLA                   |     ⚠️      |    ✅     | ✅ (`noc_*`, `mta_stats_timeseries`, telemetry) | ✅ (`zmail-connect`, telemetry)                |
| Enterprise SSO (OIDC/SAML), WebAuthn, TOTP |     ⚠️      |    ✅     | ✅ (`zmail-identity`-parity in Go)              | ✅                                             |
| App Passwords / scoped creds               |     ✅      |    ✅     | ✅                                              | ✅                                             |
| Backup / DR (PITR, per-item restore)       |     ⚠️      |    ✅     | ✅ (`backup_schedules`, bundles, DR verify)     | ✅ (`zmail-backup`, zstd/AES-GCM/blake3)       |
| Migration (IMAP/.eml/.mbox/.ics/.vcf/LDIF) |     ✅      |    ✅     | ✅ (`zmail-migrator`-parity, bundles)           | ✅ (`zmail-migrator`)                          |
| Groupware resources / booking (EXCLUDE)    |     ✅      |    ✅     | ✅ (`resource_bookings` equivalent)             | ✅ (PostgreSQL `EXCLUDE` gist)                 |
| Per-tenant search (Tantivy/FTS)            |     ✅      |    ✅     | ✅ (FTS5/TSVECTOR)                              | ✅ (Tantivy per-tenant)                        |
| Real-time chat/WebRTC                      |     ⚠️      |    ✅     | ⚠️ (EAS/portal scope)                           | ✅ (`zmail-connect` + LiveKit)                 |
| WOPI / document preview                    |     ⚠️      |    ✅     | ⚠️ (`zmail-docs` parity target)                 | ✅ (`zmail-docs` Collabora)                    |

---

## "Richer" Alignment Targets for SparkMailServer 1.1.4

To match/approach zmail-rust's native Pure-Rust completeness (and Zimbra NE parity) **without** Java/Docker:

1. **Telemtry/observability depth** — 1.1.4 adds z-score anomaly bands, downsampling, drill-down (SMS-1403) → aligns with Zimbra NE live metrics.
2. **Security posture depth** — Coraza 3.8.2, DOMPurify 3.5.1, Trivy/Semgrep/Gitleaks/SBOM → closes Zimbra NE security hardening gaps.
3. **DNS scope** — recursive-only Unbound + RPZ (no PowerDNS) → smaller attack surface than Zimbra's optional authoritative setups.
4. **HSM/backup/EDiscovery parity** — existing `zmail-audit`/EDiscovery panels + backup schedules/DR verify target Zimbra NE; follow-up P1: expose HSM tiering UI parity.

## Notes / Accuracy

- This matrix reflects repository state as of 2026-12-18. Items marked ⚠️ are parity targets, not regressions.
- zmail-rust is a separate Apache-2.0/MIT clean-room project; it is the reference for feature intent, not code reused here.

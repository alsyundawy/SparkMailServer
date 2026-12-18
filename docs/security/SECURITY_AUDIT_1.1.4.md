# SparkMailServer — Security Audit Release 1.1.4

**Document ID:** `SPK-SA-1.1.4`
**Framework:** OWASP Top 10 / CWE Baseline; SMS-AUD-01..11
**Last Updated:** 2026-12-18

---

## Scope & DNS Scope Correction (free of authoritative DNS)

- SparkMailServer operates as a **recursive-only resolver** via Unbound `1.26.3` on `127.0.0.1:53` with `respip` RPZ + 54-feed threat intelligence, DNS cookies, aggressive NSEC, Geo-ACL. **No authoritative DNS / PowerDNS / zone-provisioning modules** in code/config/docs (per `ADR-003`).
- Removed PowerDNS references from `SECURITY.md`, `CONTRIBUTING.md`, `api/openapi/admin-v1.yaml`, `docs/scope/MVP_CUTLINE_AND_PARITY_MATRIX.md`, and Master Plan tasks (SMS-AUD-04/405/502/1102/504). Installer purge commands (`apt-get purge pdns-server`, `dnf remove pdns`) retained to correctly eliminate PowerDNS.

## Vulnerability Remediation (1.1.4)

- **Coraza 3.8.2** — closes `GHSA-3h53-cwpg-pcm8` (`@inspectFile` exit-status bypass) and `GHSA-46hp-fr95-c3w9` (`setvar` integer overflow). Applied; VM force-rebuild verified.
- **DOMPurify 3.5.1** — closes `CVE-2026-144292` (SAFE_FOR_TEMPLATES nested-`<form>` reparse bypass, CVSS 7.6 High). Lockfile updated (`ecdba6f`).
- **Trivy supply-chain advisories (#7/#8)** — dismissed (`not_used`); Trivy is a pinned CI action, not a project dependency.

## Controls (maintained)

- Argon2id, constant-time verify, TOTP/WebAuthn, scoped app passwords, `must_change_password`, HttpOnly/Secure/SameSite=Strict `sms_session`, CSPRNG CSRF, Fetch Metadata, TrustedProxy CIDR anti-spoof, `Cache-Control: no-store`.
- Strict same-host CORS, WS origin validation, bounded rate-limiter eviction (4096), persistent 256-bit quarantine HMAC key.
- Postfix `postscreen` + `smtpd_forbid_bare_newline`, Sieve dot-stuffing, dual DOMPurify sanitization, default-blocked remote images, CR/LF guards, SSRF (`netfetch.IsPublicIP`), SHA-256 hash-chained audit logs, magic-byte attachment screening, Legal Hold anti-purge.
- `0` findings target for `gosec -exclude-generated ./...`, `govulncheck ./...`, `golangci-lint`, `staticcheck`, CodeQL (VM/CI).

## Gates

- `govulncheck ./...` exits 0; `trivy fs --severity HIGH,CRITICAL .` 0; Semgrep 0 (error-severity); Gitleaks 0.
- Dependabot: no substantive open alerts after 1.1.4 (DOMPurify fix + Trivy dismissal).

## Residual / Follow-ups

- P1 scheduled workflow green (SMS-1406); Dependabot/Renovate policy review (SMS-1407).
- Re-run full Trivy/Semgrep/Gitleaks on VM/CI after any dependency bump.

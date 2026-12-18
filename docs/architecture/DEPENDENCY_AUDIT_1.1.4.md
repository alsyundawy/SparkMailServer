# SparkMailServer — Dependency Audit Release 1.1.4

**Document ID:** `SPK-DA-1.1.4`
**Last Updated:** 2026-12-18
**Sources:** web research (2026-12-18), `thirdparty/versions.lock`, `frontend/package.json`/lock, `backend/go.mod`, Dependabot alerts, Trivy/SBOM.

---

## Version Matrix (latest verified)

| Component                   | Version                | Notes                                                                                |
| :-------------------------- | :--------------------- | :----------------------------------------------------------------------------------- |
| Coraza WAF (nginx module)   | **3.8.2**              | Dec 16 2026; closes GHSA-3h53-cwpg-pcm8, GHSA-46hp-fr95-c3w9                         |
| libcoraza                   | 1.8.2                  | pinned in lock (Dec 18 2026)                                                         |
| PCRE2 / curl                | 10.50 / 8.24.0         | pinned in lock; SHA-256 in `thirdparty/SHA256SUMS` (Dec 18 2026)                     |
| coraza-nginx (module mod)   | 0.23.0                 | pinned in lock                                                                       |
| Go                          | 1.27.5                 | latest stable (Dec 8 2026)                                                           |
| Unbound                     | 1.26.3                 | latest (11 CVEs incl. DoQ RCE)                                                       |
| Nginx                       | 1.30.9                 | latest (6 CVEs)                                                                      |
| OpenSSL                     | 3.5.10 LTS             | latest LTS                                                                           |
| Postfix                     | 3.11.8                 | patched floor                                                                        |
| Dovecot/Pigeonhole          | 2.4.5                  | patched floor                                                                        |
| Rspamd / ClamAV / Amavisd   | 4.3.3 / 1.5.5 / 2.15.0 | patched floors (Rspamd 4.3.3 closes the DMARC address-parsing bypass fixed in 4.3.3) |
| Restic                      | 0.20.0                 | patched floor                                                                        |
| React / React-DOM           | 19.3.1                 | latest                                                                               |
| Vite                        | 8.4.4                  | latest (Dec 15 2026)                                                                 |
| TypeScript                  | 7.1.2                  | per lock                                                                             |
| Chart.js / react-chartjs-2  | 4.6.3 / 5.3.1          | latest                                                                               |
| Tailwind CSS                | 4.3.5                  | latest                                                                               |
| DOMPurify                   | **3.5.1**              | CVE-2026-144292 fix (was 3.5.0)                                                      |
| lucide-react                | 1.83.0                 | per lock                                                                             |
| i18next / react-i18next     | 27.2.9 / 18.0.3        | per lock                                                                             |
| golang.org/x/crypto / x/net | 0.60.0 / 0.64.0        | per go.sum                                                                           |

---

## CVE / Advisory Handling

- **CVE-2026-144292 (DOMPurify, CVSS 7.6 High)** — SAFE_FOR_TEMPLATES nested-`<form>` reparse bypass. Fixed in 3.5.0; **3.5.1 current**. Resolved by lockfile update (commit `ecdba6f`). Dependabot alerts #1 (medium)/#2 (high) will auto-close on next scan.
- **Coraza GHSA-3h53-cwpg-pcm8 / GHSA-46hp-fr95-c3w9** — fixed in 3.8.2 (applied + VM rebuild).
- **Trivy supply-chain advisories (#7/#8, critical)** — dismissed (`not_used`): tool, not a lockfile dependency; used only as pinned CI action.
- **cross-spawn (#4-6), minimatch (#3)** — already `fixed` via prior updates.

## Dependabot

`.github/dependabot.yml`: github-actions / gomod / npm, weekly. Open alerts after 1.1.4: none substantive (DOMPurify fix committed; Trivy dismissed).

## Trivy / SBOM / Scanning

- Trivy FS gate (`HIGH,CRITICAL`, `ignore-unfixed`) in `ci-security.yml` + `scheduled-security.yml`.
- CycloneDX 1.5 SBOM via Syft in `ci-sbom.yml` (Go modules + frontend lockfile).
- Semgrep OSS (`p/default`, error-severity) + Gitleaks OSS secret scan in CI/scheduled.

## Lockfile Integrity

- `frontend/package-lock.json`: dompurify 3.5.1 with integrity fetched from npm registry (`sha512-9fRTM0QJhaSDzR2y4Ym59AW3J3wvNIsQrFQmDilCsExEA/Daks2t5UXh75tE38PB7v8S2/3+JP1UT89Zo9YvEg==`).
- `backend/go.sum`: updated for golang.org/x/crypto/x/net on Go bump.

## Actions

- SMS-1401 applied; SMS-1408 (DOMPurify) committed/pushed.
- Remaining P1: confirm scheduled workflow green (SMS-1406), review Renovate/Dependabot policy (SMS-1407).

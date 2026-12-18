# SparkMailServer — GitHub Actions Audit Release 1.1.4

**Document ID:** `SPK-GHA-1.1.4`
**Last Updated:** 2026-12-18

---

## Public-Repo Compatibility Requirements

- SHA-pinned third-party actions (no mutable tags), `persist-credentials: false` on checkout, minimal `permissions: contents: read`.
- No GHAS/code-scanning SARIF upload dependencies, no commercial GITLEAKS_LICENSE, no private-repo-only features → works on public forks/clones.
- MegaLinter v10.2.0 cupcake flavor (matches zmail-rust pattern).

## Workflows

| File                           | Purpose                                                                                                            | Status                                          |
| :----------------------------- | :----------------------------------------------------------------------------------------------------------------- | :---------------------------------------------- |
| `ci.yml`                       | Lint/Proto/Shell/Workflows/i18n + Go build/vet/lint/race + frontend lint/typecheck/test/build + **MegaLinter job** | Updated (MegaLinter added; SHA-pinned checkout) |
| `ci-security.yml`              | gosec/govulncheck/race + **Trivy FS + Semgrep OSS + Gitleaks OSS**                                                 | Updated (added 3 jobs; SHA-pinned checkout)     |
| `ci-sbom.yml` (NEW)            | CycloneDX 1.5 SBOM via Syft (Go modules + frontend lockfile) + artifact/summary                                    | New                                             |
| `scheduled-security.yml` (NEW) | Weekly (Mon 03:00 UTC) + dispatch: Trivy FS + Govulncheck + Semgrep + Gitleaks                                     | New                                             |
| `build-packages.yml`           | .deb/.rpm matrix (Debian/Ubuntu/EL)                                                                                | Updated (SHA-pinned checkout)                   |
| `codeql.yml`                   | CodeQL analysis                                                                                                    | unchanged                                       |
| `docs-lint.yml`                | Markdown/docs lint                                                                                                 | unchanged                                       |
| `e2e.yml`                      | Playwright E2E                                                                                                     | unchanged                                       |

## Validated

- All 8 workflows parse as valid YAML (Python `yaml.safe_load`).
- `persist-credentials: false` present on all checkouts in ci.yml/ci-security.yml/build-packages.yml.
- Trivy supply-chain Dependabot alerts (#7/#8) dismissed (`not_used`); DOMPurify CVE-2026-144292 resolved via 3.5.1 (`ecdba6f`).

## Remaining / P1

- Confirm `scheduled-security.yml` cron runs green on first schedule (SMS-1406).
- Review Dependabot vs Renovate policy (SMS-1407); ensure scheduled workflow is enabled in repo settings.

## Notes

- `ci-sbom.yml` uses `aquasecurity/trivy-action@0.28.0` and Syft from install script — pin Syft to a release SHA for stricter supply-chain hygiene in a follow-up.
- Semgrep runs in a container (`semgrep/semgrep:latest`); consider pinning to a digest for reproducibility.

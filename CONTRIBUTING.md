# Contributing to SparkMailServer

Thank you for contributing to **SparkMailServer**.

> [!IMPORTANT]
> Before writing application code, inspect [`docs/SparkMailServer_Master_Plan_v4.0.md`](docs/SparkMailServer_Master_Plan_v4.0.md) and claim a tracked task from [`TASKLIST.md`](TASKLIST.md). All work follows a strict **Zero-Shell Dual-Plane** architecture and **30 Engineering Review Pillars (7 Tiers)**.

## Development Workflow

1. **Clone & Branch from `main`**:
   - `feat/<task-id>-<short-slug>` — new feature implementation
   - `fix/<task-id>-<short-slug>` — bug or audit remediation
   - `security/<task-id>-<short-slug>` — hardening / CVE fix
   - `docs/<short-slug>` — architecture, ADR, or documentation update
   - `chore/<short-slug>` — CI, dependencies, or packaging updates
2. **Use [Conventional Commits](https://www.conventionalcommits.org/)**:
   - `feat(jmap): implement RFC 8620/8621 EmailSubmission handler (SMS-601)`
   - `fix(mail-driver): prevent sibling domain clobber in delete (SMS-AUD-02)`
   - `security(sieve): enforce RFC 5228 dot-stuffing in vacation scripts (SMS-AUD-03)`

## Mandatory Engineering Standards

- **Privilege Separation**: `sparkmail-web` runs with zero Linux capabilities (`CapabilityBoundingSet=`); privileged OS mutations execute exclusively via `sparkmail-agent` gRPC over Unix socket (`SO_PEERCRED`).
- **Zero-Shell Commands**: Never use `sh -c`, `bash -c`, `eval`, or shell string interpolation in backend services. Route binaries through `execsafe.RunDirect` and filesystem ops through `unix.Openat2`.
- **Pre-Reload Config Validation**: Every mutation to Postfix, Dovecot, Rspamd, Unbound, or Nginx MUST execute native syntax checks (`postfix check`, `doveconf -n`, `rspamadm configtest`, `unbound-checkconf`, `nginx -t`) before reloading units.
- **UI/UX & Dual-Language `i18n` (`en` & `id`)**: Never hardcode user-facing English or Indonesian text. Wrap every string in `useTranslation()` and maintain 100% key parity across `en.json` and `id.json`.
- **HTML & Shared Inbox Safety**: Sanitize inbound email HTML in Go and with `DOMPurify` (default remote image block); never serialize `internal_comments` into outbound SMTP payloads.

## Pre-PR Verification Checks

Run all applicable checks locally before opening a pull request:

```bash
# Docs & GitHub Actions linting
npx markdownlint-cli2 "**/*.md" "#node_modules/**"
npx prettier --check "**/*.md"
actionlint

# Go backend (once Phase 1 workspace is initialized)
# gofmt -l . && go vet ./... && golangci-lint run && gosec ./... && govulncheck ./... && go test -race ./...

# React frontend (once Phase 1 workspace is initialized)
# npm --prefix frontend run typecheck && npm --prefix frontend run build && npm --prefix frontend run test
```

## Reporting Security Issues

Never report security issues in public issues or pull requests. Follow [`SECURITY.md`](SECURITY.md).

# Pull Request

## Summary

<!-- Describe what this PR changes and why. Reference the exact SMS-* Task ID from TASKLIST.md. -->

## Type of Change

- [ ] `feat`: New feature
- [ ] `fix`: Bug fix
- [ ] `security`: Vulnerability or hardening remediation
- [ ] `refactor`: Structural improvement without behavioral change
- [ ] `docs`: Documentation, blueprint, or ADR update
- [ ] `test`: Unit, integration, or E2E test additions
- [ ] `chore`: CI, dependencies, packaging, or tooling

## Engineering & Security Checklist (30 Pillars)

- [ ] **Dual-Plane Isolation**: Unprivileged `sparkmail-web` never runs root commands; `sparkmail-agent` uses `SO_PEERCRED` + `execsafe.RunDirect` (zero `/bin/sh -c`) + `unix.Openat2`.
- [ ] **Mail & Sieve Safety**: Config mutations validate via native tools (`postfix check`, `doveconf -n`, `rspamadm configtest`, `unbound-checkconf`, `nginx -t`) before reload; Sieve literals dot-stuffed per RFC 5228.
- [ ] **HTML & Comment Isolation**: Shared Inbox `internal_comments` stay strictly out of outbound SMTP MIME payloads; HTML emails sanitized server-side + `DOMPurify`.
- [ ] **Dual-Language `i18n` Parity**: Any user-facing UI, email template, or CLI strings added/updated in both `en.json` and `id.json` with zero clipping across mobile viewports.
- [ ] **Empirical Verification Gate**: Ran `gofmt`, `go vet`, `golangci-lint`, `gosec`, `govulncheck`, `go test -race`, `tsc --noEmit`, `eslint`, `vitest`, and `markdownlint-cli2` with fresh passing results.

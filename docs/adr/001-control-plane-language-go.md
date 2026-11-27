# ADR-001: Core Control Plane Language — Go 1.26 (CGO_ENABLED=0)

## Status

Accepted

## Date

2026-11-27

## Context

SparkMailServer requires a privileged host daemon (`sparkmail-agent`), an unprivileged web/protocol control plane (`sparkmail-web`), and a superadmin CLI (`sparkmail-cli`) operating across Debian 12/13, Ubuntu 24.04/26.04 LTS, and Enterprise Linux 9/10.

Key requirements include:

- Direct reuse of verified `SparkPanelHost` OS security primitives (`SO_PEERCRED`, `execsafe.RunDirect`, `unix.Openat2` with `RESOLVE_BENEATH | RESOLVE_NO_SYMLINKS`, `netfetch.SafeHTTP`, `cgroups v2`, and Restic drivers).
- Static single-binary deployment (`CGO_ENABLED=0`, `GOAMD64=v2` / `v3`, `arm64`) with minimal memory footprint on 2–4 GB VPS nodes.
- Mature protocol ecosystem for HTTP/REST (`chi/v5`), gRPC (`google.golang.org/grpc`), PostgreSQL (`jackc/pgx/v5`), SQLite (`modernc.org/sqlite`), SMTP/IMAP/MIME/WebDAV/JMAP (`emersion/*`), TOTP, WebAuthn, and LDAP/OIDC/SAML.
- Zero legacy JVM/Jetty heap bloat and zero PHP `exec()` / `swatchdog` log-pipe RCE surfaces.

## Decision

Standardize the entire backend control plane, protocol plane (JMAP, CalDAV, CardDAV, Briefcase WebDAV, PMG Policy Milter, Shared Inbox WebSocket Hub), host agent, and superadmin CLI on **Go 1.26 (`CGO_ENABLED=0`)**.

## Alternatives Considered

### Rust (Tokio / Axum / Tonic)

- **Pros:** Memory safety without GC pauses; strong type system; high raw throughput (`Stalwart` benchmark).
- **Cons:** Rewriting `SparkPanelHost`'s audited `execsafe`, `openat2` FD-3 subprocess isolation, Restic/ACME/PowerDNS/systemd drivers from scratch would delay MVP delivery and increase subtle OS syscall regression risk; longer cross-distro build times across 6 Linux targets.
- **Rejected:** High rewrite cost without solving the actual mail-engine reliability defects already isolated in `SparkPanelHost`.

### Python / Django or PHP / CodeIgniter

- **Pros:** Rapid web CRUD iteration; reference patterns exist in `SparkDNS-Manager` and `PowerDNS-Admin-PHP`.
- **Cons:** Higher memory overhead under WSGI/FPM workers, weak native concurrency for long-lived WebSocket presence + JMAP SSE + policy milters, and historical vulnerability patterns (`eval`/`exec`, deserialization RCEs, `TerminalSandboxService` bash pipelines).
- **Rejected:** Unsuitable for an unprivileged zero-capability binary control plane + milter + WebDAV/JMAP protocol server.

### Java / Jetty (Zimbra Architecture)

- **Pros:** Proven enterprise groupware history.
- **Cons:** Multi-gigabyte JVM RAM baseline, complex GC tuning, and recurrent historical webroot/log-injection CVE exposure (`CVE-2024-45519` / `CVE-2026-73570`).
- **Rejected:** Explicitly violates SparkMailServer's lightweight single-binary, zero-JVM mandate.

## Consequences

- `sparkmail-web`, `sparkmail-agent`, and `sparkmail-cli` compile cleanly as static `CGO_ENABLED=0` ELF binaries for `amd64` (`v2`/`v3`) and `arm64`.
- All Linux syscall confinement (`SO_PEERCRED`, `unix.Openat2`, `flock`) uses `golang.org/x/sys/unix` with compile-safe Darwin/non-Linux fallback stubs for local macOS development and CI testing.
- Strict Go static analysis (`gofmt`, `go vet`, `golangci-lint`, `gosec`, `govulncheck`, `go test -race`) governs every package.

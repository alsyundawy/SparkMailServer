# Security & Architecture

## Dual-Plane Privilege Separation

- **`sparkmail-web`** (`cmd/sparkmail-web`): Unprivileged HTTP/REST/JMAP/DAV control plane binding dual listeners (**`:2083` Webmail & Groupware** and anti-mainstream **`:19443` Admin Console**). Runs with `NoNewPrivileges=yes`, empty `CapabilityBoundingSet=`, `ProtectSystem=strict`, injects `<meta name="sparkmail-api" content="1" />` into SPA HTML responses, and communicates with OS drivers solely via UNIX domain socket (`/run/sparkmail/agent.sock`). See [FIREWALL_PORT_MATRIX.md](../security/FIREWALL_PORT_MATRIX.md) for the complete external/internal port inventory.
- **`sparkmail-agent`** (`cmd/sparkmail-agent`): Hardened root OS daemon verifying every incoming connection using kernel peer credentials (`SO_PEERCRED` on Linux, `LOCAL_PEERCRED` on macOS).
- **`sparkmail-worker`** & **`sparkmail-eas-bridge`**: Isolated background HSM/retention/unsnooze/GC supervisor and optional ActiveSync `16.1` protocol bridge (`:2084`).

## Authentication, CSRF, Rate-Limiting & Webmail Sanitization

- **Session Introspection & Cookies:** Public `GET /api/v1/auth/session` returns HTTP `200` (`authenticated: true|false`, plus refreshed CSPRNG CSRF token on reload) while `/api/v1/auth/me` remains strictly gated behind `RequireAuth`. Login sets `HttpOnly`, `Secure`, and `SameSite=Strict` cookies alongside CSPRNG CSRF tokens.
- **Fetch Metadata & CWE-400 Protection:** Cookie-authenticated mutations reject `Sec-Fetch-Site: cross-site` with HTTP `403` and enforce fallback `X-Requested-With` / `X-CSRF-Token` headers. Per-IP rate-limiting evicts expired buckets (`maxRateBuckets = 4096`) to cap memory usage under flood conditions.
- **HTML Sanitizer (`frontend/src/lib/sanitize.ts`):** Strips script/event sinks via `DOMPurify` and replaces blocked remote `<img>` tracking elements with accessible `<span data-blocked-remote-src="true">` badges instead of broken `<img>` tags.

## Mandatory Structural Controls & `SMS-AUD-01..10`

| Audit ID / CWE                              | Structural Enforcement                                                                                                                                                                                        |
| :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`SMS-AUD-01` (Fail-Closed Maps)**         | Dovecot/Postfix map writes lock via `flock` and abort immediately on non-`ENOENT` read failures (`drivers/mail_maps.go`, `drivers/mail.go`).                                                                  |
| **`SMS-AUD-02` (Exact Domain Match)**       | Domain teardown matches exact `@domain` suffixes, preserving sibling subdomains (`sub.mail.com`, `gmail.com`).                                                                                                |
| **`SMS-AUD-03` (RFC 5228 Sieve)**           | Sanitizes headers (`\r\n` stripped), applies dot-stuffing, and runs `sievec` validation under non-root UID/GID `>= 2000` (`5000:5000` `vmail`).                                                               |
| **`SMS-AUD-04` (Native Check + Rollback)**  | Pre-writes timestamped backups, runs `postconf`/`doveconf -n`/`rspamadm configtest`, and rolls back atomically on check error.                                                                                |
| **`SMS-AUD-05` (Loop-Free Release)**        | Releases quarantined messages via `127.0.0.1:10025` (`no_milters` transport) + Rspamd Bayes ham learn.                                                                                                        |
| **`SMS-AUD-06` (Engine Version Floors)**    | Enforces `PowerDNS >= 5.1.7`, `Coraza >= v3.8.1`, `Restic >= 0.20.0`, `Dovecot >= 2.4.5`, `Postfix >= 3.11.8`, `Rspamd >= 4.3.0`.                                                                             |
| **`SMS-AUD-07..10` (Auth/CSRF/Chain/SAST)** | `TrustedProxyResolver` anti-spoofing, Origin-checked WebSockets (`CWE-1385`), SHA-256 hash-chained `audit_logs`, SHA-256 migration drift aborts, and zero global `gosec` excludes (`112` files / `0` issues). |

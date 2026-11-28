# ADR-003: Unified Frontend Architecture (`SparkPanelHost` Bento + AdminLTE CRUD + Dual-Language EN/ID)

## Status

Accepted

## Date

2026-11-27

## Context

`SparkPanelHost` (`v0.3.0`) provides a zero-CDN React `19` + TypeScript + Vite `8` + Tailwind CSS `v4` frontend with verified OLED Dark (`#09090B`/`#121215`) and WCAG AAA Light (`#F8FAFC`/`#FFFFFF`) tokens, `InfoBox`, `PanelCard`, `Modal`, `CommandPalette`, `AccountXRayDrawer`, offline-bundled Monaco/xterm/Chart.js, and 18-viewport Playwright verification (`320px`–`3840px`, MIUI/HyperOS safe insets). Meanwhile, `SparkDNS-Manager` showcases dense AdminLTE CRUD table ergonomics, and `File-Directory-Browser` proves mobile `safe-area-inset-*` handling.

## Decision

Standardize both the **Admin Console (`:19443`)** and **Webmail / Groupware / Shared Inbox SPA (`:80/:443`)** (strictly isolated via `AdminHandler`/`WebHandler` and `<meta name="sparkmail-workspace" />`) on **React `19` + TypeScript + Vite `8` + Tailwind CSS `v4` + `i18next`**, adopting Bento DataTable ergonomics, `@tanstack/react-virtual` (60fps `100k+` thread virtualization), and `DOMPurify` + sandboxed reading frames (`script-src 'self'`, default remote-image blocking).

Every user-facing string across Admin, Webmail, Shared Inbox, Calendar/Contacts/Briefcase, Digests, and CLI wizards MUST be localized in both **English (`en`)** and **Indonesian (`id`)** with 100% CI-enforced JSON key parity.

## Alternatives Considered

### Mixing Bootstrap 5 / AdminLTE 4 jQuery CSS with Tailwind v4

- **Pros:** Reuses `SparkDNS-Manager` Blade/CI4 HTML directly.
- **Cons:** Dual CSS frameworks cause selector specificity conflicts, bundle bloat, inconsistent dark/light tokens, and jQuery DOM XSS hazards.
- **Rejected:** Recreate AdminLTE DataTable/InfoBox ergonomics natively inside Tailwind v4 + React 19 components.

### External PHP Webmail (Roundcube) as Primary User Interface

- **Pros:** Faster initial mock integration.
- **Cons:** Breaks Shared Inbox live presence/private notes, lacks JMAP batch reactivity, inherits PHP XSS/deserialization CVEs, and diverges visually from `SparkPanelHost`.
- **Rejected:** Native React 19 + Go JMAP SPA serves as the primary Webmail client.

## Consequences

- Zero runtime CDN dependencies (`script-src 'self'`, offline-bundled fonts/icons/charts/editor), enabling air-gapped enterprise deployments.
- `tokens.css` (`--border-subtle: #cbd5e1` light / `#27272a` dark) is the single source of truth checked against `docs/design/UI_UX_DESIGN_SYSTEM.md` (`SMS-AUD-09`).
- CI executes `tsc --noEmit`, `eslint`, `vitest`, `scripts/check_i18n_parity.py`, and 18-viewport Playwright layout checks (`scrollWidth <= clientWidth`).

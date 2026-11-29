# SparkMailServer — UI/UX Design System & Dual-Language (`en`/`id`) Glossary

> **Task ID:** `SMS-006`
> **Token Alignment:** Verified 1:1 against `frontend/src/styles/tokens.css` (`--border-subtle: #cbd5e1` in Light Mode; `#27272a` in OLED Dark Mode — resolving `AUD-SPH-11`).

## 1. Visual Foundations (`SparkPanelHost` Bento + AdminLTE CRUD Ergonomics)

### 1.1 Color Tokens (`tokens.css` Source of Truth)

| CSS Token          | OLED Dark Mode (`.dark`, Default) | WCAG AAA Light Mode (`:root`) | Semantic Usage                          |
| :----------------- | :-------------------------------- | :---------------------------- | :-------------------------------------- |
| `--bg-canvas`      | `#09090b`                         | `#f8fafc`                     | Root viewport canvas                    |
| `--bg-card`        | `#121215`                         | `#ffffff`                     | `PanelCard`, `MetricCard`, modal body   |
| `--bg-surface`     | `#141418`                         | `#ffffff`                     | Elevated drawer / dropdown surface      |
| `--bg-elevated`    | `#18181b`                         | `#f1f5f9`                     | Table header, hover row, input well     |
| `--border-subtle`  | `#27272a`                         | `#cbd5e1`                     | 1px card/table/divider borders          |
| `--text-primary`   | `#fafafa`                         | `#0f172a`                     | Primary headings & copy                 |
| `--text-secondary` | `#a1a1aa`                         | `#334155`                     | Supporting labels & metadata            |
| `--text-muted`     | `#9ca3af`                         | `#475569`                     | Timestamps, secondary captions          |
| `--accent-primary` | `#2563eb`                         | `#1d4ed8`                     | Primary CTA buttons & active rail       |
| `--accent-hover`   | `#1d4ed8`                         | `#1e40af`                     | Primary button hover                    |
| `--accent-text`    | `#60a5fa`                         | `#1d4ed8`                     | Interactive text links & active icon    |
| `--status-info`    | `#38bdf8`                         | `#0369a1`                     | Informational badge / SSE indicator     |
| `--status-success` | `#22c55e`                         | `#15803d`                     | Active daemon / DKIM pass               |
| `--status-warning` | `#f59e0b`                         | `#b45309`                     | Private Internal Note border / Greylist |
| `--status-danger`  | `#ef4444`                         | `#b91c1c`                     | Quarantine / Reject / Tamper alert      |
| `--focus-ring`     | `#60a5fa`                         | `#1d4ed8`                     | Keyboard `:focus-visible` 2px outline   |

### 1.2 Typography & Numerics

- **UI Sans:** `Plus Jakarta Sans`, `system-ui`, `-apple-system`, `BlinkMacSystemFont`, `"Segoe UI"`, `Roboto`, sans-serif (bundled locally, zero CDN).
- **Monospace / Telemetry:** `JetBrains Mono`, `ui-monospace`, `"SFMono-Regular"`, `Menlo`, `Consolas`, monospace with `.tabular-nums` (`font-variant-numeric: tabular-nums`) on all quotas, queue counts, latencies, scores, and timestamps.

### 1.3 Core Component & Accessibility Contracts (WCAG 2.2)

1. **`MetricCard`:** Compact KPI tile (`icon` + `label` + `tabular-nums` value + optional trend/delta badge).
2. **`PanelCard`:** Bento container (`border: 1px solid var(--border-subtle)`, header slot, actions slot, zero excessive shadows).
3. **`DataTable`:** AdminLTE-grade paginated/searchable/sortable table with explicit `<th scope="col">`, accessible filter `aria-label`, confirmation modal guard (`Modal.tsx`), localized empty state, and horizontal-scroll wrapper on narrow viewports.
4. **`CodeEditor`:** Lazy-loaded CodeMirror 6 configuration editor wired into `ConfigEditorPage.tsx` with native syntax pre-check and atomic rollback.
5. **`AccountXRayDrawer`:** Slide-over inspector showing mailbox quota, last logins, active sessions, MFA status, outbound limits, and `Login as User` impersonation trigger.
6. **`CommandPalette` (`Cmd+K` / `Ctrl+K`):** Instant cross-navigation and localized (`en`/`id`) quick actions across all `30` Admin and Webmail/Groupware routes.
7. **`SharedInboxPanel`:** Visually separated amber-accented (`--status-warning`) Private Internal Comments drawer so employees can never confuse team notes with external SMTP replies.
8. **`MailWorkspacePage`, `WebmailProfileMenu` & Top-Tab Header (`Navbar`):** Webmail omits the left app sidebar in favor of horizontal `Mail | Calendar | Contacts | Tasks | Briefcase | Settings` top navigation, an inline `[ Mailbox | Shared Inbox ]` segmented switcher, topbar `SidebarQuickSettings`, top-right account profile popover, semantic `<h1>`, interactive folder-empty state, `>= 24x24px` (`SC 2.5.8`) controls, and replaced remote tracking `<img>` tags (`<span data-blocked-remote-src="true">`).

## 2. Mobile-First & MIUI / HyperOS Viewport Contract

- **21 Verified Viewports (`tests/e2e/responsive.spec.ts`):** `320x568`, `360x800` (Xiaomi Redmi), `375x812`, `390x844`, `393x851` (Xiaomi POCO), `412x915` (Samsung Galaxy), `430x932` (iPhone Pro Max), `480x854`, `600x960`, `640x480` (VGA), `768x1024`, `800x360` (mobile landscape), `834x1194`, `851x393` (POCO landscape), `1024x768`, `1280x800`, `1366x768`, `1440x900`, `1920x1080`, `2560x1440` (2K QHD), `3840x2160` (4K UHD).
- **Viewport Rules:**
  - Feature-queried (`@supports (min-height: 100svh)` / `100dvh`) viewport sizing (`100vh` fallback) so mobile address bars never clip bottom composers or action bars without Stylelint duplicate-property conflicts.
  - `overflow-x: clip` and `overscroll-behavior-x: none` on `html, body` (`scrollWidth <= clientWidth` enforced across all `21` viewports x active Chromium/Chrome suites).
  - `env(safe-area-inset-top|right|bottom|left)` padding for notch/punch-hole and Xiaomi HyperOS/MIUI gesture bars.
  - Minimum `24px x 24px` hit targets (`SC 2.5.8`, `h-9 w-9` / `min-h-[28px]` on compact action buttons, `48px` on mobile touch drawers), `inert` + scroll-lock on Admin mobile drawers, `.app-shell-height` (`--app-height` VisualViewport sync), `.landscape-scroll-safe` on overlays/`WebmailProfileMenu`/`SidebarQuickSettings`, and `<meta name="theme-color">` synchronization on dark/light toggle.

## 3. Canonical Dual-Language (`en` / `id`) Glossary

Every string in `frontend/src/i18n/locales/en.json` and `id.json` MUST maintain 100% key parity (`scripts/check_i18n_parity.py`, `243` keys matched) using consistent domain terminology:

| Key Concept             | English (`en`)                     | Bahasa Indonesia (`id`)                | Notes                                    |
| :---------------------- | :--------------------------------- | :------------------------------------- | :--------------------------------------- |
| Quick Settings          | Quick Settings                     | Pengaturan Cepat                       | Topbar COS-gated quick dropdown          |
| Account Profile         | Account Profile                    | Profil Akun                            | Top-right profile, quota, COS & 2FA menu |
| Settings                | Settings                           | Pengaturan                             | User portal & navigation tab toggle      |
| Quarantine              | Quarantine                         | Karantina                              | Mail held by Rspamd/ClamAV/PMG           |
| Release from Quarantine | Release Message                    | Lepaskan Pesan                         | POST-confirmed non-milter delivery       |
| Train Spam / Ham        | Mark as Spam / Not Spam            | Tandai Spam / Bukan Spam               | `vmail` IMAPSieve Bayes action           |
| Shared Inbox            | Shared Inbox                       | Kotak Masuk Bersama                    | Passwordless team inbox                  |
| Internal Note           | Private Internal Note              | Catatan Internal Privat                | Amber-accented; never sent via SMTP      |
| Assignment State        | Open / Waiting / Resolved / Closed | Terbuka / Menunggu / Selesai / Ditutup | State machine labels                     |
| Distribution List       | Distribution List                  | Daftar Distribusi                      | Static & Dynamic DLs                     |
| Class of Service        | Class of Service (COS)             | Kelas Layanan (COS)                    | Inherited quota & feature profile        |
| Litigation Hold         | Litigation Hold                    | Penahanan Litigasi (Hold)              | Blocks hard purge & retention expiry     |
| Message Tracking        | Message Tracking Center            | Pusat Pelacakan Pesan                  | Correlated Queue-ID timeline             |
| Mail Queue              | Postfix Mail Queue                 | Antrean Email Postfix                  | Active/Deferred/Hold queues              |
| Impersonation           | Login as User                      | Masuk sebagai Pengguna                 | Audited `audit_logs` impersonation       |
| App Password            | App Password                       | Kata Sandi Aplikasi                    | Scoped token for IMAP/SMTP/DAV           |
| Autoresponder           | Vacation Autoresponder             | Balasan Otomatis Liburan               | RFC 5228 dot-stuffed Sieve               |
| Security Posture        | 30-Pillar Security Posture         | Postur Keamanan 30 Pilar               | Live host & engine floor check           |

### 1.4 Full-Stack UI/UX & WCAG 2.2 Remediation Contracts

- **WCAG 2.2 SC 2.5.8 Target Size & Accessible Names:** Compact icon buttons, row remove actions (`MtaConfigPage`, `AliasesPage`, `CosPackagesPage`, `DistributionListsPage`, `QueuePage`, `TrackingCenterPage`), standalone checkboxes (`MtaConfigPage`, `ThreatIPBlocklistsPanel`, `ComposeModal`), folder controls (`MailFolderSidebar`), and contact group actions (`ContactsView`) enforce `>= 24x24px` interactive hit boxes (`min-h-6 min-w-6` / `h-6 w-6`) and descriptive `aria-label` text, alongside native `<dialog open>` + `Escape` close handling (`ComposeModal`), `<output>` (`ComposeModal`, `AliasesPage`, `CosPackagesPage`), and `<progress>` (`MailFolderSidebar`).
- **OLED Dark Mode Chart & Contrast Compliance (`TelemetryStatsPage.tsx`, `tokens.css`, Webmail Groupware):** Every Chart.js bar dataset defines explicit translucent fills (`rgba(..., 0.78)`) paired with client-side `withBarFillColors` defaults, while Webmail and Admin surfaces enforce `>= 4.5:1` contrast across both Dark and Light modes (`text-slate-600 dark:text-slate-400` / `--accent-text`) including out-of-month calendar dates, section headers, and disabled protocol badges.
- **Responsive Grids & Toolbar Wrapping:** Multi-field admin forms (`DomainOpsPanels`, `AccountsOpsPanels`, `QueuePage`) and WebTerminal CLI snippet tabs (`WebTerminalPage`) use wrapping responsive layouts (`sm:grid-cols-2`, `flex-wrap`, `break-all`), `MailThreadList` filter chips use `flex-wrap` instead of horizontal clipping, `App.tsx` forwards `isDark` and `onSelectTab` to `shared-inbox`, and `WebTerminalPage` skips live WebSocket connects in simulation/preview mode.

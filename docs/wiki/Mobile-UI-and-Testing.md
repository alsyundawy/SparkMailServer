# Mobile UI, Accessibility & Cross-Browser Testing

## Theme & Contrast System (`tokens.css`)

- **OLED Dark Mode (`.dark`, default):** `#09090b` canvas, `#121215` cards, `#141418` modal surfaces, `#2563eb` primary buttons, `#60a5fa` `--accent-text`, and `#fafafa` primary copy.
- **WCAG AAA Light Mode (`:root`):** `#f8fafc` canvas, `#ffffff` cards/surfaces, `#0f172a` primary text, and `#15803d`/`#b45309`/`#0369a1`/`#b91c1c` semantic `--status-*` tokens across all `30` application routes (`29` lazy-loaded page modules).
- **WCAG 2.2 AA/AAA Semantics:** Every interactive button/link satisfies `>= 24x24px` (`SC 2.5.8`), `DataTable` renders `<th scope="col">`, all visible form controls carry explicit `aria-label` or `<label for>`, `<meta name="theme-color">` and `document.documentElement.lang` sync live on theme/language switches, and `MailWorkspacePage` provides a top-level `<h1>` + folder-empty UX.

## Xiaomi Redmi / POCO, HyperOS / MIUI & Responsive Guarantees

1. **Dynamic Viewport Cascade & Virtual Keyboard Tracking:** `@supports (min-height: 100svh)` and `@supports (min-height: 100dvh)` progressive enhancement over `100vh` (paired with `max-h-[90dvh]` on `Modal`, `max-h-[94dvh]` on `ComposeModal`, and `.app-shell-height` synced to `window.visualViewport.height` via `useVisualViewportHeight`) prevents MIUI/HyperOS dynamic toolbars and IME keyboards from clipping footers or dialogs.
2. **Safe-Area Clearance & Landscape Media Rules:** `viewport-fit=cover, interactive-widget=resizes-content`, `env(safe-area-inset-*)` horizontal/bottom/top insets in `Navbar`, `Sidebar`, `Modal`, `ComposeModal`, and `body`, plus `@media screen and (max-height: 500px) and (orientation: landscape)` `.landscape-scroll-safe` compaction (used on `Modal`, `ComposeModal`, `CommandPalette`, `WebmailProfileMenu`, and `SidebarQuickSettings`) for `800x360` and `851x393` POCO/Redmi landscape modes, alongside wrapping mobile compose footers (`320px–393px`).
3. **Zero Heading/Label Truncation Bugs:** `PageHeader` and `PanelCard` headings use `break-words`, `SmimeBadge` preserves chip integrity with `whitespace-nowrap`, and desktop search uses concise localization so placeholders never truncate at `1280px`.
4. **Full EN/ID Locale Parity:** Automated key checks via `scripts/check_i18n_parity.py` (`243` keys matched, including `profile.*`, `nav.tab_*`, `sidebar.quick_settings`, `customize_menu`, `all_settings`, `cos_locked`, `reset_menu`) and Vitest unit/smoke suites.

## Multi-Viewport Playwright Matrix (`21` Viewports `320px–3840px`)

`playwright.config.ts` and `tests/e2e/responsive.spec.ts` run responsive/accessibility/interaction specs (verified across Chromium and Google Chrome) covering `320x568`, Xiaomi Redmi (`360x800`), iPhone (`375x812`, `390x844`, `430x932`), Xiaomi POCO (`393x851`, landscape `851x393`), Samsung Galaxy (`412x915`), Phablet (`480x854`), Tablet (`600x960`, `768x1024`, `834x1194`, `1024x768`), VGA (`640x480`), Mobile Landscape (`800x360`), Laptop/Desktop (`1280x800`–`1920x1080`), 2K QHD (`2560x1440`), and 4K UHD (`3840x2160`), verifying zero horizontal overflow, header button isolation across the Webmail top-tab header and Admin header, top-right `WebmailProfileMenu` and `SidebarQuickSettings` landscape popover containment on `851x393`, live authentication, RBL/RPZ/DNS/DKIM/Admin Parity rendering, Wave 4 Webmail/Calendar/Contacts/Tasks/Briefcase/Settings flows, domain CRUD, SHA-256 audit verification, impersonation, and webmail compose tests.

import React, { Suspense, lazy, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MailboxAccount } from "./types";
import { useDarkMode } from "./hooks/useDarkMode";
import { useHotkeys } from "./hooks/useHotkeys";
import { purgeOfflineClientCaches } from "./lib/api";
import { Navbar } from "./components/Navbar";
import { Sidebar } from "./components/Sidebar";
import { CommandPalette } from "./components/CommandPalette";
import { ImpersonationBanner } from "./components/ImpersonationBanner";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { PanelCard } from "./components/ui/PanelCard";

const ROUTE_COMPONENTS: Record<
  string,
  React.LazyExoticComponent<React.ComponentType>
> = {
  overview: lazy(() => import("./pages/admin/AdminOverviewPage")),
  domains: lazy(() => import("./pages/admin/DomainsPage")),
  accounts: lazy(() => import("./pages/admin/AccountsPage")),
  "distribution-lists": lazy(
    () => import("./pages/admin/DistributionListsPage"),
  ),
  cos: lazy(() => import("./pages/admin/CosPackagesPage")),
  "delegated-admins": lazy(() => import("./pages/admin/DelegatedAdminsPage")),
  "gateway-rules": lazy(() => import("./pages/admin/GatewayRulesPage")),
  "transport-maps": lazy(() => import("./pages/admin/TransportMapsPage")),
  quarantine: lazy(() => import("./pages/admin/QuarantineAdminPage")),
  tracking: lazy(() => import("./pages/admin/TrackingCenterPage")),
  queue: lazy(() => import("./pages/admin/QueuePage")),
  "security-firewall": lazy(() => import("./pages/admin/SecurityFirewallPage")),
  "config-editor": lazy(() => import("./pages/admin/ConfigEditorPage")),
  terminal: lazy(() => import("./pages/admin/WebTerminalPage")),
  backups: lazy(() => import("./pages/admin/BackupsPage")),
  "sso-wizard": lazy(() => import("./pages/admin/SsoWizardPage")),
  branding: lazy(() => import("./pages/admin/BrandingPage")),
  "audit-logs": lazy(() => import("./pages/admin/AuditLogsPage")),
  "security-posture": lazy(() => import("./pages/admin/SecurityPosturePage")),
  "dmarc-reports": lazy(() => import("./pages/admin/DmarcReportsPage")),
  "archive-ediscovery": lazy(
    () => import("./pages/admin/ArchiveEDiscoveryPage"),
  ),
  "hsm-storage": lazy(() => import("./pages/admin/HsmStoragePage")),
  "mobile-devices": lazy(() => import("./pages/admin/MobileDevicesPage")),
  webmail: lazy(() => import("./pages/webmail/MailWorkspacePage")),
  "shared-inbox": lazy(() => import("./pages/webmail/MailWorkspacePage")),
  calendar: lazy(() => import("./pages/webmail/CalendarPage")),
  tasks: lazy(() => import("./pages/webmail/TasksPage")),
  contacts: lazy(() => import("./pages/webmail/ContactsPage")),
  briefcase: lazy(() => import("./pages/webmail/BriefcasePage")),
  "self-service": lazy(() => import("./pages/webmail/SettingsPortalPage")),
};

const DEFAULT_ACCOUNT: MailboxAccount = {
  id: "acc-admin-01",
  org_id: "org-default",
  domain_id: "dom-default",
  email: "postmaster@sparkmail.local",
  local_part: "postmaster",
  display_name: "Postmaster Admin",
  role: "global_admin",
  locale: "en",
  theme: "dark",
  status: "active",
  quota_mb: 10240,
  used_mb: 128.4,
  outbound_limit_hour: 500,
  totp_enabled: true,
  litigation_hold: false,
  created_at: "2026-11-27T00:00:00Z",
};

export function App(): React.ReactElement {
  const { t } = useTranslation();
  const { isDark, toggleDarkMode } = useDarkMode(true);
  const [account] = useState<MailboxAccount>(DEFAULT_ACCOUNT);
  const [workspaceMode, setWorkspaceMode] = useState<"admin" | "webmail">(
    "admin",
  );
  const [currentTab, setCurrentTab] = useState("overview");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [impersonatedEmail, setImpersonatedEmail] = useState<string | null>(
    null,
  );

  const hotkeyBindings = useMemo(
    () => [
      {
        key: "k",
        metaOrCtrl: true,
        handler: () => setPaletteOpen((prev) => !prev),
      },
    ],
    [],
  );
  useHotkeys(hotkeyBindings);

  const ActivePage = ROUTE_COMPONENTS[currentTab] ?? ROUTE_COMPONENTS.overview;

  return (
    <div className="min-h-dvh bg-bg-canvas text-text-primary flex flex-col">
      <ImpersonationBanner
        impersonatedEmail={impersonatedEmail}
        onExit={() => setImpersonatedEmail(null)}
      />
      <Navbar
        account={account}
        workspaceMode={workspaceMode}
        onSwitchWorkspace={(mode) => {
          setWorkspaceMode(mode);
          setCurrentTab(mode === "admin" ? "overview" : "webmail");
        }}
        onLogout={() => {
          void purgeOfflineClientCaches();
        }}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        isDark={isDark}
        onToggleTheme={toggleDarkMode}
        isSidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={() => {
          if (typeof window !== "undefined" && window.innerWidth < 768) {
            setMobileMenuOpen((prev) => !prev);
          } else {
            setSidebarCollapsed((prev) => !prev);
          }
        }}
      />
      <div className="flex flex-1 min-w-0">
        <Sidebar
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          role={account.role}
          workspaceMode={workspaceMode}
          isCollapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          isMobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />
        <main className="flex-1 min-w-0 p-3 sm:p-6">
          <ErrorBoundary resetKey={currentTab}>
            <Suspense
              fallback={
                <PanelCard
                  title={t("app.brand")}
                  subtitle={t("common.loading")}
                >
                  <div className="h-32 animate-pulse rounded-lg bg-bg-elevated" />
                </PanelCard>
              }
            >
              <ActivePage />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        role={account.role}
        onSelectTab={(tab) => {
          const isWebmailTab = [
            "webmail",
            "shared-inbox",
            "calendar",
            "tasks",
            "contacts",
            "briefcase",
            "self-service",
          ].includes(tab);
          setWorkspaceMode(isWebmailTab ? "webmail" : "admin");
          setCurrentTab(tab);
        }}
      />
    </div>
  );
}

export default App;

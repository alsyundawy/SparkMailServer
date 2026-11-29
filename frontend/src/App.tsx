import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import type {
  BrandingSettings,
  EffectiveMailboxPolicy,
  MailboxAccount,
  NotificationItem,
  OverviewMetrics,
} from "./types";
import { useDarkMode } from "./hooks/useDarkMode";
import { useHotkeys } from "./hooks/useHotkeys";
import {
  apiFetch,
  clearAuthSession,
  getWorkspacePlane,
  hasAuthSession,
  isLiveBackendExpected,
  probeLiveBackend,
  purgeOfflineClientCaches,
  setAuthSession,
  setCsrfToken,
} from "./lib/api";
import { Navbar } from "./components/Navbar";
import { Sidebar } from "./components/Sidebar";
import { CommandPalette } from "./components/CommandPalette";
import { ImpersonationBanner } from "./components/ImpersonationBanner";
import { LoginScreen } from "./components/LoginScreen";
import { ForcePasswordResetModal } from "./components/admin/AccountsOpsPanels";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { PanelCard } from "./components/ui/PanelCard";
import { clearWebmailClientCaches } from "./webmail/apiAdapter";
import { useVisualViewportHeight } from "./webmail/hooks/useVisualViewportHeight";
import { WebmailProvider } from "./webmail/WebmailContext";

export interface WorkspaceRouteProps {
  readonly apiEnabled?: boolean;
  readonly isDark?: boolean;
  readonly account?: MailboxAccount;
  readonly branding?: BrandingSettings;
  readonly onBrandingUpdated?: (next: BrandingSettings) => void;
  readonly metrics?: OverviewMetrics | null;
  readonly onSelectTab?: (tabId: string) => void;
  readonly onImpersonateAccount?: (acc: MailboxAccount) => void;
}

const ROUTE_COMPONENTS: Record<
  string,
  React.LazyExoticComponent<React.ComponentType<WorkspaceRouteProps>>
> = {
  overview: lazy(() => import("./pages/admin/AdminOverviewPage")),
  domains: lazy(() => import("./pages/admin/DomainsPage")),
  accounts: lazy(() => import("./pages/admin/AccountsPage")),
  aliases: lazy(() => import("./pages/admin/AliasesPage")),
  "distribution-lists": lazy(
    () => import("./pages/admin/DistributionListsPage"),
  ),
  cos: lazy(() => import("./pages/admin/CosPackagesPage")),
  "delegated-admins": lazy(() => import("./pages/admin/DelegatedAdminsPage")),
  "gateway-rules": lazy(() => import("./pages/admin/GatewayRulesPage")),
  "transport-maps": lazy(() => import("./pages/admin/TransportMapsPage")),
  quarantine: lazy(() => import("./pages/admin/QuarantineAdminPage")),
  tracking: lazy(() => import("./pages/admin/TrackingCenterPage")),
  telemetry: lazy(() => import("./pages/admin/TelemetryStatsPage")),
  "noc-sla": lazy(() => import("./pages/admin/NocSlaPage")),
  queue: lazy(() => import("./pages/admin/QueuePage")),
  mta: lazy(() => import("./pages/admin/mta/MtaConfigPage")),
  "mta-milter": lazy(() => import("./pages/admin/mta/MtaConfigPage")),
  "mta-messages": lazy(() => import("./pages/admin/mta/MtaConfigPage")),
  "mta-policy": lazy(() => import("./pages/admin/mta/MtaConfigPage")),
  "mta-protocol": lazy(() => import("./pages/admin/mta/MtaConfigPage")),
  "mta-dns": lazy(() => import("./pages/admin/mta/MtaConfigPage")),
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
  "shared-inbox": lazy(() =>
    import("./pages/webmail/MailWorkspacePage").then((mod) => ({
      default: (props: WorkspaceRouteProps) => (
        <mod.MailWorkspacePage {...props} isSharedInbox />
      ),
    })),
  ),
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

async function redeemViewMailHashToken(): Promise<{
  token: string;
  csrf_token: string;
  impersonated_email: string;
  user: MailboxAccount;
} | null> {
  if (
    typeof window === "undefined" ||
    !window.location.hash.includes("view_mail_token=")
  ) {
    return null;
  }
  const hashParams = new URLSearchParams(
    window.location.hash.replace(/^#/, ""),
  );
  const viewMailToken = hashParams.get("view_mail_token")?.trim();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${window.location.search}`,
  );
  if (!viewMailToken) {
    return null;
  }
  return apiFetch<{
    token: string;
    csrf_token: string;
    impersonated_email: string;
    user: MailboxAccount;
  }>("/api/v1/auth/view-mail-exchange", {
    method: "POST",
    body: JSON.stringify({ token: viewMailToken }),
  });
}

interface SessionBootstrapUser {
  id: string;
  org_id: string;
  domain_id: string;
  cos_id?: string;
  cos_name?: string;
  email: string;
  display_name: string;
  role: MailboxAccount["role"];
  locale: MailboxAccount["locale"];
  theme: MailboxAccount["theme"];
  quota_mb?: number;
  used_mb?: number;
  totp_enabled?: boolean;
  effective_policy?: EffectiveMailboxPolicy;
  impersonator_id?: string;
  must_change_password?: boolean;
}

function applySessionUser(
  me: SessionBootstrapUser,
  setDarkMode: (dark: boolean) => void,
  i18nChangeLang: (lng: string) => Promise<unknown>,
  setAccount: React.Dispatch<React.SetStateAction<MailboxAccount>>,
): void {
  if (me.theme === "light") {
    setDarkMode(false);
  } else if (me.theme === "dark") {
    setDarkMode(true);
  } else {
    // Keep current theme when account default is system
  }
  if (me.locale === "id" || me.locale === "en") {
    void i18nChangeLang(me.locale);
  }
  setAccount((prev) => ({
    ...prev,
    id: me.id,
    org_id: me.org_id || prev.org_id,
    domain_id: me.domain_id || prev.domain_id,
    cos_id: me.cos_id ?? prev.cos_id,
    cos_name: me.cos_name ?? prev.cos_name,
    email: me.email,
    local_part: me.email.split("@")[0] ?? prev.local_part,
    display_name: me.display_name || me.email,
    role: me.role,
    locale: me.locale === "id" ? "id" : "en",
    theme: me.theme || prev.theme,
    quota_mb: me.quota_mb ?? prev.quota_mb,
    used_mb: me.used_mb ?? prev.used_mb,
    totp_enabled: me.totp_enabled ?? prev.totp_enabled,
    effective_policy: me.effective_policy ?? prev.effective_policy,
    must_change_password: Boolean(me.must_change_password),
  }));
}

export function App(): React.ReactElement {
  const { t, i18n } = useTranslation();
  const { isDark, setDarkMode, toggleDarkMode } = useDarkMode(true);
  useVisualViewportHeight();
  const workspacePlane = useMemo(() => getWorkspacePlane(), []);
  const [apiEnabled, setApiEnabled] = useState(false);
  const [authStatus, setAuthStatus] = useState<
    "preview" | "checking" | "unauthenticated" | "authenticated"
  >(() => (isLiveBackendExpected() ? "checking" : "preview"));
  const [account, setAccount] = useState<MailboxAccount>(DEFAULT_ACCOUNT);
  const [liveOverview, setLiveOverview] = useState<OverviewMetrics | null>(
    null,
  );
  const [workspaceMode, setWorkspaceMode] = useState<"admin" | "webmail">(
    workspacePlane === "webmail" ? "webmail" : "admin",
  );
  const [currentTab, setCurrentTab] = useState(
    workspacePlane === "webmail" ? "webmail" : "overview",
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [impersonatedEmail, setImpersonatedEmail] = useState<string | null>(
    null,
  );
  const [branding, setBranding] = useState<BrandingSettings>({
    brand_name: "SparkMailServer",
    login_subtitle: "",
    accent_color: "#2563EB",
    support_url: "",
    logo_data_url: "",
  });

  useEffect(() => {
    if (!isLiveBackendExpected()) return undefined;
    let active = true;
    void apiFetch<BrandingSettings>("/api/v1/branding")
      .then((res) => {
        if (active && res?.brand_name) {
          setBranding(res);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (branding.brand_name && typeof document !== "undefined") {
      document.title = branding.brand_name;
    }
  }, [branding.brand_name]);

  useEffect(() => {
    if (!isLiveBackendExpected()) {
      return undefined;
    }
    let active = true;
    void probeLiveBackend().then(async (live) => {
      if (!active) return;
      if (!live) {
        setApiEnabled(false);
        setAuthStatus("preview");
        return;
      }
      try {
        const exchanged = await redeemViewMailHashToken();
        if (exchanged) {
          if (!active) return;
          setAuthSession(exchanged.token, exchanged.csrf_token);
          setApiEnabled(true);
          setImpersonatedEmail(
            exchanged.impersonated_email || exchanged.user.email,
          );
          setWorkspaceMode("webmail");
          setCurrentTab("webmail");
          setAccount((prev) => ({
            ...prev,
            ...exchanged.user,
            local_part: exchanged.user.email?.split("@")[0] ?? prev.local_part,
          }));
          setAuthStatus("authenticated");
          return;
        }
        const sess = await apiFetch<{
          authenticated: boolean;
          csrf_token?: string;
          user?: SessionBootstrapUser;
        }>("/api/v1/auth/session");
        if (!active) return;
        setApiEnabled(true);
        if (!sess.authenticated || !sess.user) {
          setAuthStatus("unauthenticated");
          return;
        }
        if (sess.csrf_token && !hasAuthSession()) {
          setCsrfToken(sess.csrf_token);
        }
        applySessionUser(
          sess.user,
          setDarkMode,
          (lng) => i18n.changeLanguage(lng),
          setAccount,
        );
        setAuthStatus("authenticated");
      } catch {
        if (active) {
          setApiEnabled(false);
          setAuthStatus("preview");
        }
      }
    });
    return () => {
      active = false;
    };
  }, [i18n, setDarkMode]);

  useEffect(() => {
    if (
      !apiEnabled ||
      authStatus !== "authenticated" ||
      workspacePlane === "webmail"
    ) {
      return undefined;
    }
    let active = true;
    void apiFetch<OverviewMetrics>("/api/v1/overview")
      .then((res) => {
        if (active) setLiveOverview(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled, authStatus, workspacePlane]);

  const notifications = useMemo<NotificationItem[]>(() => {
    const items: NotificationItem[] = [];
    if ((liveOverview?.quarantined_count ?? 0) > 0) {
      items.push({
        id: "notif-q",
        title: t("admin.kpi_quarantine"),
        description: `${liveOverview?.quarantined_count ?? 0} message(s) awaiting operator review.`,
        timestamp: new Date().toISOString(),
        read: false,
        type: "security",
      });
    }
    return items;
  }, [liveOverview, t]);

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

  const handleToggleTheme = useCallback(() => {
    const nextDark = !isDark;
    toggleDarkMode();
    if (apiEnabled) {
      void apiFetch("/api/user/v1/profile/preferences", {
        method: "PATCH",
        body: JSON.stringify({ theme: nextDark ? "dark" : "light" }),
      }).catch(() => undefined);
    }
  }, [apiEnabled, isDark, toggleDarkMode]);

  const handleLocaleChange = useCallback(
    (loc: "en" | "id") => {
      void i18n.changeLanguage(loc);
    },
    [i18n],
  );

  const handleThemeSync = useCallback(
    (dark: boolean) => {
      setDarkMode(dark);
    },
    [setDarkMode],
  );

  if (authStatus === "checking") {
    return (
      <div className="min-h-dvh bg-bg-canvas text-text-primary flex items-center justify-center p-6">
        <main className="w-full max-w-md">
          <PanelCard title={t("app.brand")} subtitle={t("app.tagline")}>
            <p className="text-sm text-text-secondary">{t("common.loading")}</p>
          </PanelCard>
        </main>
      </div>
    );
  }

  if (apiEnabled && authStatus === "unauthenticated") {
    return (
      <LoginScreen
        workspacePlane={workspacePlane}
        branding={branding}
        onAuthenticated={(acc) => {
          if (acc.theme === "light") {
            setDarkMode(false);
          } else if (acc.theme === "dark") {
            setDarkMode(true);
          } else {
            // Keep current theme preference on system default
          }
          setAccount(acc);
          setAuthStatus("authenticated");
        }}
      />
    );
  }

  if (
    workspacePlane === "admin" &&
    apiEnabled &&
    authStatus === "authenticated" &&
    account.role === "user"
  ) {
    return (
      <div className="min-h-dvh bg-bg-canvas text-text-primary flex items-center justify-center p-6">
        <main className="w-full max-w-md">
          <PanelCard title={t("app.mode_admin")} subtitle={account.email}>
            <p className="text-sm text-text-secondary mb-4">
              {t("auth.invalid_credentials")}
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href={
                  typeof window !== "undefined"
                    ? `https://${window.location.hostname}/`
                    : "/"
                }
                className="rounded-lg bg-accent-primary px-3 py-2 text-xs font-semibold text-white"
              >
                {t("app.open_webmail")}
              </a>
              <button
                type="button"
                onClick={() => {
                  clearAuthSession();
                  setAuthStatus("unauthenticated");
                  void purgeOfflineClientCaches();
                  clearWebmailClientCaches();
                }}
                className="rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-semibold text-text-secondary"
              >
                {t("auth.sign_out")}
              </button>
            </div>
          </PanelCard>
        </main>
      </div>
    );
  }

  const ActivePage = ROUTE_COMPONENTS[currentTab] ?? ROUTE_COMPONENTS.overview;
  const canAccessAdmin = account.role !== "user";

  return (
    <WebmailProvider
      key={account.email}
      account={account}
      onThemeChange={handleThemeSync}
      onLocaleChange={handleLocaleChange}
    >
      <div className="min-h-dvh app-shell-height bg-bg-canvas text-text-primary flex flex-col">
        <ForcePasswordResetModal
          open={
            apiEnabled &&
            authStatus === "authenticated" &&
            Boolean(account.must_change_password)
          }
          onCompleted={() =>
            setAccount((prev) => ({ ...prev, must_change_password: false }))
          }
        />
        <ImpersonationBanner
          impersonatedEmail={impersonatedEmail}
          onExit={() => setImpersonatedEmail(null)}
        />
        <Navbar
          account={account}
          workspaceMode={workspaceMode}
          workspacePlane={workspacePlane}
          currentTab={currentTab}
          onSelectTab={(tab) => setCurrentTab(tab)}
          onSwitchWorkspace={
            workspacePlane
              ? undefined
              : (mode) => {
                  setWorkspaceMode(mode);
                  setCurrentTab(mode === "admin" ? "overview" : "webmail");
                }
          }
          onLogout={() => {
            if (apiEnabled) {
              void apiFetch("/api/v1/auth/logout", { method: "POST" }).catch(
                () => undefined,
              );
              clearAuthSession();
              setAuthStatus("unauthenticated");
            }
            void purgeOfflineClientCaches();
            clearWebmailClientCaches();
          }}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          isDark={isDark}
          onToggleTheme={handleToggleTheme}
          isSidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => {
            if (typeof window !== "undefined" && window.innerWidth < 768) {
              setMobileMenuOpen((prev) => !prev);
            } else {
              setSidebarCollapsed((prev) => !prev);
            }
          }}
          notifications={notifications}
          telemetry={liveOverview}
          canAccessAdmin={canAccessAdmin}
          apiEnabled={apiEnabled}
          branding={branding}
        />
        <div className="flex flex-1 min-w-0">
          {workspaceMode === "admin" && (
            <Sidebar
              currentTab={currentTab}
              onSelectTab={setCurrentTab}
              role={account.role}
              workspaceMode={workspaceMode}
              accountEmail={account.email}
              accountName={account.display_name}
              isDark={isDark}
              onToggleTheme={handleToggleTheme}
              isCollapsed={sidebarCollapsed}
              onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
              isMobileOpen={mobileMenuOpen}
              onCloseMobile={() => setMobileMenuOpen(false)}
            />
          )}
          <main
            className={
              workspaceMode === "webmail"
                ? "flex-1 min-w-0 p-2 sm:p-4 lg:px-5 lg:py-3"
                : "flex-1 min-w-0 p-3 sm:p-6"
            }
          >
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
                <ActivePage
                  apiEnabled={apiEnabled}
                  isDark={isDark}
                  account={account}
                  branding={branding}
                  onBrandingUpdated={setBranding}
                  metrics={liveOverview}
                  onSelectTab={setCurrentTab}
                  onImpersonateAccount={(targetAcc) => {
                    setImpersonatedEmail(targetAcc.email);
                    if (apiEnabled) {
                      void apiFetch("/api/v1/admin/impersonate", {
                        method: "POST",
                        body: JSON.stringify({
                          target_account_id: targetAcc.id,
                          reason: "Operator X-Ray inspection",
                        }),
                      }).catch(() => undefined);
                    }
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>
        <CommandPalette
          isOpen={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          role={account.role}
          workspacePlane={workspacePlane}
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
            if (workspacePlane === "webmail" && !isWebmailTab) return;
            if (workspacePlane === "admin" && isWebmailTab) return;
            setWorkspaceMode(isWebmailTab ? "webmail" : "admin");
            setCurrentTab(tab);
          }}
        />
      </div>
    </WebmailProvider>
  );
}

export default App;

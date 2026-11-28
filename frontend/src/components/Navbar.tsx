import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Bell,
  Briefcase,
  Calendar,
  Contact,
  Languages,
  ListChecks,
  LogOut,
  Mail,
  Moon,
  PanelLeft,
  Search,
  Settings,
  Shield,
  Sun,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type {
  BrandingSettings,
  LocaleCode,
  MailboxAccount,
  NotificationItem,
  OverviewMetrics,
} from "../types";
import { apiFetch } from "../lib/api";
import { safeFixed } from "../lib/format";
import { useOptionalWebmail } from "../webmail/WebmailContext";
import {
  isWebmailNavAllowedByCos,
  SidebarQuickSettings,
} from "./SidebarQuickSettings";
import { WebmailProfileMenu } from "./WebmailProfileMenu";

interface NavbarProps {
  account: MailboxAccount | null;
  workspaceMode: "admin" | "webmail";
  workspacePlane?: "admin" | "webmail" | null;
  currentTab?: string;
  onSelectTab?: (tabId: string) => void;
  onSwitchWorkspace?: (mode: "admin" | "webmail") => void;
  onLogout: () => void;
  onOpenCommandPalette: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  notifications?: ReadonlyArray<NotificationItem>;
  telemetry?: OverviewMetrics | null;
  canAccessAdmin?: boolean;
  apiEnabled?: boolean;
  branding?: BrandingSettings | null;
}

interface WebmailTopTabDef {
  readonly id: string;
  readonly icon: LucideIcon;
  readonly shortKey: string;
  readonly ariaKey: string;
  readonly fallbackShort: string;
  readonly fallbackAria: string;
  readonly optional?: boolean;
}

const SELF_SERVICE_TAB = "self-service";
const CMD_PLACEHOLDER_KEY = "app.command_placeholder";

const WEBMAIL_TOP_TABS: ReadonlyArray<WebmailTopTabDef> = [
  {
    id: "webmail",
    icon: Mail,
    shortKey: "nav.tab_mail",
    ariaKey: "nav.webmail",
    fallbackShort: "Mail",
    fallbackAria: "Webmail Workspace",
  },
  {
    id: "calendar",
    icon: Calendar,
    shortKey: "nav.tab_calendar",
    ariaKey: "nav.calendar",
    fallbackShort: "Calendar",
    fallbackAria: "Calendar & Resources",
    optional: true,
  },
  {
    id: "contacts",
    icon: Contact,
    shortKey: "nav.tab_contacts",
    ariaKey: "nav.contacts",
    fallbackShort: "Contacts",
    fallbackAria: "Contacts & Corporate GAL",
    optional: true,
  },
  {
    id: "tasks",
    icon: ListChecks,
    shortKey: "nav.tab_tasks",
    ariaKey: "nav.tasks",
    fallbackShort: "Tasks",
    fallbackAria: "Tasks (VTODO)",
    optional: true,
  },
  {
    id: "briefcase",
    icon: Briefcase,
    shortKey: "nav.tab_briefcase",
    ariaKey: "nav.briefcase",
    fallbackShort: "Briefcase",
    fallbackAria: "Briefcase WebDAV",
    optional: true,
  },
  {
    id: SELF_SERVICE_TAB,
    icon: Settings,
    shortKey: "nav.tab_settings",
    ariaKey: "nav.settings",
    fallbackShort: "Settings",
    fallbackAria: "Settings",
  },
];

const BTN_ICON_CLS =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-bg-elevated text-text-secondary hover:text-text-primary hover:border-accent-primary/50 transition-colors";
const TAB_BTN_BASE_CLS =
  "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 xl:px-3 py-1.5 min-h-[34px] text-xs font-semibold whitespace-nowrap transition-all";
const TAB_BTN_ACTIVE_CLS = `${TAB_BTN_BASE_CLS} bg-bg-card text-accent-text shadow-xs ring-1 ring-border-subtle`;
const TAB_BTN_IDLE_CLS = `${TAB_BTN_BASE_CLS} text-text-secondary hover:text-text-primary hover:bg-bg-card/60`;
const SWITCH_PILL_BASE =
  "rounded-md px-2 py-1 font-semibold whitespace-nowrap transition-colors";

function isWebmailTabActive(tabId: string, currentTab: string): boolean {
  if (tabId === "webmail") {
    return currentTab === "webmail" || currentTab === "shared-inbox";
  }
  return currentTab === tabId;
}

interface WorkspaceSwitchProps {
  readonly workspaceMode: "admin" | "webmail";
  readonly workspacePlane: "admin" | "webmail" | null;
  readonly canAccessAdmin: boolean;
  readonly adminPanelHref: string;
  readonly onSwitchWorkspace?: (mode: "admin" | "webmail") => void;
  readonly t: (key: string) => string;
}

const WorkspaceSwitch: React.FC<WorkspaceSwitchProps> = ({
  workspaceMode,
  workspacePlane,
  canAccessAdmin,
  adminPanelHref,
  onSwitchWorkspace,
  t,
}) => {
  if (onSwitchWorkspace && canAccessAdmin) {
    const responsiveVis =
      workspaceMode === "webmail"
        ? "hidden md:flex lg:hidden xl:flex"
        : "hidden md:flex";
    return (
      <div
        className={`${responsiveVis} items-center rounded-lg border border-border-subtle bg-bg-elevated p-0.5 text-[11px]`}
      >
        <button
          type="button"
          onClick={() => onSwitchWorkspace("admin")}
          className={`${SWITCH_PILL_BASE} ${
            workspaceMode === "admin"
              ? "bg-accent-primary text-white"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <span className="hidden 2xl:inline">{t("app.mode_admin")}</span>
          <span className="2xl:hidden">Admin</span>
        </button>
        <button
          type="button"
          onClick={() => onSwitchWorkspace("webmail")}
          className={`${SWITCH_PILL_BASE} ${
            workspaceMode === "webmail"
              ? "bg-accent-primary text-white"
              : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <span className="hidden 2xl:inline">{t("app.mode_webmail")}</span>
          <span className="2xl:hidden">Webmail</span>
        </button>
      </div>
    );
  }

  if (!onSwitchWorkspace && workspacePlane === "admin") {
    const webmailUrl =
      typeof window !== "undefined"
        ? `https://${window.location.hostname}/`
        : "https://localhost/";
    return (
      <a
        href={webmailUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 text-[11px] font-semibold text-text-secondary hover:text-text-primary hover:border-accent-primary/50 whitespace-nowrap transition-colors"
      >
        <Mail className="h-3.5 w-3.5 text-accent-primary" aria-hidden="true" />
        <span className="hidden xl:inline">{t("app.open_webmail")}</span>
        <span className="xl:hidden">Webmail</span>
      </a>
    );
  }

  if (!onSwitchWorkspace && workspacePlane === "webmail" && canAccessAdmin) {
    return (
      <a
        href={adminPanelHref}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="webmail-admin-area-btn"
        title={t("app.mode_admin")}
        className="inline-flex items-center gap-1.5 rounded-lg border border-accent-primary/40 bg-accent-primary/15 px-2.5 py-1 text-[11px] font-semibold text-accent-text hover:bg-accent-primary hover:text-white whitespace-nowrap transition-colors"
      >
        <Shield className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">{t("app.open_admin")}</span>
        <span className="sm:hidden">Admin</span>
      </a>
    );
  }

  return null;
};

interface NotificationsBellProps {
  readonly notifications: ReadonlyArray<NotificationItem>;
  readonly notifOpen: boolean;
  readonly onToggle: () => void;
  readonly notifRef: React.RefObject<HTMLDivElement | null>;
  readonly t: (key: string) => string;
}

const NotificationsBell: React.FC<NotificationsBellProps> = ({
  notifications,
  notifOpen,
  onToggle,
  notifRef,
  t,
}) => {
  const unreadCount = notifications.filter((n) => !n.read).length;
  return (
    <div className="relative" ref={notifRef}>
      <button
        type="button"
        onClick={onToggle}
        aria-label={t("common.notifications")}
        aria-expanded={notifOpen}
        className={`relative ${BTN_ICON_CLS}`}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-status-danger text-[9px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {notifOpen && (
        <div className="fixed sm:absolute right-2 sm:right-0 left-2 sm:left-auto mt-2 sm:w-80 rounded-xl border border-border-subtle bg-bg-card p-3 shadow-xl z-50">
          <div className="flex items-center justify-between pb-2 border-b border-border-subtle text-xs font-bold">
            <span className="flex items-center gap-1.5">
              <Shield
                className="h-3.5 w-3.5 text-accent-text"
                aria-hidden="true"
              />
              {t("common.notifications")}
            </span>
            <span className="font-mono text-[10px] text-accent-text">
              {unreadCount}
            </span>
          </div>
          <div className="py-2 space-y-2 max-h-[min(16rem,55dvh)] overflow-y-auto overscroll-y-contain">
            {notifications.length === 0 ? (
              <p className="text-xs text-text-secondary text-center py-4">
                {t("common.empty")}
              </p>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-border-subtle bg-bg-elevated/60 p-2 text-xs"
                >
                  <div className="font-semibold text-text-primary">
                    {item.title}
                  </div>
                  <p className="text-[11px] text-text-secondary mt-0.5">
                    {item.description}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const Navbar: React.FC<Readonly<NavbarProps>> = ({
  account,
  workspaceMode,
  workspacePlane = null,
  currentTab = "webmail",
  onSelectTab,
  onSwitchWorkspace,
  onLogout,
  onOpenCommandPalette,
  isDark,
  onToggleTheme,
  isSidebarCollapsed = false,
  onToggleSidebar,
  notifications = [],
  telemetry = null,
  canAccessAdmin = true,
  apiEnabled = false,
  branding = null,
}) => {
  const { t, i18n } = useTranslation();
  const webmail = useOptionalWebmail();
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!notifOpen) {
      return undefined;
    }
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNotifOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [notifOpen]);

  const toggleLanguage = () => {
    const nextLang: LocaleCode = i18n.language === "id" ? "en" : "id";
    void i18n.changeLanguage(nextLang);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("sparkmail_locale", nextLang);
    }
    if (account && apiEnabled) {
      void apiFetch("/api/user/v1/profile/preferences", {
        method: "PATCH",
        body: JSON.stringify({ locale: nextLang }),
      }).catch(() => undefined);
    }
  };

  const cpuText = telemetry
    ? `CPU ${safeFixed(telemetry.cpu_percent, 1)}%`
    : "Postfix / Dovecot / JMAP";
  const adminPanelHref =
    typeof window !== "undefined"
      ? `https://${window.location.hostname}:19443/`
      : "https://localhost:19443/";

  const hiddenTabs = webmail?.hiddenSidebarTabs ?? [];
  const visibleWebmailTabs = WEBMAIL_TOP_TABS.filter((tab) => {
    if (!tab.optional) return true;
    if (!isWebmailNavAllowedByCos(tab.id, webmail?.effectivePolicy)) {
      return false;
    }
    return (
      !hiddenTabs.includes(tab.id) || isWebmailTabActive(tab.id, currentTab)
    );
  });

  const isWebmail = workspaceMode === "webmail";

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border-subtle bg-bg-card/90 backdrop-blur-md">
      <div className="landscape-compact-header flex flex-wrap lg:flex-nowrap min-h-14 items-center justify-between gap-x-2 gap-y-1.5 py-1.5 lg:py-0 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:px-5 min-w-0">
        <div className="order-1 flex items-center gap-2 min-w-0 shrink-0">
          {!isWebmail && onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label={
                isSidebarCollapsed ? t("sidebar.expand") : t("sidebar.collapse")
              }
              className={BTN_ICON_CLS}
            >
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <div className="flex items-center gap-2 shrink-0">
            {branding?.logo_data_url ? (
              <img
                src={branding.logo_data_url}
                alt={branding.brand_name || t("app.brand")}
                className="h-8 w-8 rounded-lg object-cover border border-border-subtle bg-bg-elevated"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-primary text-white shadow-xs">
                <Mail className="h-4 w-4" aria-hidden="true" />
              </div>
            )}
            <span className="hidden min-[360px]:inline sm:hidden font-bold tracking-tight text-sm text-text-primary whitespace-nowrap truncate max-w-[110px]">
              {branding?.brand_name?.trim() || "SparkMail"}
            </span>
            <div className="hidden sm:flex items-center gap-1.5">
              <span className="font-bold tracking-tight text-sm text-text-primary whitespace-nowrap">
                {branding?.brand_name?.trim() || t("app.brand")}
              </span>
              <span className="hidden 2xl:inline-block rounded bg-accent-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-text border border-accent-primary/30">
                v1.1.2
              </span>
            </div>
          </div>

          <WorkspaceSwitch
            workspaceMode={workspaceMode}
            workspacePlane={workspacePlane}
            canAccessAdmin={canAccessAdmin}
            adminPanelHref={adminPanelHref}
            onSwitchWorkspace={onSwitchWorkspace}
            t={t}
          />
        </div>

        {isWebmail ? (
          <nav
            aria-label={t("nav.webmail", {
              defaultValue: "Webmail Workspace",
            })}
            className="order-3 lg:order-2 w-full lg:w-auto flex items-center gap-1 overflow-x-auto border-t border-border-subtle/70 pt-1.5 lg:border lg:border-border-subtle lg:bg-bg-elevated/80 lg:rounded-xl lg:p-1 min-w-0"
          >
            {visibleWebmailTabs.map((tab) => {
              const Icon = tab.icon;
              const active = isWebmailTabActive(tab.id, currentTab);
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab?.(tab.id)}
                  aria-label={t(tab.ariaKey, {
                    defaultValue: tab.fallbackAria,
                  })}
                  aria-current={active ? "page" : undefined}
                  className={active ? TAB_BTN_ACTIVE_CLS : TAB_BTN_IDLE_CLS}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {t(tab.shortKey, { defaultValue: tab.fallbackShort })}
                  </span>
                </button>
              );
            })}
          </nav>
        ) : (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label={t(CMD_PLACEHOLDER_KEY)}
            className="hidden lg:flex lg:order-2 flex-1 min-w-0 max-w-md items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-secondary hover:border-accent-primary/50 transition-colors"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t("app.command_short")}</span>
            </span>
            <kbd className="shrink-0 rounded border border-border-subtle bg-bg-canvas px-1.5 py-0.5 font-mono text-[10px]">
              Cmd+K
            </kbd>
          </button>
        )}

        <div className="order-2 lg:order-3 ml-auto lg:ml-0 flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label={t(CMD_PLACEHOLDER_KEY)}
            title={t(CMD_PLACEHOLDER_KEY)}
            className={isWebmail ? BTN_ICON_CLS : `${BTN_ICON_CLS} lg:hidden`}
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>

          {!isWebmail && (
            <div className="hidden xl:flex items-center gap-1.5 rounded-full border border-status-success/30 bg-status-success/10 px-2.5 py-1 text-[11px] font-mono text-status-success whitespace-nowrap">
              <span className="h-2 w-2 rounded-full bg-status-success" />
              <span>
                {apiEnabled ? t("app.health_healthy") : t("app.health_demo")}
              </span>
              <span className="text-text-muted">|</span>
              <span className="text-text-secondary tabular-nums">
                {cpuText}
              </span>
            </div>
          )}

          {isWebmail && webmail && (
            <SidebarQuickSettings
              variant="topbar"
              webmail={webmail}
              isDark={isDark}
              onToggleTheme={onToggleTheme}
              onOpenFullSettings={() => onSelectTab?.(SELF_SERVICE_TAB)}
            />
          )}

          <NotificationsBell
            notifications={notifications}
            notifOpen={notifOpen}
            onToggle={() => setNotifOpen((prev) => !prev)}
            notifRef={notifRef}
            t={t}
          />

          {isWebmail && account ? (
            <WebmailProfileMenu
              account={account}
              isDark={isDark}
              onToggleTheme={onToggleTheme}
              canAccessAdmin={canAccessAdmin}
              adminPanelHref={adminPanelHref}
              onOpenSettings={() => onSelectTab?.(SELF_SERVICE_TAB)}
              onLogout={onLogout}
            />
          ) : (
            <>
              <button
                type="button"
                onClick={toggleLanguage}
                title={t("app.switch_language")}
                aria-label={t("app.switch_language")}
                className="flex h-9 items-center gap-1 rounded-lg border border-border-subtle bg-bg-elevated px-2 text-xs font-semibold text-text-secondary hover:text-text-primary transition-colors"
              >
                <Languages className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="uppercase font-mono text-[11px]">
                  {i18n.language}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                title={
                  isDark
                    ? t("app.switch_theme_light")
                    : t("app.switch_theme_dark")
                }
                aria-label={
                  isDark
                    ? t("app.switch_theme_light")
                    : t("app.switch_theme_dark")
                }
                className={BTN_ICON_CLS}
              >
                {isDark ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              {account && (
                <button
                  type="button"
                  onClick={onLogout}
                  title={t("auth.sign_out")}
                  aria-label={t("auth.sign_out")}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-bg-elevated text-text-secondary hover:text-status-danger transition-colors"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
};

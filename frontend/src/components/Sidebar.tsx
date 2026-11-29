import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  Archive,
  BarChart3,
  Briefcase,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Contact,
  FileCode2,
  FolderKanban,
  Globe,
  HardDrive,
  History,
  Inbox,
  KeyRound,
  Layers,
  LayoutDashboard,
  ListChecks,
  Mail,
  Palette,
  Radar,
  Route,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Terminal,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import type { UserRole } from "../types";
import { canAccessFeature, type FeatureKey } from "../hooks/useFeatureGate";
import { useOptionalWebmail } from "../webmail/WebmailContext";
import {
  isWebmailNavAllowedByCos,
  SidebarQuickSettings,
} from "./SidebarQuickSettings";

export interface NavItemDef {
  readonly id: string;
  readonly labelKey: string;
  readonly icon: React.ComponentType<{ className?: string }>;
  readonly feature: FeatureKey;
  readonly mode: "admin" | "webmail";
}

export const NAV_ITEMS: ReadonlyArray<NavItemDef> = [
  {
    id: "overview",
    labelKey: "nav.overview",
    icon: LayoutDashboard,
    feature: "overview",
    mode: "admin",
  },
  {
    id: "noc-sla",
    labelKey: "nav.noc_sla",
    icon: Radar,
    feature: "noc_sla",
    mode: "admin",
  },
  {
    id: "domains",
    labelKey: "nav.domains",
    icon: Globe,
    feature: "domains",
    mode: "admin",
  },
  {
    id: "accounts",
    labelKey: "nav.accounts",
    icon: Users,
    feature: "accounts",
    mode: "admin",
  },
  {
    id: "aliases",
    labelKey: "nav.aliases",
    icon: Mail,
    feature: "aliases",
    mode: "admin",
  },
  {
    id: "distribution-lists",
    labelKey: "nav.distribution_lists",
    icon: FolderKanban,
    feature: "distribution_lists",
    mode: "admin",
  },
  {
    id: "cos",
    labelKey: "nav.cos",
    icon: Layers,
    feature: "cos",
    mode: "admin",
  },
  {
    id: "delegated-admins",
    labelKey: "nav.delegated_admins",
    icon: UserCheck,
    feature: "delegated_admins",
    mode: "admin",
  },
  {
    id: "gateway-rules",
    labelKey: "nav.gateway_rules",
    icon: ShieldAlert,
    feature: "gateway_rules",
    mode: "admin",
  },
  {
    id: "transport-maps",
    labelKey: "nav.transport_maps",
    icon: Route,
    feature: "gateway_rules",
    mode: "admin",
  },
  {
    id: "quarantine",
    labelKey: "nav.quarantine",
    icon: ShieldCheck,
    feature: "quarantine",
    mode: "admin",
  },
  {
    id: "tracking",
    labelKey: "nav.tracking",
    icon: Activity,
    feature: "tracking",
    mode: "admin",
  },
  {
    id: "telemetry",
    labelKey: "nav.telemetry",
    icon: BarChart3,
    feature: "tracking",
    mode: "admin",
  },
  {
    id: "queue",
    labelKey: "nav.queue",
    icon: Server,
    feature: "queue",
    mode: "admin",
  },
  {
    id: "mta",
    labelKey: "nav.mta_settings",
    icon: Sliders,
    feature: "gateway_rules",
    mode: "admin",
  },
  {
    id: "security-firewall",
    labelKey: "nav.security_firewall",
    icon: ShieldCheck,
    feature: "security_firewall",
    mode: "admin",
  },
  {
    id: "config-editor",
    labelKey: "nav.config_editor",
    icon: FileCode2,
    feature: "config_editor",
    mode: "admin",
  },
  {
    id: "terminal",
    labelKey: "nav.terminal",
    icon: Terminal,
    feature: "terminal",
    mode: "admin",
  },
  {
    id: "backups",
    labelKey: "nav.backups",
    icon: HardDrive,
    feature: "backups",
    mode: "admin",
  },
  {
    id: "sso-wizard",
    labelKey: "nav.sso_wizard",
    icon: KeyRound,
    feature: "sso_wizard",
    mode: "admin",
  },
  {
    id: "branding",
    labelKey: "nav.branding",
    icon: Palette,
    feature: "branding",
    mode: "admin",
  },
  {
    id: "audit-logs",
    labelKey: "nav.audit_logs",
    icon: History,
    feature: "audit_logs",
    mode: "admin",
  },
  {
    id: "security-posture",
    labelKey: "nav.security_posture",
    icon: ShieldCheck,
    feature: "security_posture",
    mode: "admin",
  },
  {
    id: "dmarc-reports",
    labelKey: "nav.dmarc_reports",
    icon: Activity,
    feature: "dmarc_reports",
    mode: "admin",
  },
  {
    id: "archive-ediscovery",
    labelKey: "nav.archive_ediscovery",
    icon: Archive,
    feature: "archiving_ediscovery",
    mode: "admin",
  },
  {
    id: "hsm-storage",
    labelKey: "nav.hsm_storage",
    icon: HardDrive,
    feature: "hsm_storage",
    mode: "admin",
  },
  {
    id: "mobile-devices",
    labelKey: "nav.mobile_devices",
    icon: Smartphone,
    feature: "mobile_devices",
    mode: "admin",
  },
  {
    id: "webmail",
    labelKey: "nav.webmail",
    icon: Mail,
    feature: "webmail",
    mode: "webmail",
  },
  {
    id: "shared-inbox",
    labelKey: "nav.shared_inbox",
    icon: Inbox,
    feature: "shared_inbox",
    mode: "webmail",
  },
  {
    id: "calendar",
    labelKey: "nav.calendar",
    icon: Calendar,
    feature: "calendar",
    mode: "webmail",
  },
  {
    id: "tasks",
    labelKey: "nav.tasks",
    icon: ListChecks,
    feature: "tasks",
    mode: "webmail",
  },
  {
    id: "contacts",
    labelKey: "nav.contacts",
    icon: Contact,
    feature: "contacts",
    mode: "webmail",
  },
  {
    id: "briefcase",
    labelKey: "nav.briefcase",
    icon: Briefcase,
    feature: "briefcase",
    mode: "webmail",
  },
  {
    id: "self-service",
    labelKey: "nav.self_service",
    icon: Settings,
    feature: "self_service",
    mode: "webmail",
  },
];

interface SidebarProps {
  readonly currentTab: string;
  readonly onSelectTab: (tab: string) => void;
  readonly role: UserRole;
  readonly workspaceMode: "admin" | "webmail";
  readonly accountEmail?: string;
  readonly accountName?: string;
  readonly isDark?: boolean;
  readonly onToggleTheme?: () => void;
  readonly isCollapsed?: boolean;
  readonly onToggleCollapse?: () => void;
  readonly isMobileOpen?: boolean;
  readonly onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  role,
  workspaceMode,
  accountEmail,
  accountName,
  isDark = true,
  onToggleTheme,
  isCollapsed = false,
  onToggleCollapse,
  isMobileOpen = false,
  onCloseMobile,
}) => {
  const { t } = useTranslation();
  const webmail = useOptionalWebmail();
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false,
  );

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return undefined;
    }
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!isMobileOpen || !isMobileViewport) {
      return undefined;
    }
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile?.();
    };
    document.addEventListener("keydown", onEsc);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onEsc);
    };
  }, [isMobileOpen, isMobileViewport, onCloseMobile]);

  const hiddenWebmailTabs = webmail?.hiddenSidebarTabs ?? [];
  const effectivePolicy = webmail?.effectivePolicy ?? null;

  const visibleItems = NAV_ITEMS.filter((item) => {
    if (item.mode !== workspaceMode || !canAccessFeature(role, item.feature)) {
      return false;
    }
    if (workspaceMode === "webmail") {
      if (!isWebmailNavAllowedByCos(item.id, effectivePolicy)) {
        return false;
      }
      if (hiddenWebmailTabs.includes(item.id) && item.id !== currentTab) {
        return false;
      }
    }
    return true;
  });
  const drawerHidden = isMobileViewport && !isMobileOpen;
  const showLabels = !isCollapsed || isMobileOpen;

  return (
    <>
      {isMobileOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
        />
      )}
      <aside
        aria-label="Primary Sidebar Navigation"
        aria-hidden={drawerHidden ? true : undefined}
        inert={drawerHidden}
        className={`fixed inset-y-0 left-0 z-50 h-dvh md:sticky md:top-14 md:self-start md:h-[calc(100dvh-3.5rem)] border-r border-border-subtle bg-bg-card flex flex-col shrink-0 transition-transform duration-200 ease-out select-none pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pb-[max(0.25rem,env(safe-area-inset-bottom))] ${
          isMobileOpen
            ? "translate-x-0 w-72 shadow-2xl"
            : "-translate-x-full md:translate-x-0 invisible md:visible"
        } ${isCollapsed ? "md:w-16" : "md:w-64"}`}
      >
        <div className="shrink-0 p-3 border-b border-border-subtle flex items-center justify-between gap-2">
          {showLabels && (
            <div className="px-1 min-w-0 flex-1">
              {workspaceMode === "admin" ? (
                <>
                  <div className="text-[10px] font-extrabold uppercase tracking-widest text-text-secondary truncate">
                    {role}
                  </div>
                  <div className="text-[11px] font-mono text-text-muted truncate">
                    {t("app.mode_admin")}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="text-xs font-semibold text-text-primary truncate">
                      {accountName || accountEmail || t("app.brand")}
                    </div>
                    {role !== "user" && (
                      <a
                        href={
                          typeof window !== "undefined"
                            ? `https://${window.location.hostname}:19443/`
                            : "https://localhost:19443/"
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        title={t("app.mode_admin")}
                        className="shrink-0 inline-flex items-center gap-1 rounded border border-accent-primary/40 bg-accent-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent-text hover:bg-accent-primary hover:text-white transition-colors"
                      >
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        <span>{t("app.open_admin")}</span>
                      </a>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-text-muted truncate">
                    {accountEmail || t("app.mode_webmail")}
                  </div>
                </>
              )}
            </div>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={t("common.close")}
              className="md:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-bg-elevated text-text-secondary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-2 py-3 space-y-1">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            const label = t(item.labelKey);
            return (
              <button
                type="button"
                key={item.id}
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile?.();
                }}
                title={!showLabels ? label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  isActive
                    ? "bg-accent-primary text-white"
                    : "text-text-secondary hover:text-text-primary hover:bg-bg-elevated"
                } ${!showLabels ? "justify-center px-0" : ""}`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {showLabels && (
                  <span className="truncate text-left">{label}</span>
                )}
              </button>
            );
          })}
        </nav>

        {workspaceMode === "webmail" && webmail && (
          <SidebarQuickSettings
            webmail={webmail}
            showLabels={showLabels}
            isDark={isDark}
            onToggleTheme={onToggleTheme}
            onOpenFullSettings={() => {
              onSelectTab("self-service");
              onCloseMobile?.();
            }}
          />
        )}

        {onToggleCollapse && (
          <div className="hidden md:flex shrink-0 p-2 border-t border-border-subtle justify-end">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="flex items-center justify-center h-8 w-8 rounded-lg border border-border-subtle bg-bg-elevated text-text-secondary hover:text-text-primary"
            >
              {isCollapsed ? (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        )}
      </aside>
    </>
  );
};

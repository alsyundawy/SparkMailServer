import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, Lock, Moon, RotateCcw, Sliders, Sun } from "lucide-react";
import type { EffectiveMailboxPolicy } from "../types";
import type { MailLayoutMode } from "../webmail/types";
import type { WebmailContextValue } from "../webmail/WebmailContext";

export const OPTIONAL_WEBMAIL_MENU_ITEMS: ReadonlyArray<{
  readonly id: string;
  readonly labelKey: string;
}> = [
  { id: "shared-inbox", labelKey: "nav.shared_inbox" },
  { id: "calendar", labelKey: "nav.calendar" },
  { id: "tasks", labelKey: "nav.tasks" },
  { id: "contacts", labelKey: "nav.contacts" },
  { id: "briefcase", labelKey: "nav.briefcase" },
];

export function isWebmailNavAllowedByCos(
  itemId: string,
  policy?: EffectiveMailboxPolicy | null,
): boolean {
  if (!policy) return true;
  if (itemId === "calendar") return policy.calendar_enabled;
  if (itemId === "contacts") return policy.contacts_enabled;
  if (itemId === "tasks") return policy.tasks_enabled || policy.notes_enabled;
  if (itemId === "briefcase") return policy.briefcase_enabled;
  return true;
}

interface SidebarQuickSettingsProps {
  readonly webmail: WebmailContextValue;
  readonly showLabels: boolean;
  readonly isDark?: boolean;
  readonly onToggleTheme?: () => void;
  readonly onOpenFullSettings: () => void;
}

const LAYOUT_OPTIONS: ReadonlyArray<{
  readonly id: MailLayoutMode;
  readonly label: string;
}> = [
  { id: "right", label: "Right" },
  { id: "bottom", label: "Bottom" },
  { id: "list", label: "List" },
];

const THEME_BTN_ACTIVE_CLS =
  "bg-bg-card text-text-primary border border-border-subtle";
const THEME_BTN_IDLE_CLS = "text-text-secondary hover:bg-bg-card";
const SEG_ACTIVE_CLS = "bg-accent-primary text-white";
const SEG_IDLE_CLS = "bg-bg-card text-text-secondary";

export const SidebarQuickSettings: React.FC<SidebarQuickSettingsProps> = ({
  webmail,
  showLabels,
  isDark = true,
  onToggleTheme,
  onOpenFullSettings,
}) => {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);

  const policy = webmail.effectivePolicy;
  const hiddenTabs = webmail.hiddenSidebarTabs;
  const activeLocale = i18n.language?.startsWith("id") ? "id" : "en";
  const quotaUsed = webmail.state.userProfile.quotaUsedMb;
  const quotaTotal = Math.max(webmail.state.userProfile.quotaTotalMb, 1);
  const quotaPct = Math.min(100, Math.round((quotaUsed / quotaTotal) * 100));

  const switchTheme = (targetDark: boolean) => {
    if (onToggleTheme && targetDark !== isDark) {
      onToggleTheme();
    }
    void webmail
      .savePreferencesToServer({ theme: targetDark ? "dark" : "light" })
      .catch(() => undefined);
  };

  const switchLanguage = (loc: "en" | "id") => {
    void webmail
      .savePreferencesToServer({ locale: loc })
      .catch(() => undefined);
  };

  return (
    <div className="relative shrink-0 px-2 py-2 border-t border-border-subtle">
      {open && (
        <div
          data-testid="sidebar-quick-settings-panel"
          className={`rounded-xl border border-border-subtle bg-bg-elevated p-2.5 space-y-2.5 text-xs shadow-lg overflow-y-auto overscroll-y-contain landscape-scroll-safe ${
            showLabels
              ? "mb-2 max-h-[min(22rem,55dvh)]"
              : "md:fixed md:left-16 md:bottom-14 md:w-64 md:z-50 md:max-h-[70dvh]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-text-primary">
              {t("sidebar.customize_menu", { defaultValue: "Sidebar Menu" })}
            </span>
            <button
              type="button"
              onClick={webmail.resetSidebarTabs}
              className="min-h-[24px] px-1 inline-flex items-center gap-1 text-[11px] font-medium text-accent-text hover:underline"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>{t("sidebar.reset_menu", { defaultValue: "Reset" })}</span>
            </button>
          </div>

          <div className="space-y-1">
            {OPTIONAL_WEBMAIL_MENU_ITEMS.map((mod) => {
              const allowedByCos = isWebmailNavAllowedByCos(mod.id, policy);
              const checked = allowedByCos && !hiddenTabs.includes(mod.id);
              return (
                <label
                  key={mod.id}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 ${
                    allowedByCos
                      ? "hover:bg-bg-card cursor-pointer text-text-primary"
                      : "opacity-60 cursor-not-allowed text-text-muted"
                  }`}
                >
                  <span className="truncate flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!allowedByCos}
                      onChange={() => webmail.toggleSidebarTab(mod.id)}
                      className="h-3.5 w-3.5 rounded accent-blue-600"
                    />
                    <span className="truncate">{t(mod.labelKey)}</span>
                  </span>
                  {!allowedByCos && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-500 shrink-0">
                      <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>
                        {t("sidebar.cos_locked", { defaultValue: "Admin COS" })}
                      </span>
                    </span>
                  )}
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1 pt-1 border-t border-border-subtle">
            <button
              type="button"
              onClick={() => switchTheme(false)}
              className={`min-h-[30px] rounded-lg px-2 flex items-center justify-center gap-1 font-medium ${
                isDark ? THEME_BTN_IDLE_CLS : THEME_BTN_ACTIVE_CLS
              }`}
            >
              <Sun className="h-3 w-3" aria-hidden="true" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => switchTheme(true)}
              className={`min-h-[30px] rounded-lg px-2 flex items-center justify-center gap-1 font-medium ${
                isDark ? THEME_BTN_ACTIVE_CLS : THEME_BTN_IDLE_CLS
              }`}
            >
              <Moon className="h-3 w-3" aria-hidden="true" />
              <span>Dark</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => switchLanguage("en")}
              className={`min-h-[28px] rounded-lg text-[11px] font-semibold ${
                activeLocale === "en" ? SEG_ACTIVE_CLS : SEG_IDLE_CLS
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => switchLanguage("id")}
              className={`min-h-[28px] rounded-lg text-[11px] font-semibold ${
                activeLocale === "id" ? SEG_ACTIVE_CLS : SEG_IDLE_CLS
              }`}
            >
              ID
            </button>
          </div>

          <div className="flex items-center gap-1">
            {LAYOUT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  webmail.updateWorkspacePrefs({ layoutMode: opt.id });
                  void webmail
                    .savePreferencesToServer({
                      layout_mode: opt.id,
                      reading_pane: opt.id,
                    })
                    .catch(() => undefined);
                }}
                className={`flex-1 min-h-[28px] rounded-lg text-[11px] font-medium ${
                  webmail.workspacePrefs.layoutMode === opt.id
                    ? SEG_ACTIVE_CLS
                    : SEG_IDLE_CLS
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="space-y-1 pt-1 border-t border-border-subtle">
            <div className="flex items-center justify-between text-[11px] text-text-muted">
              <span>{policy?.cos_name || "COS Default"}</span>
              <span className="font-mono">
                {quotaUsed}/{quotaTotal} MB
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-bg-card overflow-hidden">
              <div
                className="h-full bg-accent-primary"
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenFullSettings();
            }}
            className="w-full min-h-[32px] rounded-lg bg-accent-primary text-white text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <span>
              {t("sidebar.all_settings", { defaultValue: "Full Settings" })}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <button
        type="button"
        data-testid="sidebar-quick-settings-btn"
        aria-expanded={open}
        title={t("sidebar.quick_settings", { defaultValue: "Quick Settings" })}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold border border-border-subtle transition-colors ${
          open
            ? "bg-accent-primary/15 text-accent-text border-accent-primary/40"
            : "bg-bg-elevated text-text-secondary hover:text-text-primary"
        } ${showLabels ? "" : "justify-center px-0"}`}
      >
        <Sliders className="h-4 w-4 shrink-0" aria-hidden="true" />
        {showLabels && (
          <span className="truncate flex-1 text-left">
            {t("sidebar.quick_settings", { defaultValue: "Quick Settings" })}
          </span>
        )}
      </button>
    </div>
  );
};

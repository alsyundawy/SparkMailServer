import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  Languages,
  LogOut,
  Moon,
  Settings,
  Shield,
  ShieldCheck,
  Sun,
} from "lucide-react";
import type { LocaleCode, MailboxAccount } from "../types";
import { useOptionalWebmail } from "../webmail/WebmailContext";

interface WebmailProfileMenuProps {
  readonly account: MailboxAccount;
  readonly isDark: boolean;
  readonly onToggleTheme: () => void;
  readonly canAccessAdmin: boolean;
  readonly adminPanelHref: string;
  readonly onOpenSettings: () => void;
  readonly onLogout: () => void;
}

const MENU_ITEM_CLS =
  "w-full min-h-[36px] flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-text-primary hover:bg-bg-elevated transition-colors text-left";
const PILL_ACTIVE_CLS = "bg-accent-primary text-white shadow-xs";
const PILL_IDLE_CLS =
  "bg-bg-elevated text-text-secondary hover:text-text-primary";

function resolveInitials(name: string | undefined, email: string): string {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export const WebmailProfileMenu: React.FC<WebmailProfileMenuProps> = ({
  account,
  isDark,
  onToggleTheme,
  canAccessAdmin,
  adminPanelHref,
  onOpenSettings,
  onLogout,
}) => {
  const { t, i18n } = useTranslation();
  const webmail = useOptionalWebmail();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const policy = webmail?.effectivePolicy ?? account.effective_policy ?? null;
  const quotaUsed =
    webmail?.state.userProfile.quotaUsedMb ?? account.used_mb ?? 0;
  const quotaTotal = Math.max(
    webmail?.state.userProfile.quotaTotalMb ?? account.quota_mb ?? 5120,
    1,
  );
  const quotaPct = Math.min(100, Math.round((quotaUsed / quotaTotal) * 100));
  const activeLocale: LocaleCode = i18n.language?.startsWith("id")
    ? "id"
    : "en";
  const totpEnabled = Boolean(policy?.totp_enabled ?? account.totp_enabled);
  const initials = resolveInitials(account.display_name, account.email);

  const handleLocaleSwitch = (loc: LocaleCode) => {
    void i18n.changeLanguage(loc);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("sparkmail_locale", loc);
    }
    if (webmail) {
      void webmail
        .savePreferencesToServer({ locale: loc })
        .catch(() => undefined);
    }
  };

  const handleThemeSwitch = (targetDark: boolean) => {
    if (targetDark !== isDark) {
      onToggleTheme();
    }
    if (webmail) {
      void webmail
        .savePreferencesToServer({ theme: targetDark ? "dark" : "light" })
        .catch(() => undefined);
    }
  };

  return (
    <div className="relative shrink-0" ref={rootRef}>
      <button
        type="button"
        data-testid="webmail-profile-btn"
        aria-expanded={open}
        aria-label={t("profile.menu_label", {
          defaultValue: "Account Profile",
        })}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-9 items-center gap-2 rounded-full border border-border-subtle bg-bg-elevated pl-1 pr-2 sm:pr-2.5 text-left hover:border-accent-primary/50 transition-colors"
      >
        <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-primary text-[11px] font-bold text-white">
          {initials}
          <span
            aria-hidden="true"
            className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-bg-card bg-status-success"
          />
        </span>
        <span className="hidden xl:block max-w-32 truncate text-xs font-semibold text-text-primary">
          {account.display_name || account.email}
        </span>
        <ChevronDown
          className="h-3.5 w-3.5 shrink-0 text-text-secondary"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          data-testid="webmail-profile-panel"
          className="fixed sm:absolute right-2 sm:right-0 left-2 sm:left-auto mt-2 sm:w-80 rounded-2xl border border-border-subtle bg-bg-card p-3.5 shadow-2xl z-50 max-h-[min(32rem,78dvh)] landscape-scroll-safe overflow-y-auto overscroll-y-contain space-y-3"
        >
          <div className="flex items-start gap-3 pb-3 border-b border-border-subtle">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-primary text-sm font-bold text-white">
              {initials}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-sm font-semibold text-text-primary truncate">
                {account.display_name || account.email}
              </div>
              <div className="text-[11px] font-mono text-text-secondary truncate">
                {account.email}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-primary/15 px-2 py-0.5 text-[10px] font-semibold text-accent-text">
                  {policy?.cos_name || account.cos_name || "Default COS"}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    totpEnabled
                      ? "bg-status-success/15 text-status-success"
                      : "bg-bg-elevated text-text-muted"
                  }`}
                >
                  <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
                  {totpEnabled
                    ? t("profile.mfa_active", { defaultValue: "2FA Active" })
                    : t("profile.mfa_standard", {
                        defaultValue: "Password Auth",
                      })}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5 rounded-xl bg-bg-elevated/70 p-2.5 border border-border-subtle">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-text-secondary">
                {t("profile.quota_usage", { defaultValue: "Mailbox Quota" })}
              </span>
              <span className="font-mono tabular-nums font-semibold text-text-primary">
                {quotaUsed} / {quotaTotal} MB ({quotaPct}%)
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-bg-canvas overflow-hidden">
              <div
                className="h-full rounded-full bg-accent-primary"
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="space-y-1">
              <span className="font-medium text-text-muted block">
                {t("profile.appearance", { defaultValue: "Theme" })}
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-bg-canvas p-0.5 border border-border-subtle">
                <button
                  type="button"
                  onClick={() => handleThemeSwitch(false)}
                  className={`min-h-[28px] rounded-md flex items-center justify-center gap-1 font-semibold ${
                    isDark ? PILL_IDLE_CLS : PILL_ACTIVE_CLS
                  }`}
                >
                  <Sun className="h-3 w-3" aria-hidden="true" />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleThemeSwitch(true)}
                  className={`min-h-[28px] rounded-md flex items-center justify-center gap-1 font-semibold ${
                    isDark ? PILL_ACTIVE_CLS : PILL_IDLE_CLS
                  }`}
                >
                  <Moon className="h-3 w-3" aria-hidden="true" />
                  <span>Dark</span>
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <span className="font-medium text-text-muted flex items-center gap-1">
                <Languages className="h-3 w-3" aria-hidden="true" />
                {t("profile.language", { defaultValue: "Language" })}
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-bg-canvas p-0.5 border border-border-subtle">
                <button
                  type="button"
                  onClick={() => handleLocaleSwitch("en")}
                  className={`min-h-[28px] rounded-md font-semibold ${
                    activeLocale === "en" ? PILL_ACTIVE_CLS : PILL_IDLE_CLS
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => handleLocaleSwitch("id")}
                  className={`min-h-[28px] rounded-md font-semibold ${
                    activeLocale === "id" ? PILL_ACTIVE_CLS : PILL_IDLE_CLS
                  }`}
                >
                  ID
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-1 pt-1 border-t border-border-subtle">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
              className={MENU_ITEM_CLS}
            >
              <span className="flex items-center gap-2">
                <Settings
                  className="h-3.5 w-3.5 text-text-secondary"
                  aria-hidden="true"
                />
                <span>
                  {t("profile.open_settings", {
                    defaultValue: "Account & Settings",
                  })}
                </span>
              </span>
            </button>

            {canAccessAdmin && account.role !== "user" && (
              <a
                href={adminPanelHref}
                target="_blank"
                rel="noopener noreferrer"
                className={MENU_ITEM_CLS}
              >
                <span className="flex items-center gap-2 text-accent-text font-semibold">
                  <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("app.open_admin")}</span>
                </span>
                <span className="font-mono text-[10px] text-text-muted">
                  :19443
                </span>
              </a>
            )}

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className="w-full min-h-[36px] flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-status-danger hover:bg-status-danger/10 transition-colors text-left"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("auth.sign_out")}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

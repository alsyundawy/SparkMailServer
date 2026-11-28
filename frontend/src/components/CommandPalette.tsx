import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ExternalLink, Search, X } from "lucide-react";
import type { UserRole } from "../types";
import { canAccessFeature } from "../hooks/useFeatureGate";
import { useOptionalWebmail } from "../webmail/WebmailContext";
import { NAV_ITEMS } from "./Sidebar";
import { isWebmailNavAllowedByCos } from "./SidebarQuickSettings";

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTab: (tab: string, mode: "admin" | "webmail") => void;
  role: UserRole;
  workspacePlane?: "admin" | "webmail" | null;
}

const COMMAND_PLACEHOLDER_KEY = "app.command_placeholder";

export const CommandPalette: React.FC<Readonly<CommandPaletteProps>> = ({
  isOpen,
  onClose,
  onSelectTab,
  role,
  workspacePlane = null,
}) => {
  const { t } = useTranslation();
  const webmail = useOptionalWebmail();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const normalized = query.trim().toLowerCase();
  const filtered = NAV_ITEMS.filter(
    (item) =>
      (!workspacePlane || item.mode === workspacePlane) &&
      canAccessFeature(role, item.feature) &&
      (item.mode !== "webmail" ||
        isWebmailNavAllowedByCos(item.id, webmail?.effectivePolicy)) &&
      t(item.labelKey).toLowerCase().includes(normalized),
  );
  const placeholderText = t(COMMAND_PLACEHOLDER_KEY);

  return (
    <dialog
      open
      aria-modal="true"
      aria-label={placeholderText}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 m-0 h-screen h-dvh w-full max-h-none max-w-none flex items-start justify-center pt-[min(6rem,8dvh)] bg-black/60 backdrop-blur-sm border-0 p-3 sm:p-4 text-text-primary"
    >
      <div className="w-full max-w-lg max-h-[84dvh] landscape-scroll-safe flex flex-col rounded-xl border border-border-subtle bg-bg-card shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 border-b border-border-subtle px-4 py-3 bg-bg-elevated">
          <Search
            className="h-4 w-4 text-text-secondary shrink-0"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && filtered.length > 0) {
                e.preventDefault();
                onSelectTab(filtered[0].id, filtered[0].mode);
                onClose();
              }
            }}
            placeholder={placeholderText}
            aria-label={placeholderText}
            className="w-full min-w-0 bg-transparent text-sm text-text-primary placeholder:text-text-secondary focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-bg-card text-text-secondary hover:text-text-primary transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-2 max-h-[min(20rem,55dvh)] overflow-y-auto overscroll-y-contain space-y-1">
          {workspacePlane === "webmail" && role !== "user" && (
            <a
              href={
                typeof window !== "undefined"
                  ? `https://${window.location.hostname}:19443/`
                  : "https://localhost:19443/"
              }
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold text-accent-text hover:bg-bg-elevated transition-colors"
            >
              <span className="flex items-center gap-2.5 min-w-0 truncate">
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t("app.open_admin")}</span>
              </span>
              <span className="font-mono text-[10px] uppercase text-text-muted">
                :19443
              </span>
            </a>
          )}
          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-text-secondary">
              {t("common.no_commands")}
            </div>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => {
                    onSelectTab(item.id, item.mode);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-bg-elevated transition-colors text-left"
                >
                  <span className="flex items-center gap-2.5 min-w-0 truncate">
                    <Icon
                      className="h-4 w-4 text-accent-text shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">{t(item.labelKey)}</span>
                  </span>
                  <span className="font-mono text-[10px] uppercase text-text-muted">
                    {item.mode}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
};

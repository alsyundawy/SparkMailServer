import type { MailLayoutMode } from "../types";

export const THEME_STORAGE_KEY = "webmail_gui_client_theme";
export const MAIL_LAYOUT_STORAGE_KEY = "webmail_gui_client_mail_layout";
export const MAIL_PANE_WIDTH_STORAGE_KEY = "webmail_gui_client_pane_width";
export const MAIL_DENSITY_STORAGE_KEY = "webmail_gui_client_density";
export const MAIL_THREAD_MODE_STORAGE_KEY = "webmail_gui_client_thread_mode";

export const MIN_LIST_PANE_WIDTH = 300;
export const MAX_LIST_PANE_WIDTH = 540;
export const DEFAULT_LIST_PANE_WIDTH = 380;

export type ThemeMode = "light" | "dark";

export function resolveThemePreference(
  storedTheme: string | null | undefined,
  fallbackTheme: ThemeMode = "light",
): ThemeMode {
  if (storedTheme === "dark" || storedTheme === "light") {
    return storedTheme;
  }
  return fallbackTheme === "dark" ? "dark" : "light";
}

export function toggleThemePreference(current: ThemeMode): ThemeMode {
  return current === "dark" ? "light" : "dark";
}

export function resolveMailLayoutMode(
  storedLayout: string | null | undefined,
): MailLayoutMode {
  if (
    storedLayout === "right" ||
    storedLayout === "bottom" ||
    storedLayout === "list"
  ) {
    return storedLayout;
  }
  return "right";
}

export function toggleThreePaneLayout(current: MailLayoutMode): MailLayoutMode {
  return current === "right" ? "list" : "right";
}

export function clampListPaneWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_LIST_PANE_WIDTH;
  return Math.max(
    MIN_LIST_PANE_WIDTH,
    Math.min(MAX_LIST_PANE_WIDTH, Math.round(width)),
  );
}

export function readStoredTheme(): ThemeMode | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    return val === "dark" || val === "light" ? val : null;
  } catch {
    return null;
  }
}

export function writeStoredTheme(theme: ThemeMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function readStoredMailLayout(): MailLayoutMode {
  if (typeof window === "undefined") return "right";
  try {
    return resolveMailLayoutMode(
      window.localStorage.getItem(MAIL_LAYOUT_STORAGE_KEY),
    );
  } catch {
    return "right";
  }
}

export function writeStoredMailLayout(layout: MailLayoutMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MAIL_LAYOUT_STORAGE_KEY, layout);
  } catch {
    // Ignore storage errors
  }
}

export function readStoredListPaneWidth(): number {
  if (typeof window === "undefined") return DEFAULT_LIST_PANE_WIDTH;
  try {
    const raw = window.localStorage.getItem(MAIL_PANE_WIDTH_STORAGE_KEY);
    if (!raw) return DEFAULT_LIST_PANE_WIDTH;
    return clampListPaneWidth(Number(raw));
  } catch {
    return DEFAULT_LIST_PANE_WIDTH;
  }
}

export function writeStoredListPaneWidth(width: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      MAIL_PANE_WIDTH_STORAGE_KEY,
      String(clampListPaneWidth(width)),
    );
  } catch {
    // Ignore storage errors
  }
}

export function readStoredMailDensity(): "comfortable" | "compact" {
  if (typeof window === "undefined") return "comfortable";
  try {
    const val = window.localStorage.getItem(MAIL_DENSITY_STORAGE_KEY);
    return val === "compact" ? "compact" : "comfortable";
  } catch {
    return "comfortable";
  }
}

export function writeStoredMailDensity(
  density: "comfortable" | "compact",
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MAIL_DENSITY_STORAGE_KEY, density);
  } catch {
    // Ignore storage errors
  }
}

export function readStoredThreadMode(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const val = window.localStorage.getItem(MAIL_THREAD_MODE_STORAGE_KEY);
    return val === null ? true : val !== "false";
  } catch {
    return true;
  }
}

export function writeStoredThreadMode(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MAIL_THREAD_MODE_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

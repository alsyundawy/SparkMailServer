import type { ShortcutActionId, ShortcutConfig } from "../types";

export const SHORTCUT_STORAGE_KEY = "webmail_gui_client_shortcuts_v1";

export interface ShortcutActionMeta {
  id: ShortcutActionId;
  label: string;
  description: string;
  category: "navigasi" | "pesan" | "umum";
}

export const SHORTCUT_ACTION_META: ShortcutActionMeta[] = [
  {
    id: "compose",
    label: "Tulis Pesan",
    description: "Buka jendela Tulis Pesan baru",
    category: "pesan",
  },
  {
    id: "reply",
    label: "Balas Pesan",
    description: "Balas surat yang sedang dipilih",
    category: "pesan",
  },
  {
    id: "delete",
    label: "Hapus Pesan",
    description: "Pindahkan surat aktif ke folder Sampah",
    category: "pesan",
  },
  {
    id: "nextMessage",
    label: "Pesan Berikutnya",
    description: "Navigasi ke pesan berikutnya di daftar",
    category: "navigasi",
  },
  {
    id: "prevMessage",
    label: "Pesan Sebelumnya",
    description: "Navigasi ke pesan sebelumnya di daftar",
    category: "navigasi",
  },
  {
    id: "focusSearch",
    label: "Fokus Pencarian",
    description: "Fokus langsung ke bilah pencarian lanjutan",
    category: "navigasi",
  },
  {
    id: "toggleStar",
    label: "Bintang",
    description: "Beri atau hapus bintang pada surat aktif",
    category: "pesan",
  },
  {
    id: "archive",
    label: "Arsipkan",
    description: "Pindahkan surat aktif ke folder Arsip",
    category: "pesan",
  },
  {
    id: "toggleFlag",
    label: "Bendera Tindak Lanjut",
    description: "Tandai atau hapus bendera Tindak Lanjut",
    category: "pesan",
  },
  {
    id: "openHelp",
    label: "Pengelola Pintasan",
    description: "Buka atau tutup jendela pengelola pintasan",
    category: "umum",
  },
];

export const DEFAULT_SHORTCUT_BINDINGS: Record<ShortcutActionId, string> = {
  compose: "c",
  reply: "r",
  delete: "d",
  nextMessage: "j",
  prevMessage: "k",
  focusSearch: "/",
  toggleStar: "s",
  archive: "e",
  toggleFlag: "f",
  openHelp: "?",
};

export function createDefaultShortcutConfig(): ShortcutConfig {
  return {
    enabled: true,
    bindings: { ...DEFAULT_SHORTCUT_BINDINGS },
  };
}

export function normalizeShortcutKey(rawKey: string): string | null {
  const trimmed = rawKey.trim();
  if (trimmed.length !== 1) return null;
  if (/\s/.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

function mergeShortcutBindings(
  rawBindings: unknown,
): Record<ShortcutActionId, string> {
  const mergedBindings: Record<ShortcutActionId, string> = {
    ...DEFAULT_SHORTCUT_BINDINGS,
  };
  if (!rawBindings || typeof rawBindings !== "object") {
    return mergedBindings;
  }
  const bindingsMap = rawBindings as Partial<Record<ShortcutActionId, unknown>>;
  for (const actionId of Object.keys(
    DEFAULT_SHORTCUT_BINDINGS,
  ) as ShortcutActionId[]) {
    const candidate = bindingsMap[actionId];
    if (typeof candidate !== "string") continue;
    const normalized = normalizeShortcutKey(candidate);
    if (normalized) {
      mergedBindings[actionId] = normalized;
    }
  }
  return mergedBindings;
}

export function loadShortcutConfig(
  storage?: Pick<Storage, "getItem">,
): ShortcutConfig {
  const fallback = createDefaultShortcutConfig();
  const targetStorage =
    storage ??
    (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!targetStorage) return fallback;
  try {
    const raw = targetStorage.getItem(SHORTCUT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ShortcutConfig>;
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : true,
      bindings: mergeShortcutBindings(parsed.bindings),
    };
  } catch {
    return fallback;
  }
}

export function saveShortcutConfig(
  config: ShortcutConfig,
  storage?: Pick<Storage, "setItem">,
): void {
  const targetStorage =
    storage ??
    (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!targetStorage) return;
  try {
    targetStorage.setItem(SHORTCUT_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function rebindShortcutKey(
  config: ShortcutConfig,
  actionId: ShortcutActionId,
  rawKey: string,
): { config: ShortcutConfig; error?: string } {
  const normalized = normalizeShortcutKey(rawKey);
  if (!normalized) {
    return {
      config,
      error:
        "Gunakan satu tombol karakter yang valid (misal: c, r, d, j, k, /).",
    };
  }

  const conflictAction = (
    Object.keys(config.bindings) as ShortcutActionId[]
  ).find(
    (otherId) =>
      otherId !== actionId && config.bindings[otherId] === normalized,
  );
  if (conflictAction) {
    const meta = SHORTCUT_ACTION_META.find((m) => m.id === conflictAction);
    return {
      config,
      error: `Tombol "${normalized.toUpperCase()}" sudah digunakan oleh "${meta?.label ?? conflictAction}".`,
    };
  }

  return {
    config: {
      ...config,
      bindings: {
        ...config.bindings,
        [actionId]: normalized,
      },
    },
  };
}

export function resolveShortcutAction(
  eventKey: string,
  config: ShortcutConfig,
): ShortcutActionId | null {
  if (!config.enabled) return null;
  const normalized = normalizeShortcutKey(eventKey);
  if (!normalized) return null;
  for (const actionId of Object.keys(config.bindings) as ShortcutActionId[]) {
    if (config.bindings[actionId] === normalized) {
      return actionId;
    }
  }
  return null;
}

export function formatShortcutKeyLabel(key: string): string {
  return key.length === 1 ? key.toUpperCase() : key;
}

import type { SearchHistoryEntry } from "../types";

export const SEARCH_HISTORY_STORAGE_KEY =
  "webmail_gui_client_search_history_v1";
export const MAX_SEARCH_HISTORY_ITEMS = 8;

export function loadSearchHistory(
  storage?: Pick<Storage, "getItem">,
): SearchHistoryEntry[] {
  const targetStorage =
    storage ??
    (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!targetStorage) return [];
  try {
    const raw = targetStorage.getItem(SEARCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SearchHistoryEntry =>
          Boolean(item) &&
          typeof (item as SearchHistoryEntry).id === "string" &&
          typeof (item as SearchHistoryEntry).query === "string" &&
          (item as SearchHistoryEntry).query.trim().length > 0 &&
          typeof (item as SearchHistoryEntry).resultCount === "number" &&
          typeof (item as SearchHistoryEntry).usedAt === "string",
      )
      .slice(0, MAX_SEARCH_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function saveSearchHistory(
  entries: SearchHistoryEntry[],
  storage?: Pick<Storage, "setItem">,
): void {
  const targetStorage =
    storage ??
    (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!targetStorage) return;
  try {
    targetStorage.setItem(
      SEARCH_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_SEARCH_HISTORY_ITEMS)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function recordSearchHistoryEntry(
  entries: SearchHistoryEntry[],
  rawQuery: string,
  resultCount: number,
  nowIso: string = new Date().toISOString(),
): SearchHistoryEntry[] {
  const normalized = rawQuery.trim();
  if (!normalized) return entries;

  const deduped = entries.filter(
    (entry) => entry.query.trim().toLowerCase() !== normalized.toLowerCase(),
  );
  const nextEntry: SearchHistoryEntry = {
    id: `sh-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    query: normalized,
    resultCount: Math.max(0, Math.floor(resultCount)),
    usedAt: nowIso,
  };
  return [nextEntry, ...deduped].slice(0, MAX_SEARCH_HISTORY_ITEMS);
}

export function removeSearchHistoryEntry(
  entries: SearchHistoryEntry[],
  id: string,
): SearchHistoryEntry[] {
  return entries.filter((entry) => entry.id !== id);
}

export function clearSearchHistory(
  storage?: Pick<Storage, "removeItem">,
): SearchHistoryEntry[] {
  const targetStorage =
    storage ??
    (typeof window !== "undefined" ? window.localStorage : undefined);
  try {
    targetStorage?.removeItem(SEARCH_HISTORY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  return [];
}

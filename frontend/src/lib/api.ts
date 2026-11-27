export class APIError extends Error {
  status: number;
  errorCode: string;

  constructor(status: number, message: string, errorCode = "ERR_API_REQUEST") {
    super(message);
    this.name = "APIError";
    this.status = status;
    this.errorCode = errorCode;
  }
}

export function getCookie(name: string): string {
  if (typeof document === "undefined" || !document.cookie) {
    return "";
  }
  const target = `${encodeURIComponent(name)}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(target)) {
      return decodeURIComponent(trimmed.slice(target.length));
    }
  }
  return "";
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export async function apiFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const method = (init.method || "GET").toUpperCase();
  const headers = new Headers(init.headers);

  if (
    init.body !== undefined &&
    !(init.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  if (MUTATING_METHODS.has(method) && !headers.has("X-CSRF-Token")) {
    const csrfToken = getCookie("sparkmail_csrf");
    if (csrfToken) {
      headers.set("X-CSRF-Token", csrfToken);
    }
  }

  const response = await fetch(url, {
    ...init,
    method,
    headers,
    credentials: init.credentials ?? "same-origin",
  });

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!response.ok) {
    const errMsg =
      (typeof parsed.error === "string" && parsed.error) ||
      (typeof parsed.message === "string" && parsed.message) ||
      response.statusText ||
      `HTTP ${response.status}`;
    const errCode =
      typeof parsed.error_code === "string"
        ? parsed.error_code
        : "ERR_HTTP_STATUS";
    throw new APIError(response.status, errMsg, errCode);
  }

  return parsed as T;
}

async function clearIndexedDBDatabases(): Promise<void> {
  if (
    !("indexedDB" in window) ||
    typeof window.indexedDB.databases !== "function"
  ) {
    return;
  }
  const dbs = await window.indexedDB.databases();
  for (const db of dbs) {
    if (db.name) {
      window.indexedDB.deleteDatabase(db.name);
    }
  }
}

/** Purge client-side offline caches and IndexedDB on logout (CWE-312). */
export async function purgeOfflineClientCaches(): Promise<void> {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if ("caches" in window) {
      const names = await window.caches.keys();
      await Promise.all(names.map((name) => window.caches.delete(name)));
    }
  } catch {
    // Ignore storage denial in restricted contexts
  }
  try {
    await clearIndexedDBDatabases();
  } catch {
    // Ignore storage denial in restricted contexts
  }
}

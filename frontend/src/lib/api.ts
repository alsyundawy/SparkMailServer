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

let inMemoryAuthToken = "";
let inMemoryCsrfToken = "";

export function setAuthSession(token: string, csrfToken = ""): void {
  inMemoryAuthToken = token.trim();
  inMemoryCsrfToken = csrfToken.trim();
}

export function setCsrfToken(csrfToken: string): void {
  inMemoryCsrfToken = csrfToken.trim();
}

export function clearAuthSession(): void {
  inMemoryAuthToken = "";
  inMemoryCsrfToken = "";
}

export function hasAuthSession(): boolean {
  return inMemoryAuthToken.length > 0;
}

export function getWorkspacePlane(): "webmail" | "admin" | null {
  if (typeof document === "undefined") {
    return null;
  }
  const plane = document
    .querySelector('meta[name="sparkmail-workspace"]')
    ?.getAttribute("content");
  if (plane === "webmail" || plane === "admin") {
    return plane;
  }
  return null;
}

export function isLiveBackendExpected(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  const meta = document
    .querySelector('meta[name="sparkmail-api"]')
    ?.getAttribute("content");
  if (meta === "1") {
    return true;
  }
  // Vite local dev server (:3000) proxies /api to the Go Admin listener (:19440) and /jmap|/dav|/ws to Webmail (:12080).
  return window.location.port === "3000";
}

export async function probeLiveBackend(): Promise<boolean> {
  if (typeof window === "undefined" || typeof fetch !== "function") {
    return false;
  }
  if (!isLiveBackendExpected()) {
    return false;
  }
  const meta = document
    .querySelector('meta[name="sparkmail-api"]')
    ?.getAttribute("content");
  if (meta === "1") {
    return true;
  }
  try {
    const res = await fetch("/healthz", {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return false;
    }
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return false;
    }
    const payload = (await res.json()) as { status?: string };
    return payload?.status === "ok";
  } catch {
    return false;
  }
}

function buildRequestHeaders(init: RequestInit, method: string): Headers {
  const headers = new Headers(init.headers);
  if (inMemoryAuthToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${inMemoryAuthToken}`);
  }
  if (
    init.body !== undefined &&
    !(init.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }
  if (MUTATING_METHODS.has(method)) {
    if (!headers.has("X-Requested-With")) {
      headers.set("X-Requested-With", "XMLHttpRequest");
    }
    if (!headers.has("X-CSRF-Token")) {
      const csrfToken = inMemoryCsrfToken || getCookie("sparkmail_csrf");
      if (csrfToken) {
        headers.set("X-CSRF-Token", csrfToken);
      }
    }
  }
  return headers;
}

export async function apiFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const method = (init.method || "GET").toUpperCase();
  const headers = buildRequestHeaders(init, method);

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

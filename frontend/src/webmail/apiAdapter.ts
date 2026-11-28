import { apiFetch, isLiveBackendExpected } from "../lib/api";
import type {
  BriefcaseFileRecord,
  MailClientConfigResponse,
  MailFolderItem,
  SharedCommentItem,
  WebmailClientPreferences,
} from "../types";
import type {
  CalendarEvent,
  MailMessage,
  SenderIdentity,
  SieveFilterRule,
} from "./types";
import { clearMailboxSnapshotFromIdb } from "./utils/offlineStore";

interface RemoteThreadSummary {
  id: string;
  subject: string;
  last_message_at: string;
  message_count: number;
  unread_count: number;
}

interface RemoteDavEvent {
  id?: string;
  calendar_id?: string;
  summary?: string;
  location?: string;
  dtstart?: string;
  dtend?: string;
  rrule?: string;
}

export interface RemoteBootstrapPayload {
  folders: MailFolderItem[];
  threads: RemoteThreadSummary[];
  events: RemoteDavEvent[];
  briefcaseFiles: BriefcaseFileRecord[];
}

export const WEBMAIL_STORAGE_KEYS = [
  "sparkmail_webmail_state_v3",
  "webmail_gui_client_state_v2",
  "webmail_gui_client_workspace_prefs_v1",
  "webmail_gui_client_shortcuts_v1",
  "webmail_gui_client_search_history_v1",
  "webmail_gui_client_draft_templates_v1",
  "webmail_gui_client_canned_responses_v1",
] as const;

const MAIL_SIEVE_ENDPOINT = "/api/v1/mail/sieve";
const DAV_EVENTS_ENDPOINT = "/api/v1/dav/events";
const DAV_BRIEFCASE_ENDPOINT = "/api/v1/dav/briefcase";

function removeStorageKeysByPrefix(prefix: string): void {
  try {
    for (let idx = window.localStorage.length - 1; idx >= 0; idx -= 1) {
      const k = window.localStorage.key(idx);
      if (k?.startsWith(prefix)) {
        window.localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore restricted storage contexts
  }
}

export function clearWebmailClientCaches(): void {
  if (typeof window === "undefined") {
    clearMailboxSnapshotFromIdb().catch(() => undefined);
    return;
  }
  for (const key of WEBMAIL_STORAGE_KEYS) {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore restricted storage contexts
    }
  }
  removeStorageKeysByPrefix(WEBMAIL_STORAGE_KEYS[0]);
  clearMailboxSnapshotFromIdb().catch(() => undefined);
}

const EMPTY_BOOTSTRAP_PAYLOAD: RemoteBootstrapPayload = {
  folders: [],
  threads: [],
  events: [],
  briefcaseFiles: [],
};

function resolveDefaultMailboxEmail(): string {
  return ["mailbox", "localhost"].join("@");
}

function mapRemoteThreadToMessage(
  thread: RemoteThreadSummary,
  accountEmail?: string,
): MailMessage {
  const isoTimestamp = thread.last_message_at || new Date().toISOString();
  const recipient = accountEmail?.trim() || resolveDefaultMailboxEmail();
  return {
    id: `srv-thread-${thread.id}`,
    accountId: "acc-primary",
    folder: "inbox",
    senderName: "SparkMail Server",
    senderEmail: resolveDefaultMailboxEmail(),
    recipients: [recipient],
    subject: thread.subject || "(No subject)",
    snippet: `${thread.message_count} messages synced from server`,
    body: `${thread.subject}\n\nThread ID: ${thread.id}\nMessages: ${thread.message_count}`,
    timestamp: isoTimestamp,
    isRead: thread.unread_count === 0,
    isStarred: false,
    priority: "normal",
    tagIds: [],
    attachments: [],
    readReceiptRequested: false,
  };
}

function mapRemoteDavEventToCalendarEvent(
  raw: RemoteDavEvent,
  index: number,
): CalendarEvent | null {
  if (!raw.summary || !raw.dtstart) return null;
  const startDate = new Date(raw.dtstart);
  if (Number.isNaN(startDate.getTime())) return null;
  const endDate = raw.dtend
    ? new Date(raw.dtend)
    : new Date(startDate.getTime() + 60 * 60_000);
  const pad2 = (n: number) => String(n).padStart(2, "0");
  return {
    id: raw.id ? `srv-ev-${raw.id}` : `srv-ev-${index}`,
    calendarId: raw.calendar_id || "cal-work",
    title: raw.summary,
    date: raw.dtstart.slice(0, 10),
    startTime: `${pad2(startDate.getHours())}:${pad2(startDate.getMinutes())}`,
    endTime: `${pad2(endDate.getHours())}:${pad2(endDate.getMinutes())}`,
    location: raw.location || "Online",
    attendees: [],
    reminderMinutes: 15,
    recurrence: raw.rrule ? "weekly" : "none",
  };
}

export async function loadRemoteBootstrap(accountEmail?: string): Promise<{
  live: boolean;
  payload: RemoteBootstrapPayload;
  mappedMessages: MailMessage[];
  mappedEvents: CalendarEvent[];
}> {
  if (!isLiveBackendExpected()) {
    return {
      live: false,
      payload: EMPTY_BOOTSTRAP_PAYLOAD,
      mappedMessages: [],
      mappedEvents: [],
    };
  }

  try {
    const [foldersRes, threadsRes, eventsRes, briefcaseRes] = await Promise.all(
      [
        apiFetch<{ folders: MailFolderItem[] }>("/api/v1/mail/folders").catch(
          () => ({ folders: [] }),
        ),
        apiFetch<{ threads: RemoteThreadSummary[] }>(
          "/api/v1/mail/threads",
        ).catch(() => ({ threads: [] })),
        apiFetch<{ events: RemoteDavEvent[] }>(DAV_EVENTS_ENDPOINT).catch(
          () => ({ events: [] }),
        ),
        apiFetch<{ files: BriefcaseFileRecord[] }>(
          DAV_BRIEFCASE_ENDPOINT,
        ).catch(() => ({ files: [] })),
      ],
    );

    const mappedMessages = (threadsRes.threads ?? []).map((thread) =>
      mapRemoteThreadToMessage(thread, accountEmail),
    );
    const mappedEvents = (eventsRes.events ?? [])
      .map(mapRemoteDavEventToCalendarEvent)
      .filter((ev): ev is CalendarEvent => ev !== null);

    return {
      live: true,
      payload: {
        folders: foldersRes.folders ?? [],
        threads: threadsRes.threads ?? [],
        events: eventsRes.events ?? [],
        briefcaseFiles: briefcaseRes.files ?? [],
      },
      mappedMessages,
      mappedEvents,
    };
  } catch {
    return {
      live: false,
      payload: EMPTY_BOOTSTRAP_PAYLOAD,
      mappedMessages: [],
      mappedEvents: [],
    };
  }
}

export async function sendMailViaApi(input: {
  to: string[];
  subject: string;
  body: string;
}): Promise<{ queued: boolean; messageId?: string }> {
  if (!isLiveBackendExpected()) {
    return { queued: false };
  }
  const res = await apiFetch<{ message_id: string; status: string }>(
    "/api/v1/mail/send",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return { queued: res.status === "queued", messageId: res.message_id };
}

function mapSieveFieldToHeader(field: SieveFilterRule["field"]): string {
  if (field === "sender") return "From";
  return "Subject";
}

function mapSieveActionToGo(action: SieveFilterRule["actionType"]): string {
  if (action === "move_folder") return "fileinto";
  return "mark_read";
}

export async function saveSieveRulesViaApi(
  name: string,
  rules: SieveFilterRule[],
): Promise<{ compiledSieve?: string }> {
  if (!isLiveBackendExpected()) {
    return {};
  }
  const astRules = rules.map((r) => ({
    name: r.name,
    match_all: true,
    conditions: [
      {
        header: mapSieveFieldToHeader(r.field),
        operator: "contains",
        value: r.contains,
      },
    ],
    action: mapSieveActionToGo(r.actionType),
    action_arg: r.actionValue ?? "INBOX",
    stop: true,
  }));
  const res = await apiFetch<{ compiled_sieve: string }>(MAIL_SIEVE_ENDPOINT, {
    method: "PUT",
    body: JSON.stringify({ name, rules: astRules }),
  });
  return { compiledSieve: res.compiled_sieve };
}

export async function createCalendarEventViaApi(ev: {
  calendarId: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  recurrence?: string;
}): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  const dtstart = new Date(`${ev.date}T${ev.startTime}:00`).toISOString();
  const dtend = new Date(`${ev.date}T${ev.endTime}:00`).toISOString();
  await apiFetch(DAV_EVENTS_ENDPOINT, {
    method: "POST",
    body: JSON.stringify({
      calendar_id: ev.calendarId || "cal-work",
      summary: ev.title,
      location: ev.location,
      dtstart,
      dtend,
      rrule:
        ev.recurrence && ev.recurrence !== "none"
          ? `FREQ=${ev.recurrence.toUpperCase()}`
          : "",
    }),
  });
  return true;
}

export async function fetchBriefcaseFilesViaApi(): Promise<
  BriefcaseFileRecord[]
> {
  if (!isLiveBackendExpected()) return [];
  const res = await apiFetch<{ files: BriefcaseFileRecord[] }>(
    DAV_BRIEFCASE_ENDPOINT,
  );
  return res.files ?? [];
}

export async function uploadBriefcaseFileViaApi(input: {
  path: string;
  contentType: string;
  content: string;
}): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch(DAV_BRIEFCASE_ENDPOINT, {
    method: "POST",
    body: JSON.stringify({
      path: input.path,
      content_type: input.contentType,
      content: input.content,
    }),
  });
  return true;
}

export async function fetchThreadCommentsViaApi(
  threadId: string,
): Promise<SharedCommentItem[]> {
  if (!isLiveBackendExpected()) return [];
  const res = await apiFetch<{ comments: SharedCommentItem[] }>(
    `/api/v1/collab/threads/${encodeURIComponent(threadId)}/comments`,
  );
  return res.comments ?? [];
}

export async function postThreadCommentViaApi(input: {
  threadId: string;
  sharedInboxId: string;
  body: string;
  mentions: string[];
}): Promise<SharedCommentItem | null> {
  if (!isLiveBackendExpected()) return null;
  const res = await apiFetch<{ comment: SharedCommentItem }>(
    `/api/v1/collab/threads/${encodeURIComponent(input.threadId)}/comments`,
    {
      method: "POST",
      body: JSON.stringify({
        shared_inbox_id: input.sharedInboxId,
        body: input.body,
        mentions: input.mentions,
      }),
    },
  );
  return res.comment ?? null;
}

export async function generateAppPasswordViaApi(
  name: string,
  scopes: string[],
): Promise<string | null> {
  if (!isLiveBackendExpected()) return null;
  const res = await apiFetch<{ token: string }>("/api/v1/auth/app-passwords", {
    method: "POST",
    body: JSON.stringify({ name, scopes }),
  });
  return res.token ?? null;
}

export function setupTotpViaApi(): Promise<{
  otpauth_uri: string;
  issuer: string;
} | null> {
  if (!isLiveBackendExpected()) return Promise.resolve(null);
  return apiFetch<{ otpauth_uri: string; issuer: string }>(
    "/api/v1/auth/totp/setup",
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
}

export async function fetchClientConfigViaApi(): Promise<MailClientConfigResponse | null> {
  if (!isLiveBackendExpected()) return null;
  try {
    return await apiFetch<MailClientConfigResponse>(
      "/api/v1/mail/client-config",
    );
  } catch {
    return null;
  }
}

export async function saveClientConfigViaApi(payload: {
  locale?: string;
  theme?: string;
  signature_html?: string;
  preferences?: Partial<WebmailClientPreferences>;
}): Promise<MailClientConfigResponse | null> {
  if (!isLiveBackendExpected()) return null;
  try {
    return await apiFetch<MailClientConfigResponse>(
      "/api/v1/mail/client-config",
      {
        method: "PUT",
        body: JSON.stringify(payload),
      },
    );
  } catch {
    return null;
  }
}

export async function saveAutoresponderViaApi(payload: {
  subject: string;
  body_text: string;
  days_interval: number;
  enabled: boolean;
}): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch("/api/v1/mail/autoresponder", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  return true;
}

export async function revokeAppPasswordViaApi(id: string): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch(`/api/v1/auth/app-passwords/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return true;
}

export async function revokeOwnSessionViaApi(id: string): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch(`/api/v1/auth/sessions/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return true;
}

export async function createIdentityViaApi(payload: {
  display_name: string;
  from_email: string;
  reply_to?: string;
  signature_html?: string;
  is_default?: boolean;
}): Promise<SenderIdentity | null> {
  if (!isLiveBackendExpected()) return null;
  const created = await apiFetch<{
    id: string;
    display_name: string;
    from_email: string;
    reply_to?: string;
    signature_html?: string;
    is_default?: boolean;
  }>("/api/v1/mail/identities", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return {
    id: created.id,
    label: created.is_default ? "Primary Identity" : "Alias",
    displayName: created.display_name,
    email: created.from_email,
    replyTo: created.reply_to,
    organization: created.from_email.split("@")[1] ?? "localhost",
    signature: created.signature_html ?? "",
    isDefault: Boolean(created.is_default),
  };
}

export async function deleteIdentityViaApi(id: string): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch(`/api/v1/mail/identities/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return true;
}

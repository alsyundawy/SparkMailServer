import { apiFetch, isLiveBackendExpected } from "../lib/api";
import type {
  BriefcaseFileRecord,
  MailClientConfigResponse,
  MailFolderItem,
  SharedCommentItem,
  WebmailClientPreferences,
} from "../types";
import type {
  BriefcaseCategory,
  BriefcaseFile,
  CalendarEvent,
  CalendarSource,
  Contact,
  CustomFolder,
  MailFolderId,
  MailMessage,
  NoteItem,
  OwnQuarantineItem,
  SenderIdentity,
  SieveFilterRule,
  StoredMailFolder,
  TaskItem,
  TaskPriority,
} from "./types";
import { clearMailboxSnapshotFromIdb } from "./utils/offlineStore";

interface RemoteThreadSummary {
  id: string;
  subject: string;
  last_message_at: string;
  message_count: number;
  unread_count: number;
}

interface RemoteMailMessageRow {
  id: string;
  mailbox_id: string;
  folder: string;
  thread_id: string;
  from_addr: string;
  to_addrs?: string[];
  cc_addrs?: string[];
  subject: string;
  snippet: string;
  body_text: string;
  size_bytes: number;
  has_attachment: boolean;
  is_seen: boolean;
  is_flagged: boolean;
  is_draft: boolean;
  smime_status?: string;
  received_at: string;
}

interface RemoteContactRow {
  id: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  department?: string;
  role?: string;
  group?: string;
  favorite?: boolean;
  notes?: string;
  is_gal?: boolean;
}

interface RemoteTaskRow {
  id: string;
  title: string;
  priority: number;
  completed: boolean;
  due_date?: string;
  category?: string;
}

interface RemoteNoteRow {
  id: string;
  title: string;
  content?: string;
  color?: string;
  pinned?: boolean;
  updated_at?: string;
}

interface RemoteDavCalendar {
  id: string;
  name: string;
  color: string;
  is_resource?: boolean;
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
const DAV_CONTACTS_ENDPOINT = "/api/v1/dav/contacts";
const DAV_TASKS_ENDPOINT = "/api/v1/dav/tasks";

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

function normalizeRemoteFolder(rawFolder: string): StoredMailFolder {
  const f = rawFolder.trim().toLowerCase();
  if (
    f === "inbox" ||
    f === "snoozed" ||
    f === "sent" ||
    f === "drafts" ||
    f === "archive" ||
    f === "spam" ||
    f === "trash"
  ) {
    return f;
  }
  if (f === "junk") return "spam";
  if (rawFolder.trim()) {
    return `custom:${rawFolder.trim().toLowerCase().replaceAll(/\s+/g, "-")}`;
  }
  return "inbox";
}

function parseSenderDisplayAndEmail(fromAddr: string): {
  name: string;
  email: string;
} {
  const trimmed = fromAddr.trim();
  const lt = trimmed.lastIndexOf("<");
  const gt = trimmed.lastIndexOf(">");
  if (lt >= 0 && gt > lt + 1) {
    const emailPart = trimmed.slice(lt + 1, gt).trim();
    const namePart = trimmed.slice(0, lt).replaceAll('"', "").trim();
    return {
      name: namePart || emailPart,
      email: emailPart,
    };
  }
  const local = trimmed.split("@")[0] || trimmed;
  return {
    name: local.charAt(0).toUpperCase() + local.slice(1),
    email: trimmed || resolveDefaultMailboxEmail(),
  };
}

function mapRemoteMessageRow(
  row: RemoteMailMessageRow,
  accountEmail?: string,
): MailMessage {
  const sender = parseSenderDisplayAndEmail(row.from_addr || "");
  const fallbackRcpt = accountEmail?.trim() || resolveDefaultMailboxEmail();
  const smime =
    row.smime_status === "trusted" || row.smime_status === "untrusted"
      ? row.smime_status
      : "none";
  return {
    id: row.id,
    accountId: "acc-primary",
    folder: normalizeRemoteFolder(row.folder || "inbox"),
    senderName: sender.name,
    senderEmail: sender.email,
    recipients:
      Array.isArray(row.to_addrs) && row.to_addrs.length > 0
        ? row.to_addrs
        : [fallbackRcpt],
    cc: Array.isArray(row.cc_addrs) ? row.cc_addrs : [],
    subject: row.subject || "(No subject)",
    snippet: row.snippet || (row.body_text || "").slice(0, 140),
    body: row.body_text || row.snippet || "",
    timestamp: row.received_at || new Date().toISOString(),
    isRead: Boolean(row.is_seen),
    isStarred: Boolean(row.is_flagged),
    isFlagged: Boolean(row.is_flagged),
    priority: "normal",
    tagIds: [],
    attachments: [],
    readReceiptRequested: false,
    syncStatus: "synced",
    smimeStatus: smime,
  };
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

function inferBriefcaseCategory(
  name: string,
): Exclude<BriefcaseCategory, "all"> {
  const lower = name.toLowerCase();
  if (/\.(ppt|pptx|key|odp)$/i.test(lower)) return "presentasi";
  if (/\.(zip|tar|gz|7z|rar|tgz)$/i.test(lower)) return "arsip";
  return "dokumen";
}

function mapRemoteBriefcaseFile(raw: BriefcaseFileRecord): BriefcaseFile {
  const parts = raw.filename.split(".");
  const ext =
    parts.length > 1 ? (parts.at(-1) ?? "FILE").toUpperCase() : "FILE";
  const mb = Math.max(0.01, raw.size_bytes / (1024 * 1024));
  return {
    id: raw.id,
    name: raw.filename,
    category: inferBriefcaseCategory(raw.filename),
    sizeLabel:
      raw.size_bytes >= 1024 * 1024
        ? `${mb.toFixed(1)} MB`
        : `${Math.max(1, Math.round(raw.size_bytes / 1024))} KB`,
    sizeMb: Number(mb.toFixed(2)),
    updatedAt: raw.updated_at || new Date().toISOString(),
    owner: "SparkMail Vault",
    sharedWith: raw.share_url ? ["Shared Link"] : ["Private"],
    extension: ext,
  };
}

function mapRemoteContactRow(raw: RemoteContactRow): Contact {
  let group: Contact["group"] = "colleagues";
  if (raw.group === "clients" || raw.group === "distribution") {
    group = raw.group;
  }
  return {
    id: raw.id,
    name: raw.name || raw.email,
    email: raw.email,
    phone: raw.phone || "",
    company: raw.company || (raw.is_gal ? "Corporate Directory" : ""),
    role: raw.role || (raw.is_gal ? "Mailbox User" : "Contact"),
    group,
    isFavorite: Boolean(raw.favorite),
    isGal: Boolean(raw.is_gal),
    notes: raw.notes,
  };
}

function mapIntPriorityToTask(p: number): TaskPriority {
  if (p >= 3) return "tinggi";
  if (p <= 1) return "rendah";
  return "sedang";
}

function mapTaskPriorityToInt(p: TaskPriority): number {
  if (p === "tinggi") return 3;
  if (p === "rendah") return 1;
  return 2;
}

export async function fetchMessagesViaApi(
  accountEmail?: string,
): Promise<MailMessage[] | null> {
  if (!isLiveBackendExpected()) return null;
  try {
    const res = await apiFetch<{ messages?: RemoteMailMessageRow[] }>(
      "/api/v1/mail/messages",
    );
    if (!Array.isArray(res.messages)) return null;
    return res.messages.map((r) => mapRemoteMessageRow(r, accountEmail));
  } catch {
    return null;
  }
}

function mapBootstrapCustomFolders(folders?: MailFolderItem[]): CustomFolder[] {
  return (folders ?? [])
    .filter((f) => f.role === "custom" && f.name)
    .map((f) => ({
      id: `custom:${f.name.trim().toLowerCase().replaceAll(/\s+/g, "-")}`,
      name: f.name.trim(),
    }));
}

function mapBootstrapMessages(
  messages: RemoteMailMessageRow[] | null | undefined,
  threads: RemoteThreadSummary[] | undefined,
  accountEmail?: string,
): MailMessage[] {
  if (Array.isArray(messages) && messages.length > 0) {
    return messages.map((r) => mapRemoteMessageRow(r, accountEmail));
  }
  return (threads ?? []).map((thread) =>
    mapRemoteThreadToMessage(thread, accountEmail),
  );
}

function mapBootstrapCalendars(
  calendars?: RemoteDavCalendar[],
): CalendarSource[] | null {
  if (!Array.isArray(calendars) || calendars.length === 0) return null;
  return calendars.map((c) => ({
    id: c.id,
    name: c.name || "Personal",
    color: c.color || "#2563EB",
    visible: true,
  }));
}

function mapBootstrapTasks(rows?: RemoteTaskRow[]): TaskItem[] | null {
  if (!Array.isArray(rows)) return null;
  return rows.map((tk) => ({
    id: tk.id,
    title: tk.title,
    dueDate:
      tk.due_date ||
      new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
    priority: mapIntPriorityToTask(tk.priority),
    completed: Boolean(tk.completed),
    category: tk.category || "General",
  }));
}

function mapBootstrapNotes(rows?: RemoteNoteRow[]): NoteItem[] | null {
  if (!Array.isArray(rows)) return null;
  return rows.map((nt) => ({
    id: nt.id,
    title: nt.title,
    content: nt.content || "",
    color: nt.color || "#2563EB",
    pinned: Boolean(nt.pinned),
    updatedAt: nt.updated_at || new Date().toISOString(),
  }));
}

export async function loadRemoteBootstrap(accountEmail?: string): Promise<{
  live: boolean;
  payload: RemoteBootstrapPayload;
  mappedMessages: MailMessage[];
  mappedCustomFolders: CustomFolder[];
  mappedCalendars: CalendarSource[] | null;
  mappedEvents: CalendarEvent[];
  mappedBriefcaseFiles: BriefcaseFile[] | null;
  mappedContacts: Contact[] | null;
  mappedTasks: TaskItem[] | null;
  mappedNotes: NoteItem[] | null;
  quarantineItems: OwnQuarantineItem[];
}> {
  if (!isLiveBackendExpected()) {
    return {
      live: false,
      payload: EMPTY_BOOTSTRAP_PAYLOAD,
      mappedMessages: [],
      mappedCustomFolders: [],
      mappedCalendars: null,
      mappedEvents: [],
      mappedBriefcaseFiles: null,
      mappedContacts: null,
      mappedTasks: null,
      mappedNotes: null,
      quarantineItems: [],
    };
  }

  try {
    const [
      foldersRes,
      messagesRes,
      threadsRes,
      eventsRes,
      briefcaseRes,
      contactsRes,
      tasksRes,
      quarantineRes,
    ] = await Promise.all([
      apiFetch<{ folders: MailFolderItem[] }>("/api/v1/mail/folders").catch(
        () => ({ folders: [] }),
      ),
      apiFetch<{ messages: RemoteMailMessageRow[] }>(
        "/api/v1/mail/messages",
      ).catch(() => ({ messages: null })),
      apiFetch<{ threads: RemoteThreadSummary[] }>(
        "/api/v1/mail/threads",
      ).catch(() => ({ threads: [] })),
      apiFetch<{ calendars?: RemoteDavCalendar[]; events: RemoteDavEvent[] }>(
        DAV_EVENTS_ENDPOINT,
      ).catch(() => ({
        calendars: undefined,
        events: [],
      })),
      apiFetch<{ files: BriefcaseFileRecord[] } | null>(
        DAV_BRIEFCASE_ENDPOINT,
      ).catch(() => null),
      apiFetch<{ contacts: RemoteContactRow[] } | null>(
        DAV_CONTACTS_ENDPOINT,
      ).catch(() => null),
      apiFetch<{ tasks: RemoteTaskRow[]; notes: RemoteNoteRow[] } | null>(
        DAV_TASKS_ENDPOINT,
      ).catch(() => null),
      apiFetch<{ items: OwnQuarantineItem[] } | null>(
        "/api/v1/mail/quarantine",
      ).catch(() => null),
    ]);

    return {
      live: true,
      payload: {
        folders: foldersRes.folders ?? [],
        threads: threadsRes.threads ?? [],
        events: eventsRes.events ?? [],
        briefcaseFiles: briefcaseRes?.files ?? [],
      },
      mappedMessages: mapBootstrapMessages(
        messagesRes.messages,
        threadsRes.threads,
        accountEmail,
      ),
      mappedCustomFolders: mapBootstrapCustomFolders(foldersRes.folders),
      mappedCalendars: mapBootstrapCalendars(eventsRes.calendars),
      mappedEvents: (eventsRes.events ?? [])
        .map((ev, idx) => mapRemoteDavEventToCalendarEvent(ev, idx))
        .filter((ev): ev is CalendarEvent => ev !== null),
      mappedBriefcaseFiles: Array.isArray(briefcaseRes?.files)
        ? briefcaseRes.files.map(mapRemoteBriefcaseFile)
        : null,
      mappedContacts: Array.isArray(contactsRes?.contacts)
        ? contactsRes.contacts.map(mapRemoteContactRow)
        : null,
      mappedTasks: mapBootstrapTasks(tasksRes?.tasks),
      mappedNotes: mapBootstrapNotes(tasksRes?.notes),
      quarantineItems: Array.isArray(quarantineRes?.items)
        ? quarantineRes.items
        : [],
    };
  } catch {
    return {
      live: false,
      payload: EMPTY_BOOTSTRAP_PAYLOAD,
      mappedMessages: [],
      mappedCustomFolders: [],
      mappedCalendars: null,
      mappedEvents: [],
      mappedBriefcaseFiles: null,
      mappedContacts: null,
      mappedTasks: null,
      mappedNotes: null,
      quarantineItems: [],
    };
  }
}

export async function sendMailViaApi(input: {
  from_email?: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  body: string;
  body_html?: string;
  priority?: "low" | "normal" | "high";
  read_receipt_requested?: boolean;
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

export async function mutateMailMessageViaApi(
  id: string,
  patch: { is_seen?: boolean; is_flagged?: boolean; folder?: MailFolderId },
): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  const normalizedFolder = patch.folder?.startsWith("custom:")
    ? patch.folder.slice(7)
    : patch.folder;
  await apiFetch(`/api/v1/mail/messages/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({
      is_seen: patch.is_seen,
      is_flagged: patch.is_flagged,
      folder: normalizedFolder,
    }),
  });
  return true;
}

export async function deleteMailMessageViaApi(id: string): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch(`/api/v1/mail/messages/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return true;
}

export async function createMailFolderViaApi(name: string): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch("/api/v1/mail/folders", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  return true;
}

export async function fetchOwnQuarantineViaApi(): Promise<OwnQuarantineItem[]> {
  if (!isLiveBackendExpected()) return [];
  const res = await apiFetch<{ items?: OwnQuarantineItem[] }>(
    "/api/v1/mail/quarantine",
  );
  return res.items ?? [];
}

export async function mutateOwnQuarantineViaApi(
  qid: string,
  action: "release" | "delete",
): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch("/api/v1/mail/quarantine/release", {
    method: "POST",
    body: JSON.stringify({ qid, action }),
  });
  return true;
}

function mapSieveFieldToHeader(field: SieveFilterRule["field"]): string {
  if (field === "sender") return "From";
  return "Subject";
}

function mapSieveActionToGo(action: SieveFilterRule["actionType"]): string {
  if (action === "move_folder") return "fileinto";
  if (action === "star") return "star";
  if (action === "apply_tag") return "apply_tag";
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
    enabled: r.enabled,
    match_all: true,
    conditions: [
      {
        header: mapSieveFieldToHeader(r.field),
        operator: "contains",
        value: r.contains,
      },
    ],
    action: mapSieveActionToGo(r.actionType),
    action_type: r.actionType,
    action_arg: r.actionValue ?? "INBOX",
    schedule: r.schedule
      ? {
          enabled: r.schedule.enabled,
          mode: r.schedule.mode,
          start_time: r.schedule.startTime,
          end_time: r.schedule.endTime,
          days_of_week: r.schedule.daysOfWeek,
          start_date: r.schedule.startDate,
          end_date: r.schedule.endDate,
          invert_outside_window: r.schedule.invertOutsideWindow,
        }
      : undefined,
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
}): Promise<{ id?: string; calendarId?: string } | null> {
  if (!isLiveBackendExpected()) return null;
  const dtstart = new Date(`${ev.date}T${ev.startTime}:00`).toISOString();
  const dtend = new Date(`${ev.date}T${ev.endTime}:00`).toISOString();
  const res = await apiFetch<{ id?: string; calendar_id?: string }>(
    DAV_EVENTS_ENDPOINT,
    {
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
    },
  );
  return {
    id: res.id ? `srv-ev-${res.id}` : undefined,
    calendarId: res.calendar_id,
  };
}

export async function deleteCalendarEventViaApi(id: string): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  const cleanId = id.startsWith("srv-ev-") ? id.slice(7) : id;
  await apiFetch(`${DAV_EVENTS_ENDPOINT}/${encodeURIComponent(cleanId)}`, {
    method: "DELETE",
  });
  return true;
}

export async function upsertContactViaApi(
  contact: Partial<Contact> & { id?: string },
): Promise<string | null> {
  if (!isLiveBackendExpected()) return null;
  const res = await apiFetch<{ id?: string }>(
    contact.id
      ? `${DAV_CONTACTS_ENDPOINT}/${encodeURIComponent(contact.id)}`
      : DAV_CONTACTS_ENDPOINT,
    {
      method: contact.id ? "PUT" : "POST",
      body: JSON.stringify({
        id: contact.id,
        name: contact.name,
        email: contact.email,
        phone: contact.phone,
        company: contact.company,
        role: contact.role,
        group: contact.group,
        favorite: contact.isFavorite,
        notes: contact.notes,
      }),
    },
  );
  return res.id ?? contact.id ?? null;
}

export async function deleteContactViaApi(id: string): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch(`${DAV_CONTACTS_ENDPOINT}/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return true;
}

export async function upsertTaskViaApi(
  task: Omit<TaskItem, "id"> & { id?: string },
): Promise<string | null> {
  if (!isLiveBackendExpected()) return null;
  const res = await apiFetch<{ id?: string }>(DAV_TASKS_ENDPOINT, {
    method: "POST",
    body: JSON.stringify({
      id: task.id,
      kind: "task",
      title: task.title,
      due_date: task.dueDate,
      priority: mapTaskPriorityToInt(task.priority),
      completed: task.completed,
      category: task.category,
    }),
  });
  return res.id ?? null;
}

export async function toggleTaskCompletedViaApi(
  id: string,
  completed: boolean,
): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch(`${DAV_TASKS_ENDPOINT}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ completed }),
  });
  return true;
}

export async function upsertNoteViaApi(
  note: Omit<NoteItem, "id" | "updatedAt"> & { id?: string },
): Promise<string | null> {
  if (!isLiveBackendExpected()) return null;
  const res = await apiFetch<{ id?: string }>(DAV_TASKS_ENDPOINT, {
    method: "POST",
    body: JSON.stringify({
      id: note.id,
      kind: "note",
      title: note.title,
      content: note.content,
      color: note.color,
      pinned: note.pinned,
    }),
  });
  return res.id ?? null;
}

export async function deleteTaskOrNoteViaApi(id: string): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch(`${DAV_TASKS_ENDPOINT}/${encodeURIComponent(id)}`, {
    method: "DELETE",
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
}): Promise<{ id: string } | null> {
  if (!isLiveBackendExpected()) return null;
  const res = await apiFetch<{ id?: string }>(DAV_BRIEFCASE_ENDPOINT, {
    method: "POST",
    body: JSON.stringify({
      path: input.path,
      content_type: input.contentType,
      content: input.content,
    }),
  });
  return res.id ? { id: res.id } : null;
}

export async function deleteBriefcaseFileViaApi(id: string): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch(`${DAV_BRIEFCASE_ENDPOINT}/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return true;
}

export async function createBriefcaseShareLinkViaApi(id: string): Promise<{
  share_token: string;
  expires_hours: number;
} | null> {
  if (!isLiveBackendExpected()) return null;
  return apiFetch<{ share_token: string; expires_hours: number }>(
    `${DAV_BRIEFCASE_ENDPOINT}/${encodeURIComponent(id)}/share`,
    { method: "POST", body: JSON.stringify({}) },
  );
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
): Promise<{ id: string; token: string } | null> {
  if (!isLiveBackendExpected()) return null;
  const res = await apiFetch<{ id?: string; token?: string }>(
    "/api/v1/auth/app-passwords",
    {
      method: "POST",
      body: JSON.stringify({ name, scopes }),
    },
  );
  if (!res.token || !res.id) return null;
  return { id: res.id, token: res.token };
}

export async function disableTotpViaApi(): Promise<boolean> {
  if (!isLiveBackendExpected()) return false;
  await apiFetch("/api/v1/auth/totp/disable", {
    method: "POST",
    body: JSON.stringify({}),
  });
  return true;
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

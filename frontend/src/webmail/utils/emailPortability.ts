import type { MailFolderId, MailMessage, StoredMailFolder } from "../types";
import { buildEmlContent } from "./webmailLogic";

export const SAMPLE_MBOX_IMPORT = `From arsip-ti@nusantara-mail.co.id Thu Nov 26 09:15:00 2026
From: Hendra Wijaya <hendra.wijaya@nusantara-mail.co.id>
To: reihan.pratama@nusantara-mail.co.id
Subject: Laporan Audit Keamanan Zimbra & TLS 1.3 (Impor .mbox)
Date: Thu, 26 Nov 2026 09:15:00 +0700
X-Priority: 1

Halo Reihan,

Berikut salinan ringkasan audit keamanan server email korporat yang diimpor dari arsip .mbox.
Seluruh port IMAP/SMTP telah menggunakan enkripsi TLS 1.3 dan proteksi SPF/DKIM/DMARC aktif.

Salam,
Hendra Wijaya

From vendor@mitra-cloud.id Fri Nov 27 08:30:00 2026
From: Tim Dukungan Mitra Cloud <support@mitra-cloud.id>
To: reihan.pratama@nusantara-mail.co.id
Subject: Konfirmasi Pencadangan Harian Klaster Email
Date: Fri, 27 Nov 2026 08:30:00 +0700

Selamat pagi,

Pencadangan otomatis seluruh mailbox telah selesai tanpa galat dengan ukuran terkompresi 4,2 GB.

Terima kasih,
Mitra Cloud Operations
`;

function stripOuterQuotes(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && value[start] === '"') start += 1;
  while (end > start && value[end - 1] === '"') end -= 1;
  return value.slice(start, end);
}

function parseAddress(raw: string): { name: string; email: string } {
  const trimmed = stripOuterQuotes(raw.trim());
  const ltIdx = trimmed.lastIndexOf("<");
  const gtIdx = ltIdx >= 0 ? trimmed.indexOf(">", ltIdx + 1) : -1;
  if (ltIdx >= 0 && gtIdx > ltIdx + 1) {
    const email = trimmed.slice(ltIdx + 1, gtIdx).trim();
    const rawName = stripOuterQuotes(trimmed.slice(0, ltIdx).trim());
    const name = rawName || email.split("@")[0] || "Pengirim";
    return { name, email };
  }
  if (trimmed.includes("@")) {
    return {
      name: trimmed.split("@")[0] || "Pengirim",
      email: trimmed,
    };
  }
  return {
    name: trimmed || "Pengirim Impor",
    email: "impor@external.local",
  };
}

function parseAddressList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((part) => parseAddress(part).email)
    .filter((email) => email.includes("@"));
}

function parsePriorityHeader(raw: string): MailMessage["priority"] {
  if (raw.startsWith("1") || raw.startsWith("2")) return "high";
  if (raw.startsWith("4") || raw.startsWith("5")) return "low";
  return "normal";
}

function extractEmlHeaders(headerBlock: string): Record<string, string> {
  const headers: Record<string, string> = {};
  let lastHeaderKey = "";
  for (const line of headerBlock.split("\n")) {
    if (/^\s+/.test(line) && lastHeaderKey) {
      headers[lastHeaderKey] = `${headers[lastHeaderKey]} ${line.trim()}`;
      continue;
    }
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    headers[key] = line.slice(colonIdx + 1).trim();
    lastHeaderKey = key;
  }
  return headers;
}

export function parseEmlContent(
  rawEml: string,
  targetFolder: StoredMailFolder = "inbox",
  indexSeed = 0,
  fallbackIso: string = new Date().toISOString(),
): MailMessage | null {
  const normalized = rawEml.replace(/\r\n/g, "\n").trim();
  if (!normalized) return null;

  const lines = normalized.split("\n");
  const startIdx = lines[0]?.startsWith("From ") ? 1 : 0;
  const contentWithoutEnvelope = lines.slice(startIdx).join("\n");

  const splitIdx = contentWithoutEnvelope.indexOf("\n\n");
  const headerBlock =
    splitIdx >= 0
      ? contentWithoutEnvelope.slice(0, splitIdx)
      : contentWithoutEnvelope;
  const bodyBlock =
    splitIdx >= 0 ? contentWithoutEnvelope.slice(splitIdx + 2).trim() : "";

  const headers = extractEmlHeaders(headerBlock);
  if (!headers.from && !headers.subject && !bodyBlock) {
    return null;
  }

  const sender = parseAddress(
    headers.from || "Pengirim Impor <impor@external.local>",
  );
  const recipients = parseAddressList(headers.to);
  const cc = parseAddressList(headers.cc);
  const subject = headers.subject?.trim() || "(Tanpa Subjek)";
  const parsedDate = headers.date ? new Date(headers.date) : null;
  const timestamp =
    parsedDate && !Number.isNaN(parsedDate.getTime())
      ? parsedDate.toISOString()
      : fallbackIso;

  const cleanBody = bodyBlock || "(Isi pesan kosong)";
  return {
    id: `msg-import-${Date.now()}-${indexSeed}-${Math.floor(Math.random() * 10000)}`,
    folder: targetFolder,
    senderName: sender.name,
    senderEmail: sender.email,
    recipients:
      recipients.length > 0
        ? recipients
        : ["reihan.pratama@nusantara-mail.co.id"],
    cc: cc.length > 0 ? cc : undefined,
    subject,
    snippet: cleanBody.replace(/\s+/g, " ").slice(0, 120),
    body: cleanBody,
    timestamp,
    isRead: false,
    isStarred: false,
    tagIds: [],
    attachments: [],
    priority: parsePriorityHeader((headers["x-priority"] || "").trim()),
    readReceiptRequested: Boolean(headers["disposition-notification-to"]),
    syncStatus: "synced",
  };
}

export function parseMboxContent(
  rawMbox: string,
  targetFolder: StoredMailFolder = "inbox",
  fallbackIso: string = new Date().toISOString(),
): MailMessage[] {
  const normalized = rawMbox.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const chunks = normalized
    .split(/\n(?=From [^\s]+ )/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  const messages: MailMessage[] = [];
  chunks.forEach((chunk, idx) => {
    const parsed = parseEmlContent(chunk, targetFolder, idx, fallbackIso);
    if (parsed) {
      messages.push(parsed);
    }
  });
  return messages;
}

export function parseImportedEmailContent(
  rawContent: string,
  fileName = "import.eml",
  targetFolder: StoredMailFolder = "inbox",
  fallbackIso: string = new Date().toISOString(),
): MailMessage[] {
  const lower = fileName.toLowerCase();
  const normalized = rawContent.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const looksLikeMbox =
    lower.endsWith(".mbox") || /^From [^\s]+ /m.test(normalized);

  if (looksLikeMbox) {
    return parseMboxContent(normalized, targetFolder, fallbackIso);
  }
  const single = parseEmlContent(normalized, targetFolder, 0, fallbackIso);
  return single ? [single] : [];
}

export function buildMboxContent(messages: MailMessage[]): string {
  return messages
    .map((msg) => {
      const date = new Date(msg.timestamp);
      const envelopeDate = Number.isNaN(date.getTime())
        ? new Date().toUTCString()
        : date.toUTCString();
      const eml = buildEmlContent(msg);
      const escapedEml = eml
        .replace(/\r\n/g, "\n")
        .replace(/^From /gm, ">From ");
      return `From ${msg.senderEmail || "unknown@localhost"} ${envelopeDate}\n${escapedEml}`;
    })
    .join("\n\n");
}

export function filterMessagesByFolderForMbox(
  messages: MailMessage[],
  folderId: MailFolderId,
): MailMessage[] {
  if (folderId === "starred") {
    return messages.filter((msg) => msg.isStarred && msg.folder !== "trash");
  }
  return messages.filter((msg) => msg.folder === folderId);
}

export interface ExportFolderToMboxOptions {
  folderLabel?: string;
  triggerDownload?: boolean;
  referenceDate?: Date;
}

export interface ExportFolderToMboxResult {
  folderId: MailFolderId;
  filename: string;
  messageCount: number;
  mboxContent: string;
  downloaded: boolean;
}

function readPersistedMessagesFromStorage(): MailMessage[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem("webmail_gui_client_state_v2");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { messages?: MailMessage[] };
    return Array.isArray(parsed.messages) ? parsed.messages : [];
  } catch {
    return [];
  }
}

export function exportFolderToMbox(
  folderId: MailFolderId,
  messages?: MailMessage[],
  options: ExportFolderToMboxOptions = {},
): ExportFolderToMboxResult {
  const sourceMessages = messages ?? readPersistedMessagesFromStorage();
  const folderMessages = filterMessagesByFolderForMbox(
    sourceMessages,
    folderId,
  );
  const mboxContent = buildMboxContent(folderMessages);
  const rawSlug =
    (options.folderLabel ?? folderId)
      .toLowerCase()
      .replace(/^custom:/, "folder-")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "folder";
  const datePart = (options.referenceDate ?? new Date())
    .toISOString()
    .slice(0, 10);
  const filename = `webmail-${rawSlug}-${datePart}.mbox`;

  let downloaded = false;
  const shouldDownload = options.triggerDownload ?? true;
  if (
    shouldDownload &&
    folderMessages.length > 0 &&
    typeof document !== "undefined" &&
    typeof Blob !== "undefined" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    const blob = new Blob([mboxContent], {
      type: "application/mbox;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    downloaded = true;
  }

  return {
    folderId,
    filename,
    messageCount: folderMessages.length,
    mboxContent,
    downloaded,
  };
}

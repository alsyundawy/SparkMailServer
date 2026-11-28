import type {
  BuiltinContactGroupId,
  BuiltinMailFolderId,
  CalendarEvent,
  Contact,
  ContactGroupId,
  MailAccount,
  MailAttachment,
  MailFilterMode,
  MailFolderId,
  MailMessage,
  MailSearchScope,
  MailSortMode,
  MailThreadGroup,
  SieveFilterRule,
  SmartFolder,
  StoredMailFolder,
  SyncSettings,
} from "../types";
import {
  matchesAdvancedSearch,
  parseAdvancedSearchQuery,
} from "./advancedSearch";
import { isSieveRuleActiveAt } from "./sieveSchedule";

export interface FilterMessagesOptions {
  folder: MailFolderId;
  tagId: string | null;
  filterMode: MailFilterMode;
  searchQuery: string;
  searchScope?: MailSearchScope;
  sortMode?: MailSortMode;
  senderFilter?: string;
  onlyStarred?: boolean;
  hasAttachment?: boolean;
  dateFrom?: string;
  dateTo?: string;
  accountFilterId?: string | null;
  mailAccounts?: MailAccount[];
}

export function resolveMessageAccount(
  message: MailMessage,
  accounts: MailAccount[],
): MailAccount | undefined {
  if (accounts.length === 0) return undefined;
  if (message.accountId) {
    const byId = accounts.find((acc) => acc.id === message.accountId);
    if (byId) return byId;
  }
  const recipientSet = new Set(
    [...message.recipients, ...(message.cc ?? []), message.senderEmail].map(
      (e) => e.trim().toLowerCase(),
    ),
  );
  const byEmail = accounts.find((acc) =>
    recipientSet.has(acc.email.trim().toLowerCase()),
  );
  return byEmail ?? accounts[0];
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

const EMAIL_REGEX = /^[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,}$/;

export function sanitizeEmailAddressList(raw: string): string[] {
  return raw
    .split(/[,;]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function sortMessages(
  messages: MailMessage[],
  sortMode: MailSortMode = "newest",
): MailMessage[] {
  const copy = [...messages];
  if (sortMode === "oldest") {
    return copy.sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );
  }
  if (sortMode === "sender") {
    return copy.sort((a, b) => a.senderName.localeCompare(b.senderName, "id"));
  }
  if (sortMode === "attachments") {
    return copy.sort((a, b) => {
      if (b.attachments.length !== a.attachments.length) {
        return b.attachments.length - a.attachments.length;
      }
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });
  }
  return copy.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );
}

function matchesFolderAndTagScope(
  msg: MailMessage,
  options: FilterMessagesOptions,
): boolean {
  if (options.tagId) {
    return (
      msg.folder !== "trash" &&
      msg.folder !== "spam" &&
      msg.tagIds.includes(options.tagId)
    );
  }
  if (options.folder === "unified") {
    return msg.folder !== "trash" && msg.folder !== "spam" && !msg.isRead;
  }
  if (options.folder === "starred") {
    return msg.isStarred && msg.folder !== "trash";
  }
  return msg.folder === options.folder;
}

function matchesAccountAndMode(
  msg: MailMessage,
  options: FilterMessagesOptions,
): boolean {
  if (options.accountFilterId) {
    const resolved = options.mailAccounts
      ? resolveMessageAccount(msg, options.mailAccounts)
      : undefined;
    const msgAccId = resolved?.id ?? msg.accountId ?? "acc-primary";
    if (msgAccId !== options.accountFilterId) {
      return false;
    }
  }
  if (options.filterMode === "unread" && msg.isRead) {
    return false;
  }
  if (options.filterMode === "attachments" && msg.attachments.length === 0) {
    return false;
  }
  return true;
}

export function filterMessages(
  messages: MailMessage[],
  options: FilterMessagesOptions,
): MailMessage[] {
  const parsedQuery = parseAdvancedSearchQuery(options.searchQuery);

  const matched = messages.filter((msg) => {
    if (!matchesFolderAndTagScope(msg, options)) return false;
    if (!matchesAccountAndMode(msg, options)) return false;

    return matchesAdvancedSearch(
      msg,
      parsedQuery,
      {
        senderFilter: options.senderFilter,
        onlyStarred: options.onlyStarred,
        hasAttachment: options.hasAttachment,
        dateFrom: options.dateFrom,
        dateTo: options.dateTo,
      },
      options.searchScope ?? "all",
    );
  });

  return sortMessages(matched, options.sortMode ?? "newest");
}

export function getFolderCounts(
  messages: MailMessage[],
): Record<BuiltinMailFolderId, number> & Record<string, number> {
  const counts: Record<BuiltinMailFolderId, number> & Record<string, number> = {
    unified: 0,
    inbox: 0,
    starred: 0,
    snoozed: 0,
    sent: 0,
    drafts: 0,
    archive: 0,
    spam: 0,
    trash: 0,
  };

  for (const msg of messages) {
    if (!msg.isRead && msg.folder !== "trash" && msg.folder !== "spam") {
      counts.unified += 1;
    }
    if (msg.isStarred && msg.folder !== "trash") {
      counts.starred += 1;
    }
    if (msg.folder === "inbox") {
      if (!msg.isRead) counts.inbox += 1;
    } else {
      counts[msg.folder] = (counts[msg.folder] ?? 0) + 1;
    }
  }

  return counts;
}

function matchesSmartTextCriteria(
  msg: MailMessage,
  q: string,
  senderQ: string,
): boolean {
  if (senderQ) {
    const senderHay = `${msg.senderName} ${msg.senderEmail}`.toLowerCase();
    if (!senderHay.includes(senderQ)) return false;
  }
  if (q) {
    const repliesBody = (msg.replies ?? []).map((r) => r.body).join(" ");
    const hay =
      `${msg.senderName} ${msg.senderEmail} ${msg.subject} ${msg.snippet} ${msg.body} ${repliesBody}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function matchesSmartCriteria(
  msg: MailMessage,
  sf: SmartFolder,
  q: string,
  senderQ: string,
): boolean {
  const { criteria } = sf;
  if (msg.folder === "trash" || msg.folder === "spam") return false;
  if (criteria.onlyUnread && msg.isRead) return false;
  if (criteria.onlyStarred && !msg.isStarred) return false;
  if (criteria.onlyFlagged && !msg.isFlagged) return false;
  if (criteria.onlyWithAttachments && msg.attachments.length === 0)
    return false;
  if (criteria.tagId && !msg.tagIds.includes(criteria.tagId)) return false;
  return matchesSmartTextCriteria(msg, q, senderQ);
}

export function evaluateSmartFolder(
  messages: MailMessage[],
  smartFolder: SmartFolder,
  sortMode: MailSortMode = "newest",
): MailMessage[] {
  const q = (smartFolder.criteria.query ?? "").trim().toLowerCase();
  const senderQ = (smartFolder.criteria.senderContains ?? "")
    .trim()
    .toLowerCase();
  const matched = messages.filter((msg) =>
    matchesSmartCriteria(msg, smartFolder, q, senderQ),
  );
  return sortMessages(matched, sortMode);
}

export function getSmartFolderCounts(
  messages: MailMessage[],
  smartFolders: SmartFolder[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const sf of smartFolders) {
    counts[sf.id] = evaluateSmartFolder(messages, sf).length;
  }
  return counts;
}

export function applyDropMessagesToFolder(
  messages: MailMessage[],
  draggedIds: string[],
  targetFolder: MailFolderId,
): { messages: MailMessage[]; movedCount: number } {
  const idSet = new Set(draggedIds);
  if (idSet.size === 0) return { messages, movedCount: 0 };

  let movedCount = 0;
  const updated = messages.map((msg) => {
    if (!idSet.has(msg.id)) return msg;
    if (targetFolder === "starred") {
      if (msg.isStarred) return msg;
      movedCount += 1;
      return { ...msg, isStarred: true };
    }
    const storedTarget: StoredMailFolder =
      targetFolder === "unified" ? "inbox" : targetFolder;
    if (msg.folder === storedTarget) return msg;
    movedCount += 1;
    return {
      ...msg,
      folder: storedTarget,
      snoozedUntil:
        storedTarget === "snoozed"
          ? (msg.snoozedUntil ?? "Besok 09:00")
          : undefined,
    };
  });

  return { messages: updated, movedCount };
}

export function applyDropMessagesToTag(
  messages: MailMessage[],
  draggedIds: string[],
  tagId: string,
): { messages: MailMessage[]; taggedCount: number } {
  const idSet = new Set(draggedIds);
  if (idSet.size === 0) return { messages, taggedCount: 0 };

  let taggedCount = 0;
  const updated = messages.map((msg) => {
    if (!idSet.has(msg.id)) return msg;
    if (msg.tagIds.includes(tagId)) return msg;
    taggedCount += 1;
    return { ...msg, tagIds: [...msg.tagIds, tagId] };
  });

  return { messages: updated, taggedCount };
}

export function computeSpamDiagnostics(message: MailMessage): {
  spf: "PASS" | "SOFTFAIL";
  dkim: "PASS" | "NONE";
  dmarc: "PASS" | "QUARANTINE";
  spamScore: string;
} {
  const isSpamFolder = message.folder === "spam";
  return {
    spf: isSpamFolder ? "SOFTFAIL" : "PASS",
    dkim: isSpamFolder ? "NONE" : "PASS",
    dmarc: isSpamFolder ? "QUARANTINE" : "PASS",
    spamScore: isSpamFolder ? "4.6 / 5.0" : "0.2 / 5.0",
  };
}

export function generateAppPasswordToken(
  seedNumber: number = Date.now(),
): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let state = Math.abs(seedNumber) % 2147483647 || 1337;
  const groups: string[] = [];
  for (let g = 0; g < 4; g += 1) {
    let chunk = "";
    for (let i = 0; i < 4; i += 1) {
      state = (state * 48271) % 2147483647;
      chunk += alphabet[state % alphabet.length];
    }
    groups.push(chunk);
  }
  return groups.join("-");
}

function getSieveTargetText(
  msg: MailMessage,
  field: SieveFilterRule["field"],
): string {
  if (field === "sender") {
    return `${msg.senderName} ${msg.senderEmail}`.toLowerCase();
  }
  if (field === "subject") {
    return msg.subject.toLowerCase();
  }
  return msg.body.toLowerCase();
}

function applyRuleActionToMessage(
  current: MailMessage,
  rule: SieveFilterRule,
): { message: MailMessage; changed: boolean } {
  if (
    rule.actionType === "apply_tag" &&
    rule.actionValue &&
    !current.tagIds.includes(rule.actionValue)
  ) {
    return {
      message: { ...current, tagIds: [...current.tagIds, rule.actionValue] },
      changed: true,
    };
  }
  if (
    rule.actionType === "move_folder" &&
    rule.actionValue &&
    current.folder !== rule.actionValue
  ) {
    return {
      message: { ...current, folder: rule.actionValue as StoredMailFolder },
      changed: true,
    };
  }
  if (rule.actionType === "mark_read" && !current.isRead) {
    return { message: { ...current, isRead: true }, changed: true };
  }
  if (rule.actionType === "star" && !current.isStarred) {
    return { message: { ...current, isStarred: true }, changed: true };
  }
  return { message: current, changed: false };
}

export function applySieveFilters(
  messages: MailMessage[],
  rules: SieveFilterRule[],
  referenceDate: Date = new Date(),
): { messages: MailMessage[]; affectedCount: number } {
  const activeRules = rules.filter(
    (r) =>
      isSieveRuleActiveAt(r, referenceDate) && r.contains.trim().length > 0,
  );
  if (activeRules.length === 0) {
    return { messages, affectedCount: 0 };
  }

  let affectedCount = 0;

  const updated = messages.map((msg) => {
    if (msg.folder !== "inbox") return msg;
    let current = msg;
    let changed = false;

    for (const rule of activeRules) {
      const needle = rule.contains.trim().toLowerCase();
      if (!getSieveTargetText(current, rule.field).includes(needle)) continue;
      const applied = applyRuleActionToMessage(current, rule);
      if (applied.changed) {
        current = applied.message;
        changed = true;
      }
    }

    if (changed) affectedCount += 1;
    return current;
  });

  return { messages: updated, affectedCount };
}

function formatPriorityHeader(priority?: MailMessage["priority"]): string {
  if (priority === "high") return "1 (High)";
  if (priority === "low") return "5 (Low)";
  return "3 (Normal)";
}

export function buildEmlContent(message: MailMessage): string {
  const dateHeader = new Date(message.timestamp).toUTCString();
  const domain = message.senderEmail.split("@")[1] ?? "localhost";
  const lines = [
    `Return-Path: <${message.senderEmail}>`,
    `Delivered-To: ${message.recipients[0] ?? "mailbox@localhost"}`,
    `Received: from mail.${domain} (TLSv1.3 cipher=TLS_AES_256_GCM_SHA384) by ${domain}; ${dateHeader}`,
    `Authentication-Results: ${domain}; dkim=pass header.d=${domain}; spf=pass smtp.mailfrom=${domain}; dmarc=pass`,
    `Message-ID: <${message.id}.${Date.parse(message.timestamp) || 1795820000}@${domain}>`,
    `Date: ${dateHeader}`,
    `From: "${message.senderName}" <${message.senderEmail}>`,
    `To: ${message.recipients.join(", ")}`,
  ];

  if (message.cc && message.cc.length > 0) {
    lines.push(`Cc: ${message.cc.join(", ")}`);
  }
  lines.push(`Subject: ${message.subject}`);
  lines.push(`X-Priority: ${formatPriorityHeader(message.priority)}`);
  if (message.readReceiptRequested) {
    lines.push(`Disposition-Notification-To: <${message.senderEmail}>`);
  }
  if (message.signedPgp) {
    lines.push("X-OpenPGP-Status: Signed & Verified (RSA-4096)");
  }
  lines.push("MIME-Version: 1.0");
  lines.push('Content-Type: text/plain; charset="UTF-8"');
  lines.push("Content-Transfer-Encoding: 8bit");
  lines.push("");
  lines.push(message.body);

  return lines.join("\r\n");
}

export interface BuildOutgoingMessageInput {
  id: string;
  senderName: string;
  senderEmail: string;
  senderAvatar?: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  bodyHtml?: string;
  attachments: MailAttachment[];
  priority: "low" | "normal" | "high";
  readReceiptRequested: boolean;
  signedPgp: boolean;
  scheduledAt?: string;
  timestamp: string;
}

function stripControlAndWhitespace(rawUrl: string): string {
  let result = "";
  for (const ch of rawUrl) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0x20 || code === 0x7f || /\s/.test(ch)) {
      continue;
    }
    result += ch;
  }
  return result;
}

export function isSafeEmailUrl(rawUrl: string): boolean {
  const cleaned = stripControlAndWhitespace(rawUrl);
  if (!cleaned) return false;
  try {
    const parsed = new URL(cleaned);
    return (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:" ||
      parsed.protocol === "mailto:"
    );
  } catch {
    return false;
  }
}

const ALLOWED_HTML_TAGS = new Set([
  "p",
  "br",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "ul",
  "ol",
  "li",
  "blockquote",
  "a",
  "code",
  "pre",
  "div",
  "span",
  "h3",
  "h4",
]);

const SELF_CLOSING_HTML_TAGS = new Set(["br"]);

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeEmailHtml(rawHtml: string): string {
  if (!rawHtml) return "";

  let cleaned = rawHtml
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(
      /<(script|style|iframe|object|embed|svg|math|form|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi,
      "",
    )
    .replace(
      /<\/?(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|meta|link|base)\b[^>]*>/gi,
      "",
    );

  cleaned = cleaned.replace(
    /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g,
    (_match, slash: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_HTML_TAGS.has(tag)) return "";
      if (slash === "/") {
        return SELF_CLOSING_HTML_TAGS.has(tag) ? "" : `</${tag}>`;
      }
      if (tag === "br") return "<br />";
      if (tag === "a") {
        const hrefMatch =
          /\bhref\s*=\s*"([^"]*)"/i.exec(rawAttrs) ??
          /\bhref\s*=\s*'([^']*)'/i.exec(rawAttrs) ??
          /\bhref\s*=\s*([^\s>]+)/i.exec(rawAttrs);
        const candidateHref = hrefMatch?.[1]?.trim() ?? "";
        if (candidateHref && isSafeEmailUrl(candidateHref)) {
          return `<a href="${escapeHtmlAttr(candidateHref)}" target="_blank" rel="noopener noreferrer">`;
        }
        return "<span>";
      }
      return `<${tag}>`;
    },
  );

  return cleaned.trim();
}

export function stripHtmlToPlainText(input: string): string {
  if (!input) return "";
  return input
    .replace(/<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|blockquote|h3|h4|pre)>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "- ")
    .replace(/<[^<>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function plainTextToSimpleHtml(text: string): string {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return "";
  return normalized
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtmlText(para).replace(/\n/g, "<br />")}</p>`)
    .join("");
}

export function normalizeThreadSubject(subject: string): string {
  let current = subject.trim();
  const prefixPattern = /^(?:(?:re|fwd?|fw|balas|teruskan)\s*:\s*)+/i;
  while (prefixPattern.test(current)) {
    current = current.replace(prefixPattern, "").trim();
  }
  return current.replace(/\s+/g, " ") || "(Tanpa Subjek)";
}

export function groupMessagesIntoThreads(
  messages: MailMessage[],
): MailThreadGroup[] {
  const order: string[] = [];
  const buckets = new Map<string, MailMessage[]>();

  for (const msg of messages) {
    const key = normalizeThreadSubject(msg.subject).toLowerCase();
    const existing = buckets.get(key);
    if (existing) {
      existing.push(msg);
    } else {
      order.push(key);
      buckets.set(key, [msg]);
    }
  }

  return order.map((key) => {
    const groupMsgs = buckets.get(key) ?? [];
    const sortedMsgs = [...groupMsgs].sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
    const latestMessage = sortedMsgs[0];
    const participants: string[] = [];
    for (const m of sortedMsgs) {
      if (!participants.includes(m.senderName)) {
        participants.push(m.senderName);
      }
      for (const r of m.replies ?? []) {
        if (!participants.includes(r.senderName)) {
          participants.push(r.senderName);
        }
      }
    }

    return {
      threadKey: key,
      subject: normalizeThreadSubject(latestMessage.subject),
      messages: sortedMsgs,
      latestMessage,
      totalCount: sortedMsgs.length,
      hasUnread: sortedMsgs.some((m) => !m.isRead),
      hasStarred: sortedMsgs.some((m) => m.isStarred),
      hasFlagged: sortedMsgs.some((m) => Boolean(m.isFlagged)),
      hasAttachments: sortedMsgs.some((m) => m.attachments.length > 0),
      participants,
    };
  });
}

export function validateOutOfOfficeConfig(input: {
  enabled: boolean;
  startDate: string;
  endDate: string;
  message: string;
}): ValidationResult {
  const errors: Record<string, string> = {};
  if (!input.enabled) {
    return { valid: true, errors };
  }

  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(input.startDate)) {
    errors.startDate = "Pilih tanggal mulai Out-of-Office yang valid.";
  }
  if (!datePattern.test(input.endDate)) {
    errors.endDate = "Pilih tanggal selesai Out-of-Office yang valid.";
  }
  if (
    datePattern.test(input.startDate) &&
    datePattern.test(input.endDate) &&
    input.endDate < input.startDate
  ) {
    errors.endDate = "Tanggal selesai harus sama atau setelah tanggal mulai.";
  }
  if (input.message.trim().length < 5) {
    errors.message = "Isi pesan balasan otomatis minimal 5 karakter.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function getOutOfOfficeStatus(
  settings: Pick<
    SyncSettings,
    "outOfOfficeEnabled" | "outOfOfficeStartDate" | "outOfOfficeEndDate"
  >,
  referenceDateIso?: string,
): "nonaktif" | "terjadwal" | "aktif" | "berakhir" {
  if (!settings.outOfOfficeEnabled) return "nonaktif";
  const today = referenceDateIso ?? new Date().toISOString().slice(0, 10);
  if (settings.outOfOfficeStartDate && today < settings.outOfOfficeStartDate) {
    return "terjadwal";
  }
  if (settings.outOfOfficeEndDate && today > settings.outOfOfficeEndDate) {
    return "berakhir";
  }
  return "aktif";
}

function resolvePlainBody(body: string, safeHtml?: string): string {
  const trimmed = body.trim();
  if (trimmed.length > 0) return trimmed;
  return safeHtml ? stripHtmlToPlainText(safeHtml) : "";
}

export function buildOutgoingMessage(
  input: BuildOutgoingMessageInput,
): MailMessage {
  const safeHtml = input.bodyHtml
    ? sanitizeEmailHtml(input.bodyHtml)
    : undefined;
  const plainBody = resolvePlainBody(input.body, safeHtml);
  const snippet = plainBody.replace(/\s+/g, " ").trim().slice(0, 110);
  return {
    id: input.id,
    folder: input.scheduledAt ? "snoozed" : "sent",
    senderName: input.senderName,
    senderEmail: input.senderEmail,
    senderAvatar: input.senderAvatar,
    recipients: input.to,
    cc: input.cc.length > 0 ? input.cc : undefined,
    bcc: input.bcc.length > 0 ? input.bcc : undefined,
    subject: input.subject.trim(),
    snippet,
    body: plainBody,
    bodyHtml: safeHtml && safeHtml.length > 0 ? safeHtml : undefined,
    timestamp: input.timestamp,
    isRead: true,
    isStarred: false,
    tagIds: [],
    attachments: input.attachments,
    priority: input.priority,
    readReceiptRequested: Boolean(input.readReceiptRequested),
    readReceiptStatus: input.readReceiptRequested ? "pending" : undefined,
    signedPgp: input.signedPgp,
    scheduledAt: input.scheduledAt,
    snoozedUntil: input.scheduledAt
      ? `Terjadwal · ${input.scheduledAt.replace("T", " ")}`
      : undefined,
  };
}

export function confirmMessageReadReceipt(
  messages: MailMessage[],
  messageId: string,
  confirmedAtIso: string = new Date().toISOString(),
): MailMessage[] {
  return messages.map((msg) =>
    msg.id === messageId
      ? {
          ...msg,
          readReceiptRequested: true,
          readReceiptStatus: "confirmed",
          readReceiptConfirmedAt: confirmedAtIso,
        }
      : msg,
  );
}

export function buildVCardContent(contacts: Contact[]): string {
  return contacts
    .map((c) => {
      const lines = [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `FN:${c.name}`,
        `ORG:${c.company}`,
        `TITLE:${c.role}`,
        `EMAIL;TYPE=INTERNET,WORK:${c.email}`,
      ];
      if (c.phone) lines.push(`TEL;TYPE=CELL:${c.phone}`);
      if (c.location) lines.push(`ADR;TYPE=WORK:;;${c.location};;;;`);
      if (c.notes) lines.push(`NOTE:${c.notes.replace(/\r?\n/g, " ")}`);
      lines.push("END:VCARD");
      return lines.join("\r\n");
    })
    .join("\r\n");
}

function validateAttachmentPolicy(
  attachments: ReadonlyArray<{ name: string }> | undefined,
  blockedExtensions: ReadonlyArray<string> | undefined,
): string | null {
  if (!attachments?.length || !blockedExtensions?.length) {
    return null;
  }
  const normalizedBlocked = new Set(
    blockedExtensions.map((ext) => ext.trim().toLowerCase()).filter(Boolean),
  );
  for (const att of attachments) {
    const dotIdx = att.name.lastIndexOf(".");
    if (dotIdx >= 0) {
      const ext = att.name.slice(dotIdx).toLowerCase();
      if (normalizedBlocked.has(ext) || normalizedBlocked.has(ext.slice(1))) {
        return `Ekstensi lampiran diblokir kebijakan admin (${ext}): ${att.name}`;
      }
    }
  }
  return null;
}

function validateRecipientList(
  raw: string | undefined,
  label: string,
): { addresses: string[]; error?: string } {
  if (!raw || raw.trim().length === 0) {
    return { addresses: [] };
  }
  const addresses = sanitizeEmailAddressList(raw);
  const invalid = addresses.find((addr) => !isValidEmail(addr));
  return {
    addresses,
    error: invalid
      ? `Format email ${label} tidak valid: ${invalid}`
      : undefined,
  };
}

function validateComposeBodyAndLimits(input: {
  subject: string;
  body: string;
  attachments?: ReadonlyArray<{ name: string }>;
  maxMsgBytes?: number;
  blockedExtensions?: ReadonlyArray<string>;
}): string | null {
  const normalizedPlainBody = stripHtmlToPlainText(input.body);
  const bodyWithoutSignature = normalizedPlainBody
    .replace(/(?:^|\n)--\n[\s\S]*$/, "")
    .trim();
  if (normalizedPlainBody.length === 0 || bodyWithoutSignature.length === 0) {
    return "Isi pesan tidak boleh kosong.";
  }
  if (
    input.maxMsgBytes &&
    input.maxMsgBytes > 0 &&
    input.body.length + input.subject.length > input.maxMsgBytes
  ) {
    return `Ukuran pesan melebihi batas maksimal server/COS (${Math.round(input.maxMsgBytes / (1024 * 1024))} MB).`;
  }
  return validateAttachmentPolicy(input.attachments, input.blockedExtensions);
}

export function validateComposeDraft(input: {
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  attachments?: ReadonlyArray<{ name: string }>;
  maxRecipients?: number;
  maxMsgBytes?: number;
  blockedExtensions?: ReadonlyArray<string>;
}): ValidationResult {
  const errors: Record<string, string> = {};
  const recipients = sanitizeEmailAddressList(input.to);

  if (recipients.length === 0) {
    errors.to = "Masukkan minimal satu alamat email penerima.";
  } else {
    const invalidRecipient = recipients.find((addr) => !isValidEmail(addr));
    if (invalidRecipient) {
      errors.to = `Format email tidak valid: ${invalidRecipient}`;
    }
  }

  const ccRes = validateRecipientList(input.cc, "CC");
  if (ccRes.error) errors.cc = ccRes.error;

  const bccRes = validateRecipientList(input.bcc, "BCC");
  if (bccRes.error) errors.bcc = bccRes.error;

  const totalRecipients =
    recipients.length + ccRes.addresses.length + bccRes.addresses.length;
  if (
    !errors.to &&
    input.maxRecipients &&
    input.maxRecipients > 0 &&
    totalRecipients > input.maxRecipients
  ) {
    errors.to = `Jumlah penerima (${totalRecipients}) melebihi batas COS (${input.maxRecipients}).`;
  }

  if (input.subject.trim().length === 0) {
    errors.subject = "Subjek pesan tidak boleh kosong.";
  }

  const bodyErr = validateComposeBodyAndLimits(input);
  if (bodyErr) {
    errors.body = bodyErr;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateCalendarEvent(input: {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
}): ValidationResult {
  const errors: Record<string, string> = {};

  if (input.title.trim().length === 0) {
    errors.title = "Judul acara wajib diisi.";
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    errors.date = "Pilih tanggal acara yang valid.";
  }
  if (!/^\d{2}:\d{2}$/.test(input.startTime)) {
    errors.startTime = "Jam mulai tidak valid.";
  }
  if (!/^\d{2}:\d{2}$/.test(input.endTime)) {
    errors.endTime = "Jam selesai tidak valid.";
  }
  if (
    /^\d{2}:\d{2}$/.test(input.startTime) &&
    /^\d{2}:\d{2}$/.test(input.endTime) &&
    input.endTime <= input.startTime
  ) {
    errors.endTime = "Jam selesai harus lebih akhir dari jam mulai.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateContact(input: {
  name: string;
  email: string;
  phone: string;
}): ValidationResult {
  const errors: Record<string, string> = {};

  if (input.name.trim().length < 2) {
    errors.name = "Nama lengkap minimal 2 karakter.";
  }
  if (!isValidEmail(input.email)) {
    errors.email = "Masukkan alamat email yang valid.";
  }
  if (
    input.phone.trim().length > 0 &&
    input.phone.replace(/[^\d+]/g, "").length < 8
  ) {
    errors.phone = "Nomor telepon terlalu pendek.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateSyncConfig(input: {
  serverHost: string;
  imapPort: number;
  smtpPort: number;
}): ValidationResult {
  const errors: Record<string, string> = {};
  const host = input.serverHost.trim();

  if (host.length < 4 || !host.includes(".")) {
    errors.serverHost =
      "Masukkan hostname server yang valid (contoh: mail.perusahaan.co.id).";
  }
  if (
    !Number.isInteger(input.imapPort) ||
    input.imapPort < 1 ||
    input.imapPort > 65535
  ) {
    errors.imapPort = "Port IMAP harus antara 1 dan 65535.";
  }
  if (
    !Number.isInteger(input.smtpPort) ||
    input.smtpPort < 1 ||
    input.smtpPort > 65535
  ) {
    errors.smtpPort = "Port SMTP harus antara 1 dan 65535.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface MonthDayCell {
  dateStr: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function formatDateISO(
  year: number,
  monthIndex: number,
  day: number,
): string {
  const y = String(year).padStart(4, "0");
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildMonthGrid(
  year: number,
  monthIndex: number,
): MonthDayCell[] {
  const firstDayOfMonth = new Date(year, monthIndex, 1);
  const mondayBasedOffset = (firstDayOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();

  const cells: MonthDayCell[] = [];
  const prevYear = monthIndex === 0 ? year - 1 : year;
  const prevMonth = monthIndex === 0 ? 11 : monthIndex - 1;
  for (let i = mondayBasedOffset - 1; i >= 0; i -= 1) {
    const dayNum = prevMonthDays - i;
    cells.push({
      dateStr: formatDateISO(prevYear, prevMonth, dayNum),
      dayNumber: dayNum,
      inCurrentMonth: false,
    });
  }

  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push({
      dateStr: formatDateISO(year, monthIndex, d),
      dayNumber: d,
      inCurrentMonth: true,
    });
  }

  const nextYear = monthIndex === 11 ? year + 1 : year;
  const nextMonth = monthIndex === 11 ? 0 : monthIndex + 1;
  let nextDay = 1;
  while (cells.length < 42) {
    cells.push({
      dateStr: formatDateISO(nextYear, nextMonth, nextDay),
      dayNumber: nextDay,
      inCurrentMonth: false,
    });
    nextDay += 1;
  }

  return cells;
}

export function buildWeekDates(anchorDateStr: string): string[] {
  const [y, m, d] = anchorDateStr.split("-").map(Number);
  const anchor = new Date(y, m - 1, d);
  const mondayOffset = (anchor.getDay() + 6) % 7;
  const monday = new Date(y, m - 1, d - mondayOffset);

  const dates: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const curr = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + i,
    );
    dates.push(
      formatDateISO(curr.getFullYear(), curr.getMonth(), curr.getDate()),
    );
  }
  return dates;
}

export function getEventsForDate(
  events: CalendarEvent[],
  visibleCalendarIds: Set<string>,
  dateStr: string,
): CalendarEvent[] {
  return events
    .filter(
      (ev) => visibleCalendarIds.has(ev.calendarId) && ev.date === dateStr,
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function filterContacts(
  contacts: Contact[],
  group: ContactGroupId,
  searchQuery: string,
): Contact[] {
  const q = searchQuery.trim().toLowerCase();
  return contacts
    .filter((c) => {
      if (group === "favorites" && !c.isFavorite) return false;
      if (group.startsWith("group:")) {
        if (!c.customGroupIds?.includes(group)) return false;
      } else {
        if (group !== "all" && group !== "favorites" && c.group !== group) {
          return false;
        }
      }
      if (q.length > 0) {
        const hay =
          `${c.name} ${c.email} ${c.company} ${c.role} ${c.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name, "id"));
}

export function bulkAssignContactsToGroup(
  contacts: Contact[],
  contactIds: string[],
  targetGroup:
    Exclude<BuiltinContactGroupId, "all" | "favorites"> | `group:${string}`,
): Contact[] {
  const idSet = new Set(contactIds);
  if (idSet.size === 0) return contacts;

  return contacts.map((contact) => {
    if (!idSet.has(contact.id)) return contact;
    if (targetGroup.startsWith("group:")) {
      const existing = contact.customGroupIds ?? [];
      if (existing.includes(targetGroup)) return contact;
      return {
        ...contact,
        customGroupIds: [...existing, targetGroup],
      };
    }
    return {
      ...contact,
      group: targetGroup as Contact["group"],
    };
  });
}

export function bulkRemoveContactsFromCustomGroup(
  contacts: Contact[],
  contactIds: string[],
  customGroupId: string,
): Contact[] {
  const idSet = new Set(contactIds);
  if (idSet.size === 0) return contacts;

  return contacts.map((contact) => {
    if (!idSet.has(contact.id)) return contact;
    const existing = contact.customGroupIds ?? [];
    if (!existing.includes(customGroupId)) return contact;
    return {
      ...contact,
      customGroupIds: existing.filter((g) => g !== customGroupId),
    };
  });
}

function parseVCardBlock(block: string): Omit<Contact, "id"> | null {
  const lines = block.split(/\r?\n/);
  let name = "";
  let email = "";
  let phone = "";
  let company = "";
  let role = "";
  let location = "";
  let notes = "";

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^FN[;:]/i.test(line)) {
      name = line.replace(/^FN[^:]*:/i, "").trim();
    } else if (/^EMAIL[;:]/i.test(line) && !email) {
      email = line.replace(/^EMAIL[^:]*:/i, "").trim();
    } else if (/^TEL[;:]/i.test(line) && !phone) {
      phone = line.replace(/^TEL[^:]*:/i, "").trim();
    } else if (/^ORG[;:]/i.test(line)) {
      company = line
        .replace(/^ORG[^:]*:/i, "")
        .replace(/;/g, " ")
        .trim();
    } else if (/^TITLE[;:]/i.test(line)) {
      role = line.replace(/^TITLE[^:]*:/i, "").trim();
    } else if (/^ADR[;:]/i.test(line)) {
      location = line
        .replace(/^ADR[^:]*:/i, "")
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean)
        .join(", ");
    } else if (/^NOTE[;:]/i.test(line)) {
      notes = line.replace(/^NOTE[^:]*:/i, "").trim();
    } else {
      // Unhandled vCard property
    }
  }

  if (!email || !isValidEmail(email)) return null;
  return {
    name: name || email.split("@")[0],
    email,
    phone: phone || "",
    company: company || "Eksternal",
    role: role || "Kontak",
    group: "colleagues",
    customGroupIds: [],
    isFavorite: false,
    location: location || undefined,
    notes: notes || undefined,
  };
}

export function parseVCardContacts(
  vcfText: string,
): Array<Omit<Contact, "id">> {
  const blocks = vcfText
    .split(/BEGIN:VCARD/i)
    .map((b) => b.trim())
    .filter((b) => /END:VCARD/i.test(b));

  const parsed: Array<Omit<Contact, "id">> = [];
  for (const block of blocks) {
    const contact = parseVCardBlock(block);
    if (contact) parsed.push(contact);
  }
  return parsed;
}

export function groupContactsByInitial(
  contacts: Contact[],
): Array<{ letter: string; items: Contact[] }> {
  const map = new Map<string, Contact[]>();
  for (const contact of contacts) {
    const first = contact.name.trim().charAt(0).toUpperCase() || "#";
    const key = /[A-Z]/.test(first) ? first : "#";
    const existing = map.get(key) ?? [];
    existing.push(contact);
    map.set(key, existing);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([letter, items]) => ({ letter, items }));
}

export function calculateStoragePercent(
  usedMb: number,
  totalMb: number,
): number {
  if (totalMb <= 0) return 0;
  const pct = (usedMb / totalMb) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function formatMailTimestamp(
  isoString: string,
  referenceNow: Date = new Date(),
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";

  const isSameDay =
    date.getFullYear() === referenceNow.getFullYear() &&
    date.getMonth() === referenceNow.getMonth() &&
    date.getDate() === referenceNow.getDate();

  if (isSameDay) {
    return date.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }

  if (date.getFullYear() === referenceNow.getFullYear()) {
    return date.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
    });
  }

  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

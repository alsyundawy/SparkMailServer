import type { MailMessage, MailSearchScope } from "../types";

export interface ParsedAdvancedSearch {
  fromTerms: string[];
  hasAttachment: boolean;
  isStarred: boolean;
  dateFrom?: string;
  dateTo?: string;
  freeText: string;
  hasOperators: boolean;
}

export interface ExplicitAdvancedFilters {
  senderFilter?: string;
  hasAttachment?: boolean;
  onlyStarred?: boolean;
  dateFrom?: string;
  dateTo?: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shiftDays(base: Date, deltaDays: number): string {
  const copy = new Date(base.getTime());
  copy.setDate(copy.getDate() + deltaDays);
  return formatLocalIsoDate(copy);
}

function extractMessageIsoDate(timestamp: string): string | null {
  const prefixMatch = /^(\d{4}-\d{2}-\d{2})/.exec(timestamp);
  if (prefixMatch) {
    return prefixMatch[1];
  }
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return null;
  return formatLocalIsoDate(parsed);
}

function parseDateOperatorValue(
  rawDate: string,
  referenceDate: Date,
): { matched: boolean; dateFrom?: string; dateTo?: string } {
  if (rawDate === "today") {
    const today = formatLocalIsoDate(referenceDate);
    return { matched: true, dateFrom: today, dateTo: today };
  }
  const relativeDays = /^(\d+)d$/.exec(rawDate);
  if (relativeDays) {
    const days = Math.max(1, Number(relativeDays[1]));
    return {
      matched: true,
      dateFrom: shiftDays(referenceDate, -(days - 1)),
      dateTo: formatLocalIsoDate(referenceDate),
    };
  }
  if (rawDate.includes("..")) {
    const [startRaw, endRaw] = rawDate.split("..").map((s) => s.trim());
    const dateFrom =
      startRaw && ISO_DATE_RE.test(startRaw) ? startRaw : undefined;
    const dateTo = endRaw && ISO_DATE_RE.test(endRaw) ? endRaw : undefined;
    return { matched: Boolean(dateFrom || dateTo), dateFrom, dateTo };
  }
  if (ISO_DATE_RE.test(rawDate)) {
    return { matched: true, dateFrom: rawDate, dateTo: rawDate };
  }
  return { matched: false };
}

function applyTextAndFlagToken(
  token: string,
  lower: string,
  state: ParsedAdvancedSearch,
): boolean {
  if (lower.startsWith("from:")) {
    const val = token.slice(5).replaceAll(/^"|"$/g, "").trim();
    if (val.length > 0) {
      state.fromTerms.push(val.toLowerCase());
      state.hasOperators = true;
    }
    return true;
  }
  if (lower === "has:attachment" || lower === "has:attachments") {
    state.hasAttachment = true;
    state.hasOperators = true;
    return true;
  }
  if (lower === "is:starred") {
    state.isStarred = true;
    state.hasOperators = true;
    return true;
  }
  return false;
}

function applyDateToken(
  lower: string,
  state: ParsedAdvancedSearch,
  referenceDate: Date,
): boolean {
  if (lower.startsWith("after:")) {
    const val = lower.slice(6).trim();
    if (ISO_DATE_RE.test(val)) {
      state.dateFrom = val;
      state.hasOperators = true;
      return true;
    }
    return false;
  }
  if (lower.startsWith("before:")) {
    const val = lower.slice(7).trim();
    if (ISO_DATE_RE.test(val)) {
      state.dateTo = val;
      state.hasOperators = true;
      return true;
    }
    return false;
  }
  if (lower.startsWith("date:")) {
    const res = parseDateOperatorValue(lower.slice(5).trim(), referenceDate);
    if (res.matched) {
      if (res.dateFrom) state.dateFrom = res.dateFrom;
      if (res.dateTo) state.dateTo = res.dateTo;
      state.hasOperators = true;
      return true;
    }
  }
  return false;
}

function processSearchToken(
  token: string,
  state: ParsedAdvancedSearch,
  referenceDate: Date,
): boolean {
  const lower = token.toLowerCase();
  return (
    applyTextAndFlagToken(token, lower, state) ||
    applyDateToken(lower, state, referenceDate)
  );
}

export function parseAdvancedSearchQuery(
  rawQuery: string,
  referenceDate: Date = new Date("2026-11-27T12:00:00"),
): ParsedAdvancedSearch {
  const state: ParsedAdvancedSearch = {
    fromTerms: [],
    hasAttachment: false,
    isStarred: false,
    freeText: "",
    hasOperators: false,
  };
  const remainingParts: string[] = [];
  const tokens = rawQuery.trim().match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];

  for (const token of tokens) {
    if (!processSearchToken(token, state, referenceDate)) {
      remainingParts.push(token.replace(/^"|"$/g, ""));
    }
  }

  state.freeText = remainingParts.join(" ").trim();
  return state;
}

function buildSearchHaystack(
  msg: MailMessage,
  senderHay: string,
  scope: MailSearchScope,
): string {
  if (scope === "subject") return msg.subject.toLowerCase();
  if (scope === "sender") return senderHay;
  const repliesBody = (msg.replies ?? []).map((r) => r.body).join(" ");
  if (scope === "body") {
    return `${msg.snippet} ${msg.body} ${repliesBody}`.toLowerCase();
  }
  return [
    msg.senderName,
    msg.senderEmail,
    msg.subject,
    msg.snippet,
    msg.body,
    repliesBody,
    ...msg.recipients,
  ]
    .join(" ")
    .toLowerCase();
}

function matchesDateRangeCriteria(
  timestamp: string,
  parsed: ParsedAdvancedSearch,
  explicit: ExplicitAdvancedFilters,
): boolean {
  const dateFrom = explicit.dateFrom?.trim() || parsed.dateFrom;
  const dateTo = explicit.dateTo?.trim() || parsed.dateTo;
  if (!dateFrom && !dateTo) return true;
  const msgIsoDate = extractMessageIsoDate(timestamp);
  if (!msgIsoDate) return false;
  if (dateFrom && ISO_DATE_RE.test(dateFrom) && msgIsoDate < dateFrom) {
    return false;
  }
  if (dateTo && ISO_DATE_RE.test(dateTo) && msgIsoDate > dateTo) {
    return false;
  }
  return true;
}

function matchesSenderCriteria(
  senderHay: string,
  parsed: ParsedAdvancedSearch,
  explicit: ExplicitAdvancedFilters,
): boolean {
  const explicitSender = (explicit.senderFilter ?? "").trim().toLowerCase();
  if (explicitSender && !senderHay.includes(explicitSender)) {
    return false;
  }
  return !parsed.fromTerms.some((term) => !senderHay.includes(term));
}

export function matchesAdvancedSearch(
  msg: MailMessage,
  parsed: ParsedAdvancedSearch,
  explicit: ExplicitAdvancedFilters = {},
  searchScope: MailSearchScope = "all",
): boolean {
  if ((parsed.isStarred || explicit.onlyStarred) && !msg.isStarred) {
    return false;
  }
  if (
    (parsed.hasAttachment || explicit.hasAttachment) &&
    msg.attachments.length === 0
  ) {
    return false;
  }

  const senderHay = `${msg.senderName} ${msg.senderEmail}`.toLowerCase();
  if (!matchesSenderCriteria(senderHay, parsed, explicit)) return false;
  if (!matchesDateRangeCriteria(msg.timestamp, parsed, explicit)) return false;

  const query = parsed.freeText.trim().toLowerCase();
  if (query.length > 0) {
    const haystack = buildSearchHaystack(msg, senderHay, searchScope);
    if (!haystack.includes(query)) return false;
  }

  return true;
}

export function toggleSearchOperatorToken(
  rawQuery: string,
  operatorToken: string,
): string {
  const escaped = operatorToken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const existingRe = new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`, "i");
  if (existingRe.test(rawQuery)) {
    return rawQuery.replace(existingRe, " ").replace(/\s+/g, " ").trim();
  }
  const trimmed = rawQuery.trim();
  return trimmed ? `${trimmed} ${operatorToken}` : operatorToken;
}

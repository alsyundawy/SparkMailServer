import type { CalendarEvent } from "../types";

export interface EmailContextInput {
  subject: string;
  senderName: string;
  senderEmail: string;
  body: string;
  referenceDate?: string;
}

export interface ParsedCalendarDraft {
  title?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  description?: string;
  attendees?: string[];
  calendarId?: string;
  reminderMinutes?: number;
}

export function buildSmartReplyPrompt(input: EmailContextInput): string {
  const cleanSubject = input.subject.trim() || "(Tanpa Subjek)";
  const cleanSender = `${input.senderName.trim()} <${input.senderEmail.trim()}>`;
  const cleanBody = input.body.trim().slice(0, 4000);

  return [
    "Buat tepat 3 opsi balasan email singkat (Smart Reply) dalam Bahasa Indonesia yang sopan, relevan, dan siap dikirim dengan satu klik berdasarkan email masuk berikut.",
    "Opsi 1: Konfirmasi/setuju singkat.",
    "Opsi 2: Tindak lanjut atau informasi tambahan singkat.",
    "Opsi 3: Penjadwalan/permintaan waktu tinjau singkat.",
    `Pengirim: ${cleanSender}`,
    `Subjek: ${cleanSubject}`,
    "Isi Email:",
    cleanBody,
  ].join("\n");
}

function extractReplyList(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (
    parsed &&
    typeof parsed === "object" &&
    Array.isArray((parsed as { replies?: unknown }).replies)
  ) {
    return (parsed as { replies: unknown[] }).replies;
  }
  return [];
}

export function normalizeSmartReplyResponse(rawJsonText: string): string[] {
  const parsed: unknown = JSON.parse(rawJsonText);
  const list = extractReplyList(parsed);

  const cleaned = list
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  if (cleaned.length < 3) {
    throw new Error(
      "Respons AI tidak menghasilkan 3 saran balasan yang valid.",
    );
  }

  return cleaned.slice(0, 3);
}

export function buildCalendarParsePrompt(input: EmailContextInput): string {
  const refDate =
    input.referenceDate && /^\d{4}-\d{2}-\d{2}$/.test(input.referenceDate)
      ? input.referenceDate
      : "2026-11-27";
  const cleanSubject = input.subject.trim() || "Pertemuan Email";
  const cleanSender = `${input.senderName.trim()} <${input.senderEmail.trim()}>`;
  const cleanBody = input.body.trim().slice(0, 4000);

  return [
    `Tanggal referensi hari ini adalah ${refDate}.`,
    "Ekstrak informasi jadwal/acara kalender (judul acara, tanggal YYYY-MM-DD, waktu mulai HH:mm 24-jam, waktu selesai HH:mm 24-jam, lokasi, dan ringkasan deskripsi) dari isi email berikut.",
    `Pengirim: ${cleanSender}`,
    `Subjek: ${cleanSubject}`,
    "Isi Email:",
    cleanBody,
  ].join("\n");
}

function normalizeTime24(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const match = /^(\d{1,2})[:.](\d{2})/.exec(value.trim());
  if (!match) return fallback;
  const h = Math.max(0, Math.min(23, Number(match[1])));
  const m = Math.max(0, Math.min(59, Number(match[2])));
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function pickNonEmptyString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : fallback;
}

function resolveCalendarTimeRange(
  rawStart: string | undefined,
  rawEnd: string | undefined,
): { startTime: string; endTime: string } {
  const startTime = normalizeTime24(rawStart, "10:00");
  let endTime = normalizeTime24(rawEnd, "11:00");
  if (endTime <= startTime) {
    const [sh, sm] = startTime.split(":").map(Number);
    const nextHour = Math.min(23, sh + 1);
    endTime =
      nextHour > sh
        ? `${String(nextHour).padStart(2, "0")}:${String(sm).padStart(2, "0")}`
        : "23:59";
  }
  return { startTime, endTime };
}

function collectCalendarAttendees(
  senderEmail: string | undefined,
  rawAttendees: unknown,
): string[] {
  const attendeesSet = new Set<string>();
  if (senderEmail?.includes("@")) {
    attendeesSet.add(senderEmail.trim());
  }
  if (Array.isArray(rawAttendees)) {
    for (const att of rawAttendees) {
      if (typeof att === "string" && att.includes("@")) {
        attendeesSet.add(att.trim());
      }
    }
  }
  return Array.from(attendeesSet);
}

export function normalizeParsedCalendarEvent(
  rawJsonText: string,
  context: EmailContextInput,
): Omit<CalendarEvent, "id"> {
  const raw = JSON.parse(rawJsonText) as ParsedCalendarDraft;
  const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
  const fallbackDate =
    context.referenceDate && isoDateRe.test(context.referenceDate)
      ? context.referenceDate
      : "2026-11-27";

  const trimmedRawDate = typeof raw.date === "string" ? raw.date.trim() : "";
  const date = isoDateRe.test(trimmedRawDate) ? trimmedRawDate : fallbackDate;
  const { startTime, endTime } = resolveCalendarTimeRange(
    raw.startTime,
    raw.endTime,
  );
  const fallbackSubject =
    context.subject.replace(/^(?:re|fwd?|balas|teruskan)\s*:\s*/i, "").trim() ||
    "Acara dari Email";

  return {
    calendarId: pickNonEmptyString(raw.calendarId, "cal-work"),
    title: pickNonEmptyString(raw.title, fallbackSubject),
    date,
    startTime,
    endTime,
    location: pickNonEmptyString(raw.location, "Ruang Rapat / Daring"),
    attendees: collectCalendarAttendees(context.senderEmail, raw.attendees),
    reminderMinutes:
      typeof raw.reminderMinutes === "number" && raw.reminderMinutes >= 0
        ? raw.reminderMinutes
        : 15,
    description: pickNonEmptyString(
      raw.description,
      `Diekstrak dari email "${context.subject}" oleh ${context.senderName}.`,
    ),
  };
}

import type { SieveFilterRule, SieveRuleSchedule } from "../types";

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MODE_TIME_OF_DAY = "time_of_day";
const MODE_DATE_RANGE = "date_range";
const MODE_BOTH = "both";

export const DAY_SHORT_LABELS = [
  "Min",
  "Sen",
  "Sel",
  "Rab",
  "Kam",
  "Jum",
  "Sab",
] as const;

function parseTimeToMinutes(value: string): number | null {
  const match = TIME_RE.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatLocalDateYmd(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function validateSieveSchedule(
  schedule?: SieveRuleSchedule,
): string | null {
  if (!schedule || !schedule.enabled) return null;

  if (schedule.mode === MODE_TIME_OF_DAY || schedule.mode === MODE_BOTH) {
    if (!schedule.startTime || !schedule.endTime) {
      return "Jam mulai dan jam selesai wajib diisi untuk jadwal harian.";
    }
    if (
      parseTimeToMinutes(schedule.startTime) === null ||
      parseTimeToMinutes(schedule.endTime) === null
    ) {
      return "Format jam tidak valid (gunakan HH:mm).";
    }
    if (schedule.startTime === schedule.endTime) {
      return "Jam mulai dan jam selesai tidak boleh sama.";
    }
  }

  if (schedule.mode === MODE_DATE_RANGE || schedule.mode === MODE_BOTH) {
    if (!schedule.startDate || !schedule.endDate) {
      return "Tanggal mulai dan tanggal selesai wajib diisi untuk jadwal rentang tanggal.";
    }
    if (!DATE_RE.test(schedule.startDate) || !DATE_RE.test(schedule.endDate)) {
      return "Format tanggal tidak valid (gunakan YYYY-MM-DD).";
    }
    if (schedule.endDate < schedule.startDate) {
      return "Tanggal selesai jadwal tidak boleh lebih awal dari tanggal mulai.";
    }
  }

  return null;
}

function checkTimeWindowMatch(
  schedule: SieveRuleSchedule,
  referenceDate: Date,
): boolean {
  const days = schedule.daysOfWeek;
  const dayAllowed =
    !days || days.length === 0 || days.includes(referenceDate.getDay());
  if (!dayAllowed) {
    return false;
  }
  const startMin = schedule.startTime
    ? parseTimeToMinutes(schedule.startTime)
    : null;
  const endMin = schedule.endTime ? parseTimeToMinutes(schedule.endTime) : null;
  if (startMin === null || endMin === null) {
    return true;
  }
  const nowMin = referenceDate.getHours() * 60 + referenceDate.getMinutes();
  if (startMin < endMin) {
    return nowMin >= startMin && nowMin < endMin;
  }
  return nowMin >= startMin || nowMin < endMin;
}

export function isSieveScheduleActiveAt(
  schedule: SieveRuleSchedule | undefined,
  referenceDate: Date = new Date(),
): boolean {
  if (!schedule || !schedule.enabled) return true;

  let dateMatch = true;
  if (schedule.mode === MODE_DATE_RANGE || schedule.mode === MODE_BOTH) {
    const todayYmd = formatLocalDateYmd(referenceDate);
    const afterStart = !schedule.startDate || todayYmd >= schedule.startDate;
    const beforeEnd = !schedule.endDate || todayYmd <= schedule.endDate;
    dateMatch = afterStart && beforeEnd;
  }

  let timeMatch = true;
  if (schedule.mode === MODE_TIME_OF_DAY || schedule.mode === MODE_BOTH) {
    timeMatch = checkTimeWindowMatch(schedule, referenceDate);
  }

  const withinWindow = dateMatch && timeMatch;
  return schedule.invertOutsideWindow ? !withinWindow : withinWindow;
}

export function isSieveRuleActiveAt(
  rule: SieveFilterRule,
  referenceDate: Date = new Date(),
): boolean {
  if (!rule.enabled) return false;
  return isSieveScheduleActiveAt(rule.schedule, referenceDate);
}

export function formatSieveScheduleLabel(schedule?: SieveRuleSchedule): string {
  if (!schedule || !schedule.enabled) return "Selalu aktif";

  const parts: string[] = [];
  if (schedule.mode === MODE_TIME_OF_DAY || schedule.mode === MODE_BOTH) {
    const timeRange = `${schedule.startTime ?? "08:00"}–${schedule.endTime ?? "17:00"}`;
    const dayText =
      schedule.daysOfWeek &&
      schedule.daysOfWeek.length > 0 &&
      schedule.daysOfWeek.length < 7
        ? ` (${schedule.daysOfWeek
            .map((d) => DAY_SHORT_LABELS[d] ?? "")
            .filter(Boolean)
            .join(", ")})`
        : "";
    parts.push(`${timeRange}${dayText}`);
  }
  if (schedule.mode === MODE_DATE_RANGE || schedule.mode === MODE_BOTH) {
    parts.push(`${schedule.startDate ?? "…"} s/d ${schedule.endDate ?? "…"}`);
  }

  const prefix = schedule.invertOutsideWindow ? "Di luar " : "";
  return `${prefix}${parts.join(" · ")}`;
}

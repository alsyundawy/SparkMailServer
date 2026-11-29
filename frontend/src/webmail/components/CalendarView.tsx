import { useMemo, useState } from "react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  MapPin,
  Plus,
  Users,
} from "lucide-react";
import type { CalendarEvent, CalendarViewMode } from "../types";
import {
  buildMonthGrid,
  buildWeekDates,
  getEventsForDate,
} from "../utils/webmailLogic";
import { useWebmail } from "../WebmailContext";
import { CalendarEventModal } from "./calendar/CalendarEventModal";

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function buildIcsExport(events: CalendarEvent[]): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SparkMailServer//CalDAV//EN",
  ];
  for (const ev of events) {
    const dt = ev.date.replaceAll("-", "");
    const st = `${ev.startTime.replace(":", "")}00`;
    const et = `${ev.endTime.replace(":", "")}00`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.id}@sparkmail`,
      `DTSTART:${dt}T${st}Z`,
      `DTEND:${dt}T${et}Z`,
      `SUMMARY:${ev.title}`,
    );
    if (ev.location) lines.push(`LOCATION:${ev.location}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

function getMonthCellBgClass(
  isSelected: boolean,
  inCurrentMonth: boolean,
): string {
  if (isSelected) return "bg-blue-50/70 dark:bg-blue-950/30";
  if (inCurrentMonth) return "bg-white dark:bg-slate-950";
  return "bg-slate-50/60 dark:bg-slate-900/30";
}

function getDayNumberClass(isToday: boolean, inCurrentMonth: boolean): string {
  if (isToday) return "bg-blue-600 text-white font-semibold";
  if (inCurrentMonth) return "text-slate-900 dark:text-slate-100 font-medium";
  return "text-slate-600 dark:text-slate-400";
}

export function CalendarView() {
  const ctx = useWebmail();
  const { calendars, events } = ctx.state;

  const todayIso = useMemo(() => getTodayIsoLocal(), []);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [currentYear, setCurrentYear] = useState(() =>
    new Date().getFullYear(),
  );
  const [currentMonth, setCurrentMonth] = useState(() => new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState(() => getTodayIsoLocal());
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState(() =>
    getTodayIsoLocal(),
  );

  const visibleCalendarIds = useMemo(
    () => new Set(calendars.filter((c) => c.visible).map((c) => c.id)),
    [calendars],
  );

  const calendarColorMap = useMemo(
    () => new Map(calendars.map((c) => [c.id, c.color])),
    [calendars],
  );

  const monthCells = useMemo(
    () => buildMonthGrid(currentYear, currentMonth),
    [currentYear, currentMonth],
  );

  const weekDates = useMemo(() => buildWeekDates(selectedDate), [selectedDate]);

  const selectedDayEvents = useMemo(
    () => getEventsForDate(events, visibleCalendarIds, selectedDate),
    [events, visibleCalendarIds, selectedDate],
  );

  const allVisibleEventsSorted = useMemo(
    () =>
      events
        .filter((ev) => visibleCalendarIds.has(ev.calendarId))
        .sort((a, b) =>
          `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`),
        ),
    [events, visibleCalendarIds],
  );

  const openCreateModal = (dateStr?: string) => {
    setEditingEvent(null);
    setModalDefaultDate(dateStr ?? selectedDate);
    setModalOpen(true);
  };

  const handleSaveEvent = (
    payload: Omit<CalendarEvent, "id"> & { id?: string },
  ) => {
    if (payload.id) {
      const targetId = payload.id;
      ctx.updateState((prev) => ({
        ...prev,
        events: prev.events.map((ev) =>
          ev.id === targetId ? { ...payload, id: targetId } : ev,
        ),
      }));
      ctx.showToast(`Updated "${payload.title}".`);
    } else {
      ctx.addCalendarEvent(payload);
    }
    setSelectedDate(payload.date);
  };

  const handleExportIcs = () => {
    const content = buildIcsExport(allVisibleEventsSorted);
    const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sparkmail-calendar.ics";
    a.click();
    URL.revokeObjectURL(url);
    ctx.showToast("Exported calendar events to .ics.");
  };

  const stepMonth = (delta: number) => {
    const nextDate = new Date(currentYear, currentMonth + delta, 1);
    setCurrentYear(nextDate.getFullYear());
    setCurrentMonth(nextDate.getMonth());
  };

  return (
    <div className="flex flex-1 min-h-[68vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden">
      <aside className="hidden lg:flex lg:w-72 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-5 overflow-y-auto">
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="w-full min-h-10.5 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>New Event</span>
          </button>
          <button
            type="button"
            onClick={handleExportIcs}
            className="w-full min-h-9.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .ics</span>
          </button>
        </div>

        <div className="space-y-2">
          <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider px-1">
            CalDAV Calendars
          </h2>
          <div className="space-y-1">
            {calendars.map((cal) => (
              <label
                key={cal.id}
                className="min-h-9 px-2.5 py-1 rounded-xl flex items-center gap-2.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <input
                  type="checkbox"
                  checked={cal.visible}
                  onChange={() => ctx.toggleCalendarVisibility(cal.id)}
                  className="w-4 h-4 rounded accent-blue-600"
                />
                <span
                  className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                  style={{ backgroundColor: cal.color }}
                />
                <span className="text-sm text-slate-700 dark:text-slate-200 truncate">
                  {cal.name}
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-400 px-1">
            Agenda · {selectedDate}
          </h2>
          {selectedDayEvents.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-slate-400 px-1">
              No scheduled events for this date.
            </p>
          ) : (
            <div className="space-y-2">
              {selectedDayEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    setEditingEvent(ev);
                    setModalOpen(true);
                  }}
                  className="w-full p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 text-left"
                >
                  <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                    {ev.startTime}–{ev.endTime}
                  </span>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5 line-clamp-2">
                    {ev.title}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>

      <section className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 sm:gap-3">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
              {MONTH_NAMES[currentMonth]} {currentYear}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => stepMonth(-1)}
                aria-label="Previous month"
                className="min-h-9 min-w-9 flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCurrentYear(now.getFullYear());
                  setCurrentMonth(now.getMonth());
                  setSelectedDate(todayIso);
                }}
                className="min-h-9 px-3 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-800"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => stepMonth(1)}
                aria-label="Next month"
                className="min-h-9 min-w-9 flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
              {(
                [
                  { id: "month", label: "Month" },
                  { id: "week", label: "Week" },
                  { id: "agenda", label: "Agenda" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  className={`min-h-8 px-3 py-1 text-xs font-medium rounded-lg ${
                    viewMode === m.id
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="lg:hidden min-h-9 px-3 text-xs font-semibold text-white bg-blue-600 rounded-xl inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Event</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {viewMode === "month" && (
            <div className="flex flex-col h-full min-h-125">
              <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
                {DAY_SHORT.map((day) => (
                  <div
                    key={day}
                    className="py-2 text-center text-xs font-semibold text-slate-600 dark:text-slate-400"
                  >
                    {day}
                  </div>
                ))}
              </div>
              <div className="flex-1 grid grid-cols-7 grid-rows-6 divide-x divide-y divide-slate-100 dark:divide-slate-800/80">
                {monthCells.map((cell) => {
                  const dayEvents = getEventsForDate(
                    events,
                    visibleCalendarIds,
                    cell.dateStr,
                  );
                  const isToday = cell.dateStr === todayIso;
                  const isSelected = cell.dateStr === selectedDate;
                  return (
                    <div
                      key={cell.dateStr}
                      className={`p-1.5 sm:p-2 flex flex-col min-h-18 ${getMonthCellBgClass(
                        isSelected,
                        cell.inCurrentMonth,
                      )}`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDate(cell.dateStr)}
                        className="flex items-center justify-between w-full text-left mb-1"
                      >
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono ${getDayNumberClass(
                            isToday,
                            cell.inCurrentMonth,
                          )}`}
                        >
                          {cell.dayNumber}
                        </span>
                      </button>
                      <div className="space-y-1 flex-1 overflow-hidden">
                        {dayEvents.slice(0, 2).map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => {
                              setEditingEvent(ev);
                              setModalOpen(true);
                            }}
                            className="w-full px-1.5 py-0.5 rounded text-left text-[11px] truncate flex items-center gap-1 bg-slate-100 dark:bg-slate-900"
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-xs shrink-0"
                              style={{
                                backgroundColor:
                                  calendarColorMap.get(ev.calendarId) ??
                                  "#2563EB",
                              }}
                            />
                            <span className="truncate">{ev.title}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {viewMode === "week" && (
            <div className="p-4 grid grid-cols-1 md:grid-cols-7 gap-3">
              {weekDates.map((dateStr, idx) => {
                const dayEvents = getEventsForDate(
                  events,
                  visibleCalendarIds,
                  dateStr,
                );
                return (
                  <div
                    key={dateStr}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col min-h-50"
                  >
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-xs font-semibold">
                        {DAY_SHORT[idx]} {dateStr.slice(8)}
                      </span>
                      <button
                        type="button"
                        onClick={() => openCreateModal(dateStr)}
                        aria-label={`Add event on ${dateStr}`}
                        className="min-h-6 min-w-6 inline-flex items-center justify-center rounded p-1 text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {dayEvents.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => {
                            setEditingEvent(ev);
                            setModalOpen(true);
                          }}
                          className="w-full p-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left text-xs"
                        >
                          <p className="font-mono text-[10px] text-slate-600 dark:text-slate-400">
                            {ev.startTime}
                          </p>
                          <p className="font-semibold line-clamp-2">
                            {ev.title}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {viewMode === "agenda" && (
            <div className="p-4 sm:p-6 max-w-3xl space-y-3">
              {allVisibleEventsSorted.length === 0 ? (
                <div className="text-center py-12">
                  <CalendarIcon className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto mb-2" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    No upcoming events.
                  </p>
                </div>
              ) : (
                allVisibleEventsSorted.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      setEditingEvent(ev);
                      setModalOpen(true);
                    }}
                    className="w-full p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-left space-y-1 hover:border-blue-400"
                  >
                    <p className="text-xs font-mono text-slate-600 dark:text-slate-400">
                      {ev.date}
                    </p>
                    <p className="text-sm font-semibold">{ev.title}</p>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Clock className="w-3.5 h-3.5" />
                        {ev.startTime}–{ev.endTime}
                      </span>
                      {ev.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {ev.location}
                        </span>
                      )}
                      {ev.attendees.length > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" />
                          {ev.attendees.length}
                        </span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </section>

      <CalendarEventModal
        isOpen={modalOpen}
        calendars={calendars}
        editingEvent={editingEvent}
        defaultDate={modalDefaultDate}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveEvent}
        onDelete={ctx.deleteCalendarEvent}
      />
    </div>
  );
}

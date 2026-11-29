import React, { useState } from "react";
import { Trash2, X } from "lucide-react";
import type { CalendarEvent, CalendarSource } from "../../types";
import {
  sanitizeEmailAddressList,
  validateCalendarEvent,
} from "../../utils/webmailLogic";

interface CalendarEventModalProps {
  readonly isOpen: boolean;
  readonly calendars: CalendarSource[];
  readonly editingEvent: CalendarEvent | null;
  readonly defaultDate: string;
  readonly onClose: () => void;
  readonly onSave: (event: Omit<CalendarEvent, "id"> & { id?: string }) => void;
  readonly onDelete: (id: string) => void;
}

const INPUT_CLS =
  "w-full min-h-10 px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100";

export function CalendarEventModal(props: CalendarEventModalProps) {
  if (!props.isOpen) return null;
  const formKey = props.editingEvent?.id ?? `new-${props.defaultDate}`;
  return <CalendarEventModalInner key={formKey} {...props} />;
}

function CalendarEventModalInner({
  calendars,
  editingEvent,
  defaultDate,
  onClose,
  onSave,
  onDelete,
}: CalendarEventModalProps) {
  const [calendarId, setCalendarId] = useState(
    editingEvent?.calendarId ?? calendars[0]?.id ?? "cal-work",
  );
  const [title, setTitle] = useState(editingEvent?.title ?? "");
  const [date, setDate] = useState(editingEvent?.date ?? defaultDate);
  const [startTime, setStartTime] = useState(
    editingEvent?.startTime ?? "10:00",
  );
  const [endTime, setEndTime] = useState(editingEvent?.endTime ?? "11:00");
  const [location, setLocation] = useState(editingEvent?.location ?? "");
  const [attendees, setAttendees] = useState(
    editingEvent?.attendees.join(", ") ?? "",
  );
  const [reminderMinutes, setReminderMinutes] = useState(
    editingEvent?.reminderMinutes ?? 15,
  );
  const [recurrence, setRecurrence] = useState<
    NonNullable<CalendarEvent["recurrence"]>
  >(editingEvent?.recurrence ?? "none");
  const [description, setDescription] = useState(
    editingEvent?.description ?? "",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validation = validateCalendarEvent({
      title,
      date,
      startTime,
      endTime,
    });
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }
    onSave({
      id: editingEvent?.id,
      calendarId,
      title: title.trim(),
      date,
      startTime,
      endTime,
      location: location.trim() || undefined,
      attendees: sanitizeEmailAddressList(attendees),
      reminderMinutes,
      recurrence,
      description: description.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="calendar-event-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2
            id="calendar-event-modal-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            {editingEvent ? "Edit Calendar Event" : "New Calendar Event"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close event dialog"
            className="min-h-10 min-w-10 -mr-1.5 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col flex-1 min-h-0"
        >
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
            <div>
              <label
                htmlFor="ev-title"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Title
              </label>
              <input
                id="ev-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setErrors((prev) => ({ ...prev, title: "" }));
                }}
                placeholder="Meeting or milestone title"
                className={INPUT_CLS}
              />
              {errors.title && (
                <p
                  role="alert"
                  className="mt-1 text-xs text-red-600 dark:text-red-400"
                >
                  {errors.title}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ev-calendar"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Calendar
                </label>
                <select
                  id="ev-calendar"
                  value={calendarId}
                  onChange={(e) => setCalendarId(e.target.value)}
                  className={INPUT_CLS}
                >
                  {calendars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="ev-date"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Date
                </label>
                <input
                  id="ev-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ev-start"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Start Time
                </label>
                <input
                  id="ev-start"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label
                  htmlFor="ev-end"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  End Time
                </label>
                <input
                  id="ev-end"
                  type="time"
                  value={endTime}
                  onChange={(e) => {
                    setEndTime(e.target.value);
                    setErrors((prev) => ({ ...prev, endTime: "" }));
                  }}
                  className={INPUT_CLS}
                />
                {errors.endTime && (
                  <p
                    role="alert"
                    className="mt-1 text-xs text-red-600 dark:text-red-400"
                  >
                    {errors.endTime}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ev-recurrence"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Recurrence (RRULE)
                </label>
                <select
                  id="ev-recurrence"
                  value={recurrence}
                  onChange={(e) =>
                    setRecurrence(
                      e.target.value as NonNullable<
                        CalendarEvent["recurrence"]
                      >,
                    )
                  }
                  className={INPUT_CLS}
                >
                  <option value="none">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="ev-reminder"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Reminder (min)
                </label>
                <input
                  id="ev-reminder"
                  type="number"
                  min={0}
                  value={reminderMinutes}
                  onChange={(e) => setReminderMinutes(Number(e.target.value))}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="ev-location"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Location / Meeting Link
              </label>
              <input
                id="ev-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Conference room or video call URL"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label
                htmlFor="ev-attendees"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Attendees (comma separated)
              </label>
              <input
                id="ev-attendees"
                type="text"
                value={attendees}
                onChange={(e) => setAttendees(e.target.value)}
                placeholder="alice@example.com, bob@example.com"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label
                htmlFor="ev-desc"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Notes
              </label>
              <textarea
                id="ev-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
            {editingEvent ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingEvent.id);
                  onClose();
                }}
                className="min-h-10 px-3 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-10 px-4 text-xs font-medium text-slate-600 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-10 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
              >
                Save Event
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

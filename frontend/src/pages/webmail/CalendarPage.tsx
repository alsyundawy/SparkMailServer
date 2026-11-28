import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Calendar, Plus } from "lucide-react";
import type { CalendarEventItem } from "../../types";
import { apiFetch } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";

const INITIAL_EVENTS: CalendarEventItem[] = [
  {
    id: "ev-1",
    calendar_id: "cal-1",
    title: "Mail Migration Readiness Review (RRULE Weekly)",
    location: "Boardroom A",
    resource_room: "Boardroom A (Conflict-Checked)",
    start_iso: "2026-11-28T09:00:00Z",
    end_iso: "2026-11-28T10:00:00Z",
    rrule: "FREQ=WEEKLY;COUNT=4",
    status: "confirmed",
  },
];

interface CalendarPageProps {
  readonly apiEnabled?: boolean;
}

const NEW_EVENT_LABEL = "groupware.new_event";

export const CalendarPage: React.FC<CalendarPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [events, setEvents] = useState(INITIAL_EVENTS);
  const [summary, setSummary] = useState("");

  useEffect(() => {
    if (!apiEnabled) {
      return undefined;
    }
    let active = true;
    void apiFetch<{ events?: CalendarEventItem[] }>("/api/v1/dav/events")
      .then((res) => {
        if (active && Array.isArray(res.events) && res.events.length > 0) {
          setEvents(res.events);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const addEvent = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!summary.trim()) return;
    setEvents((prev) => [
      {
        id: `ev-${Date.now()}`,
        calendar_id: "cal-1",
        title: summary.trim(),
        location: "Conference Room B",
        start_iso: "2026-11-29T10:00:00Z",
        end_iso: "2026-11-29T11:00:00Z",
        status: "confirmed",
      },
      ...prev,
    ]);
    setSummary("");
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.calendar")}
        subtitle="CalDAV RFC 4791 Agenda, RRULE Recurrence, iTIP Invites & Conflict-Checked Room Reservations"
      />
      <PanelCard title={t(NEW_EVENT_LABEL)}>
        <form onSubmit={addEvent} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Event title..."
            aria-label={t(NEW_EVENT_LABEL)}
            className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-primary"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            {t(NEW_EVENT_LABEL)}
          </button>
        </form>
      </PanelCard>
      <PanelCard
        title="Upcoming Calendar & Resource Schedule"
        icon={<Calendar className="h-4 w-4 text-accent-primary" />}
      >
        <div className="space-y-2">
          {events.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2.5"
            >
              <div>
                <p className="text-xs font-medium text-text-primary">
                  {ev.title}
                </p>
                <p className="text-[11px] font-mono text-text-muted">
                  {ev.location} · {ev.start_iso}
                </p>
              </div>
              <StatusBadge label={ev.status} tone="ok" />
            </div>
          ))}
        </div>
      </PanelCard>
    </div>
  );
};

export default CalendarPage;

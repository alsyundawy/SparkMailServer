import React from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/ui/PageHeader";
import { CalendarView } from "../../webmail/components/CalendarView";

export const CalendarPage: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.calendar", { defaultValue: "Calendar" })}
        subtitle={t("calendar.subtitle", {
          defaultValue:
            "CalDAV multi-calendar schedule, month/week/agenda views, recurring events, and .ics export.",
        })}
      />
      <CalendarView />
    </div>
  );
};

export default CalendarPage;

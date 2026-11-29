import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/ui/PageHeader";
import { NotesPanel } from "../../webmail/components/tasks/NotesPanel";
import { TasksPanel } from "../../webmail/components/tasks/TasksPanel";

export const TasksPage: React.FC = () => {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<"tasks" | "notes">("tasks");

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.tasks", { defaultValue: "Tasks & Sticky Notes" })}
        subtitle={t("tasks.subtitle", {
          defaultValue:
            "Manage actionable task priorities, due dates, and pinned team sticky notes.",
        })}
        actions={
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setSubTab("tasks")}
              className={`min-h-8.5 px-3 text-xs font-semibold rounded-lg ${
                subTab === "tasks"
                  ? "bg-white dark:bg-slate-800 shadow-xs"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              {t("tasks.tab_tasks", { defaultValue: "Tasks" })}
            </button>
            <button
              type="button"
              onClick={() => setSubTab("notes")}
              className={`min-h-8.5 px-3 text-xs font-semibold rounded-lg ${
                subTab === "notes"
                  ? "bg-white dark:bg-slate-800 shadow-xs"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              {t("tasks.tab_notes", { defaultValue: "Sticky Notes" })}
            </button>
          </div>
        }
      />

      {subTab === "tasks" ? <TasksPanel /> : <NotesPanel />}
    </div>
  );
};

export default TasksPage;

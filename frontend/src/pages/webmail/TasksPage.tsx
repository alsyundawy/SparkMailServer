import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ListChecks, Plus } from "lucide-react";
import type { TaskTodoItem } from "../../types";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";

const INITIAL_TASKS: TaskTodoItem[] = [
  {
    id: "t-1",
    title: "Verify DMARC alignment reports for partner domains",
    priority: "high",
    percent_complete: 60,
    status: "in_process",
  },
  {
    id: "t-2",
    title: "Approve Q4 S/MIME certificate rotation",
    priority: "medium",
    percent_complete: 0,
    status: "needs_action",
  },
];

const NEW_TASK_LABEL = "groupware.new_task";

export const TasksPage: React.FC = () => {
  const { t } = useTranslation();
  const [tasks, setTasks] = useState(INITIAL_TASKS);
  const [title, setTitle] = useState("");

  const addTask = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim()) return;
    setTasks((prev) => [
      {
        id: `t-${Date.now()}`,
        title: title.trim(),
        priority: "medium",
        percent_complete: 0,
        status: "needs_action",
      },
      ...prev,
    ]);
    setTitle("");
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.tasks")}
        subtitle="CalDAV VTODO Tasks synced cleanly across Web, iOS Reminders & Thunderbird"
      />
      <PanelCard title={t(NEW_TASK_LABEL)}>
        <form onSubmit={addTask} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="New task summary..."
            aria-label={t(NEW_TASK_LABEL)}
            className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            {t(NEW_TASK_LABEL)}
          </button>
        </form>
      </PanelCard>
      <PanelCard
        title="Active VTODO Checklist"
        icon={<ListChecks className="h-4 w-4 text-accent-primary" />}
      >
        <div className="space-y-2">
          {tasks.map((tk) => (
            <div
              key={tk.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2"
            >
              <span className="min-w-0 flex-1 text-xs text-text-primary break-words">
                {tk.title}
              </span>
              <StatusBadge
                label={tk.status}
                tone={tk.status === "completed" ? "ok" : "info"}
              />
            </div>
          ))}
        </div>
      </PanelCard>
    </div>
  );
};

export default TasksPage;

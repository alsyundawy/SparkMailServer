import React, { useMemo, useState } from "react";
import { CheckCircle2, Circle, Plus, Trash2 } from "lucide-react";
import type { TaskPriority } from "../../types";
import { useWebmail } from "../../WebmailContext";

const PRIORITY_META: Record<
  TaskPriority,
  { label: string; className: string }
> = {
  tinggi: { label: "High", className: "text-red-600 dark:text-red-400" },
  sedang: { label: "Medium", className: "text-amber-600 dark:text-amber-400" },
  rendah: { label: "Low", className: "text-slate-500 dark:text-slate-400" },
};

const INPUT_CLS =
  "w-full min-h-10.5 px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100";

export function TasksPanel() {
  const ctx = useWebmail();
  const { tasks } = ctx.state;

  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskDate, setNewTaskDate] = useState(() =>
    new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
  );
  const [newTaskPriority, setNewTaskPriority] =
    useState<TaskPriority>("sedang");
  const [newTaskCategory, setNewTaskCategory] = useState("General");
  const [taskFilter, setTaskFilter] = useState<"all" | "active" | "done">(
    "all",
  );
  const [taskError, setTaskError] = useState("");

  const filteredTasks = useMemo(() => {
    if (taskFilter === "active") return tasks.filter((t) => !t.completed);
    if (taskFilter === "done") return tasks.filter((t) => t.completed);
    return tasks;
  }, [tasks, taskFilter]);

  const handleCreateTask = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (newTaskTitle.trim().length < 2) {
      setTaskError("Enter at least 2 characters for the task title.");
      return;
    }
    ctx.addTask({
      title: newTaskTitle.trim(),
      dueDate: newTaskDate,
      priority: newTaskPriority,
      completed: false,
      category: newTaskCategory.trim() || "General",
    });
    setNewTaskTitle("");
    setTaskError("");
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleCreateTask}
        noValidate
        className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => {
                setNewTaskTitle(e.target.value);
                setTaskError("");
              }}
              aria-label="New task title"
              placeholder="Write a new task..."
              className={INPUT_CLS}
            />
          </div>
          <div className="md:col-span-2">
            <input
              type="date"
              aria-label="Due date"
              value={newTaskDate}
              onChange={(e) => setNewTaskDate(e.target.value)}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="Task priority"
              value={newTaskPriority}
              onChange={(e) =>
                setNewTaskPriority(e.target.value as TaskPriority)
              }
              className={INPUT_CLS}
            >
              <option value="tinggi">High</option>
              <option value="sedang">Medium</option>
              <option value="rendah">Low</option>
            </select>
          </div>
          <div className="md:col-span-3 flex gap-2">
            <input
              type="text"
              value={newTaskCategory}
              onChange={(e) => setNewTaskCategory(e.target.value)}
              aria-label="Task category"
              placeholder="Category"
              className={INPUT_CLS}
            />
            <button
              type="submit"
              className="min-h-10.5 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>
        </div>
        {taskError && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {taskError}
          </p>
        )}
      </form>

      <div className="flex items-center gap-2">
        {(
          [
            { id: "all", label: "All" },
            { id: "active", label: "Active" },
            { id: "done", label: "Completed" },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setTaskFilter(f.id)}
            className={`min-h-9 px-3.5 py-1.5 text-xs font-medium rounded-xl ${
              taskFilter === f.id
                ? "bg-slate-900 text-white dark:bg-blue-600"
                : "bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-400"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {filteredTasks.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-600 dark:text-slate-400">
            No tasks in this view.
          </div>
        ) : (
          filteredTasks.map((task) => {
            const pMeta = PRIORITY_META[task.priority];
            return (
              <div
                key={task.id}
                className="px-4 py-3 flex items-center justify-between gap-3 bg-white dark:bg-slate-950"
              >
                <button
                  type="button"
                  onClick={() => ctx.toggleTaskCompleted(task.id)}
                  className="flex items-start gap-3 flex-1 min-w-0 text-left py-1"
                >
                  {task.completed ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-medium ${
                        task.completed
                          ? "line-through text-slate-400"
                          : "text-slate-900 dark:text-slate-100"
                      }`}
                    >
                      {task.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {task.category} ·{" "}
                      <span className={pMeta.className}>{pMeta.label}</span> ·{" "}
                      <span className="font-mono">Due {task.dueDate}</span>
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => ctx.deleteTask(task.id)}
                  aria-label={`Delete task ${task.title}`}
                  className="min-h-9.5 min-w-9.5 flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

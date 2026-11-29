import React, { useState } from "react";
import { Clock, Play, Trash2 } from "lucide-react";
import type {
  SieveActionType,
  SieveField,
  SieveFilterRule,
  SieveRuleSchedule,
  SieveScheduleMode,
} from "../../types";
import {
  formatSieveScheduleLabel,
  validateSieveSchedule,
} from "../../utils/sieveSchedule";
import { useWebmail } from "../../WebmailContext";

const INPUT_CLS =
  "w-full min-h-[40px] px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100";

const DAY_LABELS = [
  { id: 1, label: "Mon" },
  { id: 2, label: "Tue" },
  { id: 3, label: "Wed" },
  { id: 4, label: "Thu" },
  { id: 5, label: "Fri" },
  { id: 6, label: "Sat" },
  { id: 0, label: "Sun" },
];

export function SieveRulesTab() {
  const ctx = useWebmail();
  const { sieveRules, tags } = ctx.state;

  const [ruleName, setRuleName] = useState("");
  const [ruleField, setRuleField] = useState<SieveField>("subject");
  const [ruleContains, setRuleContains] = useState("");
  const [ruleAction, setRuleAction] = useState<SieveActionType>("apply_tag");
  const [ruleActionVal, setRuleActionVal] = useState(
    tags[0]?.id ?? "tag-priority",
  );
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleMode, setScheduleMode] =
    useState<SieveScheduleMode>("time_of_day");
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("17:00");
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [startDate, setStartDate] = useState("2026-12-01");
  const [endDate, setEndDate] = useState("2026-12-07");
  const [invertWindow, setInvertWindow] = useState(false);
  const [ruleError, setRuleError] = useState("");

  const applyPreset = (preset: "work" | "after" | "vacation") => {
    setScheduleEnabled(true);
    setRuleError("");
    if (preset === "work" || preset === "after") {
      setScheduleMode("time_of_day");
      setStartTime("08:00");
      setEndTime("17:00");
      setDaysOfWeek([1, 2, 3, 4, 5]);
      setInvertWindow(preset === "after");
    } else {
      setScheduleMode("date_range");
      setStartDate("2026-12-20");
      setEndDate("2026-12-31");
      setInvertWindow(false);
    }
  };

  const handleCreateRule = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!ruleName.trim() || !ruleContains.trim()) {
      setRuleError("Rule name and filter keyword are required.");
      return;
    }
    let schedule: SieveRuleSchedule | undefined;
    if (scheduleEnabled) {
      schedule = {
        enabled: true,
        mode: scheduleMode,
        startTime:
          scheduleMode === "time_of_day" || scheduleMode === "both"
            ? startTime
            : undefined,
        endTime:
          scheduleMode === "time_of_day" || scheduleMode === "both"
            ? endTime
            : undefined,
        daysOfWeek:
          scheduleMode === "time_of_day" || scheduleMode === "both"
            ? daysOfWeek
            : undefined,
        startDate:
          scheduleMode === "date_range" || scheduleMode === "both"
            ? startDate
            : undefined,
        endDate:
          scheduleMode === "date_range" || scheduleMode === "both"
            ? endDate
            : undefined,
        invertOutsideWindow: invertWindow || undefined,
      };
      const err = validateSieveSchedule(schedule);
      if (err) {
        setRuleError(err);
        return;
      }
    }

    const nextRule: SieveFilterRule = {
      id: `sieve-${Date.now()}`,
      name: ruleName.trim(),
      enabled: true,
      field: ruleField,
      contains: ruleContains.trim(),
      actionType: ruleAction,
      actionValue:
        ruleAction === "apply_tag" || ruleAction === "move_folder"
          ? ruleActionVal
          : undefined,
      schedule,
    };
    ctx.saveSieveRules([...sieveRules, nextRule]);
    setRuleName("");
    setRuleContains("");
    setScheduleEnabled(false);
    setRuleError("");
  };

  const sieveDisabled = Boolean(
    ctx.effectivePolicy && !ctx.effectivePolicy.sieve_enabled,
  );

  return (
    <div className="space-y-5">
      {sieveDisabled && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 font-medium"
        >
          Sieve filtering is disabled for your mailbox by your
          administrator&apos;s Class of Service policy.
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">
            Scheduled Sieve Mail Filters ({sieveRules.length})
          </h2>
          <p className="text-xs text-slate-500">
            Automate labeling, moving, starring, and vacation routing using time
            windows.
          </p>
        </div>
        <button
          type="button"
          onClick={ctx.runSieveRulesNow}
          disabled={sieveDisabled}
          className="min-h-9.5 px-3.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Play className="w-3.5 h-3.5" />
          <span>Run Filters on Inbox</span>
        </button>
      </div>

      <form
        onSubmit={handleCreateRule}
        noValidate
        className={`p-4 sm:p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-3 ${
          sieveDisabled ? "opacity-60 pointer-events-none" : ""
        }`}
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            placeholder="Rule name..."
            className={`${INPUT_CLS} sm:col-span-4`}
          />
          <select
            aria-label="Condition field"
            value={ruleField}
            onChange={(e) => setRuleField(e.target.value as SieveField)}
            className={`${INPUT_CLS} sm:col-span-2`}
          >
            <option value="subject">Subject</option>
            <option value="sender">Sender</option>
            <option value="body">Body</option>
          </select>
          <input
            type="text"
            value={ruleContains}
            onChange={(e) => setRuleContains(e.target.value)}
            placeholder="Contains keyword..."
            className={`${INPUT_CLS} sm:col-span-3`}
          />
          <select
            aria-label="Action type"
            value={ruleAction}
            onChange={(e) => {
              const next = e.target.value as SieveActionType;
              setRuleAction(next);
              if (next === "move_folder") setRuleActionVal("archive");
            }}
            className={`${INPUT_CLS} sm:col-span-3`}
          >
            <option value="apply_tag">Apply Label</option>
            <option value="move_folder">Move to Folder</option>
            <option value="star">Star Message</option>
            <option value="mark_read">Mark Read</option>
          </select>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                data-testid="sieve-schedule-toggle"
                checked={scheduleEnabled}
                onChange={(e) => setScheduleEnabled(e.target.checked)}
                className="w-4 h-4 accent-blue-600"
              />
              <Clock className="w-3.5 h-3.5 text-blue-600" />
              <span>Enable Schedule Window (Work Hours / Vacation)</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                data-testid="sieve-preset-work"
                onClick={() => applyPreset("work")}
                className="px-2.5 py-1 text-[11px] rounded-lg border bg-white dark:bg-slate-950"
              >
                Work Hours
              </button>
              <button
                type="button"
                onClick={() => applyPreset("after")}
                className="px-2.5 py-1 text-[11px] rounded-lg border bg-white dark:bg-slate-950"
              >
                After Hours
              </button>
              <button
                type="button"
                onClick={() => applyPreset("vacation")}
                className="px-2.5 py-1 text-[11px] rounded-lg border bg-white dark:bg-slate-950"
              >
                Vacation Range
              </button>
            </div>
          </div>

          {scheduleEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <input
                type="time"
                aria-label="Start time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={INPUT_CLS}
              />
              <input
                type="time"
                aria-label="End time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={INPUT_CLS}
              />
              <div className="flex flex-wrap gap-1 items-center">
                {DAY_LABELS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() =>
                      setDaysOfWeek((prev) =>
                        prev.includes(d.id)
                          ? prev.filter((x) => x !== d.id)
                          : [...prev, d.id],
                      )
                    }
                    className={`px-2 py-1 rounded text-[11px] font-medium ${
                      daysOfWeek.includes(d.id)
                        ? "bg-blue-600 text-white"
                        : "bg-white dark:bg-slate-950 border"
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {ruleError && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {ruleError}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="min-h-9.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
          >
            Add Sieve Rule
          </button>
        </div>
      </form>

      <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {sieveRules.map((rule) => (
          <div
            key={rule.id}
            className="px-4 py-3 flex items-center justify-between gap-3 bg-white dark:bg-slate-950 text-xs"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-sm truncate">{rule.name}</p>
              <p className="text-slate-500">
                If <span className="font-mono">{rule.field}</span> contains{" "}
                <strong className="text-slate-700 dark:text-slate-300">
                  “{rule.contains}”
                </strong>{" "}
                → {rule.actionType}
                {rule.schedule?.enabled && (
                  <span className="ml-2 text-blue-600 dark:text-blue-400 font-medium">
                    ({formatSieveScheduleLabel(rule.schedule)})
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="checkbox"
                checked={rule.enabled}
                onChange={() =>
                  ctx.saveSieveRules(
                    sieveRules.map((r) =>
                      r.id === rule.id ? { ...r, enabled: !r.enabled } : r,
                    ),
                  )
                }
                aria-label={`Toggle ${rule.name}`}
                className="w-4 h-4 accent-blue-600"
              />
              <button
                type="button"
                onClick={() =>
                  ctx.saveSieveRules(sieveRules.filter((r) => r.id !== rule.id))
                }
                aria-label={`Delete ${rule.name}`}
                className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

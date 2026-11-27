import React from "react";

export type BadgeTone = "ok" | "warn" | "error" | "info";

interface StatusBadgeProps {
  readonly label: string;
  readonly tone?: BadgeTone;
}

const BADGE_CLS: Record<BadgeTone, string> = {
  ok: "border-status-success/35 bg-status-success/12 text-status-success",
  warn: "border-status-warning/35 bg-status-warning/12 text-status-warning",
  error: "border-status-danger/35 bg-status-danger/12 text-status-danger",
  info: "border-status-info/35 bg-status-info/12 text-status-info",
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  tone = "info",
}) => (
  <span
    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${BADGE_CLS[tone]}`}
  >
    {label}
  </span>
);

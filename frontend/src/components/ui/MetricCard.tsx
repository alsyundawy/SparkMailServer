import React from "react";

interface MetricCardProps {
  readonly label: string;
  readonly value: string | number;
  readonly hint?: string;
  readonly tone?: "default" | "success" | "warning" | "danger";
}

const TONE_CLS: Record<NonNullable<MetricCardProps["tone"]>, string> = {
  default: "text-text-primary",
  success: "text-status-success",
  warning: "text-status-warning",
  danger: "text-status-danger",
};

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  hint,
  tone = "default",
}) => (
  <div className="rounded-xl border border-border-subtle bg-bg-card p-4 transition-colors hover:border-accent-primary/40">
    <p className="text-xs font-medium uppercase tracking-wide text-text-muted">
      {label}
    </p>
    <p
      className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${TONE_CLS[tone]}`}
    >
      {value}
    </p>
    {hint ? (
      <p className="mt-1 text-xs text-text-secondary truncate">{hint}</p>
    ) : null}
  </div>
);

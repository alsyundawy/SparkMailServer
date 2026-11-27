import React from "react";

interface InfoBoxProps {
  readonly title: string;
  readonly value: string | number;
  readonly subtitle?: string;
  readonly icon: React.ReactNode;
  readonly tone?: "blue" | "emerald" | "amber" | "red";
  readonly progressPercent?: number;
  readonly deltaLabel?: string;
  readonly onClick?: () => void;
  readonly footerLeft?: string;
  readonly footerRight?: string;
}

const TONE_ICON_BG: Record<NonNullable<InfoBoxProps["tone"]>, string> = {
  blue: "bg-accent-primary/12 text-accent-primary border-accent-primary/25",
  emerald: "bg-status-success/12 text-status-success border-status-success/25",
  amber: "bg-status-warning/12 text-status-warning border-status-warning/25",
  red: "bg-status-danger/12 text-status-danger border-status-danger/25",
};

const TONE_BAR_COLOR: Record<NonNullable<InfoBoxProps["tone"]>, string> = {
  blue: "bg-accent-primary",
  emerald: "bg-status-success",
  amber: "bg-status-warning",
  red: "bg-status-danger",
};

export const InfoBox: React.FC<InfoBoxProps> = ({
  title,
  value,
  subtitle,
  icon,
  tone = "blue",
  progressPercent,
  deltaLabel,
  onClick,
  footerLeft,
  footerRight,
}) => {
  const clampedPct =
    typeof progressPercent === "number"
      ? Math.max(0, Math.min(100, progressPercent))
      : null;

  const content = (
    <div className="flex h-full flex-col justify-between gap-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-text-secondary truncate">
              {title}
            </span>
            {deltaLabel && (
              <span className="rounded bg-bg-elevated px-1.5 py-0.5 font-mono text-[10px] font-semibold text-text-secondary border border-border-subtle">
                {deltaLabel}
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="whitespace-nowrap text-xl xl:text-2xl font-bold font-mono tabular-nums text-text-primary">
              {value}
            </span>
            {subtitle && (
              <span className="text-xs font-mono tabular-nums text-text-secondary truncate">
                {subtitle}
              </span>
            )}
          </div>
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${TONE_ICON_BG[tone]}`}
        >
          {icon}
        </div>
      </div>

      {clampedPct !== null && (
        <div className="w-full h-1.5 rounded-full bg-bg-elevated overflow-hidden border border-border-subtle/50">
          <div
            className={`h-full rounded-full transition-all duration-300 ${TONE_BAR_COLOR[tone]}`}
            style={{ width: `${clampedPct}%` }}
          />
        </div>
      )}

      {(footerLeft || footerRight) && (
        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-text-secondary border-t border-border-subtle/60 pt-2">
          <span className="truncate">{footerLeft}</span>
          <span className="truncate shrink-0">{footerRight}</span>
        </div>
      )}
    </div>
  );

  const baseClass =
    "rounded-xl border border-border-subtle bg-bg-card p-4 shadow-xs transition-colors";
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${baseClass} text-left w-full hover:border-accent-primary/50`}
      >
        {content}
      </button>
    );
  }
  return <div className={baseClass}>{content}</div>;
};

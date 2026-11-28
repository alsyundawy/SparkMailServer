import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

interface PanelCardProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly icon?: React.ReactNode;
  readonly badge?: React.ReactNode;
  readonly actions?: React.ReactNode;
  readonly collapsible?: boolean;
  readonly defaultCollapsed?: boolean;
  readonly accentTop?: "blue" | "emerald" | "amber" | "red" | "none";
  readonly className?: string;
  readonly children: React.ReactNode;
}

const ACCENT_TOP_CLASSES: Record<
  NonNullable<PanelCardProps["accentTop"]>,
  string
> = {
  none: "",
  blue: "border-t-2 border-t-accent-primary",
  emerald: "border-t-2 border-t-status-success",
  amber: "border-t-2 border-t-status-warning",
  red: "border-t-2 border-t-status-danger",
};

export const PanelCard: React.FC<PanelCardProps> = ({
  title,
  subtitle,
  icon,
  badge,
  actions,
  collapsible = false,
  defaultCollapsed = false,
  accentTop = "none",
  className = "",
  children,
}) => {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  return (
    <section
      className={`rounded-xl border border-border-subtle bg-bg-card shadow-xs ${ACCENT_TOP_CLASSES[accentTop]} ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {icon && <div className="shrink-0">{icon}</div>}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-text-primary wrap-break-word">
                {title}
              </h2>
              {badge}
            </div>
            {subtitle && (
              <p className="text-[11px] text-text-secondary wrap-break-word">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          {actions}
          {collapsible && (
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? `Expand ${title}` : `Collapse ${title}`}
              className="rounded-lg border border-border-subtle bg-bg-elevated p-1 text-text-secondary hover:text-text-primary transition-colors"
            >
              {collapsed ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      </div>
      {!collapsed && <div className="p-4 sm:p-5">{children}</div>}
    </section>
  );
};

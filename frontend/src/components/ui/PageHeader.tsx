import React from "react";

interface PageHeaderProps {
  readonly title: string;
  readonly subtitle: string;
  readonly actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  actions,
}) => (
  <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0 flex-1">
      <h1 className="text-lg font-semibold leading-snug text-text-primary sm:text-xl wrap-break-word">
        {title}
      </h1>
      <p className="mt-0.5 text-xs text-text-secondary wrap-break-word">
        {subtitle}
      </p>
    </div>
    {actions ? (
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {actions}
      </div>
    ) : null}
  </div>
);

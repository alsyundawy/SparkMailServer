import React from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ImpersonationBannerProps {
  readonly impersonatedEmail: string | null;
  readonly onExit: () => void;
}

export const ImpersonationBanner: React.FC<ImpersonationBannerProps> = ({
  impersonatedEmail,
  onExit,
}) => {
  const { t } = useTranslation();
  if (!impersonatedEmail) {
    return null;
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-status-warning/40 bg-status-warning/15 px-4 py-2 text-xs text-text-primary"
    >
      <div className="flex items-center gap-2 min-w-0">
        <AlertTriangle
          className="h-4 w-4 shrink-0 text-status-warning"
          aria-hidden="true"
        />
        <span className="font-medium wrap-break-word">
          {t("auth.impersonation_banner", { username: impersonatedEmail })}
        </span>
      </div>
      <button
        type="button"
        onClick={onExit}
        className="inline-flex items-center gap-1.5 rounded-lg border border-status-warning/40 bg-bg-card px-2.5 py-1.5 text-[11px] font-semibold text-text-primary hover:bg-bg-elevated shrink-0"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        {t("auth.exit_impersonation")}
      </button>
    </div>
  );
};

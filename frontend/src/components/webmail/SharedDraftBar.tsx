import React from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, FileEdit } from "lucide-react";

interface SharedDraftBarProps {
  readonly version: number;
  readonly reviewStatus: "draft" | "pending_review" | "approved";
  readonly onRequestReview?: () => void;
}

export const SharedDraftBar: React.FC<SharedDraftBarProps> = ({
  version,
  reviewStatus,
  onRequestReview,
}) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-info/35 bg-status-info/12 px-3 py-2 text-xs text-status-info">
      <span className="inline-flex items-center gap-1.5 font-medium">
        {reviewStatus === "approved" ? (
          <CheckCircle2
            className="h-3.5 w-3.5 text-status-success"
            aria-hidden="true"
          />
        ) : (
          <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {t("webmail.shared_draft_status")} · v{version} ({reviewStatus})
      </span>
      {onRequestReview && reviewStatus === "draft" ? (
        <button
          type="button"
          onClick={onRequestReview}
          className="rounded border border-status-info/40 px-2 py-0.5 text-[11px] hover:bg-status-info/20"
        >
          Request Peer Review
        </button>
      ) : null}
    </div>
  );
};

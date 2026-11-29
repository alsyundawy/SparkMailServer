import { useMemo } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { sanitizeEmailHtml } from "../../lib/sanitize";

interface SafeHtmlContentProps {
  readonly html: string;
  readonly allowRemoteImages?: boolean;
  readonly onAllowRemoteImages?: () => void;
  readonly className?: string;
}

/**
 * Renders sanitized email HTML using DOMPurify (`sanitizeEmailHtml`) and blocks
 * external tracking images until explicitly permitted by the user.
 */
export function SafeHtmlContent({
  html,
  allowRemoteImages = false,
  onAllowRemoteImages,
  className = "",
}: SafeHtmlContentProps) {
  const { t } = useTranslation();

  const sanitized = useMemo(
    () => sanitizeEmailHtml(html, { allowRemoteImages }),
    [html, allowRemoteImages],
  );

  return (
    <div className="space-y-3">
      {sanitized.blockedRemoteImages > 0 && !allowRemoteImages && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            {t("webmail.remote_images_blocked", {
              count: sanitized.blockedRemoteImages,
              defaultValue: `${sanitized.blockedRemoteImages} remote tracking image(s) blocked for privacy.`,
            })}
          </span>
          {onAllowRemoteImages && (
            <button
              type="button"
              onClick={onAllowRemoteImages}
              className="px-3 py-1 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors whitespace-nowrap"
            >
              {t("webmail.load_remote_images", {
                defaultValue: "Load Remote Images",
              })}
            </button>
          )}
        </div>
      )}

      {allowRemoteImages && sanitized.blockedRemoteImages === 0 && (
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>
            {t("webmail.remote_images_loaded", {
              defaultValue: "External images enabled for this message.",
            })}
          </span>
        </div>
      )}

      <div
        className={`prose prose-sm dark:prose-invert max-w-none wrap-break-word [&_a]:text-blue-600 dark:[&_a]:text-blue-400 [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-slate-300 [&_blockquote]:pl-3 [&_blockquote]:italic [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 ${className}`}
        dangerouslySetInnerHTML={{ __html: sanitized.html }}
      />
    </div>
  );
}

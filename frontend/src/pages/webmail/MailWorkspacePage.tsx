import React from "react";
import { useTranslation } from "react-i18next";
import { Edit3, Inbox, RefreshCw, Users } from "lucide-react";
import { useWebmail } from "../../webmail/WebmailContext";
import { MailView } from "../../webmail/components/MailView";

interface MailWorkspacePageProps {
  readonly isSharedInbox?: boolean;
  readonly apiEnabled?: boolean;
  readonly onSelectTab?: (tabId: string) => void;
}

const SEG_BTN_BASE =
  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all whitespace-nowrap min-h-[28px]";
const SEG_BTN_ACTIVE = `${SEG_BTN_BASE} bg-white dark:bg-slate-950 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700`;
const SEG_BTN_IDLE = `${SEG_BTN_BASE} text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white`;

export const MailWorkspacePage: React.FC<MailWorkspacePageProps> = ({
  isSharedInbox = false,
  onSelectTab,
}) => {
  const { t } = useTranslation();
  const { isSyncing, triggerManualSync, openCompose } = useWebmail();

  const title = isSharedInbox
    ? t("nav.shared_inbox", { defaultValue: "Shared Inbox" })
    : t("nav.webmail", { defaultValue: "Webmail" });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h1>
          <div
            role="group"
            aria-label={t("nav.webmail", { defaultValue: "Webmail Workspace" })}
            className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-0.5"
          >
            <button
              type="button"
              onClick={() => onSelectTab?.("webmail")}
              aria-pressed={!isSharedInbox}
              className={isSharedInbox ? SEG_BTN_IDLE : SEG_BTN_ACTIVE}
            >
              <Inbox className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {t("webmail.personal_mail", { defaultValue: "Mailbox" })}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSelectTab?.("shared-inbox")}
              aria-pressed={isSharedInbox}
              className={isSharedInbox ? SEG_BTN_ACTIVE : SEG_BTN_IDLE}
            >
              <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {t("nav.shared_inbox", { defaultValue: "Shared Inbox" })}
              </span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => openCompose({ mode: "new" })}
            className="lg:hidden min-h-[34px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t("webmail.compose", { defaultValue: "Compose" })}</span>
          </button>
          <button
            type="button"
            onClick={triggerManualSync}
            disabled={isSyncing}
            className="min-h-[34px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{t("webmail.sync_now", { defaultValue: "Sync" })}</span>
          </button>
        </div>
      </div>

      <MailView />
    </div>
  );
};

export default MailWorkspacePage;

import React from "react";
import { useTranslation } from "react-i18next";
import { Edit3, RefreshCw } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { useWebmail } from "../../webmail/WebmailContext";
import { MailView } from "../../webmail/components/MailView";

interface MailWorkspacePageProps {
  readonly isSharedInbox?: boolean;
  readonly apiEnabled?: boolean;
}

export const MailWorkspacePage: React.FC<MailWorkspacePageProps> = ({
  isSharedInbox = false,
}) => {
  const { t } = useTranslation();
  const { isSyncing, triggerManualSync, openCompose } = useWebmail();

  const title = isSharedInbox
    ? t("nav.shared_inbox", { defaultValue: "Shared Inbox" })
    : t("nav.webmail", { defaultValue: "Webmail" });

  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        subtitle={
          isSharedInbox
            ? t("webmail.shared_inbox_subtitle", {
                defaultValue:
                  "Collaborative mailbox threads with private internal notes and S/MIME verification.",
              })
            : t("webmail.subtitle", {
                defaultValue:
                  "Unified mailbox with 3-pane preview, scheduled Sieve filters, MDN receipts, and offline queue.",
              })
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => openCompose({ mode: "new" })}
              className="lg:hidden min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{t("webmail.compose", { defaultValue: "Compose" })}</span>
            </button>
            <button
              type="button"
              onClick={triggerManualSync}
              disabled={isSyncing}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`}
              />
              <span>{t("webmail.sync_now", { defaultValue: "Sync" })}</span>
            </button>
          </div>
        }
      />

      <MailView />
    </div>
  );
};

export default MailWorkspacePage;

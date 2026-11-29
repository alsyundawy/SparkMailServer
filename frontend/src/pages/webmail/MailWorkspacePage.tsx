import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  Edit3,
  Inbox,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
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
  const {
    isSyncing,
    triggerManualSync,
    openCompose,
    quarantineItems,
    releaseQuarantineItem,
  } = useWebmail();
  const [showQuarantine, setShowQuarantine] = useState(false);
  const [busyQid, setBusyQid] = useState<string | null>(null);

  const title = isSharedInbox
    ? t("nav.shared_inbox", { defaultValue: "Shared Inbox" })
    : t("nav.webmail", { defaultValue: "Webmail" });

  const handleQuarantineAction = async (
    qid: string,
    action: "release" | "delete",
  ) => {
    setBusyQid(qid);
    try {
      await releaseQuarantineItem(qid, action);
    } finally {
      setBusyQid(null);
    }
  };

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
            className="lg:hidden min-h-8.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t("webmail.compose", { defaultValue: "Compose" })}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowQuarantine((prev) => !prev)}
            data-testid="webmail-quarantine-btn"
            className={`min-h-8.5 px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              quarantineItems.length > 0
                ? "border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Quarantine</span>
            {quarantineItems.length > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-mono font-bold text-white">
                {quarantineItems.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={triggerManualSync}
            disabled={isSyncing}
            className="min-h-8.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{t("webmail.sync_now", { defaultValue: "Sync" })}</span>
          </button>
        </div>
      </div>

      {showQuarantine && (
        <div
          data-testid="webmail-quarantine-panel"
          className="rounded-2xl border border-amber-400/40 bg-amber-50/70 dark:bg-amber-950/20 p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>
                SparkMailServer Self-Service Quarantine Queue (Rspamd Held
                Messages)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowQuarantine(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              {t("common.close", { defaultValue: "Close" })}
            </button>
          </div>
          {quarantineItems.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              No messages for your mailbox are currently held in Rspamd
              quarantine.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {quarantineItems.map((item) => (
                <div
                  key={item.qid}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">
                      {item.subject || "(No subject)"}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500 truncate">
                      From: {item.sender} · Score: {item.score.toFixed(1)} ·
                      QID: {item.qid}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyQid === item.qid}
                      onClick={() =>
                        void handleQuarantineAction(item.qid, "release")
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 font-semibold text-white disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Release
                    </button>
                    <button
                      type="button"
                      disabled={busyQid === item.qid}
                      onClick={() =>
                        void handleQuarantineAction(item.qid, "delete")
                      }
                      aria-label={`Delete quarantined ${item.qid}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-800 px-2 py-1 font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <MailView />
    </div>
  );
};

export default MailWorkspacePage;

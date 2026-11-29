import React, { useEffect, useState } from "react";
import { Lock, MessageSquarePlus, Wifi } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useWebSocketPresence } from "../../../hooks/useWebSocketPresence";
import { isLiveBackendExpected } from "../../../lib/api";
import type { SharedCommentItem } from "../../../types";
import { SharedDraftBar } from "../../../components/webmail/SharedDraftBar";
import {
  fetchThreadCommentsViaApi,
  postThreadCommentViaApi,
} from "../../apiAdapter";
import { useOptionalWebmail } from "../../WebmailContext";

interface MailInternalNotesPanelProps {
  readonly threadId: string;
  readonly sharedInboxId?: string;
}

export function MailInternalNotesPanel({
  threadId,
  sharedInboxId,
}: MailInternalNotesPanelProps) {
  const { t } = useTranslation();
  const webmail = useOptionalWebmail();
  const effectiveInboxId = sharedInboxId || "team-inbox";
  const [notesByThread, setNotesByThread] = useState<
    Record<string, SharedCommentItem[]>
  >({});
  const [draftComment, setDraftComment] = useState("");
  const { peers, connected } = useWebSocketPresence(
    effectiveInboxId,
    threadId,
    "viewing",
    isLiveBackendExpected(),
  );

  useEffect(() => {
    let active = true;
    void fetchThreadCommentsViaApi(threadId)
      .then((remote) => {
        if (!active || remote.length === 0) return;
        setNotesByThread((prev) => ({ ...prev, [threadId]: remote }));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [threadId]);

  const notes = notesByThread[threadId] ?? [];

  const handleAddInternalNote = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const clean = draftComment.trim();
    if (!clean) return;
    const optimistic: SharedCommentItem = {
      id: `note-${Date.now()}`,
      author_name: webmail?.state.userProfile.name || "Mailbox User",
      author_email: webmail?.state.userProfile.email || "",
      body: clean,
      mentions: [],
      created_at: new Date().toISOString(),
    };
    setNotesByThread((prev) => ({
      ...prev,
      [threadId]: [...(prev[threadId] ?? notes), optimistic],
    }));
    setDraftComment("");
    void postThreadCommentViaApi({
      threadId,
      sharedInboxId: effectiveInboxId,
      body: clean,
      mentions: [],
    }).catch(() => undefined);
  };

  const showSharedBar = Boolean(sharedInboxId) || notes.length > 0;

  return (
    <section
      data-testid="internal-notes-panel"
      aria-label="Private Internal Notes"
      className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3"
    >
      {showSharedBar && (
        <SharedDraftBar version={2} reviewStatus="pending_review" />
      )}

      <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            {t("webmail.internal_notes_title", {
              defaultValue: "Private Internal Notes (Never Sent via SMTP)",
            })}
          </span>
          <span className="inline-flex items-center gap-2 text-[11px] font-mono text-amber-800 dark:text-amber-300">
            <span>#never-sent-via-smtp</span>
            <span className="inline-flex items-center gap-1">
              <Wifi className="w-3 h-3" />
              {connected ? `${peers.length + 1} online` : "Local collab"}
            </span>
          </span>
        </div>

        <div className="space-y-1.5">
          {notes.length === 0 ? (
            <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
              No private internal notes on this thread yet.
            </p>
          ) : (
            notes.map((n) => (
              <div
                key={n.id}
                className="rounded-lg bg-white/80 dark:bg-slate-900/80 border border-amber-200/70 dark:border-amber-900/50 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {n.author_email || n.author_name}
                  </span>
                  <span className="font-mono">Internal</span>
                </div>
                <p className="text-slate-800 dark:text-slate-200 mt-0.5">
                  {n.body}
                </p>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleAddInternalNote} className="flex gap-2">
          <input
            type="text"
            value={draftComment}
            onChange={(e) => setDraftComment(e.target.value)}
            placeholder="Add internal team note (never sent externally)..."
            aria-label="Add internal team note"
            className="flex-1 min-w-0 min-h-9 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 rounded-lg text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!draftComment.trim()}
            className="min-h-9 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-45 rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>Add Note</span>
          </button>
        </form>
      </div>
    </section>
  );
}

import React, { useState } from "react";
import {
  Archive,
  ArrowLeft,
  CalendarPlus,
  CheckCheck,
  Clock,
  Download,
  Eye,
  FileCode2,
  Flag,
  FolderInput,
  Forward,
  Loader2,
  Mail,
  MailOpen,
  MoreHorizontal,
  Paperclip,
  Printer,
  Reply,
  ReplyAll,
  Send,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { SmimeBadge } from "../../../components/webmail/SmimeBadge";
import type {
  CalendarEvent,
  CannedResponse,
  ComposePrefill,
  CustomFolder,
  MailAttachment,
  MailLayoutMode,
  MailMessage,
  MailTag,
  StoredMailFolder,
} from "../../types";
import { resolveTemplateKind } from "../../utils/templateLogic";
import { getAttachmentTextContent } from "../../utils/attachmentPreview";
import {
  buildEmlContent,
  formatMailTimestamp,
  plainTextToSimpleHtml,
  sanitizeEmailHtml,
  stripHtmlToPlainText,
} from "../../utils/webmailLogic";
import { Avatar } from "../Avatar";
import { SafeHtmlContent } from "../SafeHtmlContent";
import { SimpleHtmlEditor } from "../SimpleHtmlEditor";
import { MailInternalNotesPanel } from "./MailInternalNotesPanel";

interface MailReadingPaneProps {
  readonly selectedMessage: MailMessage | null;
  readonly layoutMode: MailLayoutMode;
  readonly tags: MailTag[];
  readonly customFolders: CustomFolder[];
  readonly cannedResponses: CannedResponse[];
  readonly plainTextMode: boolean;
  readonly blockRemoteImagesDefault: boolean;
  readonly isOnline: boolean;
  readonly onBackToList: () => void;
  readonly onOpenCompose: (prefill: ComposePrefill) => void;
  readonly onToggleRead: (id: string) => void;
  readonly onToggleFlag: (id: string) => void;
  readonly onTogglePlainTextMode: () => void;
  readonly onMoveFolder: (id: string, folder: StoredMailFolder) => void;
  readonly onToggleTag: (id: string, tagId: string) => void;
  readonly onSnoozeMessage: (id: string, label: string) => void;
  readonly onDeleteMessage: (msg: MailMessage) => void;
  readonly onConfirmReadReceipt: (id: string) => void;
  readonly onQuickReply: (id: string, body: string, bodyHtml?: string) => void;
  readonly onSaveEvent: (ev: Omit<CalendarEvent, "id">) => void;
  readonly onPreviewAttachment: (
    att: MailAttachment,
    all: MailAttachment[],
  ) => void;
  readonly onNotify: (msg: string) => void;
}

function triggerAttachmentDownload(att: MailAttachment, subject: string): void {
  const payload = getAttachmentTextContent(att, subject);
  const blob = new Blob([payload], {
    type: att.mimeType || "application/octet-stream",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = att.name || "attachment.dat";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function generateLocalSmartReplies(msg: MailMessage): string[] {
  const first = msg.senderName.split(" ")[0] || "Team";
  return [
    `Hi ${first}, received and acknowledged. We will proceed as planned.`,
    `Thanks ${first}, we are reviewing the details and will confirm shortly.`,
    `Hi ${first}, could we schedule a brief follow-up session tomorrow at 10:00?`,
  ];
}

function extractLocalCalendarEvent(
  msg: MailMessage,
): Omit<CalendarEvent, "id"> {
  return {
    calendarId: "cal-work",
    title:
      msg.subject.replace(/^(?:re|fwd?):\s*/i, "").trim() || "Email Follow-Up",
    date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
    startTime: "10:00",
    endTime: "11:00",
    location: "Online Conference / Meeting Room",
    attendees: [msg.senderEmail],
    reminderMinutes: 15,
    description: `Extracted from email by ${msg.senderName}`,
  };
}

export function MailReadingPane(props: MailReadingPaneProps) {
  const { t } = useTranslation();
  const { selectedMessage } = props;
  const [openMenu, setOpenMenu] = useState<
    "tags" | "move" | "snooze" | "more" | null
  >(null);
  const [allowedImageIds, setAllowedImageIds] = useState<string[]>([]);
  const [showRawSource, setShowRawSource] = useState(false);
  const [quickReplyText, setQuickReplyText] = useState("");
  const [quickReplyHtml, setQuickReplyHtml] = useState("");
  const [smartRepliesMap, setSmartRepliesMap] = useState<
    Record<string, string[]>
  >({});
  const [smartReplyLoading, setSmartReplyLoading] = useState(false);
  const [parsedEventMap, setParsedEventMap] = useState<
    Record<string, Omit<CalendarEvent, "id">>
  >({});

  if (!selectedMessage) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
        <MailOpen className="w-10 h-10 text-slate-300 dark:text-slate-700 mb-3" />
        <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
          Message Preview
        </p>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
          Select a message from the list to inspect its headers, sanitized body,
          attachments, and internal team notes.
        </p>
      </div>
    );
  }

  const allowRemoteImages =
    !props.blockRemoteImagesDefault ||
    allowedImageIds.includes(selectedMessage.id);

  const handleSmartReply = () => {
    setSmartReplyLoading(true);
    window.setTimeout(() => {
      setSmartRepliesMap((prev) => ({
        ...prev,
        [selectedMessage.id]: generateLocalSmartReplies(selectedMessage),
      }));
      setSmartReplyLoading(false);
    }, 150);
  };

  const handleParseToCalendar = () => {
    const parsed = extractLocalCalendarEvent(selectedMessage);
    setParsedEventMap((prev) => ({
      ...prev,
      [selectedMessage.id]: parsed,
    }));
    props.onSaveEvent(parsed);
  };

  const handleDownloadEml = () => {
    const content = buildEmlContent(selectedMessage);
    const blob = new Blob([content], { type: "message/rfc822;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "message.eml";
    a.click();
    URL.revokeObjectURL(url);
    props.onNotify("Exported RFC-822 .eml file.");
    setOpenMenu(null);
  };

  const handleQuickReplySubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const safeHtml = sanitizeEmailHtml(quickReplyHtml);
    const plain = quickReplyText.trim() || stripHtmlToPlainText(safeHtml);
    if (!plain) return;
    props.onQuickReply(selectedMessage.id, plain, safeHtml || undefined);
    setQuickReplyText("");
    setQuickReplyHtml("");
  };

  const replyTemplates = props.cannedResponses.filter(
    (tpl) => resolveTemplateKind(tpl) === "reply",
  );
  const smartReplies = smartRepliesMap[selectedMessage.id] ?? [];
  const parsedCalendarEvent = parsedEventMap[selectedMessage.id];

  return (
    <>
      <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={props.onBackToList}
            aria-label="Back to message list"
            className={`${
              props.layoutMode === "list" ? "flex" : "md:hidden flex"
            } min-h-10 min-w-10 -ml-1.5 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800`}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() =>
              props.onOpenCompose({
                mode: "reply",
                to: selectedMessage.senderEmail,
                subject: selectedMessage.subject.startsWith("Re:")
                  ? selectedMessage.subject
                  : `Re: ${selectedMessage.subject}`,
                originalMessageId: selectedMessage.id,
              })
            }
            className="min-h-9.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl inline-flex items-center gap-1.5"
          >
            <Reply className="w-4 h-4" />
            <span>{t("webmail.reply", { defaultValue: "Reply" })}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              props.onOpenCompose({
                mode: "replyAll",
                to: selectedMessage.senderEmail,
                cc: selectedMessage.cc?.join(", "),
                subject: `Re: ${selectedMessage.subject}`,
                originalMessageId: selectedMessage.id,
              })
            }
            className="hidden sm:inline-flex min-h-9.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl items-center gap-1.5"
          >
            <ReplyAll className="w-4 h-4" />
            <span>Reply All</span>
          </button>

          <button
            type="button"
            onClick={() =>
              props.onOpenCompose({
                mode: "forward",
                subject: `Fwd: ${selectedMessage.subject}`,
                body: `\n\n--- Forwarded Message ---\n${selectedMessage.body}`,
                attachments: selectedMessage.attachments,
              })
            }
            className="hidden sm:inline-flex min-h-9.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl items-center gap-1.5"
          >
            <Forward className="w-4 h-4" />
            <span>Forward</span>
          </button>

          <button
            type="button"
            data-testid="parse-to-calendar-btn"
            onClick={handleParseToCalendar}
            className="min-h-9.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-xl inline-flex items-center gap-1.5"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            <span>Parse to Calendar</span>
          </button>
        </div>

        <div className="flex items-center gap-0.5 relative">
          <button
            type="button"
            onClick={() => props.onToggleRead(selectedMessage.id)}
            aria-label={selectedMessage.isRead ? "Mark unread" : "Mark read"}
            className="min-h-9.5 min-w-9 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {selectedMessage.isRead ? (
              <Mail className="w-4 h-4" />
            ) : (
              <MailOpen className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              setOpenMenu((m) => (m === "snooze" ? null : "snooze"))
            }
            aria-label="Snooze message"
            className="min-h-9.5 min-w-9 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Clock className="w-4 h-4" />
          </button>
          {openMenu === "snooze" && (
            <div className="absolute right-0 top-11 z-30 w-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-1.5 space-y-0.5">
              {["Tomorrow 08:00", "Weekend 09:00", "Next Monday 08:30"].map(
                (label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      props.onSnoozeMessage(selectedMessage.id, label);
                      setOpenMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {label}
                  </button>
                ),
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === "move" ? null : "move"))}
            aria-label="Move to folder"
            className="min-h-9.5 min-w-9 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <FolderInput className="w-4 h-4" />
          </button>
          {openMenu === "move" && (
            <div className="absolute right-0 top-11 z-30 w-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-1.5 space-y-0.5">
              {(
                [
                  { id: "inbox", label: "Inbox" },
                  { id: "archive", label: "Archive" },
                  { id: "spam", label: "Spam" },
                  { id: "trash", label: "Trash" },
                  ...props.customFolders.map((cf) => ({
                    id: cf.id,
                    label: cf.name,
                  })),
                ] as Array<{ id: StoredMailFolder; label: string }>
              ).map((dest) => (
                <button
                  key={dest.id}
                  type="button"
                  onClick={() => {
                    props.onMoveFolder(selectedMessage.id, dest.id);
                    setOpenMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {dest.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === "tags" ? null : "tags"))}
            aria-label="Manage labels"
            className="min-h-9.5 min-w-9 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Tag className="w-4 h-4" />
          </button>
          {openMenu === "tags" && (
            <div className="absolute right-0 top-11 z-30 w-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-1.5 space-y-0.5">
              {props.tags.map((tag) => (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => props.onToggleTag(selectedMessage.id, tag.id)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <span>{tag.name}</span>
                  {selectedMessage.tagIds.includes(tag.id) && (
                    <span className="font-semibold text-blue-600 dark:text-blue-400">
                      Active
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => props.onToggleFlag(selectedMessage.id)}
            aria-label="Toggle follow-up flag"
            className={`min-h-9.5 min-w-9 flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 ${
              selectedMessage.isFlagged
                ? "text-red-600 dark:text-red-400"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            <Flag className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => props.onMoveFolder(selectedMessage.id, "archive")}
            aria-label="Archive"
            className="min-h-9.5 min-w-9 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Archive className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => props.onDeleteMessage(selectedMessage)}
            aria-label="Delete"
            className="min-h-9.5 min-w-9 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === "more" ? null : "more"))}
            aria-label="More message actions"
            className="min-h-9.5 min-w-9 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {openMenu === "more" && (
            <div className="absolute right-0 top-11 z-30 w-52 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-1.5 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setShowRawSource(true);
                  setOpenMenu(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>View RFC-822 Source</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadEml}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .eml</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  window.print?.();
                  setOpenMenu(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Message</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
        <div className="max-w-3xl space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                {selectedMessage.subject}
              </h2>
              <SmimeBadge
                status={
                  selectedMessage.smimeStatus ??
                  (selectedMessage.signedPgp ? "trusted" : "none")
                }
              />
            </div>

            {selectedMessage.readReceiptRequested && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {selectedMessage.readReceiptStatus === "confirmed" ? (
                  <span
                    data-testid="reader-mdn-status"
                    className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    MDN Confirmed (Read Receipt Sent)
                  </span>
                ) : (
                  <div className="inline-flex items-center gap-2 text-blue-700 dark:text-blue-400">
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Read Receipt Requested (MDN)</span>
                    <button
                      type="button"
                      data-testid="confirm-read-receipt-btn"
                      onClick={() =>
                        props.onConfirmReadReceipt(selectedMessage.id)
                      }
                      className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-600 text-white"
                    >
                      Confirm Read Receipt
                    </button>
                  </div>
                )}
              </div>
            )}

            {parsedCalendarEvent && (
              <div
                data-testid="parsed-calendar-event-card"
                className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-xs flex items-center justify-between gap-2"
              >
                <span>
                  Saved to Calendar:{" "}
                  <strong>{parsedCalendarEvent.title}</strong> (
                  {parsedCalendarEvent.date} {parsedCalendarEvent.startTime})
                </span>
              </div>
            )}
          </div>

          <div className="flex items-start justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar name={selectedMessage.senderName} size="md" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {selectedMessage.senderName}{" "}
                  <span className="font-normal text-slate-500">
                    &lt;{selectedMessage.senderEmail}&gt;
                  </span>
                </p>
                <p className="text-xs text-slate-500 truncate">
                  To: {selectedMessage.recipients.join(", ")}
                </p>
              </div>
            </div>
            <time className="text-xs font-mono text-slate-500 shrink-0">
              {formatMailTimestamp(selectedMessage.timestamp)}
            </time>
          </div>

          {props.plainTextMode ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Plain Text Mode Active</span>
                <button
                  type="button"
                  onClick={props.onTogglePlainTextMode}
                  className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                >
                  Switch to HTML View
                </button>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm whitespace-pre-wrap">
                {stripHtmlToPlainText(
                  selectedMessage.bodyHtml || selectedMessage.body,
                )}
              </div>
            </div>
          ) : (
            <SafeHtmlContent
              html={
                selectedMessage.bodyHtml ||
                plainTextToSimpleHtml(selectedMessage.body)
              }
              allowRemoteImages={allowRemoteImages}
              onAllowRemoteImages={() =>
                setAllowedImageIds((prev) => [...prev, selectedMessage.id])
              }
              className="text-[15px] leading-relaxed text-slate-800 dark:text-slate-200"
            />
          )}

          {selectedMessage.attachments.length > 0 && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <h3 className="text-xs font-semibold text-slate-500">
                Attachments ({selectedMessage.attachments.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {selectedMessage.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="min-h-12.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Paperclip className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">
                          {att.name}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {att.sizeLabel}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid={`preview-att-${att.id}`}
                        aria-label={`Preview ${att.name}`}
                        onClick={() =>
                          props.onPreviewAttachment(
                            att,
                            selectedMessage.attachments,
                          )
                        }
                        className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Download ${att.name}`}
                        onClick={() => {
                          triggerAttachmentDownload(
                            att,
                            selectedMessage.subject,
                          );
                          props.onNotify(
                            `Downloaded "${att.name}" (${att.sizeLabel}).`,
                          );
                        }}
                        className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedMessage.replies && selectedMessage.replies.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-500">
                Replies ({selectedMessage.replies.length})
              </h3>
              {selectedMessage.replies.map((rep) => (
                <div
                  key={rep.id}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">{rep.senderName}</span>
                    <span className="font-mono text-slate-500">
                      {formatMailTimestamp(rep.timestamp)}
                    </span>
                  </div>
                  <SafeHtmlContent
                    html={rep.bodyHtml || plainTextToSimpleHtml(rep.body)}
                    allowRemoteImages={false}
                    className="text-sm text-slate-700 dark:text-slate-300"
                  />
                </div>
              ))}
            </div>
          )}

          <MailInternalNotesPanel threadId={selectedMessage.id} />

          <div
            data-testid="smart-reply-section"
            className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Smart Reply (1-Click Contextual Suggestions)
              </span>
              <button
                type="button"
                data-testid="generate-smart-replies-btn"
                disabled={smartReplyLoading}
                onClick={handleSmartReply}
                className="min-h-8.5 px-3 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 border border-blue-200 rounded-xl inline-flex items-center gap-1.5"
              >
                {smartReplyLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Suggest 3 Replies</span>
              </button>
            </div>
            {smartReplies.length > 0 && (
              <div
                data-testid="smart-reply-options-list"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              >
                {smartReplies.map((option, idx) => (
                  <button
                    key={option}
                    type="button"
                    data-testid={`smart-reply-option-${idx}`}
                    onClick={() =>
                      props.onQuickReply(
                        selectedMessage.id,
                        option,
                        plainTextToSimpleHtml(option),
                      )
                    }
                    className="p-2.5 text-left text-xs rounded-xl border border-blue-200 bg-blue-50/40 hover:bg-blue-100/70 dark:bg-blue-950/30 dark:border-blue-800 flex flex-col justify-between gap-1.5"
                  >
                    <span>{option}</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                      <Send className="w-2.5 h-2.5" />
                      Send in 1-Click
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleQuickReplySubmit}
            className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="quick-reply-box"
                className="text-xs font-semibold text-slate-600 dark:text-slate-400"
              >
                Quick Reply to {selectedMessage.senderName}
              </label>
              {replyTemplates.length > 0 && (
                <select
                  aria-label="Insert reply template"
                  data-testid="quick-reply-template-select"
                  defaultValue=""
                  onChange={(e) => {
                    const tpl = replyTemplates.find(
                      (c) => c.id === e.target.value,
                    );
                    if (tpl) {
                      setQuickReplyText(tpl.body);
                      setQuickReplyHtml(plainTextToSimpleHtml(tpl.body));
                    }
                    e.target.value = "";
                  }}
                  className="min-h-8 max-w-60 px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="" disabled>
                    Insert Reply Template ({replyTemplates.length})...
                  </option>
                  {replyTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <SimpleHtmlEditor
              id="quick-reply-box"
              ariaLabel={`Quick reply to ${selectedMessage.senderName}`}
              valueHtml={quickReplyHtml}
              compact
              assistantMode="reply"
              onChange={(nextHtml, nextPlain) => {
                setQuickReplyHtml(nextHtml);
                setQuickReplyText(nextPlain);
              }}
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!quickReplyText.trim()}
                className="min-h-10.5 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-45 rounded-xl flex items-center gap-2"
              >
                <Send className="w-4 h-4" />
                <span>{props.isOnline ? "Send Reply" : "Queue Reply"}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {showRawSource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">
                RFC-822 Raw Message Source
              </h3>
              <button
                type="button"
                onClick={() => setShowRawSource(false)}
                className="text-xs px-2.5 py-1 rounded-lg border"
              >
                Close
              </button>
            </div>
            <pre className="p-4 overflow-auto text-xs font-mono whitespace-pre-wrap text-slate-700 dark:text-slate-300">
              {buildEmlContent(selectedMessage)}
            </pre>
          </div>
        </div>
      )}
    </>
  );
}

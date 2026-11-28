import React, { useRef, useState } from "react";
import {
  Archive,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudOff,
  Flag,
  GripVertical,
  Mail,
  MailOpen,
  Paperclip,
  Star,
  Trash2,
} from "lucide-react";
import type {
  MailAccount,
  MailDensity,
  MailMessage,
  MailTag,
} from "../../types";
import { formatMailTimestamp } from "../../utils/webmailLogic";
import { Avatar } from "../Avatar";

interface SwipeableMailRowProps {
  readonly message: MailMessage;
  readonly accountBadge?: MailAccount;
  readonly isSelected: boolean;
  readonly isChecked: boolean;
  readonly isDragging: boolean;
  readonly density: MailDensity;
  readonly tags: MailTag[];
  readonly threadCount?: number;
  readonly threadHasUnread?: boolean;
  readonly threadParticipants?: string[];
  readonly isThreadExpanded?: boolean;
  readonly isThreadChild?: boolean;
  readonly threadKey?: string;
  readonly onToggleThreadExpand?: () => void;
  readonly onToggleCheck: () => void;
  readonly onSelect: () => void;
  readonly onToggleStar: () => void;
  readonly onToggleRead: () => void;
  readonly onArchive: () => void;
  readonly onDelete: () => void;
  readonly onDragStart: (e: React.DragEvent) => void;
  readonly onDragEnd: () => void;
}

function resolveRowBgClass(opts: {
  isChecked: boolean;
  isSelected: boolean;
  isThreadChild?: boolean;
  effectiveUnread: boolean;
}): string {
  if (opts.isChecked) return "bg-blue-50 dark:bg-blue-950/60";
  if (opts.isSelected) return "bg-blue-50 dark:bg-slate-800";
  if (opts.isThreadChild) {
    return "bg-slate-50/70 hover:bg-slate-100/80 dark:bg-slate-900/50 dark:hover:bg-slate-800/70";
  }
  if (!opts.effectiveUnread) {
    return "bg-white hover:bg-slate-50 dark:bg-slate-950 dark:hover:bg-slate-900";
  }
  return "bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800";
}

function renderMdnBadge(message: MailMessage): React.ReactNode {
  if (!message.readReceiptRequested) return null;
  if (message.readReceiptStatus === "confirmed") {
    return (
      <span
        data-testid={`mdn-badge-${message.id}`}
        data-mdn-status="confirmed"
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold"
      >
        <CheckCheck className="w-3 h-3" />
        MDN: Read
      </span>
    );
  }
  if (message.folder === "sent" || message.readReceiptStatus === "pending") {
    return (
      <span
        data-testid={`mdn-badge-${message.id}`}
        data-mdn-status="pending"
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 font-medium"
      >
        <Clock className="w-3 h-3" />
        MDN: Pending
      </span>
    );
  }
  return (
    <span
      data-testid={`mdn-badge-${message.id}`}
      data-mdn-status="requested"
      className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium"
    >
      <CheckCheck className="w-3 h-3" />
      MDN Requested
    </span>
  );
}

function computeSenderDisplayLabel(
  message: MailMessage,
  isThreadHead: boolean,
  isThreadExpanded: boolean | undefined,
  threadParticipants: string[] | undefined,
): string {
  if (
    !isThreadHead ||
    isThreadExpanded ||
    !threadParticipants ||
    threadParticipants.length <= 1
  ) {
    return message.senderName;
  }
  const extraCount =
    threadParticipants.length > 2 ? ` +${threadParticipants.length - 2}` : "";
  return `${threadParticipants.slice(0, 2).join(", ")}${extraCount}`;
}

export function SwipeableMailRow({
  message,
  accountBadge,
  isSelected,
  isChecked,
  isDragging,
  density,
  tags,
  threadCount,
  threadHasUnread,
  threadParticipants,
  isThreadExpanded,
  isThreadChild,
  threadKey,
  onToggleThreadExpand,
  onToggleCheck,
  onSelect,
  onToggleStar,
  onToggleRead,
  onArchive,
  onDelete,
  onDragStart,
  onDragEnd,
}: SwipeableMailRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isSwipeOpen, setIsSwipeOpen] = useState(false);
  const offsetXRef = useRef(0);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const baseOffsetRef = useRef(0);
  const draggingRef = useRef(false);

  const updateOffsetX = (val: number) => {
    offsetXRef.current = val;
    setOffsetX(val);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    startXRef.current = touch.clientX;
    startYRef.current = touch.clientY;
    baseOffsetRef.current = isSwipeOpen ? -144 : 0;
    draggingRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startXRef.current === null || startYRef.current === null) return;
    const touch = e.touches[0];
    const dx = touch.clientX - startXRef.current;
    const dy = touch.clientY - startYRef.current;
    if (
      !draggingRef.current &&
      Math.abs(dx) > 12 &&
      Math.abs(dx) > Math.abs(dy) * 1.3
    ) {
      draggingRef.current = true;
    }
    if (draggingRef.current) {
      updateOffsetX(Math.max(-164, Math.min(112, baseOffsetRef.current + dx)));
    }
  };

  const closeSwipeActions = () => {
    updateOffsetX(0);
    setIsSwipeOpen(false);
  };

  const handleTouchEnd = () => {
    if (draggingRef.current) {
      const finalOffset = offsetXRef.current;
      if (finalOffset >= 64) {
        onToggleRead();
        closeSwipeActions();
      } else if (finalOffset <= -140 && !isSwipeOpen) {
        onArchive();
        closeSwipeActions();
      } else if (finalOffset <= -52) {
        updateOffsetX(-144);
        setIsSwipeOpen(true);
      } else {
        closeSwipeActions();
      }
    }
    startXRef.current = null;
    startYRef.current = null;
    draggingRef.current = false;
  };

  const messageTags = tags.filter((t) => message.tagIds.includes(t.id));
  const isThreadHead = Boolean(
    !isThreadChild && threadCount && threadCount > 1,
  );
  const effectiveUnread = isThreadHead
    ? Boolean(threadHasUnread)
    : !message.isRead;
  const senderLabel = computeSenderDisplayLabel(
    message,
    isThreadHead,
    isThreadExpanded,
    threadParticipants,
  );
  const swipeTransformStyle =
    offsetX === 0 ? undefined : { transform: `translateX(${offsetX}px)` };
  const rowPadding = density === "compact" || isThreadChild ? "py-2" : "py-3";
  const sidePadding = isThreadChild ? "pl-4 pr-3.5" : "px-3.5";

  const rowBg = resolveRowBgClass({
    isChecked,
    isSelected,
    isThreadChild,
    effectiveUnread,
  });

  return (
    <div
      data-swipe-row={message.id}
      className="relative overflow-hidden border-b border-slate-100 dark:border-slate-800/80"
    >
      {offsetX > 0 && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-start px-5 text-xs font-semibold pointer-events-none bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-200"
        >
          <span className="flex items-center gap-1.5">
            {message.isRead ? (
              <Mail className="w-4 h-4" />
            ) : (
              <MailOpen className="w-4 h-4" />
            )}
            <span>{message.isRead ? "Mark Unread" : "Mark Read"}</span>
          </span>
        </div>
      )}

      {(offsetX < 0 || isSwipeOpen) && (
        <div
          data-swipe-actions={message.id}
          className="absolute inset-y-0 right-0 flex items-stretch z-10"
        >
          <button
            type="button"
            data-swipe-action="archive"
            onClick={(e) => {
              e.stopPropagation();
              closeSwipeActions();
              onArchive();
            }}
            aria-label={`Archive ${message.subject}`}
            className="w-[72px] flex flex-col items-center justify-center gap-1 bg-emerald-600 text-white text-[11px] font-semibold"
          >
            <Archive className="w-4 h-4" />
            <span>Archive</span>
          </button>
          <button
            type="button"
            data-swipe-action="delete"
            onClick={(e) => {
              e.stopPropagation();
              closeSwipeActions();
              onDelete();
            }}
            aria-label={`Delete ${message.subject}`}
            className="w-[72px] flex flex-col items-center justify-center gap-1 bg-red-600 text-white text-[11px] font-semibold"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete</span>
          </button>
        </div>
      )}

      <div
        draggable
        data-swipe-surface={message.id}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={swipeTransformStyle}
        className={`group relative z-20 flex items-start gap-2.5 ${sidePadding} ${rowPadding} transition-transform duration-150 cursor-grab active:cursor-grabbing ${
          isDragging ? "opacity-50" : ""
        } ${rowBg}`}
      >
        <div className="pt-1 flex items-center gap-1.5 shrink-0">
          <GripVertical
            aria-hidden="true"
            className="hidden sm:block w-3.5 h-3.5 -ml-1.5 text-slate-300 dark:text-slate-600 opacity-0 group-hover:opacity-100 shrink-0"
          />
          <input
            type="checkbox"
            checked={isChecked}
            onChange={onToggleCheck}
            aria-label={`Select message ${message.subject}`}
            className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
          />
          {isThreadHead && onToggleThreadExpand && (
            <button
              type="button"
              data-thread-toggle={threadKey}
              aria-expanded={Boolean(isThreadExpanded)}
              aria-label={`Toggle conversation thread ${message.subject}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleThreadExpand();
              }}
              className="w-6 h-6 -ml-0.5 flex items-center justify-center rounded-md text-slate-500 hover:bg-blue-100/70 shrink-0"
            >
              {isThreadExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          {density === "comfortable" && !isThreadChild && (
            <Avatar name={message.senderName} size="sm" />
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (isSwipeOpen) {
              closeSwipeActions();
              return;
            }
            onSelect();
          }}
          className="flex-1 min-w-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
        >
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`text-sm truncate ${
                  effectiveUnread
                    ? "font-semibold text-slate-950 dark:text-white"
                    : "font-medium text-slate-700 dark:text-slate-300"
                }`}
              >
                {senderLabel}
              </span>
              {isThreadHead && threadCount && (
                <span
                  data-thread-badge={threadKey}
                  className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-blue-100 text-blue-800 dark:bg-blue-900/70 dark:text-blue-200 shrink-0"
                >
                  {threadCount} msgs
                </span>
              )}
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {formatMailTimestamp(message.timestamp)}
            </span>
          </div>

          <p
            className={`text-sm truncate mt-0.5 ${
              effectiveUnread
                ? "font-semibold text-slate-900 dark:text-slate-100"
                : "font-normal text-slate-700 dark:text-slate-300"
            }`}
          >
            {message.subject}
          </p>

          {density === "comfortable" && (
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {message.snippet}
            </p>
          )}

          <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {accountBadge && (
              <span
                data-testid={`account-badge-${message.id}`}
                className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-md font-semibold text-[10px] bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: accountBadge.color ?? "#2563EB" }}
                  aria-hidden="true"
                />
                <span className="truncate max-w-[120px]">
                  {accountBadge.name}
                </span>
              </span>
            )}
            {message.syncStatus === "pending_offline" && (
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold">
                <CloudOff className="w-3 h-3" />
                Offline Queue
              </span>
            )}
            {effectiveUnread && (
              <span className="font-semibold text-blue-700 dark:text-blue-400">
                Unread
              </span>
            )}
            {message.isFlagged && (
              <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-medium">
                <Flag className="w-3 h-3 fill-current" />
                Follow-Up
              </span>
            )}
            {renderMdnBadge(message)}
            {message.snoozedUntil && (
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                <Clock className="w-3 h-3" />
                {message.snoozedUntil}
              </span>
            )}
            {message.attachments.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <Paperclip className="w-3 h-3" />
                {message.attachments.length}
              </span>
            )}
            {messageTags.map((tag) => (
              <span key={tag.id} className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-[2px] shrink-0"
                  style={{ backgroundColor: tag.color }}
                  aria-hidden="true"
                />
                {tag.name}
              </span>
            ))}
          </div>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleStar();
          }}
          aria-label={message.isStarred ? "Unstar message" : "Star message"}
          className="min-h-[44px] min-w-[36px] -mr-1.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-amber-500 shrink-0"
        >
          <Star
            className={`w-4 h-4 ${
              message.isStarred ? "fill-amber-400 text-amber-500" : ""
            }`}
          />
        </button>
      </div>
    </div>
  );
}

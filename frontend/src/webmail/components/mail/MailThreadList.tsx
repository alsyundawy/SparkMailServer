import React, { useState } from "react";
import {
  Archive,
  ArrowUpDown,
  ChevronDown,
  Columns2,
  FolderSearch,
  History,
  Keyboard,
  Layers,
  List,
  Mail,
  MailOpen,
  Menu,
  PanelBottom,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  MailAccount,
  MailDensity,
  MailFilterMode,
  MailFolderId,
  MailLayoutMode,
  MailMessage,
  MailSearchScope,
  MailSortMode,
  MailTag,
  MailThreadGroup,
  SearchHistoryEntry,
  StoredMailFolder,
} from "../../types";
import { toggleSearchOperatorToken } from "../../utils/advancedSearch";
import { resolveMessageAccount } from "../../utils/webmailLogic";
import { SwipeableMailRow } from "./SwipeableMailRow";

export type BulkMailAction =
  | { type: "markRead"; isRead: boolean }
  | { type: "move"; folder: StoredMailFolder }
  | { type: "star" }
  | { type: "delete" };

interface MailThreadListProps {
  readonly activeFolder: MailFolderId;
  readonly activeFolderLabel: string;
  readonly filteredMessages: MailMessage[];
  readonly threadGroups: MailThreadGroup[];
  readonly mailAccounts: MailAccount[];
  readonly tags: MailTag[];
  readonly selectedMessageId: string | null;
  readonly checkedIds: string[];
  readonly layoutMode: MailLayoutMode;
  readonly density: MailDensity;
  readonly threadMode: boolean;
  readonly filterMode: MailFilterMode;
  readonly sortMode: MailSortMode;
  readonly searchQuery: string;
  readonly searchScope: MailSearchScope;
  readonly senderFilter: string;
  readonly onlyStarredFilter: boolean;
  readonly hasAttachmentFilter: boolean;
  readonly dateFromFilter: string;
  readonly dateToFilter: string;
  readonly searchHistory: SearchHistoryEntry[];
  readonly searchInputRef: React.RefObject<HTMLInputElement | null>;
  readonly onOpenMobileDrawer: () => void;
  readonly onToggleSelectAll: () => void;
  readonly onToggleCheck: (id: string) => void;
  readonly onSelectMessage: (msg: MailMessage) => void;
  readonly onToggleStar: (id: string) => void;
  readonly onToggleRead: (id: string) => void;
  readonly onArchiveMessage: (id: string) => void;
  readonly onDeleteMessage: (msg: MailMessage) => void;
  readonly onBulkAction: (action: BulkMailAction) => void;
  readonly onLayoutChange: (mode: MailLayoutMode) => void;
  readonly onDensityToggle: () => void;
  readonly onThreadModeToggle: () => void;
  readonly onFilterModeChange: (mode: MailFilterMode) => void;
  readonly onSortModeChange: (mode: MailSortMode) => void;
  readonly onSearchQueryChange: (q: string) => void;
  readonly onSearchScopeChange: (scope: MailSearchScope) => void;
  readonly onSenderFilterChange: (s: string) => void;
  readonly onOnlyStarredChange: (v: boolean) => void;
  readonly onHasAttachmentChange: (v: boolean) => void;
  readonly onDateFromChange: (d: string) => void;
  readonly onDateToChange: (d: string) => void;
  readonly onResetSearchFilters: () => void;
  readonly onCommitSearchHistory: (query: string) => void;
  readonly onRemoveSearchHistory: (id: string) => void;
  readonly onClearSearchHistory: () => void;
  readonly onOpenSmartFolderFromSearch: () => void;
  readonly onOpenPortabilityModal: () => void;
  readonly onOpenShortcutsModal: () => void;
  readonly onEmptyTrash: () => void;
}

const QUICK_OP_BTN_CLS =
  "min-h-7 px-2 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap";

const FILTER_MODE_LABELS: Record<MailFilterMode, string> = {
  all: "All",
  unread: "Unread",
  attachments: "Attachments",
};

function resolveDraggedMessageIds(
  msgId: string,
  checkedIds: string[],
  threadIds?: string[],
): string[] {
  if (checkedIds.includes(msgId)) return checkedIds;
  if (threadIds && threadIds.length > 0) return threadIds;
  return [msgId];
}

export function MailThreadList(props: MailThreadListProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [expandedThreads, setExpandedThreads] = useState<
    Record<string, boolean>
  >({});
  const [draggingIds, setDraggingIds] = useState<string[]>([]);

  const {
    activeFolder,
    activeFolderLabel,
    filteredMessages,
    threadGroups,
    mailAccounts,
    tags,
    selectedMessageId,
    checkedIds,
    layoutMode,
    density,
    threadMode,
    filterMode,
    sortMode,
    searchQuery,
    searchScope,
    searchHistory,
    searchInputRef,
  } = props;

  const allChecked =
    filteredMessages.length > 0 &&
    filteredMessages.every((m) => checkedIds.includes(m.id));

  const startDrag = (
    e: React.DragEvent,
    msgId: string,
    threadIds?: string[],
  ) => {
    const ids = resolveDraggedMessageIds(msgId, checkedIds, threadIds);
    setDraggingIds(ids);
    e.dataTransfer.setData("application/x-webmail-ids", JSON.stringify(ids));
    e.dataTransfer.effectAllowed = "move";
  };

  const renderMessageListRows = (): React.ReactNode => {
    if (filteredMessages.length === 0) {
      return (
        <div className="p-8 text-center space-y-2 text-slate-600 dark:text-slate-400">
          <ArrowUpDown className="w-8 h-8 mx-auto opacity-30" />
          <p className="text-sm font-medium">No messages match this view.</p>
        </div>
      );
    }
    if (threadMode) {
      return (
        <>
          {threadGroups.map((group) => {
            const lead = group.latestMessage;
            const isExpanded = Boolean(expandedThreads[group.threadKey]);
            const threadIds = group.messages.map((m) => m.id);
            const badge =
              activeFolder === "unified"
                ? resolveMessageAccount(lead, mailAccounts)
                : undefined;

            return (
              <div key={group.threadKey}>
                <SwipeableMailRow
                  message={lead}
                  accountBadge={badge}
                  isSelected={lead.id === selectedMessageId}
                  isChecked={checkedIds.includes(lead.id)}
                  isDragging={draggingIds.includes(lead.id)}
                  density={density}
                  tags={tags}
                  threadCount={group.totalCount}
                  threadHasUnread={group.hasUnread}
                  threadParticipants={group.participants}
                  isThreadExpanded={isExpanded}
                  threadKey={group.threadKey}
                  onToggleThreadExpand={() =>
                    setExpandedThreads((prev) => ({
                      ...prev,
                      [group.threadKey]: !prev[group.threadKey],
                    }))
                  }
                  onToggleCheck={() => props.onToggleCheck(lead.id)}
                  onSelect={() => props.onSelectMessage(lead)}
                  onToggleStar={() => props.onToggleStar(lead.id)}
                  onToggleRead={() => props.onToggleRead(lead.id)}
                  onArchive={() => props.onArchiveMessage(lead.id)}
                  onDelete={() => props.onDeleteMessage(lead)}
                  onDragStart={(e) => startDrag(e, lead.id, threadIds)}
                  onDragEnd={() => setDraggingIds([])}
                />
                {isExpanded &&
                  group.messages
                    .filter((m) => m.id !== lead.id)
                    .map((child) => (
                      <SwipeableMailRow
                        key={child.id}
                        message={child}
                        isSelected={child.id === selectedMessageId}
                        isChecked={checkedIds.includes(child.id)}
                        isDragging={draggingIds.includes(child.id)}
                        density={density}
                        tags={tags}
                        isThreadChild
                        onToggleCheck={() => props.onToggleCheck(child.id)}
                        onSelect={() => props.onSelectMessage(child)}
                        onToggleStar={() => props.onToggleStar(child.id)}
                        onToggleRead={() => props.onToggleRead(child.id)}
                        onArchive={() => props.onArchiveMessage(child.id)}
                        onDelete={() => props.onDeleteMessage(child)}
                        onDragStart={(e) => startDrag(e, child.id)}
                        onDragEnd={() => setDraggingIds([])}
                      />
                    ))}
              </div>
            );
          })}
        </>
      );
    }
    return (
      <>
        {filteredMessages.map((msg) => (
          <SwipeableMailRow
            key={msg.id}
            message={msg}
            accountBadge={
              activeFolder === "unified"
                ? resolveMessageAccount(msg, mailAccounts)
                : undefined
            }
            isSelected={msg.id === selectedMessageId}
            isChecked={checkedIds.includes(msg.id)}
            isDragging={draggingIds.includes(msg.id)}
            density={density}
            tags={tags}
            onToggleCheck={() => props.onToggleCheck(msg.id)}
            onSelect={() => props.onSelectMessage(msg)}
            onToggleStar={() => props.onToggleStar(msg.id)}
            onToggleRead={() => props.onToggleRead(msg.id)}
            onArchive={() => props.onArchiveMessage(msg.id)}
            onDelete={() => props.onDeleteMessage(msg)}
            onDragStart={(e) => startDrag(e, msg.id)}
            onDragEnd={() => setDraggingIds([])}
          />
        ))}
      </>
    );
  };

  return (
    <>
      <div className="p-3 sm:p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={props.onOpenMobileDrawer}
              aria-label="Open mail folders drawer"
              className="lg:hidden min-h-10 min-w-10 -ml-1 flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              role="checkbox"
              aria-checked={allChecked}
              onClick={props.onToggleSelectAll}
              aria-label="Select all visible messages"
              className="min-w-6 min-h-6 w-6 h-6 inline-flex items-center justify-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <span
                aria-hidden="true"
                className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] font-bold transition-colors ${
                  allChecked
                    ? "bg-blue-600 border-blue-600 text-white"
                    : "border-slate-400 dark:border-slate-600 bg-white dark:bg-slate-900"
                }`}
              >
                {allChecked ? "✓" : ""}
              </span>
            </button>
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeFolderLabel} ({filteredMessages.length})
            </span>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={props.onThreadModeToggle}
              aria-pressed={threadMode}
              title="Toggle conversation threads"
              className={`min-h-8 px-2 rounded-lg text-xs inline-flex items-center gap-1 ${
                threadMode
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-semibold"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Threads</span>
            </button>

            <button
              type="button"
              onClick={props.onDensityToggle}
              aria-label="Toggle list density"
              title={`Density: ${density}`}
              className="min-h-8 px-2 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronDown className="w-3.5 h-3.5 inline mr-1" />
              {density === "compact" ? "Compact" : "Comfy"}
            </button>

            <div className="hidden md:inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
              {(
                [
                  {
                    id: "right",
                    icon: <Columns2 className="w-3.5 h-3.5" />,
                    label: "Right preview",
                  },
                  {
                    id: "bottom",
                    icon: <PanelBottom className="w-3.5 h-3.5" />,
                    label: "Bottom preview",
                  },
                  {
                    id: "list",
                    icon: <List className="w-3.5 h-3.5" />,
                    label: "List only",
                  },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => props.onLayoutChange(m.id)}
                  aria-label={m.label}
                  className={`p-1.5 rounded-md ${
                    layoutMode === m.id
                      ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {m.icon}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={props.onOpenPortabilityModal}
              aria-label="Import or Export EML/MBOX"
              title="Import / Export (.eml / .mbox)"
              className="min-h-8 px-2 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={props.onOpenShortcutsModal}
              aria-label="Keyboard shortcuts"
              title="Keyboard Shortcuts (?)"
              className="min-h-8 px-2 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Keyboard className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() =>
                window.setTimeout(() => setSearchFocused(false), 180)
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchQuery.trim()) {
                  props.onCommitSearchHistory(searchQuery.trim());
                }
              }}
              onChange={(e) => props.onSearchQueryChange(e.target.value)}
              placeholder="Search mail (from:, has:attachment, is:starred)..."
              aria-label="Search mailbox"
              className="w-full min-h-9.5 pl-9 pr-3 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
            />
            {searchFocused && searchHistory.length > 0 && (
              <div className="absolute left-0 right-0 top-10 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-2 space-y-1">
                <div className="flex items-center justify-between px-2 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <History className="w-3 h-3" />
                    Recent Searches
                  </span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={props.onClearSearchHistory}
                    className="text-red-500 hover:underline"
                  >
                    Clear
                  </button>
                </div>
                {searchHistory.slice(0, 5).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-xs"
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => props.onSearchQueryChange(entry.query)}
                      className="flex-1 text-left truncate"
                    >
                      {entry.query}
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => props.onRemoveSearchHistory(entry.id)}
                      aria-label="Remove search history item"
                      className="text-slate-400 hover:text-red-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-label="Advanced search options"
            aria-expanded={showAdvanced}
            className={`min-h-9.5 min-w-9.5 flex items-center justify-center rounded-xl border ${
              showAdvanced
                ? "bg-blue-50 border-blue-200 text-blue-600 dark:text-blue-400 dark:bg-blue-950/60 dark:border-blue-800"
                : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["all", "unread", "attachments"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => props.onFilterModeChange(mode)}
              className={`min-h-7 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap ${
                filterMode === mode
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {FILTER_MODE_LABELS[mode]}
            </button>
          ))}
          <button
            type="button"
            onClick={() =>
              props.onSearchQueryChange(
                toggleSearchOperatorToken(searchQuery, "is:starred"),
              )
            }
            className={QUICK_OP_BTN_CLS}
          >
            is:starred
          </button>
          <button
            type="button"
            onClick={() =>
              props.onSearchQueryChange(
                toggleSearchOperatorToken(searchQuery, "has:attachment"),
              )
            }
            className={QUICK_OP_BTN_CLS}
          >
            has:attachment
          </button>

          <select
            aria-label="Sort messages"
            value={sortMode}
            onChange={(e) =>
              props.onSortModeChange(e.target.value as MailSortMode)
            }
            className="min-h-7 px-2 rounded-lg text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 ml-auto"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="sender">Sender</option>
            <option value="attachments">Has Attachment</option>
          </select>
        </div>

        {showAdvanced && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                aria-label="Search scope"
                value={searchScope}
                onChange={(e) =>
                  props.onSearchScopeChange(e.target.value as MailSearchScope)
                }
                className="min-h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">Scope: Everywhere</option>
                <option value="subject">Subject Only</option>
                <option value="sender">Sender Only</option>
                <option value="body">Body Only</option>
              </select>
              <input
                type="text"
                value={props.senderFilter}
                onChange={(e) => props.onSenderFilterChange(e.target.value)}
                placeholder="Sender filter..."
                className="min-h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="date"
                aria-label="From date"
                value={props.dateFromFilter}
                onChange={(e) => props.onDateFromChange(e.target.value)}
                className="min-h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="date"
                aria-label="To date"
                value={props.dateToFilter}
                onChange={(e) => props.onDateToChange(e.target.value)}
                className="min-h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={props.onlyStarredFilter}
                    onChange={(e) =>
                      props.onOnlyStarredChange(e.target.checked)
                    }
                    className="accent-blue-600"
                  />
                  <span>Starred</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={props.hasAttachmentFilter}
                    onChange={(e) =>
                      props.onHasAttachmentChange(e.target.checked)
                    }
                    className="accent-blue-600"
                  />
                  <span>With Attachments</span>
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={props.onOpenSmartFolderFromSearch}
                  className="text-blue-600 dark:text-blue-400 font-semibold inline-flex items-center gap-1"
                >
                  <FolderSearch className="w-3.5 h-3.5" />
                  Save Smart Folder
                </button>
                <button
                  type="button"
                  onClick={props.onResetSearchFilters}
                  className="text-slate-500 hover:text-slate-800"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>
        )}

        {checkedIds.length > 0 && (
          <div className="px-2.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-2 flex-wrap text-xs">
            <span className="font-semibold text-blue-800 dark:text-blue-200">
              {checkedIds.length} selected
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  props.onBulkAction({ type: "markRead", isRead: true })
                }
                aria-label="Mark selected read"
                className="p-1.5 rounded-lg hover:bg-white/70 dark:hover:bg-slate-800"
              >
                <MailOpen className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  props.onBulkAction({ type: "markRead", isRead: false })
                }
                aria-label="Mark selected unread"
                className="p-1.5 rounded-lg hover:bg-white/70 dark:hover:bg-slate-800"
              >
                <Mail className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => props.onBulkAction({ type: "star" })}
                aria-label="Star selected"
                className="p-1.5 rounded-lg hover:bg-white/70 dark:hover:bg-slate-800"
              >
                <Star className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  props.onBulkAction({ type: "move", folder: "archive" })
                }
                aria-label="Archive selected"
                className="p-1.5 rounded-lg hover:bg-white/70 dark:hover:bg-slate-800"
              >
                <Archive className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => props.onBulkAction({ type: "delete" })}
                aria-label="Delete selected"
                className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-white/70 dark:hover:bg-slate-800"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {activeFolder === "trash" && filteredMessages.length > 0 && (
          <div className="flex items-center justify-between text-xs px-1">
            <span className="text-slate-500">Trash contains messages</span>
            <button
              type="button"
              onClick={props.onEmptyTrash}
              className="text-red-600 dark:text-red-400 font-semibold hover:underline"
            >
              Empty Trash
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
        {renderMessageListRows()}
      </div>
    </>
  );
}

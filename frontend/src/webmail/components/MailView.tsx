import React, { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { useWebmail } from "../WebmailContext";
import type {
  MailAttachment,
  MailFilterMode,
  MailFolderId,
  MailMessage,
  MailSearchScope,
  MailSortMode,
  SmartFolder,
  SmartFolderCriteria,
} from "../types";
import {
  matchesAdvancedSearch,
  parseAdvancedSearchQuery,
} from "../utils/advancedSearch";
import { resolveShortcutAction } from "../utils/shortcutManager";
import {
  calculateStoragePercent,
  evaluateSmartFolder,
  filterMessages,
  getFolderCounts,
  getSmartFolderCounts,
  groupMessagesIntoThreads,
  resolveMessageAccount,
} from "../utils/webmailLogic";
import {
  clampListPaneWidth,
  DEFAULT_LIST_PANE_WIDTH,
} from "../utils/workspacePrefs";
import {
  AttachmentPreviewModal,
  EmailPortabilityModal,
  KeyboardShortcutsModal,
  SmartFolderModal,
} from "./MailAuxModals";
import {
  BUILTIN_MAIL_FOLDERS,
  MailFolderSidebar,
} from "./mail/MailFolderSidebar";
import { MailReadingPane } from "./mail/MailReadingPane";
import { MailThreadList, type BulkMailAction } from "./mail/MailThreadList";

function computeFilteredMessages(params: {
  messages: MailMessage[];
  activeSmartFolder: SmartFolder | null;
  activeFolder: MailFolderId;
  activeTagId: string | null;
  filterMode: MailFilterMode;
  sortMode: MailSortMode;
  searchQuery: string;
  searchScope: MailSearchScope;
  senderFilter: string;
  onlyStarredFilter: boolean;
  hasAttachmentFilter: boolean;
  dateFromFilter: string;
  dateToFilter: string;
  unifiedAccountFilterId: string | null;
  mailAccounts: ReturnType<typeof useWebmail>["state"]["mailAccounts"];
}): MailMessage[] {
  if (params.activeSmartFolder) {
    const parsed = parseAdvancedSearchQuery(params.searchQuery);
    return evaluateSmartFolder(
      params.messages,
      params.activeSmartFolder,
      params.sortMode,
    ).filter((msg) => {
      if (params.filterMode === "unread" && msg.isRead) return false;
      if (params.filterMode === "attachments" && msg.attachments.length === 0) {
        return false;
      }
      return matchesAdvancedSearch(
        msg,
        parsed,
        {
          senderFilter: params.senderFilter,
          onlyStarred: params.onlyStarredFilter,
          hasAttachment: params.hasAttachmentFilter,
          dateFrom: params.dateFromFilter,
          dateTo: params.dateToFilter,
        },
        params.searchScope,
      );
    });
  }
  return filterMessages(params.messages, {
    folder: params.activeFolder,
    tagId: params.activeTagId,
    filterMode: params.filterMode,
    searchQuery: params.searchQuery,
    searchScope: params.searchScope,
    sortMode: params.sortMode,
    senderFilter: params.senderFilter,
    onlyStarred: params.onlyStarredFilter,
    hasAttachment: params.hasAttachmentFilter,
    dateFrom: params.dateFromFilter,
    dateTo: params.dateToFilter,
    accountFilterId:
      params.activeFolder === "unified" ? params.unifiedAccountFilterId : null,
    mailAccounts: params.mailAccounts,
  });
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.isContentEditable
  );
}

function resolveMailFolderDisplayLabel(params: {
  activeSmartFolder: SmartFolder | null;
  activeTagId: string | null;
  activeFolder: MailFolderId;
  tags: ReturnType<typeof useWebmail>["state"]["tags"];
  customFolders: ReturnType<typeof useWebmail>["state"]["customFolders"];
}): string {
  if (params.activeSmartFolder) return params.activeSmartFolder.name;
  if (params.activeTagId) {
    const tag = params.tags.find((t) => t.id === params.activeTagId);
    return `Label: ${tag?.name ?? ""}`;
  }
  const builtin = BUILTIN_MAIL_FOLDERS.find(
    (f) => f.id === params.activeFolder,
  );
  const custom = params.customFolders.find((f) => f.id === params.activeFolder);
  return builtin?.defaultLabel ?? custom?.name ?? "Inbox";
}

function resolveMailPaneClasses(
  layoutMode: ReturnType<typeof useWebmail>["workspacePrefs"]["layoutMode"],
  mobileShowReader: boolean,
  listModeShowReader: boolean,
): { listPaneClass: string; readerPaneClass: string } {
  const flexFull = "flex flex-1";
  const hiddenDesktopFlex = "hidden md:flex";
  if (layoutMode === "list") {
    return {
      listPaneClass: listModeShowReader ? "hidden" : flexFull,
      readerPaneClass: listModeShowReader ? flexFull : "hidden",
    };
  }
  const desktopHiddenList = mobileShowReader ? hiddenDesktopFlex : "flex";
  const mobileReaderVis = mobileShowReader ? "flex" : hiddenDesktopFlex;
  if (layoutMode === "bottom") {
    return {
      listPaneClass: `${desktopHiddenList} w-full md:h-[44%] border-b border-slate-200 dark:border-slate-800`,
      readerPaneClass: `${mobileReaderVis} flex-1`,
    };
  }
  return {
    listPaneClass: `${desktopHiddenList} w-full md:w-[var(--mail-list-pane-w)] shrink-0 border-r border-slate-200 dark:border-slate-800`,
    readerPaneClass: `${mobileReaderVis} flex-1`,
  };
}

function parseDragTransferIds(e: React.DragEvent): string[] {
  try {
    const ids = JSON.parse(
      e.dataTransfer.getData("application/x-webmail-ids"),
    ) as unknown;
    return Array.isArray(ids)
      ? ids.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

export function MailView() {
  const ctx = useWebmail();
  const { state, isOnline, workspacePrefs, shortcutConfig, searchHistory } =
    ctx;
  const {
    messages,
    tags,
    customFolders,
    smartFolders,
    mailAccounts,
    userProfile,
    syncSettings,
    offlineQueue,
    cannedResponses,
  } = state;

  const [activeAccountId, setActiveAccountId] = useState(
    mailAccounts[0]?.id ?? "acc-primary",
  );
  const [activeFolder, setActiveFolder] = useState<MailFolderId>("inbox");
  const [unifiedAccountFilterId, setUnifiedAccountFilterId] = useState<
    string | null
  >(null);
  const [activeTagId, setActiveTagId] = useState<string | null>(null);
  const [activeSmartFolderId, setActiveSmartFolderId] = useState<string | null>(
    null,
  );
  const [filterMode, setFilterMode] = useState<MailFilterMode>("all");
  const [sortMode, setSortMode] = useState<MailSortMode>("newest");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchScope, setSearchScope] = useState<MailSearchScope>("all");
  const [senderFilter, setSenderFilter] = useState("");
  const [onlyStarredFilter, setOnlyStarredFilter] = useState(false);
  const [hasAttachmentFilter, setHasAttachmentFilter] = useState(false);
  const [dateFromFilter, setDateFromFilter] = useState("");
  const [dateToFilter, setDateToFilter] = useState("");
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(
    messages[0]?.id ?? null,
  );
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [mobileShowReader, setMobileShowReader] = useState(false);
  const [listModeShowReader, setListModeShowReader] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isResizingPane, setIsResizingPane] = useState(false);
  const [smartFolderModalOpen, setSmartFolderModalOpen] = useState(false);
  const [smartFolderPrefill, setSmartFolderPrefill] = useState<
    SmartFolderCriteria | undefined
  >(undefined);
  const [previewAttachment, setPreviewAttachment] =
    useState<MailAttachment | null>(null);
  const [previewList, setPreviewList] = useState<MailAttachment[]>([]);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showPortabilityModal, setShowPortabilityModal] = useState(false);

  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const activeAccount =
    mailAccounts.find((a) => a.id === activeAccountId) ?? mailAccounts[0];
  const folderCounts = useMemo(() => getFolderCounts(messages), [messages]);
  const smartFolderCounts = useMemo(
    () => getSmartFolderCounts(messages, smartFolders),
    [messages, smartFolders],
  );
  const activeSmartFolder = useMemo(
    () => smartFolders.find((sf) => sf.id === activeSmartFolderId) ?? null,
    [smartFolders, activeSmartFolderId],
  );

  const filteredMessages = useMemo(
    () =>
      computeFilteredMessages({
        messages,
        activeSmartFolder,
        activeFolder,
        activeTagId,
        filterMode,
        sortMode,
        searchQuery,
        searchScope,
        senderFilter,
        onlyStarredFilter,
        hasAttachmentFilter,
        dateFromFilter,
        dateToFilter,
        unifiedAccountFilterId,
        mailAccounts,
      }),
    [
      messages,
      activeSmartFolder,
      sortMode,
      filterMode,
      senderFilter,
      onlyStarredFilter,
      hasAttachmentFilter,
      dateFromFilter,
      dateToFilter,
      searchScope,
      activeFolder,
      activeTagId,
      searchQuery,
      unifiedAccountFilterId,
      mailAccounts,
    ],
  );

  const unifiedCountsByAccount = useMemo(() => {
    const map: Record<string, number> = {};
    for (const acc of mailAccounts) map[acc.id] = 0;
    for (const msg of messages) {
      if (msg.isRead || msg.folder === "trash" || msg.folder === "spam")
        continue;
      const id = resolveMessageAccount(msg, mailAccounts)?.id ?? "acc-primary";
      map[id] = (map[id] ?? 0) + 1;
    }
    return map;
  }, [messages, mailAccounts]);

  const threadGroups = useMemo(
    () => groupMessagesIntoThreads(filteredMessages),
    [filteredMessages],
  );

  const selectedMessage = useMemo(
    () =>
      filteredMessages.find((m) => m.id === selectedMessageId) ??
      filteredMessages[0] ??
      null,
    [selectedMessageId, filteredMessages],
  );

  useEffect(() => {
    if (!isResizingPane) return undefined;
    const handlePointerMove = (e: PointerEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      ctx.updateWorkspacePrefs({
        listPaneWidth: clampListPaneWidth(e.clientX - rect.left),
      });
    };
    const handlePointerUp = () => setIsResizingPane(false);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [isResizingPane, ctx]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showShortcutsModal || showPortabilityModal || previewAttachment) {
        return;
      }
      if (
        isEditableEventTarget(e.target) ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      ) {
        return;
      }
      const action = resolveShortcutAction(e.key, shortcutConfig);
      if (!action) return;
      e.preventDefault();
      if (action === "focusSearch") searchInputRef.current?.focus();
      else if (action === "openHelp") setShowShortcutsModal((v) => !v);
      else if (action === "compose") ctx.openCompose({ mode: "new" });
      else if (action === "archive" && selectedMessage) {
        ctx.moveMessagesToFolder([selectedMessage.id], "archive");
      } else {
        // Other shortcut actions handled cleanly
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    shortcutConfig,
    showShortcutsModal,
    showPortabilityModal,
    previewAttachment,
    selectedMessage,
    ctx,
  ]);

  const activeFolderLabel = resolveMailFolderDisplayLabel({
    activeSmartFolder,
    activeTagId,
    activeFolder,
    tags,
    customFolders,
  });

  const handleBulkAction = (action: BulkMailAction) => {
    if (checkedIds.length === 0) return;
    if (action.type === "markRead") {
      ctx.markMessagesRead(checkedIds, action.isRead);
    } else if (action.type === "move") {
      ctx.moveMessagesToFolder(checkedIds, action.folder);
    } else if (action.type === "star") {
      checkedIds.forEach((id) => ctx.toggleMessageStar(id));
    } else {
      ctx.moveMessagesToFolder(checkedIds, "trash");
    }
    setCheckedIds([]);
  };

  const handleDeleteSingle = (msg: MailMessage) => {
    if (msg.folder === "trash") ctx.deleteForever([msg.id]);
    else ctx.moveMessagesToFolder([msg.id], "trash");
  };

  const storagePercent = calculateStoragePercent(
    userProfile.quotaUsedMb,
    userProfile.quotaTotalMb,
  );

  const isBottom = workspacePrefs.layoutMode === "bottom";
  const isListOnly = workspacePrefs.layoutMode === "list";
  const { listPaneClass, readerPaneClass } = resolveMailPaneClasses(
    workspacePrefs.layoutMode,
    mobileShowReader,
    listModeShowReader,
  );

  const closeOverlaysAndResetSelection = () => {
    setCheckedIds([]);
    setMobileShowReader(false);
    setListModeShowReader(false);
    setMobileDrawerOpen(false);
  };

  const sidebarNode = (
    <MailFolderSidebar
      mailAccounts={mailAccounts}
      activeAccount={activeAccount}
      unifiedAccountFilterId={unifiedAccountFilterId}
      unifiedCountsByAccount={unifiedCountsByAccount}
      activeFolder={activeFolder}
      activeTagId={activeTagId}
      activeSmartFolderId={activeSmartFolderId}
      folderCounts={folderCounts}
      smartFolderCounts={smartFolderCounts}
      customFolders={customFolders}
      smartFolders={smartFolders}
      tags={tags}
      userProfile={userProfile}
      storagePercent={storagePercent}
      isOnline={isOnline}
      offlineQueueCount={offlineQueue.length}
      onOpenCompose={() => ctx.openCompose({ mode: "new" })}
      onSelectAccount={(accId) => setActiveAccountId(accId)}
      onSelectUnifiedAccountFilter={setUnifiedAccountFilterId}
      onSelectFolder={(folder) => {
        setActiveFolder(folder);
        if (folder !== "unified") setUnifiedAccountFilterId(null);
        setActiveTagId(null);
        setActiveSmartFolderId(null);
        closeOverlaysAndResetSelection();
      }}
      onSelectTag={(tagId) => {
        setActiveTagId(tagId);
        setActiveSmartFolderId(null);
        closeOverlaysAndResetSelection();
      }}
      onSelectSmartFolder={(sfId) => {
        setActiveSmartFolderId(sfId);
        setActiveTagId(null);
        closeOverlaysAndResetSelection();
      }}
      onOpenSmartFolderModal={() => {
        setSmartFolderPrefill(undefined);
        setSmartFolderModalOpen(true);
      }}
      onDeleteSmartFolder={ctx.deleteSmartFolder}
      onCreateCustomFolder={ctx.addCustomFolder}
      onDropToFolder={(e, folder) => {
        e.preventDefault();
        const ids = parseDragTransferIds(e);
        if (ids.length > 0) ctx.moveMessagesToFolder(ids, folder);
      }}
      onDropToTag={(e, tagId) => {
        e.preventDefault();
        const ids = parseDragTransferIds(e);
        ids.forEach((id) => ctx.toggleMessageTag(id, tagId));
      }}
    />
  );

  return (
    <div className="flex flex-1 min-h-[68vh] lg:h-[calc(100dvh-8.25rem)] lg:min-h-[540px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-xs overflow-hidden relative">
      <aside className="hidden lg:flex lg:w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800">
        {sidebarNode}
      </aside>

      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[82vw] h-full bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <span className="font-semibold text-sm">
                Folders &amp; Labels
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close folders drawer"
                className="p-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">{sidebarNode}</div>
          </aside>
        </div>
      )}

      <div
        ref={splitContainerRef}
        data-testid="mail-split-workspace"
        data-layout-mode={workspacePrefs.layoutMode}
        className={`flex-1 flex min-w-0 min-h-0 overflow-hidden ${
          isBottom ? "flex-col" : "flex-row"
        }`}
      >
        <section
          aria-label="Message List"
          style={
            workspacePrefs.layoutMode === "right"
              ? ({
                  "--mail-list-pane-w": `${workspacePrefs.listPaneWidth}px`,
                } as React.CSSProperties)
              : undefined
          }
          className={`${listPaneClass} flex-col bg-white dark:bg-slate-950 min-h-0 min-w-0`}
        >
          <MailThreadList
            activeFolder={activeFolder}
            activeFolderLabel={activeFolderLabel}
            filteredMessages={filteredMessages}
            threadGroups={threadGroups}
            mailAccounts={mailAccounts}
            tags={tags}
            selectedMessageId={selectedMessage?.id ?? null}
            checkedIds={checkedIds}
            layoutMode={workspacePrefs.layoutMode}
            density={workspacePrefs.density}
            threadMode={workspacePrefs.threadMode}
            filterMode={filterMode}
            sortMode={sortMode}
            searchQuery={searchQuery}
            searchScope={searchScope}
            senderFilter={senderFilter}
            onlyStarredFilter={onlyStarredFilter}
            hasAttachmentFilter={hasAttachmentFilter}
            dateFromFilter={dateFromFilter}
            dateToFilter={dateToFilter}
            searchHistory={searchHistory}
            searchInputRef={searchInputRef}
            onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
            onToggleSelectAll={() =>
              setCheckedIds((prev) =>
                prev.length === filteredMessages.length
                  ? []
                  : filteredMessages.map((m) => m.id),
              )
            }
            onToggleCheck={(id) =>
              setCheckedIds((prev) =>
                prev.includes(id)
                  ? prev.filter((item) => item !== id)
                  : [...prev, id],
              )
            }
            onSelectMessage={(msg) => {
              if (msg.folder === "drafts") {
                ctx.openCompose({
                  mode: "draft",
                  to: msg.recipients.join(", "),
                  subject: msg.subject,
                  body: msg.body,
                  bodyHtml: msg.bodyHtml,
                  attachments: msg.attachments,
                  draftId: msg.id,
                });
                return;
              }
              setSelectedMessageId(msg.id);
              ctx.markMessagesRead([msg.id], true);
              setMobileShowReader(true);
              if (isListOnly) setListModeShowReader(true);
            }}
            onToggleStar={ctx.toggleMessageStar}
            onToggleRead={(id) => {
              const target = messages.find((m) => m.id === id);
              if (target) ctx.markMessagesRead([id], !target.isRead);
            }}
            onArchiveMessage={(id) => ctx.moveMessagesToFolder([id], "archive")}
            onDeleteMessage={handleDeleteSingle}
            onBulkAction={handleBulkAction}
            onLayoutChange={(mode) =>
              ctx.updateWorkspacePrefs({ layoutMode: mode })
            }
            onDensityToggle={() =>
              ctx.updateWorkspacePrefs({
                density:
                  workspacePrefs.density === "compact"
                    ? "comfortable"
                    : "compact",
              })
            }
            onThreadModeToggle={() =>
              ctx.updateWorkspacePrefs({
                threadMode: !workspacePrefs.threadMode,
              })
            }
            onFilterModeChange={setFilterMode}
            onSortModeChange={setSortMode}
            onSearchQueryChange={setSearchQuery}
            onSearchScopeChange={setSearchScope}
            onSenderFilterChange={setSenderFilter}
            onOnlyStarredChange={setOnlyStarredFilter}
            onHasAttachmentChange={setHasAttachmentFilter}
            onDateFromChange={setDateFromFilter}
            onDateToChange={setDateToFilter}
            onResetSearchFilters={() => {
              setSearchQuery("");
              setSenderFilter("");
              setOnlyStarredFilter(false);
              setHasAttachmentFilter(false);
              setDateFromFilter("");
              setDateToFilter("");
            }}
            onCommitSearchHistory={(q) =>
              ctx.recordSearchHistory(q, filteredMessages.length)
            }
            onRemoveSearchHistory={ctx.removeSearchHistory}
            onClearSearchHistory={ctx.clearSearchHistory}
            onOpenSmartFolderFromSearch={() => {
              setSmartFolderPrefill({
                query: searchQuery.trim() || undefined,
                senderContains: senderFilter.trim() || undefined,
                tagId: activeTagId || undefined,
                onlyUnread: filterMode === "unread" || undefined,
                onlyStarred: onlyStarredFilter || undefined,
              });
              setSmartFolderModalOpen(true);
            }}
            onOpenPortabilityModal={() => setShowPortabilityModal(true)}
            onOpenShortcutsModal={() => setShowShortcutsModal(true)}
            onEmptyTrash={ctx.emptyTrash}
          />
        </section>

        {workspacePrefs.layoutMode === "right" && (
          <div
            role="separator"
            tabIndex={0}
            data-testid="mail-pane-resizer"
            aria-label="Resize message list pane"
            onPointerDown={(e) => {
              e.preventDefault();
              setIsResizingPane(true);
            }}
            onDoubleClick={() =>
              ctx.updateWorkspacePrefs({
                listPaneWidth: DEFAULT_LIST_PANE_WIDTH,
              })
            }
            className="hidden md:flex w-1.5 -ml-[3px] z-20 shrink-0 cursor-col-resize items-center justify-center hover:bg-blue-500/20"
          />
        )}

        <section
          aria-label="Message Reader"
          data-testid="mail-preview-pane"
          className={`${readerPaneClass} flex-col min-w-0 min-h-0 bg-white dark:bg-slate-950`}
        >
          <MailReadingPane
            selectedMessage={selectedMessage}
            layoutMode={workspacePrefs.layoutMode}
            tags={tags}
            customFolders={customFolders}
            cannedResponses={cannedResponses}
            plainTextMode={syncSettings.plainTextMode}
            blockRemoteImagesDefault={syncSettings.blockRemoteImages}
            isOnline={isOnline}
            onBackToList={() => {
              setMobileShowReader(false);
              setListModeShowReader(false);
            }}
            onOpenCompose={(prefill) => ctx.openCompose(prefill)}
            onToggleRead={(id) => {
              const target = messages.find((m) => m.id === id);
              if (target) ctx.markMessagesRead([id], !target.isRead);
            }}
            onToggleFlag={ctx.toggleMessageFlag}
            onTogglePlainTextMode={() =>
              ctx.setSyncSettings((prev) => ({
                ...prev,
                plainTextMode: !prev.plainTextMode,
              }))
            }
            onMoveFolder={(id, folder) =>
              ctx.moveMessagesToFolder([id], folder)
            }
            onToggleTag={ctx.toggleMessageTag}
            onSnoozeMessage={(id, label) => {
              ctx.moveMessagesToFolder([id], "snoozed");
              ctx.showToast(`Snoozed until ${label}`);
            }}
            onDeleteMessage={handleDeleteSingle}
            onConfirmReadReceipt={ctx.confirmReadReceipt}
            onQuickReply={ctx.sendReply}
            onSaveEvent={ctx.addCalendarEvent}
            onPreviewAttachment={(att, all) => {
              setPreviewAttachment(att);
              setPreviewList(all);
            }}
            onNotify={ctx.showToast}
          />
        </section>
      </div>

      <SmartFolderModal
        isOpen={smartFolderModalOpen}
        tags={tags}
        initialCriteria={smartFolderPrefill}
        onClose={() => setSmartFolderModalOpen(false)}
        onSave={ctx.addSmartFolder}
      />

      <KeyboardShortcutsModal
        isOpen={showShortcutsModal}
        config={shortcutConfig}
        onToggleEnabled={ctx.toggleShortcutEnabled}
        onRebindKey={ctx.rebindShortcut}
        onResetDefaults={ctx.resetShortcuts}
        onClose={() => setShowShortcutsModal(false)}
      />

      <AttachmentPreviewModal
        attachment={previewAttachment}
        allAttachments={previewList}
        subject={selectedMessage?.subject ?? ""}
        onSelectAttachment={setPreviewAttachment}
        onClose={() => setPreviewAttachment(null)}
        onDownload={(att) =>
          ctx.showToast(`Downloading "${att.name}" (${att.sizeLabel})`)
        }
      />

      <EmailPortabilityModal
        isOpen={showPortabilityModal}
        activeFolderId={activeFolder}
        activeFolderLabel={activeFolderLabel}
        activeFolderMessages={filteredMessages}
        selectedMessages={messages.filter((m) => checkedIds.includes(m.id))}
        allMessages={messages}
        customFolders={customFolders}
        onImportMessages={ctx.importMessages}
        onExportFolderToMbox={(folderId) =>
          ctx.exportFolderArchive(folderId, activeFolderLabel)
        }
        onNotify={ctx.showToast}
        onClose={() => setShowPortabilityModal(false)}
      />
    </div>
  );
}

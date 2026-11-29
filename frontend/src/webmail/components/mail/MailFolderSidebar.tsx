import React, { useState } from "react";
import {
  Archive,
  ChevronDown,
  Clock,
  Edit3,
  FileText,
  Folder,
  FolderPlus,
  Inbox,
  Layers,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
  BuiltinMailFolderId,
  CustomFolder,
  MailAccount,
  MailFolderId,
  MailTag,
  SmartFolder,
  UserProfile,
} from "../../types";

export const BUILTIN_MAIL_FOLDERS: Array<{
  id: BuiltinMailFolderId;
  labelKey: string;
  defaultLabel: string;
}> = [
  {
    id: "unified",
    labelKey: "webmail.folder_unified",
    defaultLabel: "Unified Inbox",
  },
  { id: "inbox", labelKey: "webmail.inbox", defaultLabel: "Inbox" },
  { id: "starred", labelKey: "webmail.starred", defaultLabel: "Starred" },
  { id: "snoozed", labelKey: "webmail.snoozed", defaultLabel: "Snoozed" },
  { id: "sent", labelKey: "webmail.sent", defaultLabel: "Sent" },
  { id: "drafts", labelKey: "webmail.drafts", defaultLabel: "Drafts" },
  { id: "archive", labelKey: "webmail.archive", defaultLabel: "Archive" },
  { id: "spam", labelKey: "webmail.spam", defaultLabel: "Spam" },
  { id: "trash", labelKey: "webmail.trash", defaultLabel: "Trash" },
];

const FOLDER_ICONS: Record<BuiltinMailFolderId, React.ReactNode> = {
  unified: <Layers className="w-4 h-4" />,
  inbox: <Inbox className="w-4 h-4" />,
  starred: <Star className="w-4 h-4" />,
  snoozed: <Clock className="w-4 h-4" />,
  sent: <Send className="w-4 h-4" />,
  drafts: <FileText className="w-4 h-4" />,
  archive: <Archive className="w-4 h-4" />,
  spam: <ShieldAlert className="w-4 h-4" />,
  trash: <Trash2 className="w-4 h-4" />,
};

interface MailFolderSidebarProps {
  readonly mailAccounts: MailAccount[];
  readonly activeAccount: MailAccount | undefined;
  readonly unifiedAccountFilterId: string | null;
  readonly unifiedCountsByAccount: Record<string, number>;
  readonly activeFolder: MailFolderId;
  readonly activeTagId: string | null;
  readonly activeSmartFolderId: string | null;
  readonly folderCounts: Record<string, number>;
  readonly smartFolderCounts: Record<string, number>;
  readonly customFolders: CustomFolder[];
  readonly smartFolders: SmartFolder[];
  readonly tags: MailTag[];
  readonly userProfile: UserProfile;
  readonly storagePercent: number;
  readonly isOnline: boolean;
  readonly offlineQueueCount: number;
  readonly onOpenCompose: () => void;
  readonly onSelectAccount: (accId: string) => void;
  readonly onSelectUnifiedAccountFilter: (accId: string | null) => void;
  readonly onSelectFolder: (folderId: MailFolderId) => void;
  readonly onSelectTag: (tagId: string) => void;
  readonly onSelectSmartFolder: (sfId: string) => void;
  readonly onOpenSmartFolderModal: () => void;
  readonly onDeleteSmartFolder: (id: string) => void;
  readonly onCreateCustomFolder: (name: string) => void;
  readonly onDropToFolder: (e: React.DragEvent, folder: MailFolderId) => void;
  readonly onDropToTag: (e: React.DragEvent, tagId: string) => void;
}

const NAV_ACTIVE_CLS =
  "bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950/60 dark:text-blue-300";
const NAV_IDLE_CLS =
  "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/60";

function resolveFolderBtnClass(isDragOver: boolean, isActive: boolean): string {
  if (isDragOver) {
    return "ring-2 ring-blue-500 bg-blue-50 dark:bg-blue-950/60";
  }
  return isActive
    ? NAV_ACTIVE_CLS
    : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70";
}

export function MailFolderSidebar({
  mailAccounts,
  activeAccount,
  unifiedAccountFilterId,
  unifiedCountsByAccount,
  activeFolder,
  activeTagId,
  activeSmartFolderId,
  folderCounts,
  smartFolderCounts,
  customFolders,
  smartFolders,
  tags,
  userProfile,
  storagePercent,
  isOnline,
  offlineQueueCount,
  onOpenCompose,
  onSelectAccount,
  onSelectUnifiedAccountFilter,
  onSelectFolder,
  onSelectTag,
  onSelectSmartFolder,
  onOpenSmartFolderModal,
  onDeleteSmartFolder,
  onCreateCustomFolder,
  onDropToFolder,
  onDropToTag,
}: MailFolderSidebarProps) {
  const { t } = useTranslation();
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showNewFolderForm, setShowNewFolderForm] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  return (
    <div className="flex flex-col h-full bg-slate-50/70 dark:bg-slate-900/40">
      <div className="px-4 pt-3 pb-2 relative">
        <button
          type="button"
          data-testid="account-switcher-btn"
          onClick={() => setShowAccountMenu((v) => !v)}
          className="w-full min-h-10 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-left hover:border-blue-400"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeAccount?.email || userProfile.email || "SparkMail"}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono truncate">
              {activeAccount?.server
                ? `${activeAccount.server} · ${activeAccount.providerLabel}`
                : (activeAccount?.providerLabel ?? "SparkMail Engine")}
            </p>
          </div>
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        {showAccountMenu && (
          <div className="absolute left-4 right-4 top-14 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-1.5 space-y-1">
            {mailAccounts.map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => {
                  onSelectAccount(acc.id);
                  setShowAccountMenu(false);
                }}
                className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between gap-2 ${
                  activeAccount?.id === acc.id
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-semibold"
                    : "hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span className="truncate">{acc.email}</span>
                <span className="font-mono text-[10px]">{acc.unreadBadge}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="px-4 pb-3">
        <button
          type="button"
          onClick={onOpenCompose}
          className="w-full min-h-11 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
        >
          <Edit3 className="w-4 h-4" />
          <span>{t("webmail.compose", { defaultValue: "Compose" })}</span>
        </button>
      </div>

      <nav
        className="flex-1 overflow-y-auto px-3 space-y-5"
        aria-label="Mail Folders"
      >
        <div className="space-y-0.5">
          {BUILTIN_MAIL_FOLDERS.map((folder) => {
            const count = folderCounts[folder.id] ?? 0;
            const isActive =
              !activeTagId &&
              !activeSmartFolderId &&
              activeFolder === folder.id;
            const dropKey = `folder:${folder.id}`;
            return (
              <div key={folder.id}>
                <button
                  type="button"
                  data-drop-folder={folder.id}
                  onClick={() => onSelectFolder(folder.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverTarget(dropKey);
                  }}
                  onDragLeave={() => setDragOverTarget(null)}
                  onDrop={(e) => {
                    setDragOverTarget(null);
                    onDropToFolder(e, folder.id);
                  }}
                  className={`w-full min-h-10 px-3 py-1.5 rounded-xl flex items-center justify-between text-sm transition-all ${resolveFolderBtnClass(
                    dragOverTarget === dropKey,
                    isActive,
                  )}`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {FOLDER_ICONS[folder.id]}
                    <span className="truncate">
                      {t(folder.labelKey, {
                        defaultValue: folder.defaultLabel,
                      })}
                    </span>
                  </span>
                  {count > 0 && (
                    <span className="text-xs font-mono tabular-nums px-1.5 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800">
                      {count}
                    </span>
                  )}
                </button>

                {folder.id === "unified" &&
                  activeFolder === "unified" &&
                  !activeTagId &&
                  !activeSmartFolderId && (
                    <div className="pl-5 pr-1 py-1 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => onSelectUnifiedAccountFilter(null)}
                        className={`w-full px-2 py-1 rounded-lg text-xs text-left flex justify-between ${
                          unifiedAccountFilterId === null
                            ? "font-semibold text-blue-700 dark:text-blue-300"
                            : "text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        <span>All Accounts</span>
                        <span className="font-mono">{count}</span>
                      </button>
                      {mailAccounts.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => onSelectUnifiedAccountFilter(acc.id)}
                          className={`w-full px-2 py-1 rounded-lg text-xs text-left flex justify-between ${
                            unifiedAccountFilterId === acc.id
                              ? "font-semibold text-blue-700 dark:text-blue-300"
                              : "text-slate-600 dark:text-slate-400"
                          }`}
                        >
                          <span className="truncate">{acc.name}</span>
                          <span className="font-mono">
                            {unifiedCountsByAccount[acc.id] ?? 0}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
              </div>
            );
          })}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between px-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Smart Folders
            </span>
            <button
              type="button"
              data-testid="add-smart-folder-btn"
              onClick={onOpenSmartFolderModal}
              aria-label="Add Smart Folder"
              className="min-h-6 min-w-6 inline-flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>
          </div>
          {smartFolders.map((sf) => (
            <div key={sf.id} className="group flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelectSmartFolder(sf.id)}
                className={`flex-1 min-w-0 min-h-9 px-3 py-1 rounded-xl flex items-center justify-between text-xs ${
                  activeSmartFolderId === sf.id ? NAV_ACTIVE_CLS : NAV_IDLE_CLS
                }`}
              >
                <span className="truncate flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: sf.color }}
                  />
                  <span className="truncate">{sf.name}</span>
                </span>
                <span className="font-mono text-[11px]">
                  {smartFolderCounts[sf.id] ?? 0}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteSmartFolder(sf.id)}
                aria-label={`Delete ${sf.name}`}
                className="opacity-0 group-hover:opacity-100 min-h-6 min-w-6 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-red-500"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between px-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Custom Folders
            </span>
            <button
              type="button"
              onClick={() => setShowNewFolderForm((v) => !v)}
              aria-label="Add Custom Folder"
              className="min-h-6 min-w-6 inline-flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>
          {showNewFolderForm && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newFolderName.trim()) return;
                onCreateCustomFolder(newFolderName.trim());
                setNewFolderName("");
                setShowNewFolderForm(false);
              }}
              className="px-2 pb-1 flex gap-1"
            >
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Folder name..."
                className="flex-1 min-w-0 h-8 px-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <button
                type="submit"
                className="h-8 px-2 text-xs font-semibold bg-blue-600 text-white rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
          {customFolders.map((cf) => (
            <button
              key={cf.id}
              type="button"
              onClick={() => onSelectFolder(cf.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => onDropToFolder(e, cf.id)}
              className={`w-full min-h-9 px-3 py-1 rounded-xl flex items-center justify-between text-xs ${
                activeFolder === cf.id && !activeTagId && !activeSmartFolderId
                  ? NAV_ACTIVE_CLS
                  : NAV_IDLE_CLS
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <Folder className="w-3.5 h-3.5" />
                <span className="truncate">{cf.name}</span>
              </span>
              {(folderCounts[cf.id] ?? 0) > 0 && (
                <span className="font-mono text-[11px]">
                  {folderCounts[cf.id]}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="space-y-1 pb-2">
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Labels
          </p>
          {tags.map((tag) => (
            <button
              key={tag.id}
              type="button"
              onClick={() => onSelectTag(tag.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => onDropToTag(e, tag.id)}
              className={`w-full min-h-9 px-3 py-1 rounded-xl flex items-center gap-2 text-xs ${
                activeTagId === tag.id ? NAV_ACTIVE_CLS : NAV_IDLE_CLS
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                style={{ backgroundColor: tag.color }}
              />
              <span className="truncate">{tag.name}</span>
            </button>
          ))}
        </div>
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-600 dark:text-slate-400">
            Quota
          </span>
          <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
            {(userProfile.quotaUsedMb / 1024).toFixed(1)} /{" "}
            {(userProfile.quotaTotalMb / 1024).toFixed(0)} GB
          </span>
        </div>
        <progress
          value={storagePercent}
          max={100}
          aria-label="Storage quota"
          className="block h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800 accent-blue-600 [&::-webkit-progress-bar]:bg-slate-200 dark:[&::-webkit-progress-bar]:bg-slate-800 [&::-webkit-progress-value]:bg-blue-600 [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:bg-blue-600"
        />
        {!isOnline && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400">
            Offline Mode · {offlineQueueCount} queued
          </p>
        )}
      </div>
    </div>
  );
}

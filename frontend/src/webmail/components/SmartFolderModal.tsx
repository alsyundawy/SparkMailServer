import React, { useState } from "react";
import { FolderSearch, Sparkles, X } from "lucide-react";
import type { MailTag, SmartFolder, SmartFolderCriteria } from "../types";

const SMART_FOLDER_COLORS = [
  "#2563EB",
  "#059669",
  "#D97706",
  "#DC2626",
  "#4F46E5",
];

interface SmartFolderModalProps {
  readonly isOpen: boolean;
  readonly tags: MailTag[];
  readonly initialCriteria?: SmartFolderCriteria;
  readonly onClose: () => void;
  readonly onSave: (folder: Omit<SmartFolder, "id">) => void;
}

export function SmartFolderModal(props: SmartFolderModalProps) {
  if (!props.isOpen) return null;
  const resetKey = `${props.initialCriteria?.query ?? ""}-${props.initialCriteria?.tagId ?? ""}`;
  return <SmartFolderModalInner key={resetKey} {...props} />;
}

function SmartFolderModalInner({
  tags,
  initialCriteria,
  onClose,
  onSave,
}: SmartFolderModalProps) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(SMART_FOLDER_COLORS[0]);
  const [query, setQuery] = useState(initialCriteria?.query ?? "");
  const [senderContains, setSenderContains] = useState(
    initialCriteria?.senderContains ?? "",
  );
  const [tagId, setTagId] = useState(initialCriteria?.tagId ?? "");
  const [onlyUnread, setOnlyUnread] = useState(
    Boolean(initialCriteria?.onlyUnread),
  );
  const [onlyStarred, setOnlyStarred] = useState(
    Boolean(initialCriteria?.onlyStarred),
  );
  const [onlyWithAttachments, setOnlyWithAttachments] = useState(
    Boolean(initialCriteria?.onlyWithAttachments),
  );
  const [onlyFlagged, setOnlyFlagged] = useState(
    Boolean(initialCriteria?.onlyFlagged),
  );
  const [error, setError] = useState("");

  const handleSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Enter a Smart Folder name.");
      return;
    }
    const hasCriterion =
      query.trim().length > 0 ||
      senderContains.trim().length > 0 ||
      tagId.length > 0 ||
      onlyUnread ||
      onlyStarred ||
      onlyWithAttachments ||
      onlyFlagged;

    if (!hasCriterion) {
      setError("Select at least one search criterion.");
      return;
    }

    onSave({
      name: trimmedName,
      color,
      criteria: {
        query: query.trim() || undefined,
        senderContains: senderContains.trim() || undefined,
        tagId: tagId || undefined,
        onlyUnread: onlyUnread || undefined,
        onlyStarred: onlyStarred || undefined,
        onlyWithAttachments: onlyWithAttachments || undefined,
        onlyFlagged: onlyFlagged || undefined,
      },
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-folder-modal-title"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2
            id="smart-folder-modal-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2"
          >
            <FolderSearch className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Create Smart Folder
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close smart folder dialog"
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label
                htmlFor="sf-name"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Smart Folder Name
              </label>
              <input
                id="sf-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
                placeholder="e.g. Unread Finance"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                Badge Color
              </span>
              <div className="flex items-center gap-2 h-[42px]">
                {SMART_FOLDER_COLORS.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    aria-label={`Select color ${swatch}`}
                    className={`w-6 h-6 rounded-[4px] transition-transform ${
                      color === swatch
                        ? "ring-2 ring-offset-2 ring-blue-600 scale-110"
                        : ""
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sf-query"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Keyword (Subject / Body)
              </label>
              <input
                id="sf-query"
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setError("");
                }}
                placeholder="Zimbra, Invoice, PO..."
                className="w-full min-h-[40px] px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="sf-sender"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Sender Contains
              </label>
              <input
                id="sf-sender"
                type="text"
                value={senderContains}
                onChange={(e) => {
                  setSenderContains(e.target.value);
                  setError("");
                }}
                placeholder="Name or sender domain..."
                className="w-full min-h-[40px] px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="sf-tag"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Label Filter
            </label>
            <select
              id="sf-tag"
              value={tagId}
              onChange={(e) => {
                setTagId(e.target.value);
                setError("");
              }}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
            >
              <option value="">All Labels</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyUnread}
                onChange={(e) => {
                  setOnlyUnread(e.target.checked);
                  setError("");
                }}
                className="w-4 h-4 rounded accent-blue-600"
              />
              <span>Unread Only</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyStarred}
                onChange={(e) => {
                  setOnlyStarred(e.target.checked);
                  setError("");
                }}
                className="w-4 h-4 rounded accent-blue-600"
              />
              <span>Starred Only</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyWithAttachments}
                onChange={(e) => {
                  setOnlyWithAttachments(e.target.checked);
                  setError("");
                }}
                className="w-4 h-4 rounded accent-blue-600"
              />
              <span>Has Attachments</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyFlagged}
                onChange={(e) => {
                  setOnlyFlagged(e.target.checked);
                  setError("");
                }}
                className="w-4 h-4 rounded accent-blue-600"
              />
              <span>Follow-Up Flagged</span>
            </label>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              Save Smart Folder
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useMemo, useState } from "react";
import { Download, Upload, X } from "lucide-react";
import type {
  CustomFolder,
  MailFolderId,
  MailMessage,
  StoredMailFolder,
} from "../types";
import {
  buildMboxContent,
  exportFolderToMbox,
  filterMessagesByFolderForMbox,
  parseImportedEmailContent,
  SAMPLE_MBOX_IMPORT,
} from "../utils/emailPortability";

interface EmailPortabilityModalProps {
  readonly isOpen: boolean;
  readonly activeFolderId?: MailFolderId;
  readonly activeFolderLabel: string;
  readonly activeFolderMessages: MailMessage[];
  readonly selectedMessages: MailMessage[];
  readonly allMessages: MailMessage[];
  readonly customFolders: CustomFolder[];
  readonly onImportMessages: (
    imported: MailMessage[],
    targetFolder: StoredMailFolder,
  ) => void;
  readonly onExportFolderToMbox?: (folderId: MailFolderId) => void;
  readonly onNotify: (msg: string) => void;
  readonly onClose: () => void;
}

const EXPORTABLE_BUILTIN_FOLDERS: Array<{ id: MailFolderId; label: string }> = [
  { id: "inbox", label: "Inbox" },
  { id: "starred", label: "Starred" },
  { id: "snoozed", label: "Snoozed" },
  { id: "sent", label: "Sent" },
  { id: "drafts", label: "Drafts" },
  { id: "archive", label: "Archive" },
  { id: "spam", label: "Spam" },
  { id: "trash", label: "Trash" },
];

export function EmailPortabilityModal(props: EmailPortabilityModalProps) {
  if (!props.isOpen) return null;
  const resetKey = `${props.activeFolderId ?? "inbox"}-${props.selectedMessages.length}`;
  return <EmailPortabilityModalInner key={resetKey} {...props} />;
}

function EmailPortabilityModalInner({
  activeFolderId = "inbox",
  activeFolderLabel,
  selectedMessages,
  allMessages,
  customFolders,
  onImportMessages,
  onExportFolderToMbox,
  onNotify,
  onClose,
}: EmailPortabilityModalProps) {
  const [tab, setTab] = useState<"import" | "export">("import");
  const [targetFolder, setTargetFolder] = useState<StoredMailFolder>("inbox");
  const [rawInput, setRawInput] = useState("");
  const [fileName, setFileName] = useState("import.eml");
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploadedMessages, setUploadedMessages] = useState<
    MailMessage[] | null
  >(null);
  const [exportScope, setExportScope] = useState<"folder" | "selected" | "all">(
    () => (selectedMessages.length > 0 ? "selected" : "folder"),
  );
  const [exportFolderId, setExportFolderId] =
    useState<MailFolderId>(activeFolderId);

  const parsedPreview = useMemo(() => {
    if (uploadedMessages) {
      return uploadedMessages.map((msg) => ({ ...msg, folder: targetFolder }));
    }
    return rawInput.trim()
      ? parseImportedEmailContent(rawInput, fileName, targetFolder)
      : [];
  }, [uploadedMessages, rawInput, fileName, targetFolder]);

  const exportFolderMessages = useMemo(
    () => filterMessagesByFolderForMbox(allMessages, exportFolderId),
    [allMessages, exportFolderId],
  );

  const exportFolderDisplayLabel = useMemo(() => {
    const builtin = EXPORTABLE_BUILTIN_FOLDERS.find(
      (f) => f.id === exportFolderId,
    );
    if (builtin) return builtin.label;
    const custom = customFolders.find((f) => f.id === exportFolderId);
    return custom?.name ?? activeFolderLabel;
  }, [exportFolderId, customFolders, activeFolderLabel]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setFileError(null);
    try {
      const aggregated: MailMessage[] = [];
      const rawSegments: string[] = [];
      for (const file of files) {
        const content = await file.text();
        rawSegments.push(content.trim());
        aggregated.push(
          ...parseImportedEmailContent(content, file.name, targetFolder),
        );
      }
      setFileName(files.length === 1 ? files[0].name : `${files.length} files`);
      setRawInput(rawSegments.filter(Boolean).join("\n\n"));
      setUploadedMessages(files.length === 1 ? null : aggregated);
      if (aggregated.length === 0) {
        setFileError(
          "No valid .eml or .mbox messages found in selected files.",
        );
      }
    } catch {
      setFileError("Failed to read uploaded files.");
    } finally {
      e.target.value = "";
    }
  };

  let exportTargetMessages = exportFolderMessages;
  if (exportScope === "selected") {
    exportTargetMessages = selectedMessages;
  } else if (exportScope === "all") {
    exportTargetMessages = allMessages;
  } else {
    // Keep exportFolderMessages
  }

  const handleExportMbox = () => {
    if (exportTargetMessages.length === 0) {
      onNotify("No messages to export in this scope.");
      return;
    }
    if (exportScope === "folder") {
      if (onExportFolderToMbox) {
        onExportFolderToMbox(exportFolderId);
      } else {
        const res = exportFolderToMbox(exportFolderId, allMessages, {
          folderLabel: exportFolderDisplayLabel,
        });
        onNotify(
          `Exported ${res.messageCount} messages from ${exportFolderDisplayLabel}.`,
        );
      }
      onClose();
      return;
    }
    const content = buildMboxContent(exportTargetMessages);
    const blob = new Blob([content], {
      type: "application/mbox;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = exportScope === "all" ? "all-mailbox" : "selected-messages";
    a.href = url;
    a.download = `webmail-${slug}-${new Date().toISOString().slice(0, 10)}.mbox`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${exportTargetMessages.length} messages to .mbox.`);
    onClose();
  };

  return (
    <div
      data-testid="email-portability-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-portability-title"
    >
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2
              id="email-portability-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Import &amp; Export Email (.eml / .mbox)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Import RFC-822/MBOX files or export folder archives.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import/export dialog"
            className="min-h-[38px] min-w-[38px] -mr-1.5 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 flex items-center gap-2 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            data-testid="portability-tab-import"
            onClick={() => setTab("import")}
            className={`pb-2.5 px-2 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 ${
              tab === "import"
                ? "border-blue-600 text-blue-600 dark:text-blue-400"
                : "border-transparent text-slate-500"
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Import (.eml / .mbox)
          </button>
          <button
            type="button"
            data-testid="portability-tab-export"
            onClick={() => setTab("export")}
            className={`pb-2.5 px-2 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 ${
              tab === "export"
                ? "border-blue-600 text-blue-600 dark:text-blue-400"
                : "border-transparent text-slate-500"
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            Bulk Export (.mbox)
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === "import" ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="import-folder-select"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Destination Folder
                  </label>
                  <select
                    id="import-folder-select"
                    data-testid="import-folder-select"
                    value={targetFolder}
                    onChange={(e) =>
                      setTargetFolder(e.target.value as StoredMailFolder)
                    }
                    className="w-full min-h-[40px] px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  >
                    <option value="inbox">Inbox</option>
                    <option value="archive">Archive</option>
                    <option value="drafts">Drafts</option>
                    <option value="sent">Sent</option>
                    {customFolders.map((cf) => (
                      <option key={cf.id} value={cf.id}>
                        Folder: {cf.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="import-file-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Select Files (.eml / .mbox)
                  </label>
                  <input
                    id="import-file-input"
                    data-testid="import-file-input"
                    type="file"
                    multiple
                    accept=".eml,.mbox,.txt"
                    onChange={(e) => void handleFileUpload(e)}
                    className="w-full text-xs text-slate-600 dark:text-slate-300"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="import-raw-textarea"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Or Paste RFC-822 / MBOX Source
                  </label>
                  <button
                    type="button"
                    data-testid="import-load-sample"
                    onClick={() => {
                      setFileName("sample-archive.mbox");
                      setUploadedMessages(null);
                      setFileError(null);
                      setRawInput(SAMPLE_MBOX_IMPORT);
                    }}
                    className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Load Sample .mbox
                  </button>
                </div>
                <textarea
                  id="import-raw-textarea"
                  data-testid="import-raw-textarea"
                  rows={5}
                  value={rawInput}
                  onChange={(e) => {
                    setUploadedMessages(null);
                    setFileError(null);
                    setRawInput(e.target.value);
                  }}
                  placeholder="From: sender@domain.co.id\nSubject: Sample Email"
                  className="w-full p-3 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                />
              </div>

              {fileError && (
                <p
                  role="alert"
                  data-testid="import-file-error"
                  className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 text-xs text-red-700"
                >
                  {fileError}
                </p>
              )}

              {parsedPreview.length > 0 && (
                <div
                  data-testid="import-preview-summary"
                  className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 space-y-2"
                >
                  <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    Ready to import: {parsedPreview.length} message(s) (
                    {fileName})
                  </p>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-600 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="import-confirm-btn"
                  disabled={parsedPreview.length === 0}
                  onClick={() => {
                    if (parsedPreview.length === 0) return;
                    onImportMessages(parsedPreview, targetFolder);
                    onClose();
                  }}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-xl inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import ({parsedPreview.length})</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2.5">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="flex items-center gap-2.5 text-xs font-medium">
                      <input
                        type="radio"
                        name="exportScope"
                        checked={exportScope === "folder"}
                        onChange={() => setExportScope("folder")}
                        className="accent-blue-600"
                      />
                      Export Folder ({exportFolderDisplayLabel})
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {exportFolderMessages.length} msgs
                    </span>
                  </label>
                  {exportScope === "folder" && (
                    <select
                      data-testid="export-folder-select"
                      value={exportFolderId}
                      onChange={(e) => {
                        setExportScope("folder");
                        setExportFolderId(e.target.value as MailFolderId);
                      }}
                      className="w-full min-h-[36px] px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                    >
                      {EXPORTABLE_BUILTIN_FOLDERS.map((bf) => (
                        <option key={bf.id} value={bf.id}>
                          {bf.label}
                        </option>
                      ))}
                      {customFolders.map((cf) => (
                        <option key={cf.id} value={cf.id}>
                          Folder: {cf.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <span className="flex items-center gap-2.5 text-xs font-medium">
                    <input
                      type="radio"
                      name="exportScope"
                      disabled={selectedMessages.length === 0}
                      checked={exportScope === "selected"}
                      onChange={() => setExportScope("selected")}
                      className="accent-blue-600"
                    />
                    Selected Messages
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {selectedMessages.length} msgs
                  </span>
                </label>

                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <span className="flex items-center gap-2.5 text-xs font-medium">
                    <input
                      type="radio"
                      name="exportScope"
                      checked={exportScope === "all"}
                      onChange={() => setExportScope("all")}
                      className="accent-blue-600"
                    />
                    Entire Mailbox (All Folders)
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {allMessages.length} msgs
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-600 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="export-mbox-btn"
                  disabled={exportTargetMessages.length === 0}
                  onClick={handleExportMbox}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-xl inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .mbox ({exportTargetMessages.length})</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

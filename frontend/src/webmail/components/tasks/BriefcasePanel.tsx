import React, { useMemo, useState } from "react";
import {
  FileText,
  FolderOpen,
  Link2,
  Share2,
  Trash2,
  Upload,
} from "lucide-react";
import type { BriefcaseCategory } from "../../types";
import { useWebmail } from "../../WebmailContext";

export function BriefcasePanel() {
  const ctx = useWebmail();
  const { briefcaseFiles, userProfile } = ctx.state;

  const [fileCategory, setFileCategory] = useState<BriefcaseCategory>("all");
  const [newFileName, setNewFileName] = useState("");
  const [newFileCategory, setNewFileCategory] =
    useState<Exclude<BriefcaseCategory, "all">>("dokumen");
  const [fileError, setFileError] = useState("");

  const filteredFiles = useMemo(() => {
    if (fileCategory === "all") return briefcaseFiles;
    return briefcaseFiles.filter((f) => f.category === fileCategory);
  }, [briefcaseFiles, fileCategory]);

  const handleUploadFile = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (newFileName.trim().length < 3) {
      setFileError("Enter a valid filename (minimum 3 characters).");
      return;
    }
    const cleanName = newFileName.trim();
    const parts = cleanName.split(".");
    const ext =
      parts.length > 1 ? (parts.at(-1) ?? "FILE").toUpperCase() : "FILE";
    ctx.addBriefcaseFile({
      name: cleanName,
      category: newFileCategory,
      sizeLabel: "1.2 MB",
      sizeMb: 1.2,
      updatedAt: new Date().toISOString(),
      owner: userProfile.name,
      sharedWith: ["Internal Team"],
      extension: ext,
    });
    setNewFileName("");
    setFileError("");
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleUploadFile}
        noValidate
        className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6">
            <input
              type="text"
              value={newFileName}
              onChange={(e) => {
                setNewFileName(e.target.value);
                setFileError("");
              }}
              aria-label="Briefcase filename"
              placeholder="Filename (e.g. Architecture_Brief.pdf)"
              className="w-full min-h-10.5 px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
            />
          </div>
          <div className="sm:col-span-3">
            <select
              aria-label="Briefcase category"
              value={newFileCategory}
              onChange={(e) =>
                setNewFileCategory(
                  e.target.value as Exclude<BriefcaseCategory, "all">,
                )
              }
              className="w-full min-h-10.5 px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
            >
              <option value="dokumen">Documents</option>
              <option value="presentasi">Presentations</option>
              <option value="arsip">Archives</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              className="w-full min-h-10.5 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>Save File</span>
            </button>
          </div>
        </div>
        {fileError && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {fileError}
          </p>
        )}
      </form>

      <div className="flex items-center gap-2 overflow-x-auto">
        {(
          [
            { id: "all", label: "All Files" },
            { id: "dokumen", label: "Documents" },
            { id: "presentasi", label: "Presentations" },
            { id: "arsip", label: "Archives" },
          ] as const
        ).map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setFileCategory(cat.id)}
            className={`min-h-9 px-3.5 py-1.5 text-xs font-medium rounded-xl whitespace-nowrap shrink-0 ${
              fileCategory === cat.id
                ? "bg-slate-900 text-white dark:bg-blue-600"
                : "bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-400"
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80">
        {filteredFiles.length === 0 ? (
          <div className="py-12 text-center">
            <FolderOpen className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto mb-2" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No files in this category.
            </p>
          </div>
        ) : (
          filteredFiles.map((file) => (
            <div
              key={file.id}
              className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-950"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{file.name}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
                    {file.extension} · {file.sizeLabel} · Owner: {file.owner}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void ctx.createBriefcaseShareLink(file.id, file.name)
                  }
                  className="min-h-9 px-2.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-800 inline-flex items-center gap-1"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Copy Link</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    ctx.openCompose({
                      mode: "new",
                      subject: `Shared Briefcase File: ${file.name}`,
                      body: `Sharing Briefcase file "${file.name}" (${file.sizeLabel}).`,
                    })
                  }
                  className="min-h-9 px-2.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-800 inline-flex items-center gap-1"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Email</span>
                </button>
                <button
                  type="button"
                  onClick={() => ctx.deleteBriefcaseFile(file.id)}
                  aria-label={`Delete ${file.name}`}
                  className="min-h-9 min-w-9 flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

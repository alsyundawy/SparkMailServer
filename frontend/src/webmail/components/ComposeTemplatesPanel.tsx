import { useState } from "react";
import { FileText, Pencil, Plus, Search } from "lucide-react";
import type { CannedResponse } from "../types";
import {
  filterEmailTemplates,
  resolveTemplateKind,
} from "../utils/templateLogic";

interface ComposeTemplatesMenuProps {
  readonly cannedResponses: CannedResponse[];
  readonly currentSubject: string;
  readonly onInsertTemplate: (
    resp: CannedResponse,
    mode: "replace" | "append",
  ) => void;
  readonly onUpdateTemplate?: (
    id: string,
    patch: Partial<Omit<CannedResponse, "id">>,
  ) => void;
  readonly onSaveTemplate?: (tpl: {
    title: string;
    category: string;
    subject?: string;
    body: string;
  }) => void;
  readonly getPlainForSave: () => string;
  readonly onCloseMenu: () => void;
}

const INPUT_SM_CLS =
  "w-full h-7 px-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100";

export function ComposeTemplatesMenu({
  cannedResponses,
  currentSubject,
  onInsertTemplate,
  onUpdateTemplate,
  onSaveTemplate,
  getPlainForSave,
  onCloseMenu,
}: ComposeTemplatesMenuProps) {
  const [templateKindFilter, setTemplateKindFilter] = useState<
    "all" | "reply" | "draft"
  >("all");
  const [templateSearch, setTemplateSearch] = useState("");
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [editTplTitle, setEditTplTitle] = useState("");
  const [editTplSubject, setEditTplSubject] = useState("");
  const [editTplBody, setEditTplBody] = useState("");
  const [showQuickSaveTpl, setShowQuickSaveTpl] = useState(false);
  const [quickTplTitle, setQuickTplTitle] = useState("");
  const [quickTplCategory, setQuickTplCategory] = useState("General");
  const [quickTplError, setQuickTplError] = useState("");

  const replyTemplatesCount = cannedResponses.filter(
    (item) => resolveTemplateKind(item) === "reply",
  ).length;
  const draftTemplatesCount = cannedResponses.filter(
    (item) => resolveTemplateKind(item) === "draft",
  ).length;

  const filteredTemplates = filterEmailTemplates(
    cannedResponses,
    templateSearch,
    "all",
    templateKindFilter,
  );

  const handleSaveInlineEditedTemplate = (resp: CannedResponse) => {
    if (!onUpdateTemplate) return;
    if (editTplTitle.trim().length < 2 || editTplBody.trim().length < 3) return;
    onUpdateTemplate(resp.id, {
      title: editTplTitle.trim(),
      subject: editTplSubject.trim() || undefined,
      body: editTplBody.trim(),
    });
    setEditingTplId(null);
  };

  const handleQuickSaveAsTemplate = () => {
    if (!onSaveTemplate) return;
    const derivedPlain = getPlainForSave();
    const sigIdx = derivedPlain.indexOf("\n--\n");
    const mainWithoutSig = (
      sigIdx >= 0 ? derivedPlain.slice(0, sigIdx) : derivedPlain
    ).trim();
    if (quickTplTitle.trim().length < 2) {
      setQuickTplError("Template title must be at least 2 characters.");
      return;
    }
    if (mainWithoutSig.length < 3) {
      setQuickTplError("Write message body before saving template.");
      return;
    }
    onSaveTemplate({
      title: quickTplTitle.trim(),
      category: quickTplCategory.trim() || "General",
      subject: currentSubject.trim() || undefined,
      body: mainWithoutSig,
    });
    setQuickTplTitle("");
    setQuickTplCategory("General");
    setQuickTplError("");
    setShowQuickSaveTpl(false);
  };

  return (
    <div
      data-testid="compose-templates-menu"
      className="absolute right-0 sm:left-0 top-10 z-30 w-[min(22rem,calc(100vw-3rem))] sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-2.5 space-y-2"
    >
      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">
        {(
          [
            { id: "all", label: `All (${cannedResponses.length})` },
            { id: "reply", label: `Replies (${replyTemplatesCount})` },
            { id: "draft", label: `Drafts (${draftTemplatesCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`compose-tpl-tab-${tab.id}`}
            onClick={() => setTemplateKindFilter(tab.id)}
            className={`py-1 px-2 rounded-md transition-colors ${
              templateKindFilter === tab.id
                ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={templateSearch}
          onChange={(e) => setTemplateSearch(e.target.value)}
          placeholder="Search reply or draft templates..."
          aria-label="Search email templates"
          className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
        />
      </div>

      <div className="max-h-60 overflow-y-auto space-y-1">
        {filteredTemplates.length === 0 ? (
          <p className="px-2.5 py-3 text-xs text-center text-slate-500 dark:text-slate-400">
            No matching templates found.
          </p>
        ) : (
          filteredTemplates.map((resp) => {
            if (editingTplId === resp.id) {
              return (
                <div
                  key={resp.id}
                  data-testid={`compose-template-edit-form-${resp.id}`}
                  className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-blue-300 dark:border-blue-800 space-y-1.5"
                >
                  <input
                    type="text"
                    value={editTplTitle}
                    onChange={(e) => setEditTplTitle(e.target.value)}
                    placeholder="Template title"
                    className={INPUT_SM_CLS}
                  />
                  <input
                    type="text"
                    value={editTplSubject}
                    onChange={(e) => setEditTplSubject(e.target.value)}
                    placeholder="Template subject"
                    className={INPUT_SM_CLS}
                  />
                  <textarea
                    rows={3}
                    value={editTplBody}
                    onChange={(e) => setEditTplBody(e.target.value)}
                    placeholder="Template body"
                    className="w-full p-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingTplId(null)}
                      className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-400"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-testid={`compose-template-save-edit-${resp.id}`}
                      onClick={() => handleSaveInlineEditedTemplate(resp)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded"
                    >
                      Save
                    </button>
                  </div>
                </div>
              );
            }
            return (
              <div
                key={resp.id}
                className="group flex items-start justify-between gap-1.5 p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <button
                  type="button"
                  data-testid={`compose-template-item-${resp.id}`}
                  onClick={() => {
                    onInsertTemplate(resp, "replace");
                    onCloseMenu();
                  }}
                  className="flex-1 min-w-0 text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {resp.title}
                    </p>
                    <span className="text-[10px] font-medium text-blue-600 dark:text-blue-400 shrink-0">
                      {resp.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {resp.body}
                  </p>
                </button>
                {onUpdateTemplate && (
                  <button
                    type="button"
                    data-testid={`compose-template-edit-btn-${resp.id}`}
                    onClick={() => {
                      setEditingTplId(resp.id);
                      setEditTplTitle(resp.title);
                      setEditTplSubject(resp.subject ?? "");
                      setEditTplBody(resp.body);
                    }}
                    aria-label={`Edit template ${resp.title}`}
                    className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-md text-slate-400 hover:text-blue-600"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {onSaveTemplate && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          {showQuickSaveTpl ? (
            <div className="space-y-2 p-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <input
                type="text"
                value={quickTplTitle}
                onChange={(e) => {
                  setQuickTplTitle(e.target.value);
                  setQuickTplError("");
                }}
                placeholder="New template name..."
                className="w-full h-8 px-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={quickTplCategory}
                  onChange={(e) => setQuickTplCategory(e.target.value)}
                  placeholder="Category"
                  className="flex-1 min-w-0 h-8 px-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  data-testid="compose-confirm-save-template"
                  onClick={handleQuickSaveAsTemplate}
                  className="h-8 px-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shrink-0"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickSaveTpl(false);
                    setQuickTplError("");
                  }}
                  className="h-8 px-2 text-xs text-slate-500"
                >
                  Cancel
                </button>
              </div>
              {quickTplError && (
                <p
                  role="alert"
                  className="text-[11px] text-red-600 dark:text-red-400"
                >
                  {quickTplError}
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              data-testid="compose-save-as-template-btn"
              onClick={() => {
                setShowQuickSaveTpl(true);
                setQuickTplTitle(currentSubject.trim());
                setQuickTplError("");
              }}
              className="w-full px-2.5 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Save Current Draft as Template
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface UniversalTemplateQuickBarProps {
  readonly cannedResponses: CannedResponse[];
  readonly onSelectTemplate: (tpl: CannedResponse) => void;
}

export function UniversalTemplateQuickBar({
  cannedResponses,
  onSelectTemplate,
}: UniversalTemplateQuickBarProps) {
  const draftTemplates = cannedResponses.filter(
    (t) => resolveTemplateKind(t) === "draft",
  );
  const replyTemplates = cannedResponses.filter(
    (t) => resolveTemplateKind(t) === "reply",
  );

  return (
    <div
      data-testid="compose-universal-template-bar"
      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
        <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
        <span>Universal Templates (Editable):</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 flex-1 sm:flex-initial justify-end">
        <select
          aria-label="Select universal draft template"
          data-testid="compose-quick-draft-template-select"
          defaultValue=""
          onChange={(e) => {
            const tpl = cannedResponses.find((c) => c.id === e.target.value);
            if (tpl) onSelectTemplate(tpl);
            e.target.value = "";
          }}
          className="min-h-[34px] max-w-[220px] px-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
        >
          <option value="" disabled>
            Draft Templates ({draftTemplates.length})...
          </option>
          {draftTemplates.map((tpl) => (
            <option key={tpl.id} value={tpl.id}>
              {tpl.title}
            </option>
          ))}
        </select>

        <select
          aria-label="Select universal reply template"
          data-testid="compose-quick-reply-template-select"
          defaultValue=""
          onChange={(e) => {
            const tpl = cannedResponses.find((c) => c.id === e.target.value);
            if (tpl) onSelectTemplate(tpl);
            e.target.value = "";
          }}
          className="min-h-[34px] max-w-[220px] px-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
        >
          <option value="" disabled>
            Reply Templates ({replyTemplates.length})...
          </option>
          {replyTemplates.map((tpl) => (
            <option key={tpl.id} value={tpl.id}>
              {tpl.title}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

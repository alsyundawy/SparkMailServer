import React, { useMemo, useState } from "react";
import {
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
} from "lucide-react";
import type { CannedResponse } from "../../types";
import {
  filterEmailTemplates,
  resolveTemplateKind,
  validateEmailTemplate,
} from "../../utils/templateLogic";
import { useWebmail } from "../../WebmailContext";

const INPUT_CLS =
  "w-full min-h-10 px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100";

export function IdentitiesTemplatesTab() {
  const ctx = useWebmail();
  const { identities, cannedResponses } = ctx.state;

  const [idLabel, setIdLabel] = useState("");
  const [idName, setIdName] = useState("");
  const [idEmail, setIdEmail] = useState("");
  const [idSig, setIdSig] = useState("");
  const [idError, setIdError] = useState("");

  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [tplTitle, setTplTitle] = useState("");
  const [tplKind, setTplKind] = useState<"reply" | "draft">("reply");
  const [tplCategory, setTplCategory] = useState("General");
  const [tplSubject, setTplSubject] = useState("");
  const [tplBody, setTplBody] = useState("");
  const [tplError, setTplError] = useState("");
  const [tplSearch, setTplSearch] = useState("");
  const [tplKindFilter, setTplKindFilter] = useState<"all" | "reply" | "draft">(
    "all",
  );

  const filteredTemplates = useMemo(
    () =>
      filterEmailTemplates(cannedResponses, tplSearch, "all", tplKindFilter),
    [cannedResponses, tplSearch, tplKindFilter],
  );

  const handleAddIdentity = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!idName.trim() || !idEmail.trim().includes("@")) {
      setIdError("Enter display name and valid email address.");
      return;
    }
    void ctx
      .addIdentity({
        label: idLabel.trim() || "Alias",
        displayName: idName.trim(),
        email: idEmail.trim(),
        organization: ctx.state.userProfile.organization,
        signature: idSig.trim() || `${idName.trim()}\n${idEmail.trim()}`,
      })
      .catch(() => undefined);
    setIdLabel("");
    setIdName("");
    setIdEmail("");
    setIdSig("");
    setIdError("");
  };

  const handleSaveTemplate = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validation = validateEmailTemplate({
      title: tplTitle,
      body: tplBody,
    });
    if (!validation.valid) {
      setTplError(
        validation.errors.title ??
          validation.errors.body ??
          "Invalid template fields.",
      );
      return;
    }
    if (editingTplId) {
      ctx.updateTemplate(editingTplId, {
        title: tplTitle.trim(),
        kind: tplKind,
        category: tplCategory.trim() || "General",
        subject: tplSubject.trim() || undefined,
        body: tplBody.trim(),
      });
    } else {
      ctx.addTemplate({
        title: tplTitle.trim(),
        category:
          tplKind === "draft"
            ? `Draft · ${tplCategory.trim() || "General"}`
            : tplCategory.trim() || "General",
        subject: tplSubject.trim() || undefined,
        body: tplBody.trim(),
      });
    }
    setEditingTplId(null);
    setTplTitle("");
    setTplSubject("");
    setTplBody("");
    setTplError("");
  };

  const startEditTemplate = (tpl: CannedResponse) => {
    setEditingTplId(tpl.id);
    setTplTitle(tpl.title);
    setTplKind(resolveTemplateKind(tpl));
    setTplCategory(tpl.category);
    setTplSubject(tpl.subject ?? "");
    setTplBody(tpl.body);
    setTplError("");
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-blue-600" />
          <h2 className="text-base font-semibold">
            Sender Identities ({identities.length})
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {identities.map((ident) => (
            <div
              key={ident.id}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-blue-600">
                  {ident.label}
                </span>
                {ident.isDefault ? (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">
                    Default
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-label={`Delete identity ${ident.email}`}
                    onClick={() =>
                      void ctx.deleteIdentity(ident.id).catch(() => undefined)
                    }
                    className="min-h-7 min-w-7 inline-flex items-center justify-center text-slate-400 hover:text-red-600 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-sm font-semibold truncate">
                {ident.displayName}
              </p>
              <p className="text-xs font-mono text-slate-500 truncate">
                {ident.email}
              </p>
            </div>
          ))}
        </div>

        <form
          onSubmit={handleAddIdentity}
          noValidate
          className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2.5"
        >
          <input
            type="text"
            value={idLabel}
            onChange={(e) => setIdLabel(e.target.value)}
            placeholder="Label (e.g. Support)"
            className={INPUT_CLS}
          />
          <input
            type="text"
            value={idName}
            onChange={(e) => setIdName(e.target.value)}
            placeholder="Display Name"
            className={INPUT_CLS}
          />
          <input
            type="email"
            value={idEmail}
            onChange={(e) => setIdEmail(e.target.value)}
            placeholder="alias@example.com"
            className={INPUT_CLS}
          />
          <button
            type="submit"
            className="min-h-10 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Identity</span>
          </button>
          {idError && (
            <p role="alert" className="sm:col-span-4 text-xs text-red-600">
              {idError}
            </p>
          )}
        </form>
      </section>

      <section className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-semibold">
              Canned Responses &amp; Universal Draft Templates (
              {cannedResponses.length})
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {(["all", "reply", "draft"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setTplKindFilter(kind)}
                className={`min-h-8 px-2.5 rounded-lg text-xs font-medium capitalize ${
                  tplKindFilter === kind
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-slate-900 text-slate-600"
                }`}
              >
                {kind}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleSaveTemplate}
          noValidate
          className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              data-testid="tpl-title-input"
              value={tplTitle}
              onChange={(e) => setTplTitle(e.target.value)}
              placeholder="Template title..."
              className={`${INPUT_CLS} sm:col-span-4`}
            />
            <select
              data-testid="tpl-kind-select"
              value={tplKind}
              onChange={(e) => setTplKind(e.target.value as "reply" | "draft")}
              className={`${INPUT_CLS} sm:col-span-2`}
            >
              <option value="reply">Reply</option>
              <option value="draft">Draft</option>
            </select>
            <input
              type="text"
              data-testid="tpl-category-input"
              value={tplCategory}
              onChange={(e) => setTplCategory(e.target.value)}
              placeholder="Category"
              className={`${INPUT_CLS} sm:col-span-2`}
            />
            <input
              type="text"
              data-testid="tpl-subject-input"
              value={tplSubject}
              onChange={(e) => setTplSubject(e.target.value)}
              placeholder="Default subject (optional)"
              className={`${INPUT_CLS} sm:col-span-4`}
            />
          </div>
          <textarea
            rows={3}
            data-testid="tpl-body-input"
            value={tplBody}
            onChange={(e) => setTplBody(e.target.value)}
            placeholder="Template body text..."
            className={INPUT_CLS}
          />
          {tplError && (
            <p role="alert" className="text-xs text-red-600">
              {tplError}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            {editingTplId && (
              <button
                type="button"
                onClick={() => {
                  setEditingTplId(null);
                  setTplTitle("");
                  setTplSubject("");
                  setTplBody("");
                }}
                className="min-h-9 px-3 text-xs text-slate-500"
              >
                Cancel Edit
              </button>
            )}
            <button
              type="submit"
              className="min-h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
            >
              {editingTplId ? "Update Template" : "Save Template"}
            </button>
          </div>
        </form>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={tplSearch}
            onChange={(e) => setTplSearch(e.target.value)}
            placeholder="Filter saved templates..."
            className={`${INPUT_CLS} pl-9`}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-95 overflow-y-auto pr-1">
          {filteredTemplates.map((tpl) => (
            <div
              key={tpl.id}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-col justify-between gap-2"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold truncate">{tpl.title}</p>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                    {tpl.category}
                  </span>
                </div>
                <p className="text-xs text-slate-500 line-clamp-2 mt-1">
                  {tpl.body}
                </p>
              </div>
              <div className="flex items-center justify-end gap-1">
                <button
                  type="button"
                  onClick={() => startEditTemplate(tpl)}
                  aria-label={`Edit ${tpl.title}`}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => ctx.deleteTemplate(tpl.id)}
                  aria-label={`Delete ${tpl.title}`}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

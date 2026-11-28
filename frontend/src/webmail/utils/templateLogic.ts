import type { CannedResponse } from "../types";

export interface TemplateValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateEmailTemplate(input: {
  title: string;
  body: string;
}): TemplateValidationResult {
  const errors: Record<string, string> = {};
  const cleanTitle = input.title.trim();
  const cleanBody = input.body.trim();

  if (cleanTitle.length < 2) {
    errors.title = "Judul template minimal 2 karakter.";
  }
  if (cleanBody.length < 3) {
    errors.body = "Isi cuplikan email wajib diisi (minimal 3 karakter).";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function resolveTemplateKind(
  item: Pick<CannedResponse, "kind" | "category">,
): "reply" | "draft" {
  if (item.kind === "draft" || item.kind === "reply") {
    return item.kind;
  }
  return item.category.trim().toLowerCase().startsWith("draf")
    ? "draft"
    : "reply";
}

export function filterEmailTemplates(
  templates: CannedResponse[],
  query: string,
  category = "all",
  kindFilter: "all" | "reply" | "draft" = "all",
): CannedResponse[] {
  const q = query.trim().toLowerCase();
  return templates.filter((item) => {
    if (kindFilter !== "all" && resolveTemplateKind(item) !== kindFilter) {
      return false;
    }
    if (
      category !== "all" &&
      item.category.toLowerCase() !== category.toLowerCase()
    ) {
      return false;
    }
    if (!q) return true;
    const haystack = [item.title, item.category, item.subject ?? "", item.body]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function getTemplateCategories(templates: CannedResponse[]): string[] {
  const seen = new Map<string, string>();
  for (const item of templates) {
    const clean = item.category.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, clean);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, "id"));
}

export function applyTemplateToDraft(params: {
  currentSubject: string;
  currentBody: string;
  template: Pick<CannedResponse, "subject" | "body">;
  mode?: "append" | "replace";
}): { subject: string; body: string } {
  const { currentSubject, currentBody, template, mode = "append" } = params;

  const sigMatch = /\n--\n[\s\S]*$/.exec(currentBody);
  const signatureBlock = sigMatch ? sigMatch[0] : "";
  const mainBody = signatureBlock
    ? currentBody.slice(0, currentBody.length - signatureBlock.length).trim()
    : currentBody.trim();

  const templateBody = template.body.trim();
  const nextMain =
    mode === "replace" || !mainBody
      ? templateBody
      : `${mainBody}\n\n${templateBody}`;

  const nextBody = signatureBlock ? `${nextMain}\n${signatureBlock}` : nextMain;

  const templateSubject = template.subject?.trim() ?? "";
  const nextSubject =
    templateSubject && (mode === "replace" || !currentSubject.trim())
      ? templateSubject
      : currentSubject;

  return {
    subject: nextSubject,
    body: nextBody,
  };
}

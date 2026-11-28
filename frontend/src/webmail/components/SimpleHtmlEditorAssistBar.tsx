import React from "react";
import { Check } from "lucide-react";
import type {
  AutocorrectChange,
  CompletionSuggestion,
} from "../utils/writingAssistant";

interface SimpleHtmlEditorAssistBarProps {
  readonly id: string;
  readonly isListening: boolean;
  readonly speechNotice: string;
  readonly interimTranscript: string;
  readonly dictationLang: "id-ID" | "en-US";
  readonly onClearSpeechNotice: () => void;
  readonly showLinkBar: boolean;
  readonly linkText: string;
  readonly linkUrl: string;
  readonly linkError: string;
  readonly onChangeLinkText: (value: string) => void;
  readonly onChangeLinkUrl: (value: string) => void;
  readonly onInsertLink: (e: React.SyntheticEvent) => void;
  readonly completionSuggestion: CompletionSuggestion | null;
  readonly typoSuggestions: AutocorrectChange[];
  readonly lastAutoCorrection: AutocorrectChange | null;
  readonly onAcceptCompletion: () => void;
  readonly onApplySingleCorrection: (change: AutocorrectChange) => void;
  readonly onApplyAllAutocorrections: () => void;
  readonly onClearLastCorrection: () => void;
}

export function SimpleHtmlEditorAssistBar({
  id,
  isListening,
  speechNotice,
  interimTranscript,
  dictationLang,
  onClearSpeechNotice,
  showLinkBar,
  linkText,
  linkUrl,
  linkError,
  onChangeLinkText,
  onChangeLinkUrl,
  onInsertLink,
  completionSuggestion,
  typoSuggestions,
  lastAutoCorrection,
  onAcceptCompletion,
  onApplySingleCorrection,
  onApplyAllAutocorrections,
  onClearLastCorrection,
}: SimpleHtmlEditorAssistBarProps) {
  const dictLangLabel =
    dictationLang === "id-ID" ? "Bahasa Indonesia" : "English";
  const listeningStatusText = interimTranscript
    ? `Listening (${dictationLang}): "${interimTranscript}"`
    : `Listening (${dictLangLabel})...`;

  return (
    <>
      {(isListening || speechNotice) && (
        <div
          role="status"
          aria-live="polite"
          data-testid={`${id}-speech-status`}
          className={`px-3 py-1.5 border-b text-xs flex items-center justify-between gap-2 ${
            isListening
              ? "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300"
              : "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-200"
          }`}
        >
          <span className="truncate">
            {isListening ? listeningStatusText : speechNotice}
          </span>
          {!isListening && (
            <button
              type="button"
              onClick={onClearSpeechNotice}
              className="text-[11px] font-semibold underline shrink-0"
            >
              Close
            </button>
          )}
        </div>
      )}

      {showLinkBar && (
        <div className="px-3 py-2 bg-slate-100/80 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              value={linkText}
              onChange={(e) => onChangeLinkText(e.target.value)}
              placeholder="Link label (optional)"
              aria-label="Link text"
              className="flex-1 min-w-[120px] min-h-[34px] px-2.5 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => onChangeLinkUrl(e.target.value)}
              placeholder="https://example.co.id"
              aria-label="Link URL"
              className="flex-1 min-w-[160px] min-h-[34px] px-2.5 py-1 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={onInsertLink}
              className="min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
            >
              Insert
            </button>
          </div>
          {linkError && (
            <p
              role="alert"
              className="text-[11px] text-red-600 dark:text-red-400"
            >
              {linkError}
            </p>
          )}
        </div>
      )}

      {(completionSuggestion ||
        typoSuggestions.length > 0 ||
        lastAutoCorrection) && (
        <div className="px-3 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
          {completionSuggestion && (
            <div
              data-testid={`${id}-completion-bar`}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <span className="text-slate-600 dark:text-slate-300 min-w-0 truncate">
                <span className="font-semibold text-blue-700 dark:text-blue-400">
                  Autocomplete:
                </span>{" "}
                <span className="text-slate-400">
                  {completionSuggestion.matchedPrefix}
                </span>
                <strong className="font-medium text-slate-900 dark:text-slate-100">
                  {completionSuggestion.suffix}
                </strong>
              </span>
              <button
                type="button"
                data-testid={`${id}-accept-completion`}
                onClick={onAcceptCompletion}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-950 whitespace-nowrap shrink-0"
              >
                Accept (Tab)
              </button>
            </div>
          )}

          {typoSuggestions.length > 0 && (
            <div
              data-testid={`${id}-autocorrect-bar`}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Autocorrect:
                </span>
                {typoSuggestions.slice(0, 4).map((item) => (
                  <button
                    key={item.from}
                    type="button"
                    onClick={() => onApplySingleCorrection(item)}
                    className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 font-medium transition-colors"
                  >
                    <span className="line-through opacity-70">{item.from}</span>{" "}
                    → <span>{item.to}</span>
                  </button>
                ))}
              </div>
              {typoSuggestions.length > 1 && (
                <button
                  type="button"
                  onClick={onApplyAllAutocorrections}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 whitespace-nowrap shrink-0"
                >
                  Fix All
                </button>
              )}
            </div>
          )}

          {typoSuggestions.length === 0 &&
            lastAutoCorrection &&
            !completionSuggestion && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-400">
                <span className="inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  Corrected: “{lastAutoCorrection.from}” → “
                  {lastAutoCorrection.to}”
                </span>
                <button
                  type="button"
                  onClick={onClearLastCorrection}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  Dismiss
                </button>
              </div>
            )}
        </div>
      )}
    </>
  );
}

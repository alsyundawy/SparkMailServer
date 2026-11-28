import React from "react";
import {
  Bold,
  FileText,
  Italic,
  Link2,
  List,
  ListOrdered,
  Mic,
  MicOff,
  Quote,
  RemoveFormatting,
  SpellCheck,
  Underline,
  Wand2,
} from "lucide-react";

interface SimpleHtmlEditorToolbarProps {
  readonly id: string;
  readonly ariaLabel: string;
  readonly btnSize: string;
  readonly isPlainTextFormat: boolean;
  readonly showLinkBar: boolean;
  readonly isListening: boolean;
  readonly dictationLang: "id-ID" | "en-US";
  readonly autocorrectEnabled: boolean;
  readonly completionEnabled: boolean;
  readonly extraToolbar?: React.ReactNode;
  readonly onExecCommand: (command: string, value?: string) => void;
  readonly onToggleLinkBar: () => void;
  readonly onClearFormatting: () => void;
  readonly onToggleDictation: () => void;
  readonly onToggleDictationLang: () => void;
  readonly onToggleAutocorrect: () => void;
  readonly onToggleCompletion: () => void;
  readonly onSelectFormat: (format: "html" | "plaintext") => void;
}

const TOOLBAR_ICON_BTN_IDLE =
  "flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800";

export function SimpleHtmlEditorToolbar({
  id,
  ariaLabel,
  btnSize,
  isPlainTextFormat,
  showLinkBar,
  isListening,
  dictationLang,
  autocorrectEnabled,
  completionEnabled,
  extraToolbar,
  onExecCommand,
  onToggleLinkBar,
  onClearFormatting,
  onToggleDictation,
  onToggleDictationLang,
  onToggleAutocorrect,
  onToggleCompletion,
  onSelectFormat,
}: SimpleHtmlEditorToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label={`Toolbar editor HTML ${ariaLabel}`}
      className="flex items-center flex-wrap gap-0.5 px-2 py-1.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 rounded-t-xl"
    >
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onExecCommand("bold")}
        disabled={isPlainTextFormat}
        aria-label="Bold"
        title={isPlainTextFormat ? "Enable HTML for Bold" : "Bold"}
        className={`${btnSize} ${TOOLBAR_ICON_BTN_IDLE}`}
      >
        <Bold className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onExecCommand("italic")}
        disabled={isPlainTextFormat}
        aria-label="Italic"
        title={isPlainTextFormat ? "Enable HTML for Italic" : "Italic"}
        className={`${btnSize} ${TOOLBAR_ICON_BTN_IDLE}`}
      >
        <Italic className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onExecCommand("underline")}
        disabled={isPlainTextFormat}
        aria-label="Underline"
        title={isPlainTextFormat ? "Enable HTML for Underline" : "Underline"}
        className={`${btnSize} ${TOOLBAR_ICON_BTN_IDLE}`}
      >
        <Underline className="w-3.5 h-3.5" />
      </button>

      <div
        className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1"
        aria-hidden="true"
      />

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onExecCommand("insertUnorderedList")}
        aria-label="Bullet list"
        title="Bullet List"
        className={`${btnSize} ${TOOLBAR_ICON_BTN_IDLE}`}
      >
        <List className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onExecCommand("insertOrderedList")}
        aria-label="Numbered list"
        title="Numbered List"
        className={`${btnSize} ${TOOLBAR_ICON_BTN_IDLE}`}
      >
        <ListOrdered className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onExecCommand("formatBlock", "blockquote")}
        aria-label="Insert quote"
        title="Blockquote"
        className={`${btnSize} ${TOOLBAR_ICON_BTN_IDLE}`}
      >
        <Quote className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onToggleLinkBar}
        aria-label="Insert link"
        aria-expanded={showLinkBar}
        title="Insert Link"
        className={`${btnSize} flex items-center justify-center rounded-lg transition-colors ${
          showLinkBar
            ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
            : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        }`}
      >
        <Link2 className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClearFormatting}
        aria-label="Clear formatting"
        title="Clear HTML Formatting"
        className={`${btnSize} ${TOOLBAR_ICON_BTN_IDLE}`}
      >
        <RemoveFormatting className="w-3.5 h-3.5" />
      </button>

      <div
        className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1"
        aria-hidden="true"
      />

      <button
        type="button"
        data-testid={`${id}-dictate-btn`}
        onClick={onToggleDictation}
        aria-pressed={isListening}
        aria-label={
          isListening ? "Stop voice dictation" : "Start voice dictation"
        }
        className={`min-h-[34px] px-2 flex items-center gap-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
          isListening
            ? "bg-red-600 text-white"
            : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        }`}
      >
        {isListening ? (
          <MicOff className="w-3.5 h-3.5 animate-pulse" />
        ) : (
          <Mic className="w-3.5 h-3.5" />
        )}
        <span>{isListening ? "Stop" : "Dictate"}</span>
      </button>

      <button
        type="button"
        onClick={onToggleDictationLang}
        aria-label={`Dictation language: ${dictationLang}`}
        className="min-h-[34px] px-1.5 rounded-lg text-[10px] font-mono font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800"
      >
        {dictationLang === "id-ID" ? "ID" : "EN"}
      </button>

      <button
        type="button"
        data-testid={`${id}-autocorrect-toggle`}
        onClick={onToggleAutocorrect}
        aria-pressed={autocorrectEnabled}
        aria-label="Toggle autocorrect"
        title={`Autocorrect: ${autocorrectEnabled ? "On" : "Off"}`}
        className={`${btnSize} flex items-center justify-center rounded-lg transition-colors ${
          autocorrectEnabled
            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
            : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
        }`}
      >
        <SpellCheck className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        data-testid={`${id}-completion-toggle`}
        onClick={onToggleCompletion}
        aria-pressed={completionEnabled}
        aria-label="Toggle inline text completion"
        title={`Inline Completion (Tab): ${completionEnabled ? "On" : "Off"}`}
        className={`${btnSize} flex items-center justify-center rounded-lg transition-colors ${
          completionEnabled
            ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
            : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
        }`}
      >
        <Wand2 className="w-3.5 h-3.5" />
      </button>

      <div
        className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1"
        aria-hidden="true"
      />

      <div
        role="group"
        aria-label="Email writing format"
        className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5"
      >
        <button
          type="button"
          data-testid={`${id}-format-html`}
          onClick={() => onSelectFormat("html")}
          aria-pressed={!isPlainTextFormat}
          aria-label="HTML Format (Default)"
          className={`min-h-[30px] px-2 flex items-center gap-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
            isPlainTextFormat
              ? "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100"
              : "bg-blue-600 text-white shadow-xs"
          }`}
        >
          <span>HTML</span>
        </button>
        <button
          type="button"
          data-testid={`${id}-format-plaintext`}
          onClick={() => onSelectFormat("plaintext")}
          aria-pressed={isPlainTextFormat}
          aria-label="Plain Text Format"
          className={`min-h-[30px] px-2 flex items-center gap-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
            isPlainTextFormat
              ? "bg-blue-600 text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100"
          }`}
        >
          <FileText className="w-3 h-3" />
          <span>Plain Text</span>
        </button>
      </div>

      {extraToolbar && (
        <>
          <div
            className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1"
            aria-hidden="true"
          />
          {extraToolbar}
        </>
      )}
    </div>
  );
}

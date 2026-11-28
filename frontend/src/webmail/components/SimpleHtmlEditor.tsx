import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  isSafeEmailUrl,
  plainTextToSimpleHtml,
  sanitizeEmailHtml,
  stripHtmlToPlainText,
} from "../utils/webmailLogic";
import {
  applyAutocorrectToText,
  findAutocorrectSuggestions,
  getInlineCompletion,
  type AutocorrectChange,
} from "../utils/writingAssistant";
import { SimpleHtmlEditorAssistBar } from "./SimpleHtmlEditorAssistBar";
import { SimpleHtmlEditorToolbar } from "./SimpleHtmlEditorToolbar";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function hydrateEditorSafely(target: HTMLElement, rawHtml: string): void {
  const safeHtml = sanitizeEmailHtml(rawHtml);
  const parsed = new DOMParser().parseFromString(safeHtml, "text/html");
  target.replaceChildren(
    ...Array.from(parsed.body.childNodes, (n) => document.importNode(n, true)),
  );
}

interface SimpleHtmlEditorProps {
  readonly id?: string;
  readonly valueHtml: string;
  readonly onChange: (html: string, plainText: string) => void;
  readonly placeholder?: string;
  readonly compact?: boolean;
  readonly ariaLabel?: string;
  readonly assistantMode?: "compose" | "reply";
  readonly defaultFormat?: "html" | "plaintext";
  readonly extraToolbar?: React.ReactNode;
}

function replaceSpecificWord(text: string, from: string, to: string): string {
  const escaped = from.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`\\b${escaped}\\b`), to);
}

function extractTrailingAsciiWord(prefix: string): string | null {
  const end = prefix.length;
  let start = end;
  while (start > 0 && /[A-Za-z]/.test(prefix[start - 1])) {
    start -= 1;
  }
  return start < end ? prefix.slice(start, end) : null;
}

function applyModernRangeFormat(
  container: HTMLElement,
  command: string,
  _value?: string,
): void {
  const tagMap: Record<string, string> = {
    bold: "strong",
    italic: "em",
    underline: "u",
    formatBlock: "blockquote",
  };
  const tag = tagMap[command];
  if (!tag) {
    const listTag = command === "insertOrderedList" ? "ol" : "ul";
    const list = document.createElement(listTag);
    const li = document.createElement("li");
    li.textContent = "List item";
    list.appendChild(li);
    container.appendChild(list);
    return;
  }
  const selection = window.getSelection();
  if (
    !selection ||
    selection.rangeCount === 0 ||
    !container.contains(selection.anchorNode)
  ) {
    const wrapper = document.createElement(tag);
    wrapper.textContent = container.textContent || "Text";
    container.appendChild(wrapper);
    return;
  }
  const range = selection.getRangeAt(0);
  const wrapper = document.createElement(tag);
  if (range.collapsed) {
    wrapper.textContent = "Text";
    range.insertNode(wrapper);
  } else {
    wrapper.appendChild(range.extractContents());
    range.insertNode(wrapper);
  }
  selection.removeAllRanges();
  const nextRange = document.createRange();
  nextRange.selectNodeContents(wrapper);
  nextRange.collapse(false);
  selection.addRange(nextRange);
}

export function SimpleHtmlEditor({
  id = "rich-editor",
  valueHtml,
  onChange,
  placeholder = "Write your message...",
  compact = false,
  ariaLabel = "HTML Editor",
  assistantMode = "compose",
  defaultFormat = "html",
  extraToolbar,
}: SimpleHtmlEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastEmittedHtmlRef = useRef<string>("");
  const valueHtmlRef = useRef<string>(valueHtml);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const autocorrectTimerRef = useRef<number | null>(null);

  const [editorFormat, setEditorFormat] = useState<"html" | "plaintext">(
    defaultFormat,
  );
  const [showLinkBar, setShowLinkBar] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");
  const [linkText, setLinkText] = useState("");
  const [linkError, setLinkError] = useState("");
  const [autocorrectEnabled, setAutocorrectEnabled] = useState(true);
  const [completionEnabled, setCompletionEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [dictationLang, setDictationLang] = useState<"id-ID" | "en-US">(
    "id-ID",
  );
  const [interimTranscript, setInterimTranscript] = useState("");
  const [speechNotice, setSpeechNotice] = useState("");
  const [lastAutoCorrection, setLastAutoCorrection] =
    useState<AutocorrectChange | null>(null);

  const isPlainTextFormat = editorFormat === "plaintext";

  useEffect(() => {
    valueHtmlRef.current = valueHtml;
  }, [valueHtml]);

  useEffect(() => {
    if (isPlainTextFormat) return;
    const el = editorRef.current;
    if (!el) return;
    if (valueHtml === lastEmittedHtmlRef.current && el.innerHTML !== "") return;
    hydrateEditorSafely(el, valueHtml);
    lastEmittedHtmlRef.current = valueHtml;
  }, [valueHtml, isPlainTextFormat]);

  useEffect(() => {
    return () => {
      if (autocorrectTimerRef.current !== null) {
        window.clearTimeout(autocorrectTimerRef.current);
      }
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup stop errors
      }
    };
  }, []);

  const plainText = useMemo(() => stripHtmlToPlainText(valueHtml), [valueHtml]);

  const typoSuggestions = useMemo(() => {
    if (!autocorrectEnabled || plainText.length < 3) return [];
    return findAutocorrectSuggestions(plainText);
  }, [autocorrectEnabled, plainText]);

  const completionSuggestion = useMemo(() => {
    if (!completionEnabled) return null;
    return getInlineCompletion(plainText, assistantMode);
  }, [completionEnabled, plainText, assistantMode]);

  const emitFromEditor = () => {
    const el = editorRef.current;
    if (!el) return;
    const cleaned = sanitizeEmailHtml(el.innerHTML);
    lastEmittedHtmlRef.current = cleaned;
    onChange(cleaned, stripHtmlToPlainText(cleaned));
  };

  const insertPlainTextAtCursor = (textChunk: string) => {
    if (!textChunk) return;
    if (isPlainTextFormat) {
      const currentPlain = stripHtmlToPlainText(valueHtmlRef.current);
      const needsSpace = currentPlain.length > 0 && !/\s$/.test(currentPlain);
      const nextPlain = `${currentPlain}${needsSpace ? " " : ""}${textChunk}`;
      const nextHtml = plainTextToSimpleHtml(nextPlain);
      lastEmittedHtmlRef.current = nextHtml;
      onChange(nextHtml, nextPlain);
      return;
    }

    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const node = document.createTextNode(textChunk);
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      el.appendChild(document.createTextNode(textChunk));
    }
    emitFromEditor();
  };

  const handleSingleCorrection = (change: AutocorrectChange) => {
    const nextPlain = replaceSpecificWord(plainText, change.from, change.to);
    const nextHtml = plainTextToSimpleHtml(nextPlain);
    lastEmittedHtmlRef.current = nextHtml;
    if (!isPlainTextFormat && editorRef.current) {
      hydrateEditorSafely(editorRef.current, nextHtml);
    }
    setLastAutoCorrection(change);
    onChange(nextHtml, nextPlain);
  };

  const handleApplyAllCorrections = () => {
    const res = applyAutocorrectToText(plainText);
    if (res.corrections.length === 0) return;
    const nextHtml = plainTextToSimpleHtml(res.text);
    lastEmittedHtmlRef.current = nextHtml;
    if (!isPlainTextFormat && editorRef.current) {
      hydrateEditorSafely(editorRef.current, nextHtml);
    }
    setLastAutoCorrection(res.corrections[0]);
    onChange(nextHtml, res.text);
  };

  const acceptCompletion = () => {
    if (!completionSuggestion) return;
    insertPlainTextAtCursor(completionSuggestion.suffix);
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab" && completionEnabled && completionSuggestion) {
      e.preventDefault();
      acceptCompletion();
      return;
    }
    const triggerKey =
      e.key === " " || e.key === "." || e.key === "," || e.key === "Enter";
    if (!autocorrectEnabled || !triggerKey) return;
    const selection = window.getSelection();
    if (
      !selection ||
      selection.rangeCount === 0 ||
      !selection.isCollapsed ||
      selection.anchorNode?.nodeType !== Node.TEXT_NODE
    ) {
      return;
    }
    const textNode = selection.anchorNode as Text;
    const offset = selection.anchorOffset;
    const word = extractTrailingAsciiWord(textNode.data.slice(0, offset));
    if (!word) return;
    const res = applyAutocorrectToText(word);
    if (res.corrections.length === 0 || res.text === word) return;
    const start = offset - word.length;
    textNode.data =
      textNode.data.slice(0, start) + res.text + textNode.data.slice(offset);
    const range = document.createRange();
    range.setStart(textNode, start + res.text.length);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    setLastAutoCorrection(res.corrections[0]);
    if (autocorrectTimerRef.current !== null) {
      window.clearTimeout(autocorrectTimerRef.current);
    }
    autocorrectTimerRef.current = window.setTimeout(() => emitFromEditor(), 0);
  };

  const handleToggleDictation = () => {
    setSpeechNotice("");
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      setIsListening(false);
      setInterimTranscript("");
      return;
    }
    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      setSpeechNotice(
        "Web Speech API is not supported in this browser. Use Chrome or Edge for dictation.",
      );
      return;
    }
    try {
      const recognition = new SpeechCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = dictationLang;
      recognition.onresult = (event) => {
        let finalChunk = "";
        let interimChunk = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const res = event.results[i];
          const chunk = res[0]?.transcript ?? "";
          if (res.isFinal) finalChunk += chunk;
          else interimChunk += chunk;
        }
        setInterimTranscript(interimChunk.trim());
        if (finalChunk.trim()) {
          const spoken = autocorrectEnabled
            ? applyAutocorrectToText(finalChunk.trim()).text
            : finalChunk.trim();
          insertPlainTextAtCursor(spoken);
        }
      };
      recognition.onerror = (event) => {
        setIsListening(false);
        setInterimTranscript("");
        setSpeechNotice(`Dictation stopped (${event.error}).`);
      };
      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript("");
      };
      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setSpeechNotice("Unable to start voice dictation.");
    }
  };

  const applyExecCommand = (command: string, value?: string) => {
    if (isPlainTextFormat) {
      const plainSnippets: Record<string, string> = {
        insertUnorderedList: "- List item",
        insertOrderedList: "1. First step",
        formatBlock: "> Quoted text",
      };
      const snippet = plainSnippets[command];
      if (!snippet) return;
      const currentPlain = stripHtmlToPlainText(valueHtml);
      const nextPlain = `${currentPlain}${currentPlain ? "\n" : ""}${snippet}`;
      const nextHtml = plainTextToSimpleHtml(nextPlain);
      lastEmittedHtmlRef.current = nextHtml;
      onChange(nextHtml, nextPlain);
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    applyModernRangeFormat(el, command, value);
    emitFromEditor();
  };

  const handleInsertLink = (e: React.SyntheticEvent) => {
    e.preventDefault();
    const trimmedUrl = linkUrl.trim();
    if (!isSafeEmailUrl(trimmedUrl)) {
      setLinkError(
        "Use a valid URL starting with https://, http://, or mailto:.",
      );
      return;
    }
    const displayLabel = linkText.trim() || trimmedUrl;
    const anchorHtml = sanitizeEmailHtml(
      `<a href="${trimmedUrl}">${displayLabel.replaceAll(/[<>]/g, "")}</a>`,
    );
    if (isPlainTextFormat) {
      const currentPlain = stripHtmlToPlainText(valueHtml);
      const plainLink =
        linkText.trim() && linkText.trim() !== trimmedUrl
          ? `${linkText.trim()} (${trimmedUrl})`
          : trimmedUrl;
      const nextPlain = `${currentPlain}${currentPlain ? " " : ""}${plainLink}`;
      const nextHtml = plainTextToSimpleHtml(nextPlain);
      lastEmittedHtmlRef.current = nextHtml;
      onChange(nextHtml, nextPlain);
    } else {
      const el = editorRef.current;
      if (el) {
        el.focus();
        const parsed = new DOMParser().parseFromString(anchorHtml, "text/html");
        const linkNode = parsed.body.firstChild;
        if (linkNode) {
          el.appendChild(document.importNode(linkNode, true));
        }
        emitFromEditor();
      }
    }
    setLinkUrl("https://");
    setLinkText("");
    setLinkError("");
    setShowLinkBar(false);
  };

  const handleClearFormatting = () => {
    const plain = stripHtmlToPlainText(valueHtml);
    const cleanHtml = plainTextToSimpleHtml(plain);
    lastEmittedHtmlRef.current = cleanHtml;
    if (!isPlainTextFormat && editorRef.current) {
      hydrateEditorSafely(editorRef.current, cleanHtml);
    }
    onChange(cleanHtml, plain);
  };

  const handleSelectFormat = (nextFormat: "html" | "plaintext") => {
    if (nextFormat === editorFormat) return;
    if (nextFormat === "plaintext") {
      if (!isPlainTextFormat) emitFromEditor();
      const cleanPlain = stripHtmlToPlainText(valueHtmlRef.current);
      const cleanHtml = plainTextToSimpleHtml(cleanPlain);
      lastEmittedHtmlRef.current = cleanHtml;
      setEditorFormat("plaintext");
      onChange(cleanHtml, cleanPlain);
      return;
    }
    const cleanPlain = stripHtmlToPlainText(valueHtmlRef.current);
    const safeHtml =
      sanitizeEmailHtml(valueHtmlRef.current) ||
      plainTextToSimpleHtml(cleanPlain);
    lastEmittedHtmlRef.current = "";
    setEditorFormat("html");
    onChange(safeHtml, stripHtmlToPlainText(safeHtml));
  };

  const btnSize = compact
    ? "min-h-[34px] min-w-[34px]"
    : "min-h-[36px] min-w-[36px]";

  return (
    <div
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 focus-within:ring-2 focus-within:ring-blue-600/30 focus-within:border-blue-600 transition-colors"
      data-testid={`${id}-editor`}
    >
      <SimpleHtmlEditorToolbar
        id={id}
        ariaLabel={ariaLabel}
        btnSize={btnSize}
        isPlainTextFormat={isPlainTextFormat}
        showLinkBar={showLinkBar}
        isListening={isListening}
        dictationLang={dictationLang}
        autocorrectEnabled={autocorrectEnabled}
        completionEnabled={completionEnabled}
        extraToolbar={extraToolbar}
        onExecCommand={applyExecCommand}
        onToggleLinkBar={() => {
          setShowLinkBar((v) => !v);
          setLinkError("");
        }}
        onClearFormatting={handleClearFormatting}
        onToggleDictation={handleToggleDictation}
        onToggleDictationLang={() =>
          setDictationLang((l) => (l === "id-ID" ? "en-US" : "id-ID"))
        }
        onToggleAutocorrect={() => setAutocorrectEnabled((v) => !v)}
        onToggleCompletion={() => setCompletionEnabled((v) => !v)}
        onSelectFormat={handleSelectFormat}
      />

      <SimpleHtmlEditorAssistBar
        id={id}
        isListening={isListening}
        speechNotice={speechNotice}
        interimTranscript={interimTranscript}
        dictationLang={dictationLang}
        onClearSpeechNotice={() => setSpeechNotice("")}
        showLinkBar={showLinkBar}
        linkText={linkText}
        linkUrl={linkUrl}
        linkError={linkError}
        onChangeLinkText={setLinkText}
        onChangeLinkUrl={(value) => {
          setLinkUrl(value);
          setLinkError("");
        }}
        onInsertLink={handleInsertLink}
        completionSuggestion={null}
        typoSuggestions={[]}
        lastAutoCorrection={null}
        onAcceptCompletion={acceptCompletion}
        onApplySingleCorrection={handleSingleCorrection}
        onApplyAllAutocorrections={handleApplyAllCorrections}
        onClearLastCorrection={() => setLastAutoCorrection(null)}
      />

      {isPlainTextFormat ? (
        <textarea
          id={id}
          data-testid={`${id}-plaintext-textarea`}
          rows={compact ? 4 : 7}
          value={plainText}
          onKeyDown={(e) => {
            if (e.key === "Tab" && completionEnabled && completionSuggestion) {
              e.preventDefault();
              acceptCompletion();
            }
          }}
          onChange={(e) => {
            const rawPlain = e.target.value;
            const nextHtml = plainTextToSimpleHtml(rawPlain);
            lastEmittedHtmlRef.current = nextHtml;
            onChange(nextHtml, rawPlain);
          }}
          aria-label={`${ariaLabel} (Plain Text)`}
          placeholder={placeholder}
          className="w-full p-3.5 text-sm leading-relaxed whitespace-pre-wrap break-words overflow-x-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-y"
        />
      ) : (
        <div className="relative">
          {plainText.length === 0 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-3.5 left-3.5 text-sm text-slate-400 select-none"
            >
              {placeholder}
            </span>
          )}
          <div
            ref={editorRef}
            id={id}
            role="textbox"
            aria-multiline="true"
            aria-label={ariaLabel}
            contentEditable
            suppressContentEditableWarning
            onKeyDown={handleEditorKeyDown}
            onInput={emitFromEditor}
            onBlur={emitFromEditor}
            onPaste={(e) => {
              e.preventDefault();
              const text = e.clipboardData.getData("text/plain");
              if (text) insertPlainTextAtCursor(text);
            }}
            className={`w-full p-3.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none overflow-y-auto [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:border-l-2 [&_blockquote]:border-blue-400 [&_blockquote]:pl-3 [&_blockquote]:italic [&_a]:text-blue-600 [&_a]:underline ${
              compact
                ? "min-h-[88px] max-h-[220px]"
                : "min-h-[168px] max-h-[320px]"
            }`}
          />
        </div>
      )}

      {(completionSuggestion ||
        typoSuggestions.length > 0 ||
        lastAutoCorrection) && (
        <SimpleHtmlEditorAssistBar
          id={id}
          isListening={false}
          speechNotice=""
          interimTranscript=""
          dictationLang={dictationLang}
          onClearSpeechNotice={() => undefined}
          showLinkBar={false}
          linkText=""
          linkUrl=""
          linkError=""
          onChangeLinkText={() => undefined}
          onChangeLinkUrl={() => undefined}
          onInsertLink={(e) => e.preventDefault()}
          completionSuggestion={completionSuggestion}
          typoSuggestions={typoSuggestions}
          lastAutoCorrection={lastAutoCorrection}
          onAcceptCompletion={acceptCompletion}
          onApplySingleCorrection={handleSingleCorrection}
          onApplyAllAutocorrections={handleApplyAllCorrections}
          onClearLastCorrection={() => setLastAutoCorrection(null)}
        />
      )}
    </div>
  );
}

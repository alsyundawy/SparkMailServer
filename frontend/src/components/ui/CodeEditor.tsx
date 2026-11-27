import React from "react";

interface CodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  language?: string;
  readOnly?: boolean;
  ariaLabel?: string;
  rows?: number;
}

/**
 * Offline-safe monospace config & Sieve code editor preserving consistent WCAG contrast in OLED Dark & Light themes.
 */
export const CodeEditor: React.FC<Readonly<CodeEditorProps>> = ({
  value,
  onChange,
  language = "ini",
  readOnly = false,
  ariaLabel = "Configuration editor",
  rows = 18,
}) => {
  return (
    <div className="rounded-lg border border-border-subtle bg-bg-canvas overflow-hidden">
      <div className="flex items-center justify-between border-b border-border-subtle bg-bg-elevated px-3 py-1.5 text-[11px] font-mono text-text-secondary">
        <span>{language.toUpperCase()}</span>
        <span className="tabular-nums">{value.split("\n").length} lines</span>
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        readOnly={readOnly}
        rows={rows}
        spellCheck={false}
        aria-label={ariaLabel}
        className="w-full resize-y bg-transparent p-3 font-mono text-xs leading-relaxed text-text-primary focus:outline-none"
      />
    </div>
  );
};

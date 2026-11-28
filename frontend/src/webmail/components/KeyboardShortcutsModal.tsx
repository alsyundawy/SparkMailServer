import { useEffect, useState } from "react";
import { Keyboard, RotateCcw, X } from "lucide-react";
import type { ShortcutActionId, ShortcutConfig } from "../types";
import {
  formatShortcutKeyLabel,
  SHORTCUT_ACTION_META,
} from "../utils/shortcutManager";

interface KeyboardShortcutsModalProps {
  readonly isOpen: boolean;
  readonly config: ShortcutConfig;
  readonly onToggleEnabled: () => void;
  readonly onRebindKey: (
    actionId: ShortcutActionId,
    rawKey: string,
  ) => string | null;
  readonly onResetDefaults: () => void;
  readonly onClose: () => void;
}

export function KeyboardShortcutsModal(props: KeyboardShortcutsModalProps) {
  if (!props.isOpen) return null;
  return <KeyboardShortcutsModalInner {...props} />;
}

function KeyboardShortcutsModalInner({
  config,
  onToggleEnabled,
  onRebindKey,
  onResetDefaults,
  onClose,
}: KeyboardShortcutsModalProps) {
  const [capturingActionId, setCapturingActionId] =
    useState<ShortcutActionId | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!capturingActionId) return undefined;
    const handleCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setCapturingActionId(null);
        setErrorMessage(null);
        return;
      }
      if (
        e.key === "Shift" ||
        e.key === "Control" ||
        e.key === "Alt" ||
        e.key === "Meta"
      ) {
        return;
      }
      const err = onRebindKey(capturingActionId, e.key);
      if (err) {
        setErrorMessage(err);
      } else {
        setErrorMessage(null);
        setCapturingActionId(null);
      }
    };
    window.addEventListener("keydown", handleCapture, true);
    return () => window.removeEventListener("keydown", handleCapture, true);
  }, [capturingActionId, onRebindKey]);

  return (
    <div
      data-testid="keyboard-shortcuts-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2
              id="shortcuts-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2"
            >
              <Keyboard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Keyboard Shortcuts Manager
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Click any shortcut key to assign a new key binding.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts modal"
            className="min-h-[38px] min-w-[38px] -mr-1.5 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              data-testid="shortcuts-master-toggle"
              checked={config.enabled}
              onChange={onToggleEnabled}
              className="w-4 h-4 rounded accent-blue-600"
            />
            Enable Global Keyboard Shortcuts
          </label>
          <button
            type="button"
            data-testid="shortcuts-reset-btn"
            onClick={() => {
              onResetDefaults();
              setCapturingActionId(null);
              setErrorMessage(null);
            }}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mx-5 mt-3 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
          >
            {errorMessage}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-2 divide-y divide-slate-100 dark:divide-slate-800">
          {SHORTCUT_ACTION_META.map((item) => {
            const isCapturing = capturingActionId === item.id;
            const currentKey = config.bindings[item.id];
            return (
              <div
                key={item.id}
                className="py-2.5 flex items-center justify-between gap-4 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    {item.label}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.description}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid={`shortcut-bind-${item.id}`}
                  disabled={!config.enabled}
                  onClick={() => {
                    setErrorMessage(null);
                    setCapturingActionId((prev) =>
                      prev === item.id ? null : item.id,
                    );
                  }}
                  className={`min-w-[44px] px-2.5 py-1.5 font-mono font-semibold text-[11px] rounded-lg border transition-colors shrink-0 disabled:opacity-40 ${
                    isCapturing
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {isCapturing
                    ? "Press key..."
                    : formatShortcutKeyLabel(currentKey)}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

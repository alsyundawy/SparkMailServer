import React, { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import i18n from "../../i18n/config";

interface ModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title?: React.ReactNode;
  readonly subtitle?: React.ReactNode;
  readonly titleBadge?: React.ReactNode;
  readonly children: React.ReactNode;
  readonly maxWidthClass?: string;
  readonly position?: "center" | "right";
  readonly closeOnBackdrop?: boolean;
  readonly closeLabel?: string;
  readonly panelClassName?: string;
}

const FOCUSABLE_SELECTOR = [
  'a[href]:not([disabled]):not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(",");

function trapFocusTab(panel: HTMLElement, e: KeyboardEvent): void {
  const focusables = Array.from(
    panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (focusables.length === 0) {
    e.preventDefault();
    panel.focus();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const outside = !panel.contains(document.activeElement);
  if (e.shiftKey) {
    if (document.activeElement === first || outside) {
      e.preventDefault();
      last.focus();
    }
    return;
  }
  if (document.activeElement === last || outside) {
    e.preventDefault();
    first.focus();
  }
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  titleBadge,
  children,
  maxWidthClass = "max-w-lg",
  position = "center",
  closeOnBackdrop = true,
  closeLabel,
  panelClassName = "",
}: ModalProps) {
  const effectiveCloseLabel = closeLabel ?? i18n.t("common.close");
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;

    const rafId = window.requestAnimationFrame(() => {
      if (!panel) return;
      const focusables =
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        panel.focus();
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && panel) {
        trapFocusTab(panel, e);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open]);

  if (!open) return null;

  const isDrawer = position === "right";
  const wrapperClass = isDrawer
    ? "fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm"
    : "fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-3 sm:p-4";
  const boxClass = isDrawer
    ? `relative w-full ${maxWidthClass} h-full max-h-screen max-h-dvh bg-bg-surface border-l border-border-subtle shadow-2xl overflow-y-auto overscroll-contain overflow-x-hidden p-4 sm:p-6 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.25rem,env(safe-area-inset-bottom))] text-text-primary outline-none ${panelClassName}`
    : `relative w-full ${maxWidthClass} max-h-[90vh] max-h-[90dvh] landscape-scroll-safe overflow-y-auto overscroll-contain overflow-x-hidden rounded-2xl border border-border-subtle bg-bg-surface p-4 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl text-text-primary outline-none ${panelClassName}`;

  return (
    <div
      className={wrapperClass}
      onMouseDown={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={boxClass}
      >
        {(title || titleBadge) && (
          <div className="flex items-start justify-between gap-3 mb-4 pb-3 border-b border-border-subtle">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {title && (
                  <h2
                    id={titleId}
                    className="text-base font-bold text-text-primary"
                  >
                    {title}
                  </h2>
                )}
                {titleBadge}
              </div>
              {subtitle && (
                <p className="text-xs text-text-secondary mt-0.5">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={effectiveCloseLabel}
              className="shrink-0 inline-flex items-center justify-center h-9 w-9 rounded-lg border border-border-subtle bg-bg-elevated text-text-secondary hover:text-text-primary transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void | Promise<void>;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly variant?: "danger" | "primary";
  readonly loading?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "danger",
  loading = false,
}: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-md">
      <p className="text-xs sm:text-sm text-text-secondary leading-relaxed mb-5">
        {description}
      </p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="px-4 py-2 min-h-[36px] rounded-lg border border-border-subtle bg-bg-elevated text-xs font-medium text-text-primary hover:bg-bg-card transition-colors disabled:opacity-50"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={() => void onConfirm()}
          disabled={loading}
          className={`px-4 py-2 min-h-[36px] rounded-lg text-xs font-semibold text-white transition-colors disabled:opacity-50 ${
            variant === "danger"
              ? "bg-red-700 hover:bg-red-800"
              : "bg-accent-primary hover:bg-accent-hover"
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

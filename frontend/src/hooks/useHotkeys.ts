import { useEffect } from "react";

export interface HotkeyBinding {
  readonly key: string;
  readonly metaOrCtrl?: boolean;
  readonly handler: () => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") {
    return true;
  }
  return target.isContentEditable;
}

export function useHotkeys(
  bindings: ReadonlyArray<HotkeyBinding>,
  enabled = true,
): void {
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const pressed = event.key.toLowerCase();
      for (const binding of bindings) {
        const wantMeta = binding.metaOrCtrl === true;
        const hasMeta = event.metaKey || event.ctrlKey;
        if (wantMeta !== hasMeta) {
          continue;
        }
        if (!wantMeta && isEditableElement(event.target)) {
          continue;
        }
        if (pressed === binding.key.toLowerCase()) {
          event.preventDefault();
          binding.handler();
          return;
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [bindings, enabled]);
}

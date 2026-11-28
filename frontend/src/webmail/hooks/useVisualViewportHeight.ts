import { useEffect } from "react";

/**
 * Keeps `--app-height` synced with `window.visualViewport.height` for mobile browsers
 * including Xiaomi HyperOS / MIUI virtual keyboards and foldable viewports.
 */
export function useVisualViewportHeight(): void {
  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const updateAppHeight = () => {
      const vpHeight = window.visualViewport?.height ?? window.innerHeight;
      if (vpHeight > 0) {
        document.documentElement.style.setProperty(
          "--app-height",
          `${Math.round(vpHeight)}px`,
        );
      }
    };

    updateAppHeight();
    window.addEventListener("resize", updateAppHeight, { passive: true });
    window.visualViewport?.addEventListener("resize", updateAppHeight, {
      passive: true,
    });
    window.visualViewport?.addEventListener("scroll", updateAppHeight, {
      passive: true,
    });

    return () => {
      window.removeEventListener("resize", updateAppHeight);
      window.visualViewport?.removeEventListener("resize", updateAppHeight);
      window.visualViewport?.removeEventListener("scroll", updateAppHeight);
    };
  }, []);
}

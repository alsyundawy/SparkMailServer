import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt: () => Promise<void>;
}

function detectStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const standaloneQuery = window.matchMedia?.(
    "(display-mode: standalone)",
  )?.matches;
  const iosStandalone = Boolean(
    (window.navigator as { standalone?: boolean }).standalone,
  );
  return Boolean(standaloneQuery || iosStandalone);
}

function detectIsIOS(): boolean {
  if (typeof window === "undefined") return false;
  return /iPad|iPhone|iPod/.test(window.navigator.userAgent);
}

/**
 * Captures browser `beforeinstallprompt` and detects standalone/iOS PWA eligibility.
 */
export function usePWAInstall(): {
  canInstall: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  promptInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
} {
  const [installEvent, setInstallEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() =>
    detectStandaloneMode(),
  );
  const [isIOS] = useState<boolean>(() => detectIsIOS());

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setInstallEvent(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const promptInstall = async (): Promise<
    "accepted" | "dismissed" | "unavailable"
  > => {
    if (!installEvent) return "unavailable";
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") {
      setInstallEvent(null);
      setIsInstalled(true);
    }
    return choice.outcome;
  };

  return {
    canInstall: Boolean(installEvent) && !isInstalled,
    isInstalled,
    isIOS,
    promptInstall,
  };
}

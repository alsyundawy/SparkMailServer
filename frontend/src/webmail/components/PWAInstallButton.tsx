import { useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  readonly compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { t } = useTranslation();
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const sizeClass = compact
    ? "min-h-[38px] px-3 py-1.5 text-xs"
    : "min-h-[42px] px-3.5 py-2 text-xs sm:text-sm";

  if (canInstall) {
    return (
      <button
        type="button"
        onClick={() => {
          void promptInstall();
        }}
        className={`${sizeClass} font-medium text-blue-700 dark:text-blue-300 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{t("webmail.install_app", { defaultValue: "Install App" })}</span>
      </button>
    );
  }

  if (!isIOS) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowIOSGuide(true)}
        className={`${sizeClass} font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-900 dark:hover:bg-slate-800 rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap`}
      >
        <Smartphone className="w-4 h-4 shrink-0" />
        <span>
          {t("webmail.install_ios", { defaultValue: "Install on iOS" })}
        </span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3
                id="ios-install-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {t("webmail.install_ios_title", {
                  defaultValue: "Install on iPhone / iPad",
                })}
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label={t("common.close", { defaultValue: "Close" })}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="list-decimal pl-5 space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
              <li>
                {t("webmail.install_ios_step1", {
                  defaultValue: "Tap the Share button on Safari's toolbar.",
                })}
              </li>
              <li>
                {t("webmail.install_ios_step2", {
                  defaultValue: "Scroll down and select Add to Home Screen.",
                })}
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
            >
              {t("webmail.got_it", { defaultValue: "Got it" })}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

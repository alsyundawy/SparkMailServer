import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  Lock,
  Moon,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Sliders,
  Sun,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  isWebmailNavAllowedByCos,
  OPTIONAL_WEBMAIL_MENU_ITEMS,
} from "../../../components/SidebarQuickSettings";
import type { MailDensity, MailLayoutMode } from "../../types";
import { useWebmail } from "../../WebmailContext";
import { PWAInstallButton } from "../PWAInstallButton";

const INPUT_CLS =
  "w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100";

const SEGMENT_IDLE_CLS = "text-slate-600 dark:text-slate-300";
const CARD_META_CLS =
  "p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800";

const LAYOUT_BUTTONS: ReadonlyArray<{ id: MailLayoutMode; label: string }> = [
  { id: "right", label: "Right Pane" },
  { id: "bottom", label: "Bottom Pane" },
  { id: "list", label: "List Only" },
];

interface SyncProtocolsTabProps {
  readonly isDark?: boolean;
}

export function SyncProtocolsTab({ isDark }: SyncProtocolsTabProps) {
  const { t, i18n } = useTranslation();
  const ctx = useWebmail();
  const { syncSettings, syncLogs, offlineQueue, userProfile } = ctx.state;
  const policy = ctx.effectivePolicy;
  const server = ctx.serverConfig;

  const [signatureDraft, setSignatureDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const signatureText = signatureDraft ?? syncSettings.signatureText;

  const activeLocale = i18n.language?.startsWith("id") ? "id" : "en";
  const isDarkTheme = isDark ?? syncSettings.theme !== "light";

  const maxMsgBytes =
    server?.effective_max_msg_bytes || policy?.max_msg_bytes || 26214400;
  const maxMsgMb = Math.max(1, Math.round(maxMsgBytes / (1024 * 1024)));
  const serverHost = server?.host || syncSettings.serverHost;
  const quotaTotalMb = Math.max(userProfile.quotaTotalMb, 1);
  const quotaPct = Math.min(
    100,
    Math.round((userProfile.quotaUsedMb / quotaTotalMb) * 100),
  );

  const cosProtocols: ReadonlyArray<{
    readonly label: string;
    readonly enabled: boolean;
  }> = [
    { label: "IMAP (993)", enabled: policy?.imap_enabled ?? true },
    { label: "POP3 (995)", enabled: policy?.pop3_enabled ?? false },
    { label: "JMAP (443)", enabled: policy?.jmap_enabled ?? true },
    { label: "CalDAV / CardDAV", enabled: policy?.dav_enabled ?? true },
    { label: "Exchange ActiveSync", enabled: policy?.eas_enabled ?? true },
    { label: "Sieve Rules", enabled: policy?.sieve_enabled ?? true },
    { label: "S/MIME Signing", enabled: policy?.smime_enabled ?? true },
  ];

  const handleSavePreferences = async (
    e: React.SyntheticEvent<HTMLFormElement>,
  ) => {
    e.preventDefault();
    setSaving(true);
    try {
      await ctx.savePreferencesToServer({ signatureHtml: signatureText });
      ctx.showToast("Preferences and signature synchronized with server.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-base font-semibold">
              <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Navigation Tabs &amp; Workspace Preferences
            </span>
            <button
              type="button"
              onClick={ctx.resetSidebarTabs}
              className="min-h-7 px-1.5 inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline rounded"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Tabs</span>
            </button>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Toggle which modules appear in your Webmail top navigation bar.
            Modules locked by your administrator Class of Service cannot be
            enabled here.
          </p>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {OPTIONAL_WEBMAIL_MENU_ITEMS.map((item) => {
              const cosAllowed = isWebmailNavAllowedByCos(item.id, policy);
              const visible =
                cosAllowed && !ctx.hiddenSidebarTabs.includes(item.id);
              return (
                <label
                  key={item.id}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white dark:bg-slate-950 text-xs ${
                    cosAllowed
                      ? "cursor-pointer"
                      : "opacity-60 cursor-not-allowed"
                  }`}
                >
                  <span className="font-medium flex items-center gap-2">
                    <span>{t(item.labelKey)}</span>
                    {!cosAllowed && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold text-[10px]">
                        <Lock className="w-3 h-3" />
                        Disabled by Admin COS
                      </span>
                    )}
                  </span>
                  <input
                    type="checkbox"
                    checked={visible}
                    disabled={!cosAllowed}
                    onChange={() => ctx.toggleSidebarTab(item.id)}
                    className="w-4 h-4 rounded accent-blue-600"
                  />
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Theme Mode
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
                <button
                  type="button"
                  onClick={() =>
                    void ctx
                      .savePreferencesToServer({ theme: "light" })
                      .catch(() => undefined)
                  }
                  className={`min-h-8.5 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 ${
                    isDarkTheme
                      ? SEGMENT_IDLE_CLS
                      : "bg-white text-slate-900 shadow-xs"
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void ctx
                      .savePreferencesToServer({ theme: "dark" })
                      .catch(() => undefined)
                  }
                  className={`min-h-8.5 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 ${
                    isDarkTheme
                      ? "bg-slate-800 text-white shadow-xs"
                      : SEGMENT_IDLE_CLS
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark</span>
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Language
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
                <button
                  type="button"
                  onClick={() =>
                    void ctx
                      .savePreferencesToServer({ locale: "en" })
                      .catch(() => undefined)
                  }
                  className={`min-h-8.5 text-xs font-semibold rounded-lg ${
                    activeLocale === "en"
                      ? "bg-blue-600 text-white"
                      : SEGMENT_IDLE_CLS
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void ctx
                      .savePreferencesToServer({ locale: "id" })
                      .catch(() => undefined)
                  }
                  className={`min-h-8.5 text-xs font-semibold rounded-lg ${
                    activeLocale === "id"
                      ? "bg-blue-600 text-white"
                      : SEGMENT_IDLE_CLS
                  }`}
                >
                  Indonesia
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Reading Layout
              </span>
              <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
                {LAYOUT_BUTTONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      ctx.updateWorkspacePrefs({ layoutMode: opt.id });
                      void ctx
                        .savePreferencesToServer({
                          layout_mode: opt.id,
                          reading_pane: opt.id,
                        })
                        .catch(() => undefined);
                    }}
                    className={`flex-1 min-h-8 text-[11px] font-medium rounded-lg ${
                      ctx.workspacePrefs.layoutMode === opt.id
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                        : SEGMENT_IDLE_CLS
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <label
                htmlFor="density-select"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Message List Density
              </label>
              <select
                id="density-select"
                value={ctx.workspacePrefs.density}
                onChange={(e) => {
                  const nextDensity = e.target.value as MailDensity;
                  ctx.updateWorkspacePrefs({ density: nextDensity });
                  void ctx
                    .savePreferencesToServer({ density: nextDensity })
                    .catch(() => undefined);
                }}
                className={INPUT_CLS}
              >
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 space-y-4">
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-2 text-base font-semibold">
                <Server className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Mail Server &amp; Admin COS Policy
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                {policy?.cos_name || "Default COS"}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className={CARD_META_CLS}>
                <span className="text-slate-600 dark:text-slate-400 block">
                  Server Host
                </span>
                <span className="font-mono font-semibold truncate block mt-0.5">
                  {serverHost}
                </span>
              </div>
              <div className={CARD_META_CLS}>
                <span className="text-slate-600 dark:text-slate-400 block">
                  Mailbox Quota
                </span>
                <span className="font-mono font-semibold block mt-0.5">
                  {userProfile.quotaUsedMb} / {userProfile.quotaTotalMb} MB (
                  {quotaPct}%)
                </span>
              </div>
              <div className={CARD_META_CLS}>
                <span className="text-slate-600 dark:text-slate-400 block">
                  Send Limits
                </span>
                <span className="font-mono font-semibold block mt-0.5">
                  {maxMsgMb} MB · {policy?.max_recipients_per_msg ?? 100} rcpt
                </span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-400 block">
                Authoritative Protocols (Controlled by Mail Administrator)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {cosProtocols.map((p) => (
                  <span
                    key={p.label}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                      p.enabled
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        : "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 line-through"
                    }`}
                  >
                    {p.label}
                  </span>
                ))}
              </div>
            </div>

            {Boolean(policy?.blocked_extensions?.length) && (
              <div className="text-xs space-y-1">
                <span className="font-medium text-slate-600 dark:text-slate-400 block">
                  Blocked Attachment Extensions
                </span>
                <div className="flex flex-wrap gap-1">
                  {policy?.blocked_extensions.map((ext) => (
                    <span
                      key={ext}
                      className="px-2 py-0.5 rounded bg-red-500/10 text-red-600 dark:text-red-400 font-mono text-[11px]"
                    >
                      {ext}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div
            data-testid="offline-pwa-panel"
            className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Offline Cache &amp; PWA</h3>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  ctx.isOnline
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-amber-700 dark:text-amber-400"
                }`}
              >
                {ctx.isOnline ? (
                  <Wifi className="w-3.5 h-3.5" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5" />
                )}
                <span>{ctx.isOnline ? "Online" : "Offline"}</span>
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>Queued actions: {offlineQueue.length}</span>
              <PWAInstallButton compact />
            </div>
          </div>
        </section>
      </div>

      <form
        onSubmit={(e) => void handleSavePreferences(e)}
        noValidate
        className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4"
      >
        <div>
          <label
            htmlFor="cfg-sig"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            Default Email Signature
          </label>
          <textarea
            id="cfg-sig"
            rows={2}
            value={signatureText}
            onChange={(e) => setSignatureDraft(e.target.value)}
            className={INPUT_CLS}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={ctx.triggerManualSync}
            disabled={ctx.isSyncing}
            className="min-h-9.5 px-3.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${ctx.isSyncing ? "animate-spin" : ""}`}
            />
            <span>Run Manual Sync</span>
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-9.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl disabled:opacity-60"
          >
            Save Preferences
          </button>
        </div>
      </form>

      <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
          Recent Sync Activity ({syncLogs.length})
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {syncLogs.slice(0, 5).map((log) => (
            <div
              key={log.id}
              className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate font-medium">{log.summary}</span>
              </span>
              <span className="font-mono text-slate-400 shrink-0">
                {log.protocol} ({log.durationMs}ms)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

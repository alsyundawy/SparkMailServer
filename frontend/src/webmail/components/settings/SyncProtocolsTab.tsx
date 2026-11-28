import React, { useState } from "react";
import {
  CheckCircle2,
  Moon,
  RefreshCw,
  Server,
  ShieldCheck,
  Sun,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { SyncInterval, SyncSettings } from "../../types";
import { validateSyncConfig } from "../../utils/webmailLogic";
import { useWebmail } from "../../WebmailContext";
import { PWAInstallButton } from "../PWAInstallButton";

const INTERVAL_OPTIONS: Array<{ id: SyncInterval; label: string }> = [
  { id: "push", label: "Real-Time Push (IMAP IDLE + WebSocket)" },
  { id: "1m", label: "Every 1 Minute" },
  { id: "5m", label: "Every 5 Minutes" },
  { id: "15m", label: "Every 15 Minutes" },
  { id: "manual", label: "Manual Only" },
];

const PROTOCOL_ITEMS: Array<{
  key: keyof SyncSettings["protocols"];
  title: string;
  desc: string;
}> = [
  {
    key: "websocketPush",
    title: "WebSocket Push Real-Time",
    desc: "Instant push notifications without reloading the workspace.",
  },
  {
    key: "imapIdle",
    title: "IMAP IDLE (RFC 2177)",
    desc: "Keep mailbox folder connection synchronized with backend server.",
  },
  {
    key: "caldav",
    title: "CalDAV (Calendar Sync)",
    desc: "Two-way calendar and event attendee synchronization.",
  },
  {
    key: "carddav",
    title: "CardDAV (Address Book & GAL)",
    desc: "Synchronize personal contacts and corporate directory.",
  },
  {
    key: "activeSync",
    title: "Exchange ActiveSync (EAS Mobile)",
    desc: "Mobile battery-optimized push for iOS and Android devices.",
  },
];

const MODULE_ITEMS: Array<{
  key: keyof SyncSettings["modules"];
  label: string;
}> = [
  { key: "mail", label: "Mail & Labels" },
  { key: "calendar", label: "Multi-Source Calendar" },
  { key: "contacts", label: "Contacts & CardDAV" },
  { key: "tasksBriefcase", label: "Tasks, Briefcase & Notes" },
];

const INPUT_CLS =
  "w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100";

export function SyncProtocolsTab() {
  const ctx = useWebmail();
  const { syncSettings, syncLogs, offlineQueue } = ctx.state;

  const [serverHost, setServerHost] = useState(syncSettings.serverHost);
  const [imapPort, setImapPort] = useState(String(syncSettings.imapPort));
  const [smtpPort, setSmtpPort] = useState(String(syncSettings.smtpPort));
  const [encryption, setEncryption] = useState(syncSettings.encryption);
  const [signatureText, setSignatureText] = useState(
    syncSettings.signatureText,
  );
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

  const toggleProtocol = (key: keyof SyncSettings["protocols"]) => {
    ctx.setSyncSettings((prev) => ({
      ...prev,
      protocols: { ...prev.protocols, [key]: !prev.protocols[key] },
    }));
  };

  const toggleModule = (key: keyof SyncSettings["modules"]) => {
    ctx.setSyncSettings((prev) => ({
      ...prev,
      modules: { ...prev.modules, [key]: !prev.modules[key] },
    }));
  };

  const handleSaveServerForm = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const parsedImap = Number(imapPort);
    const parsedSmtp = Number(smtpPort);
    const validation = validateSyncConfig({
      serverHost,
      imapPort: parsedImap,
      smtpPort: parsedSmtp,
    });
    if (!validation.valid) {
      setServerErrors(validation.errors);
      return;
    }
    setServerErrors({});
    ctx.setSyncSettings((prev) => ({
      ...prev,
      serverHost: serverHost.trim(),
      imapPort: parsedImap,
      smtpPort: parsedSmtp,
      encryption,
      signatureText,
    }));
    ctx.showToast("Server and signature preferences saved.");
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 space-y-3">
          <div>
            <h2 className="text-base font-semibold">
              Synchronization Protocols
            </h2>
            <p className="text-xs text-slate-500">
              Enable real-time protocols for mail, calendar, and contacts.
            </p>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {PROTOCOL_ITEMS.map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between gap-4 px-4 py-3 bg-white dark:bg-slate-950 cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{item.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={syncSettings.protocols[item.key]}
                  onChange={() => toggleProtocol(item.key)}
                  className="w-5 h-5 rounded accent-blue-600 shrink-0"
                />
              </label>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 space-y-4">
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-base font-semibold">Interval &amp; Modules</h2>
            <div>
              <label
                htmlFor="sync-interval-select"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                Sync Frequency
              </label>
              <select
                id="sync-interval-select"
                value={syncSettings.interval}
                onChange={(e) =>
                  ctx.setSyncSettings((prev) => ({
                    ...prev,
                    interval: e.target.value as SyncInterval,
                  }))
                }
                className={INPUT_CLS}
              >
                {INTERVAL_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
              <button
                type="button"
                onClick={() =>
                  ctx.setSyncSettings((prev) => ({ ...prev, theme: "light" }))
                }
                className={`min-h-[36px] text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 ${
                  syncSettings.theme === "light"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500"
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  ctx.setSyncSettings((prev) => ({ ...prev, theme: "dark" }))
                }
                className={`min-h-[36px] text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 ${
                  syncSettings.theme === "dark"
                    ? "bg-slate-800 text-white shadow-xs"
                    : "text-slate-500"
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dark</span>
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              {MODULE_ITEMS.map((mod) => (
                <label
                  key={mod.key}
                  className="flex items-center justify-between text-xs cursor-pointer"
                >
                  <span>{mod.label}</span>
                  <input
                    type="checkbox"
                    checked={syncSettings.modules[mod.key]}
                    onChange={() => toggleModule(mod.key)}
                    className="w-4 h-4 rounded accent-blue-600"
                  />
                </label>
              ))}
            </div>
          </div>

          <div
            data-testid="offline-pwa-panel"
            className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Offline Cache &amp; PWA</h3>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  ctx.isOnline ? "text-emerald-600" : "text-amber-600"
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
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Queued actions: {offlineQueue.length}</span>
              <PWAInstallButton compact />
            </div>
          </div>
        </section>
      </div>

      <form
        onSubmit={handleSaveServerForm}
        noValidate
        className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-sm font-semibold">
            <Server className="w-4 h-4 text-blue-600" />
            Mail Gateway Server &amp; Signature
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
            <ShieldCheck className="w-4 h-4" />
            TLS 1.3 Verified
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-5">
            <label
              htmlFor="cfg-host"
              className="block text-xs text-slate-500 mb-1"
            >
              Server Hostname
            </label>
            <input
              id="cfg-host"
              type="text"
              value={serverHost}
              onChange={(e) => setServerHost(e.target.value)}
              className={`${INPUT_CLS} font-mono`}
            />
            {serverErrors.serverHost && (
              <p role="alert" className="text-xs text-red-600 mt-1">
                {serverErrors.serverHost}
              </p>
            )}
          </div>
          <div className="sm:col-span-2">
            <label
              htmlFor="cfg-imap"
              className="block text-xs text-slate-500 mb-1"
            >
              IMAP Port
            </label>
            <input
              id="cfg-imap"
              type="number"
              value={imapPort}
              onChange={(e) => setImapPort(e.target.value)}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
          <div className="sm:col-span-2">
            <label
              htmlFor="cfg-smtp"
              className="block text-xs text-slate-500 mb-1"
            >
              SMTP Port
            </label>
            <input
              id="cfg-smtp"
              type="number"
              value={smtpPort}
              onChange={(e) => setSmtpPort(e.target.value)}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
          <div className="sm:col-span-3">
            <label
              htmlFor="cfg-enc"
              className="block text-xs text-slate-500 mb-1"
            >
              Encryption
            </label>
            <select
              id="cfg-enc"
              value={encryption}
              onChange={(e) =>
                setEncryption(e.target.value as SyncSettings["encryption"])
              }
              className={INPUT_CLS}
            >
              <option value="SSL/TLS">SSL/TLS</option>
              <option value="STARTTLS">STARTTLS</option>
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="cfg-sig"
            className="block text-xs text-slate-500 mb-1"
          >
            Default Signature
          </label>
          <textarea
            id="cfg-sig"
            rows={2}
            value={signatureText}
            onChange={(e) => setSignatureText(e.target.value)}
            className={INPUT_CLS}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={ctx.triggerManualSync}
            disabled={ctx.isSyncing}
            className="min-h-[38px] px-3.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${ctx.isSyncing ? "animate-spin" : ""}`}
            />
            <span>Run Manual Sync</span>
          </button>
          <button
            type="submit"
            className="min-h-[38px] px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
          >
            Save Configuration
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
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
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

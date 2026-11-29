import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  Ban,
  CalendarRange,
  Download,
  KeyRound,
  MonitorSmartphone,
  Plus,
  QrCode,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  disableTotpViaApi,
  generateAppPasswordViaApi,
  setupTotpViaApi,
} from "../../apiAdapter";
import {
  getOutOfOfficeStatus,
  validateOutOfOfficeConfig,
} from "../../utils/webmailLogic";
import { useWebmail } from "../../WebmailContext";

const INPUT_CLS =
  "w-full min-h-10 px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100";

const OOO_STATUS_LABELS: Record<string, { text: string; tone: string }> = {
  aktif: { text: "Active", tone: "text-emerald-600 dark:text-emerald-400" },
  terjadwal: { text: "Scheduled", tone: "text-blue-600 dark:text-blue-400" },
  berakhir: { text: "Ended", tone: "text-slate-500" },
  nonaktif: { text: "Inactive", tone: "text-slate-500" },
};

export function SecurityAutoconfigTab() {
  const ctx = useWebmail();
  const { syncSettings, appPasswords, activeSessions, userProfile } = ctx.state;

  const [newPasswordLabel, setNewPasswordLabel] = useState("");
  const [newPasswordProtocol, setNewPasswordProtocol] = useState(
    "IMAP / CalDAV / CardDAV",
  );
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [newBlockedEmail, setNewBlockedEmail] = useState("");

  const [oooEnabled, setOooEnabled] = useState(syncSettings.outOfOfficeEnabled);
  const [oooStartDate, setOooStartDate] = useState(
    () =>
      syncSettings.outOfOfficeStartDate ||
      new Date().toISOString().slice(0, 10),
  );
  const [oooEndDate, setOooEndDate] = useState(
    () =>
      syncSettings.outOfOfficeEndDate ||
      new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
  );
  const [oooSubject, setOooSubject] = useState(
    syncSettings.outOfOfficeSubject ?? "Out of Office — Automatic Reply",
  );
  const [oooOnlyContacts, setOooOnlyContacts] = useState(
    Boolean(syncSettings.outOfOfficeOnlyContacts),
  );
  const [oooMessage, setOooMessage] = useState(syncSettings.outOfOfficeMessage);
  const [oooError, setOooError] = useState("");

  const mobileConfigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const totpCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const mobileConfigUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/v1/mail/mobileconfig?email=${encodeURIComponent(userProfile.email)}`
      : "/api/v1/mail/mobileconfig";

  useEffect(() => {
    const canvas = mobileConfigCanvasRef.current;
    if (!canvas) return;
    void QRCode.toCanvas(canvas, mobileConfigUrl, {
      width: 132,
      margin: 1,
    }).catch(() => undefined);
  }, [mobileConfigUrl]);

  useEffect(() => {
    const canvas = totpCanvasRef.current;
    if (!canvas || !totpUri) return;
    void QRCode.toCanvas(canvas, totpUri, { width: 140, margin: 1 }).catch(
      () => undefined,
    );
  }, [totpUri]);

  const generatePreviewToken = (): string => {
    const bytes = new Uint8Array(4);
    globalThis.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
    return `spkm-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
  };

  const handleGenerateAppPassword = async (
    e: React.SyntheticEvent<HTMLFormElement>,
  ) => {
    e.preventDefault();
    const label = newPasswordLabel.trim() || "Mobile Client";
    const remote = await generateAppPasswordViaApi(label, [
      "imap",
      "smtp",
      "dav",
    ]).catch(() => null);
    const token = remote?.token || generatePreviewToken();
    ctx.addAppPassword({
      id: remote?.id,
      label,
      protocol: newPasswordProtocol,
      maskedToken: `${token.slice(0, 5)}••••${token.slice(-4)}`,
    });
    setGeneratedToken(token);
    setNewPasswordLabel("");
  };

  const generateBase32Secret = (): string => {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  };

  const handleSetupTotp = async () => {
    const remote = await setupTotpViaApi().catch(() => null);
    const uri =
      remote?.otpauth_uri ||
      `otpauth://totp/SparkMail:${encodeURIComponent(userProfile.email)}?secret=${generateBase32Secret()}&issuer=SparkMailServer`;
    setTotpUri(uri);
    ctx.setSyncSettings((prev) => ({ ...prev, twoFactorEnabled: true }));
    ctx.showToast("2FA TOTP enrollment ready.");
  };

  const handleToggleTwoFactor = async () => {
    if (mfaRequired && syncSettings.twoFactorEnabled) {
      ctx.showToast("2FA is mandatory under administrator COS policy.");
      return;
    }
    if (syncSettings.twoFactorEnabled) {
      await disableTotpViaApi().catch(() => false);
      setTotpUri(null);
      ctx.setSyncSettings((prev) => ({ ...prev, twoFactorEnabled: false }));
      ctx.showToast("Two-Factor Authentication disabled.");
      return;
    }
    await handleSetupTotp();
  };

  const handleSaveOoo = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const check = validateOutOfOfficeConfig({
      enabled: oooEnabled,
      startDate: oooStartDate,
      endDate: oooEndDate,
      message: oooMessage,
    });
    if (!check.valid) {
      setOooError(
        check.errors.startDate ??
          check.errors.endDate ??
          check.errors.message ??
          "Invalid Out-of-Office configuration.",
      );
      return;
    }
    setOooError("");
    void ctx
      .saveAutoresponderConfig({
        enabled: oooEnabled,
        startDate: oooStartDate,
        endDate: oooEndDate,
        subject: oooSubject.trim() || "Out of Office",
        onlyContacts: oooOnlyContacts,
        message: oooMessage.trim(),
      })
      .catch(() => undefined);
  };

  const oooStatusKey = getOutOfOfficeStatus({
    outOfOfficeEnabled: oooEnabled,
    outOfOfficeStartDate: oooStartDate,
    outOfOfficeEndDate: oooEndDate,
  });
  const oooMeta = OOO_STATUS_LABELS[oooStatusKey] ?? OOO_STATUS_LABELS.nonaktif;
  const mfaRequired = Boolean(ctx.effectivePolicy?.mfa_required);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Two-Factor Authentication (TOTP)
            </span>
            <span className="inline-flex items-center gap-2 text-xs font-semibold">
              {mfaRequired && (
                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  Required by Admin COS
                </span>
              )}
              <span className="text-emerald-600 dark:text-emerald-400">
                {syncSettings.twoFactorEnabled ? "Enabled" : "Disabled"}
              </span>
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Scan with FreeOTP, Google Authenticator, or 1Password to bind
            hardware/app TOTP tokens.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleSetupTotp()}
              className="min-h-9.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
            >
              Generate / Rotate TOTP Secret
            </button>
            <label
              className={`inline-flex items-center gap-2 text-xs ${
                mfaRequired ? "cursor-not-allowed opacity-75" : "cursor-pointer"
              }`}
              title={
                mfaRequired
                  ? "Required by Admin COS Policy"
                  : "Enable or disable TOTP 2FA"
              }
            >
              <input
                type="checkbox"
                checked={syncSettings.twoFactorEnabled}
                disabled={mfaRequired && syncSettings.twoFactorEnabled}
                onChange={() => void handleToggleTwoFactor()}
                className="accent-blue-600"
              />
              <span>Enforce 2FA on Webmail</span>
            </label>
          </div>
          {totpUri && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border flex flex-col sm:flex-row items-center gap-4">
              <canvas ref={totpCanvasRef} aria-label="TOTP QR code" />
              <p className="text-[11px] font-mono break-all text-slate-600 dark:text-slate-300">
                {totpUri}
              </p>
            </div>
          )}
        </section>

        <section className="lg:col-span-6 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-sm font-semibold">
              <QrCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Mobile Autoconfig (.mobileconfig)
            </span>
            <a
              href={mobileConfigUrl}
              download="sparkmail.mobileconfig"
              className="min-h-6 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Profile</span>
            </a>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <canvas
              ref={mobileConfigCanvasRef}
              aria-label="Mobile autoconfig QR code"
              className="rounded-lg border p-1 bg-white"
            />
            <p className="text-xs text-slate-500">
              Scan this QR code from iOS/macOS to auto-configure IMAP (993),
              SMTP (587), CalDAV, and CardDAV for{" "}
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {userProfile.email}
              </span>
              .
            </p>
          </div>
        </section>
      </div>

      <section className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-base font-semibold">
            App-Specific Passwords ({appPasswords.length})
          </h2>
        </div>

        <form
          onSubmit={(e) => void handleGenerateAppPassword(e)}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5"
        >
          <input
            type="text"
            value={newPasswordLabel}
            onChange={(e) => setNewPasswordLabel(e.target.value)}
            placeholder="Client label (e.g. Thunderbird MacBook)"
            className={`${INPUT_CLS} sm:col-span-5`}
          />
          <select
            aria-label="Allowed protocols"
            value={newPasswordProtocol}
            onChange={(e) => setNewPasswordProtocol(e.target.value)}
            className={`${INPUT_CLS} sm:col-span-4`}
          >
            <option value="IMAP / CalDAV / CardDAV">
              IMAP / CalDAV / CardDAV
            </option>
            <option value="IMAP / SMTP Submission">
              IMAP / SMTP Submission
            </option>
            <option value="Exchange ActiveSync">Exchange ActiveSync</option>
          </select>
          <button
            type="submit"
            className="sm:col-span-3 min-h-10 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Generate Token</span>
          </button>
        </form>

        {generatedToken && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-xs">
            One-time App Password:{" "}
            <code className="font-mono font-bold select-all">
              {generatedToken}
            </code>
          </div>
        )}

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {appPasswords.map((item) => (
            <div
              key={item.id}
              className="py-2.5 flex items-center justify-between gap-3 text-xs"
            >
              <div>
                <p className="font-semibold text-sm">{item.label}</p>
                <p className="text-slate-500 font-mono">
                  {item.protocol} · {item.maskedToken}
                </p>
              </div>
              <button
                type="button"
                onClick={() => ctx.revokeAppPassword(item.id)}
                className="px-2.5 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg"
              >
                Revoke
              </button>
            </div>
          ))}
        </div>
      </section>

      <section
        data-testid="out-of-office-panel"
        className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold">
              Out-of-Office Auto-Responder
            </h2>
            <span
              data-testid="ooo-status-label"
              className={`text-xs font-semibold ${oooMeta.tone}`}
            >
              · {oooMeta.text}
            </span>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={oooEnabled}
              onChange={(e) => setOooEnabled(e.target.checked)}
              className="w-4 h-4 accent-blue-600"
            />
            <span>Enable Auto-Responder</span>
          </label>
        </div>

        <form onSubmit={handleSaveOoo} noValidate className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="date"
              aria-label="Out of office start date"
              value={oooStartDate}
              onChange={(e) => setOooStartDate(e.target.value)}
              className={INPUT_CLS}
            />
            <input
              type="date"
              aria-label="Out of office end date"
              value={oooEndDate}
              onChange={(e) => setOooEndDate(e.target.value)}
              className={INPUT_CLS}
            />
            <input
              type="text"
              aria-label="Auto-reply subject"
              value={oooSubject}
              onChange={(e) => setOooSubject(e.target.value)}
              placeholder="Reply subject"
              className={INPUT_CLS}
            />
          </div>
          <textarea
            rows={3}
            value={oooMessage}
            onChange={(e) => setOooMessage(e.target.value)}
            placeholder="Automatic reply message..."
            className={INPUT_CLS}
          />
          {oooError && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {oooError}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={oooOnlyContacts}
                onChange={(e) => setOooOnlyContacts(e.target.checked)}
                className="accent-blue-600"
              />
              <span>Reply only to known contacts</span>
            </label>
            <button
              type="submit"
              className="min-h-9.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
            >
              Save Vacation Responder
            </button>
          </div>
        </form>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <MonitorSmartphone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">
              Active Devices &amp; Sessions ({activeSessions.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {activeSessions.map((sess) => (
              <div
                key={sess.id}
                className="py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-semibold truncate">{sess.device}</p>
                  <p className="text-slate-500 dark:text-slate-400 font-mono truncate">
                    {sess.protocol} · {sess.ipAddress} ({sess.lastActive})
                  </p>
                </div>
                {!sess.current && (
                  <button
                    type="button"
                    onClick={() => ctx.revokeSession(sess.id)}
                    className="px-2 py-1 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg shrink-0"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <Ban className="w-4 h-4 text-red-500" />
            <h2 className="text-sm font-semibold">
              Blocked Senders ({syncSettings.blockedSenders.length})
            </h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = newBlockedEmail.trim().toLowerCase();
              if (!clean.includes("@")) return;
              ctx.setSyncSettings((prev) => ({
                ...prev,
                blockedSenders: prev.blockedSenders.includes(clean)
                  ? prev.blockedSenders
                  : [...prev.blockedSenders, clean],
              }));
              setNewBlockedEmail("");
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newBlockedEmail}
              onChange={(e) => setNewBlockedEmail(e.target.value)}
              placeholder="sender@spam.example"
              className={INPUT_CLS}
            />
            <button
              type="submit"
              className="min-h-10 px-3 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-xl"
            >
              Block
            </button>
          </form>
          <div className="flex flex-wrap gap-1.5">
            {syncSettings.blockedSenders.map((addr) => (
              <span
                key={addr}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 text-xs font-mono"
              >
                <span>{addr}</span>
                <button
                  type="button"
                  onClick={() =>
                    ctx.setSyncSettings((prev) => ({
                      ...prev,
                      blockedSenders: prev.blockedSenders.filter(
                        (s) => s !== addr,
                      ),
                    }))
                  }
                  aria-label={`Unblock ${addr}`}
                  className="text-slate-400 hover:text-red-500"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

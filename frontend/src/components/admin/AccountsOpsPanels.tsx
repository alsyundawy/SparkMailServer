import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FolderMinus, RefreshCw, Upload, KeyRound } from "lucide-react";
import type {
  IMAPSyncJobItem,
  MailboxAccount,
  MailboxFolderUsage,
} from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { formatBytes } from "../../lib/format";
import { Modal } from "../ui/Modal";
import { PanelCard } from "../ui/PanelCard";

interface ForcePasswordResetModalProps {
  readonly open: boolean;
  readonly onCompleted: () => void;
}

export const ForcePasswordResetModal: React.FC<
  ForcePasswordResetModalProps
> = ({ open, onCompleted }) => {
  const { t } = useTranslation();
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submitReset = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await apiFetch("/api/v1/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: curPw,
          new_password: newPw,
        }),
      });
      setCurPw("");
      setNewPw("");
      onCompleted();
    } catch (error) {
      setErr(
        error instanceof APIError ? error.message : "Failed updating password",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => undefined}
      closeOnBackdrop={false}
      title={t("admin.force_password_title")}
      subtitle={t("admin.force_password_desc")}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={(e) => void submitReset(e)} className="space-y-3 text-xs">
        {err ? (
          <div
            role="alert"
            className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-status-danger"
          >
            {err}
          </div>
        ) : null}
        <div>
          <label
            htmlFor="force-cur-pw"
            className="block text-[11px] text-text-muted mb-1"
          >
            Temporary Password
          </label>
          <input
            id="force-cur-pw"
            type="password"
            required
            value={curPw}
            onChange={(e) => setCurPw(e.target.value)}
            className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary"
          />
        </div>
        <div>
          <label
            htmlFor="force-new-pw"
            className="block text-[11px] text-text-muted mb-1"
          >
            New Password (min 10 chars)
          </label>
          <input
            id="force-new-pw"
            type="password"
            required
            minLength={10}
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
        >
          <KeyRound className="h-3.5 w-3.5" />
          Update Password &amp; Continue
        </button>
      </form>
    </Modal>
  );
};

interface FolderPrunerAndLimitsPanelProps {
  readonly account: MailboxAccount;
  readonly apiEnabled?: boolean;
}

const IMAP_SYNC_ENDPOINT = "/api/v1/admin/imap-sync";

const PREVIEW_FOLDERS: MailboxFolderUsage[] = [
  { folder: "INBOX", message_count: 142, size_bytes: 28400000 },
  { folder: "Sent", message_count: 85, size_bytes: 19200000 },
  { folder: "Trash", message_count: 24, size_bytes: 4100000 },
  { folder: "Junk", message_count: 18, size_bytes: 1950000 },
];

export const FolderPrunerAndLimitsPanel: React.FC<
  FolderPrunerAndLimitsPanelProps
> = ({ account, apiEnabled = false }) => {
  const { t } = useTranslation();
  const [folders, setFolders] = useState<MailboxFolderUsage[]>(() =>
    apiEnabled ? [] : PREVIEW_FOLDERS,
  );
  const [pruneAge, setPruneAge] = useState("30d");
  const [quotaMB, setQuotaMB] = useState(account.quota_mb);
  const [outLimit, setOutLimit] = useState(account.outbound_limit_hour);
  const [burst, setBurst] = useState(account.ratelimit_burst ?? 30);
  const [vacEnabled, setVacEnabled] = useState(false);
  const [vacSubj, setVacSubj] = useState("Out of Office");
  const [vacBody, setVacBody] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void Promise.all([
      apiFetch<{ folders?: MailboxFolderUsage[] }>(
        `/api/v1/admin/accounts/${account.id}/folders`,
      ),
      apiFetch<{ enabled?: boolean; subject?: string; body_text?: string }>(
        `/api/v1/admin/accounts/${account.id}/autoresponder`,
      ),
    ])
      .then(([fRes, vRes]) => {
        if (!active) return;
        if (Array.isArray(fRes.folders)) setFolders(fRes.folders);
        if (typeof vRes.enabled === "boolean") setVacEnabled(vRes.enabled);
        if (vRes.subject) setVacSubj(vRes.subject);
        if (vRes.body_text) setVacBody(vRes.body_text);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [account.id, apiEnabled]);

  const pruneFolder = async (folder: string) => {
    if (!apiEnabled) {
      setMsg(`Preview prune: doveadm expunge ${folder} BEFORE ${pruneAge}`);
      return;
    }
    const res = await apiFetch<{ folders?: MailboxFolderUsage[] }>(
      `/api/v1/admin/accounts/${account.id}/folders`,
      {
        method: "POST",
        body: JSON.stringify({ folder, older_than: pruneAge }),
      },
    );
    if (Array.isArray(res.folders)) setFolders(res.folders);
    setMsg(`Pruned ${folder} items older than ${pruneAge} cleanly.`);
  };

  const saveLimitsAndAutoresponder = async () => {
    if (!apiEnabled) {
      setMsg("Saved mailbox quota/rate limits & autoresponder (preview mode).");
      return;
    }
    await apiFetch(`/api/v1/admin/accounts/${account.id}/limits`, {
      method: "PUT",
      body: JSON.stringify({
        quota_override_mb: Number(quotaMB),
        outbound_limit_hour: Number(outLimit),
        ratelimit_burst: Number(burst),
      }),
    });
    await apiFetch(`/api/v1/admin/accounts/${account.id}/autoresponder`, {
      method: "PUT",
      body: JSON.stringify({
        enabled: vacEnabled,
        subject: vacSubj,
        body_text: vacBody,
        days_interval: 7,
      }),
    });
    setMsg("Saved mailbox limits and Sieve autoresponder to Dovecot.");
  };

  return (
    <div className="space-y-3 border-t border-border-subtle pt-3 text-xs">
      {msg ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-2.5 py-1.5 text-status-success">
          {msg}
        </div>
      ) : null}

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className="font-semibold text-text-primary">
            {t("admin.folder_pruner")}
          </span>
          <select
            value={pruneAge}
            onChange={(e) => setPruneAge(e.target.value)}
            aria-label="Prune older than"
            className="rounded border border-border-subtle bg-bg-elevated px-2 py-0.5 text-[11px]"
          >
            <option value="30d">&gt; 30 days</option>
            <option value="90d">&gt; 90 days</option>
            <option value="365d">&gt; 1 year</option>
          </select>
        </div>
        <div className="space-y-1">
          {folders.map((f) => (
            <div
              key={f.folder}
              className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5"
            >
              <div>
                <span className="font-mono font-medium">{f.folder}</span>
                <span className="ml-2 text-text-muted">
                  {f.message_count} msgs · {formatBytes(f.size_bytes)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void pruneFolder(f.folder)}
                className="inline-flex items-center gap-1 rounded border border-border-subtle px-2 py-0.5 text-[11px] hover:border-status-warning"
              >
                <FolderMinus className="h-3 w-3" />
                Prune
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-2 border-t border-border-subtle pt-2">
        <div className="font-semibold text-text-primary">
          Quota, Outbound Burst &amp; Autoresponder
        </div>
        <div className="grid grid-cols-3 gap-2">
          <input
            type="number"
            value={quotaMB}
            onChange={(e) => setQuotaMB(Number(e.target.value))}
            aria-label="Quota MB"
            title="Quota MB"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono"
          />
          <input
            type="number"
            value={outLimit}
            onChange={(e) => setOutLimit(Number(e.target.value))}
            aria-label="Hourly send cap"
            title="Send/Hr"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono"
          />
          <input
            type="number"
            value={burst}
            onChange={(e) => setBurst(Number(e.target.value))}
            aria-label="Burst limit"
            title="Burst"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono"
          />
        </div>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={vacEnabled}
            onChange={(e) => setVacEnabled(e.target.checked)}
          />
          <span>Enable Vacation Autoresponder</span>
        </label>
        {vacEnabled && (
          <div className="space-y-1.5">
            <input
              type="text"
              value={vacSubj}
              onChange={(e) => setVacSubj(e.target.value)}
              placeholder="Autoresponder Subject"
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1"
            />
            <textarea
              rows={2}
              value={vacBody}
              onChange={(e) => setVacBody(e.target.value)}
              placeholder="I am currently away..."
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated p-2"
            />
          </div>
        )}
        <button
          type="button"
          onClick={() => void saveLimitsAndAutoresponder()}
          className="w-full rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-white hover:bg-accent-hover"
        >
          Save Mailbox Limits &amp; Autoresponder
        </button>
      </div>
    </div>
  );
};

interface BulkCSVAndImapSyncPanelProps {
  readonly apiEnabled: boolean;
  readonly accounts: ReadonlyArray<MailboxAccount>;
  readonly onReload?: () => void;
}

export const BulkCSVAndImapSyncPanel: React.FC<
  BulkCSVAndImapSyncPanelProps
> = ({ apiEnabled, accounts, onReload }) => {
  const { t } = useTranslation();
  const [csvText, setCsvText] = useState(
    "email,display_name,password,role\njulia@sparkmail.example.com,Julia Ops,TempPass!2026,user",
  );
  const [forceReset, setForceReset] = useState(true);
  const [jobs, setJobs] = useState<IMAPSyncJobItem[]>([]);
  const [syncAccID, setSyncAccID] = useState(accounts[0]?.id ?? "");
  const [syncHost, setSyncHost] = useState("");
  const [syncUser, setSyncUser] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{ jobs?: IMAPSyncJobItem[] }>(IMAP_SYNC_ENDPOINT)
      .then((res) => {
        if (active && Array.isArray(res.jobs)) setJobs(res.jobs);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const handleBulkImport = async () => {
    if (!apiEnabled) {
      setNotice("Preview CSV import simulated.");
      return;
    }
    const res = await apiFetch<{ created: number }>(
      "/api/v1/admin/accounts/import-csv",
      {
        method: "POST",
        body: JSON.stringify({
          csv_text: csvText,
          must_change_password: forceReset,
        }),
      },
    );
    setNotice(`Imported ${res.created} account(s) cleanly.`);
    onReload?.();
  };

  const handleCreateSyncJob = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!syncHost.trim() || !syncUser.trim()) return;
    if (!apiEnabled) {
      setNotice(`Scheduled IMAPS sync from ${syncHost.trim()}`);
      return;
    }
    await apiFetch(IMAP_SYNC_ENDPOINT, {
      method: "POST",
      body: JSON.stringify({
        account_id: syncAccID || accounts[0]?.id,
        source_host: syncHost.trim(),
        source_port: 993,
        source_tls: true,
        source_username: syncUser.trim(),
        protocol: "imaps",
        schedule_cron: "0 */4 * * *",
      }),
    });
    setSyncHost("");
    setSyncUser("");
    const refreshed = await apiFetch<{ jobs?: IMAPSyncJobItem[] }>(
      IMAP_SYNC_ENDPOINT,
    );
    if (Array.isArray(refreshed.jobs)) setJobs(refreshed.jobs);
    setNotice("Created IMAP migration sync job.");
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <PanelCard
        title={t("admin.csv_bulk_import")}
        icon={<Upload className="h-4 w-4 text-accent-primary" />}
      >
        <div className="space-y-2.5 text-xs">
          <textarea
            rows={4}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            aria-label="Bulk CSV account entries"
            className="w-full rounded-lg border border-border-subtle bg-bg-elevated p-2 font-mono text-xs text-text-primary"
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={forceReset}
              onChange={(e) => setForceReset(e.target.checked)}
            />
            <span>
              Force password change on first login (must_change_password)
            </span>
          </label>
          <button
            type="button"
            onClick={() => void handleBulkImport()}
            className="rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-white hover:bg-accent-hover"
          >
            Import Accounts CSV
          </button>
          {notice ? (
            <p className="text-status-success font-medium">{notice}</p>
          ) : null}
        </div>
      </PanelCard>

      <PanelCard
        title={t("admin.imap_sync_jobs")}
        icon={<RefreshCw className="h-4 w-4 text-accent-primary" />}
      >
        <form
          onSubmit={(e) => void handleCreateSyncJob(e)}
          className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs mb-3"
        >
          <select
            value={syncAccID}
            onChange={(e) => setSyncAccID(e.target.value)}
            aria-label="Target local mailbox"
            className="sm:col-span-2 rounded-lg border border-border-subtle bg-bg-elevated pl-2.5 pr-7 py-1.5 font-mono text-xs"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.email}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={syncHost}
            onChange={(e) => setSyncHost(e.target.value)}
            placeholder="imap.oldhost.com"
            aria-label="Remote IMAP host"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs"
          />
          <input
            type="text"
            value={syncUser}
            onChange={(e) => setSyncUser(e.target.value)}
            placeholder="legacy@oldhost.com"
            aria-label="Remote username"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs"
          />
          <button
            type="submit"
            className="sm:col-span-2 rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-white hover:bg-accent-hover"
          >
            Schedule IMAPS Migration Job
          </button>
        </form>
        <div className="space-y-1.5 text-xs">
          {jobs.length === 0 ? (
            <p className="text-text-secondary">
              No IMAP/POP3 migration jobs scheduled.
            </p>
          ) : (
            jobs.map((j) => (
              <div
                key={j.id}
                className="flex items-center justify-between rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5"
              >
                <span className="font-mono truncate">
                  {j.source_host} -&gt; {j.account_email}
                </span>
                <span className="text-[11px] text-text-muted">
                  {j.status} ({j.messages_synced} msgs)
                </span>
              </div>
            ))
          )}
        </div>
      </PanelCard>
    </div>
  );
};

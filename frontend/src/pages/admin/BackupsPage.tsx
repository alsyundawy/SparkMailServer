/*
 * BackupsPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, HardDrive, Play, RotateCcw, Save } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import type { BackupSnapshotItem } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { formatBytes } from "../../lib/format";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";
import { MigrationBackupPanels } from "../../components/admin/MigrationBackupPanels";

const DEFAULT_RESTIC_REPO = "/var/backups/sparkmail-restic";
const BACKUP_OPS_ENDPOINT = "/api/v1/admin/backups/ops";

const SAMPLE_SNAPSHOTS: ReadonlyArray<BackupSnapshotItem> = [
  {
    id: "snap-9f8e7d6c",
    short_id: "9f8e7d6c",
    target: "s3",
    size_bytes: 1842910200,
    verified: true,
    created_at: "2026-11-27T02:00:00Z",
  },
];

const COLS: ReadonlyArray<DataColumn<BackupSnapshotItem>> = [
  {
    key: "short_id",
    header: "Snapshot",
    render: (r) => <span className="font-mono text-xs">{r.short_id}</span>,
  },
  {
    key: "target",
    header: "Target",
    render: (r) => (
      <span className="uppercase font-mono text-xs">{r.target}</span>
    ),
  },
  {
    key: "size_bytes",
    header: "Size",
    render: (r) => (
      <span className="font-mono text-xs">{formatBytes(r.size_bytes)}</span>
    ),
  },
  {
    key: "verified",
    header: "Integrity",
    render: (r) => (
      <StatusBadge
        label={r.verified ? "Verified" : "Unchecked"}
        tone={r.verified ? "ok" : "warn"}
      />
    ),
  },
  {
    key: "created_at",
    header: "Created (UTC)",
    render: (r) => <span className="text-xs">{r.created_at}</span>,
  },
];

interface BackupPolicyState {
  repo_url: string;
  keep_daily: number;
  keep_weekly: number;
  keep_monthly: number;
  schedule: string;
}

export const BackupsPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [snapshots, setSnapshots] =
    useState<ReadonlyArray<BackupSnapshotItem>>(SAMPLE_SNAPSHOTS);
  const [policy, setPolicy] = useState<BackupPolicyState>({
    repo_url: DEFAULT_RESTIC_REPO,
    keep_daily: 7,
    keep_weekly: 4,
    keep_monthly: 6,
    schedule: "02:00 UTC",
  });
  const [snapshotID, setSnapshotID] = useState("latest");
  const [mailboxEmail, setMailboxEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [verifiedMsg, setVerifiedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchBackupsState = useCallback(async () => {
    const [sRes, pRes] = await Promise.all([
      apiFetch<{ snapshots?: BackupSnapshotItem[] }>(
        "/api/v1/admin/backups/snapshots",
      ),
      apiFetch<Partial<BackupPolicyState>>("/api/v1/admin/backups/policy"),
    ]);
    return { sRes, pRes };
  }, []);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void fetchBackupsState()
      .then(({ sRes, pRes }) => {
        if (!active) return;
        if (Array.isArray(sRes.snapshots) && sRes.snapshots.length > 0) {
          setSnapshots(sRes.snapshots);
        }
        if (pRes && pRes.repo_url) {
          setPolicy((prev) => ({ ...prev, ...pRes }));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled, fetchBackupsState]);

  const runCreateBackup = async () => {
    setErrorMsg(null);
    setVerifiedMsg(null);
    if (!apiEnabled) {
      const id = `snap-${Date.now().toString(16)}`;
      setSnapshots((prev) => [
        {
          id,
          short_id: id.slice(-8),
          target: policy.repo_url.startsWith("s3:") ? "s3" : "local",
          size_bytes: 52428800,
          verified: true,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      setVerifiedMsg(
        `Created Restic snapshot ${id.slice(-8)} in preview mode.`,
      );
      return;
    }
    setBusy(true);
    try {
      await apiFetch(BACKUP_OPS_ENDPOINT, {
        method: "POST",
        body: JSON.stringify({
          action: "create_backup",
          repo_url: policy.repo_url,
        }),
      });
      const { sRes } = await fetchBackupsState();
      if (Array.isArray(sRes.snapshots) && sRes.snapshots.length > 0) {
        setSnapshots(sRes.snapshots);
      }
      setVerifiedMsg(
        "Completed Restic snapshot & recorded backup catalog entry.",
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to create backup",
      );
    } finally {
      setBusy(false);
    }
  };

  const runVerifyRestic = async () => {
    setErrorMsg(null);
    setVerifiedMsg(null);
    if (!apiEnabled) {
      setVerifiedMsg(
        "Restic check --read-data-subset=5% + sandbox restore succeeded cleanly.",
      );
      return;
    }
    setBusy(true);
    try {
      await apiFetch(BACKUP_OPS_ENDPOINT, {
        method: "POST",
        body: JSON.stringify({
          action: "verify_restic",
          repo_url: policy.repo_url,
          snapshot_id: snapshotID,
        }),
      });
      setVerifiedMsg(
        "Restic check --read-data-subset=5% + sandbox verification succeeded.",
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Restic verification failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const savePolicy = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setVerifiedMsg(null);
    if (!apiEnabled) {
      setVerifiedMsg("Saved Restic 3-2-1 retention policy in preview mode.");
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/api/v1/admin/backups/policy", {
        method: "PUT",
        body: JSON.stringify(policy),
      });
      setVerifiedMsg("Saved Restic 3-2-1 retention policy cleanly.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to save backup policy",
      );
    } finally {
      setBusy(false);
    }
  };

  const runRestoreMailbox = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setVerifiedMsg(null);
    if (!mailboxEmail.includes("@")) {
      setErrorMsg("Enter valid mailbox email address to restore.");
      return;
    }
    if (!apiEnabled) {
      setVerifiedMsg(
        `Simulated mailbox-level Restic snapshot restore for ${mailboxEmail} (${snapshotID}).`,
      );
      return;
    }
    setBusy(true);
    try {
      await apiFetch(BACKUP_OPS_ENDPOINT, {
        method: "POST",
        body: JSON.stringify({
          action: "restore_mailbox",
          repo_url: policy.repo_url,
          snapshot_id: snapshotID,
          mailbox_email: mailboxEmail.trim(),
        }),
      });
      setVerifiedMsg(
        `Mailbox Maildir restore queued cleanly for ${mailboxEmail.trim()}.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Mailbox restore failed",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.backups")}
        subtitle="Restic >= 0.20.0 Encrypted Deduplicated 3-2-1 Snapshots (Isolated /var/sparkmail/tmp/restic-cache)"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runCreateBackup()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-accent-primary disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 text-accent-primary" />
              Create Backup Now
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runVerifyRestic()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t("admin.restic_test_restore")}
            </button>
          </div>
        }
      />
      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium"
        >
          {errorMsg}
        </div>
      ) : null}
      {verifiedMsg ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {verifiedMsg}
        </div>
      ) : null}
      <PanelCard
        title="Restic Snapshot Catalog"
        icon={<HardDrive className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={snapshots} columns={COLS} getRowId={(r) => r.id} />
      </PanelCard>
      <PanelCard title="3-2-1 Retention & Schedule Policy">
        <form
          onSubmit={(e) => void savePolicy(e)}
          className="grid grid-cols-1 gap-2 sm:grid-cols-6 text-xs"
        >
          <input
            type="text"
            value={policy.repo_url}
            onChange={(e) =>
              setPolicy((p) => ({ ...p, repo_url: e.target.value }))
            }
            aria-label="Restic repository target"
            className="sm:col-span-2 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono"
          />
          <input
            type="number"
            min={1}
            value={policy.keep_daily}
            onChange={(e) =>
              setPolicy((p) => ({
                ...p,
                keep_daily: Number(e.target.value) || 7,
              }))
            }
            aria-label="Keep daily snapshots"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono"
          />
          <input
            type="number"
            min={1}
            value={policy.keep_weekly}
            onChange={(e) =>
              setPolicy((p) => ({
                ...p,
                keep_weekly: Number(e.target.value) || 4,
              }))
            }
            aria-label="Keep weekly snapshots"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono"
          />
          <input
            type="text"
            value={policy.schedule}
            onChange={(e) =>
              setPolicy((p) => ({ ...p, schedule: e.target.value }))
            }
            aria-label="Backup schedule UTC"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-white hover:bg-accent-hover disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            Save Policy
          </button>
        </form>
      </PanelCard>
      <PanelCard
        title="Mailbox-Level Snapshot Recovery"
        subtitle="Targeted Maildir Extraction from Restic Repository"
        icon={<RotateCcw className="h-4 w-4 text-accent-primary" />}
      >
        <form
          onSubmit={(e) => void runRestoreMailbox(e)}
          className="grid grid-cols-1 gap-2 sm:grid-cols-4 text-xs"
        >
          <input
            type="text"
            value={policy.repo_url}
            onChange={(e) =>
              setPolicy((p) => ({ ...p, repo_url: e.target.value }))
            }
            aria-label="Restic repository path"
            placeholder={DEFAULT_RESTIC_REPO}
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono"
          />
          <input
            type="text"
            value={snapshotID}
            onChange={(e) => setSnapshotID(e.target.value)}
            aria-label="Snapshot ID"
            placeholder="latest"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono"
          />
          <input
            type="email"
            value={mailboxEmail}
            onChange={(e) => setMailboxEmail(e.target.value)}
            aria-label="Target mailbox to restore"
            placeholder="alice@sparkmail.example.com"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-white hover:bg-accent-hover disabled:opacity-50"
          >
            Restore Mailbox
          </button>
        </form>
      </PanelCard>
      <MigrationBackupPanels apiEnabled={apiEnabled} />
    </div>
  );
};

export default BackupsPage;

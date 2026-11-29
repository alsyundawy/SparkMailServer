import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArchiveRestore,
  CheckCircle2,
  Clock,
  CloudUpload,
  Database,
  Download,
  HardDrive,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { APIError, apiFetch } from "../../lib/api";
import { PanelCard } from "../ui/PanelCard";
import { StatusBadge } from "../ui/StatusBadge";
import { Modal } from "../ui/Modal";
import type {
  BackupDestinationItem,
  BackupScheduleItem,
  MigrationBundleInspection,
  MigrationBundleItem,
} from "../../types";

const MIG_BUNDLES_EP = "/api/v1/admin/backups/migration/bundles";
const MIG_DEST_EP = "/api/v1/admin/backups/destinations";
const MIG_JOBS_EP = "/api/v1/admin/backups/jobs";

interface MigrationBackupPanelsProps {
  readonly apiEnabled: boolean;
}

const PREVIEW_BUNDLES: ReadonlyArray<MigrationBundleItem> = [
  {
    id: "mig-preview-1",
    filename: "sparkmail-migration-20261129-010000-a1b2c3d4.tar.gz",
    size_bytes: 18420000,
    sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    db_dialect: "sqlite",
    include_blobs: true,
    include_configs: true,
    accounts_count: 14,
    domains_count: 2,
    status: "ready",
    created_by: "postmaster@sparkmail.local",
    created_at: "2026-11-29T01:00:00Z",
  },
];

const PREVIEW_DESTINATIONS: ReadonlyArray<BackupDestinationItem> = [
  {
    id: "dest-local-1",
    name: "Local NVMe /var/sparkmail/backups",
    kind: "local",
    endpoint: "/var/sparkmail/backups",
    bucket: "",
    region: "",
    path_prefix: "migration/",
    is_default: true,
    enabled: true,
    created_at: "2026-11-28T00:00:00Z",
  },
];

const PREVIEW_JOBS: ReadonlyArray<BackupScheduleItem> = [
  {
    id: "job-1",
    name: "Nightly Full Migration Export",
    destination_id: "dest-local-1",
    destination_name: "Local NVMe /var/sparkmail/backups",
    cron_expr: "0 2 * * *",
    retention_days: 30,
    include_blobs: true,
    include_configs: true,
    enabled: true,
    last_status: "healthy",
    last_run_at: "2026-11-29T02:00:00Z",
    created_at: "2026-11-28T00:00:00Z",
  },
];

export const MigrationBackupPanels: React.FC<MigrationBackupPanelsProps> = ({
  apiEnabled,
}) => {
  const { t } = useTranslation();
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [bundles, setBundles] = useState<ReadonlyArray<MigrationBundleItem>>(PREVIEW_BUNDLES);
  const [destinations, setDestinations] = useState<ReadonlyArray<BackupDestinationItem>>(PREVIEW_DESTINATIONS);
  const [jobs, setJobs] = useState<ReadonlyArray<BackupScheduleItem>>(PREVIEW_JOBS);

  const [includeBlobs, setIncludeBlobs] = useState(true);
  const [includeConfigs, setIncludeConfigs] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Inspect / Restore modal state
  const [inspecting, setInspecting] = useState(false);
  const [selectedBundleId, setSelectedBundleId] = useState<string>("");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<MigrationBundleInspection | null>(null);
  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge");
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [restoring, setRestoring] = useState(false);

  // Destination creation form
  const [destName, setDestName] = useState("");
  const [destKind, setDestKind] = useState<"local" | "s3" | "sftp">("s3");
  const [destEndpoint, setDestEndpoint] = useState("");
  const [destBucket, setDestBucket] = useState("");
  const [destRegion, setDestRegion] = useState("us-east-1");

  // Schedule creation form
  const [jobName, setJobName] = useState("");
  const [jobDestId, setJobDestId] = useState("");
  const [jobCron, setJobCron] = useState("0 2 * * *");
  const [jobRetention, setJobRetention] = useState(30);

  const [banner, setBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMigrationData = useCallback(async () => {
    if (!apiEnabled) return;
    try {
      const [bRes, dRes, jRes] = await Promise.all([
        apiFetch<{ bundles?: MigrationBundleItem[] }>(MIG_BUNDLES_EP),
        apiFetch<{ destinations?: BackupDestinationItem[] }>(MIG_DEST_EP),
        apiFetch<{ jobs?: BackupScheduleItem[] }>(MIG_JOBS_EP),
      ]);
      if (Array.isArray(bRes.bundles)) setBundles(bRes.bundles);
      if (Array.isArray(dRes.destinations)) {
        setDestinations(dRes.destinations);
        if (!jobDestId && dRes.destinations[0]) {
          setJobDestId(dRes.destinations[0].id);
        }
      }
      if (Array.isArray(jRes.jobs)) setJobs(jRes.jobs);
    } catch {
      // ignore offline load cleanly
    }
  }, [apiEnabled, jobDestId]);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void Promise.all([
      apiFetch<{ bundles?: MigrationBundleItem[] }>(MIG_BUNDLES_EP),
      apiFetch<{ destinations?: BackupDestinationItem[] }>(MIG_DEST_EP),
      apiFetch<{ jobs?: BackupScheduleItem[] }>(MIG_JOBS_EP),
    ])
      .then(([bRes, dRes, jRes]) => {
        if (!active) return;
        if (Array.isArray(bRes.bundles)) setBundles(bRes.bundles);
        if (Array.isArray(dRes.destinations)) {
          setDestinations(dRes.destinations);
          if (dRes.destinations[0]) {
            setJobDestId((prev) => prev || dRes.destinations![0].id);
          }
        }
        if (Array.isArray(jRes.jobs)) setJobs(jRes.jobs);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const handleExportMigration = async () => {
    setExporting(true);
    setErrorMsg(null);
    setBanner(null);
    if (!apiEnabled) {
      setBanner("Preview: Full portable migration archive created with SHA-256 manifest.");
      setExporting(false);
      return;
    }
    try {
      const res = await apiFetch<{ filename: string; sha256: string }>(
        "/api/v1/admin/backups/migration/export",
        {
          method: "POST",
          body: JSON.stringify({
            include_blobs: includeBlobs,
            include_configs: includeConfigs,
          }),
        },
      );
      await loadMigrationData();
      setBanner(`Migration bundle ${res.filename} exported cleanly (SHA-256 ${res.sha256.slice(0, 12)}...).`);
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "Migration export failed");
    } finally {
      setExporting(false);
    }
  };

  const handleInspectServerBundle = async (bundleId: string) => {
    setInspecting(true);
    setUploadedFile(null);
    setSelectedBundleId(bundleId);
    setConfirmPhrase("");
    setErrorMsg(null);
    if (!apiEnabled) {
      setInspection({
        valid: true,
        checksum_verified: true,
        format_version: "1.0",
        sparkmail_version: "1.1.2",
        created_at: new Date().toISOString(),
        source_hostname: "sparkmail.local",
        db_dialect: "sqlite",
        domains_count: 2,
        accounts_count: 14,
        messages_count: 420,
        files_count: 68,
        uncompressed_size: 24500000,
      });
      setInspecting(false);
      return;
    }
    try {
      const res = await apiFetch<{ inspection: MigrationBundleInspection }>(
        "/api/v1/admin/backups/migration/inspect",
        {
          method: "POST",
          body: JSON.stringify({ bundle_id: bundleId }),
        },
      );
      setInspection(res.inspection);
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "Failed inspecting migration archive");
    } finally {
      setInspecting(false);
    }
  };

  const handleInspectUploadedFile = async (file: File) => {
    setInspecting(true);
    setSelectedBundleId("");
    setUploadedFile(file);
    setConfirmPhrase("");
    setErrorMsg(null);
    if (!apiEnabled) {
      setInspection({
        valid: true,
        checksum_verified: true,
        format_version: "1.0",
        sparkmail_version: "1.1.2",
        created_at: new Date().toISOString(),
        source_hostname: "external-node",
        db_dialect: "sqlite",
        domains_count: 1,
        accounts_count: 5,
        messages_count: 85,
        files_count: 12,
        uncompressed_size: file.size * 2,
      });
      setInspecting(false);
      return;
    }
    try {
      const form = new FormData();
      form.append("bundle", file);
      const res = await apiFetch<{ inspection: MigrationBundleInspection }>(
        "/api/v1/admin/backups/migration/inspect",
        { method: "POST", body: form },
      );
      setInspection(res.inspection);
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "Failed validating uploaded archive");
      setUploadedFile(null);
    } finally {
      setInspecting(false);
    }
  };

  const handleExecuteRestore = async () => {
    if (confirmPhrase.trim() !== "RESTORE") {
      setErrorMsg("Type RESTORE to confirm applying migration archive.");
      return;
    }
    setRestoring(true);
    setErrorMsg(null);
    if (!apiEnabled) {
      setBanner("Preview: Migration archive verified and restored cleanly.");
      setInspection(null);
      setRestoring(false);
      return;
    }
    try {
      let res: { restored_tables?: number; restored_rows?: number };
      if (uploadedFile) {
        const form = new FormData();
        form.append("bundle", uploadedFile);
        form.append("mode", restoreMode);
        form.append("confirm_phrase", confirmPhrase.trim());
        res = await apiFetch("/api/v1/admin/backups/migration/restore", {
          method: "POST",
          body: form,
        });
      } else {
        res = await apiFetch("/api/v1/admin/backups/migration/restore", {
          method: "POST",
          body: JSON.stringify({
            bundle_id: selectedBundleId,
            mode: restoreMode,
            confirm_phrase: confirmPhrase.trim(),
          }),
        });
      }
      setInspection(null);
      setUploadedFile(null);
      setConfirmPhrase("");
      await loadMigrationData();
      setBanner(
        `Migration restore completed cleanly (${res.restored_tables ?? 0} tables, ${res.restored_rows ?? 0} rows restored).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "Migration restore failed");
    } finally {
      setRestoring(false);
    }
  };

  const handleDownloadBundle = async (bundle: MigrationBundleItem) => {
    if (!apiEnabled) {
      setBanner(`Preview download skipped for ${bundle.filename}`);
      return;
    }
    try {
      const resp = await fetch(`/api/v1/admin/backups/migration/bundles/${bundle.id}/download`, {
        method: "GET",
        credentials: "same-origin",
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = bundle.filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Bundle download failed");
    }
  };

  const handleDeleteBundle = async (bundleId: string) => {
    if (!apiEnabled) {
      setBundles((prev) => prev.filter((b) => b.id !== bundleId));
      return;
    }
    try {
      await apiFetch(`/api/v1/admin/backups/migration/bundles/${bundleId}`, { method: "DELETE" });
      await loadMigrationData();
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "Failed deleting migration bundle");
    }
  };

  const handleAddDestination = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!destName.trim()) return;
    setErrorMsg(null);
    if (!apiEnabled) {
      setDestinations((prev) => [
        ...prev,
        {
          id: `dest-${Date.now()}`,
          name: destName.trim(),
          kind: destKind,
          endpoint: destEndpoint.trim(),
          bucket: destBucket.trim(),
          region: destRegion.trim(),
          path_prefix: "",
          is_default: false,
          enabled: true,
          created_at: new Date().toISOString(),
        },
      ]);
      setDestName("");
      return;
    }
    try {
      await apiFetch("/api/v1/admin/backups/destinations", {
        method: "POST",
        body: JSON.stringify({
          name: destName.trim(),
          kind: destKind,
          endpoint: destEndpoint.trim(),
          bucket: destBucket.trim(),
          region: destRegion.trim(),
        }),
      });
      setDestName("");
      setDestEndpoint("");
      setDestBucket("");
      await loadMigrationData();
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "Failed adding backup destination");
    }
  };

  const handleAddSchedule = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!jobName.trim() || !jobDestId) return;
    setErrorMsg(null);
    if (!apiEnabled) {
      setJobs((prev) => [
        ...prev,
        {
          id: `job-${Date.now()}`,
          name: jobName.trim(),
          destination_id: jobDestId,
          destination_name: destinations.find((d) => d.id === jobDestId)?.name ?? "Target",
          cron_expr: jobCron,
          retention_days: jobRetention,
          include_blobs: true,
          include_configs: true,
          enabled: true,
          last_status: "idle",
          last_run_at: "",
          created_at: new Date().toISOString(),
        },
      ]);
      setJobName("");
      return;
    }
    try {
      await apiFetch("/api/v1/admin/backups/jobs", {
        method: "POST",
        body: JSON.stringify({
          name: jobName.trim(),
          destination_id: jobDestId,
          cron_expr: jobCron.trim(),
          retention_days: Number(jobRetention),
          include_blobs: true,
          include_configs: true,
        }),
      });
      setJobName("");
      await loadMigrationData();
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "Failed adding backup schedule");
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg ? (
        <div role="alert" className="rounded-xl border border-status-danger/40 bg-status-danger/10 px-4 py-2 text-xs text-status-danger">
          {errorMsg}
        </div>
      ) : null}
      {banner ? (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-status-success/40 bg-status-success/10 px-4 py-2 text-xs text-status-success">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{banner}</span>
        </div>
      ) : null}

      {/* 1. Full Portable Server Migration Export & Restore */}
      <PanelCard
        title={t("backups.mig_title", "Full-Server Migration Bundle (Export & Verified Restore)")}
        subtitle={t(
          "backups.mig_sub",
          "Export portable cross-engine SQL/JSON state ({ARGON2ID} hashes, DKIM keys, CAS blobs, mail & DNS configs) into a SHA-256 verified .tar.gz archive for seamless server migration.",
        )}
        icon={<ArchiveRestore className="h-4 w-4 text-accent-text" aria-hidden="true" />}
        accentTop="emerald"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={uploadInputRef}
              type="file"
              accept=".tar.gz,.tgz,application/gzip"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleInspectUploadedFile(file);
                }
                e.currentTarget.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              disabled={inspecting}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-accent-primary"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload &amp; Inspect Bundle
            </button>
            <button
              type="button"
              onClick={() => void handleExportMigration()}
              disabled={exporting}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-accent-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting ? "Exporting..." : "Create Migration Bundle"}
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-5 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBlobs}
                onChange={(e) => setIncludeBlobs(e.target.checked)}
              />
              <span>Include Encrypted Mail Blobs (CAS)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeConfigs}
                onChange={(e) => setIncludeConfigs(e.target.checked)}
              />
              <span>Include DKIM Keys &amp; MTA/Unbound Configs</span>
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-subtle text-[11px] uppercase text-text-muted">
                <tr>
                  <th className="py-2 pr-3">Archive File</th>
                  <th className="py-2 pr-3">Engine / Scope</th>
                  <th className="py-2 pr-3">Size</th>
                  <th className="py-2 pr-3">SHA-256 Digest</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {bundles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-text-secondary">
                      No migration bundles exported yet.
                    </td>
                  </tr>
                ) : (
                  bundles.map((b) => (
                    <tr key={b.id} className="hover:bg-bg-elevated/40">
                      <td className="py-2.5 pr-3">
                        <div className="font-mono font-semibold text-text-primary">{b.filename}</div>
                        <div className="text-[11px] text-text-muted">
                          {new Date(b.created_at).toLocaleString()} · {b.domains_count} domains · {b.accounts_count} mailboxes
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-wrap gap-1">
                          <StatusBadge label={b.db_dialect.toUpperCase()} tone="info" />
                          {b.include_blobs && <StatusBadge label="Blobs" tone="ok" />}
                          {b.include_configs && <StatusBadge label="DKIM/Cfg" tone="ok" />}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-text-secondary">
                        {(b.size_bytes / (1024 * 1024)).toFixed(2)} MB
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-text-muted">
                        {b.sha256.slice(0, 18)}...
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleInspectServerBundle(b.id)}
                            className="inline-flex min-h-[28px] items-center gap-1 rounded border border-border-subtle bg-bg-elevated px-2.5 py-1 text-[11px] font-semibold text-text-primary hover:border-accent-primary"
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            Inspect / Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownloadBundle(b)}
                            aria-label={`Download ${b.filename}`}
                            className="inline-flex min-h-[28px] items-center gap-1 rounded border border-border-subtle bg-bg-elevated px-2 py-1 text-[11px] text-text-secondary hover:text-text-primary"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteBundle(b.id)}
                            aria-label={`Delete ${b.filename}`}
                            className="inline-flex min-h-[28px] items-center gap-1 rounded border border-border-subtle bg-bg-elevated px-2 py-1 text-[11px] text-text-secondary hover:border-status-danger hover:text-status-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </PanelCard>

      {/* 2. Backup Destinations & Scheduled Migration/Snapshot Jobs */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <PanelCard
          title={t("backups.destinations_title", "Backup Storage Destinations (Local / S3 / SFTP)")}
          subtitle="Manage off-host replication targets for Restic and portable migration archives."
          icon={<HardDrive className="h-4 w-4 text-accent-text" aria-hidden="true" />}
        >
          <div className="space-y-3 text-xs">
            <form onSubmit={(e) => void handleAddDestination(e)} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                required
                value={destName}
                onChange={(e) => setDestName(e.target.value)}
                placeholder="Target Name"
                aria-label="Destination Name"
                className="sm:col-span-4 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 text-text-primary"
              />
              <select
                value={destKind}
                onChange={(e) => setDestKind(e.target.value as typeof destKind)}
                aria-label="Destination Kind"
                className="sm:col-span-2 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 text-text-primary"
              >
                <option value="s3">S3</option>
                <option value="sftp">SFTP</option>
                <option value="local">Local</option>
              </select>
              <input
                type="text"
                value={destEndpoint}
                onChange={(e) => setDestEndpoint(e.target.value)}
                placeholder="https://s3.region... or /mnt/backup"
                aria-label="Endpoint"
                className="sm:col-span-4 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 font-mono text-text-primary"
              />
              <button
                type="submit"
                className="sm:col-span-2 inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg bg-accent-primary px-2.5 py-1 font-semibold text-white hover:bg-accent-hover"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add
              </button>
              {destKind === "s3" && (
                <>
                  <input
                    type="text"
                    value={destBucket}
                    onChange={(e) => setDestBucket(e.target.value)}
                    placeholder="S3 Bucket Name"
                    aria-label="S3 Bucket"
                    className="sm:col-span-6 min-h-[30px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 font-mono text-text-primary"
                  />
                  <input
                    type="text"
                    value={destRegion}
                    onChange={(e) => setDestRegion(e.target.value)}
                    placeholder="Region (e.g. ap-southeast-1)"
                    aria-label="S3 Region"
                    className="sm:col-span-6 min-h-[30px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 font-mono text-text-primary"
                  />
                </>
              )}
            </form>

            <div className="space-y-1.5">
              {destinations.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-text-primary flex items-center gap-2">
                      <span>{d.name}</span>
                      <StatusBadge label={d.kind.toUpperCase()} tone="info" />
                      {d.is_default && <StatusBadge label="Default" tone="ok" />}
                    </div>
                    <div className="font-mono text-[11px] text-text-muted truncate">
                      {d.endpoint || "Local filesystem"} {d.bucket ? `· bucket: ${d.bucket}` : ""}
                    </div>
                  </div>
                  {apiEnabled && (
                    <button
                      type="button"
                      onClick={() => void apiFetch(`/api/v1/admin/backups/destinations/${d.id}`, { method: "DELETE" }).then(() => loadMigrationData())}
                      aria-label={`Remove ${d.name}`}
                      className="rounded border border-border-subtle p-1.5 text-text-secondary hover:border-status-danger hover:text-status-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </PanelCard>

        <PanelCard
          title={t("backups.schedules_title", "Automated Backup Schedules")}
          subtitle="Cron-driven retention policies across registered backup destinations."
          icon={<Clock className="h-4 w-4 text-accent-text" aria-hidden="true" />}
        >
          <div className="space-y-3 text-xs">
            <form onSubmit={(e) => void handleAddSchedule(e)} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                required
                value={jobName}
                onChange={(e) => setJobName(e.target.value)}
                placeholder="Schedule Name"
                aria-label="Schedule Name"
                className="sm:col-span-4 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 text-text-primary"
              />
              <select
                value={jobDestId}
                onChange={(e) => setJobDestId(e.target.value)}
                aria-label="Target Destination"
                className="sm:col-span-3 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 text-text-primary"
              >
                <option value="">Destination...</option>
                {destinations.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <input
                type="text"
                value={jobCron}
                onChange={(e) => setJobCron(e.target.value)}
                placeholder="0 2 * * *"
                aria-label="Cron Expression"
                className="sm:col-span-2 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono text-text-primary"
              />
              <input
                type="number"
                min="1"
                max="3650"
                value={jobRetention}
                onChange={(e) => setJobRetention(Number(e.target.value))}
                aria-label="Retention Days"
                className="sm:col-span-1 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-1.5 py-1 font-mono text-text-primary"
              />
              <button
                type="submit"
                className="sm:col-span-2 inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg bg-accent-primary px-2.5 py-1 font-semibold text-white hover:bg-accent-hover"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Save
              </button>
            </form>

            <div className="space-y-1.5">
              {jobs.map((j) => (
                <div key={j.id} className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-text-primary flex items-center gap-2">
                      <span>{j.name}</span>
                      <StatusBadge label={j.cron_expr} tone="info" />
                      <StatusBadge label={`${j.retention_days}d`} tone="ok" />
                    </div>
                    <div className="text-[11px] text-text-muted truncate">
                      Target: {j.destination_name || j.destination_id} · Status: {j.last_status}
                    </div>
                  </div>
                  {apiEnabled && (
                    <button
                      type="button"
                      onClick={() => void apiFetch(`/api/v1/admin/backups/jobs/${j.id}`, { method: "DELETE" }).then(() => loadMigrationData())}
                      aria-label={`Remove schedule ${j.name}`}
                      className="rounded border border-border-subtle p-1.5 text-text-secondary hover:border-status-danger hover:text-status-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </PanelCard>
      </div>

      {/* Preflight Inspection & Transactional Restore Modal */}
      <Modal
        open={Boolean(inspection)}
        onClose={() => {
          setInspection(null);
          setUploadedFile(null);
        }}
        maxWidthClass="max-w-lg"
        title="Preflight Migration Verification & Restore"
        subtitle={uploadedFile ? uploadedFile.name : "Server Archive Verification"}
        titleBadge={
          <StatusBadge
            label={inspection?.checksum_verified ? "SHA-256 Verified" : "Integrity Warning"}
            tone={inspection?.checksum_verified ? "ok" : "error"}
          />
        }
      >
        {inspection && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-border-subtle bg-bg-elevated p-3">
              <div>
                <div className="text-[11px] text-text-muted">Source Host / Dialect</div>
                <div className="font-mono font-semibold text-text-primary">
                  {inspection.source_hostname || "unknown"} ({inspection.db_dialect})
                </div>
              </div>
              <div>
                <div className="text-[11px] text-text-muted">Archived Inventory</div>
                <div className="font-mono font-semibold text-text-primary">
                  {inspection.domains_count} domains · {inspection.accounts_count} accts · {inspection.messages_count} msgs
                </div>
              </div>
              <div>
                <div className="text-[11px] text-text-muted">Files Verified</div>
                <div className="font-mono text-text-secondary">{inspection.files_count} entries</div>
              </div>
              <div>
                <div className="text-[11px] text-text-muted">Created</div>
                <div className="font-mono text-text-secondary">
                  {new Date(inspection.created_at).toLocaleString()}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="mig-restore-mode" className="mb-1 block font-semibold text-text-secondary">
                Restore Strategy
              </label>
              <select
                id="mig-restore-mode"
                value={restoreMode}
                onChange={(e) => setRestoreMode(e.target.value as "merge" | "replace")}
                className="w-full min-h-[34px] rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-text-primary"
              >
                <option value="merge">Merge / Upsert (Safe additive sync preserving live records)</option>
                <option value="replace">Clean Replace (Flush mail/DNS tables before applying bundle)</option>
              </select>
            </div>

            <div>
              <label htmlFor="mig-confirm-phrase" className="mb-1 block font-semibold text-text-secondary">
                Type <span className="font-mono text-status-danger">RESTORE</span> to execute transactional import
              </label>
              <input
                id="mig-confirm-phrase"
                type="text"
                value={confirmPhrase}
                onChange={(e) => setConfirmPhrase(e.target.value)}
                placeholder="RESTORE"
                className="w-full min-h-[34px] rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 font-mono text-text-primary"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border-subtle pt-3">
              <button
                type="button"
                onClick={() => {
                  setInspection(null);
                  setUploadedFile(null);
                }}
                className="min-h-[32px] rounded-lg border border-border-subtle px-3 py-1.5 font-semibold text-text-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restoring || !inspection.checksum_verified || confirmPhrase.trim() !== "RESTORE"}
                onClick={() => void handleExecuteRestore()}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-status-danger px-4 py-1.5 font-semibold text-white disabled:opacity-50"
              >
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                {restoring ? "Restoring..." : "Execute Verified Restore"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default MigrationBackupPanels;

/*
 * HsmStoragePage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRightLeft, HardDrive, Save } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import { apiFetch, APIError } from "../../lib/api";
import { formatBytes, safeFixed } from "../../lib/format";
import { MetricCard } from "../../components/ui/MetricCard";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

interface HSMPolicyState {
  enabled: boolean;
  cold_after_days: number;
  compression_algo: "zstd" | "none";
  dedup_enabled: boolean;
  s3_endpoint: string;
  s3_bucket: string;
  s3_region: string;
}

interface HSMMetricsState {
  hot_bytes: number;
  hot_objects: number;
  cold_bytes: number;
  cold_objects: number;
  compression_ratio: number;
  dedup_savings_pct: number;
}

const DEFAULT_POLICY: HSMPolicyState = {
  enabled: true,
  cold_after_days: 365,
  compression_algo: "zstd",
  dedup_enabled: true,
  s3_endpoint: "",
  s3_bucket: "sparkmail-cold-archive",
  s3_region: "us-east-1",
};

const DEFAULT_METRICS: HSMMetricsState = {
  hot_bytes: 19756849561,
  hot_objects: 14820,
  cold_bytes: 152471339008,
  cold_objects: 84110,
  compression_ratio: 2.4,
  dedup_savings_pct: 41,
};

export const HsmStoragePage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [policy, setPolicy] = useState<HSMPolicyState>(DEFAULT_POLICY);
  const [metrics, setMetrics] = useState<HSMMetricsState>(DEFAULT_METRICS);
  const [migrating, setMigrating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tierNote, setTierNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{
      policy?: HSMPolicyState;
      metrics?: HSMMetricsState;
    }>("/api/v1/admin/hsm/policy")
      .then((res) => {
        if (!active) return;
        if (res.policy) setPolicy(res.policy);
        if (res.metrics) setMetrics(res.metrics);
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError ? err.message : "Failed to load HSM policy",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const handleMigrateNow = async () => {
    setErrorMsg(null);
    setTierNote(null);
    if (!apiEnabled) {
      setTierNote(
        `HSM Worker migrated eligible messages (>${policy.cold_after_days} days) seamlessly to cold_s3 tier.`,
      );
      return;
    }
    setMigrating(true);
    try {
      const res = await apiFetch<{
        migrated_blobs: number;
        migrated_messages: number;
        cutoff_days: number;
        metrics?: HSMMetricsState;
      }>("/api/v1/admin/hsm/migrate", { method: "POST" });
      if (res.metrics) setMetrics(res.metrics);
      setTierNote(
        `Migrated ${res.migrated_blobs} blob(s) and ${res.migrated_messages} message(s) older than ${res.cutoff_days} days to cold_s3.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "HSM tier migration failed",
      );
    } finally {
      setMigrating(false);
    }
  };

  const handleSavePolicy = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setTierNote(null);
    if (!apiEnabled) {
      setTierNote("HSM cold-tiering policy updated in preview mode.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{
        policy?: HSMPolicyState;
        metrics?: HSMMetricsState;
      }>("/api/v1/admin/hsm/policy", {
        method: "PUT",
        body: JSON.stringify(policy),
      });
      if (res.policy) setPolicy(res.policy);
      if (res.metrics) setMetrics(res.metrics);
      setTierNote("Saved HSM tiering & S3 destination policy cleanly.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to save HSM policy",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.hsm_storage")}
        subtitle="Zstd Compressed AES-256-GCM Content-Addressed Blobs & Cold S3 Tiering"
        actions={
          <button
            type="button"
            disabled={migrating}
            onClick={() => void handleMigrateNow()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            {migrating ? "Migrating..." : t("admin.hsm_migrate_now")}
          </button>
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
      {tierNote ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {tierNote}
        </div>
      ) : null}

      <PanelCard
        title="Storage Tier Distribution"
        icon={<HardDrive className="h-4 w-4 text-accent-primary" />}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <MetricCard
            label="Hot NVMe Tier"
            value={formatBytes(metrics.hot_bytes)}
            hint={`${metrics.hot_objects} SHA-256 deduplicated blobs`}
          />
          <MetricCard
            label="Cold S3 Tier"
            value={formatBytes(metrics.cold_bytes)}
            hint={`${metrics.cold_objects} objects · Ratio ${safeFixed(metrics.compression_ratio, 2)}x`}
          />
          <MetricCard
            label="Deduplication Savings"
            value={`${metrics.dedup_savings_pct}%`}
            tone="success"
          />
        </div>
      </PanelCard>

      <PanelCard title="Lifecycle Tiering & S3 Archive Policy">
        <form onSubmit={(e) => void handleSavePolicy(e)} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <label className="block space-y-1">
              <span className="font-semibold text-text-secondary">
                Cold Tier Threshold (Days)
              </span>
              <input
                type="number"
                min={1}
                max={3650}
                value={policy.cold_after_days}
                onChange={(e) =>
                  setPolicy((prev) => ({
                    ...prev,
                    cold_after_days: Number(e.target.value) || 365,
                  }))
                }
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-text-secondary">
                Compression Codec
              </span>
              <select
                value={policy.compression_algo}
                onChange={(e) =>
                  setPolicy((prev) => ({
                    ...prev,
                    compression_algo: e.target.value as "zstd" | "none",
                  }))
                }
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-text-primary"
              >
                <option value="zstd">Zstandard (Zstd)</option>
                <option value="none">Uncompressed</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-text-secondary">
                S3 Bucket Name
              </span>
              <input
                type="text"
                value={policy.s3_bucket}
                onChange={(e) =>
                  setPolicy((prev) => ({ ...prev, s3_bucket: e.target.value }))
                }
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-text-secondary">
                S3 Region
              </span>
              <input
                type="text"
                value={policy.s3_region}
                onChange={(e) =>
                  setPolicy((prev) => ({ ...prev, s3_region: e.target.value }))
                }
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-text-secondary">
              S3-Compatible Endpoint URL (MinIO / R2 / AWS)
            </span>
            <input
              type="url"
              value={policy.s3_endpoint}
              onChange={(e) =>
                setPolicy((prev) => ({ ...prev, s3_endpoint: e.target.value }))
              }
              placeholder="https://s3.us-east-1.amazonaws.com"
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap gap-4 text-xs text-text-secondary">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.enabled}
                  onChange={(e) =>
                    setPolicy((prev) => ({
                      ...prev,
                      enabled: e.target.checked,
                    }))
                  }
                />
                <span>Enable Automated Cold Tiering</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.dedup_enabled}
                  onChange={(e) =>
                    setPolicy((prev) => ({
                      ...prev,
                      dedup_enabled: e.target.checked,
                    }))
                  }
                />
                <span>CAS SHA-256 Deduplication</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving..." : t("common.save")}
            </button>
          </div>
        </form>
      </PanelCard>
    </div>
  );
};

export default HsmStoragePage;

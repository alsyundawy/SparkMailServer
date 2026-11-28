/*
 * BrandingPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Mail, Palette, RotateCcw, Save, Trash2 } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import type { BrandingSettings } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

const DEFAULT_BRANDING: BrandingSettings = {
  brand_name: "SparkMailServer",
  login_subtitle: "Unified Mail, Groupware & Gateway Control",
  accent_color: "#2563EB",
  support_url: "",
  logo_data_url: "",
};

export const BrandingPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
  account,
  branding,
  onBrandingUpdated,
}) => {
  const { t } = useTranslation();
  const [form, setForm] = useState<BrandingSettings>(
    branding ?? DEFAULT_BRANDING,
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const canEdit = !account || account.role === "global_admin";

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<BrandingSettings>("/api/v1/branding")
      .then((res) => {
        if (active && res?.brand_name) {
          setForm(res);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    if (
      file.type === "image/svg+xml" ||
      file.name.toLowerCase().endsWith(".svg") ||
      (file.type !== "image/png" && file.type !== "image/webp")
    ) {
      setNotice(null);
      setErrorMsg(t("admin.svg_blocked_notice"));
      e.target.value = "";
      return;
    }
    if (file.size > 260 * 1024) {
      setErrorMsg("Raster logo must be <= 260 KB (PNG or WebP).");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (dataUrl) {
        setForm((prev) => ({ ...prev, logo_data_url: dataUrl }));
        setNotice(`Loaded safe raster asset: ${file.name}`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    if (!canEdit) {
      setErrorMsg("Only global_admin can modify portal white-label branding.");
      return;
    }
    if (!apiEnabled) {
      onBrandingUpdated?.(form);
      setNotice("White-label branding updated in preview mode.");
      return;
    }
    setSaving(true);
    try {
      const saved = await apiFetch<BrandingSettings>("/api/v1/admin/branding", {
        method: "PUT",
        body: JSON.stringify(form),
      });
      setForm(saved);
      onBrandingUpdated?.(saved);
      setNotice(
        "White-label branding saved and applied across login, webmail & admin shells.",
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to save branding",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setErrorMsg(null);
    setForm(DEFAULT_BRANDING);
    if (!apiEnabled || !canEdit) {
      onBrandingUpdated?.(DEFAULT_BRANDING);
      setNotice("Restored default SparkMailServer branding.");
      return;
    }
    setSaving(true);
    try {
      const saved = await apiFetch<BrandingSettings>("/api/v1/admin/branding", {
        method: "PUT",
        body: JSON.stringify(DEFAULT_BRANDING),
      });
      setForm(saved);
      onBrandingUpdated?.(saved);
      setNotice("Restored default SparkMailServer branding in database.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to reset branding",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.branding")}
        subtitle="Multi-Tenant Portal Titles, WCAG AAA Accents & XSS-Safe Logo Uploads"
      />

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium"
        >
          {errorMsg}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {notice}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <PanelCard
          title="Tenant White-Label Identity"
          icon={<Palette className="h-4 w-4 text-accent-primary" />}
          className="lg:col-span-7"
        >
          <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-text-secondary">
                  Portal Brand Title
                </span>
                <input
                  type="text"
                  maxLength={80}
                  value={form.brand_name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, brand_name: e.target.value }))
                  }
                  disabled={!canEdit}
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-primary"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-text-secondary">
                  Brand Accent Color (Hex)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.accent_color || "#2563EB"}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        accent_color: e.target.value,
                      }))
                    }
                    disabled={!canEdit}
                    aria-label="Accent color picker"
                    className="h-9 w-11 rounded border border-border-subtle bg-bg-elevated cursor-pointer"
                  />
                  <input
                    type="text"
                    value={form.accent_color}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        accent_color: e.target.value,
                      }))
                    }
                    disabled={!canEdit}
                    className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-xs text-text-primary outline-none focus:border-accent-primary"
                  />
                </div>
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-text-secondary">
                Sign-In Portal Subtitle
              </span>
              <input
                type="text"
                maxLength={160}
                value={form.login_subtitle}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    login_subtitle: e.target.value,
                  }))
                }
                disabled={!canEdit}
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-primary"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-text-secondary">
                Helpdesk / Support URL (https://)
              </span>
              <input
                type="url"
                value={form.support_url}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, support_url: e.target.value }))
                }
                placeholder="https://support.example.com"
                disabled={!canEdit}
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-xs text-text-primary outline-none focus:border-accent-primary"
              />
            </label>

            <div className="space-y-1.5 text-xs">
              <span className="font-semibold text-text-secondary block">
                Raster Logo (PNG or WebP, max 260 KB — SVG strictly rejected)
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="file"
                  accept="image/png,image/webp"
                  onChange={onFileSelect}
                  disabled={!canEdit}
                  aria-label="Upload raster logo (PNG or WebP)"
                  className="text-xs text-text-secondary"
                />
                {form.logo_data_url ? (
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, logo_data_url: "" }))
                    }
                    disabled={!canEdit}
                    className="inline-flex items-center gap-1 rounded border border-border-subtle px-2 py-1 text-[11px] text-text-secondary hover:text-status-danger"
                  >
                    <Trash2 className="h-3 w-3" />
                    Remove Logo
                  </button>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={saving || !canEdit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving..." : t("common.save")}
              </button>
              <button
                type="button"
                onClick={() => void handleReset()}
                disabled={saving || !canEdit}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-semibold text-text-secondary hover:text-text-primary disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Defaults
              </button>
            </div>
          </form>
        </PanelCard>

        <PanelCard title="Live Shell Preview" className="lg:col-span-5">
          <div className="rounded-xl border border-border-subtle bg-bg-canvas p-4 space-y-4">
            <div className="flex items-center gap-3 border-b border-border-subtle pb-3">
              {form.logo_data_url ? (
                <img
                  src={form.logo_data_url}
                  alt={form.brand_name}
                  className="h-10 w-10 rounded-xl object-cover border border-border-subtle"
                />
              ) : (
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: form.accent_color || "#2563EB" }}
                >
                  <Mail className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0">
                <p className="font-bold text-sm text-text-primary truncate">
                  {form.brand_name || "SparkMailServer"}
                </p>
                <p className="text-[11px] text-text-secondary truncate">
                  {form.login_subtitle ||
                    "Unified Mail, Groupware & Gateway Control"}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] text-text-secondary">
              <span>Accent swatch</span>
              <span className="inline-flex items-center gap-1.5 font-mono">
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full border border-border-subtle"
                  style={{ backgroundColor: form.accent_color || "#2563EB" }}
                />
                {form.accent_color}
              </span>
            </div>
            {form.support_url ? (
              <p className="text-[11px] font-mono text-accent-text truncate">
                Support: {form.support_url}
              </p>
            ) : null}
          </div>
        </PanelCard>
      </div>
    </div>
  );
};

export default BrandingPage;

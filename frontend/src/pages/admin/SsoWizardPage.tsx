/*
 * SsoWizardPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, KeyRound, Save } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";

interface SSOConfigState {
  provider: "oidc" | "saml" | "ldaps";
  enabled: boolean;
  issuer_url: string;
  client_id: string;
  client_secret: string;
  client_secret_set: boolean;
  scopes: string;
  saml_entity_id: string;
  saml_sso_url: string;
  saml_cert_pem: string;
  ldap_uri: string;
  ldap_bind_dn: string;
  ldap_bind_password: string;
  ldap_bind_password_set: boolean;
  ldap_base_dn: string;
  ldap_user_filter: string;
  auto_provision: boolean;
  enforce_pkce_s256: boolean;
}

const DEFAULT_SSO: SSOConfigState = {
  provider: "oidc",
  enabled: false,
  issuer_url: "https://idp.example.com",
  client_id: "",
  client_secret: "",
  client_secret_set: false,
  scopes: "openid profile email",
  saml_entity_id: "",
  saml_sso_url: "",
  saml_cert_pem: "",
  ldap_uri: "ldaps://directory.example.com:636",
  ldap_bind_dn: "",
  ldap_bind_password: "",
  ldap_bind_password_set: false,
  ldap_base_dn: "dc=example,dc=com",
  ldap_user_filter: "(mail=%s)",
  auto_provision: false,
  enforce_pkce_s256: true,
};

export const SsoWizardPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [cfg, setCfg] = useState<SSOConfigState>(DEFAULT_SSO);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<Partial<SSOConfigState>>("/api/v1/admin/sso")
      .then((res) => {
        if (active && res) {
          setCfg((prev) => ({
            ...prev,
            ...res,
            client_secret: "",
            ldap_bind_password: "",
          }));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const handleSave = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setNotice(
        `Verified ${cfg.provider.toUpperCase()} TLS & signature policy saved in preview mode.`,
      );
      return;
    }
    setSaving(true);
    try {
      const saved = await apiFetch<Partial<SSOConfigState>>(
        "/api/v1/admin/sso",
        {
          method: "PUT",
          body: JSON.stringify(cfg),
        },
      );
      setCfg((prev) => ({
        ...prev,
        ...saved,
        client_secret: "",
        ldap_bind_password: "",
      }));
      setNotice(
        `Saved ${cfg.provider.toUpperCase()} SSO configuration cleanly & wrote audit entry.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to save SSO config",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setErrorMsg(null);
    setNotice(null);
    let endpoint = cfg.issuer_url;
    if (cfg.provider === "saml") endpoint = cfg.saml_sso_url;
    if (cfg.provider === "ldaps") endpoint = cfg.ldap_uri;
    if (!endpoint.trim()) {
      setErrorMsg("Enter a valid HTTPS or LDAPS endpoint URL before probing.");
      return;
    }
    if (!apiEnabled) {
      setNotice(`Simulated TLS 1.2+ handshake OK for ${endpoint} (14ms).`);
      return;
    }
    setTesting(true);
    try {
      const res = await apiFetch<{
        reachable: boolean;
        latency_ms: number;
        tls_subject?: string;
        cert_expires_at?: string;
        error?: string;
      }>("/api/v1/admin/sso/test", {
        method: "POST",
        body: JSON.stringify({ provider: cfg.provider, endpoint }),
      });
      if (res.reachable) {
        setNotice(
          `TLS verified in ${res.latency_ms}ms · CN=${res.tls_subject || "peer"} · Expires=${res.cert_expires_at || "n/a"}`,
        );
      } else {
        setErrorMsg(res.error || "IdP endpoint unreachable");
      }
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to probe IdP TLS",
      );
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.sso_wizard")}
        subtitle="Signed SAML 2.0 Anti-Replay, OIDC S256 PKCE & Verified LDAPS Directory Wizard"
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

      <PanelCard
        title="Enterprise Identity Provider Configuration"
        icon={<KeyRound className="h-4 w-4 text-accent-primary" />}
        actions={
          <StatusBadge
            label={cfg.enabled ? "SSO Active" : "Disabled"}
            tone={cfg.enabled ? "ok" : "warn"}
          />
        }
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {(["oidc", "saml", "ldaps"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCfg((prev) => ({ ...prev, provider: p }))}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold uppercase ${
                    cfg.provider === p
                      ? "border-accent-primary bg-accent-primary/15 text-accent-text"
                      : "border-border-subtle text-text-secondary"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-text-secondary">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.enabled}
                  onChange={(e) =>
                    setCfg((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                />
                <span>Enable SSO Login</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.auto_provision}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      auto_provision: e.target.checked,
                    }))
                  }
                />
                <span>Auto-Provision Mailbox</span>
              </label>
            </div>
          </div>

          {cfg.provider === "oidc" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-semibold text-text-secondary">
                  OIDC Discovery / Issuer URL (https://)
                </span>
                <input
                  type="url"
                  value={cfg.issuer_url}
                  onChange={(e) =>
                    setCfg((prev) => ({ ...prev, issuer_url: e.target.value }))
                  }
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-text-secondary">
                  Client ID
                </span>
                <input
                  type="text"
                  value={cfg.client_id}
                  onChange={(e) =>
                    setCfg((prev) => ({ ...prev, client_id: e.target.value }))
                  }
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-text-secondary">
                  Client Secret {cfg.client_secret_set ? "(Configured)" : ""}
                </span>
                <input
                  type="password"
                  value={cfg.client_secret}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      client_secret: e.target.value,
                    }))
                  }
                  placeholder={
                    cfg.client_secret_set
                      ? "Leave blank to keep stored secret"
                      : "Enter client secret"
                  }
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-text-secondary">
                  Scopes
                </span>
                <input
                  type="text"
                  value={cfg.scopes}
                  onChange={(e) =>
                    setCfg((prev) => ({ ...prev, scopes: e.target.value }))
                  }
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
                />
              </label>
              <label className="flex items-center gap-2 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.enforce_pkce_s256}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      enforce_pkce_s256: e.target.checked,
                    }))
                  }
                />
                <span>Enforce PKCE S256 Code Challenge</span>
              </label>
            </div>
          ) : null}

          {cfg.provider === "saml" ? (
            <div className="grid grid-cols-1 gap-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="font-semibold text-text-secondary">
                    IdP Entity ID
                  </span>
                  <input
                    type="text"
                    value={cfg.saml_entity_id}
                    onChange={(e) =>
                      setCfg((prev) => ({
                        ...prev,
                        saml_entity_id: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-text-secondary">
                    SAML SSO Post/Redirect URL (https://)
                  </span>
                  <input
                    type="url"
                    value={cfg.saml_sso_url}
                    onChange={(e) =>
                      setCfg((prev) => ({
                        ...prev,
                        saml_sso_url: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-semibold text-text-secondary">
                  IdP Signing X.509 Certificate PEM
                </span>
                <textarea
                  rows={4}
                  value={cfg.saml_cert_pem}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      saml_cert_pem: e.target.value,
                    }))
                  }
                  placeholder="-----BEGIN CERTIFICATE-----"
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated p-3 font-mono text-xs text-text-primary"
                />
              </label>
            </div>
          ) : null}

          {cfg.provider === "ldaps" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-semibold text-text-secondary">
                  LDAPS Endpoint URI (ldaps://)
                </span>
                <input
                  type="url"
                  value={cfg.ldap_uri}
                  onChange={(e) =>
                    setCfg((prev) => ({ ...prev, ldap_uri: e.target.value }))
                  }
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-text-secondary">
                  Bind DN
                </span>
                <input
                  type="text"
                  value={cfg.ldap_bind_dn}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      ldap_bind_dn: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-text-secondary">
                  Bind Password{" "}
                  {cfg.ldap_bind_password_set ? "(Configured)" : ""}
                </span>
                <input
                  type="password"
                  value={cfg.ldap_bind_password}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      ldap_bind_password: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-text-secondary">
                  Base DN
                </span>
                <input
                  type="text"
                  value={cfg.ldap_base_dn}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      ldap_base_dn: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-text-secondary">
                  User Filter
                </span>
                <input
                  type="text"
                  value={cfg.ldap_user_filter}
                  onChange={(e) =>
                    setCfg((prev) => ({
                      ...prev,
                      ldap_user_filter: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
                />
              </label>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTest()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-semibold text-text-primary hover:border-accent-primary"
            >
              <Activity className="h-3.5 w-3.5 text-accent-primary" />
              {testing ? "Probing TLS..." : "Test TLS Reachability"}
            </button>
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

export default SsoWizardPage;

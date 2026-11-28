/*
 * SecurityFirewallPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Flame, RefreshCw, ShieldCheck } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { RblPostscreenRpzPanels } from "../../components/admin/RblPostscreenRpzPanels";
import { ThreatIPBlocklistsPanel } from "../../components/admin/ThreatIPBlocklistsPanel";

interface FirewallPortRow {
  port: string;
  service: string;
  status: string;
}

interface WAFConfigState {
  waf_mode: "On" | "DetectionOnly" | "Off";
  active_profiles: string[];
}

const DEFAULT_PORTS: ReadonlyArray<FirewallPortRow> = [
  {
    port: "25 / 465 / 587 (TCP)",
    service: "Postfix SMTP Inbound, SMTPS & Submission",
    status: "open",
  },
  {
    port: "143 / 993 / 110 / 995 (TCP)",
    service: "Dovecot IMAP/IMAPS & POP3/POP3S",
    status: "open",
  },
  {
    port: "4190 (TCP)",
    service: "Dovecot ManageSieve Visual Filter Compiler",
    status: "open",
  },
  {
    port: "80 / 443 (TCP)",
    service:
      "SparkMail Webmail (:80/:443), JMAP, CalDAV/CardDAV, EAS & Coraza v3.8.1 WAF",
    status: "waf-on",
  },
  {
    port: "19443 (TCP)",
    service: "SparkMail Admin Control Plane (:19443 HTTPS + Coraza WAF)",
    status: "rate-limited",
  },
  {
    port: "1688 / 22 (TCP)",
    service: "Hardened OpenSSH Bastion / Management",
    status: "restricted",
  },
  {
    port: "127.0.0.1:53 / 2084 / 10025-10031 / 11332-11334 / 12080 / 19440",
    service: "Internal Loopback Daemons",
    status: "loopback-only",
  },
];

const ALL_PROFILES = ["owasp-crs", "sparkmail-webmail", "sparkmail-admin"];

export const SecurityFirewallPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [waf, setWaf] = useState<WAFConfigState>({
    waf_mode: "On",
    active_profiles: ALL_PROFILES,
  });
  const [ports, setPorts] =
    useState<ReadonlyArray<FirewallPortRow>>(DEFAULT_PORTS);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchFirewallState = useCallback(async () => {
    return apiFetch<{
      waf?: WAFConfigState;
      ports?: FirewallPortRow[];
    }>("/api/v1/security/firewall");
  }, []);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void fetchFirewallState()
      .then((res) => {
        if (!active) return;
        if (res.waf) setWaf(res.waf);
        if (Array.isArray(res.ports) && res.ports.length > 0) {
          setPorts(res.ports);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled, fetchFirewallState]);

  const toggleProfile = (profile: string) => {
    setWaf((prev) => {
      const exists = prev.active_profiles.includes(profile);
      const next = exists
        ? prev.active_profiles.filter((p) => p !== profile)
        : [...prev.active_profiles, profile];
      return { ...prev, active_profiles: next.length > 0 ? next : [profile] };
    });
  };

  const applyWafPolicy = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setNotice(`Coraza WAF policy set to ${waf.waf_mode} in preview mode.`);
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/api/v1/security/waf", {
        method: "PUT",
        body: JSON.stringify(waf),
      });
      const res = await fetchFirewallState();
      if (res.waf) setWaf(res.waf);
      if (Array.isArray(res.ports) && res.ports.length > 0) setPorts(res.ports);
      setNotice(`Synced Coraza WAF (${waf.waf_mode}) & reloaded edge proxy.`);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to update WAF policy",
      );
    } finally {
      setBusy(false);
    }
  };

  const rehydrateBans = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setNotice("Rehydrated nftables/firewalld blocked CIDRs cleanly.");
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/api/v1/security/firewall/rehydrate", { method: "POST" });
      setNotice("Rehydrated firewall ban sets across nftables & CrowdSec.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Firewall rehydration failed",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.security_firewall")}
        subtitle="CrowdSec Engine, nftables/firewalld Dynamic Bans, Postscreen, Unbound RPZ & Coraza WAF"
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={() => void rehydrateBans()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-accent-primary disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Rehydrate Firewall Bans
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
      {notice ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {notice}
        </div>
      ) : null}

      <PanelCard
        title="Coraza WAF v3.8.1 Engine Policy"
        icon={<Flame className="h-4 w-4 text-accent-primary" />}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {(["On", "DetectionOnly", "Off"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setWaf((prev) => ({ ...prev, waf_mode: mode }))}
                className={`rounded-lg border px-3 py-1.5 font-semibold ${
                  waf.waf_mode === mode
                    ? "border-accent-primary bg-accent-primary/15 text-accent-text"
                    : "border-border-subtle text-text-secondary"
                }`}
              >
                SecRuleEngine {mode}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {ALL_PROFILES.map((prof) => (
              <label
                key={prof}
                className="inline-flex items-center gap-1.5 cursor-pointer text-text-secondary"
              >
                <input
                  type="checkbox"
                  checked={waf.active_profiles.includes(prof)}
                  onChange={() => toggleProfile(prof)}
                />
                <span className="font-mono">{prof}</span>
              </label>
            ))}
            <button
              type="button"
              disabled={busy}
              onClick={() => void applyWafPolicy()}
              className="rounded-lg bg-accent-primary px-3.5 py-1.5 font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              Apply WAF Policy
            </button>
          </div>
        </div>
      </PanelCard>

      <ThreatIPBlocklistsPanel apiEnabled={apiEnabled} />

      <RblPostscreenRpzPanels apiEnabled={apiEnabled} />

      <PanelCard
        title="Exposed Service & Firewall Matrix"
        icon={<ShieldCheck className="h-4 w-4 text-accent-primary" />}
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {ports.map((item) => (
            <div
              key={item.port}
              className="flex items-center justify-between rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2.5"
            >
              <div>
                <p className="text-xs font-mono font-medium text-text-primary">
                  {item.port}
                </p>
                <p className="text-xs text-text-secondary">{item.service}</p>
              </div>
              <StatusBadge label={item.status} tone="ok" />
            </div>
          ))}
        </div>
      </PanelCard>
    </div>
  );
};

export default SecurityFirewallPage;

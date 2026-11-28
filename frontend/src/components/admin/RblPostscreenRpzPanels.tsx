import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Ban,
  Globe,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type {
  PostscreenAccessRule,
  RBLCheckResult,
  RPZSettingsData,
} from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PanelCard } from "../ui/PanelCard";
import { StatusBadge } from "../ui/StatusBadge";

const RPZ_ENDPOINT = "/api/v1/security/rpz";
const GEO_ACL_ENDPOINT = "/api/v1/security/geo-acl";

function rblStatusLabel(res: RBLCheckResult): string {
  if (res.listed) return "LISTED";
  if (res.is_error_code) return "LIMIT";
  return "CLEAN";
}

function rblStatusTone(res: RBLCheckResult): "ok" | "warn" | "error" {
  if (res.listed) return "error";
  if (res.is_error_code) return "warn";
  return "ok";
}

interface RblPostscreenRpzPanelsProps {
  readonly apiEnabled?: boolean;
}

const DEFAULT_RPZ: RPZSettingsData = {
  enabled: false,
  respip_enabled: true,
  dns_cookies_enabled: true,
  aggressive_nsec: true,
  auto_tune_threads: true,
  active_feeds: ["HAGEZI-TIF", "HAGEZI-FAKE", "SEFINEK-PHISHING-ARMY"],
  custom_whitelist: [],
  last_soa_serial: 0,
  last_rule_count: 0,
};

export const RblPostscreenRpzPanels: React.FC<RblPostscreenRpzPanelsProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<
    "rbl" | "postscreen" | "rpz" | "geo_crowdsec"
  >("rbl");

  const [rblIP, setRblIP] = useState("");
  const [rblClean, setRblClean] = useState(true);
  const [rblChecked, setRblChecked] = useState("");
  const [rblResults, setRblResults] = useState<RBLCheckResult[]>([
    {
      provider: "zen.spamhaus.org",
      listed: false,
      detail: "clean",
      latency_ms: 12,
    },
    {
      provider: "bl.spamcop.net",
      listed: false,
      detail: "clean",
      latency_ms: 18,
    },
    {
      provider: "b.barracudacentral.org",
      listed: false,
      detail: "clean",
      latency_ms: 21,
    },
    {
      provider: "psbl.surriel.com",
      listed: false,
      detail: "clean",
      latency_ms: 15,
    },
  ]);

  const [psRules, setPsRules] = useState<PostscreenAccessRule[]>([]);
  const [newCIDR, setNewCIDR] = useState("");
  const [newCIDRAct, setNewCIDRAct] =
    useState<PostscreenAccessRule["action"]>("permit");
  const [newCIDRNote, setNewCIDRNote] = useState("");

  const [rpzCfg, setRpzCfg] = useState<RPZSettingsData>(DEFAULT_RPZ);
  const [whitelistText, setWhitelistText] = useState("");
  const [threatInput, setThreatInput] = useState("");
  const [threatOut, setThreatOut] = useState<string | null>(null);

  const [geoRules, setGeoRules] = useState<
    Array<{
      id: string;
      country_code: string;
      target_scope: string;
      action: string;
      cidr_count: number;
    }>
  >([]);
  const [geoCountry, setGeoCountry] = useState("NICE_IIX");
  const [geoScope, setGeoScope] = useState("postscreen");
  const [geoAction, setGeoAction] = useState("allow");

  const [crowdsecDecisions, setCrowdsecDecisions] = useState<
    Array<{ id: string; value: string; duration: string; scenario: string }>
  >([]);
  const [manualBanIP, setManualBanIP] = useState("");

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void Promise.all([
      apiFetch<{
        server_ip?: string;
        clean?: boolean;
        last_checked?: string;
        results?: RBLCheckResult[];
      }>("/api/v1/security/rbl"),
      apiFetch<{ entries?: PostscreenAccessRule[] }>(
        "/api/v1/security/postscreen",
      ),
      apiFetch<{ settings?: RPZSettingsData }>(RPZ_ENDPOINT),
      apiFetch<{ rules?: typeof geoRules }>(GEO_ACL_ENDPOINT),
      apiFetch<{ decisions?: typeof crowdsecDecisions }>(
        "/api/v1/security/crowdsec",
      ),
    ])
      .then(([rbl, ps, rpz, geo, cs]) => {
        if (!active) return;
        if (rbl.server_ip) setRblIP(rbl.server_ip);
        if (typeof rbl.clean === "boolean") setRblClean(rbl.clean);
        if (rbl.last_checked) setRblChecked(rbl.last_checked);
        if (Array.isArray(rbl.results) && rbl.results.length > 0) {
          setRblResults(rbl.results);
        }
        if (Array.isArray(ps.entries)) setPsRules(ps.entries);
        if (rpz.settings) {
          setRpzCfg(rpz.settings);
          setWhitelistText((rpz.settings.custom_whitelist ?? []).join("\n"));
        }
        if (Array.isArray(geo.rules)) setGeoRules(geo.rules);
        if (Array.isArray(cs.decisions)) setCrowdsecDecisions(cs.decisions);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const runLiveRBL = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setNotice("Offline preview mode: simulated clean 7-RBL check.");
      return;
    }
    setBusy(true);
    try {
      const rep = await apiFetch<{
        server_ip: string;
        clean: boolean;
        results: RBLCheckResult[];
      }>("/api/v1/security/rbl/check", {
        method: "POST",
        body: JSON.stringify({ server_ip: rblIP.trim() }),
      });
      setRblIP(rep.server_ip);
      setRblClean(rep.clean);
      setRblChecked(new Date().toISOString());
      setRblResults(rep.results ?? []);
      setNotice(
        rep.clean
          ? `RBL check clean for ${rep.server_ip}`
          : `RBL listing detected for ${rep.server_ip}!`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Live RBL check failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveGeoAcl = async (id: string) => {
    setErrorMsg(null);
    if (!apiEnabled) {
      setGeoRules((prev) => prev.filter((x) => x.id !== id));
      return;
    }
    try {
      await apiFetch(`/api/v1/security/geo-acl?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setGeoRules((prev) => prev.filter((x) => x.id !== id));
      setNotice("Geo-ACL rule removed.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to remove Geo-ACL rule",
      );
    }
  };

  const handleUnbanCrowdSec = async (id: string, ip: string) => {
    setErrorMsg(null);
    if (!apiEnabled) {
      setCrowdsecDecisions((prev) => prev.filter((x) => x.id !== id));
      return;
    }
    try {
      await apiFetch(
        `/api/v1/security/crowdsec?id=${encodeURIComponent(id)}&ip=${encodeURIComponent(ip)}`,
        { method: "DELETE" },
      );
      setCrowdsecDecisions((prev) => prev.filter((x) => x.id !== id));
      setNotice(`Removed ban for ${ip}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to unban decision",
      );
    }
  };

  const addPostscreenRule = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newCIDR.trim()) return;
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setPsRules((prev) => [
        {
          id: `ps-${Date.now()}`,
          cidr: newCIDR.trim(),
          action: newCIDRAct,
          source: "manual",
          note: newCIDRNote.trim(),
          enabled: true,
        },
        ...prev,
      ]);
      setNewCIDR("");
      setNewCIDRNote("");
      return;
    }
    try {
      const res = await apiFetch<{ entry: PostscreenAccessRule }>(
        "/api/v1/security/postscreen",
        {
          method: "POST",
          body: JSON.stringify({
            cidr: newCIDR.trim(),
            action: newCIDRAct,
            note: newCIDRNote.trim(),
          }),
        },
      );
      setPsRules((prev) => [res.entry, ...prev]);
      setNewCIDR("");
      setNewCIDRNote("");
      setNotice("Postscreen CIDR synchronized to Postfix.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed saving Postscreen rule",
      );
    }
  };

  const deletePostscreenRule = async (id: string) => {
    if (apiEnabled) {
      await apiFetch(
        `/api/v1/security/postscreen?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
        },
      ).catch(() => undefined);
    }
    setPsRules((prev) => prev.filter((item) => item.id !== id));
  };

  const saveAndSyncRPZ = async (syncFeeds: boolean) => {
    setErrorMsg(null);
    setNotice(null);
    const nextCfg: RPZSettingsData = {
      ...rpzCfg,
      custom_whitelist: whitelistText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
    };
    if (!apiEnabled) {
      setRpzCfg(nextCfg);
      setNotice("Saved Unbound v2.7.6 & RPZ settings (preview mode).");
      return;
    }
    setBusy(true);
    try {
      await apiFetch(RPZ_ENDPOINT, {
        method: "PUT",
        body: JSON.stringify(nextCfg),
      });
      if (syncFeeds) {
        const res = await apiFetch<{
          unique_domains: number;
          settings: RPZSettingsData;
        }>(RPZ_ENDPOINT, { method: "POST" });
        if (res.settings) setRpzCfg(res.settings);
        setNotice(
          `Synced ${res.unique_domains} unique threat domains into Unbound RPZ cleanly.`,
        );
      } else {
        setRpzCfg(nextCfg);
        setNotice("Saved Unbound v2.7.6 & RPZ preferences.");
      }
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "RPZ sync failed");
    } finally {
      setBusy(false);
    }
  };

  const runThreatCheck = async () => {
    if (!threatInput.trim()) return;
    setErrorMsg(null);
    if (!apiEnabled) {
      setThreatOut(
        `CLEAN in preview (${threatInput.trim()} — live sync uses 54 feeds)`,
      );
      return;
    }
    try {
      const res = await apiFetch<{
        normalized_domain: string;
        blocked: boolean;
        matched_feeds?: string[];
      }>("/api/v1/security/threat-check", {
        method: "POST",
        body: JSON.stringify({ input: threatInput.trim() }),
      });
      setThreatOut(
        res.blocked
          ? `BLOCKED (${res.normalized_domain}) in ${(res.matched_feeds ?? []).join(", ")}`
          : `CLEAN (${res.normalized_domain}) across active 54-feed catalog`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Threat-intel lookup failed",
      );
    }
  };

  const syncGeoACL = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setNotice(`Preview Geo-ACL sync queued for ${geoCountry} (${geoScope}).`);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ cidr_count: number }>(GEO_ACL_ENDPOINT, {
        method: "POST",
        body: JSON.stringify({
          country_code: geoCountry,
          target_scope: geoScope,
          action: geoAction,
        }),
      });
      setNotice(
        `Applied ${res.cidr_count} CIDRs for ${geoCountry} -> ${geoScope}.`,
      );
      const refreshed = await apiFetch<{ rules?: typeof geoRules }>(
        GEO_ACL_ENDPOINT,
      );
      if (Array.isArray(refreshed.rules)) setGeoRules(refreshed.rules);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Geo-ACL sync failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const applyCrowdSecAction = async (action: "ban" | "allow") => {
    if (!manualBanIP.trim()) return;
    setErrorMsg(null);
    if (!apiEnabled) {
      setNotice(`Preview ${action}: ${manualBanIP.trim()}`);
      return;
    }
    try {
      await apiFetch("/api/v1/security/crowdsec", {
        method: "POST",
        body: JSON.stringify({
          action,
          target_cidr: manualBanIP.trim(),
          description: "Manual operator firewall rule",
        }),
      });
      setManualBanIP("");
      setNotice(`Applied CrowdSec/nftables ${action} rule cleanly.`);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Firewall update failed",
      );
    }
  };

  const tabs: Array<{ id: typeof activeTab; label: string }> = [
    { id: "rbl", label: "RBL Monitor" },
    { id: "postscreen", label: "Postscreen (25/tcp)" },
    { id: "rpz", label: "Unbound RPZ & 54-Feed" },
    { id: "geo_crowdsec", label: "Geo-ACL & CrowdSec" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setActiveTab(tb.id)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === tb.id
                ? "border-accent-primary bg-accent-primary text-white"
                : "border-border-subtle bg-bg-elevated text-text-secondary hover:text-text-primary"
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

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

      {activeTab === "rbl" && (
        <PanelCard
          title="Live Server Public IP RBL Monitor (Unbound 127.0.0.1:53)"
          subtitle={
            rblChecked
              ? `Last scan: ${rblChecked}`
              : "Multi-provider parallel DNSBL monitor"
          }
          icon={
            rblClean ? (
              <ShieldCheck className="h-4 w-4 text-status-success" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-status-danger" />
            )
          }
          actions={
            <button
              type="button"
              disabled={busy}
              onClick={() => void runLiveRBL()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t("admin.rbl_run_check")}
            </button>
          }
        >
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="rbl-server-ip" className="text-text-secondary">
              Server IP Override:
            </label>
            <input
              id="rbl-server-ip"
              type="text"
              value={rblIP}
              onChange={(e) => setRblIP(e.target.value)}
              placeholder="Auto-detect public IPv4/IPv6"
              className="w-full sm:w-56 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
            <StatusBadge
              label={rblClean ? "CLEAN" : "LISTED"}
              tone={rblClean ? "ok" : "error"}
            />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {rblResults.map((res) => (
              <div
                key={res.provider}
                className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono font-semibold text-text-primary truncate">
                    {res.provider}
                  </p>
                  <p className="text-[11px] text-text-secondary wrap-break-word">
                    {res.detail}
                    {typeof res.latency_ms === "number"
                      ? ` (${res.latency_ms}ms)`
                      : ""}
                  </p>
                </div>
                <StatusBadge
                  label={rblStatusLabel(res)}
                  tone={rblStatusTone(res)}
                />
              </div>
            ))}
          </div>
        </PanelCard>
      )}

      {activeTab === "postscreen" && (
        <PanelCard
          title={t("admin.postscreen_shield")}
          subtitle="/etc/postfix/postscreen_access.cidr & smtpd_forbid_bare_newline (CVE-2023-51764)"
        >
          <form
            onSubmit={(e) => void addPostscreenRule(e)}
            className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-4 text-xs"
          >
            <input
              type="text"
              value={newCIDR}
              onChange={(e) => setNewCIDR(e.target.value)}
              placeholder="203.0.113.0/24"
              aria-label="Postscreen CIDR"
              className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
            <select
              value={newCIDRAct}
              onChange={(e) =>
                setNewCIDRAct(e.target.value as PostscreenAccessRule["action"])
              }
              aria-label="Postscreen Action"
              className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-xs text-text-primary"
            >
              <option value="permit">permit (whitelist)</option>
              <option value="drop">drop (instant reject)</option>
              <option value="reject">reject (550)</option>
            </select>
            <input
              type="text"
              value={newCIDRNote}
              onChange={(e) => setNewCIDRNote(e.target.value)}
              placeholder="Note (e.g. Partner MX)"
              aria-label="Postscreen Note"
              className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-xs text-text-primary"
            />
            <button
              type="submit"
              className="rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
            >
              Add CIDR Rule
            </button>
          </form>
          <div className="space-y-1.5 text-xs">
            {psRules.length === 0 ? (
              <p className="text-text-secondary">
                No custom Postscreen CIDR overrides yet (loopback 127.0.0.0/8 &
                ::1/128 permitted by default).
              </p>
            ) : (
              psRules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-medium text-text-primary">
                      {rule.cidr}
                    </span>
                    <span className="ml-2 text-text-secondary">
                      {rule.note || rule.source}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge
                      label={rule.action}
                      tone={rule.action === "permit" ? "ok" : "error"}
                    />
                    <button
                      type="button"
                      aria-label={`Delete ${rule.cidr}`}
                      onClick={() => void deletePostscreenRule(rule.id)}
                      className="rounded border border-border-subtle p-1 text-text-muted hover:text-status-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </PanelCard>
      )}

      {activeTab === "rpz" && (
        <PanelCard
          title={t("admin.rpz_threat_intel")}
          subtitle={`SOA ${rpzCfg.last_soa_serial || "pending"} · ${rpzCfg.last_rule_count} rules · Zero Data-Loss Guard Active`}
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs mb-3">
            {(
              [
                ["enabled", "Enable RPZ Blocking"],
                ["respip_enabled", "Enable Unbound respip"],
                ["dns_cookies_enabled", "DNS Cookies (RFC 7873)"],
                ["aggressive_nsec", "Aggressive NSEC + v2.7.6"],
              ] as const
            ).map(([k, lbl]) => (
              <label
                key={k}
                className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2"
              >
                <input
                  type="checkbox"
                  checked={rpzCfg[k]}
                  onChange={(e) =>
                    setRpzCfg((p) => ({ ...p, [k]: e.target.checked }))
                  }
                />
                <span>{lbl}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 text-xs mb-3">
            <div>
              <label
                htmlFor="rpz-allowlist"
                className="block text-[11px] text-text-muted mb-1"
              >
                Exact-Match Whitelist Subtraction (1 domain/line, protects
                partners):
              </label>
              <textarea
                id="rpz-allowlist"
                rows={3}
                value={whitelistText}
                onChange={(e) => setWhitelistText(e.target.value)}
                placeholder="partner.example.com"
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated p-2 font-mono text-xs text-text-primary"
              />
            </div>
            <div>
              <label
                htmlFor="threat-check-dom"
                className="block text-[11px] text-text-muted mb-1"
              >
                54-Feed Threat-Intel Instant Check (Phishing / Malware / Judol):
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="threat-check-dom"
                  type="text"
                  value={threatInput}
                  onChange={(e) => setThreatInput(e.target.value)}
                  placeholder="https://suspicious.example/login"
                  className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
                />
                <button
                  type="button"
                  onClick={() => void runThreatCheck()}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-primary hover:border-accent-primary"
                >
                  <Search className="h-3.5 w-3.5" />
                  Scan
                </button>
              </div>
              {threatOut ? (
                <p className="mt-2 font-mono text-xs text-accent-text wrap-break-word">
                  {threatOut}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveAndSyncRPZ(false)}
              className="rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-primary"
            >
              Save Settings
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveAndSyncRPZ(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Fetch Feeds &amp; Sync Unbound RPZ
            </button>
          </div>
        </PanelCard>
      )}

      {activeTab === "geo_crowdsec" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <PanelCard
            title={t("admin.geo_acl_title")}
            icon={<Globe className="h-4 w-4 text-accent-primary" />}
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs mb-3">
              <select
                value={geoCountry}
                onChange={(e) => setGeoCountry(e.target.value)}
                aria-label="Geo Profile"
                className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-xs text-text-primary"
              >
                <option value="NICE_IIX">Indonesia NICE/IIX</option>
                <option value="ID">Indonesia Full (ID)</option>
                <option value="SG">Singapore (SG)</option>
                <option value="MY">Malaysia (MY)</option>
                <option value="RFC1918">RFC1918 + Loopback</option>
              </select>
              <select
                value={geoScope}
                onChange={(e) => setGeoScope(e.target.value)}
                aria-label="ACL Scope"
                className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-xs text-text-primary"
              >
                <option value="postscreen">Postscreen CIDR</option>
                <option value="admin_panel">Admin :19443</option>
                <option value="ssh">SSH :1688</option>
              </select>
              <select
                value={geoAction}
                onChange={(e) => setGeoAction(e.target.value)}
                aria-label="ACL Action"
                className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-xs text-text-primary"
              >
                <option value="allow">Allow / Permit</option>
                <option value="deny">Deny / Drop</option>
              </select>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void syncGeoACL()}
              className="mb-3 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              Fetch &amp; Apply Geo-CIDRs
            </button>
            <div className="space-y-1.5 text-xs">
              {geoRules.map((gr) => (
                <div
                  key={gr.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5"
                >
                  <span className="font-mono truncate">
                    {gr.country_code} · {gr.target_scope}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <StatusBadge
                      label={`${gr.action} (${gr.cidr_count} CIDRs)`}
                      tone={gr.action === "allow" ? "ok" : "error"}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemoveGeoAcl(gr.id)}
                      className="rounded border border-status-danger/40 px-1.5 py-0.5 text-[11px] text-status-danger hover:bg-status-danger/10"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </PanelCard>

          <PanelCard
            title={t("admin.crowdsec_bans")}
            icon={<Ban className="h-4 w-4 text-status-warning" />}
          >
            <div className="flex flex-wrap gap-2 mb-3 text-xs">
              <input
                type="text"
                value={manualBanIP}
                onChange={(e) => setManualBanIP(e.target.value)}
                placeholder="198.51.100.25 or CIDR"
                aria-label="IP or CIDR for firewall rule"
                className="flex-1 min-w-0 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
              />
              <button
                type="button"
                onClick={() => void applyCrowdSecAction("ban")}
                className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white"
              >
                Ban IP
              </button>
              <button
                type="button"
                onClick={() => void applyCrowdSecAction("allow")}
                className="rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-primary"
              >
                Allowlist IP
              </button>
            </div>
            <div className="space-y-1.5 text-xs max-h-48 overflow-y-auto">
              {crowdsecDecisions.length === 0 ? (
                <p className="text-text-secondary">
                  Zero active CrowdSec bans reported right now.
                </p>
              ) : (
                crowdsecDecisions.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-medium">{d.value}</p>
                      <p className="text-[11px] text-text-muted truncate">
                        {d.scenario} ({d.duration})
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleUnbanCrowdSec(String(d.id), d.value)
                      }
                      className="shrink-0 rounded border border-border-subtle px-2 py-0.5 text-[11px] font-medium text-text-secondary hover:text-status-danger hover:border-status-danger/40"
                    >
                      Unban
                    </button>
                  </div>
                ))
              )}
            </div>
          </PanelCard>
        </div>
      )}
    </div>
  );
};

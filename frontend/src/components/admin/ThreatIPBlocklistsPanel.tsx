/*
 * ThreatIPBlocklistsPanel.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  DownloadCloud,
  ExternalLink,
  RefreshCw,
  Save,
  ShieldBan,
  Square,
} from "lucide-react";
import { apiFetch, APIError } from "../../lib/api";
import { PanelCard } from "../ui/PanelCard";
import { StatusBadge, type BadgeTone } from "../ui/StatusBadge";

interface ThreatIPFeedSpec {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly description: string;
  readonly url: string;
  readonly homepage: string;
  readonly default_on: boolean;
}

interface ThreatIPFeedSyncResult {
  readonly feed_id: string;
  readonly name: string;
  readonly entries: number;
  readonly status: string;
  readonly error?: string;
}

interface ThreatIPBlocklistSettings {
  readonly enabled: boolean;
  readonly apply_firewall: boolean;
  readonly apply_waf: boolean;
  readonly enabled_feeds: string[];
  readonly auto_sync_hours: number;
  readonly total_ipv4: number;
  readonly total_ipv6: number;
  readonly total_coalesced: number;
  readonly last_synced_at?: string;
  readonly last_error?: string;
  readonly feed_results?: ThreatIPFeedSyncResult[];
}

interface ThreatIPBlocklistsResponse {
  readonly catalog?: ThreatIPFeedSpec[];
  readonly settings?: ThreatIPBlocklistSettings;
  readonly ok?: boolean;
}

export const CURATED_IP_BLOCKLISTS_10: ReadonlyArray<ThreatIPFeedSpec> = [
  {
    id: "bdsatib",
    name: "Binary Defense Systems Artillery Threat Intelligence Banlist",
    provider: "Binary Defense Systems",
    description:
      "Real-time attacker honeypot & Artillery threat intelligence banlist.",
    url: "https://www.binarydefense.com/banlist.txt",
    homepage: "https://www.binarydefense.com/",
    default_on: true,
  },
  {
    id: "blocklist",
    name: "Blocklist.de Fail2Ban Reporting (all)",
    provider: "blocklist.de",
    description:
      "Aggregated Fail2Ban attack IPs reported over the last 48 hours (SSH, mail, HTTP).",
    url: "https://lists.blocklist.de/lists/all.txt",
    homepage: "https://www.blocklist.de/en/export.html",
    default_on: true,
  },
  {
    id: "bfblocker",
    name: "BruteForceBlocker",
    provider: "danger.rulez.sk",
    description:
      "Hosts attempting repeated SSH and mail brute-force intrusions.",
    url: "https://danger.rulez.sk/projects/bruteforceblocker/blist.php",
    homepage: "https://danger.rulez.sk/index.php/bruteforceblocker/",
    default_on: true,
  },
  {
    id: "cnisarmy",
    name: "CINS Army List",
    provider: "Sentinel IPS / CINS Score",
    description:
      "CINS Active Threat Intelligence bad guys list with zero-false-positive threshold.",
    url: "https://cinsscore.com/list/ci-badguys.txt",
    homepage: "https://cinsscore.com/",
    default_on: true,
  },
  {
    id: "feodoc2",
    name: "FEODO Tracker: Botnet C2 (Recommended)",
    provider: "abuse.ch",
    description:
      "Recommended Feodo Tracker active botnet command-and-control (C2) IP blocklist.",
    url: "https://feodotracker.abuse.ch/downloads/ipblocklist_recommended.txt",
    homepage: "https://feodotracker.abuse.ch/blocklist/",
    default_on: true,
  },
  {
    id: "firehol1",
    name: "FireHOL IP List Level 1",
    provider: "FireHOL",
    description:
      "Minimal false-positive composition of malicious & hijacked IPv4 netblocks (private/bogon stripped).",
    url: "https://iplists.firehol.org/files/firehol_level1.netset",
    homepage: "https://iplists.firehol.org/",
    default_on: true,
  },
  {
    id: "greensnow",
    name: "GreenSnow",
    provider: "greensnow.co",
    description:
      "Automated honeypot blocklist covering SMTP, SSH, HTTP & scan offenders.",
    url: "https://blocklist.greensnow.co/greensnow.txt",
    homepage: "https://greensnow.co/",
    default_on: true,
  },
  {
    id: "ipsum",
    name: "IPsum",
    provider: "stamparm/ipsum",
    description:
      "Multi-source threat intelligence feed aggregated at confidence level >= 3.",
    url: "https://raw.githubusercontent.com/stamparm/ipsum/master/levels/3.txt",
    homepage: "https://github.com/stamparm/ipsum",
    default_on: true,
  },
  {
    id: "spamhaus",
    name: "Spamhaus Don't Route Or Peer List (DROP)",
    provider: "Spamhaus",
    description:
      "Hijacked & cybercrime-controlled IPv4 netblocks safe to drop completely at perimeter.",
    url: "https://www.spamhaus.org/drop/drop.txt",
    homepage: "https://www.spamhaus.org/drop/",
    default_on: true,
  },
  {
    id: "spamhaus6",
    name: "Spamhaus IPv6 DROP List (DROPv6)",
    provider: "Spamhaus",
    description:
      "Hijacked & cybercrime-controlled IPv6 netblocks safe to drop at perimeter.",
    url: "https://www.spamhaus.org/drop/dropv6.txt",
    homepage: "https://www.spamhaus.org/drop/",
    default_on: true,
  },
];

const ALL_FEED_IDS = CURATED_IP_BLOCKLISTS_10.map((f) => f.id);
const BLOCKLISTS_ENDPOINT = "/api/v1/security/firewall/blocklists";

function resolveFeedBadgeTone(
  result: ThreatIPFeedSyncResult | undefined,
  checked: boolean,
): BadgeTone {
  if (result && result.status !== "ok") return "warn";
  return checked ? "ok" : "info";
}

function resolveFeedBadgeLabel(
  result: ThreatIPFeedSyncResult | undefined,
  checked: boolean,
): string {
  if (result) return `${result.entries.toLocaleString()} CIDRs`;
  return checked ? "Enabled" : "Off";
}

interface ThreatIPBlocklistsPanelProps {
  readonly apiEnabled: boolean;
}

export const ThreatIPBlocklistsPanel: React.FC<
  ThreatIPBlocklistsPanelProps
> = ({ apiEnabled }) => {
  const [catalog, setCatalog] = useState<ReadonlyArray<ThreatIPFeedSpec>>(
    CURATED_IP_BLOCKLISTS_10,
  );
  const [settings, setSettings] = useState<ThreatIPBlocklistSettings>({
    enabled: false,
    apply_firewall: true,
    apply_waf: true,
    enabled_feeds: ALL_FEED_IDS,
    auto_sync_hours: 6,
    total_ipv4: 0,
    total_ipv6: 0,
    total_coalesced: 0,
    feed_results: [],
  });
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    const res = await apiFetch<ThreatIPBlocklistsResponse>(BLOCKLISTS_ENDPOINT);
    if (Array.isArray(res.catalog) && res.catalog.length > 0) {
      setCatalog(res.catalog);
    }
    if (res.settings) {
      setSettings(res.settings);
    }
  }, []);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<ThreatIPBlocklistsResponse>(BLOCKLISTS_ENDPOINT)
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res.catalog) && res.catalog.length > 0) {
          setCatalog(res.catalog);
        }
        if (res.settings) {
          setSettings(res.settings);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const resultMap = useMemo(() => {
    const map = new Map<string, ThreatIPFeedSyncResult>();
    for (const row of settings.feed_results ?? []) {
      map.set(row.feed_id, row);
    }
    return map;
  }, [settings.feed_results]);

  const toggleFeed = (feedId: string) => {
    setSettings((prev) => {
      const exists = prev.enabled_feeds.includes(feedId);
      const next = exists
        ? prev.enabled_feeds.filter((id) => id !== feedId)
        : [...prev.enabled_feeds, feedId];
      return { ...prev, enabled_feeds: next };
    });
  };

  const selectAllFeeds = () => {
    setSettings((prev) => ({
      ...prev,
      enabled_feeds: catalog.map((item) => item.id),
    }));
  };

  const clearAllFeeds = () => {
    setSettings((prev) => ({ ...prev, enabled_feeds: [] }));
  };

  const handleSavePolicy = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setNotice(
        `Saved incoming blocklist policy (${settings.enabled_feeds.length} feeds selected) in preview mode.`,
      );
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<ThreatIPBlocklistsResponse>(
        BLOCKLISTS_ENDPOINT,
        {
          method: "PUT",
          body: JSON.stringify({
            enabled: settings.enabled,
            apply_firewall: settings.apply_firewall,
            apply_waf: settings.apply_waf,
            enabled_feeds: settings.enabled_feeds,
            auto_sync_hours: settings.auto_sync_hours,
          }),
        },
      );
      if (res.settings) setSettings(res.settings);
      setNotice(
        settings.enabled
          ? "Saved incoming Firewall & Coraza WAF blocklist policy."
          : "Disabled incoming Threat IP blocklist enforcement cleanly.",
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError
          ? err.message
          : "Failed to save blocklist policy",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleFetchAndApply = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (settings.enabled_feeds.length === 0) {
      setErrorMsg("Select at least one incoming IP blocklist feed first.");
      return;
    }
    if (!apiEnabled) {
      const simulatedCount = settings.enabled_feeds.length * 1420;
      setSettings((prev) => ({
        ...prev,
        enabled: true,
        total_ipv4: simulatedCount,
        total_ipv6: prev.enabled_feeds.includes("spamhaus6") ? 84 : 0,
        total_coalesced:
          simulatedCount + (prev.enabled_feeds.includes("spamhaus6") ? 84 : 0),
        last_synced_at: new Date().toISOString(),
        feed_results: prev.enabled_feeds.map((id) => ({
          feed_id: id,
          name: id,
          entries: id === "spamhaus6" ? 84 : 1420,
          status: "ok",
        })),
      }));
      setNotice(
        `Applied ${settings.enabled_feeds.length} blocklist feeds in preview mode.`,
      );
      return;
    }
    setSyncing(true);
    try {
      const res = await apiFetch<ThreatIPBlocklistsResponse>(
        `${BLOCKLISTS_ENDPOINT}/sync`,
        {
          method: "POST",
          body: JSON.stringify({
            enabled: true,
            apply_firewall: settings.apply_firewall,
            apply_waf: settings.apply_waf,
            enabled_feeds: settings.enabled_feeds,
          }),
        },
      );
      if (res.settings) {
        setSettings(res.settings);
      } else {
        await loadState();
      }
      setNotice(
        "Fetched threat feeds and applied incoming blocks across Firewall & Coraza WAF.",
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError
          ? err.message
          : "Failed to synchronize threat IP blocklists",
      );
    } finally {
      setSyncing(false);
    }
  };

  const feedSummaryBadge = `${settings.enabled_feeds.length} / ${catalog.length} selected`;
  const lastSyncLabel = settings.last_synced_at
    ? new Date(settings.last_synced_at).toLocaleString()
    : "Not synchronized yet";

  return (
    <PanelCard
      title="Incoming Threat Intelligence IP Blocklists (Firewall & Coraza WAF)"
      subtitle="Block known malicious scanners, C2 botnets, brute-force hosts, and Spamhaus DROP netblocks before traffic reaches Postfix, Dovecot, Webmail, or Admin."
      icon={<ShieldBan className="h-4 w-4 text-accent-primary" />}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            label={settings.enabled ? "Enforcing" : "Paused"}
            tone={settings.enabled ? "ok" : "warn"}
          />
          <StatusBadge label={feedSummaryBadge} tone="info" />
        </div>
      }
    >
      <div className="space-y-4">
        {errorMsg ? (
          <div
            role="alert"
            className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs font-medium text-status-danger"
          >
            {errorMsg}
          </div>
        ) : null}
        {notice ? (
          <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs font-medium text-status-success">
            {notice}
          </div>
        ) : null}
        {settings.last_error ? (
          <div className="rounded-lg border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
            Last sync notice: {settings.last_error}
          </div>
        ) : null}

        {/* Enforcement Plane Toggles + Stats */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-border-subtle bg-bg-elevated p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-start gap-2.5 text-xs text-text-primary">
            <input
              id="threat-blocklist-enabled"
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, enabled: e.target.checked }))
              }
              className="min-w-6 min-h-6 w-6 h-6 cursor-pointer shrink-0 accent-blue-600"
            />
            <div className="min-w-0">
              <label
                htmlFor="threat-blocklist-enabled"
                className="block cursor-pointer font-semibold"
              >
                Enable Incoming Blocklists
              </label>
              <span className="text-text-secondary">
                Master switch for perimeter drops
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 text-xs text-text-primary">
            <input
              id="threat-blocklist-firewall"
              type="checkbox"
              checked={settings.apply_firewall}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  apply_firewall: e.target.checked,
                }))
              }
              className="min-w-6 min-h-6 w-6 h-6 cursor-pointer shrink-0 accent-blue-600"
            />
            <div className="min-w-0">
              <label
                htmlFor="threat-blocklist-firewall"
                className="block cursor-pointer font-semibold"
              >
                Host Firewall (nftables/firewalld)
              </label>
              <span className="text-text-secondary">
                Drop before SMTP, IMAP & HTTP/S
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 text-xs text-text-primary">
            <input
              id="threat-blocklist-waf"
              type="checkbox"
              checked={settings.apply_waf}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  apply_waf: e.target.checked,
                }))
              }
              className="min-w-6 min-h-6 w-6 h-6 cursor-pointer shrink-0 accent-blue-600"
            />
            <div className="min-w-0">
              <label
                htmlFor="threat-blocklist-waf"
                className="block cursor-pointer font-semibold"
              >
                Coraza WAF (HTTP 403 Deny)
              </label>
              <span className="text-text-secondary">
                Enforce @ipMatchFromFile on :443/:19443
              </span>
            </div>
          </div>

          <div className="flex flex-col justify-center gap-1 text-xs">
            <label
              htmlFor="blocklist-refresh-hours"
              className="font-semibold text-text-primary"
            >
              Auto-Refresh Interval
            </label>
            <select
              id="blocklist-refresh-hours"
              value={settings.auto_sync_hours}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  auto_sync_hours: Number(e.target.value) || 6,
                }))
              }
              className="min-h-8 rounded-lg border border-border-subtle bg-bg-card px-2.5 text-xs text-text-primary"
            >
              <option value={3}>Every 3 hours</option>
              <option value={6}>Every 6 hours (Recommended)</option>
              <option value={12}>Every 12 hours</option>
              <option value={24}>Every 24 hours</option>
            </select>
          </div>
        </div>

        {/* Summary Metrics & Quick Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-text-secondary">
            <span>
              Coalesced IPv4:{" "}
              <strong className="font-mono text-text-primary">
                {settings.total_ipv4.toLocaleString()}
              </strong>
            </span>
            <span>
              Coalesced IPv6:{" "}
              <strong className="font-mono text-text-primary">
                {settings.total_ipv6.toLocaleString()}
              </strong>
            </span>
            <span>
              Last Synced:{" "}
              <strong className="text-text-primary">{lastSyncLabel}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={selectAllFeeds}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 font-medium text-text-primary hover:border-accent-primary"
            >
              <CheckSquare className="h-3.5 w-3.5" />
              Select All 10
            </button>
            <button
              type="button"
              onClick={clearAllFeeds}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 font-medium text-text-secondary hover:text-text-primary"
            >
              <Square className="h-3.5 w-3.5" />
              Clear
            </button>
            <button
              type="button"
              disabled={saving || syncing}
              onClick={() => void handleSavePolicy()}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-card px-3 font-semibold text-text-primary hover:border-accent-primary disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving..." : "Save Policy"}
            </button>
            <button
              type="button"
              disabled={saving || syncing}
              onClick={() => void handleFetchAndApply()}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-accent-primary px-3.5 font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {syncing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <DownloadCloud className="h-3.5 w-3.5" />
              )}
              {syncing ? "Syncing Feeds..." : "Fetch & Apply Blocklists"}
            </button>
          </div>
        </div>

        {/* 10 Curated Threat Feed Checkboxes */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {catalog.map((feed) => {
            const checked = settings.enabled_feeds.includes(feed.id);
            const result = resultMap.get(feed.id);
            const badgeTone = resolveFeedBadgeTone(result, checked);
            const badgeLabel = resolveFeedBadgeLabel(result, checked);

            return (
              <div
                key={feed.id}
                className={`rounded-xl border p-3 transition-colors ${
                  checked
                    ? "border-accent-primary/45 bg-accent-primary/5"
                    : "border-border-subtle bg-bg-elevated/60"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-start gap-2.5">
                      <input
                        id={`threat-feed-${feed.id}`}
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFeed(feed.id)}
                        className="min-w-6 min-h-6 w-6 h-6 cursor-pointer shrink-0 accent-blue-600"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label
                            htmlFor={`threat-feed-${feed.id}`}
                            className="cursor-pointer text-xs font-semibold text-text-primary wrap-break-word"
                          >
                            {feed.name}
                          </label>
                          <code className="rounded bg-bg-card px-1.5 py-0.5 font-mono text-[11px] text-accent-text border border-border-subtle">
                            {feed.id}
                          </code>
                        </div>
                        <p className="text-[11px] text-text-secondary wrap-break-word">
                          {feed.description}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-6 text-[11px] text-text-muted">
                      <span className="font-mono break-all">{feed.url}</span>
                      <a
                        href={feed.homepage}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-6 inline-flex items-center gap-1 px-1.5 rounded text-accent-text hover:underline shrink-0"
                      >
                        Source <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    {result?.error ? (
                      <p className="pl-6 text-[11px] text-status-warning wrap-break-word">
                        {result.status}: {result.error}
                      </p>
                    ) : null}
                  </div>
                  <StatusBadge label={badgeLabel} tone={badgeTone} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </PanelCard>
  );
};

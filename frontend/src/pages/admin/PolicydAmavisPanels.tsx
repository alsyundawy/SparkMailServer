import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, Play, Save, Shield, SlidersHorizontal } from "lucide-react";
import type {
  AmavisPolicyConfig,
  PolicydEventItem,
  PolicydSettings,
} from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";

const ANTISPAM_ANALYTICS_ENDPOINT = "/api/v1/admin/gateway/antispam-analytics";

const DEFAULT_POLICYD: PolicydSettings = {
  id: "default",
  enabled: true,
  dry_run: false,
  dnsbl_zones: [
    "zen.spamhaus.org",
    "bl.spamcop.net",
    "b.barracudacentral.org",
    "psbl.surriel.com",
    "dbl.spamhaus.org",
  ],
  defer_threshold: 4.5,
  reject_threshold: 8.5,
  greylist_enabled: true,
  greylist_delay_sec: 300,
  greylist_max_age_days: 35,
  auto_whitelist_hits: 2,
  ipv4_prefix_len: 24,
  ipv6_prefix_len: 64,
  normalize_verp: true,
  bypass_sasl_auth: true,
  accounting_enabled: true,
  max_msgs_per_window: 250,
  max_bytes_per_window: 262144000,
  window_seconds: 3600,
};

const DEFAULT_AMAVIS: AmavisPolicyConfig = {
  id: "default",
  enabled: true,
  spam_tag_level: 2.0,
  spam_tag2_level: 6.2,
  spam_kill_level: 8.5,
  virus_quarantine_enabled: true,
  banned_files_quarantine: true,
  av_scan_enabled: true,
  dkim_verify: true,
  max_levels: 14,
  max_files: 1500,
  inet_socket_ports: "10024,10027",
  reinject_port: 10028,
};

interface PolicydAmavisPanelsProps {
  readonly apiEnabled: boolean;
}

export const PolicydAmavisPanels: React.FC<PolicydAmavisPanelsProps> = ({
  apiEnabled,
}) => {
  const { t } = useTranslation();
  const [policyd, setPolicyd] = useState<PolicydSettings>({
    ...DEFAULT_POLICYD,
    spamhaus_dqs_key: "",
    threat_intel_enabled: true,
    threat_intel_penalty: 5.0,
    postscreen_enabled: true,
  });
  const [events, setEvents] = useState<ReadonlyArray<PolicydEventItem>>([]);
  const [summary, setSummary] = useState({
    total_events: 0,
    rejected_count: 0,
    deferred_count: 0,
    greylist_tuples: 0,
  });
  const [amavis, setAmavis] = useState<AmavisPolicyConfig>(DEFAULT_AMAVIS);
  const [rspamdStats, setRspamdStats] = useState({
    scanned: 0,
    spam_count: 0,
    ham_count: 0,
    learned: 0,
  });
  const [secPrefs, setSecPrefs] = useState({
    rspamd_id_rules_enabled: false,
    clamav_unofficial_enabled: false,
    clamav_sanesecurity: true,
    clamav_urlhaus: true,
    quarantine_digest_hour: 8,
    queue_alert_threshold: 250,
    certbot_reload_services: "nginx,postfix,dovecot",
    sync_certbot_hook: false,
  });
  const [bayesQid, setBayesQid] = useState("");
  const [simIp, setSimIp] = useState("198.51.100.42");
  const [simSender, setSimSender] = useState("bounce+123@newsletter.example");
  const [simRecip, setSimRecip] = useState("mailadmin@sparkmail.local");
  const [simOutput, setSimOutput] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void Promise.all([
      apiFetch<{
        settings?: PolicydSettings;
        events?: PolicydEventItem[];
        summary?: typeof summary;
      }>("/api/v1/admin/gateway/policyd"),
      apiFetch<{ policy?: AmavisPolicyConfig }>("/api/v1/admin/gateway/amavis"),
      apiFetch<{
        stats?: typeof rspamdStats;
        prefs?: typeof secPrefs;
      }>(ANTISPAM_ANALYTICS_ENDPOINT),
    ])
      .then(([pRes, aRes, rRes]) => {
        if (!active) return;
        if (pRes.settings) setPolicyd(pRes.settings);
        if (Array.isArray(pRes.events)) setEvents(pRes.events);
        if (pRes.summary) setSummary(pRes.summary);
        if (aRes.policy) setAmavis(aRes.policy);
        if (rRes.stats) setRspamdStats(rRes.stats);
        if (rRes.prefs) setSecPrefs((prev) => ({ ...prev, ...rRes.prefs }));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const handleSavePolicyd = async () => {
    setNotice(null);
    setErrMsg(null);
    if (apiEnabled) {
      try {
        await apiFetch("/api/v1/admin/gateway/policyd", {
          method: "PUT",
          body: JSON.stringify(policyd),
        });
      } catch (err) {
        setErrMsg(
          err instanceof APIError
            ? err.message
            : "Failed to save policyd settings",
        );
        return;
      }
    }
    setNotice("sparkmail-policyd (5-in-1 policy engine) saved cleanly.");
  };

  const handleSimulatePolicyd = async () => {
    setErrMsg(null);
    if (apiEnabled) {
      try {
        const res = await apiFetch<{
          action: string;
          verdict: string;
          stage: string;
          score: number;
          reasons?: string[];
        }>("/api/v1/admin/gateway/policyd/simulate", {
          method: "POST",
          body: JSON.stringify({
            client_address: simIp,
            sender: simSender,
            recipient: simRecip,
            helo_name: "mail.sender.example",
          }),
        });
        setSimOutput(
          `${res.verdict} (${res.stage}, score=${res.score.toFixed(2)}): ${res.action}`,
        );
        return;
      } catch (err) {
        setErrMsg(
          err instanceof APIError ? err.message : "Policyd simulation failed",
        );
        return;
      }
    }
    setSimOutput(
      `DEFER_IF_PERMIT (postgrey_greyfix, score=0.00): Retry in ${policyd.greylist_delay_sec}s for /${policyd.ipv4_prefix_len} prefix`,
    );
  };

  const handleSaveAmavis = async () => {
    setNotice(null);
    setErrMsg(null);
    if (apiEnabled) {
      try {
        await apiFetch("/api/v1/admin/gateway/amavis", {
          method: "PUT",
          body: JSON.stringify(amavis),
        });
      } catch (err) {
        setErrMsg(
          err instanceof APIError
            ? err.message
            : "Failed to sync amavisd config",
        );
        return;
      }
    }
    setNotice("sparkmail-amavis (amavisd-new 2.15.0) policy synced cleanly.");
  };

  const handleSyncSecurityFeeds = async () => {
    setErrMsg(null);
    if (apiEnabled) {
      try {
        await apiFetch("/api/v1/admin/gateway/security-prefs", {
          method: "PUT",
          body: JSON.stringify(secPrefs),
        });
      } catch (err) {
        setErrMsg(
          err instanceof APIError
            ? err.message
            : "Failed syncing regional & AV rules",
        );
        return;
      }
    }
    setNotice("Regional phishing ruleset & ClamAV feeds synced cleanly.");
  };

  const handleLearnBayes = async (action: "learn_spam" | "learn_ham") => {
    const qid = bayesQid.trim();
    if (!qid) return;
    setErrMsg(null);
    if (apiEnabled) {
      try {
        await apiFetch(ANTISPAM_ANALYTICS_ENDPOINT, {
          method: "POST",
          body: JSON.stringify({ action, qid }),
        });
      } catch (err) {
        setErrMsg(
          err instanceof APIError
            ? err.message
            : "Failed training Rspamd Bayes",
        );
        return;
      }
    }
    setNotice(
      `Trained Rspamd Bayes ${action === "learn_spam" ? "Spam" : "Ham"} on QID ${qid}.`,
    );
  };

  return (
    <div className="space-y-4">
      {errMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium"
        >
          {errMsg}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {notice}
        </div>
      ) : null}

      <PanelCard
        title="sparkmail-policyd Unified Policy Engine (127.0.0.1:10031)"
        subtitle="policyd-weight + cbpolicyd + postgrey + Greyfix + mtpolicyd"
        icon={<SlidersHorizontal className="h-4 w-4 text-accent-primary" />}
        actions={
          <button
            type="button"
            onClick={() => void handleSavePolicyd()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
          >
            <Save className="h-3.5 w-3.5" />
            Save Policyd
          </button>
        }
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs mb-3">
          <div className="rounded-lg border border-border-subtle bg-bg-elevated p-2.5">
            <div className="text-[11px] text-text-muted">Evaluations</div>
            <div className="font-mono font-semibold text-text-primary">
              {summary.total_events}
            </div>
          </div>
          <div className="rounded-lg border border-border-subtle bg-bg-elevated p-2.5">
            <div className="text-[11px] text-text-muted">Deferred</div>
            <div className="font-mono font-semibold text-status-warning">
              {summary.deferred_count}
            </div>
          </div>
          <div className="rounded-lg border border-border-subtle bg-bg-elevated p-2.5">
            <div className="text-[11px] text-text-muted">Rejected</div>
            <div className="font-mono font-semibold text-status-danger">
              {summary.rejected_count}
            </div>
          </div>
          <div className="rounded-lg border border-border-subtle bg-bg-elevated p-2.5">
            <div className="text-[11px] text-text-muted">Greylist Tuples</div>
            <div className="font-mono font-semibold text-text-primary">
              {summary.greylist_tuples}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
            <input
              type="checkbox"
              checked={policyd.enabled}
              onChange={(e) =>
                setPolicyd((p) => ({ ...p, enabled: e.target.checked }))
              }
            />
            <span>Enable Policyd</span>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
            <input
              type="checkbox"
              checked={policyd.greylist_enabled}
              onChange={(e) =>
                setPolicyd((p) => ({
                  ...p,
                  greylist_enabled: e.target.checked,
                }))
              }
            />
            <span>Greyfix + Postgrey</span>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
            <input
              type="checkbox"
              checked={policyd.normalize_verp}
              onChange={(e) =>
                setPolicyd((p) => ({ ...p, normalize_verp: e.target.checked }))
              }
            />
            <span>Normalize VERP Senders</span>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
            <input
              type="checkbox"
              checked={policyd.accounting_enabled}
              onChange={(e) =>
                setPolicyd((p) => ({
                  ...p,
                  accounting_enabled: e.target.checked,
                }))
              }
            />
            <span>cbpolicyd Rate Quotas</span>
          </label>

          <div>
            <label
              htmlFor="pd-defer"
              className="block text-[11px] text-text-muted mb-1"
            >
              policyd-weight Defer Score
            </label>
            <input
              id="pd-defer"
              type="number"
              step="0.5"
              value={policyd.defer_threshold}
              onChange={(e) =>
                setPolicyd((p) => ({
                  ...p,
                  defer_threshold: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
          </div>
          <div>
            <label
              htmlFor="pd-reject"
              className="block text-[11px] text-text-muted mb-1"
            >
              policyd-weight Reject Score
            </label>
            <input
              id="pd-reject"
              type="number"
              step="0.5"
              value={policyd.reject_threshold}
              onChange={(e) =>
                setPolicyd((p) => ({
                  ...p,
                  reject_threshold: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
          </div>
          <div>
            <label
              htmlFor="pd-delay"
              className="block text-[11px] text-text-muted mb-1"
            >
              Greylist Delay (sec)
            </label>
            <input
              id="pd-delay"
              type="number"
              value={policyd.greylist_delay_sec}
              onChange={(e) =>
                setPolicyd((p) => ({
                  ...p,
                  greylist_delay_sec: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
          </div>
          <div>
            <label
              htmlFor="pd-quota"
              className="block text-[11px] text-text-muted mb-1"
            >
              Max Msgs / Window
            </label>
            <input
              id="pd-quota"
              type="number"
              value={policyd.max_msgs_per_window}
              onChange={(e) =>
                setPolicyd((p) => ({
                  ...p,
                  max_msgs_per_window: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
          </div>
          <div>
            <label
              htmlFor="pd-dqs-key"
              className="block text-[11px] text-text-muted mb-1"
            >
              Spamhaus DQS Key
            </label>
            <input
              id="pd-dqs-key"
              type="password"
              value={policyd.spamhaus_dqs_key ?? ""}
              onChange={(e) =>
                setPolicyd((p) => ({
                  ...p,
                  spamhaus_dqs_key: e.target.value,
                }))
              }
              placeholder="Optional Data Query Service key"
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
          </div>
          <div>
            <label
              htmlFor="pd-ti-penalty"
              className="block text-[11px] text-text-muted mb-1"
            >
              Threat-Intel RPZ Penalty
            </label>
            <input
              id="pd-ti-penalty"
              type="number"
              step="0.5"
              value={policyd.threat_intel_penalty ?? 5}
              onChange={(e) =>
                setPolicyd((p) => ({
                  ...p,
                  threat_intel_penalty: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
          </div>
          <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 self-end">
            <input
              type="checkbox"
              checked={policyd.threat_intel_enabled ?? true}
              onChange={(e) =>
                setPolicyd((p) => ({
                  ...p,
                  threat_intel_enabled: e.target.checked,
                }))
              }
            />
            <span>Enable RPZ Threat-Intel</span>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 self-end">
            <input
              type="checkbox"
              checked={policyd.postscreen_enabled ?? true}
              onChange={(e) =>
                setPolicyd((p) => ({
                  ...p,
                  postscreen_enabled: e.target.checked,
                }))
              }
            />
            <span>Enable Postscreen Pre-Screen</span>
          </label>
        </div>

        <div className="mt-4 border-t border-border-subtle pt-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={simIp}
              onChange={(e) => setSimIp(e.target.value)}
              aria-label="Simulation client IP"
              className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
            <input
              type="text"
              value={simSender}
              onChange={(e) => setSimSender(e.target.value)}
              aria-label="Simulation sender address"
              className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
            <input
              type="text"
              value={simRecip}
              onChange={(e) => setSimRecip(e.target.value)}
              aria-label="Simulation recipient address"
              className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
            <button
              type="button"
              onClick={() => void handleSimulatePolicyd()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-subtle px-3 py-1.5 text-xs font-medium text-text-primary hover:border-accent-primary"
            >
              <Play className="h-3.5 w-3.5" />
              Test Policyd
            </button>
          </div>
          {simOutput ? (
            <p className="mt-2 font-mono text-xs text-status-warning font-medium">
              {simOutput}
            </p>
          ) : null}
        </div>

        {events.length > 0 ? (
          <div className="mt-3 space-y-1.5 border-t border-border-subtle pt-3">
            {events.slice(0, 5).map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-[11px]"
              >
                <span className="font-mono text-text-primary">
                  {ev.client_address} ({ev.stage}) → {ev.recipient}
                </span>
                <StatusBadge
                  label={`${ev.verdict} (${ev.score.toFixed(1)})`}
                  tone={ev.verdict === "REJECT" ? "error" : "ok"}
                />
              </div>
            ))}
          </div>
        ) : null}
      </PanelCard>

      <PanelCard
        title="Amavisd-New Content Filter (sparkmail-amavis · 127.0.0.1:10024/:10027 → :10028)"
        subtitle="Integrated ClamAV 1.5.5 pre-queue/content scanner + DKIM & archive depth inspection"
        icon={<Shield className="h-4 w-4 text-accent-primary" />}
        actions={
          <button
            type="button"
            onClick={() => void handleSaveAmavis()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
          >
            <Save className="h-3.5 w-3.5" />
            Sync Amavisd
          </button>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
            <input
              type="checkbox"
              checked={amavis.enabled}
              onChange={(e) =>
                setAmavis((a) => ({ ...a, enabled: e.target.checked }))
              }
            />
            <span>Enable Amavisd-New</span>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
            <input
              type="checkbox"
              checked={amavis.av_scan_enabled}
              onChange={(e) =>
                setAmavis((a) => ({ ...a, av_scan_enabled: e.target.checked }))
              }
            />
            <span>ClamAV Clamd Socket</span>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
            <input
              type="checkbox"
              checked={amavis.dkim_verify}
              onChange={(e) =>
                setAmavis((a) => ({ ...a, dkim_verify: e.target.checked }))
              }
            />
            <span>DKIM Verification</span>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
            <input
              type="checkbox"
              checked={amavis.virus_quarantine_enabled}
              onChange={(e) =>
                setAmavis((a) => ({
                  ...a,
                  virus_quarantine_enabled: e.target.checked,
                }))
              }
            />
            <span>Virus Quarantine</span>
          </label>
          <div>
            <label
              htmlFor="am-tag"
              className="block text-[11px] text-text-muted mb-1"
            >
              SA Tag Level
            </label>
            <input
              id="am-tag"
              type="number"
              step="0.5"
              value={amavis.spam_tag_level}
              onChange={(e) =>
                setAmavis((a) => ({
                  ...a,
                  spam_tag_level: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
          </div>
          <div>
            <label
              htmlFor="am-tag2"
              className="block text-[11px] text-text-muted mb-1"
            >
              SA Tag2 Level
            </label>
            <input
              id="am-tag2"
              type="number"
              step="0.5"
              value={amavis.spam_tag2_level}
              onChange={(e) =>
                setAmavis((a) => ({
                  ...a,
                  spam_tag2_level: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
          </div>
          <div>
            <label
              htmlFor="am-kill"
              className="block text-[11px] text-text-muted mb-1"
            >
              SA Kill Level
            </label>
            <input
              id="am-kill"
              type="number"
              step="0.5"
              value={amavis.spam_kill_level}
              onChange={(e) =>
                setAmavis((a) => ({
                  ...a,
                  spam_kill_level: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
          </div>
          <div>
            <label
              htmlFor="am-levels"
              className="block text-[11px] text-text-muted mb-1"
            >
              Max Archive Recursion
            </label>
            <input
              id="am-levels"
              type="number"
              value={amavis.max_levels}
              onChange={(e) =>
                setAmavis((a) => ({
                  ...a,
                  max_levels: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
            />
          </div>
        </div>
      </PanelCard>

      <PanelCard
        title={t("admin.antispam_analytics")}
        subtitle="Rspamd 4.3.3 Live Telemetry, Bayes Learning, Indonesian Regional Phishing & ClamAV Unofficial Feeds"
        icon={<Activity className="h-4 w-4 text-accent-primary" />}
        actions={
          <button
            type="button"
            onClick={() => void handleSyncSecurityFeeds()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
          >
            <Save className="h-3.5 w-3.5" />
            Sync Security Feeds
          </button>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg border border-border-subtle bg-bg-elevated p-2">
              <div className="text-[11px] text-text-muted">Scanned</div>
              <div className="font-mono font-semibold">
                {rspamdStats.scanned}
              </div>
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-elevated p-2">
              <div className="text-[11px] text-text-muted">Ham</div>
              <div className="font-mono font-semibold text-status-success">
                {rspamdStats.ham_count}
              </div>
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-elevated p-2">
              <div className="text-[11px] text-text-muted">Spam</div>
              <div className="font-mono font-semibold text-status-danger">
                {rspamdStats.spam_count}
              </div>
            </div>
            <div className="rounded-lg border border-border-subtle bg-bg-elevated p-2">
              <div className="text-[11px] text-text-muted">Bayes Learned</div>
              <div className="font-mono font-semibold">
                {rspamdStats.learned}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
              <input
                type="checkbox"
                checked={secPrefs.rspamd_id_rules_enabled}
                onChange={(e) =>
                  setSecPrefs((s) => ({
                    ...s,
                    rspamd_id_rules_enabled: e.target.checked,
                  }))
                }
              />
              <span>Indonesian Phishing Rules</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
              <input
                type="checkbox"
                checked={secPrefs.clamav_unofficial_enabled}
                onChange={(e) =>
                  setSecPrefs((s) => ({
                    ...s,
                    clamav_unofficial_enabled: e.target.checked,
                  }))
                }
              />
              <span>ClamAV Unofficial Sigs</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
              <input
                type="checkbox"
                checked={secPrefs.clamav_sanesecurity}
                onChange={(e) =>
                  setSecPrefs((s) => ({
                    ...s,
                    clamav_sanesecurity: e.target.checked,
                  }))
                }
              />
              <span>SaneSecurity Feeds</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2">
              <input
                type="checkbox"
                checked={secPrefs.clamav_urlhaus}
                onChange={(e) =>
                  setSecPrefs((s) => ({
                    ...s,
                    clamav_urlhaus: e.target.checked,
                  }))
                }
              />
              <span>URLhaus Malware Feed</span>
            </label>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={bayesQid}
              onChange={(e) => setBayesQid(e.target.value)}
              placeholder="Quarantine QID for Bayes training..."
              aria-label="Quarantine QID for Bayes training"
              className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono"
            />
            <button
              type="button"
              onClick={() => void handleLearnBayes("learn_spam")}
              className="rounded-lg border border-border-subtle px-3 py-1.5 font-medium hover:border-status-danger cursor-pointer"
            >
              {t("admin.learn_spam")}
            </button>
            <button
              type="button"
              onClick={() => void handleLearnBayes("learn_ham")}
              className="rounded-lg border border-border-subtle px-3 py-1.5 font-medium hover:border-status-success cursor-pointer"
            >
              {t("admin.learn_ham")}
            </button>
          </div>
        </div>
      </PanelCard>
    </div>
  );
};

import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  Copy,
  FileCode2,
  Globe,
  Lock,
  Plus,
  RefreshCw,
  Server,
  Shield,
  Sliders,
  Trash2,
} from "lucide-react";
import { APIError, apiFetch } from "../../lib/api";
import { PanelCard } from "../ui/PanelCard";
import { StatusBadge } from "../ui/StatusBadge";
import type { MailDnsZoneItem, MailDomainItem } from "../../types";

interface MailDomainToolsPanelsProps {
  readonly domain: MailDomainItem;
  readonly apiEnabled: boolean;
  readonly onUpdated: () => void;
}

export const MailDomainToolsPanels: React.FC<MailDomainToolsPanelsProps> = ({
  domain,
  apiEnabled,
  onUpdated,
}) => {
  const { t } = useTranslation();

  // Per-Domain Policy & 4-Tier Rspamd Thresholds
  const [mtaSTS, setMtaSTS] = useState<"none" | "testing" | "enforce">(domain.mta_sts_mode);
  const [catchall, setCatchall] = useState(domain.catchall_address ?? "");
  const [outboundLimit, setOutboundLimit] = useState(domain.outbound_limit_hour || 1000);
  const [antispamEn, setAntispamEn] = useState(domain.antispam_enabled);
  const [greylistEn, setGreylistEn] = useState(domain.greylisting_enabled);
  const [arcEn, setArcEn] = useState(domain.arc_enabled);
  const [scoreGreylist, setScoreGreylist] = useState(domain.spam_greylist_score ?? 4.0);
  const [scoreHeader, setScoreHeader] = useState(domain.spam_header_score ?? 6.0);
  const [scoreQuarantine, setScoreQuarantine] = useState(domain.spam_quarantine_score ?? 10.0);
  const [scoreReject, setScoreReject] = useState(domain.spam_reject_score ?? 15.0);

  // ACME TLS Wizard
  const [sslChallenge, setSslChallenge] = useState<"http-01" | "dns-01">(
    domain.ssl_challenge_type ?? "http-01",
  );
  const [sslWildcard, setSslWildcard] = useState(Boolean(domain.ssl_wildcard));

  // Auto-DNS & Zone Inspector
  const [primaryIP, setPrimaryIP] = useState("");
  const [bindExportText, setBindExportText] = useState("");
  const [zones, setZones] = useState<ReadonlyArray<MailDnsZoneItem>>(() =>
    apiEnabled
      ? []
      : [
          {
            id: "z-preview",
            domain_id: domain.id,
            zone_name: domain.domain_name,
            primary_ns: `ns1.${domain.domain_name}`,
            admin_email: `postmaster@${domain.domain_name}`,
            dnssec_enabled: false,
            last_synced_at: new Date().toISOString(),
            records: [
              { id: "r-1", name: domain.domain_name, record_type: "MX", content: `mail.${domain.domain_name}`, ttl: 300, priority: 10, managed: true, updated_at: new Date().toISOString() },
              { id: "r-2", name: `_dmarc.${domain.domain_name}`, record_type: "TXT", content: `v=DMARC1; p=quarantine; rua=mailto:dmarc-rua@${domain.domain_name}`, ttl: 300, priority: 0, managed: true, updated_at: new Date().toISOString() },
            ],
          },
        ],
  );
  const [newRecName, setNewRecName] = useState("mail");
  const [newRecType, setNewRecType] = useState("TXT");
  const [newRecContent, setNewRecContent] = useState("");
  const [newRecTTL, setNewRecTTL] = useState(300);
  const [newRecPrio, setNewRecPrio] = useState(10);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) {
      return undefined;
    }
    let active = true;
    void apiFetch<{ zones?: MailDnsZoneItem[] }>("/api/v1/admin/dns/zones")
      .then((res) => {
        if (active && Array.isArray(res.zones)) {
          setZones(res.zones);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiEnabled, domain.domain_name, domain.id]);

  const loadMailZones = useCallback(async () => {
    if (!apiEnabled) return;
    try {
      const res = await apiFetch<{ zones?: MailDnsZoneItem[] }>("/api/v1/admin/dns/zones");
      if (Array.isArray(res.zones)) {
        setZones(res.zones);
      }
    } catch {
      // ignore initial load error cleanly
    }
  }, [apiEnabled]);

  const handleSavePolicy = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg(null);
    setNotice(null);
    try {
      if (apiEnabled) {
        const res = await apiFetch<{ agent_synced?: boolean }>(
          `/api/v1/admin/mail-domains/${domain.id}/policy`,
          {
            method: "PUT",
            body: JSON.stringify({
              mta_sts_mode: mtaSTS,
              catchall_address: catchall.trim(),
              outbound_limit_hour: Number(outboundLimit),
              antispam_enabled: antispamEn,
              greylisting_enabled: greylistEn,
              arc_enabled: arcEn,
              spam_greylist_score: Number(scoreGreylist),
              spam_header_score: Number(scoreHeader),
              spam_quarantine_score: Number(scoreQuarantine),
              spam_reject_score: Number(scoreReject),
            }),
          },
        );
        onUpdated();
        setNotice(
          `Rspamd & Postfix mail policy saved (${res.agent_synced ? "live daemon reloaded" : "DB updated"}).`,
        );
      } else {
        onUpdated();
        setNotice("Preview: Mail policy saved.");
      }
    } catch (err) {
      setErrMsg(err instanceof APIError ? err.message : "Failed saving domain mail policy");
    } finally {
      setBusy(false);
    }
  };

  const handleAutoProvisionDNS = async () => {
    setBusy(true);
    setErrMsg(null);
    setNotice(null);
    try {
      if (!apiEnabled) {
        setBindExportText(
          `$ORIGIN ${domain.domain_name}.\n$TTL 300\n${domain.domain_name}. 300 IN MX 10 mail.${domain.domain_name}.\n${domain.domain_name}. 300 IN TXT "v=spf1 mx a:mail.${domain.domain_name} ~all"`,
        );
        setNotice("Preview: Auto-DNS records generated and Unbound zone synced.");
        return;
      }
      const res = await apiFetch<{
        agent_synced?: boolean;
        bind_zone?: string;
        records?: unknown[];
      }>(`/api/v1/admin/mail-domains/${domain.id}/auto-dns`, {
        method: "POST",
        body: JSON.stringify({ primary_ip: primaryIP.trim() }),
      });
      setBindExportText(res.bind_zone ?? "");
      await loadMailZones();
      setNotice(
        `Auto-provisioned ${res.records?.length ?? 0} mail DNS records (${res.agent_synced ? "Unbound synced" : "saved to DB"}).`,
      );
    } catch (err) {
      setErrMsg(err instanceof APIError ? err.message : "Failed auto-provisioning Mail DNS");
    } finally {
      setBusy(false);
    }
  };

  const handleIssueSSL = async () => {
    setBusy(true);
    setErrMsg(null);
    setNotice(null);
    try {
      if (!apiEnabled) {
        setNotice(`Preview: ACME ${sslChallenge} TLS request prepared for ${domain.domain_name}.`);
        return;
      }
      const res = await apiFetch<{ message?: string; issued?: boolean }>(
        `/api/v1/admin/mail-domains/${domain.id}/ssl`,
        {
          method: "POST",
          body: JSON.stringify({
            challenge_type: sslChallenge,
            wildcard: sslWildcard,
          }),
        },
      );
      onUpdated();
      setNotice(res.message || (res.issued ? "TLS Certificate issued cleanly." : "TLS preferences updated."));
    } catch (err) {
      setErrMsg(err instanceof APIError ? err.message : "ACME TLS issuance failed");
    } finally {
      setBusy(false);
    }
  };

  const activeZone = zones.find((z) => z.zone_name === domain.domain_name) ?? zones[0] ?? null;

  const handleAddDnsRecord = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeZone || !newRecContent.trim()) return;
    setBusy(true);
    setErrMsg(null);
    try {
      if (apiEnabled) {
        await apiFetch(`/api/v1/admin/dns/zones/${activeZone.id}/records`, {
          method: "POST",
          body: JSON.stringify({
            name: newRecName.trim() || "@",
            record_type: newRecType,
            content: newRecContent.trim(),
            ttl: Number(newRecTTL),
            priority: Number(newRecPrio),
          }),
        });
        await loadMailZones();
      }
      setNewRecContent("");
      setNotice("Mail DNS record saved and synchronized to Unbound resolver.");
    } catch (err) {
      setErrMsg(err instanceof APIError ? err.message : "Failed adding DNS record");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDnsRecord = async (zoneId: string, recId: string) => {
    if (!apiEnabled) return;
    try {
      await apiFetch(`/api/v1/admin/dns/zones/${zoneId}/records/${recId}`, {
        method: "DELETE",
      });
      await loadMailZones();
    } catch (err) {
      setErrMsg(err instanceof APIError ? err.message : "Failed deleting DNS record");
    }
  };

  const handleSyncSingleZone = async (zoneId: string) => {
    if (!apiEnabled) {
      setNotice("Preview: Unbound local zone flushed.");
      return;
    }
    try {
      await apiFetch(`/api/v1/admin/dns/zones/${zoneId}/sync`, { method: "POST" });
      await loadMailZones();
      setNotice("Mail DNS zone synchronized cleanly to sparkmail-dnscache.");
    } catch (err) {
      setErrMsg(err instanceof APIError ? err.message : "Failed syncing zone");
    }
  };

  return (
    <div className="space-y-4">
      {errMsg ? (
        <div role="alert" className="rounded-xl border border-status-danger/40 bg-status-danger/10 px-4 py-2 text-xs text-status-danger">
          {errMsg}
        </div>
      ) : null}
      {notice ? (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-status-success/40 bg-status-success/10 px-4 py-2 text-xs text-status-success">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* 1. Per-Domain Mail Policy & 4-Tier Rspamd Thresholds */}
        <PanelCard
          title={t("domains.policy_title", "Mail Policy & 4-Tier Rspamd Scoring")}
          subtitle={`MTA-STS, catch-all routing, rate caps, and Rspamd thresholds for ${domain.domain_name}`}
          icon={<Sliders className="h-4 w-4 text-accent-text" aria-hidden="true" />}
          accentTop="blue"
        >
          <form onSubmit={(e) => void handleSavePolicy(e)} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="dom-mta-sts" className="mb-1 block font-medium text-text-secondary">
                  MTA-STS Mode
                </label>
                <select
                  id="dom-mta-sts"
                  value={mtaSTS}
                  onChange={(e) => setMtaSTS(e.target.value as typeof mtaSTS)}
                  className="w-full min-h-[34px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-text-primary"
                >
                  <option value="none">None (Disabled)</option>
                  <option value="testing">Testing (Report Only)</option>
                  <option value="enforce">Enforce (Strict TLS)</option>
                </select>
              </div>
              <div>
                <label htmlFor="dom-catchall" className="mb-1 block font-medium text-text-secondary">
                  Catch-All Address
                </label>
                <input
                  id="dom-catchall"
                  type="email"
                  value={catchall}
                  onChange={(e) => setCatchall(e.target.value)}
                  placeholder={`catchall@${domain.domain_name}`}
                  className="w-full min-h-[34px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-text-primary"
                />
              </div>
              <div>
                <label htmlFor="dom-out-limit" className="mb-1 block font-medium text-text-secondary">
                  Outbound Cap / Hr
                </label>
                <input
                  id="dom-out-limit"
                  type="number"
                  min="0"
                  max="1000000"
                  value={outboundLimit}
                  onChange={(e) => setOutboundLimit(Number(e.target.value))}
                  className="w-full min-h-[34px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-text-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div>
                <label htmlFor="rspamd-greylist" className="mb-1 block text-[11px] font-medium text-text-muted">
                  Greylist Score
                </label>
                <input
                  id="rspamd-greylist"
                  type="number"
                  step="0.5"
                  value={scoreGreylist}
                  onChange={(e) => setScoreGreylist(Number(e.target.value))}
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono text-text-primary"
                />
              </div>
              <div>
                <label htmlFor="rspamd-header" className="mb-1 block text-[11px] font-medium text-text-muted">
                  Add Header Score
                </label>
                <input
                  id="rspamd-header"
                  type="number"
                  step="0.5"
                  value={scoreHeader}
                  onChange={(e) => setScoreHeader(Number(e.target.value))}
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono text-text-primary"
                />
              </div>
              <div>
                <label htmlFor="rspamd-quar" className="mb-1 block text-[11px] font-medium text-text-muted">
                  Quarantine Score
                </label>
                <input
                  id="rspamd-quar"
                  type="number"
                  step="0.5"
                  value={scoreQuarantine}
                  onChange={(e) => setScoreQuarantine(Number(e.target.value))}
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono text-text-primary"
                />
              </div>
              <div>
                <label htmlFor="rspamd-reject" className="mb-1 block text-[11px] font-medium text-text-muted">
                  Reject Score
                </label>
                <input
                  id="rspamd-reject"
                  type="number"
                  step="0.5"
                  value={scoreReject}
                  onChange={(e) => setScoreReject(Number(e.target.value))}
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono text-text-primary"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={antispamEn} onChange={(e) => setAntispamEn(e.target.checked)} />
                  <span>Antispam Active</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={greylistEn} onChange={(e) => setGreylistEn(e.target.checked)} />
                  <span>Greylisting</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={arcEn} onChange={(e) => setArcEn(e.target.checked)} />
                  <span>ARC Signing</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[34px] rounded-lg bg-accent-primary px-4 py-1.5 font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
              >
                Apply Domain Policy
              </button>
            </div>
          </form>
        </PanelCard>

        {/* 2. Domain Mail TLS / ACME Wizard & 1-Click Auto-DNS */}
        <PanelCard
          title={t("domains.acme_autodns_title", "Mail TLS (ACME) & 1-Click Auto-DNS Sync")}
          subtitle={`Provision MX/SPF/DKIM/DMARC/MTA-STS/SRV records and Let's Encrypt TLS for ${domain.domain_name}`}
          icon={<Lock className="h-4 w-4 text-status-success" aria-hidden="true" />}
          badge={
            <StatusBadge
              label={domain.ssl_enabled ? "TLS Active" : "Pending ACME"}
              tone={domain.ssl_enabled ? "ok" : "warn"}
            />
          }
          accentTop="emerald"
        >
          <div className="space-y-4 text-xs">
            {/* ACME TLS Box */}
            <div className="rounded-xl border border-border-subtle bg-bg-elevated p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-text-primary flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 text-status-success" aria-hidden="true" />
                  ACME Mail Certificate Provisioner
                </span>
                {domain.ssl_last_issued_at && (
                  <span className="font-mono text-[10px] text-text-muted">
                    Issued {new Date(domain.ssl_last_issued_at).toLocaleDateString()}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={sslChallenge}
                  onChange={(e) => setSslChallenge(e.target.value as "http-01" | "dns-01")}
                  aria-label="ACME Challenge Type"
                  className="min-h-[32px] rounded-lg border border-border-subtle bg-bg-card px-2.5 py-1 text-text-primary"
                >
                  <option value="http-01">HTTP-01 (Webroot edge)</option>
                  <option value="dns-01">DNS-01 (Wildcard / Webhook)</option>
                </select>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sslWildcard}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setSslWildcard(next);
                      if (next) setSslChallenge("dns-01");
                    }}
                  />
                  <span>Wildcard (*.{domain.domain_name})</span>
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleIssueSSL()}
                  className="ml-auto min-h-[32px] rounded-lg bg-status-success px-3 py-1 font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  Issue Mail TLS Cert
                </button>
              </div>
            </div>

            {/* 1-Click Auto-DNS Provision */}
            <div className="rounded-xl border border-border-subtle bg-bg-elevated p-3 space-y-2.5">
              <div className="font-semibold text-text-primary flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
                One-Click Mail DNS Zone Provision &amp; BIND Export
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={primaryIP}
                  onChange={(e) => setPrimaryIP(e.target.value)}
                  placeholder="Optional mail IPv4 (auto-detect if blank)"
                  aria-label="Mail Server Public IPv4"
                  className="flex-1 min-w-[180px] min-h-[32px] rounded-lg border border-border-subtle bg-bg-card px-2.5 py-1 font-mono text-text-primary"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleAutoProvisionDNS()}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1 font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                >
                  <Server className="h-3.5 w-3.5" aria-hidden="true" />
                  1-Click Auto-DNS
                </button>
              </div>
              {bindExportText && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-text-muted">
                    <span className="inline-flex items-center gap-1">
                      <FileCode2 className="h-3 w-3" aria-hidden="true" />
                      BIND Zone Export
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(bindExportText);
                        setNotice("BIND zone file copied to clipboard.");
                      }}
                      className="inline-flex items-center gap-1 text-accent-text hover:underline"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      Copy Zone
                    </button>
                  </div>
                  <pre className="max-h-36 overflow-auto rounded-lg border border-border-subtle bg-bg-card p-2 font-mono text-[10px] text-text-primary">
                    {bindExportText}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </PanelCard>
      </div>

      {/* 3. Mail DNS Zone & Record Manager (Strictly Mail Records) */}
      <PanelCard
        title={t("domains.dns_manager_title", "Mail DNS Zone & Record Manager (Unbound Local + Export)")}
        subtitle="Manage authoritative MX, A, AAAA, TXT (SPF/DKIM/DMARC/MTA-STS), CNAME, SRV, CAA & TLSA DANE records for hosted mail domains."
        actions={
          activeZone ? (
            <button
              type="button"
              onClick={() => void handleSyncSingleZone(activeZone.id)}
              className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 text-xs font-semibold text-text-primary hover:border-accent-primary"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Sync Zone to Unbound
            </button>
          ) : null
        }
      >
        <div className="space-y-3 text-xs">
          {activeZone && (
            <>
              <form onSubmit={(e) => void handleAddDnsRecord(e)} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <input
                  type="text"
                  value={newRecName}
                  onChange={(e) => setNewRecName(e.target.value)}
                  placeholder="Host (@, mail, _dmarc)"
                  aria-label="DNS Record Hostname"
                  className="sm:col-span-3 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 font-mono text-text-primary"
                />
                <select
                  value={newRecType}
                  onChange={(e) => setNewRecType(e.target.value)}
                  aria-label="DNS Record Type"
                  className="sm:col-span-2 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono text-text-primary"
                >
                  {["TXT", "MX", "A", "AAAA", "CNAME", "SRV", "CAA", "TLSA"].map((rt) => (
                    <option key={rt} value={rt}>{rt}</option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={newRecContent}
                  onChange={(e) => setNewRecContent(e.target.value)}
                  placeholder="Record value (e.g. 203.0.113.10 or v=SPF1...)"
                  aria-label="DNS Record Content"
                  className="sm:col-span-4 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 font-mono text-text-primary"
                />
                <input
                  type="number"
                  min="60"
                  max="86400"
                  value={newRecTTL}
                  onChange={(e) => setNewRecTTL(Number(e.target.value))}
                  aria-label="TTL Seconds"
                  className="sm:col-span-1 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono text-text-primary"
                />
                <input
                  type="number"
                  min="0"
                  max="65535"
                  value={newRecPrio}
                  onChange={(e) => setNewRecPrio(Number(e.target.value))}
                  aria-label="Priority"
                  className="sm:col-span-1 min-h-[32px] rounded-lg border border-border-subtle bg-bg-elevated px-2 py-1 font-mono text-text-primary"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="sm:col-span-1 inline-flex min-h-[32px] items-center justify-center rounded-lg bg-accent-primary px-2.5 py-1 font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                  aria-label="Add DNS record"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>

              <div className="overflow-x-auto max-h-60 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border-subtle text-[11px] uppercase text-text-muted">
                    <tr>
                      <th className="py-1.5 pr-3">Name</th>
                      <th className="py-1.5 pr-3">Type</th>
                      <th className="py-1.5 pr-3">TTL / Prio</th>
                      <th className="py-1.5 pr-3">Content</th>
                      <th className="py-1.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {(activeZone.records ?? []).map((rec) => (
                      <tr key={rec.id} className="hover:bg-bg-elevated/40">
                        <td className="py-1.5 pr-3 font-mono text-text-primary">{rec.name}</td>
                        <td className="py-1.5 pr-3">
                          <StatusBadge label={rec.record_type} tone="info" />
                        </td>
                        <td className="py-1.5 pr-3 font-mono text-text-secondary">
                          {rec.ttl}s {rec.record_type === "MX" ? `· ${rec.priority}` : ""}
                        </td>
                        <td className="py-1.5 pr-3 font-mono text-[11px] text-text-secondary max-w-md truncate">
                          {rec.content}
                        </td>
                        <td className="py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => void handleDeleteDnsRecord(activeZone.id, rec.id)}
                            aria-label={`Delete ${rec.record_type} record`}
                            className="inline-flex min-h-[26px] items-center rounded border border-border-subtle p-1 text-text-secondary hover:border-status-danger hover:text-status-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </PanelCard>
    </div>
  );
};

export default MailDomainToolsPanels;

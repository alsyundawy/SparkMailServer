import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, KeyRound, Route, ShieldCheck } from "lucide-react";
import type { DeliverabilityCheckItem, MailDomainItem } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PanelCard } from "../ui/PanelCard";
import { StatusBadge } from "../ui/StatusBadge";

interface DomainOpsPanelsProps {
  readonly apiEnabled: boolean;
  readonly domains: MailDomainItem[];
  readonly onUpdated?: () => void;
}

function toneForAuditStatus(
  status: DeliverabilityCheckItem["status"],
): "ok" | "warn" | "error" {
  if (status === "pass") return "ok";
  if (status === "warn") return "warn";
  return "error";
}

export const DomainOpsPanels: React.FC<DomainOpsPanelsProps> = ({
  apiEnabled,
  domains,
  onUpdated,
}) => {
  const [selectedID, setSelectedID] = useState(domains[0]?.id ?? "");
  const selected = domains.find((d) => d.id === selectedID) ?? domains[0];
  if (!selected) return null;

  return (
    <DomainOpsEditor
      key={selected.id}
      apiEnabled={apiEnabled}
      domains={domains}
      selected={selected}
      onSelectDomain={setSelectedID}
      onUpdated={onUpdated}
    />
  );
};

interface DomainOpsEditorProps {
  readonly apiEnabled: boolean;
  readonly domains: MailDomainItem[];
  readonly selected: MailDomainItem;
  readonly onSelectDomain: (id: string) => void;
  readonly onUpdated?: () => void;
}

const DomainOpsEditor: React.FC<DomainOpsEditorProps> = ({
  apiEnabled,
  domains,
  selected,
  onSelectDomain,
  onUpdated,
}) => {
  const { t } = useTranslation();
  const [auditChecks, setAuditChecks] = useState<DeliverabilityCheckItem[]>([]);
  const [auditScore, setAuditScore] = useState<number | null>(null);

  const [newSelector, setNewSelector] = useState(
    `s${new Date().toISOString().slice(0, 10).replaceAll("-", "")}`,
  );
  const [stagedInfo, setStagedInfo] = useState<string | null>(null);

  const [routingMode, setRoutingMode] = useState<
    NonNullable<MailDomainItem["routing_mode"]>
  >(selected.routing_mode ?? "auto");
  const [nexthop, setNexthop] = useState(selected.routing_nexthop ?? "");
  const [outboundIP, setOutboundIP] = useState(selected.outbound_ip ?? "");
  const [discEnabled, setDiscEnabled] = useState(
    Boolean(selected.disclaimer_enabled),
  );
  const [discHTML, setDiscHTML] = useState(selected.disclaimer_html ?? "");
  const [discText, setDiscText] = useState(selected.disclaimer_text ?? "");
  const [bimiEnabled, setBimiEnabled] = useState(
    Boolean(selected.bimi_enabled),
  );
  const [bimiSVG, setBimiSVG] = useState(selected.bimi_svg_url ?? "");
  const [bimiVMC, setBimiVMC] = useState(selected.bimi_vmc_url ?? "");
  const [digestEnabled, setDigestEnabled] = useState(
    Boolean(selected.quarantine_digest_enabled),
  );

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const dkimSubtitle = selected.staged_dkim_selector
    ? `Active: ${selected.dkim_selector} · Staged: ${selected.staged_dkim_selector}`
    : `Active: ${selected.dkim_selector}`;

  const runLiveDNSAudit = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setAuditScore(100);
      setAuditChecks([
        {
          step: "mx",
          record_type: "MX",
          record_name: selected.domain_name,
          status: "pass",
          ok: true,
          expected: `10 mail.${selected.domain_name}`,
          observed: `10 mail.${selected.domain_name}`,
          fix_hint: "OK",
        },
        {
          step: "fcrdns",
          record_type: "PTR",
          record_name: `mail.${selected.domain_name}`,
          status: "pass",
          ok: true,
          expected: "A <-> PTR match",
          observed: "Verified",
          fix_hint: "OK",
        },
      ]);
      return;
    }
    try {
      const res = await apiFetch<{
        audit: { score: number; checks: DeliverabilityCheckItem[] };
      }>(`/api/v1/admin/mail-domains/${selected.id}/deliverability`);
      setAuditScore(res.audit.score);
      setAuditChecks(res.audit.checks ?? []);
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "DNS check failed");
    }
  };

  const handleDKIMRollover = async (action: "stage" | "activate") => {
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setNotice(
        `Preview DKIM rollover (${action}) for ${selected.domain_name}`,
      );
      return;
    }
    try {
      const res = await apiFetch<{
        staged_selector?: string;
        active_selector?: string;
        publish_record_host?: string;
      }>(`/api/v1/admin/mail-domains/${selected.id}/dkim/rollover`, {
        method: "POST",
        body: JSON.stringify({ action, new_selector: newSelector.trim() }),
      });
      if (action === "stage" && res.staged_selector) {
        setStagedInfo(
          `Publish DNS TXT ${res.publish_record_host} before activating ${res.staged_selector}.`,
        );
      } else {
        setNotice(`Activated selector ${res.active_selector ?? ""} on Rspamd.`);
      }
      onUpdated?.();
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "DKIM rollover failed",
      );
    }
  };

  const saveDomainSettings = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (!apiEnabled) {
      setNotice("Saved domain routing, disclaimer, and BIMI settings.");
      return;
    }
    try {
      await apiFetch(`/api/v1/admin/mail-domains/${selected.id}/settings`, {
        method: "PUT",
        body: JSON.stringify({
          routing_mode: routingMode,
          routing_nexthop: nexthop.trim(),
          outbound_ip: outboundIP.trim(),
          disclaimer_enabled: discEnabled,
          disclaimer_html: discHTML,
          disclaimer_text: discText,
          quarantine_digest_enabled: digestEnabled,
        }),
      });
      await apiFetch(`/api/v1/admin/mail-domains/${selected.id}/bimi`, {
        method: "PUT",
        body: JSON.stringify({
          bimi_enabled: bimiEnabled,
          bimi_svg_url: bimiSVG.trim(),
          bimi_vmc_url: bimiVMC.trim(),
        }),
      });
      setNotice(
        `Saved routing (${routingMode}), pre-DKIM disclaimer & BIMI settings for ${selected.domain_name}.`,
      );
      onUpdated?.();
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed saving domain settings",
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-bg-card px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <label
            htmlFor="dom-ops-select"
            className="font-medium text-text-secondary"
          >
            Manage Domain Policy:
          </label>
          <select
            id="dom-ops-select"
            value={selected.id}
            onChange={(e) => onSelectDomain(e.target.value)}
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
          >
            {domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.domain_name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => void runLiveDNSAudit()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {t("admin.dig_verify")}
        </button>
      </div>

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger"
        >
          {errorMsg}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success">
          {notice}
        </div>
      ) : null}

      {auditChecks.length > 0 && (
        <PanelCard
          title={t("admin.deliverability_wizard")}
          subtitle={`Score: ${auditScore ?? 0}% (${selected.domain_name})`}
          icon={<CheckCircle2 className="h-4 w-4 text-status-success" />}
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
            {auditChecks.map((chk) => (
              <div
                key={chk.step}
                className="rounded-lg border border-border-subtle bg-bg-elevated p-2.5"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-mono font-semibold uppercase">
                    {chk.step} ({chk.record_type})
                  </span>
                  <StatusBadge
                    label={chk.status.toUpperCase()}
                    tone={toneForAuditStatus(chk.status)}
                  />
                </div>
                <p className="font-mono text-[11px] text-text-secondary break-all">
                  Observed: {chk.observed}
                </p>
                {!chk.ok && (
                  <p className="mt-1 text-[11px] text-accent-text wrap-break-word">
                    Fix: {chk.fix_hint}
                  </p>
                )}
              </div>
            ))}
          </div>
        </PanelCard>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PanelCard
          title={t("admin.mail_routing")}
          icon={<Route className="h-4 w-4 text-accent-primary" />}
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="dom-route-mode"
                  className="block text-[11px] text-text-muted mb-1"
                >
                  Email Routing Mode
                </label>
                <select
                  id="dom-route-mode"
                  value={routingMode}
                  onChange={(e) =>
                    setRoutingMode(
                      e.target.value as NonNullable<
                        MailDomainItem["routing_mode"]
                      >,
                    )
                  }
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated pl-2.5 pr-7 py-1.5 text-xs text-text-primary"
                >
                  <option value="auto">Auto Detect (Local Preferred)</option>
                  <option value="local">
                    Local Mail Exchanger (Dovecot LMTP)
                  </option>
                  <option value="backup_mx">
                    Backup MX (Spool &amp; Forward)
                  </option>
                  <option value="remote">
                    Remote Mail Exchanger (M365/Google)
                  </option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="dom-nexthop"
                  className="block text-[11px] text-text-muted mb-1"
                >
                  Relay / Nexthop (Backup MX)
                </label>
                <input
                  id="dom-nexthop"
                  type="text"
                  value={nexthop}
                  onChange={(e) => setNexthop(e.target.value)}
                  placeholder="smtp:[mail.upstream.example]:25"
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="dom-outbound-ip"
                  className="block text-[11px] text-text-muted mb-1"
                >
                  Dedicated Outbound IP
                </label>
                <input
                  id="dom-outbound-ip"
                  type="text"
                  value={outboundIP}
                  onChange={(e) => setOutboundIP(e.target.value)}
                  placeholder="Optional dedicated SMTP bind IP"
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={discEnabled}
                  onChange={(e) => setDiscEnabled(e.target.checked)}
                />
                <span>{t("admin.domain_disclaimer")}</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={digestEnabled}
                  onChange={(e) => setDigestEnabled(e.target.checked)}
                />
                <span>Daily Quarantine Digest</span>
              </label>
            </div>

            {discEnabled && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <textarea
                  rows={2}
                  value={discText}
                  onChange={(e) => setDiscText(e.target.value)}
                  placeholder="Plain-text footer (supports {{domain}}, {{sender_email}})"
                  aria-label="Plain text disclaimer"
                  className="rounded-lg border border-border-subtle bg-bg-elevated p-2 font-mono text-xs text-text-primary"
                />
                <textarea
                  rows={2}
                  value={discHTML}
                  onChange={(e) => setDiscHTML(e.target.value)}
                  placeholder="HTML footer (<p>Confidential...</p>)"
                  aria-label="HTML disclaimer"
                  className="rounded-lg border border-border-subtle bg-bg-elevated p-2 font-mono text-xs text-text-primary"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => void saveDomainSettings()}
              className="rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
            >
              Save Routing &amp; Disclaimer Settings
            </button>
          </div>
        </PanelCard>

        <PanelCard
          title={t("admin.dkim_rollover")}
          subtitle={dkimSubtitle}
          icon={<KeyRound className="h-4 w-4 text-accent-primary" />}
        >
          <div className="space-y-3 text-xs">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={newSelector}
                onChange={(e) => setNewSelector(e.target.value)}
                placeholder="s202611"
                aria-label="New staged DKIM selector"
                className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
              />
              <button
                type="button"
                onClick={() => void handleDKIMRollover("stage")}
                className="rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 font-medium text-text-primary hover:border-accent-primary"
              >
                Stage New Selector
              </button>
              <button
                type="button"
                onClick={() => void handleDKIMRollover("activate")}
                className="rounded-lg bg-accent-primary px-3 py-1.5 font-medium text-white hover:bg-accent-hover"
              >
                Flip Active
              </button>
            </div>
            {stagedInfo ? (
              <p className="font-mono text-[11px] text-accent-text wrap-break-word">
                {stagedInfo}
              </p>
            ) : null}

            <div className="border-t border-border-subtle pt-2.5 space-y-2">
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={bimiEnabled}
                  onChange={(e) => setBimiEnabled(e.target.checked)}
                />
                <span>Enable BIMI Brand Icon (default._bimi)</span>
              </label>
              {bimiEnabled && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="url"
                    value={bimiSVG}
                    onChange={(e) => setBimiSVG(e.target.value)}
                    placeholder="https://mail.example/logo.svg"
                    aria-label="BIMI SVG URL"
                    className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
                  />
                  <input
                    type="url"
                    value={bimiVMC}
                    onChange={(e) => setBimiVMC(e.target.value)}
                    placeholder="https://mail.example/vmc.pem (optional)"
                    aria-label="BIMI VMC PEM URL"
                    className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 font-mono text-xs text-text-primary"
                  />
                </div>
              )}
            </div>
          </div>
        </PanelCard>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Globe, Plus, ShieldCheck } from "lucide-react";
import type { MailDomainItem } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";
import { DomainOpsPanels } from "../../components/admin/DomainOpsPanels";
import { MailDomainToolsPanels } from "../../components/admin/MailDomainToolsPanels";

const INITIAL_DOMAINS: MailDomainItem[] = [
  {
    id: "dom-1",
    org_id: "org-1",
    domain_name: "sparkmail.example.com",
    dkim_selector: "default",
    dkim_rsa_public: "v=DKIM1; k=rsa; p=MIIBIjAN...",
    dkim_ed25519_public: "v=DKIM1; k=ed25519; p=MCowBQ...",
    mta_sts_mode: "enforce",
    catchall_address: "",
    outbound_limit_hour: 500,
    antispam_enabled: true,
    greylisting_enabled: true,
    arc_enabled: true,
    status: "active",
    created_at: "2026-11-27T00:00:00Z",
  },
];

const COLUMNS: ReadonlyArray<DataColumn<MailDomainItem>> = [
  {
    key: "domain_name",
    header: "Domain",
    render: (r) => (
      <span className="font-mono font-medium">{r.domain_name}</span>
    ),
  },
  {
    key: "dkim_selector",
    header: "DKIM (RSA + Ed25519)",
    render: (r) => <StatusBadge label={r.dkim_selector} tone="ok" />,
  },
  {
    key: "mta_sts_mode",
    header: "MTA-STS",
    render: (r) => (
      <span className="uppercase text-xs font-mono">{r.mta_sts_mode}</span>
    ),
  },
  {
    key: "outbound_limit_hour",
    header: "Send / Hr",
    render: (r) => (
      <span className="font-mono text-xs">{r.outbound_limit_hour}</span>
    ),
  },
  {
    key: "status",
    header: "Status",
    render: (r) => <StatusBadge label={r.status} tone="ok" />,
  },
];

const DOMAINS_API_ENDPOINT = "/api/v1/admin/mail-domains";

interface DomainsPageProps {
  readonly apiEnabled?: boolean;
}

export const DomainsPage: React.FC<DomainsPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [domains, setDomains] = useState<MailDomainItem[]>(INITIAL_DOMAINS);
  const [newDom, setNewDom] = useState("");
  const [selectedToolsDomainId, setSelectedToolsDomainId] = useState<string>("");
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{ domains?: MailDomainItem[] }>(DOMAINS_API_ENDPOINT)
      .then((res) => {
        if (active && Array.isArray(res.domains)) {
          setDomains(res.domains);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError ? err.message : "Failed to load domains",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const handleAdd = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = newDom.trim().toLowerCase();
    if (!cleaned.includes(".")) return;
    setErrorMsg(null);
    if (apiEnabled) {
      try {
        const res = await apiFetch<{ domain: MailDomainItem }>(
          DOMAINS_API_ENDPOINT,
          {
            method: "POST",
            body: JSON.stringify({
              domain_name: cleaned,
              dkim_selector: "default",
              mta_sts_mode: "enforce",
            }),
          },
        );
        setDomains((prev) => [res.domain, ...prev]);
        setStatusNote(
          `Provisioned dual-DKIM (RSA-2048 + Ed25519) & MTA-STS policy for ${cleaned}`,
        );
        setNewDom("");
      } catch (err) {
        setErrorMsg(
          err instanceof APIError ? err.message : "Failed to provision domain",
        );
      }
      return;
    }
    setDomains((prev) => [
      { ...INITIAL_DOMAINS[0], id: `dom-${Date.now()}`, domain_name: cleaned },
      ...prev,
    ]);
    setStatusNote(
      `Provisioned dual-DKIM (RSA-2048 + Ed25519) & MTA-STS policy for ${cleaned}`,
    );
    setNewDom("");
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.domains")}
        subtitle={t("admin.domain_wizard_title")}
        actions={
          <button
            type="button"
            onClick={() => {
              if (!apiEnabled) {
                setStatusNote(
                  "Unbound (sparkmail-dnscache) records, SPF, DKIM, DMARC & MTA-STS synchronized cleanly.",
                );
                return;
              }
              setErrorMsg(null);
              void apiFetch<{ zones_synced?: number }>(
                "/api/v1/admin/dns/zones/sync-all",
                { method: "POST", body: JSON.stringify({}) },
              )
                .then((res) =>
                  setStatusNote(
                    `Synchronized ${res.zones_synced ?? 0} mail DNS zone(s) to Unbound (sparkmail-dnscache).`,
                  ),
                )
                .catch((err) =>
                  setErrorMsg(
                    err instanceof APIError
                      ? err.message
                      : "Failed syncing mail DNS zones",
                  ),
                );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {t("admin.sync_dns")}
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

      {statusNote ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {statusNote}
        </div>
      ) : null}

      <PanelCard title="Provision New Mail Domain">
        <form
          onSubmit={(e) => {
            void handleAdd(e);
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <input
            type="text"
            value={newDom}
            onChange={(e) => setNewDom(e.target.value)}
            placeholder="corp.example.com"
            aria-label="New mail domain name"
            className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-mono text-text-primary outline-none focus:border-accent-primary"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-4 py-2 text-xs font-medium text-text-primary hover:border-accent-primary"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("common.create")}
          </button>
        </form>
      </PanelCard>

      <PanelCard
        title="Authoritative Mail Domains"
        icon={<Globe className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={domains} columns={COLUMNS} getRowId={(r) => r.id} />
      </PanelCard>
      {domains.length > 0 && (
        <div className="space-y-3">
          {domains.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-bg-card px-4 py-2.5 text-xs">
              <label htmlFor="dom-tools-selector" className="font-semibold text-text-secondary">
                Manage Policy / TLS / Mail DNS for:
              </label>
              <select
                id="dom-tools-selector"
                value={selectedToolsDomainId || domains[0].id}
                onChange={(e) => setSelectedToolsDomainId(e.target.value)}
                className="min-h-[30px] rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 font-mono text-text-primary"
              >
                {domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.domain_name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <MailDomainToolsPanels
            key={
              (domains.find((d) => d.id === selectedToolsDomainId) ?? domains[0])
                .id
            }
            domain={
              domains.find((d) => d.id === selectedToolsDomainId) ?? domains[0]
            }
            apiEnabled={apiEnabled}
            onUpdated={() => {
              if (!apiEnabled) return;
              void apiFetch<{ domains?: MailDomainItem[] }>(DOMAINS_API_ENDPOINT)
                .then((res) => {
                  if (Array.isArray(res.domains)) setDomains(res.domains);
                })
                .catch(() => undefined);
            }}
          />
        </div>
      )}
      <DomainOpsPanels
        apiEnabled={apiEnabled}
        domains={domains}
        onUpdated={() => {
          if (!apiEnabled) return;
          void apiFetch<{ domains?: MailDomainItem[] }>(DOMAINS_API_ENDPOINT)
            .then((res) => {
              if (Array.isArray(res.domains)) setDomains(res.domains);
            })
            .catch(() => undefined);
        }}
      />
    </div>
  );
};

export default DomainsPage;

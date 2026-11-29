/*
 * AliasesPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Mail, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import type { AliasItem } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

const DEFAULT_DOMAIN = "sparkmail.example.com";
const ALIASES_API_PATH = "/api/v1/admin/aliases";

const SAMPLE_ALIASES: ReadonlyArray<AliasItem> = [
  {
    id: "als-1",
    domain_id: "dom-1",
    domain_name: DEFAULT_DOMAIN,
    source_local_part: "info",
    destination_emails: [`alice@${DEFAULT_DOMAIN}`, `bob@${DEFAULT_DOMAIN}`],
    keep_local_copy: false,
    sender_bcc: "",
    recipient_bcc: "",
    active: true,
    description: "General inbound inquiry alias",
  },
  {
    id: "als-2",
    domain_id: "dom-1",
    domain_name: DEFAULT_DOMAIN,
    source_local_part: "billing",
    destination_emails: [`finance-audit@${DEFAULT_DOMAIN}`],
    keep_local_copy: true,
    sender_bcc: `archive@${DEFAULT_DOMAIN}`,
    recipient_bcc: "",
    active: true,
    description: "Invoicing and billing inquiries",
  },
];

interface AliasesPageProps {
  readonly apiEnabled?: boolean;
}

export const AliasesPage: React.FC<AliasesPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [aliases, setAliases] =
    useState<ReadonlyArray<AliasItem>>(SAMPLE_ALIASES);
  const [domains, setDomains] = useState<
    Array<{ id: string; domain_name: string }>
  >([{ id: "dom-1", domain_name: DEFAULT_DOMAIN }]);
  const [selectedDomain, setSelectedDomain] = useState<string>("");
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAlias, setEditingAlias] = useState<AliasItem | null>(null);
  const [showCSVPanel, setShowCSVPanel] = useState(false);
  const [csvText, setCsvText] = useState(
    "source,destinations,description\nsales,alice@sparkmail.example.com;bob@sparkmail.example.com,Sales Inquiries",
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Form state
  const [formDomainID, setFormDomainID] = useState("dom-1");
  const [formLocalPart, setFormLocalPart] = useState("");
  const [formDestinations, setFormDestinations] = useState("");
  const [formKeepLocalCopy, setFormKeepLocalCopy] = useState(false);
  const [formSenderBCC, setFormSenderBCC] = useState("");
  const [formRecipientBCC, setFormRecipientBCC] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formActive, setFormActive] = useState(true);

  const loadAliases = useCallback(async () => {
    if (!apiEnabled) return;
    try {
      const url = selectedDomain
        ? `${ALIASES_API_PATH}?domain_id=${encodeURIComponent(selectedDomain)}`
        : ALIASES_API_PATH;
      const res = await apiFetch<{ aliases?: AliasItem[] }>(url);
      if (Array.isArray(res.aliases)) {
        setAliases(res.aliases);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to load aliases",
      );
    }
  }, [apiEnabled, selectedDomain]);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    const url = selectedDomain
      ? `${ALIASES_API_PATH}?domain_id=${encodeURIComponent(selectedDomain)}`
      : ALIASES_API_PATH;
    void Promise.all([
      apiFetch<{ domains?: Array<{ id: string; domain_name: string }> }>(
        "/api/v1/admin/mail-domains",
      ),
      apiFetch<{ aliases?: AliasItem[] }>(url),
    ])
      .then(([domRes, alsRes]) => {
        if (!active) return;
        if (Array.isArray(domRes.domains) && domRes.domains.length > 0) {
          setDomains(domRes.domains);
          setFormDomainID(domRes.domains[0].id);
        }
        if (Array.isArray(alsRes.aliases)) {
          setAliases(alsRes.aliases);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError ? err.message : "Failed to load data",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled, selectedDomain]);

  const saveLocalAlias = (destList: string[]) => {
    const updated: AliasItem = {
      id: editingAlias ? editingAlias.id : `als-${Date.now()}`,
      domain_id: formDomainID,
      domain_name:
        domains.find((d) => d.id === formDomainID)?.domain_name ??
        DEFAULT_DOMAIN,
      source_local_part: formLocalPart.trim(),
      destination_emails: destList,
      keep_local_copy: formKeepLocalCopy,
      sender_bcc: formSenderBCC.trim(),
      recipient_bcc: formRecipientBCC.trim(),
      description: formDescription.trim(),
      active: formActive,
    };
    setAliases((prev) =>
      editingAlias
        ? prev.map((a) => (a.id === editingAlias.id ? updated : a))
        : [...prev, updated],
    );
    setIsModalOpen(false);
    setNotice("Alias saved (local preview)");
  };

  const openCreateModal = () => {
    setEditingAlias(null);
    setFormLocalPart("");
    setFormDestinations("");
    setFormKeepLocalCopy(false);
    setFormSenderBCC("");
    setFormRecipientBCC("");
    setFormDescription("");
    setFormActive(true);
    if (domains.length > 0) {
      setFormDomainID(domains[0].id);
    }
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openEditModal = (a: AliasItem) => {
    setEditingAlias(a);
    setFormDomainID(a.domain_id);
    setFormLocalPart(a.source_local_part);
    setFormDestinations(a.destination_emails.join(", "));
    setFormKeepLocalCopy(a.keep_local_copy);
    setFormSenderBCC(a.sender_bcc ?? "");
    setFormRecipientBCC(a.recipient_bcc ?? "");
    setFormDescription(a.description ?? "");
    setFormActive(a.active);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const saveAliasRemote = async (payload: Record<string, unknown>) => {
    try {
      const url = editingAlias
        ? `${ALIASES_API_PATH}/${editingAlias.id}`
        : ALIASES_API_PATH;
      const method = editingAlias ? "PUT" : "POST";
      await apiFetch(url, { method, body: JSON.stringify(payload) });
      setNotice(
        editingAlias
          ? "Alias updated successfully"
          : "Alias created successfully",
      );
      setIsModalOpen(false);
      loadAliases().catch(() => undefined);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to save alias",
      );
    }
  };

  const handleSave = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    const destList = formDestinations
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!formLocalPart.trim()) {
      setErrorMsg("Source local part is required");
      return;
    }
    if (destList.length === 0) {
      setErrorMsg("At least one destination email is required");
      return;
    }

    if (!apiEnabled) {
      saveLocalAlias(destList);
      return;
    }

    const payload = {
      domain_id: formDomainID,
      source_local_part: formLocalPart.trim(),
      destinations: destList,
      keep_local_copy: formKeepLocalCopy,
      sender_bcc: formSenderBCC.trim(),
      recipient_bcc: formRecipientBCC.trim(),
      description: formDescription.trim(),
      active: formActive,
    };

    saveAliasRemote(payload).catch(() => undefined);
  };

  const deleteAliasRemote = async (id: string) => {
    try {
      await apiFetch(`/api/v1/admin/aliases/${id}`, { method: "DELETE" });
      setNotice("Alias deleted");
      loadAliases().catch(() => undefined);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to delete alias",
      );
    }
  };

  const handleDelete = (id: string, name: string) => {
    if (!window.confirm(`Delete alias ${name}?`)) return;
    if (apiEnabled) {
      deleteAliasRemote(id).catch(() => undefined);
    } else {
      setAliases((prev) => prev.filter((a) => a.id !== id));
      setNotice("Alias deleted (local preview)");
    }
  };

  const handleImportCSV = async () => {
    if (!formDomainID) {
      setErrorMsg("Select a target domain for CSV import");
      return;
    }
    if (apiEnabled) {
      try {
        const res = await apiFetch<{ imported: number; errors: string[] }>(
          "/api/v1/admin/aliases/import-csv",
          {
            method: "POST",
            body: JSON.stringify({
              domain_id: formDomainID,
              csv_data: csvText,
            }),
          },
        );
        setNotice(`Imported ${res.imported} aliases`);
        if (res.errors && res.errors.length > 0) {
          setErrorMsg(`Warnings: ${res.errors.join("; ")}`);
        }
        setShowCSVPanel(false);
        void loadAliases();
      } catch (err) {
        setErrorMsg(
          err instanceof APIError ? err.message : "Failed to import CSV",
        );
      }
    } else {
      setShowCSVPanel(false);
      setNotice("CSV imported (preview mode)");
    }
  };

  const exportCSV = () => {
    const rows = [
      ["source", "destinations", "description"],
      ...aliases.map((a) => [
        a.source_local_part,
        a.destination_emails.join(";"),
        a.description ?? "",
      ]),
    ];
    const csvContent =
      "data:text/csv;charset=utf-8," + rows.map((e) => e.join(",")).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "sparkmail_aliases.csv");
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const filteredAliases = aliases.filter((a) => {
    if (selectedDomain && a.domain_id !== selectedDomain) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.source_local_part.toLowerCase().includes(q) ||
      (a.domain_name ?? "").toLowerCase().includes(q) ||
      a.destination_emails.some((d) => d.toLowerCase().includes(q)) ||
      (a.description ?? "").toLowerCase().includes(q)
    );
  });

  const columns: ReadonlyArray<DataColumn<AliasItem>> = [
    {
      key: "source_local_part",
      header: "Alias Address",
      render: (r) => (
        <div>
          <span className="font-mono text-xs font-semibold text-text-primary">
            {r.source_local_part}@{r.domain_name ?? "..."}
          </span>
          {r.description ? (
            <p className="text-[11px] text-text-secondary">{r.description}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "destination_emails",
      header: "Forwarding Destinations",
      render: (r) => (
        <div className="flex flex-wrap gap-1 max-w-xs">
          {r.destination_emails.map((d) => (
            <span
              key={d}
              className="inline-block rounded bg-bg-surface px-1.5 py-0.5 font-mono text-[11px] text-accent-text border border-border-subtle"
            >
              {d}
            </span>
          ))}
          {r.keep_local_copy ? (
            <span className="inline-block rounded bg-status-info/10 px-1.5 py-0.5 text-[10px] text-status-info border border-status-info/20">
              Keep Copy
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "sender_bcc",
      header: "BCC Targets",
      render: (r) => {
        if (!r.sender_bcc && !r.recipient_bcc) {
          return <span className="text-text-secondary text-xs">—</span>;
        }
        return (
          <div className="text-[11px] font-mono space-y-0.5">
            {r.sender_bcc ? <div>S: {r.sender_bcc}</div> : null}
            {r.recipient_bcc ? <div>R: {r.recipient_bcc}</div> : null}
          </div>
        );
      },
    },
    {
      key: "active",
      header: "Status",
      render: (r) => (
        <StatusBadge
          label={r.active ? "Active" : "Disabled"}
          tone={r.active ? "ok" : "warn"}
        />
      ),
    },
    {
      key: "actions",
      header: t("common.actions"),
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditModal(r)}
            className="min-h-6.5 inline-flex items-center gap-1 rounded border border-border-subtle px-2 py-1 text-xs hover:border-accent-primary text-text-secondary hover:text-text-primary"
            title="Edit Alias"
            aria-label="Edit Alias"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() =>
              handleDelete(
                r.id,
                `${r.source_local_part}@${r.domain_name ?? ""}`,
              )
            }
            className="min-h-6.5 min-w-6.5 inline-flex items-center justify-center gap-1 rounded border border-border-subtle px-2 py-1 text-xs hover:border-status-danger text-status-danger hover:bg-status-danger/10"
            title="Delete Alias"
            aria-label="Delete Alias"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.aliases")}
        subtitle="Virtual Mail Forwarding, Transitive Loop Prevention, BCC Targets & Multi-Destination Aliases"
      />

      {notice ? (
        <output className="rounded-lg border border-status-ok/40 bg-status-ok/10 px-3 py-2 text-xs text-status-ok font-medium flex justify-between items-center">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="min-h-6 min-w-6 inline-flex items-center justify-center rounded text-text-secondary hover:text-text-primary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </output>
      ) : null}

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium flex justify-between items-center"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-text-secondary hover:text-text-primary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      <div className="flex flex-col sm:flex-row justify-between gap-3 items-stretch sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedDomain}
            onChange={(e) => setSelectedDomain(e.target.value)}
            aria-label="Filter by domain"
            className="rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
          >
            <option value="">All Domains</option>
            {domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.domain_name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search aliases..."
            aria-label="Search aliases"
            className="rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary w-48 sm:w-64"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCSVPanel(!showCSVPanel)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
          >
            <Upload className="h-3.5 w-3.5" />
            CSV Bulk
          </button>
          <button
            type="button"
            onClick={exportCSV}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-primary/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Alias
          </button>
        </div>
      </div>

      {showCSVPanel ? (
        <PanelCard
          title="Bulk CSV Alias Importer"
          icon={<Upload className="h-4 w-4 text-accent-primary" />}
        >
          <div className="space-y-3">
            <p className="text-xs text-text-secondary">
              Paste CSV with format:{" "}
              <code>
                source_local_part,dest1@domain;dest2@domain,description
              </code>
            </p>
            <div className="flex gap-2 items-center">
              <label
                htmlFor="csv-target-domain"
                className="text-xs font-medium text-text-secondary"
              >
                Target Domain:
              </label>
              <select
                id="csv-target-domain"
                value={formDomainID}
                onChange={(e) => setFormDomainID(e.target.value)}
                className="rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs text-text-primary"
              >
                {domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.domain_name}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-bg-surface p-2.5 font-mono text-xs text-text-primary"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCSVPanel(false)}
                className="rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-text-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleImportCSV()}
                className="rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white"
              >
                Import Now
              </button>
            </div>
          </div>
        </PanelCard>
      ) : null}

      <PanelCard
        title="Email Aliases"
        icon={<Mail className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable
          rows={filteredAliases}
          columns={columns}
          getRowId={(r) => r.id}
        />
      </PanelCard>

      {/* Create / Edit Modal */}
      {isModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-border-subtle bg-bg-surface p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-border-subtle pb-3">
              <h3 className="text-sm font-semibold text-text-primary">
                {editingAlias ? "Edit Email Alias" : "Create New Email Alias"}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-text-secondary hover:text-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="modal-local-part"
                    className="block text-xs font-medium text-text-secondary mb-1"
                  >
                    Source Local Part *
                  </label>
                  <input
                    id="modal-local-part"
                    type="text"
                    required
                    value={formLocalPart}
                    onChange={(e) => setFormLocalPart(e.target.value)}
                    placeholder="sales"
                    className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="modal-domain"
                    className="block text-xs font-medium text-text-secondary mb-1"
                  >
                    Domain *
                  </label>
                  <select
                    id="modal-domain"
                    value={formDomainID}
                    onChange={(e) => setFormDomainID(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
                  >
                    {domains.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.domain_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="modal-destinations"
                  className="block text-xs font-medium text-text-secondary mb-1"
                >
                  Forwarding Destination Emails *
                </label>
                <textarea
                  id="modal-destinations"
                  required
                  rows={2}
                  value={formDestinations}
                  onChange={(e) => setFormDestinations(e.target.value)}
                  placeholder="alice@sparkmail.example.com, bob@sparkmail.example.com"
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary font-mono"
                />
                <p className="text-[11px] text-text-secondary mt-0.5">
                  Comma-separated. Transitive loops (e.g. a forwarding to
                  itself) are automatically detected and blocked.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="modal-sender-bcc"
                    className="block text-xs font-medium text-text-secondary mb-1"
                  >
                    Sender BCC (Optional)
                  </label>
                  <input
                    id="modal-sender-bcc"
                    type="email"
                    value={formSenderBCC}
                    onChange={(e) => setFormSenderBCC(e.target.value)}
                    placeholder="audit@domain.com"
                    className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="modal-recipient-bcc"
                    className="block text-xs font-medium text-text-secondary mb-1"
                  >
                    Recipient BCC (Optional)
                  </label>
                  <input
                    id="modal-recipient-bcc"
                    type="email"
                    value={formRecipientBCC}
                    onChange={(e) => setFormRecipientBCC(e.target.value)}
                    placeholder="audit-in@domain.com"
                    className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary font-mono"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="modal-description"
                  className="block text-xs font-medium text-text-secondary mb-1"
                >
                  Description
                </label>
                <input
                  id="modal-description"
                  type="text"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Team alias for external inquiries"
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
                />
              </div>

              <div className="flex items-center gap-4 pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary">
                  <input
                    type="checkbox"
                    checked={formKeepLocalCopy}
                    onChange={(e) => setFormKeepLocalCopy(e.target.checked)}
                    className="rounded border-border-subtle text-accent-primary focus:ring-accent-primary/20"
                  />
                  <span>Keep Local Copy (if local mailbox exists)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary">
                  <input
                    type="checkbox"
                    checked={formActive}
                    onChange={(e) => setFormActive(e.target.checked)}
                    className="rounded border-border-subtle text-accent-primary focus:ring-accent-primary/20"
                  />
                  <span>Active</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border-subtle">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-lg border border-border-subtle px-3.5 py-1.5 text-xs text-text-secondary hover:text-text-primary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-accent-primary px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-primary/90"
                >
                  Save Alias
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default AliasesPage;

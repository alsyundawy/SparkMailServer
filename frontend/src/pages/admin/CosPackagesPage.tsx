/*
 * CosPackagesPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Copy,
  Layers,
  Lock,
  Pencil,
  Plus,
  Settings2,
  ShieldAlert,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import type { CosProfile } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

const DEFAULT_BLOCKED_EXTENSIONS = '[".exe",".bat",".vbs",".js"]';
const COS_API_PATH = "/api/v1/admin/cos";

const COS_INITIAL: ReadonlyArray<CosProfile> = [
  {
    id: "cos-std",
    org_id: "org-1",
    name: "Standard Staff",
    quota_mb: 5120,
    max_send_hour: 250,
    max_msg_bytes: 26214400,
    retention_days: 0,
    imap_enabled: true,
    pop3_enabled: false,
    jmap_enabled: true,
    dav_enabled: true,
    eas_enabled: true,
    sieve_enabled: true,
    smime_enabled: true,
    is_default: true,
    theme_default: "system",
    locale_default: "en",
    polling_interval_sec: 60,
    session_timeout_min: 720,
    password_min_length: 8,
    password_max_age_days: 0,
    mfa_required: false,
    contacts_enabled: true,
    calendar_enabled: true,
    tasks_enabled: true,
    briefcase_enabled: true,
    notes_enabled: true,
    blocked_extensions_json: DEFAULT_BLOCKED_EXTENSIONS,
    max_recipients_per_msg: 100,
    description:
      "Default standard tier with full Webmail, IMAP, CalDAV, and EAS access.",
  },
  {
    id: "cos-exec",
    org_id: "org-1",
    name: "Executive Compliance",
    quota_mb: 51200,
    max_send_hour: 1000,
    max_msg_bytes: 52428800,
    retention_days: 2555,
    imap_enabled: true,
    pop3_enabled: true,
    jmap_enabled: true,
    dav_enabled: true,
    eas_enabled: true,
    sieve_enabled: true,
    smime_enabled: true,
    is_default: false,
    theme_default: "dark",
    locale_default: "en",
    polling_interval_sec: 30,
    session_timeout_min: 1440,
    password_min_length: 12,
    password_max_age_days: 90,
    mfa_required: true,
    contacts_enabled: true,
    calendar_enabled: true,
    tasks_enabled: true,
    briefcase_enabled: true,
    notes_enabled: true,
    blocked_extensions_json: '[".exe",".scr"]',
    max_recipients_per_msg: 500,
    description:
      "Executive tier with 50GB storage, 7-year legal hold retention, and mandatory MFA.",
  },
];

interface CosPackagesPageProps {
  readonly apiEnabled?: boolean;
}

export const CosPackagesPage: React.FC<CosPackagesPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [packages, setPackages] =
    useState<ReadonlyArray<CosProfile>>(COS_INITIAL);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCos, setEditingCos] = useState<CosProfile | null>(null);
  const [activeTab, setActiveTab] = useState<
    "general" | "features" | "preferences" | "security" | "quotas"
  >("general");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Form Fields
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isDefault, setIsDefault] = useState(false);

  const [imapEnabled, setImapEnabled] = useState(true);
  const [pop3Enabled, setPop3Enabled] = useState(false);
  const [jmapEnabled, setJmapEnabled] = useState(true);
  const [davEnabled, setDavEnabled] = useState(true);
  const [easEnabled, setEasEnabled] = useState(true);
  const [sieveEnabled, setSieveEnabled] = useState(true);
  const [smimeEnabled, setSmimeEnabled] = useState(true);
  const [contactsEnabled, setContactsEnabled] = useState(true);
  const [calendarEnabled, setCalendarEnabled] = useState(true);
  const [tasksEnabled, setTasksEnabled] = useState(true);
  const [briefcaseEnabled, setBriefcaseEnabled] = useState(true);
  const [notesEnabled, setNotesEnabled] = useState(true);

  const [themeDefault, setThemeDefault] = useState("system");
  const [localeDefault, setLocaleDefault] = useState("en");
  const [pollingInterval, setPollingInterval] = useState(60);
  const [sessionTimeout, setSessionTimeout] = useState(720);

  const [passwordMinLength, setPasswordMinLength] = useState(8);
  const [passwordMaxAge, setPasswordMaxAge] = useState(0);
  const [mfaRequired, setMfaRequired] = useState(false);

  const [quotaMB, setQuotaMB] = useState(5120);
  const [maxSendHour, setMaxSendHour] = useState(250);
  const [maxMsgBytes, setMaxMsgBytes] = useState(26214400);
  const [maxRecipients, setMaxRecipients] = useState(100);
  const [retentionDays, setRetentionDays] = useState(0);
  const [blockedExtensions, setBlockedExtensions] = useState(
    DEFAULT_BLOCKED_EXTENSIONS,
  );

  const loadPackages = useCallback(async () => {
    if (!apiEnabled) return;
    try {
      const res = await apiFetch<{ packages?: CosProfile[] }>(COS_API_PATH);
      if (Array.isArray(res.packages)) {
        setPackages(res.packages);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to load COS tiers",
      );
    }
  }, [apiEnabled]);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    apiFetch<{ packages?: CosProfile[] }>(COS_API_PATH)
      .then((res) => {
        if (active && Array.isArray(res.packages)) {
          setPackages(res.packages);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError ? err.message : "Failed to load COS tiers",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const openCreateModal = () => {
    setEditingCos(null);
    setName("");
    setDescription("");
    setIsDefault(false);
    setImapEnabled(true);
    setPop3Enabled(false);
    setJmapEnabled(true);
    setDavEnabled(true);
    setEasEnabled(true);
    setSieveEnabled(true);
    setSmimeEnabled(true);
    setContactsEnabled(true);
    setCalendarEnabled(true);
    setTasksEnabled(true);
    setBriefcaseEnabled(true);
    setNotesEnabled(true);
    setThemeDefault("system");
    setLocaleDefault("en");
    setPollingInterval(60);
    setSessionTimeout(720);
    setPasswordMinLength(8);
    setPasswordMaxAge(0);
    setMfaRequired(false);
    setQuotaMB(5120);
    setMaxSendHour(250);
    setMaxMsgBytes(26214400);
    setMaxRecipients(100);
    setRetentionDays(0);
    setBlockedExtensions(DEFAULT_BLOCKED_EXTENSIONS);
    setActiveTab("general");
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openEditModal = (c: CosProfile) => {
    setEditingCos(c);
    setName(c.name);
    setDescription(c.description ?? "");
    setIsDefault(c.is_default);
    setImapEnabled(c.imap_enabled);
    setPop3Enabled(c.pop3_enabled);
    setJmapEnabled(c.jmap_enabled);
    setDavEnabled(c.dav_enabled);
    setEasEnabled(c.eas_enabled);
    setSieveEnabled(c.sieve_enabled);
    setSmimeEnabled(c.smime_enabled);
    setContactsEnabled(c.contacts_enabled ?? true);
    setCalendarEnabled(c.calendar_enabled ?? true);
    setTasksEnabled(c.tasks_enabled ?? true);
    setBriefcaseEnabled(c.briefcase_enabled ?? true);
    setNotesEnabled(c.notes_enabled ?? true);
    setThemeDefault(c.theme_default ?? "system");
    setLocaleDefault(c.locale_default ?? "en");
    setPollingInterval(c.polling_interval_sec ?? 60);
    setSessionTimeout(c.session_timeout_min ?? 720);
    setPasswordMinLength(c.password_min_length ?? 8);
    setPasswordMaxAge(c.password_max_age_days ?? 0);
    setMfaRequired(Boolean(c.mfa_required));
    setQuotaMB(c.quota_mb);
    setMaxSendHour(c.max_send_hour);
    setMaxMsgBytes(c.max_msg_bytes);
    setMaxRecipients(c.max_recipients_per_msg ?? 100);
    setRetentionDays(c.retention_days);
    setBlockedExtensions(
      c.blocked_extensions_json ?? DEFAULT_BLOCKED_EXTENSIONS,
    );
    setActiveTab("general");
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openCloneModal = (c: CosProfile) => {
    openEditModal(c);
    setEditingCos(null);
    setName(`${c.name} (Copy)`);
    setIsDefault(false);
  };

  const saveLocalCos = (payload: Omit<CosProfile, "id" | "org_id">) => {
    const updated: CosProfile = {
      id: editingCos ? editingCos.id : `cos-${Date.now()}`,
      org_id: "org-1",
      ...payload,
    };
    setPackages((prev) =>
      editingCos
        ? prev.map((p) => (p.id === editingCos.id ? updated : p))
        : [...prev, updated],
    );
    setIsModalOpen(false);
    setNotice("COS tier saved (local preview)");
  };

  const saveCosRemote = async (payload: Record<string, unknown>) => {
    try {
      const url = editingCos
        ? `${COS_API_PATH}/${editingCos.id}`
        : COS_API_PATH;
      const method = editingCos ? "PUT" : "POST";
      await apiFetch(url, { method, body: JSON.stringify(payload) });
      setNotice(
        editingCos
          ? "COS tier updated successfully"
          : "COS tier created successfully",
      );
      setIsModalOpen(false);
      loadPackages().catch(() => undefined);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to save COS tier",
      );
    }
  };

  const handleSave = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!name.trim()) {
      setErrorMsg("COS tier name is required");
      return;
    }

    const payload = {
      name: name.trim(),
      description: description.trim(),
      is_default: isDefault,
      imap_enabled: imapEnabled,
      pop3_enabled: pop3Enabled,
      jmap_enabled: jmapEnabled,
      dav_enabled: davEnabled,
      eas_enabled: easEnabled,
      sieve_enabled: sieveEnabled,
      smime_enabled: smimeEnabled,
      contacts_enabled: contactsEnabled,
      calendar_enabled: calendarEnabled,
      tasks_enabled: tasksEnabled,
      briefcase_enabled: briefcaseEnabled,
      notes_enabled: notesEnabled,
      theme_default: themeDefault,
      locale_default: localeDefault,
      polling_interval_sec: Number(pollingInterval),
      session_timeout_min: Number(sessionTimeout),
      password_min_length: Number(passwordMinLength),
      password_max_age_days: Number(passwordMaxAge),
      mfa_required: mfaRequired,
      quota_mb: Number(quotaMB),
      max_send_hour: Number(maxSendHour),
      max_msg_bytes: Number(maxMsgBytes),
      max_recipients_per_msg: Number(maxRecipients),
      retention_days: Number(retentionDays),
      blocked_extensions_json: blockedExtensions.trim(),
    };

    if (!apiEnabled) {
      saveLocalCos(payload);
      return;
    }

    saveCosRemote(payload).catch(() => undefined);
  };

  const deleteCosRemote = async (id: string, tierName: string) => {
    try {
      await apiFetch(`/api/v1/admin/cos/${id}`, { method: "DELETE" });
      setNotice(`COS tier "${tierName}" deleted`);
      loadPackages().catch(() => undefined);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to delete COS tier",
      );
    }
  };

  const handleDelete = (id: string, tierName: string) => {
    if (!window.confirm(`Delete Class of Service tier "${tierName}"?`)) return;
    if (apiEnabled) {
      deleteCosRemote(id, tierName).catch(() => undefined);
    } else {
      setPackages((prev) => prev.filter((p) => p.id !== id));
      setNotice(`COS tier "${tierName}" deleted (preview mode)`);
    }
  };

  const columns: ReadonlyArray<DataColumn<CosProfile>> = [
    {
      key: "name",
      header: "COS Tier Name",
      render: (r) => (
        <div>
          <span className="font-semibold text-xs text-text-primary">
            {r.name}
          </span>
          {r.description ? (
            <p className="text-[11px] text-text-secondary line-clamp-1 max-w-sm">
              {r.description}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "quota_mb",
      header: "Storage Quota",
      render: (r) => (
        <span className="font-mono text-xs font-medium">
          {r.quota_mb >= 1024
            ? `${(r.quota_mb / 1024).toFixed(1)} GB`
            : `${r.quota_mb} MB`}
        </span>
      ),
    },
    {
      key: "max_send_hour",
      header: "Outbound Limit",
      render: (r) => (
        <span className="font-mono text-xs text-text-secondary">
          {r.max_send_hour} msg/h
        </span>
      ),
    },
    {
      key: "eas_enabled",
      header: "Groupware & Protocols",
      render: (r) => {
        const protocols = [
          r.imap_enabled && "IMAP",
          r.pop3_enabled && "POP3",
          r.jmap_enabled && "JMAP",
          r.dav_enabled && "DAV",
          r.eas_enabled && "EAS",
        ].filter(Boolean);
        return (
          <span className="text-[11px] font-mono text-text-secondary">
            {protocols.join(", ")}
          </span>
        );
      },
    },
    {
      key: "is_default",
      header: "Role / Default",
      render: (r) => (
        <StatusBadge
          label={r.is_default ? "Default Tier" : "Custom Tier"}
          tone={r.is_default ? "info" : "ok"}
        />
      ),
    },
    {
      key: "actions",
      header: t("common.actions"),
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openEditModal(r)}
            className="min-h-6.5 inline-flex items-center gap-1 rounded border border-border-subtle px-2 py-1 text-xs hover:border-accent-primary text-text-secondary hover:text-text-primary"
            title="Edit COS"
            aria-label="Edit COS"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => openCloneModal(r)}
            className="min-h-6.5 min-w-6.5 inline-flex items-center justify-center gap-1 rounded border border-border-subtle px-2 py-1 text-xs hover:border-accent-primary text-text-secondary hover:text-text-primary"
            title="Clone COS"
            aria-label="Clone COS"
          >
            <Copy className="h-3 w-3" />
          </button>
          {!r.is_default ? (
            <button
              type="button"
              onClick={() => handleDelete(r.id, r.name)}
              className="min-h-6.5 min-w-6.5 inline-flex items-center justify-center gap-1 rounded border border-border-subtle px-2 py-1 text-xs hover:border-status-danger text-status-danger hover:bg-status-danger/10"
              title="Delete COS"
              aria-label="Delete COS"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.cos")}
        subtitle="Zimbra-Grade Class of Service Tiers, Protocol Toggles, Security Enforcements & Default Groupware Policies"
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

      <div className="flex justify-between items-center">
        <p className="text-xs text-text-secondary">
          Mailboxes inherit COS policies unless individual quota or rate-limit
          overrides are specified.
        </p>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-primary/90"
        >
          <Plus className="h-3.5 w-3.5" />
          New COS Tier
        </button>
      </div>

      <PanelCard
        title="Class of Service Packages"
        icon={<Layers className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={packages} columns={columns} getRowId={(r) => r.id} />
      </PanelCard>

      {/* Zimbra Tabbed Edit/Create Modal */}
      {isModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-xl border border-border-subtle bg-bg-surface p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-border-subtle pb-3">
              <div>
                <h3 className="text-sm font-semibold text-text-primary">
                  {editingCos
                    ? `Edit COS: ${editingCos.name}`
                    : "Create New Class of Service"}
                </h3>
                <p className="text-[11px] text-text-secondary">
                  Zimbra-compatible feature profile & account baseline
                  enforcement
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-text-secondary hover:text-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-border-subtle overflow-x-auto gap-1">
              {[
                { id: "general", label: "General", icon: Sliders },
                {
                  id: "features",
                  label: "Features & Protocols",
                  icon: Settings2,
                },
                { id: "preferences", label: "Preferences", icon: Sliders },
                { id: "security", label: "Security & Passwords", icon: Lock },
                { id: "quotas", label: "Quotas & Limits", icon: ShieldAlert },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() =>
                      setActiveTab(
                        tab.id as
                          | "general"
                          | "features"
                          | "preferences"
                          | "security"
                          | "quotas",
                      )
                    }
                    className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${
                      isActive
                        ? "border-accent-primary text-accent-text"
                        : "border-transparent text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {/* Tab 1: General */}
              {activeTab === "general" ? (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="cos-form-name"
                      className="block text-xs font-medium text-text-secondary mb-1"
                    >
                      COS Name *
                    </label>
                    <input
                      id="cos-form-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Executive Tier"
                      className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="cos-form-desc"
                      className="block text-xs font-medium text-text-secondary mb-1"
                    >
                      Description
                    </label>
                    <textarea
                      id="cos-form-desc"
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Operational scope of this COS package"
                      className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
                    />
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary pt-1">
                    <input
                      type="checkbox"
                      checked={isDefault}
                      onChange={(e) => setIsDefault(e.target.checked)}
                      className="rounded border-border-subtle text-accent-primary"
                    />
                    <span>Set as Default COS for Newly Created Accounts</span>
                  </label>
                </div>
              ) : null}

              {/* Tab 2: Features & Protocols */}
              {activeTab === "features" ? (
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-text-primary">
                    Mail Access Protocols
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      {
                        label: "IMAP4 Service",
                        checked: imapEnabled,
                        set: setImapEnabled,
                      },
                      {
                        label: "POP3 Service",
                        checked: pop3Enabled,
                        set: setPop3Enabled,
                      },
                      {
                        label: "JMAP Protocol",
                        checked: jmapEnabled,
                        set: setJmapEnabled,
                      },
                      {
                        label: "CalDAV & CardDAV",
                        checked: davEnabled,
                        set: setDavEnabled,
                      },
                      {
                        label: "ActiveSync (EAS)",
                        checked: easEnabled,
                        set: setEasEnabled,
                      },
                      {
                        label: "ManageSieve",
                        checked: sieveEnabled,
                        set: setSieveEnabled,
                      },
                      {
                        label: "S/MIME Encryption",
                        checked: smimeEnabled,
                        set: setSmimeEnabled,
                      },
                    ].map((item) => (
                      <label
                        key={item.label}
                        className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated p-2 text-xs text-text-secondary cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={(e) => item.set(e.target.checked)}
                          className="rounded border-border-subtle text-accent-primary"
                        />
                        {item.label}
                      </label>
                    ))}
                  </div>

                  <h4 className="text-xs font-semibold text-text-primary pt-2">
                    Zimbra Groupware Applications
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {[
                      {
                        label: "Contacts & Address Book",
                        checked: contactsEnabled,
                        set: setContactsEnabled,
                      },
                      {
                        label: "Calendar & Scheduling",
                        checked: calendarEnabled,
                        set: setCalendarEnabled,
                      },
                      {
                        label: "Task List (VTODO)",
                        checked: tasksEnabled,
                        set: setTasksEnabled,
                      },
                      {
                        label: "Briefcase & Documents",
                        checked: briefcaseEnabled,
                        set: setBriefcaseEnabled,
                      },
                      {
                        label: "Sticky Notes",
                        checked: notesEnabled,
                        set: setNotesEnabled,
                      },
                    ].map((app) => (
                      <label
                        key={app.label}
                        className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated p-2 text-xs text-text-secondary cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={app.checked}
                          onChange={(e) => app.set(e.target.checked)}
                          className="rounded border-border-subtle text-accent-primary"
                        />
                        {app.label}
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Tab 3: Preferences */}
              {activeTab === "preferences" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="cos-pref-theme"
                      className="block text-xs font-medium text-text-secondary mb-1"
                    >
                      Default Webmail Theme
                    </label>
                    <select
                      id="cos-pref-theme"
                      value={themeDefault}
                      onChange={(e) => setThemeDefault(e.target.value)}
                      className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
                    >
                      <option value="system">Follow System</option>
                      <option value="dark">OLED Dark</option>
                      <option value="light">WCAG AAA Light</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="cos-pref-locale"
                      className="block text-xs font-medium text-text-secondary mb-1"
                    >
                      Default Locale
                    </label>
                    <select
                      id="cos-pref-locale"
                      value={localeDefault}
                      onChange={(e) => setLocaleDefault(e.target.value)}
                      className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
                    >
                      <option value="en">English (US/UK)</option>
                      <option value="id">Bahasa Indonesia</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="cos-pref-poll"
                      className="block text-xs font-medium text-text-secondary mb-1"
                    >
                      New Mail Polling Interval (seconds)
                    </label>
                    <input
                      id="cos-pref-poll"
                      type="number"
                      min="15"
                      max="3600"
                      value={pollingInterval}
                      onChange={(e) =>
                        setPollingInterval(Number(e.target.value))
                      }
                      className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="cos-pref-timeout"
                      className="block text-xs font-medium text-text-secondary mb-1"
                    >
                      Session Inactivity Timeout (minutes)
                    </label>
                    <input
                      id="cos-pref-timeout"
                      type="number"
                      min="15"
                      max="43200"
                      value={sessionTimeout}
                      onChange={(e) =>
                        setSessionTimeout(Number(e.target.value))
                      }
                      className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
                    />
                  </div>
                </div>
              ) : null}

              {/* Tab 4: Security & Passwords */}
              {activeTab === "security" ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="cos-sec-min-len"
                        className="block text-xs font-medium text-text-secondary mb-1"
                      >
                        Minimum Password Length
                      </label>
                      <input
                        id="cos-sec-min-len"
                        type="number"
                        min="8"
                        max="64"
                        value={passwordMinLength}
                        onChange={(e) =>
                          setPasswordMinLength(Number(e.target.value))
                        }
                        className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cos-sec-max-age"
                        className="block text-xs font-medium text-text-secondary mb-1"
                      >
                        Password Expiry Days (0 = never)
                      </label>
                      <input
                        id="cos-sec-max-age"
                        type="number"
                        min="0"
                        max="365"
                        value={passwordMaxAge}
                        onChange={(e) =>
                          setPasswordMaxAge(Number(e.target.value))
                        }
                        className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary pt-2">
                    <input
                      type="checkbox"
                      checked={mfaRequired}
                      onChange={(e) => setMfaRequired(e.target.checked)}
                      className="rounded border-border-subtle text-accent-primary"
                    />
                    <span>
                      Require Multi-Factor Authentication (TOTP / WebAuthn) for
                      All Users in this Tier
                    </span>
                  </label>
                </div>
              ) : null}

              {/* Tab 5: Quotas & Limits */}
              {activeTab === "quotas" ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label
                        htmlFor="cos-quota-storage"
                        className="block text-xs font-medium text-text-secondary mb-1"
                      >
                        Mailbox Quota (MB)
                      </label>
                      <input
                        id="cos-quota-storage"
                        type="number"
                        min="256"
                        value={quotaMB}
                        onChange={(e) => setQuotaMB(Number(e.target.value))}
                        className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cos-quota-send-hour"
                        className="block text-xs font-medium text-text-secondary mb-1"
                      >
                        Outbound Rate (msg/hour)
                      </label>
                      <input
                        id="cos-quota-send-hour"
                        type="number"
                        min="10"
                        value={maxSendHour}
                        onChange={(e) => setMaxSendHour(Number(e.target.value))}
                        className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cos-quota-recipients"
                        className="block text-xs font-medium text-text-secondary mb-1"
                      >
                        Max Recipients Per Message
                      </label>
                      <input
                        id="cos-quota-recipients"
                        type="number"
                        min="1"
                        value={maxRecipients}
                        onChange={(e) =>
                          setMaxRecipients(Number(e.target.value))
                        }
                        className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="cos-quota-msg-bytes"
                        className="block text-xs font-medium text-text-secondary mb-1"
                      >
                        Max Message Bytes
                      </label>
                      <input
                        id="cos-quota-msg-bytes"
                        type="number"
                        min="1048576"
                        value={maxMsgBytes}
                        onChange={(e) => setMaxMsgBytes(Number(e.target.value))}
                        className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cos-quota-retention"
                        className="block text-xs font-medium text-text-secondary mb-1"
                      >
                        Retention Days (0 = permanent)
                      </label>
                      <input
                        id="cos-quota-retention"
                        type="number"
                        min="0"
                        value={retentionDays}
                        onChange={(e) =>
                          setRetentionDays(Number(e.target.value))
                        }
                        className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="cos-quota-blocked-ext"
                      className="block text-xs font-medium text-text-secondary mb-1"
                    >
                      Blocked Attachment File Extensions (JSON array)
                    </label>
                    <input
                      id="cos-quota-blocked-ext"
                      type="text"
                      value={blockedExtensions}
                      onChange={(e) => setBlockedExtensions(e.target.value)}
                      className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
                    />
                  </div>
                </div>
              ) : null}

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
                  Save COS Tier
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default CosPackagesPage;

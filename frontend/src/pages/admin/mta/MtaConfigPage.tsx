/*
 * MtaConfigPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  Save,
  X,
} from "lucide-react";
import { apiFetch, APIError } from "../../../lib/api";
import { PageHeader } from "../../../components/ui/PageHeader";

const MTA_SETTINGS_ENDPOINT = "/api/v1/admin/mta/settings";

interface MtaSettingsState {
  milter_enabled: boolean;
  milter_bind_port: number;
  max_message_size_kb: number;
  add_x_originating_ip: boolean;
  policy_service_urls: string[];
  reject_invalid_helo_hostname: boolean;
  reject_non_fqdn_helo_hostname: boolean;
  reject_non_fqdn_sender: boolean;
  reject_unknown_client_hostname: boolean;
  reject_unknown_reverse_client_hostname: boolean;
  reject_unknown_sender_domain: boolean;
  reject_unknown_helo_hostname: boolean;
  client_rbls: string[];
  client_rhsbls: string[];
  reverse_client_rhsbls: string[];
  sender_rhsbls: string[];
}

const SPAMHAUS_DBL = "dbl.spamhaus.org";

const DEFAULT_SETTINGS: MtaSettingsState = {
  milter_enabled: false,
  milter_bind_port: 7026,
  max_message_size_kb: 999999,
  add_x_originating_ip: true,
  policy_service_urls: [],
  reject_invalid_helo_hostname: false,
  reject_non_fqdn_helo_hostname: true,
  reject_non_fqdn_sender: true,
  reject_unknown_client_hostname: true,
  reject_unknown_reverse_client_hostname: true,
  reject_unknown_sender_domain: true,
  reject_unknown_helo_hostname: false,
  client_rbls: [
    "zen.spamhaus.org",
    "b.barracudacentral.org",
    "bl.spamcop.net",
    "bl.mailspike.net",
    "bl.blocklist.de",
    "all.spamrats.com",
    "black.mail.abusix.zone",
    "backscatter.spameating",
  ],
  client_rhsbls: [
    SPAMHAUS_DBL,
    "bsb.spamlookup.net",
    "dblack.mail.abusix.zone",
    "dnsbl.spfbl.net",
  ],
  reverse_client_rhsbls: [SPAMHAUS_DBL],
  sender_rhsbls: [SPAMHAUS_DBL],
};

const parseMtaSettings = (
  res: Partial<MtaSettingsState>,
): MtaSettingsState => ({
  milter_enabled: Boolean(res.milter_enabled),
  milter_bind_port: res.milter_bind_port || 7026,
  max_message_size_kb: res.max_message_size_kb || 999999,
  add_x_originating_ip: Boolean(res.add_x_originating_ip),
  policy_service_urls: Array.isArray(res.policy_service_urls)
    ? res.policy_service_urls
    : [],
  reject_invalid_helo_hostname: Boolean(res.reject_invalid_helo_hostname),
  reject_non_fqdn_helo_hostname: Boolean(res.reject_non_fqdn_helo_hostname),
  reject_non_fqdn_sender: Boolean(res.reject_non_fqdn_sender),
  reject_unknown_client_hostname: Boolean(res.reject_unknown_client_hostname),
  reject_unknown_reverse_client_hostname: Boolean(
    res.reject_unknown_reverse_client_hostname,
  ),
  reject_unknown_sender_domain: Boolean(res.reject_unknown_sender_domain),
  reject_unknown_helo_hostname: Boolean(res.reject_unknown_helo_hostname),
  client_rbls:
    res.client_rbls && res.client_rbls.length > 0
      ? res.client_rbls
      : DEFAULT_SETTINGS.client_rbls,
  client_rhsbls:
    res.client_rhsbls && res.client_rhsbls.length > 0
      ? res.client_rhsbls
      : DEFAULT_SETTINGS.client_rhsbls,
  reverse_client_rhsbls:
    res.reverse_client_rhsbls && res.reverse_client_rhsbls.length > 0
      ? res.reverse_client_rhsbls
      : DEFAULT_SETTINGS.reverse_client_rhsbls,
  sender_rhsbls:
    res.sender_rhsbls && res.sender_rhsbls.length > 0
      ? res.sender_rhsbls
      : DEFAULT_SETTINGS.sender_rhsbls,
});

const isTabVisible = (activeTab: MtaTabKey, sectionTab: MtaTabKey): boolean =>
  activeTab === "all" || activeTab === sectionTab;

export type MtaTabKey =
  "all" | "milter" | "messages" | "policy" | "protocol" | "dns";

interface MtaConfigPageProps {
  readonly apiEnabled?: boolean;
  readonly defaultTab?: MtaTabKey;
}

export const MtaConfigPage: React.FC<MtaConfigPageProps> = ({
  apiEnabled = false,
  defaultTab = "all",
}) => {
  const [activeTab, setActiveTab] = useState<MtaTabKey>(defaultTab);
  const [settings, setSettings] = useState<MtaSettingsState>(DEFAULT_SETTINGS);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // New item inputs
  const [newPolicyURL, setNewPolicyURL] = useState("");
  const [newClientRBL, setNewClientRBL] = useState("");
  const [newClientRHSBL, setNewClientRHSBL] = useState("");
  const [newRevClientRHSBL, setNewRevClientRHSBL] = useState("");
  const [newSenderRHSBL, setNewSenderRHSBL] = useState("");

  // Collapsible section toggles
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
    milter: false,
    messages: false,
    policy: false,
    protocol: false,
    dns: false,
  });

  const toggleCollapse = (section: string) => {
    setCollapsed((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const loadSettings = useCallback(async () => {
    if (!apiEnabled) return;
    setLoading(true);
    try {
      const res = await apiFetch<MtaSettingsState>(MTA_SETTINGS_ENDPOINT);
      if (res) {
        setSettings(parseMtaSettings(res));
        setIsDirty(false);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to load MTA settings",
      );
    } finally {
      setLoading(false);
    }
  }, [apiEnabled]);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    apiFetch<MtaSettingsState>(MTA_SETTINGS_ENDPOINT)
      .then((res) => {
        if (active && res) {
          setSettings(parseMtaSettings(res));
          setIsDirty(false);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError
              ? err.message
              : "Failed to load MTA settings",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const updateSetting = <K extends keyof MtaSettingsState>(
    key: K,
    val: MtaSettingsState[K],
  ) => {
    setSettings((prev) => ({ ...prev, [key]: val }));
    setIsDirty(true);
  };

  // List management helpers
  const addItemToList = (
    key:
      | "policy_service_urls"
      | "client_rbls"
      | "client_rhsbls"
      | "reverse_client_rhsbls"
      | "sender_rhsbls",
    item: string,
    resetInput: () => void,
  ) => {
    const clean = item.trim();
    if (!clean) return;
    if (settings[key].includes(clean)) {
      setErrorMsg(`Item "${clean}" already exists in the list.`);
      return;
    }
    updateSetting(key, [...settings[key], clean]);
    resetInput();
    setErrorMsg(null);
  };

  const removeItemFromList = (
    key:
      | "policy_service_urls"
      | "client_rbls"
      | "client_rhsbls"
      | "reverse_client_rhsbls"
      | "sender_rhsbls",
    index: number,
  ) => {
    const updated = settings[key].filter((_, idx) => idx !== index);
    updateSetting(key, updated);
  };

  const executeSave = async () => {
    try {
      await apiFetch(MTA_SETTINGS_ENDPOINT, {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      setIsDirty(false);
      setSuccessMsg(
        "MTA global configuration updated and synchronized with Postfix.",
      );
      await loadSettings();
    } catch (err) {
      setErrorMsg(
        err instanceof APIError
          ? err.message
          : "Failed to persist MTA configuration",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);
    if (!apiEnabled) {
      setTimeout(() => {
        setSaving(false);
        setIsDirty(false);
        setSuccessMsg(
          "Simulated save: MTA configuration synchronized cleanly with Postfix daemon.",
        );
      }, 500);
      return;
    }
    await executeSave();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="MTA Configuration"
        subtitle="Zimbra Production Postfix MTA, Milter, Protocol & RBL/RHSBL Controls"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadSettings()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-elevated cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Reset
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-medium text-white transition-colors cursor-pointer ${
                isDirty
                  ? "bg-accent-primary hover:bg-accent-primary/90"
                  : "bg-accent-primary/70 hover:bg-accent-primary"
              }`}
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Synchronizing..." : "Save Changes"}
            </button>
          </div>
        }
      />

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium flex justify-between items-center"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-text-secondary hover:text-text-primary cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {successMsg ? (
        <div className="rounded-lg border border-status-success/40 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium flex justify-between items-center">
          <span className="flex items-center gap-1.5">
            <CheckCircle className="h-4 w-4" />
            {successMsg}
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-text-secondary hover:text-text-primary cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Submenu Tabs */}
      <div className="flex border-b border-border-subtle overflow-x-auto gap-1">
        {[
          { key: "all", label: "All Sections" },
          { key: "milter", label: "Milter Server" },
          { key: "messages", label: "Messages" },
          { key: "policy", label: "Policy Checks" },
          { key: "protocol", label: "Protocol Checks" },
          { key: "dns", label: "DNS Checks & RBLs" },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as MtaTabKey)}
              className={`px-3 py-2 text-xs font-medium border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                isActive
                  ? "border-accent-primary text-accent-primary"
                  : "border-transparent text-text-secondary hover:text-text-primary"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="space-y-4">
        {/* Section 1: Milter Server */}
        {isTabVisible(activeTab, "milter") && (
          <div className="rounded-xl border border-border-subtle bg-bg-surface overflow-hidden">
            <button
              type="button"
              onClick={() => toggleCollapse("milter")}
              className="w-full flex items-center justify-between p-3.5 bg-bg-elevated/40 text-left border-b border-border-subtle font-medium text-xs text-text-primary hover:bg-bg-elevated/70 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {collapsed.milter ? (
                  <ChevronRight className="h-4 w-4 text-text-secondary" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-accent-primary" />
                )}
                Milter Server
              </span>
            </button>
            {!collapsed.milter && (
              <div className="p-4 space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:items-center">
                  <label
                    htmlFor="milter-port-input"
                    className="text-text-secondary font-medium"
                  >
                    Milter server bind port:
                  </label>
                  <div className="sm:col-span-2">
                    <input
                      id="milter-port-input"
                      type="number"
                      value={settings.milter_bind_port}
                      onChange={(e) =>
                        updateSetting(
                          "milter_bind_port",
                          parseInt(e.target.value, 10) || 7026,
                        )
                      }
                      className="w-48 rounded-md border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-mono outline-none focus:border-accent-primary"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:items-center">
                  <span className="text-text-secondary font-medium">
                    Enable milter server:
                  </span>
                  <div className="sm:col-span-2 flex items-center">
                    <input
                      id="enable-milter-checkbox"
                      type="checkbox"
                      checked={settings.milter_enabled}
                      onChange={(e) =>
                        updateSetting("milter_enabled", e.target.checked)
                      }
                      className="h-4 w-4 rounded border-border-subtle text-accent-primary focus:ring-accent-primary cursor-pointer"
                    />
                    <label
                      htmlFor="enable-milter-checkbox"
                      className="ml-2 text-text-primary cursor-pointer"
                    >
                      Active
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Section 2: Messages */}
        {isTabVisible(activeTab, "messages") && (
          <div className="rounded-xl border border-border-subtle bg-bg-surface overflow-hidden">
            <button
              type="button"
              onClick={() => toggleCollapse("messages")}
              className="w-full flex items-center justify-between p-3.5 bg-bg-elevated/40 text-left border-b border-border-subtle font-medium text-xs text-text-primary hover:bg-bg-elevated/70 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {collapsed.messages ? (
                  <ChevronRight className="h-4 w-4 text-text-secondary" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-accent-primary" />
                )}
                Messages
              </span>
            </button>
            {!collapsed.messages && (
              <div className="p-4 space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:items-center">
                  <label
                    htmlFor="max-msg-size-input"
                    className="text-text-secondary font-medium"
                  >
                    Maximum message size (KB):*
                  </label>
                  <div className="sm:col-span-2">
                    <input
                      id="max-msg-size-input"
                      type="number"
                      required
                      value={settings.max_message_size_kb}
                      onChange={(e) =>
                        updateSetting(
                          "max_message_size_kb",
                          parseInt(e.target.value, 10) || 51200,
                        )
                      }
                      className="w-48 rounded-md border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-mono outline-none focus:border-accent-primary"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:items-center">
                  <span className="text-text-secondary font-medium">
                    Add X-Originating-IP to messages:
                  </span>
                  <div className="sm:col-span-2 flex items-center">
                    <input
                      id="x-orig-ip-checkbox"
                      type="checkbox"
                      checked={settings.add_x_originating_ip}
                      onChange={(e) =>
                        updateSetting("add_x_originating_ip", e.target.checked)
                      }
                      className="h-4 w-4 rounded border-border-subtle text-accent-primary focus:ring-accent-primary cursor-pointer"
                    />
                    <label
                      htmlFor="x-orig-ip-checkbox"
                      className="ml-2 text-text-primary cursor-pointer"
                    >
                      Enabled
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Section 3: Policy Service Checks */}
        {isTabVisible(activeTab, "policy") && (
          <div className="rounded-xl border border-border-subtle bg-bg-surface overflow-hidden">
            <button
              type="button"
              onClick={() => toggleCollapse("policy")}
              className="w-full flex items-center justify-between p-3.5 bg-bg-elevated/40 text-left border-b border-border-subtle font-medium text-xs text-text-primary hover:bg-bg-elevated/70 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {collapsed.policy ? (
                  <ChevronRight className="h-4 w-4 text-text-secondary" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-accent-primary" />
                )}
                Policy Service Checks
              </span>
            </button>
            {!collapsed.policy && (
              <div className="p-4 space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:items-center">
                  <label
                    htmlFor="policy-svc-input"
                    className="text-text-secondary font-medium"
                  >
                    Policy Service:
                  </label>
                  <div className="sm:col-span-2 flex items-center gap-2">
                    <input
                      id="policy-svc-input"
                      type="text"
                      value={newPolicyURL}
                      onChange={(e) => setNewPolicyURL(e.target.value)}
                      placeholder="inet:127.0.0.1:10031"
                      className="w-64 rounded-md border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-mono outline-none focus:border-accent-primary"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        addItemToList("policy_service_urls", newPolicyURL, () =>
                          setNewPolicyURL(""),
                        )
                      }
                      className="rounded-md border border-border-subtle bg-bg-elevated px-3 py-1 font-medium text-xs hover:bg-bg-surface cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {settings.policy_service_urls.length > 0 && (
                  <div className="space-y-1.5 pl-0 sm:pl-[33.33%]">
                    {settings.policy_service_urls.map((url, idx) => (
                      <div
                        key={url}
                        className="flex items-center justify-between w-64 rounded-md border border-border-subtle bg-bg-elevated/30 px-2 py-1 text-xs font-mono"
                      >
                        <span className="truncate">{url}</span>
                        <button
                          type="button"
                          onClick={() =>
                            removeItemFromList("policy_service_urls", idx)
                          }
                          className="ml-2 rounded border border-border-subtle px-1.5 py-0.5 text-[11px] text-text-secondary hover:text-status-danger cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Section 4: Protocol Checks */}
        {isTabVisible(activeTab, "protocol") && (
          <div className="rounded-xl border border-border-subtle bg-bg-surface overflow-hidden">
            <button
              type="button"
              onClick={() => toggleCollapse("protocol")}
              className="w-full flex items-center justify-between p-3.5 bg-bg-elevated/40 text-left border-b border-border-subtle font-medium text-xs text-text-primary hover:bg-bg-elevated/70 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {collapsed.protocol ? (
                  <ChevronRight className="h-4 w-4 text-text-secondary" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-accent-primary" />
                )}
                Protocol checks
              </span>
            </button>
            {!collapsed.protocol && (
              <div className="p-4 space-y-3.5 text-xs">
                <div className="flex items-start gap-2.5">
                  <input
                    id="reject-invalid-helo"
                    type="checkbox"
                    checked={settings.reject_invalid_helo_hostname}
                    onChange={(e) =>
                      updateSetting(
                        "reject_invalid_helo_hostname",
                        e.target.checked,
                      )
                    }
                    className="mt-0.5 h-4 w-4 rounded border-border-subtle text-accent-primary focus:ring-accent-primary cursor-pointer"
                  />
                  <div>
                    <label
                      htmlFor="reject-invalid-helo"
                      className="font-medium text-text-primary cursor-pointer"
                    >
                      Hostname in greeting violates RFC
                    </label>
                    <p className="font-mono text-[11px] text-text-secondary">
                      (reject_invalid_helo_hostname)
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <input
                    id="reject-non-fqdn-helo"
                    type="checkbox"
                    checked={settings.reject_non_fqdn_helo_hostname}
                    onChange={(e) =>
                      updateSetting(
                        "reject_non_fqdn_helo_hostname",
                        e.target.checked,
                      )
                    }
                    className="mt-0.5 h-4 w-4 rounded border-border-subtle text-accent-primary focus:ring-accent-primary cursor-pointer"
                  />
                  <div>
                    <label
                      htmlFor="reject-non-fqdn-helo"
                      className="font-medium text-text-primary cursor-pointer"
                    >
                      Client must greet with a fully qualified hostname
                    </label>
                    <p className="font-mono text-[11px] text-text-secondary">
                      (reject_non_fqdn_helo_hostname)
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <input
                    id="reject-non-fqdn-sender"
                    type="checkbox"
                    checked={settings.reject_non_fqdn_sender}
                    onChange={(e) =>
                      updateSetting("reject_non_fqdn_sender", e.target.checked)
                    }
                    className="mt-0.5 h-4 w-4 rounded border-border-subtle text-accent-primary focus:ring-accent-primary cursor-pointer"
                  />
                  <div>
                    <label
                      htmlFor="reject-non-fqdn-sender"
                      className="font-medium text-text-primary cursor-pointer"
                    >
                      Sender address must be fully qualified
                    </label>
                    <p className="font-mono text-[11px] text-text-secondary">
                      (reject_non_fqdn_sender)
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Section 5: DNS Checks */}
        {isTabVisible(activeTab, "dns") && (
          <div className="rounded-xl border border-border-subtle bg-bg-surface overflow-hidden">
            <button
              type="button"
              onClick={() => toggleCollapse("dns")}
              className="w-full flex items-center justify-between p-3.5 bg-bg-elevated/40 text-left border-b border-border-subtle font-medium text-xs text-text-primary hover:bg-bg-elevated/70 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {collapsed.dns ? (
                  <ChevronRight className="h-4 w-4 text-text-secondary" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-accent-primary" />
                )}
                DNS checks
              </span>
            </button>
            {!collapsed.dns && (
              <div className="p-4 space-y-4 text-xs">
                {/* Checkboxes */}
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5">
                    <input
                      id="reject-unknown-client-ip"
                      type="checkbox"
                      checked={settings.reject_unknown_client_hostname}
                      onChange={(e) =>
                        updateSetting(
                          "reject_unknown_client_hostname",
                          e.target.checked,
                        )
                      }
                      className="mt-0.5 h-4 w-4 rounded border-border-subtle text-accent-primary focus:ring-accent-primary cursor-pointer"
                    />
                    <div>
                      <label
                        htmlFor="reject-unknown-client-ip"
                        className="font-medium text-text-primary cursor-pointer"
                      >
                        Client's IP address
                      </label>
                      <p className="font-mono text-[11px] text-text-secondary">
                        (reject_unknown_client_hostname)
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <input
                      id="reject-unknown-rev-client"
                      type="checkbox"
                      checked={settings.reject_unknown_reverse_client_hostname}
                      onChange={(e) =>
                        updateSetting(
                          "reject_unknown_reverse_client_hostname",
                          e.target.checked,
                        )
                      }
                      className="mt-0.5 h-4 w-4 rounded border-border-subtle text-accent-primary focus:ring-accent-primary cursor-pointer"
                    />
                    <div>
                      <label
                        htmlFor="reject-unknown-rev-client"
                        className="font-medium text-text-primary cursor-pointer"
                      >
                        Hostname in greeting
                      </label>
                      <p className="font-mono text-[11px] text-text-secondary">
                        (reject_unknown_reverse_client_hostname)
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <input
                      id="reject-unknown-sender-dom"
                      type="checkbox"
                      checked={settings.reject_unknown_sender_domain}
                      onChange={(e) =>
                        updateSetting(
                          "reject_unknown_sender_domain",
                          e.target.checked,
                        )
                      }
                      className="mt-0.5 h-4 w-4 rounded border-border-subtle text-accent-primary focus:ring-accent-primary cursor-pointer"
                    />
                    <div>
                      <label
                        htmlFor="reject-unknown-sender-dom"
                        className="font-medium text-text-primary cursor-pointer"
                      >
                        Sender's domain
                      </label>
                      <p className="font-mono text-[11px] text-text-secondary">
                        (reject_unknown_sender_domain)
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <input
                      id="reject-unknown-helo"
                      type="checkbox"
                      checked={settings.reject_unknown_helo_hostname}
                      onChange={(e) =>
                        updateSetting(
                          "reject_unknown_helo_hostname",
                          e.target.checked,
                        )
                      }
                      className="mt-0.5 h-4 w-4 rounded border-border-subtle text-accent-primary focus:ring-accent-primary cursor-pointer"
                    />
                    <div>
                      <label
                        htmlFor="reject-unknown-helo"
                        className="font-medium text-text-primary cursor-pointer"
                      >
                        Client must greet with a resolving hostname
                      </label>
                      <p className="font-mono text-[11px] text-text-secondary">
                        (reject_unknown_helo_hostname)
                      </p>
                    </div>
                  </div>
                </div>

                <div className="border-t border-border-subtle pt-4 space-y-4">
                  {/* List of Client RBLs */}
                  <div>
                    <span className="block font-medium text-text-secondary mb-2">
                      List of Client RBLs:
                    </span>
                    <div className="space-y-1.5 mb-2">
                      {settings.client_rbls.map((rbl, idx) => (
                        <div
                          key={rbl}
                          className="flex items-center justify-between w-full max-w-md rounded border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-mono"
                        >
                          <span className="truncate">{rbl}</span>
                          <button
                            type="button"
                            onClick={() =>
                              removeItemFromList("client_rbls", idx)
                            }
                            className="rounded border border-border-subtle px-2 py-0.5 text-[11px] text-text-secondary hover:text-status-danger cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 max-w-md">
                      <input
                        type="text"
                        value={newClientRBL}
                        onChange={(e) => setNewClientRBL(e.target.value)}
                        placeholder="new-rbl.example.org"
                        aria-label="New Client RBL"
                        className="flex-1 rounded-md border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-mono outline-none focus:border-accent-primary"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          addItemToList("client_rbls", newClientRBL, () =>
                            setNewClientRBL(""),
                          )
                        }
                        className="rounded-md border border-border-subtle bg-bg-elevated px-3 py-1 font-medium text-xs hover:bg-bg-surface cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>

                  {/* List of Client RHSBLs */}
                  <div>
                    <span className="block font-medium text-text-secondary mb-2">
                      List of Client RHSBLs:
                    </span>
                    <div className="space-y-1.5 mb-2">
                      {settings.client_rhsbls.map((rhsbl, idx) => (
                        <div
                          key={rhsbl}
                          className="flex items-center justify-between w-full max-w-md rounded border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-mono"
                        >
                          <span className="truncate">{rhsbl}</span>
                          <button
                            type="button"
                            onClick={() =>
                              removeItemFromList("client_rhsbls", idx)
                            }
                            className="rounded border border-border-subtle px-2 py-0.5 text-[11px] text-text-secondary hover:text-status-danger cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 max-w-md">
                      <input
                        type="text"
                        value={newClientRHSBL}
                        onChange={(e) => setNewClientRHSBL(e.target.value)}
                        placeholder="new-rhsbl.example.org"
                        aria-label="New Client RHSBL"
                        className="flex-1 rounded-md border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-mono outline-none focus:border-accent-primary"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          addItemToList("client_rhsbls", newClientRHSBL, () =>
                            setNewClientRHSBL(""),
                          )
                        }
                        className="rounded-md border border-border-subtle bg-bg-elevated px-3 py-1 font-medium text-xs hover:bg-bg-surface cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>

                  {/* List of Reverse Client RHSBLs */}
                  <div>
                    <span className="block font-medium text-text-secondary mb-2">
                      List of Reverse Client RHSBLs:
                    </span>
                    <div className="space-y-1.5 mb-2">
                      {settings.reverse_client_rhsbls.map((rrhsbl, idx) => (
                        <div
                          key={rrhsbl}
                          className="flex items-center justify-between w-full max-w-md rounded border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-mono"
                        >
                          <span className="truncate">{rrhsbl}</span>
                          <button
                            type="button"
                            onClick={() =>
                              removeItemFromList("reverse_client_rhsbls", idx)
                            }
                            className="rounded border border-border-subtle px-2 py-0.5 text-[11px] text-text-secondary hover:text-status-danger cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 max-w-md">
                      <input
                        type="text"
                        value={newRevClientRHSBL}
                        onChange={(e) => setNewRevClientRHSBL(e.target.value)}
                        placeholder="new-reverse-rhsbl.example.org"
                        aria-label="New Reverse Client RHSBL"
                        className="flex-1 rounded-md border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-mono outline-none focus:border-accent-primary"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          addItemToList(
                            "reverse_client_rhsbls",
                            newRevClientRHSBL,
                            () => setNewRevClientRHSBL(""),
                          )
                        }
                        className="rounded-md border border-border-subtle bg-bg-elevated px-3 py-1 font-medium text-xs hover:bg-bg-surface cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>

                  {/* List of Sender RHSBLs */}
                  <div>
                    <span className="block font-medium text-text-secondary mb-2">
                      List of Sender RHSBLs:
                    </span>
                    <div className="space-y-1.5 mb-2">
                      {settings.sender_rhsbls.map((srhsbl, idx) => (
                        <div
                          key={srhsbl}
                          className="flex items-center justify-between w-full max-w-md rounded border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-mono"
                        >
                          <span className="truncate">{srhsbl}</span>
                          <button
                            type="button"
                            onClick={() =>
                              removeItemFromList("sender_rhsbls", idx)
                            }
                            className="rounded border border-border-subtle px-2 py-0.5 text-[11px] text-text-secondary hover:text-status-danger cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 max-w-md">
                      <input
                        type="text"
                        value={newSenderRHSBL}
                        onChange={(e) => setNewSenderRHSBL(e.target.value)}
                        placeholder="new-sender-rhsbl.example.org"
                        aria-label="New Sender RHSBL"
                        className="flex-1 rounded-md border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-mono outline-none focus:border-accent-primary"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          addItemToList("sender_rhsbls", newSenderRHSBL, () =>
                            setNewSenderRHSBL(""),
                          )
                        }
                        className="rounded-md border border-border-subtle bg-bg-elevated px-3 py-1 font-medium text-xs hover:bg-bg-surface cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Save Bar */}
      <div className="flex items-center justify-between border-t border-border-subtle pt-4">
        <p className="text-xs text-text-secondary">
          {isDirty
            ? "Unsaved modifications. Click 'Save Changes' to apply to Postfix."
            : "All Postfix MTA parameters are synchronized with host daemon."}
        </p>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white transition-colors cursor-pointer ${
            isDirty
              ? "bg-accent-primary hover:bg-accent-primary/90"
              : "bg-accent-primary/70 hover:bg-accent-primary"
          }`}
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "Synchronizing..." : "Save Changes"}
        </button>
      </div>
    </div>
  );
};

export default MtaConfigPage;

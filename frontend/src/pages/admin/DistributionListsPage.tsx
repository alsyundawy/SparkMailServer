/*
 * DistributionListsPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  FolderKanban,
  Mail,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { DistributionListItem } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

interface DLMember {
  id: string;
  member_email: string;
  member_role: string;
}

const DL_API_PATH = "/api/v1/admin/distribution-lists";

const getRoleBadgeTone = (role: string): "info" | "warn" | "ok" => {
  if (role === "owner") return "info";
  if (role === "moderator") return "warn";
  return "ok";
};

const INITIAL_LISTS: DistributionListItem[] = [
  {
    id: "dl-1",
    domain_id: "dom-1",
    address: "engineering@sparkmail.example.com",
    display_name: "Engineering Team",
    dl_type: "static",
    moderation_mode: "open",
    members_count: 14,
    active: true,
    description: "All core developers, QA, and DevOps engineers",
    reply_to_mode: "list",
    reply_to_address: "",
    hide_from_gal: false,
    allow_external_senders: true,
    max_msg_kb: 25600,
  },
  {
    id: "dl-2",
    domain_id: "dom-1",
    address: "all-staff@sparkmail.example.com",
    display_name: "All Active Employees (Dynamic)",
    dl_type: "dynamic",
    moderation_mode: "moderated",
    members_count: 120,
    active: true,
    description: "Company-wide announcements with moderation requirement",
    reply_to_mode: "sender",
    reply_to_address: "",
    hide_from_gal: false,
    allow_external_senders: false,
    max_msg_kb: 10240,
  },
];

interface DLModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly editingDL: DistributionListItem | null;
  readonly domains: Array<{ id: string; domain_name: string }>;
  readonly apiEnabled: boolean;
  readonly onSavedApi: () => void;
  readonly onSavedLocal: (item: DistributionListItem) => void;
  readonly onError: (msg: string) => void;
  readonly onNotice: (msg: string) => void;
}

const DistributionListEditModal: React.FC<DLModalProps> = ({
  isOpen,
  onClose,
  editingDL,
  domains,
  apiEnabled,
  onSavedApi,
  onSavedLocal,
  onError,
  onNotice,
}) => {
  const [activeTab, setActiveTab] = useState<
    "properties" | "members" | "moderation" | "dynamic"
  >("properties");

  const [formDomainID, setFormDomainID] = useState(
    editingDL?.domain_id || (domains.length > 0 ? domains[0].id : "dom-1"),
  );
  const [formAddress, setFormAddress] = useState(editingDL?.address || "");
  const [formDisplayName, setFormDisplayName] = useState(
    editingDL?.display_name || "",
  );
  const [formDescription, setFormDescription] = useState(
    editingDL?.description ?? "",
  );
  const [formDLType, setFormDLType] = useState<"static" | "dynamic">(
    editingDL?.dl_type || "static",
  );
  const [formModerationMode, setFormModerationMode] = useState<
    DistributionListItem["moderation_mode"]
  >(editingDL?.moderation_mode || "open");
  const [formReplyToMode, setFormReplyToMode] = useState(
    editingDL?.reply_to_mode ?? "list",
  );
  const [formReplyToAddress, setFormReplyToAddress] = useState(
    editingDL?.reply_to_address ?? "",
  );
  const [formHideFromGAL, setFormHideFromGAL] = useState(
    Boolean(editingDL?.hide_from_gal),
  );
  const [formAllowExternal, setFormAllowExternal] = useState(
    editingDL?.allow_external_senders !== false,
  );
  const [formMaxMsgKB, setFormMaxMsgKB] = useState(
    editingDL?.max_msg_kb ?? 25600,
  );
  const [formActive, setFormActive] = useState(editingDL?.active ?? true);

  // Members
  const [members, setMembers] = useState<DLMember[]>([]);
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [newMemberRole, setNewMemberRole] = useState("member");
  const [memberCSV, setMemberCSV] = useState("");
  const [showCSVPanel, setShowCSVPanel] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");

  const refreshMembers = useCallback(
    async (dlID: string) => {
      if (!apiEnabled) return;
      try {
        const res = await apiFetch<{ members?: DLMember[] }>(
          `${DL_API_PATH}/${dlID}/members`,
        );
        if (Array.isArray(res.members)) {
          setMembers(res.members);
        }
      } catch {
        setMembers([
          {
            id: "m-1",
            member_email: "alice@sparkmail.example.com",
            member_role: "owner",
          },
          {
            id: "m-2",
            member_email: "bob@sparkmail.example.com",
            member_role: "member",
          },
        ]);
      }
    },
    [apiEnabled],
  );

  useEffect(() => {
    if (!editingDL || !apiEnabled) return undefined;
    let active = true;
    apiFetch<{ members?: DLMember[] }>(`${DL_API_PATH}/${editingDL.id}/members`)
      .then((res) => {
        if (active && Array.isArray(res.members)) {
          setMembers(res.members);
        }
      })
      .catch(() => {
        if (active) {
          setMembers([
            {
              id: "m-1",
              member_email: "alice@sparkmail.example.com",
              member_role: "owner",
            },
            {
              id: "m-2",
              member_email: "bob@sparkmail.example.com",
              member_role: "member",
            },
          ]);
        }
      });
    return () => {
      active = false;
    };
  }, [editingDL, apiEnabled]);

  if (!isOpen) return null;

  const saveApiDL = async (payload: Record<string, unknown>) => {
    try {
      const url = editingDL ? `${DL_API_PATH}/${editingDL.id}` : DL_API_PATH;
      const method = editingDL ? "PUT" : "POST";
      await apiFetch(url, { method, body: JSON.stringify(payload) });
      onNotice(
        editingDL ? "Distribution list updated" : "Distribution list created",
      );
      onClose();
      onSavedApi();
    } catch (err) {
      onError(err instanceof APIError ? err.message : "Failed to save DL");
    }
  };

  const handleSaveDL = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!formAddress.trim()) {
      onError("List address is required");
      return;
    }

    const payload = {
      domain_id: formDomainID,
      address: formAddress.trim(),
      display_name: formDisplayName.trim(),
      description: formDescription.trim(),
      dl_type: formDLType,
      moderation_mode: formModerationMode,
      reply_to_mode: formReplyToMode,
      reply_to_address: formReplyToAddress.trim(),
      hide_from_gal: formHideFromGAL,
      allow_external_senders: formAllowExternal,
      max_msg_kb: Number(formMaxMsgKB),
      active: formActive,
    };

    if (!apiEnabled) {
      const updated: DistributionListItem = {
        id: editingDL ? editingDL.id : `dl-${Date.now()}`,
        members_count: editingDL ? editingDL.members_count : 0,
        ...payload,
      };
      onSavedLocal(updated);
      onClose();
      onNotice("Distribution list saved (preview mode)");
      return;
    }

    saveApiDL(payload).catch(() => undefined);
  };

  const addMemberRemote = async (dlId: string, email: string, role: string) => {
    try {
      await apiFetch(`${DL_API_PATH}/${dlId}/members`, {
        method: "POST",
        body: JSON.stringify({
          member_email: email,
          member_role: role,
        }),
      });
      setNewMemberEmail("");
      refreshMembers(dlId).catch(() => undefined);
      onSavedApi();
    } catch (err) {
      onError(err instanceof APIError ? err.message : "Failed to add member");
    }
  };

  const handleAddMember = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newMemberEmail.trim() || !editingDL) return;
    if (apiEnabled) {
      addMemberRemote(editingDL.id, newMemberEmail.trim(), newMemberRole).catch(
        () => undefined,
      );
    } else {
      setMembers((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          member_email: newMemberEmail.trim(),
          member_role: newMemberRole,
        },
      ]);
      setNewMemberEmail("");
    }
  };

  const handleRemoveMember = async (mid: string) => {
    if (!editingDL) return;
    if (apiEnabled) {
      try {
        await apiFetch(`${DL_API_PATH}/${editingDL.id}/members/${mid}`, {
          method: "DELETE",
        });
        void refreshMembers(editingDL.id);
        onSavedApi();
      } catch (err) {
        onError(
          err instanceof APIError ? err.message : "Failed to remove member",
        );
      }
    } else {
      setMembers((prev) => prev.filter((m) => m.id !== mid));
    }
  };

  const handleImportMembersCSV = async () => {
    if (!editingDL || !memberCSV.trim()) return;
    if (apiEnabled) {
      try {
        const res = await apiFetch<{ ok: boolean; imported: number }>(
          `${DL_API_PATH}/${editingDL.id}/import-csv`,
          {
            method: "POST",
            body: JSON.stringify({ csv_text: memberCSV }),
          },
        );
        onNotice(`Imported ${res.imported} members`);
        setShowCSVPanel(false);
        void refreshMembers(editingDL.id);
        onSavedApi();
      } catch (err) {
        onError(err instanceof APIError ? err.message : "Failed to import CSV");
      }
    } else {
      setShowCSVPanel(false);
      onNotice("Members imported (preview mode)");
    }
  };

  const filteredMembers = members.filter((m) =>
    m.member_email.toLowerCase().includes(memberSearch.toLowerCase()),
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-xl border border-border-subtle bg-bg-surface p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-border-subtle pb-3">
          <div>
            <h3 className="text-sm font-semibold text-text-primary">
              {editingDL
                ? `Edit List: ${editingDL.address}`
                : "Create Distribution List"}
            </h3>
            <p className="text-[11px] text-text-secondary">
              Configure group parameters, membership, and moderation
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-text-secondary hover:text-text-primary cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab navigation */}
        <div className="flex border-b border-border-subtle overflow-x-auto gap-1">
          {[
            { id: "properties", label: "Properties", icon: FolderKanban },
            { id: "members", label: "Members", icon: Users },
            {
              id: "moderation",
              label: "Moderation & Reply-To",
              icon: ShieldCheck,
            },
            { id: "dynamic", label: "Dynamic Filter", icon: Mail },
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
                      "properties" | "members" | "moderation" | "dynamic",
                  )
                }
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? "border-accent-primary text-accent-primary"
                    : "border-transparent text-text-secondary hover:text-text-primary"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Properties */}
        {activeTab === "properties" ? (
          <form onSubmit={handleSaveDL} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="dl-domain-select"
                  className="block text-xs font-medium text-text-secondary mb-1"
                >
                  Domain *
                </label>
                <select
                  id="dl-domain-select"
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
              <div>
                <label
                  htmlFor="dl-address-input"
                  className="block text-xs font-medium text-text-secondary mb-1"
                >
                  List Address *
                </label>
                <input
                  id="dl-address-input"
                  type="email"
                  required
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="team@domain.com"
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono outline-none focus:border-accent-primary"
                />
              </div>
              <div>
                <label
                  htmlFor="dl-display-name-input"
                  className="block text-xs font-medium text-text-secondary mb-1"
                >
                  Display Name *
                </label>
                <input
                  id="dl-display-name-input"
                  type="text"
                  required
                  value={formDisplayName}
                  onChange={(e) => setFormDisplayName(e.target.value)}
                  placeholder="Core Engineering Team"
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="dl-desc-input"
                className="block text-xs font-medium text-text-secondary mb-1"
              >
                Description
              </label>
              <textarea
                id="dl-desc-input"
                rows={2}
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Team mailing list scope"
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="dl-type-select"
                  className="block text-xs font-medium text-text-secondary mb-1"
                >
                  List Type
                </label>
                <select
                  id="dl-type-select"
                  value={formDLType}
                  onChange={(e) =>
                    setFormDLType(e.target.value as "static" | "dynamic")
                  }
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
                >
                  <option value="static">Static (Explicit Members)</option>
                  <option value="dynamic">
                    Dynamic (LDAP / Attribute Query)
                  </option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="dl-max-msg-kb"
                  className="block text-xs font-medium text-text-secondary mb-1"
                >
                  Max Message Size (KB)
                </label>
                <input
                  id="dl-max-msg-kb"
                  type="number"
                  min="0"
                  value={formMaxMsgKB}
                  onChange={(e) => setFormMaxMsgKB(Number(e.target.value))}
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary">
                <input
                  type="checkbox"
                  checked={formHideFromGAL}
                  onChange={(e) => setFormHideFromGAL(e.target.checked)}
                  className="rounded border-border-subtle text-accent-primary"
                />
                Hide from Global Address List (GAL)
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary">
                <input
                  type="checkbox"
                  checked={formAllowExternal}
                  onChange={(e) => setFormAllowExternal(e.target.checked)}
                  className="rounded border-border-subtle text-accent-primary"
                />
                Allow External Senders
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="rounded border-border-subtle text-accent-primary"
                />
                Active
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-border-subtle">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-border-subtle px-3.5 py-1.5 text-xs text-text-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-accent-primary px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-primary/90 cursor-pointer"
              >
                Save Properties
              </button>
            </div>
          </form>
        ) : null}

        {/* Tab 2: Members */}
        {activeTab === "members" ? (
          <div className="space-y-3.5">
            {editingDL ? (
              <>
                <form
                  onSubmit={handleAddMember}
                  className="flex gap-2 items-center"
                >
                  <input
                    type="email"
                    required
                    value={newMemberEmail}
                    onChange={(e) => setNewMemberEmail(e.target.value)}
                    placeholder="user@domain.com"
                    className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono outline-none focus:border-accent-primary"
                  />
                  <select
                    value={newMemberRole}
                    onChange={(e) => setNewMemberRole(e.target.value)}
                    className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-xs text-text-primary"
                  >
                    <option value="member">Member</option>
                    <option value="owner">Owner</option>
                    <option value="moderator">Moderator</option>
                  </select>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </form>

                <div className="flex justify-between items-center gap-2">
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Filter members..."
                    className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 text-xs text-text-primary w-48"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCSVPanel(!showCSVPanel)}
                    className="inline-flex items-center gap-1 text-xs text-accent-primary hover:underline cursor-pointer"
                  >
                    <Upload className="h-3 w-3" />
                    Bulk CSV Import
                  </button>
                </div>

                {showCSVPanel ? (
                  <div className="rounded-lg border border-border-subtle bg-bg-elevated p-3 space-y-2">
                    <textarea
                      rows={3}
                      value={memberCSV}
                      onChange={(e) => setMemberCSV(e.target.value)}
                      placeholder="user1@domain.com,member\nuser2@domain.com,owner"
                      className="w-full rounded-md border border-border-subtle bg-bg-surface p-2 text-xs font-mono text-text-primary"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCSVPanel(false)}
                        className="rounded px-2.5 py-1 text-xs text-text-secondary cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleImportMembersCSV()}
                        className="rounded bg-accent-primary px-3 py-1 text-xs font-medium text-white cursor-pointer"
                      >
                        Import
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="rounded-lg border border-border-subtle divide-y divide-border-subtle max-h-56 overflow-y-auto">
                  {filteredMembers.length === 0 ? (
                    <div className="p-3 text-center text-xs text-text-secondary">
                      No members in this list yet.
                    </div>
                  ) : (
                    filteredMembers.map((m) => (
                      <div
                        key={m.id}
                        className="flex justify-between items-center px-3 py-1.5 text-xs"
                      >
                        <span className="font-mono text-text-primary">
                          {m.member_email}
                        </span>
                        <div className="flex items-center gap-2">
                          <StatusBadge
                            label={m.member_role}
                            tone={getRoleBadgeTone(m.member_role)}
                          />
                          <button
                            type="button"
                            onClick={() => void handleRemoveMember(m.id)}
                            className="text-status-danger hover:bg-status-danger/10 p-1 rounded cursor-pointer"
                            title="Remove member"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-text-secondary">
                Save the distribution list first to manage its members.
              </p>
            )}
          </div>
        ) : null}

        {/* Tab 3: Moderation & Reply-To */}
        {activeTab === "moderation" ? (
          <form onSubmit={handleSaveDL} className="space-y-3.5">
            <div>
              <label
                htmlFor="dl-mod-mode-select"
                className="block text-xs font-medium text-text-secondary mb-1"
              >
                Moderation Mode
              </label>
              <select
                id="dl-mod-mode-select"
                value={formModerationMode}
                onChange={(e) =>
                  setFormModerationMode(
                    e.target.value as DistributionListItem["moderation_mode"],
                  )
                }
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
              >
                <option value="none">None (Open to All Allowed Senders)</option>
                <option value="open">Open</option>
                <option value="members_only">
                  Members Only (External Senders Rejected)
                </option>
                <option value="moderated">
                  Moderated (Held for Approval by Moderators/Owners)
                </option>
                <option value="moderator_only">Moderators & Owners Only</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="dl-reply-to-mode"
                  className="block text-xs font-medium text-text-secondary mb-1"
                >
                  Reply-To Header Mode
                </label>
                <select
                  id="dl-reply-to-mode"
                  value={formReplyToMode}
                  onChange={(e) => setFormReplyToMode(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
                >
                  <option value="list">Reply to List Address</option>
                  <option value="sender">Reply to Original Sender</option>
                  <option value="custom">Reply to Custom Address</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="dl-reply-to-addr"
                  className="block text-xs font-medium text-text-secondary mb-1"
                >
                  Custom Reply-To Address
                </label>
                <input
                  id="dl-reply-to-addr"
                  type="email"
                  disabled={formReplyToMode !== "custom"}
                  value={formReplyToAddress}
                  onChange={(e) => setFormReplyToAddress(e.target.value)}
                  placeholder="support-leads@domain.com"
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary font-mono disabled:opacity-40"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-border-subtle">
              <button
                type="submit"
                className="rounded-lg bg-accent-primary px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-primary/90 cursor-pointer"
              >
                Save Settings
              </button>
            </div>
          </form>
        ) : null}

        {/* Tab 4: Dynamic Filter */}
        {activeTab === "dynamic" ? (
          <div className="space-y-3">
            <p className="text-xs text-text-secondary">
              Dynamic distribution lists evaluate memberships in real-time based
              on active domain accounts, department tags, and status.
            </p>
            <div className="rounded-lg border border-border-subtle bg-bg-elevated p-3 text-xs font-mono text-text-secondary space-y-1">
              <div>Filter Type: Domain Active Accounts</div>
              <div>Domain: {formDomainID}</div>
              <div>
                Exclusions: Room/Equipment Resources, Suspended Accounts
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

interface DistributionListsPageProps {
  readonly apiEnabled?: boolean;
}

export const DistributionListsPage: React.FC<DistributionListsPageProps> = ({
  apiEnabled = false,
}) => {
  const [lists, setLists] = useState<DistributionListItem[]>(INITIAL_LISTS);
  const [domains, setDomains] = useState<
    Array<{ id: string; domain_name: string }>
  >([{ id: "dom-1", domain_name: "sparkmail.example.com" }]);
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDL, setEditingDL] = useState<DistributionListItem | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLists = useCallback(async () => {
    if (!apiEnabled) return;
    try {
      const res = await apiFetch<{ lists?: DistributionListItem[] }>(
        DL_API_PATH,
      );
      if (Array.isArray(res.lists)) {
        setLists(res.lists);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof APIError
          ? err.message
          : "Failed to load distribution lists",
      );
    }
  }, [apiEnabled]);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void Promise.all([
      apiFetch<{ domains?: Array<{ id: string; domain_name: string }> }>(
        "/api/v1/admin/mail-domains",
      ),
      apiFetch<{ lists?: DistributionListItem[] }>(DL_API_PATH),
    ])
      .then(([domRes, dlRes]) => {
        if (!active) return;
        if (Array.isArray(domRes.domains) && domRes.domains.length > 0) {
          setDomains(domRes.domains);
        }
        if (Array.isArray(dlRes.lists)) {
          setLists(dlRes.lists);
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
  }, [apiEnabled]);

  const openCreateModal = () => {
    setEditingDL(null);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openEditModal = (dl: DistributionListItem) => {
    setEditingDL(dl);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleDeleteDL = async (id: string, addr: string) => {
    if (!window.confirm(`Delete distribution list ${addr}?`)) return;
    if (apiEnabled) {
      try {
        await apiFetch(`${DL_API_PATH}/${id}`, {
          method: "DELETE",
        });
        setNotice(`Distribution list ${addr} deleted`);
        void loadLists();
      } catch (err) {
        setErrorMsg(
          err instanceof APIError ? err.message : "Failed to delete list",
        );
      }
    } else {
      setLists((prev) => prev.filter((l) => l.id !== id));
      setNotice(`Distribution list ${addr} deleted (preview mode)`);
    }
  };

  const onSavedLocal = (updated: DistributionListItem) => {
    setLists((prev) =>
      editingDL
        ? prev.map((l) => (l.id === editingDL.id ? updated : l))
        : [...prev, updated],
    );
  };

  const columns: DataColumn<DistributionListItem>[] = [
    {
      key: "address",
      header: "List Address",
      render: (r) => (
        <div>
          <div className="font-medium text-text-primary">{r.address}</div>
          <div className="text-[11px] text-text-secondary">
            {r.display_name}
          </div>
        </div>
      ),
    },
    {
      key: "dl_type",
      header: "Type",
      render: (r) => (
        <StatusBadge
          label={r.dl_type === "dynamic" ? "Dynamic" : "Static"}
          tone={r.dl_type === "dynamic" ? "info" : "ok"}
        />
      ),
    },
    {
      key: "moderation_mode",
      header: "Moderation",
      render: (r) => (
        <span className="capitalize text-xs text-text-secondary">
          {r.moderation_mode}
        </span>
      ),
    },
    {
      key: "members_count",
      header: "Members",
      render: (r) => (
        <span className="font-mono text-xs text-text-primary">
          {r.members_count}
        </span>
      ),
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
      key: "id",
      header: "Actions",
      align: "right",
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openEditModal(r)}
            className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center p-1.5 rounded text-text-secondary hover:text-accent-primary hover:bg-bg-elevated cursor-pointer"
            title="Edit List & Manage Members"
            aria-label="Edit List & Manage Members"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleDeleteDL(r.id, r.address)}
            className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center p-1.5 rounded text-text-secondary hover:text-status-danger hover:bg-bg-elevated cursor-pointer"
            title="Delete List"
            aria-label="Delete List"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const filteredLists = lists.filter(
    (l) =>
      l.address.toLowerCase().includes(search.toLowerCase()) ||
      l.display_name.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Distribution Lists"
        subtitle="Manage group mailing lists, dynamic filters, member rosters, and Zimbra moderation controls"
      />

      {notice ? (
        <div
          role="status"
          className="rounded-lg border border-status-ok/40 bg-status-ok/10 px-3 py-2 text-xs text-status-ok font-medium flex justify-between items-center"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-text-secondary hover:text-text-primary cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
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
            className="text-text-secondary hover:text-text-primary cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      <div className="flex justify-between items-center gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search distribution lists..."
          aria-label="Search distribution lists"
          className="rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary w-64"
        />
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-primary/90 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Distribution List
        </button>
      </div>

      <PanelCard
        title="Distribution Lists Directory"
        icon={<FolderKanban className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable
          rows={filteredLists}
          columns={columns}
          getRowId={(r) => r.id}
        />
      </PanelCard>

      <DistributionListEditModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        editingDL={editingDL}
        domains={domains}
        apiEnabled={apiEnabled}
        onSavedApi={() => void loadLists()}
        onSavedLocal={onSavedLocal}
        onError={(msg) => setErrorMsg(msg)}
        onNotice={(msg) => setNotice(msg)}
      />
    </div>
  );
};

export default DistributionListsPage;

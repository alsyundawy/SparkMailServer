import React, { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Check,
  CheckSquare,
  Download,
  FolderPlus,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Search,
  Square,
  Star,
  Tag,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { Contact, ContactGroupId } from "../types";
import {
  buildVCardContent,
  filterContacts,
  groupContactsByInitial,
  parseVCardContacts,
} from "../utils/webmailLogic";
import { useWebmail } from "../WebmailContext";
import { Avatar } from "./Avatar";
import { ContactFormModal } from "./contacts/ContactFormModal";

const CONTACT_GROUPS: Array<{ id: ContactGroupId; label: string }> = [
  { id: "all", label: "All Contacts" },
  { id: "favorites", label: "Favorites" },
  { id: "colleagues", label: "Colleagues" },
  { id: "clients", label: "Clients" },
  { id: "distribution", label: "Distribution Lists" },
];

const GROUP_COLOR_PALETTE = [
  "#2563EB",
  "#059669",
  "#D97706",
  "#DC2626",
  "#7C3AED",
];

const SIDEBAR_BTN_ACTIVE =
  "bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950/60 dark:text-blue-300";
const SIDEBAR_BTN_IDLE =
  "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70 font-medium";

function resolveContactRowClass(
  isSelected: boolean,
  isChecked: boolean,
): string {
  if (isSelected) return "bg-blue-50/90 dark:bg-blue-950/45";
  if (isChecked) return "bg-blue-50/40 dark:bg-blue-950/25";
  return "hover:bg-slate-50 dark:hover:bg-slate-900/70";
}

export function ContactsView() {
  const ctx = useWebmail();
  const { contacts, customContactGroups } = ctx.state;

  const [activeGroup, setActiveGroup] = useState<ContactGroupId>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedContactId, setSelectedContactId] = useState<string | null>(
    contacts[0]?.id ?? null,
  );
  const [checkedContactIds, setCheckedContactIds] = useState<string[]>([]);
  const [bulkTargetGroup, setBulkTargetGroup] = useState<string>(
    customContactGroups[0]?.id ?? "colleagues",
  );
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupColor, setNewGroupColor] = useState(GROUP_COLOR_PALETTE[0]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const vcfInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(
    () => filterContacts(contacts, activeGroup, searchQuery),
    [contacts, activeGroup, searchQuery],
  );
  const grouped = useMemo(() => groupContactsByInitial(filtered), [filtered]);
  const selectedContact = useMemo(
    () =>
      filtered.find((c) => c.id === selectedContactId) ?? filtered[0] ?? null,
    [filtered, selectedContactId],
  );

  const filteredIds = useMemo(() => filtered.map((c) => c.id), [filtered]);
  const validCheckedIds = useMemo(
    () => checkedContactIds.filter((id) => filteredIds.includes(id)),
    [checkedContactIds, filteredIds],
  );
  const allFilteredChecked =
    filteredIds.length > 0 && validCheckedIds.length === filteredIds.length;

  const activeGroupLabel =
    CONTACT_GROUPS.find((g) => g.id === activeGroup)?.label ??
    customContactGroups.find((cg) => cg.id === activeGroup)?.name ??
    "All Contacts";

  const handleSaveContact = (
    payload: Omit<Contact, "id"> & { id?: string },
  ) => {
    if (payload.id) {
      ctx.updateContact(payload.id, payload);
      ctx.showToast(`Updated "${payload.name}".`);
    } else {
      ctx.addContact(payload);
    }
  };

  const handleVcfChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = parseVCardContacts(await file.text());
      if (parsed.length > 0) ctx.importContacts(parsed);
    } finally {
      e.target.value = "";
    }
  };

  const handleExportVCard = () => {
    const content = buildVCardContent(filtered);
    const blob = new Blob([content], { type: "text/vcard;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sparkmail-contacts.vcf";
    a.click();
    URL.revokeObjectURL(url);
    ctx.showToast(`Exported ${filtered.length} contact(s) to .vcf.`);
  };

  const handleBulkApplyGroup = () => {
    if (validCheckedIds.length === 0) return;
    if (bulkTargetGroup.startsWith("group:")) {
      ctx.bulkAssignGroup(
        validCheckedIds,
        bulkTargetGroup as `group:${string}`,
      );
    } else {
      ctx.updateState((prev) => ({
        ...prev,
        contacts: prev.contacts.map((c) =>
          validCheckedIds.includes(c.id)
            ? { ...c, group: bulkTargetGroup as Contact["group"] }
            : c,
        ),
      }));
    }
    setCheckedContactIds([]);
  };

  const handleBulkCompose = () => {
    const recipients = contacts
      .filter((c) => validCheckedIds.includes(c.id))
      .map((c) => c.email)
      .join(", ");
    if (recipients) ctx.openCompose({ mode: "new", to: recipients });
  };

  const toggleCheckedContact = (contactId: string) => {
    setCheckedContactIds((prev) =>
      prev.includes(contactId)
        ? prev.filter((id) => id !== contactId)
        : [...prev, contactId],
    );
  };

  return (
    <div className="flex flex-1 min-h-[68vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden">
      <input
        ref={vcfInputRef}
        type="file"
        accept=".vcf,text/vcard"
        onChange={(e) => void handleVcfChange(e)}
        className="hidden"
        data-testid="vcard-file-input"
      />

      <aside className="hidden lg:flex lg:w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-5 overflow-y-auto">
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setEditingContact(null);
              setModalOpen(true);
            }}
            className="w-full min-h-10.5 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl flex items-center justify-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>New Contact</span>
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => vcfInputRef.current?.click()}
              data-testid="import-vcard-btn"
              className="min-h-9 px-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-center gap-1"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import .vcf</span>
            </button>
            <button
              type="button"
              onClick={handleExportVCard}
              data-testid="export-vcard-btn"
              className="min-h-9 px-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .vcf</span>
            </button>
          </div>
        </div>

        <nav className="space-y-1" aria-label="Contact Categories">
          {CONTACT_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              data-testid={`contact-group-filter-${g.id}`}
              onClick={() => setActiveGroup(g.id)}
              className={`w-full min-h-9.5 px-3 py-1.5 rounded-xl flex items-center justify-between text-sm ${
                activeGroup === g.id ? SIDEBAR_BTN_ACTIVE : SIDEBAR_BTN_IDLE
              }`}
            >
              <span className="truncate">{g.label}</span>
              <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                {filterContacts(contacts, g.id, "").length}
              </span>
            </button>
          ))}
        </nav>

        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Custom Groups ({customContactGroups.length})
            </span>
            <button
              type="button"
              onClick={() => setCreatingGroup((v) => !v)}
              data-testid="open-create-contact-group"
              className="min-h-6.5 px-2 rounded-lg text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 flex items-center gap-1"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>

          {creatingGroup && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newGroupName.trim()) return;
                ctx.createCustomContactGroup(newGroupName, newGroupColor);
                setNewGroupName("");
                setCreatingGroup(false);
              }}
              className="p-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
            >
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Group name..."
                className="w-full h-8 px-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
              />
              <div className="flex items-center justify-between">
                <div className="flex gap-1">
                  {GROUP_COLOR_PALETTE.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setNewGroupColor(hex)}
                      aria-label={`Color ${hex}`}
                      className={`w-4 h-4 rounded-full ${
                        newGroupColor === hex ? "ring-2 ring-blue-600" : ""
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 rounded-lg"
                >
                  Save
                </button>
              </div>
            </form>
          )}

          {customContactGroups.map((cg) => (
            <div
              key={cg.id}
              className={`group flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs ${
                activeGroup === cg.id ? SIDEBAR_BTN_ACTIVE : SIDEBAR_BTN_IDLE
              }`}
            >
              <button
                type="button"
                data-testid={`contact-group-filter-${cg.id}`}
                onClick={() => setActiveGroup(cg.id)}
                className="flex-1 flex items-center gap-2 text-left min-w-0"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: cg.color }}
                />
                <span className="truncate">{cg.name}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeGroup === cg.id) setActiveGroup("all");
                  ctx.updateState((prev) => ({
                    ...prev,
                    customContactGroups: prev.customContactGroups.filter(
                      (g) => g.id !== cg.id,
                    ),
                  }));
                }}
                aria-label={`Remove ${cg.name}`}
                className="opacity-0 group-hover:opacity-100 min-h-6 min-w-6 inline-flex items-center justify-center rounded text-slate-400 hover:text-red-500"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </aside>

      <section
        className={`${
          mobileShowDetail ? "hidden md:flex" : "flex"
        } flex-col w-full md:w-90 shrink-0 border-r border-slate-200 dark:border-slate-800 min-h-0`}
      >
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold truncate">
              {activeGroupLabel} ({filtered.length})
            </span>
            <button
              type="button"
              onClick={() =>
                setCheckedContactIds(allFilteredChecked ? [] : filteredIds)
              }
              data-testid="contacts-select-all"
              className="min-h-8.5 px-2.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-1"
            >
              {allFilteredChecked ? (
                <CheckSquare className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              ) : (
                <Square className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>Select All</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search contacts"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, organization..."
              className="w-full min-h-10 pl-9 pr-3 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
            />
          </div>

          {validCheckedIds.length > 0 && (
            <div
              data-testid="contacts-bulk-bar"
              className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {validCheckedIds.length} selected
                </span>
                <button
                  type="button"
                  onClick={handleBulkCompose}
                  data-testid="bulk-compose-contacts"
                  className="px-2 py-1 bg-white dark:bg-slate-900 border rounded-lg font-semibold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1"
                >
                  <Mail className="w-3 h-3" />
                  <span>Bulk Email</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Target group"
                  data-testid="bulk-assign-group-select"
                  value={bulkTargetGroup}
                  onChange={(e) => setBulkTargetGroup(e.target.value)}
                  className="flex-1 min-w-0 h-8 px-2 rounded-lg border bg-white dark:bg-slate-900 text-xs"
                >
                  {customContactGroups.map((cg) => (
                    <option key={cg.id} value={cg.id}>
                      Group: {cg.name}
                    </option>
                  ))}
                  <option value="colleagues">Colleagues</option>
                  <option value="clients">Clients</option>
                  <option value="distribution">Distribution</option>
                </select>
                <button
                  type="button"
                  onClick={handleBulkApplyGroup}
                  data-testid="bulk-assign-group-apply"
                  className="h-8 px-2.5 font-semibold text-white bg-blue-600 rounded-lg"
                >
                  Apply
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto" data-testid="contacts-list">
          {grouped.length === 0 ? (
            <div className="p-10 text-center text-slate-600 dark:text-slate-400">
              <Users className="w-8 h-8 mx-auto opacity-30 mb-2" />
              <p className="text-sm">No contacts found.</p>
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.letter}>
                <div className="sticky top-0 px-4 py-1 bg-slate-50 dark:bg-slate-900 border-b text-xs font-mono font-semibold text-slate-600 dark:text-slate-400">
                  {section.letter}
                </div>
                {section.items.map((contact) => {
                  const isSelected = selectedContact?.id === contact.id;
                  const isChecked = validCheckedIds.includes(contact.id);
                  return (
                    <div
                      key={contact.id}
                      data-testid={`contact-row-${contact.id}`}
                      className={`px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center gap-2.5 ${resolveContactRowClass(
                        isSelected,
                        isChecked,
                      )}`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleCheckedContact(contact.id)}
                        aria-label={`Select ${contact.name}`}
                        className="p-1 text-slate-400"
                      >
                        {isChecked ? (
                          <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedContactId(contact.id);
                          setMobileShowDetail(true);
                        }}
                        className="flex-1 min-w-0 flex items-center gap-3 text-left"
                      >
                        <Avatar name={contact.name} size="md" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-semibold truncate">
                              {contact.name}
                            </p>
                            {contact.isGal && (
                              <span className="rounded bg-blue-100 dark:bg-blue-950 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-blue-700 dark:text-blue-300 shrink-0">
                                GAL
                              </span>
                            )}
                            {contact.isFavorite && (
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500 shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                            {contact.role} · {contact.company}
                          </p>
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </section>

      <section
        className={`${
          mobileShowDetail ? "flex" : "hidden md:flex"
        } flex-1 flex-col min-w-0 min-h-0 overflow-y-auto`}
      >
        {selectedContact ? (
          <div className="p-5 sm:p-8 max-w-2xl space-y-6">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setMobileShowDetail(false)}
                aria-label="Back to contacts"
                className="md:hidden p-2 rounded-xl text-slate-500"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => ctx.toggleContactFavorite(selectedContact.id)}
                  aria-label="Toggle favorite"
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800"
                >
                  <Star
                    className={`w-4 h-4 ${
                      selectedContact.isFavorite
                        ? "fill-amber-400 text-amber-500"
                        : "text-slate-400"
                    }`}
                  />
                </button>
                {!selectedContact.isGal && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingContact(selectedContact);
                        setModalOpen(true);
                      }}
                      className="min-h-10 px-3 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-800 inline-flex items-center gap-1.5"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        ctx.deleteContacts([selectedContact.id]);
                        setMobileShowDetail(false);
                      }}
                      aria-label="Delete contact"
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
              <Avatar name={selectedContact.name} size="lg" />
              <div className="flex-1 min-w-0">
                <h2 className="text-xl font-semibold">
                  {selectedContact.name}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {selectedContact.role} · {selectedContact.company}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  ctx.openCompose({ mode: "new", to: selectedContact.email })
                }
                className="min-h-10.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center gap-2"
              >
                <Mail className="w-4 h-4" />
                <span>Send Email</span>
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  Custom Groups
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {customContactGroups.map((cg) => {
                  const isMember = Boolean(
                    selectedContact.customGroupIds?.includes(cg.id),
                  );
                  return (
                    <button
                      key={cg.id}
                      type="button"
                      onClick={() =>
                        isMember
                          ? ctx.bulkRemoveGroup([selectedContact.id], cg.id)
                          : ctx.bulkAssignGroup([selectedContact.id], cg.id)
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs border inline-flex items-center gap-1.5 ${
                        isMember
                          ? "bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-950/60"
                          : "bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <span>{cg.name}</span>
                      {isMember && <Check className="w-3 h-3" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              <div className="py-3 flex items-center gap-3">
                <Mail className="w-4 h-4 text-slate-400" />
                <span>{selectedContact.email}</span>
              </div>
              <div className="py-3 flex items-center gap-3">
                <Phone className="w-4 h-4 text-slate-400" />
                <span className="font-mono">
                  {selectedContact.phone || "—"}
                </span>
              </div>
              <div className="py-3 flex items-center gap-3">
                <Building2 className="w-4 h-4 text-slate-400" />
                <span>{selectedContact.company}</span>
              </div>
              {selectedContact.location && (
                <div className="py-3 flex items-center gap-3">
                  <MapPin className="w-4 h-4 text-slate-400" />
                  <span>{selectedContact.location}</span>
                </div>
              )}
            </dl>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 text-slate-600 dark:text-slate-400">
            Select a contact to view details.
          </div>
        )}
      </section>

      <ContactFormModal
        isOpen={modalOpen}
        editingContact={editingContact}
        defaultCustomGroupIds={
          activeGroup.startsWith("group:") ? [activeGroup] : []
        }
        customGroups={customContactGroups}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveContact}
      />
    </div>
  );
}

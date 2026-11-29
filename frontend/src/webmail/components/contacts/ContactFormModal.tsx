import React, { useState } from "react";
import { X } from "lucide-react";
import type { Contact, CustomContactGroup } from "../../types";
import { validateContact } from "../../utils/webmailLogic";

interface ContactFormModalProps {
  readonly isOpen: boolean;
  readonly editingContact: Contact | null;
  readonly defaultCustomGroupIds: string[];
  readonly customGroups: CustomContactGroup[];
  readonly onClose: () => void;
  readonly onSave: (contact: Omit<Contact, "id"> & { id?: string }) => void;
}

const INPUT_CLS =
  "w-full min-h-10 px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100";

export function ContactFormModal(props: ContactFormModalProps) {
  if (!props.isOpen) return null;
  const formKey = props.editingContact?.id ?? "new-contact";
  return <ContactFormModalInner key={formKey} {...props} />;
}

function ContactFormModalInner({
  editingContact,
  defaultCustomGroupIds,
  customGroups,
  onClose,
  onSave,
}: ContactFormModalProps) {
  const [name, setName] = useState(editingContact?.name ?? "");
  const [email, setEmail] = useState(editingContact?.email ?? "");
  const [phone, setPhone] = useState(editingContact?.phone ?? "");
  const [company, setCompany] = useState(editingContact?.company ?? "");
  const [role, setRole] = useState(editingContact?.role ?? "");
  const [group, setGroup] = useState<Contact["group"]>(
    editingContact?.group ?? "colleagues",
  );
  const [customGroupIds, setCustomGroupIds] = useState<string[]>(
    editingContact?.customGroupIds ?? defaultCustomGroupIds,
  );
  const [location, setLocation] = useState(editingContact?.location ?? "");
  const [notes, setNotes] = useState(editingContact?.notes ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validation = validateContact({ name, email, phone });
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }
    onSave({
      id: editingContact?.id,
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      company: company.trim() || "External",
      role: role.trim() || "Contact",
      group,
      customGroupIds,
      isFavorite: editingContact?.isFavorite ?? false,
      location: location.trim() || undefined,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  const toggleCustomGroup = (gid: string) => {
    setCustomGroupIds((prev) =>
      prev.includes(gid) ? prev.filter((id) => id !== gid) : [...prev, gid],
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 id="contact-modal-title" className="text-base font-semibold">
            {editingContact ? "Edit Contact" : "New Contact"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contact dialog"
            className="min-h-10 min-w-10 -mr-1.5 flex items-center justify-center rounded-lg text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col flex-1 min-h-0"
        >
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
            <div>
              <label
                htmlFor="cnt-name"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Full Name
              </label>
              <input
                id="cnt-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrors((prev) => ({ ...prev, name: "" }));
                }}
                className={INPUT_CLS}
              />
              {errors.name && (
                <p
                  role="alert"
                  className="mt-1 text-xs text-red-600 dark:text-red-400"
                >
                  {errors.name}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="cnt-email"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Email
                </label>
                <input
                  id="cnt-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setErrors((prev) => ({ ...prev, email: "" }));
                  }}
                  className={INPUT_CLS}
                />
                {errors.email && (
                  <p
                    role="alert"
                    className="mt-1 text-xs text-red-600 dark:text-red-400"
                  >
                    {errors.email}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="cnt-phone"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Phone
                </label>
                <input
                  id="cnt-phone"
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="cnt-company"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Organization
                </label>
                <input
                  id="cnt-company"
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label
                  htmlFor="cnt-role"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Role
                </label>
                <input
                  id="cnt-role"
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="cnt-group"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Category
                </label>
                <select
                  id="cnt-group"
                  value={group}
                  onChange={(e) => setGroup(e.target.value as Contact["group"])}
                  className={INPUT_CLS}
                >
                  <option value="colleagues">Colleagues</option>
                  <option value="clients">Clients</option>
                  <option value="distribution">Distribution</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="cnt-loc"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Location
                </label>
                <input
                  id="cnt-loc"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            {customGroups.length > 0 && (
              <div>
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Custom Groups
                </span>
                <div className="flex flex-wrap gap-2">
                  {customGroups.map((cg) => (
                    <label
                      key={cg.id}
                      className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={customGroupIds.includes(cg.id)}
                        onChange={() => toggleCustomGroup(cg.id)}
                        className="accent-blue-600"
                      />
                      <span>{cg.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="cnt-notes"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Notes
              </label>
              <textarea
                id="cnt-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 px-4 text-xs font-medium text-slate-600 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-10 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
            >
              Save Contact
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

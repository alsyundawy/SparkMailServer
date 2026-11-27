import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Contact } from "lucide-react";
import type { ContactRecord } from "../../types";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";

const CONTACTS: ReadonlyArray<ContactRecord> = [
  {
    id: "c-1",
    full_name: "Alice Wijaya",
    email: "alice@sparkmail.example.com",
    organization: "SparkMail",
    phone: "+62-811-0001",
    is_gal: false,
  },
  {
    id: "c-2",
    full_name: "Security Operations (GAL)",
    email: "soc@sparkmail.example.com",
    organization: "SparkMail",
    phone: "+62-811-0002",
    is_gal: true,
  },
];

const COLS: ReadonlyArray<DataColumn<ContactRecord>> = [
  {
    key: "full_name",
    header: "Full Name",
    render: (r) => <span className="font-medium">{r.full_name}</span>,
  },
  {
    key: "email",
    header: "Email",
    render: (r) => <span className="font-mono text-xs">{r.email}</span>,
  },
  {
    key: "organization",
    header: "Org",
    render: (r) => <span className="text-xs">{r.organization}</span>,
  },
  {
    key: "is_gal",
    header: "Source",
    render: (r) => (
      <StatusBadge
        label={r.is_gal ? "GAL" : "Personal"}
        tone={r.is_gal ? "info" : "ok"}
      />
    ),
  },
];

export const ContactsPage: React.FC = () => {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const filtered = CONTACTS.filter(
    (c) =>
      !search ||
      c.full_name.toLowerCase().includes(search.toLowerCase()) ||
      c.email.includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.contacts")}
        subtitle={t("groupware.gal_directory")}
      />
      <PanelCard
        title="Contacts & Organizational GAL"
        icon={<Contact className="h-4 w-4 text-accent-primary" />}
        actions={
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            className="w-full sm:w-52 max-w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs outline-none focus:border-accent-primary"
          />
        }
      >
        <DataTable rows={filtered} columns={COLS} getRowId={(r) => r.id} />
      </PanelCard>
    </div>
  );
};

export default ContactsPage;

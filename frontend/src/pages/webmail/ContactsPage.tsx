import React from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/ui/PageHeader";
import { ContactsView } from "../../webmail/components/ContactsView";

export const ContactsPage: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.contacts", { defaultValue: "Contacts" })}
        subtitle={t("contacts.subtitle", {
          defaultValue:
            "CardDAV directory, custom contact groups, multi-select bulk assignment, and vCard .vcf import/export.",
        })}
      />
      <ContactsView />
    </div>
  );
};

export default ContactsPage;

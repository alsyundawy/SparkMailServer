import React from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/ui/PageHeader";
import { BriefcasePanel } from "../../webmail/components/tasks/BriefcasePanel";

export const BriefcasePage: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.briefcase", { defaultValue: "Briefcase" })}
        subtitle={t("briefcase.subtitle", {
          defaultValue:
            "WebDAV file vault with CAS storage, category filtering, shareable links, and one-click email attach.",
        })}
      />
      <BriefcasePanel />
    </div>
  );
};

export default BriefcasePage;

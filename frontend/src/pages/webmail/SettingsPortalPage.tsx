import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import type { WorkspaceRouteProps } from "../../App";
import { PageHeader } from "../../components/ui/PageHeader";
import { IdentitiesTemplatesTab } from "../../webmail/components/settings/IdentitiesTemplatesTab";
import { SecurityAutoconfigTab } from "../../webmail/components/settings/SecurityAutoconfigTab";
import { SieveRulesTab } from "../../webmail/components/settings/SieveRulesTab";
import { SyncProtocolsTab } from "../../webmail/components/settings/SyncProtocolsTab";

type SettingsTabId = "sync" | "identities" | "sieve" | "security";

const TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: "sync", label: "General & Navigation" },
  { id: "identities", label: "Identities & Templates" },
  { id: "sieve", label: "Scheduled Sieve Filters" },
  { id: "security", label: "2FA, Autoconfig & OOO" },
];

export const SettingsPortalPage: React.FC<WorkspaceRouteProps> = ({
  isDark,
}) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<SettingsTabId>("sync");

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("nav.self_service", {
          defaultValue: "Settings",
        })}
        subtitle={t("settings.subtitle", {
          defaultValue:
            "Customize navigation tab visibility, theme, language, admin-enforced COS limits & server endpoints, identities, Sieve rules, 2FA, and Out-of-Office replies.",
        })}
        actions={
          <div
            role="tablist"
            aria-label="Settings sections"
            className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 overflow-x-auto max-w-full"
          >
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                  activeTab === tab.id
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
      />

      {activeTab === "sync" && <SyncProtocolsTab isDark={isDark} />}
      {activeTab === "identities" && <IdentitiesTemplatesTab />}
      {activeTab === "sieve" && <SieveRulesTab />}
      {activeTab === "security" && <SecurityAutoconfigTab />}
    </div>
  );
};

export default SettingsPortalPage;

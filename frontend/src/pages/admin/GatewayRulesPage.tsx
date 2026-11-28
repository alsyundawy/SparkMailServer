import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Play, ShieldAlert } from "lucide-react";
import type { GatewayRuleItem } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";
import { PolicydAmavisPanels } from "./PolicydAmavisPanels";

const RULES: ReadonlyArray<GatewayRuleItem> = [
  {
    id: "gr-1",
    priority: 10,
    direction: "inbound",
    name: "Block Executable Attachments (.exe/.scr/.js)",
    action_type: "block",
    summary: "Reject dangerous attachments",
    enabled: true,
  },
  {
    id: "gr-2",
    priority: 20,
    direction: "inbound",
    name: "Quarantine High-Score Spam (>8.5)",
    action_type: "quarantine",
    summary: "Hold flagged mail for review",
    enabled: true,
  },
  {
    id: "gr-3",
    priority: 50,
    direction: "outbound",
    name: "Append Corporate Legal Disclaimer",
    action_type: "add_disclaimer",
    summary: "Sign corporate footer",
    enabled: true,
  },
];

const COLS: ReadonlyArray<DataColumn<GatewayRuleItem>> = [
  {
    key: "priority",
    header: "Priority",
    render: (r) => <span className="font-mono text-xs">{r.priority}</span>,
  },
  {
    key: "name",
    header: "Rule Name",
    render: (r) => <span className="font-medium">{r.name}</span>,
  },
  {
    key: "direction",
    header: "Direction",
    render: (r) => (
      <span className="uppercase font-mono text-xs">{r.direction}</span>
    ),
  },
  {
    key: "action_type",
    header: "Action",
    render: (r) => (
      <StatusBadge
        label={r.action_type}
        tone={r.action_type === "block" ? "error" : "warn"}
      />
    ),
  },
  {
    key: "enabled",
    header: "State",
    render: (r) => (
      <StatusBadge label={r.enabled ? "Enabled" : "Disabled"} tone="ok" />
    ),
  },
];

interface GatewayRulesPageProps {
  readonly apiEnabled?: boolean;
}

export const GatewayRulesPage: React.FC<GatewayRulesPageProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [rules, setRules] = useState<ReadonlyArray<GatewayRuleItem>>(RULES);
  const [simResult, setSimResult] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [testAttachment, setTestAttachment] = useState("invoice.exe");

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void apiFetch<{
      rules?: Array<{
        id: string;
        priority: number;
        direction: GatewayRuleItem["direction"];
        name: string;
        action_kind: GatewayRuleItem["action_type"];
        enabled: boolean;
      }>;
    }>("/api/v1/admin/gateway/rules")
      .then((res) => {
        if (active && Array.isArray(res.rules)) {
          setRules(
            res.rules.map((r) => ({
              id: r.id,
              priority: r.priority,
              direction: r.direction,
              name: r.name,
              action_type: r.action_kind,
              summary: r.action_kind,
              enabled: r.enabled,
            })),
          );
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError
              ? err.message
              : "Failed to load gateway rules",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  const runSimulation = () => {
    const isBlocked = /\.(exe|scr|js|vbs|bat)$/i.test(testAttachment.trim());
    setSimResult(
      isBlocked
        ? `SIMULATION RESULT: BLOCKED by Rule #10 (${testAttachment} matched dangerous executable policy)`
        : `SIMULATION RESULT: ACCEPTED (${testAttachment} passed Milter <35ms inspection)`,
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.gateway_rules")}
        subtitle="Proxmox Mail Gateway (PMG) Who/What/When -> Action Engine + Sub-35ms Go Milter"
      />
      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium"
        >
          {errorMsg}
        </div>
      ) : null}
      <PanelCard title={t("admin.simulate_rule")}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={testAttachment}
            onChange={(e) => setTestAttachment(e.target.value)}
            placeholder="Attachment filename..."
            aria-label="Test attachment filename"
            className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-mono text-text-primary outline-none focus:border-accent-primary"
          />
          <button
            type="button"
            onClick={runSimulation}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
          >
            <Play className="h-3.5 w-3.5" />
            {t("admin.simulate_rule")}
          </button>
        </div>
        {simResult ? (
          <p className="mt-2 font-mono text-xs text-status-warning font-medium">
            {simResult}
          </p>
        ) : null}
      </PanelCard>
      <PanelCard
        title="Ordered Milter Policy Matrix"
        icon={<ShieldAlert className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={rules} columns={COLS} getRowId={(r) => r.id} />
      </PanelCard>
      <PolicydAmavisPanels apiEnabled={apiEnabled} />
    </div>
  );
};

export default GatewayRulesPage;

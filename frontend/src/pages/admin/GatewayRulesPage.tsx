/*
 * GatewayRulesPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Play, Plus, Power, ShieldAlert, Trash2 } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import type { GatewayRuleItem } from "../../types";
import { apiFetch, APIError } from "../../lib/api";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { DataTable, type DataColumn } from "../../components/ui/DataTable";
import { PolicydAmavisPanels } from "./PolicydAmavisPanels";

const SAMPLE_RULES: ReadonlyArray<GatewayRuleItem> = [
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

export const GatewayRulesPage: React.FC<WorkspaceRouteProps> = ({
  apiEnabled = false,
}) => {
  const { t } = useTranslation();
  const [rules, setRules] =
    useState<ReadonlyArray<GatewayRuleItem>>(SAMPLE_RULES);
  const [simResult, setSimResult] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [testDirection, setTestDirection] = useState<"inbound" | "outbound">(
    "inbound",
  );
  const [testSender, setTestSender] = useState("sender@untrusted.example");
  const [testAttachment, setTestAttachment] = useState("invoice.exe");

  const [ruleName, setRuleName] = useState("");
  const [rulePriority, setRulePriority] = useState(15);
  const [ruleDirection, setRuleDirection] =
    useState<GatewayRuleItem["direction"]>("inbound");
  const [ruleAction, setRuleAction] =
    useState<GatewayRuleItem["action_type"]>("block");
  const [blockedExt, setBlockedExt] = useState(".exe,.scr,.js");
  const [busy, setBusy] = useState(false);

  const fetchRulesList = useCallback(async () => {
    const res = await apiFetch<{
      rules?: Array<{
        id: string;
        priority: number;
        direction: GatewayRuleItem["direction"];
        name: string;
        action_kind: GatewayRuleItem["action_type"];
        enabled: boolean;
      }>;
    }>("/api/v1/admin/gateway/rules");
    if (!Array.isArray(res.rules)) return [];
    return res.rules.map((r) => ({
      id: r.id,
      priority: r.priority,
      direction: r.direction,
      name: r.name,
      action_type: r.action_kind,
      summary: r.action_kind,
      enabled: r.enabled,
    }));
  }, []);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    void fetchRulesList()
      .then((list) => {
        if (active) setRules(list);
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
  }, [apiEnabled, fetchRulesList]);

  const runSimulation = async () => {
    setErrorMsg(null);
    if (!apiEnabled) {
      const isBlocked = /\.(exe|scr|js|vbs|bat)$/i.test(testAttachment.trim());
      setSimResult(
        isBlocked
          ? `SIMULATION RESULT: BLOCKED (${testAttachment} matched dangerous executable policy)`
          : `SIMULATION RESULT: ACCEPTED (${testAttachment} passed Milter <35ms inspection)`,
      );
      return;
    }
    try {
      const res = await apiFetch<{
        action: string;
        matched_rule_name?: string;
        reason?: string;
      }>("/api/v1/admin/gateway/rules/simulate", {
        method: "POST",
        body: JSON.stringify({
          direction: testDirection,
          sender: testSender.trim(),
          recipients: ["postmaster@sparkmail.local"],
          subject: "Policy Simulation Probe",
          attachments: testAttachment.trim() ? [testAttachment.trim()] : [],
        }),
      });
      const matchedSuffix = res.matched_rule_name
        ? ` (Matched "${res.matched_rule_name}")`
        : "";
      const reasonSuffix = res.reason ? ` — ${res.reason}` : "";
      setSimResult(
        `VERDICT: ${String(res.action || "accept").toUpperCase()}${matchedSuffix}${reasonSuffix}`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Policy simulation failed",
      );
    }
  };

  const handleCreateRule = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    const cleanName = ruleName.trim();
    if (!cleanName) {
      setErrorMsg("Enter a descriptive name for the gateway rule.");
      return;
    }
    const exts = blockedExt
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!apiEnabled) {
      setRules((prev) =>
        [
          ...prev,
          {
            id: `gr-${Date.now()}`,
            priority: rulePriority,
            direction: ruleDirection,
            name: cleanName,
            action_type: ruleAction,
            summary: ruleAction,
            enabled: true,
          },
        ].sort((a, b) => a.priority - b.priority),
      );
      setRuleName("");
      setNotice(`Created gateway rule "${cleanName}" in preview mode.`);
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/api/v1/admin/gateway/rules", {
        method: "POST",
        body: JSON.stringify({
          priority: rulePriority,
          direction: ruleDirection,
          name: cleanName,
          what: exts.length > 0 ? { blocked_extensions: exts } : {},
          action_kind: ruleAction,
          enabled: true,
        }),
      });
      setRuleName("");
      setRules(await fetchRulesList());
      setNotice(`Created & persisted PMG gateway rule "${cleanName}".`);
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to create rule",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRule = async (rule: GatewayRuleItem) => {
    setErrorMsg(null);
    if (!apiEnabled) {
      setRules((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r)),
      );
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/api/v1/admin/gateway/rules/${rule.id}`, {
        method: "PUT",
        body: JSON.stringify({ enabled: !rule.enabled }),
      });
      setRules(await fetchRulesList());
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to toggle rule",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRule = async (id: string) => {
    setErrorMsg(null);
    if (!apiEnabled) {
      setRules((prev) => prev.filter((r) => r.id !== id));
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/api/v1/admin/gateway/rules/${id}`, {
        method: "DELETE",
      });
      setRules(await fetchRulesList());
      setNotice("Deleted gateway rule.");
    } catch (err) {
      setErrorMsg(
        err instanceof APIError ? err.message : "Failed to delete rule",
      );
    } finally {
      setBusy(false);
    }
  };

  const cols: ReadonlyArray<DataColumn<GatewayRuleItem>> = [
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
        <StatusBadge
          label={r.enabled ? "Enabled" : "Disabled"}
          tone={r.enabled ? "ok" : "warn"}
        />
      ),
    },
    {
      key: "actions",
      header: t("common.actions"),
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleRule(r)}
            title={r.enabled ? "Disable rule" : "Enable rule"}
            className="inline-flex items-center gap-1 rounded border border-border-subtle px-2 py-1 text-xs font-medium text-text-secondary hover:text-text-primary"
          >
            <Power className="h-3 w-3" />
            {r.enabled ? "Disable" : "Enable"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDeleteRule(r.id)}
            aria-label={`Delete rule ${r.name}`}
            className="inline-flex items-center rounded border border-status-danger/40 p-1 text-status-danger hover:bg-status-danger/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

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
      {notice ? (
        <div className="rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs text-status-success font-medium">
          {notice}
        </div>
      ) : null}

      <PanelCard title={t("admin.simulate_rule")}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 text-xs">
          <select
            value={testDirection}
            onChange={(e) =>
              setTestDirection(e.target.value as "inbound" | "outbound")
            }
            aria-label="Simulated direction"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 text-text-primary"
          >
            <option value="inbound">Inbound</option>
            <option value="outbound">Outbound</option>
          </select>
          <input
            type="email"
            value={testSender}
            onChange={(e) => setTestSender(e.target.value)}
            placeholder="sender@domain.tld"
            aria-label="Test sender address"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
          />
          <input
            type="text"
            value={testAttachment}
            onChange={(e) => setTestAttachment(e.target.value)}
            placeholder="Attachment filename..."
            aria-label="Test attachment filename"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 font-mono text-text-primary"
          />
          <button
            type="button"
            onClick={() => void runSimulation()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 font-medium text-white hover:bg-accent-hover"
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

      <PanelCard title="Add PMG Gateway Rule">
        <form
          onSubmit={(e) => void handleCreateRule(e)}
          className="grid grid-cols-1 gap-2 sm:grid-cols-6 text-xs"
        >
          <input
            type="number"
            min={1}
            max={999}
            value={rulePriority}
            onChange={(e) => setRulePriority(Number(e.target.value) || 10)}
            aria-label="Rule priority"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 font-mono text-text-primary"
          />
          <input
            type="text"
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            placeholder="Rule name..."
            aria-label="New rule name"
            className="sm:col-span-2 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 text-text-primary"
          />
          <select
            value={ruleDirection}
            onChange={(e) =>
              setRuleDirection(e.target.value as GatewayRuleItem["direction"])
            }
            aria-label="Rule direction"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 text-text-primary"
          >
            <option value="inbound">Inbound</option>
            <option value="outbound">Outbound</option>
            <option value="both">Both</option>
          </select>
          <select
            value={ruleAction}
            onChange={(e) =>
              setRuleAction(e.target.value as GatewayRuleItem["action_type"])
            }
            aria-label="Rule action"
            className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-2 text-text-primary"
          >
            <option value="block">block</option>
            <option value="quarantine">quarantine</option>
            <option value="accept">accept</option>
            <option value="add_disclaimer">disclaimer</option>
          </select>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={blockedExt}
              onChange={(e) => setBlockedExt(e.target.value)}
              placeholder=".exe,.js"
              aria-label="Blocked extensions CSV"
              className="w-24 flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-2 py-2 font-mono text-text-primary"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg bg-accent-primary px-3 py-2 font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </form>
      </PanelCard>

      <PanelCard
        title="Ordered Milter Policy Matrix"
        icon={<ShieldAlert className="h-4 w-4 text-accent-primary" />}
      >
        <DataTable rows={rules} columns={cols} getRowId={(r) => r.id} />
      </PanelCard>
      <PolicydAmavisPanels apiEnabled={apiEnabled} />
    </div>
  );
};

export default GatewayRulesPage;

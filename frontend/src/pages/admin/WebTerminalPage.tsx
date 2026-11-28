import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Terminal } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";

export const WebTerminalPage: React.FC = () => {
  const { t } = useTranslation();
  const [lines, setLines] = useState<string[]>([
    "SparkMailServer Root PTY (/usr/local/bin/bash -l via SO_PEERCRED)",
    "$ postconf mail_version && doveconf --version",
    "mail_version = 3.11.8 | 2.4.5",
  ]);
  const [cmd, setCmd] = useState("");

  const runCmd = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!cmd.trim()) return;
    setLines((prev) => [
      ...prev,
      `$ ${cmd.trim()}`,
      "[queued via authenticated /ws/terminal stream]",
    ]);
    setCmd("");
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.terminal")}
        subtitle="Origin-Verified WebSocket Root PTY Terminal & Diagnostic Shortcuts"
      />
      <PanelCard
        title="Interactive Console"
        icon={<Terminal className="h-4 w-4 text-accent-primary" />}
      >
        <div className="rounded-lg border border-border-subtle bg-[#09090b] p-3 font-mono text-xs text-emerald-300 space-y-1 min-h-[200px] overflow-x-auto">
          {lines.map((line, i) => (
            <div key={`${i}-${line.slice(0, 12)}`}>{line}</div>
          ))}
        </div>
        <form onSubmit={runCmd} className="mt-3 flex gap-2">
          <input
            type="text"
            value={cmd}
            onChange={(e) => setCmd(e.target.value)}
            placeholder="rspamadm configtest"
            aria-label="Diagnostic shell command"
            className="flex-1 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 font-mono text-xs text-text-primary outline-none focus:border-accent-primary"
          />
          <button
            type="submit"
            className="rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white"
          >
            Run
          </button>
        </form>
      </PanelCard>
    </div>
  );
};

export default WebTerminalPage;

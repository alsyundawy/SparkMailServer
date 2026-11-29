/*
 * WebTerminalPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import {
  Copy,
  Eraser,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal as TerminalIcon,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import {
  TERMINAL_SNIPPET_TABS,
  TERMINAL_SNIPPETS,
  type TerminalSnippet,
  type TerminalSnippetCategory,
} from "./webTerminalSnippets";

interface WebTerminalPageProps extends WorkspaceRouteProps {
  readonly demoMode?: boolean;
}

const VIRTUAL_QUICK_KEYS: ReadonlyArray<{
  readonly label: string;
  readonly key: string;
}> = [
  { label: "Esc", key: "\x1b" },
  { label: "Tab", key: "\t" },
  { label: "Ctrl+C", key: "\x03" },
  { label: "Ctrl+D", key: "\x04" },
  { label: "Ctrl+L", key: "\x0c" },
  { label: "↑", key: "\x1b[A" },
  { label: "↓", key: "\x1b[B" },
  { label: "Enter", key: "\r" },
];

const PREVIEW_PROMPT =
  "\r\n\x1b[1;32mroot@sparkmail\x1b[0m:\x1b[1;34m~\x1b[0m# ";

function handlePreviewKey(
  term: XTerm,
  simBufferRef: React.RefObject<string>,
  ch: string,
): void {
  if (ch === "\r") {
    const cmd = simBufferRef.current.trim();
    simBufferRef.current = "";
    if (cmd === "clear") {
      term.clear();
    } else if (cmd) {
      term.writeln(`\r\n[preview] command: ${cmd}`);
    } else {
      // Empty enter just draws next prompt
    }
    term.write(PREVIEW_PROMPT);
  } else if (ch === "\x7f") {
    if (simBufferRef.current.length > 0) {
      simBufferRef.current = simBufferRef.current.slice(0, -1);
      term.write("\b \b");
    }
  } else {
    simBufferRef.current += ch;
    term.write(ch);
  }
}

export const WebTerminalPage: React.FC<WebTerminalPageProps> = ({
  apiEnabled = false,
  demoMode = false,
}) => {
  const isSimulation = demoMode || !apiEnabled;
  const { t } = useTranslation();
  const terminalRef = useRef<HTMLDivElement>(null);
  const termInstanceRef = useRef<XTerm | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const simBufferRef = useRef("");

  const [connected, setConnected] = useState(isSimulation);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [sessionSeq, setSessionSeq] = useState(0);
  const [fontSize, setFontSize] = useState(13);
  const [activeCategory, setActiveCategory] =
    useState<TerminalSnippetCategory>("sparkmailserver");
  const [snippetQuery, setSnippetQuery] = useState("");
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);

  const sendResizeFrame = useCallback(() => {
    const term = termInstanceRef.current;
    const fitAddon = fitAddonRef.current;
    if (!term || !fitAddon) return;
    fitAddon.fit();
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: "resize",
          cols: term.cols,
          rows: term.rows,
        }),
      );
    }
  }, []);

  useEffect(() => {
    if (!terminalRef.current) return undefined;

    const term = new XTerm({
      cursorBlink: true,
      scrollback: 5000,
      fontFamily:
        "ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace",
      fontSize: 13,
      lineHeight: 1.25,
      theme: {
        background: "#09090b",
        foreground: "#fafafa",
        cursor: "#3b82f6",
        selectionBackground: "rgba(59, 130, 246, 0.3)",
      },
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(terminalRef.current);
    fitAddon.fit();

    termInstanceRef.current = term;
    fitAddonRef.current = fitAddon;
    setStatusError(null);

    term.writeln(
      "\x1b[1;34m==============================================================\x1b[0m",
    );
    term.writeln(
      "\x1b[1;32m  SparkMailServer Root PTY (/usr/local/bin/bash -l via SO_PEERCRED)\x1b[0m",
    );
    term.writeln(
      "  Privileged root shell via sparkmail-agent | Audit-logged WebSocket PTY",
    );
    term.writeln(
      "\x1b[1;34m==============================================================\x1b[0m\r\n",
    );

    let rafId = 0;
    const scheduleFit = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        fitAddon.fit();
        const ws = socketRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: "resize",
              cols: term.cols,
              rows: term.rows,
            }),
          );
        }
      });
    };

    if (isSimulation) {
      term.writeln(
        "\x1b[1;33m  [Preview Mode] Interactive root PTY simulation active.\x1b[0m",
      );
      term.write(PREVIEW_PROMPT);
      const disposeData = term.onData((data) => {
        for (const ch of data) {
          handlePreviewKey(term, simBufferRef, ch);
        }
      });
      window.addEventListener("resize", scheduleFit);
      const ro = new ResizeObserver(scheduleFit);
      ro.observe(terminalRef.current);
      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
        window.removeEventListener("resize", scheduleFit);
        ro.disconnect();
        disposeData.dispose();
        term.dispose();
      };
    }

    const loc = window.location;
    const wsProto = loc.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${wsProto}//${loc.host}/api/v1/terminal/ws`;

    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";
      socketRef.current = ws;
    } catch {
      queueMicrotask(() => {
        setConnected(false);
        setStatusError(
          "WebSocket initialization blocked by browser security policy.",
        );
      });
      term.writeln(
        "\x1b[31m[WebSocket connection initialization failed]\x1b[0m",
      );
      return () => {
        term.dispose();
      };
    }

    ws.onopen = () => {
      setConnected(true);
      setStatusError(null);
      term.writeln(
        "\x1b[32m[Connected to sparkmail-agent root PTY stream]\x1b[0m\r\n",
      );
      fitAddon.fit();
      ws.send(
        JSON.stringify({
          type: "resize",
          cols: term.cols,
          rows: term.rows,
        }),
      );
      term.focus();
    };

    ws.onmessage = (event) => {
      if (typeof event.data === "string") {
        term.write(event.data);
      } else if (event.data instanceof ArrayBuffer) {
        term.write(new Uint8Array(event.data));
      } else {
        // Ignore unexpected frame payload type
      }
    };

    ws.onclose = (ev) => {
      setConnected(false);
      const detail = ev.reason
        ? `${ev.code} (${ev.reason})`
        : `code ${ev.code}`;
      setStatusError(
        `Session closed (${detail}). Click Reconnect to open a new root PTY.`,
      );
      term.writeln(`\r\n\x1b[33m[Connection closed by host: ${detail}]\x1b[0m`);
    };

    ws.onerror = () => {
      setConnected(false);
      setStatusError(
        "WebSocket transport error on /api/v1/terminal/ws. Ensure Origin/Proxy Upgrade headers match and sparkmail-agent is active.",
      );
      term.writeln("\r\n\x1b[31m[WebSocket transport error]\x1b[0m");
    };

    const disposeData = term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    });

    window.addEventListener("resize", scheduleFit);
    const ro = new ResizeObserver(scheduleFit);
    ro.observe(terminalRef.current);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", scheduleFit);
      ro.disconnect();
      disposeData.dispose();
      if (
        ws.readyState === WebSocket.OPEN ||
        ws.readyState === WebSocket.CONNECTING
      ) {
        ws.close();
      }
      term.dispose();
    };
  }, [sessionSeq, isSimulation]);

  useEffect(() => {
    const term = termInstanceRef.current;
    if (!term) return;
    term.options.fontSize = fontSize;
    sendResizeFrame();
  }, [fontSize, sendResizeFrame]);

  const sendInput = useCallback((payload: string) => {
    const term = termInstanceRef.current;
    if (!term) return;
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(payload);
    } else {
      for (const ch of payload) {
        handlePreviewKey(term, simBufferRef, ch);
      }
    }
    term.focus();
  }, []);

  const handleRunSnippet = (snippet: TerminalSnippet) => {
    const hasPlaceholder = snippet.command.includes("<");
    if (hasPlaceholder) {
      sendInput(snippet.command);
      return;
    }
    sendInput(`${snippet.command}\r`);
  };

  const handleCopySelection = async () => {
    const term = termInstanceRef.current;
    if (!term) return;
    const text = term.getSelection().trim();
    if (!text) {
      setCopiedNotice("Select terminal output text first to copy.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice("Copied selection to clipboard.");
    } catch {
      setCopiedNotice("Clipboard access denied by browser.");
    }
  };

  const visibleSnippets = useMemo(() => {
    const q = snippetQuery.trim().toLowerCase();
    return TERMINAL_SNIPPETS.filter((item) => {
      if (item.category !== activeCategory) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.command.toLowerCase().includes(q)
      );
    });
  }, [activeCategory, snippetQuery]);

  const categoryCounts = useMemo(() => {
    const counts: Record<TerminalSnippetCategory, number> = {
      sparkmailserver: 0,
      sysadmin: 0,
      networking: 0,
    };
    for (const s of TERMINAL_SNIPPETS) {
      counts[s.category] += 1;
    }
    return counts;
  }, []);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.terminal")}
        subtitle="Origin-Verified WebSocket Root PTY Terminal, CLI Command Snippets & Audited Host Diagnostics"
      />

      {statusError ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger font-medium"
        >
          {statusError}
        </div>
      ) : null}

      {copiedNotice ? (
        <div className="rounded-lg border border-accent-primary/35 bg-accent-primary/10 px-3 py-1.5 text-xs text-accent-text font-medium">
          {copiedNotice}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <PanelCard
            title="Interactive Host Terminal"
            icon={<TerminalIcon className="h-4 w-4 text-accent-primary" />}
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-text-secondary">
                  <ShieldCheck className="h-3.5 w-3.5 text-accent-primary" />
                  Audit Logged
                </span>
                <StatusBadge
                  label={connected ? "Connected" : "Disconnected"}
                  tone={connected ? "ok" : "error"}
                />
                <button
                  type="button"
                  onClick={() => setFontSize((f) => Math.max(10, f - 1))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border-subtle bg-bg-surface text-text-secondary hover:text-text-primary"
                  title="Decrease Font Size"
                  aria-label="Decrease Font Size"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setFontSize((f) => Math.min(18, f + 1))}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border-subtle bg-bg-surface text-text-secondary hover:text-text-primary"
                  title="Increase Font Size"
                  aria-label="Increase Font Size"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopySelection()}
                  className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-bg-surface px-2 py-1 text-xs font-medium text-text-secondary hover:text-text-primary"
                  title="Copy Selected Text"
                >
                  <Copy className="h-3 w-3" />
                  <span className="hidden sm:inline">Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => termInstanceRef.current?.clear()}
                  className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-bg-surface px-2 py-1 text-xs font-medium text-text-secondary hover:text-text-primary"
                  title="Clear Screen"
                >
                  <Eraser className="h-3 w-3" />
                  <span className="hidden sm:inline">Clear</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSessionSeq((prev) => prev + 1)}
                  className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-medium text-text-secondary hover:text-text-primary"
                  title="Reconnect Terminal"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reconnect
                </button>
              </div>
            }
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-lg bg-bg-surface border border-border-subtle text-xs">
                <span className="text-[11px] font-medium text-text-secondary px-1">
                  Keys:
                </span>
                {VIRTUAL_QUICK_KEYS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => sendInput(item.key)}
                    className="min-h-7 inline-flex items-center rounded border border-border-subtle bg-bg-elevated px-2 py-1 font-mono text-[11px] text-text-primary hover:border-accent-primary/50 active:bg-accent-primary active:text-white"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div
                ref={terminalRef}
                data-testid="web-terminal-viewport"
                className="w-full h-135 rounded-lg border border-border-subtle bg-[#09090b] p-2 overflow-hidden shadow-inner"
              />
            </div>
          </PanelCard>
        </div>

        <div className="xl:col-span-4">
          <PanelCard
            title="CLI Snippet Library"
            subtitle="Stage inserts into prompt; Run executes immediately"
          >
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1 rounded-lg border border-border-subtle bg-bg-elevated p-1">
                {TERMINAL_SNIPPET_TABS.map((tab) => {
                  const active = activeCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-testid={`snippet-tab-${tab.id}`}
                      onClick={() => setActiveCategory(tab.id)}
                      className={`flex-1 min-w-fit rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                        active
                          ? "bg-accent-primary text-white shadow-xs"
                          : "text-text-secondary hover:text-text-primary"
                      }`}
                    >
                      <span className="block whitespace-nowrap">
                        {tab.label}
                      </span>
                      <span
                        className={`text-[10px] font-mono ${
                          active ? "text-white/90" : "text-text-muted"
                        }`}
                      >
                        {categoryCounts[tab.id]} cmds
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={snippetQuery}
                  onChange={(e) => setSnippetQuery(e.target.value)}
                  placeholder="Filter snippets or CLI flags..."
                  aria-label="Filter terminal CLI snippets"
                  className="w-full rounded-lg border border-border-subtle bg-bg-elevated pl-8 pr-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
                />
              </div>

              <div className="space-y-2 max-h-113.75 overflow-y-auto pr-0.5">
                {visibleSnippets.length === 0 ? (
                  <p className="py-6 text-center text-xs text-text-secondary">
                    No snippets match &ldquo;{snippetQuery}&rdquo;.
                  </p>
                ) : (
                  visibleSnippets.map((snippet) => (
                    <div
                      key={snippet.id}
                      className="rounded-lg border border-border-subtle bg-bg-elevated/80 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs font-semibold text-text-primary">
                              {snippet.title}
                            </p>
                            {snippet.mutating ? (
                              <span className="rounded bg-status-warning/15 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-status-warning">
                                mutating
                              </span>
                            ) : null}
                          </div>
                          <p className="text-[11px] text-text-secondary">
                            {snippet.description}
                          </p>
                        </div>
                      </div>
                      <pre className="whitespace-pre-wrap break-all rounded bg-bg-canvas border border-border-subtle px-2 py-1.5 font-mono text-[11px] leading-relaxed text-accent-text">
                        {snippet.command}
                      </pre>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => sendInput(snippet.command)}
                          className="rounded border border-border-subtle bg-bg-surface px-2.5 py-1 text-[11px] font-semibold text-text-secondary hover:text-text-primary hover:border-accent-primary/50"
                        >
                          Stage
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRunSnippet(snippet)}
                          className="inline-flex items-center gap-1 rounded bg-accent-primary px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-accent-hover"
                        >
                          <Play className="h-3 w-3" />
                          {snippet.command.includes("<")
                            ? "Fill Template"
                            : "Run"}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </PanelCard>
        </div>
      </div>
    </div>
  );
};

export default WebTerminalPage;

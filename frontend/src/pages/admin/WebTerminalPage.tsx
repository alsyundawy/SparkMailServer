/*
 * WebTerminalPage.tsx
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { RefreshCw, ShieldCheck, Terminal as TerminalIcon } from "lucide-react";
import type { WorkspaceRouteProps } from "../../App";
import { PageHeader } from "../../components/ui/PageHeader";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";

interface WebTerminalPageProps extends WorkspaceRouteProps {
  readonly demoMode?: boolean;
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
  const [connected, setConnected] = useState(isSimulation);
  const [sessionSeq, setSessionSeq] = useState(0);

  useEffect(() => {
    if (!terminalRef.current) return undefined;

    const term = new XTerm({
      cursorBlink: true,
      fontFamily:
        "ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace",
      fontSize: 13,
      lineHeight: 1.2,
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

    if (isSimulation) {
      term.writeln(
        "\x1b[1;33m  [Preview Mode] Interactive root PTY simulation active.\x1b[0m",
      );
      term.write("\x1b[1;32mroot@sparkmail\x1b[0m:\x1b[1;34m~\x1b[0m# ");
      const disposeData = term.onData((data) => {
        if (data === "\r") {
          term.write(
            "\r\n\x1b[1;32mroot@sparkmail\x1b[0m:\x1b[1;34m~\x1b[0m# ",
          );
        } else {
          term.write(data);
        }
      });
      const handleResize = () => {
        fitAddon.fit();
      };
      window.addEventListener("resize", handleResize);
      return () => {
        window.removeEventListener("resize", handleResize);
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
      term.writeln(
        "\x1b[32m[Connected to sparkmail-agent root PTY stream]\x1b[0m\r\n",
      );
      const { cols, rows } = term;
      ws.send(JSON.stringify({ type: "resize", cols, rows }));
    };

    ws.onmessage = (event) => {
      if (typeof event.data === "string") {
        term.write(event.data);
      } else if (event.data instanceof ArrayBuffer) {
        term.write(new Uint8Array(event.data));
      } else {
        // Ignored unhandled WebSocket binary frame format
      }
    };

    ws.onclose = () => {
      setConnected(false);
      term.writeln("\r\n\x1b[33m[Connection closed by host]\x1b[0m");
    };

    ws.onerror = () => {
      setConnected(false);
      term.writeln("\r\n\x1b[31m[WebSocket transport error]\x1b[0m");
    };

    const disposeData = term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    });

    const handleResize = () => {
      fitAddon.fit();
      if (ws.readyState === WebSocket.OPEN) {
        const { cols, rows } = term;
        ws.send(JSON.stringify({ type: "resize", cols, rows }));
      }
    };

    window.addEventListener("resize", handleResize);
    const ro = new ResizeObserver(() => {
      fitAddon.fit();
    });
    if (terminalRef.current) {
      ro.observe(terminalRef.current);
    }

    return () => {
      window.removeEventListener("resize", handleResize);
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

  const sendQuickKey = (key: string) => {
    if (!termInstanceRef.current) return;
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(key);
    } else {
      termInstanceRef.current.write(key);
    }
  };

  const handleReconnect = () => {
    setSessionSeq((prev) => prev + 1);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.terminal")}
        subtitle="Origin-Verified WebSocket Root PTY Terminal & Audited Host Diagnostics"
      />

      <PanelCard
        title="Interactive Host Terminal"
        icon={<TerminalIcon className="h-4 w-4 text-accent-primary" />}
        actions={
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 text-[11px] text-text-secondary">
              <ShieldCheck className="h-3.5 w-3.5 text-accent-primary" />
              Audit Logged
            </span>
            <StatusBadge
              label={connected ? "Connected" : "Disconnected"}
              tone={connected ? "ok" : "error"}
            />
            <button
              type="button"
              onClick={handleReconnect}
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
          {/* Virtual Mobile Keyboard Strip for Xiaomi Redmi/POCO & Tablets */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-bg-surface border border-border-subtle text-xs">
            <span className="text-[11px] font-medium text-text-secondary px-1.5">
              Quick Keys:
            </span>
            {[
              { label: "Esc", key: "\x1b" },
              { label: "Tab", key: "\t" },
              { label: "Ctrl+C", key: "\x03" },
              { label: "Ctrl+D", key: "\x04" },
              { label: "↑", key: "\x1b[A" },
              { label: "↓", key: "\x1b[B" },
              { label: "Clear", key: "clear\r" },
              { label: "postconf", key: "postconf mail_version\r" },
              { label: "doveconf", key: "doveconf --version\r" },
              { label: "rspamc", key: "rspamc stat\r" },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => sendQuickKey(item.key)}
                className="min-h-[28px] inline-flex items-center rounded border border-border-subtle bg-bg-elevated px-2 py-1 font-mono text-[11px] text-text-primary active:bg-accent-primary active:text-white"
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Terminal Viewport */}
          <div
            ref={terminalRef}
            className="w-full h-[520px] rounded-lg border border-border-subtle bg-[#09090b] p-2 overflow-hidden shadow-inner"
          />
        </div>
      </PanelCard>
    </div>
  );
};

export default WebTerminalPage;

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Download,
  ExternalLink,
  Folder,
  Inbox,
  Mail,
  Paperclip,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { APIError, apiFetch } from "../../lib/api";
import { Modal } from "../ui/Modal";
import { StatusBadge } from "../ui/StatusBadge";
import type {
  AdminViewMailboxFolder,
  AdminViewMailboxResponse,
  AdminViewMailMessage,
  AdminViewMailTokenResponse,
  MailboxAccount,
} from "../../types";

interface AdminViewMailModalProps {
  readonly account: MailboxAccount | null;
  readonly apiEnabled: boolean;
  readonly onClose: () => void;
}

const PREVIEW_FOLDERS: ReadonlyArray<AdminViewMailboxFolder> = [
  { id: "f-inbox", name: "INBOX", role: "inbox", total_count: 2, unread_count: 1 },
  { id: "f-sent", name: "Sent", role: "sent", total_count: 1, unread_count: 0 },
  { id: "f-spam", name: "Spam", role: "spam", total_count: 0, unread_count: 0 },
  { id: "f-trash", name: "Trash", role: "trash", total_count: 0, unread_count: 0 },
];

function buildPreviewMessages(email: string): ReadonlyArray<AdminViewMailMessage> {
  return [
    {
      id: "preview-msg-1",
      mailbox_id: "f-inbox",
      folder: "inbox",
      folder_name: "INBOX",
      thread_id: "th-1",
      rfc_message_id: "<preview-1@sparkmail.local>",
      from_addr: "security@sparkmail.local",
      to_addrs: [email],
      cc_addrs: [],
      subject: "Audit Read-Only Preview: Q4 Deliverability & DMARC Report",
      snippet: "DKIM & DMARC enforcement pass rate reached 99.94% across primary domains.",
      body_text:
        "This is a sample message inspected in Read-Only Zimbra View Mail mode.\n\nNo unread flags were modified and this inspection event is recorded in the SHA-256 audit log.",
      size_bytes: 1840,
      has_attachment: true,
      attachments: [
        {
          id: "att-1",
          filename: "dmarc-aggregate.xml.gz",
          content_type: "application/gzip",
          size_bytes: 4096,
        },
      ],
      is_seen: false,
      is_flagged: false,
      is_draft: false,
      smime_status: "trusted",
      received_at: "2026-11-29T01:45:00Z",
    },
    {
      id: "preview-msg-2",
      mailbox_id: "f-sent",
      folder: "sent",
      folder_name: "Sent",
      thread_id: "th-2",
      rfc_message_id: "<preview-2@sparkmail.local>",
      from_addr: email,
      to_addrs: ["ops@example.com"],
      cc_addrs: [],
      subject: "Re: Mail TLS renewal confirmation",
      snippet: "Wildcard ACME DNS-01 certificate renewed cleanly.",
      body_text: "Confirmed — new certificate loaded across Postfix SMTPS and Dovecot IMAPS.",
      size_bytes: 940,
      has_attachment: false,
      is_seen: true,
      is_flagged: false,
      is_draft: false,
      smime_status: "none",
      received_at: "2026-11-28T16:12:00Z",
    },
  ];
}

export const AdminViewMailModal: React.FC<AdminViewMailModalProps> = ({
  account,
  apiEnabled,
  onClose,
}) => {
  const { t } = useTranslation();
  const [folders, setFolders] = useState<ReadonlyArray<AdminViewMailboxFolder>>([]);
  const [messages, setMessages] = useState<ReadonlyArray<AdminViewMailMessage>>([]);
  const [selectedFolder, setSelectedFolder] = useState("all");
  const [searchText, setSearchText] = useState("");
  const [reason, setReason] = useState("Admin Zimbra View Mail support inspection");
  const [selectedMsgID, setSelectedMsgID] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [launchingWebmail, setLaunchingWebmail] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMailbox = useCallback(async () => {
    if (!account) return;
    setErrorMsg(null);
    if (!apiEnabled) {
      const sample = buildPreviewMessages(account.email);
      setFolders(PREVIEW_FOLDERS);
      const filtered = sample.filter((m) => {
        const matchFolder = selectedFolder === "all" || m.folder === selectedFolder;
        const q = searchText.trim().toLowerCase();
        const matchQ =
          !q ||
          m.subject.toLowerCase().includes(q) ||
          m.from_addr.toLowerCase().includes(q) ||
          m.body_text.toLowerCase().includes(q);
        return matchFolder && matchQ;
      });
      setMessages(filtered);
      setSelectedMsgID((prev) =>
        filtered.some((m) => m.id === prev) ? prev : (filtered[0]?.id ?? ""),
      );
      return;
    }

    setLoading(true);
    try {
      const params = new URLSearchParams({
        folder: selectedFolder,
        q: searchText.trim(),
        reason: reason.trim() || "Admin View Mail inspection",
        limit: "60",
      });
      const res = await apiFetch<AdminViewMailboxResponse>(
        `/api/v1/admin/accounts/${account.id}/mailbox?${params.toString()}`,
      );
      setFolders(Array.isArray(res.folders) ? res.folders : []);
      const msgs = Array.isArray(res.messages) ? res.messages : [];
      setMessages(msgs);
      setSelectedMsgID((prev) =>
        msgs.some((m) => m.id === prev) ? prev : (msgs[0]?.id ?? ""),
      );
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "Failed inspecting user mailbox");
    } finally {
      setLoading(false);
    }
  }, [account, apiEnabled, selectedFolder, searchText, reason]);

  useEffect(() => {
    if (!account) return undefined;
    let active = true;
    if (!apiEnabled) {
      void Promise.resolve().then(() => {
        if (!active) return;
        const sample = buildPreviewMessages(account.email);
        const q = searchText.trim().toLowerCase();
        const filtered = sample.filter((m) => {
          const matchFolder = selectedFolder === "all" || m.folder === selectedFolder;
          const matchQ =
            !q ||
            m.subject.toLowerCase().includes(q) ||
            m.from_addr.toLowerCase().includes(q) ||
            m.body_text.toLowerCase().includes(q);
          return matchFolder && matchQ;
        });
        setFolders(PREVIEW_FOLDERS);
        setMessages(filtered);
        setSelectedMsgID((prev) =>
          filtered.some((m) => m.id === prev) ? prev : (filtered[0]?.id ?? ""),
        );
      });
      return () => {
        active = false;
      };
    }

    const params = new URLSearchParams({
      folder: selectedFolder,
      q: searchText.trim(),
      reason: reason.trim() || "Admin View Mail inspection",
      limit: "60",
    });
    void apiFetch<AdminViewMailboxResponse>(
      `/api/v1/admin/accounts/${account.id}/mailbox?${params.toString()}`,
    )
      .then((res) => {
        if (!active) return;
        setFolders(Array.isArray(res.folders) ? res.folders : []);
        const msgs = Array.isArray(res.messages) ? res.messages : [];
        setMessages(msgs);
        setSelectedMsgID((prev) =>
          msgs.some((m) => m.id === prev) ? prev : (msgs[0]?.id ?? ""),
        );
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof APIError ? err.message : "Failed inspecting user mailbox",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [account, apiEnabled, selectedFolder, searchText, reason]);

  const activeMsg = useMemo(
    () => messages.find((m) => m.id === selectedMsgID) ?? messages[0] ?? null,
    [messages, selectedMsgID],
  );

  const handleDownloadEML = async (msg: AdminViewMailMessage) => {
    if (!account) return;
    if (!apiEnabled) {
      const eml = `From: ${msg.from_addr}\r\nSubject: ${msg.subject}\r\nDate: ${msg.received_at}\r\n\r\n${msg.body_text}\r\n`;
      const blob = new Blob([eml], { type: "message/rfc822" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sparkmail-${msg.id}.eml`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    try {
      const resp = await fetch(`/api/v1/admin/accounts/${account.id}/mailbox/${msg.id}/eml`, {
        method: "GET",
        credentials: "same-origin",
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sparkmail-${msg.id}.eml`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed downloading .eml");
    }
  };

  const handleLaunchFullWebmail = async () => {
    if (!account) return;
    setLaunchingWebmail(true);
    setErrorMsg(null);
    try {
      if (!apiEnabled) {
        window.open("/", "_blank", "noopener,noreferrer");
        return;
      }
      const res = await apiFetch<AdminViewMailTokenResponse>(
        `/api/v1/admin/accounts/${account.id}/view-mail-token`,
        {
          method: "POST",
          body: JSON.stringify({
            reason: reason.trim() || "Admin launched Zimbra Webmail View Mail",
          }),
        },
      );
      const webmailOrigin =
        window.location.port === "3000"
          ? `${window.location.protocol}//${window.location.host}`
          : `https://${window.location.hostname}`;
      window.open(`${webmailOrigin}/${res.hash_param}`, "_blank", "noopener,noreferrer");
    } catch (err) {
      setErrorMsg(err instanceof APIError ? err.message : "Failed issuing View Mail token");
    } finally {
      setLaunchingWebmail(false);
    }
  };

  return (
    <Modal
      open={Boolean(account)}
      onClose={onClose}
      maxWidthClass="max-w-6xl"
      title={t("admin.view_mail_title", "Zimbra View Mail (Read-Only Inspector)")}
      subtitle={account ? `${account.display_name || account.email} <${account.email}>` : ""}
      titleBadge={<StatusBadge label="Read-Only Audit" tone="warn" />}
    >
      <div className="space-y-3">
        {/* Immutable Audit Banner & Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-warning/40 bg-status-warning/10 p-3 text-xs">
          <div className="flex items-center gap-2 text-text-primary">
            <ShieldAlert className="h-4 w-4 shrink-0 text-status-warning" aria-hidden="true" />
            <span>
              {t(
                "admin.view_mail_notice",
                "Strictly read-only: message unread states are preserved and every query logs an immutable SHA-256 audit entry.",
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-label="Audit inspection reason"
              placeholder="Audit reason (e.g. Ticket #42)"
              className="min-h-[30px] w-56 rounded-lg border border-border-subtle bg-bg-card px-2.5 py-1 text-xs text-text-primary"
            />
            <button
              type="button"
              onClick={() => void loadMailbox()}
              disabled={loading}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border-subtle bg-bg-card px-2.5 py-1 text-xs font-semibold text-text-primary hover:border-accent-primary"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void handleLaunchFullWebmail()}
              disabled={launchingWebmail}
              className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              {launchingWebmail ? "Launching..." : t("admin.view_mail_open_webmail", "Open in Webmail (:443)")}
            </button>
          </div>
        </div>

        {errorMsg ? (
          <div role="alert" className="rounded-lg border border-status-danger/40 bg-status-danger/10 px-3 py-2 text-xs text-status-danger">
            {errorMsg}
          </div>
        ) : null}

        {/* 3-Pane Mailbox Inspector */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 min-h-[420px]">
          {/* Folders Sidebar */}
          <div className="lg:col-span-3 rounded-xl border border-border-subtle bg-bg-elevated p-2 space-y-1">
            <button
              type="button"
              onClick={() => setSelectedFolder("all")}
              className={`w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold ${
                selectedFolder === "all"
                  ? "bg-accent-primary text-white"
                  : "text-text-secondary hover:bg-bg-card hover:text-text-primary"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
                All Folders
              </span>
              <span className="font-mono text-[11px]">
                {folders.reduce((acc, f) => acc + f.total_count, 0)}
              </span>
            </button>
            {folders.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFolder(f.role)}
                className={`w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium ${
                  selectedFolder === f.role
                    ? "bg-accent-primary text-white"
                    : "text-text-secondary hover:bg-bg-card hover:text-text-primary"
                }`}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Folder className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{f.name}</span>
                </span>
                <span className="font-mono text-[11px]">
                  {f.unread_count > 0 ? `${f.unread_count}/` : ""}
                  {f.total_count}
                </span>
              </button>
            ))}
          </div>

          {/* Message List + Filter */}
          <div className="lg:col-span-4 rounded-xl border border-border-subtle bg-bg-elevated flex flex-col">
            <div className="p-2 border-b border-border-subtle">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search subject, sender, body..."
                  aria-label="Filter mailbox messages"
                  className="w-full min-h-[32px] rounded-lg border border-border-subtle bg-bg-card pl-8 pr-2.5 py-1 text-xs text-text-primary"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto max-h-[380px] divide-y divide-border-subtle">
              {messages.length === 0 ? (
                <div className="p-6 text-center text-xs text-text-secondary">
                  No messages match the current folder or filter.
                </div>
              ) : (
                messages.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMsgID(m.id)}
                    className={`w-full text-left p-2.5 transition-colors ${
                      activeMsg?.id === m.id
                        ? "bg-accent-primary/15 border-l-2 border-l-accent-primary"
                        : "hover:bg-bg-card"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`truncate ${!m.is_seen ? "font-bold text-text-primary" : "font-medium text-text-secondary"}`}>
                        {m.from_addr}
                      </span>
                      <span className="font-mono text-[10px] text-text-muted shrink-0">
                        {new Date(m.received_at).toLocaleDateString()}
                      </span>
                    </div>
                    <div className={`mt-0.5 truncate text-xs ${!m.is_seen ? "font-semibold text-text-primary" : "text-text-secondary"}`}>
                      {m.subject || "(No subject)"}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-text-muted">
                      <span className="rounded bg-bg-card px-1.5 py-0.5 font-mono text-[10px]">{m.folder}</span>
                      {!m.is_seen && <span className="font-semibold text-accent-text">Unread</span>}
                      {m.has_attachment && <Paperclip className="h-3 w-3" aria-hidden="true" />}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Reading Pane */}
          <div className="lg:col-span-5 rounded-xl border border-border-subtle bg-bg-card p-4 flex flex-col justify-between">
            {activeMsg ? (
              <div className="space-y-3 overflow-y-auto max-h-[400px]">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border-subtle pb-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <h4 className="text-sm font-bold text-text-primary wrap-break-word">
                      {activeMsg.subject || "(No subject)"}
                    </h4>
                    <div className="text-[11px] text-text-secondary space-y-0.5">
                      <div>
                        <span className="font-semibold">From:</span>{" "}
                        <span className="font-mono">{activeMsg.from_addr}</span>
                      </div>
                      <div>
                        <span className="font-semibold">To:</span>{" "}
                        <span className="font-mono">{(activeMsg.to_addrs ?? []).join(", ") || "—"}</span>
                      </div>
                      {activeMsg.cc_addrs && activeMsg.cc_addrs.length > 0 && (
                        <div>
                          <span className="font-semibold">Cc:</span>{" "}
                          <span className="font-mono">{activeMsg.cc_addrs.join(", ")}</span>
                        </div>
                      )}
                      <div>
                        <span className="font-semibold">Date:</span>{" "}
                        <span className="font-mono">{new Date(activeMsg.received_at).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownloadEML(activeMsg)}
                    className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 text-xs font-semibold text-text-primary hover:border-accent-primary shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    .eml
                  </button>
                </div>

                {activeMsg.attachments && activeMsg.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {activeMsg.attachments.map((att) => (
                      <span
                        key={att.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 font-mono text-[11px] text-text-secondary"
                      >
                        <Paperclip className="h-3 w-3" aria-hidden="true" />
                        {att.filename} ({(att.size_bytes / 1024).toFixed(1)} KB)
                      </span>
                    ))}
                  </div>
                )}

                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-text-primary">
                  {activeMsg.body_text || activeMsg.snippet || "(Empty message body)"}
                </pre>
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-xs text-text-secondary py-12">
                <Mail className="h-8 w-8 mb-2 text-text-muted" aria-hidden="true" />
                Select a message from the list to inspect its contents read-only.
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default AdminViewMailModal;

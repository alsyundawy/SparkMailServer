import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ImageOff,
  Lock,
  Mail,
  Plus,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import type {
  MailFolderItem,
  MailThreadSummary,
  SharedCommentItem,
} from "../../types";
import { sanitizeEmailHtml } from "../../lib/sanitize";
import { PanelCard } from "../../components/ui/PanelCard";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Modal } from "../../components/ui/Modal";
import { SmimeBadge } from "../../components/webmail/SmimeBadge";
import { SharedDraftBar } from "../../components/webmail/SharedDraftBar";

const ALICE_EMAIL = "alice@sparkmail.example.com";

const FOLDERS: ReadonlyArray<MailFolderItem> = [
  {
    id: "mb-inbox",
    name: "INBOX",
    role: "inbox",
    unread_count: 2,
    total_count: 18,
  },
  {
    id: "mb-sent",
    name: "Sent",
    role: "sent",
    unread_count: 0,
    total_count: 42,
  },
  {
    id: "mb-drafts",
    name: "Drafts",
    role: "drafts",
    unread_count: 0,
    total_count: 1,
  },
  {
    id: "mb-archive",
    name: "Archive",
    role: "archive",
    unread_count: 0,
    total_count: 310,
  },
];

const THREADS: ReadonlyArray<MailThreadSummary> = [
  {
    id: "th-1",
    mailbox_id: "mb-inbox",
    subject: "Q4 Renewal & Security Audit Sign-Off",
    from_name: "CISO Office",
    from_email: "ciso@client.example.com",
    snippet:
      "Please review the attached SOC2 Type II confirmation and firewall matrix...",
    received_at: "2026-11-27T11:42:00Z",
    unread: true,
    flagged: true,
    has_attachment: false,
    spf_pass: true,
    dkim_pass: true,
    dmarc_pass: true,
    smime_status: "trusted",
    shared_state: "open",
    assignee_name: ALICE_EMAIL,
    body_html: `<div><p>Hello Support Team,</p><p>We reviewed the Mail Gateway configuration and approved the Q4 rollout.</p><img src="https://tracker.external.example/pixel.png" alt="tracker" /><script>window.__xss_executed = true;</script></div>`,
    body_text:
      "Hello Support Team, We reviewed the Mail Gateway configuration and approved the Q4 rollout.",
  },
  {
    id: "th-2",
    mailbox_id: "mb-inbox",
    subject: "Server Maintenance Window — PowerDNS Upgrade",
    from_name: "Operations",
    from_email: "ops@sparkmail.example.com",
    snippet:
      "Scheduled zero-downtime upgrade completed cleanly at 03:00 UTC...",
    received_at: "2026-11-27T08:15:00Z",
    unread: false,
    flagged: false,
    has_attachment: false,
    spf_pass: true,
    dkim_pass: true,
    dmarc_pass: true,
    smime_status: "none",
    body_html:
      "<p>Scheduled zero-downtime upgrade completed cleanly at 03:00 UTC.</p>",
    body_text:
      "Scheduled zero-downtime upgrade completed cleanly at 03:00 UTC.",
  },
];

export const MailWorkspacePage: React.FC = () => {
  const { t } = useTranslation();
  const [activeFolder, setActiveFolder] = useState("mb-inbox");
  const [selectedThreadId, setSelectedThreadId] = useState("th-1");
  const [mobilePane, setMobilePane] = useState<
    "folders" | "threads" | "reading"
  >("reading");
  const [allowImages, setAllowImages] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [draftBody, setDraftBody] = useState("");
  const [notes, setNotes] = useState<SharedCommentItem[]>([
    {
      id: "cm-1",
      author_name: "Bob Santoso",
      author_email: "bob@sparkmail.example.com",
      body: "@alice internal legal approved the SLA rider — never share raw discount notes externally.",
      mentions: ["@alice"],
      created_at: "2026-11-27T11:50:00Z",
    },
  ]);
  const [noteInput, setNoteInput] = useState("");

  const selectedThread =
    THREADS.find((th) => th.id === selectedThreadId) ?? THREADS[0];
  const sanitized = useMemo(
    () =>
      sanitizeEmailHtml(selectedThread.body_html, {
        allowRemoteImages: allowImages,
      }),
    [selectedThread.body_html, allowImages],
  );

  const addInternalNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    setNotes((prev) => [
      ...prev,
      {
        id: `cm-${Date.now()}`,
        author_name: "Alice Wijaya",
        author_email: ALICE_EMAIL,
        body: noteInput.trim(),
        mentions: [],
        created_at: new Date().toISOString(),
      },
    ]);
    setNoteInput("");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 md:hidden">
          {(["folders", "threads", "reading"] as const).map((pane) => (
            <button
              key={pane}
              type="button"
              onClick={() => setMobilePane(pane)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium capitalize ${
                mobilePane === pane
                  ? "border-accent-primary bg-accent-primary/15 text-accent-primary"
                  : "border-border-subtle text-text-secondary"
              }`}
            >
              {pane}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setComposeOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
        >
          <Plus className="h-3.5 w-3.5" />
          {t("webmail.compose")}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <aside
          className={`${mobilePane === "folders" ? "block" : "hidden"} md:block md:col-span-3 lg:col-span-2`}
        >
          <PanelCard title={t("webmail.mobile_folders")}>
            <div className="space-y-1">
              {FOLDERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setActiveFolder(f.id);
                    setMobilePane("threads");
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                    activeFolder === f.id
                      ? "bg-accent-primary/15 text-accent-primary font-medium"
                      : "text-text-secondary hover:bg-bg-elevated"
                  }`}
                >
                  <span>{f.name}</span>
                  {f.unread_count > 0 ? (
                    <StatusBadge label={String(f.unread_count)} tone="info" />
                  ) : null}
                </button>
              ))}
            </div>
          </PanelCard>
        </aside>

        <section
          className={`${mobilePane === "threads" ? "block" : "hidden"} md:block md:col-span-4`}
        >
          <PanelCard
            title={t("webmail.mobile_threads")}
            icon={<Mail className="h-4 w-4 text-accent-primary" />}
          >
            <div className="space-y-2">
              {THREADS.map((th) => (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => {
                    setSelectedThreadId(th.id);
                    setMobilePane("reading");
                  }}
                  className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                    selectedThreadId === th.id
                      ? "border-accent-primary bg-accent-primary/10"
                      : "border-border-subtle bg-bg-elevated"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-text-primary truncate">
                      {th.subject}
                    </span>
                    <SmimeBadge status={th.smime_status} />
                  </div>
                  <p className="mt-1 text-xs text-text-secondary line-clamp-2">
                    {th.snippet}
                  </p>
                </button>
              ))}
            </div>
          </PanelCard>
        </section>

        <section
          className={`${mobilePane === "reading" ? "block" : "hidden"} md:block md:col-span-5 lg:col-span-6 space-y-3`}
        >
          <PanelCard
            title={selectedThread.subject}
            subtitle={`${selectedThread.from_name} <${selectedThread.from_email}>`}
          >
            {sanitized.blockedRemoteImages > 0 && !allowImages ? (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-warning/35 bg-status-warning/10 px-3 py-2 text-xs text-status-warning font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <ImageOff className="h-3.5 w-3.5" />
                  {t("webmail.remote_images_blocked", {
                    count: sanitized.blockedRemoteImages,
                  })}
                </span>
                <button
                  type="button"
                  onClick={() => setAllowImages(true)}
                  className="underline font-medium"
                >
                  {t("webmail.load_remote_images")}
                </button>
              </div>
            ) : null}

            <div
              className="prose prose-invert max-w-none text-xs leading-relaxed text-text-primary break-words"
              dangerouslySetInnerHTML={{ __html: sanitized.html }}
            />
          </PanelCard>

          <PanelCard
            title={t("webmail.internal_notes_title")}
            subtitle={t("webmail.collision_viewing", { name: "Bob Santoso" })}
            icon={<Lock className="h-4 w-4 text-status-warning" />}
            actions={
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-status-success">
                <Users className="h-3 w-3" />
                Live Presence
              </span>
            }
          >
            <div className="mb-3">
              <SharedDraftBar version={1} reviewStatus="draft" />
            </div>
            <div className="space-y-2 mb-3">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="rounded-lg border border-status-warning/30 bg-status-warning/8 p-2.5 text-xs"
                >
                  <p className="font-mono text-[11px] font-semibold text-status-warning break-all">
                    {n.author_email}
                  </p>
                  <p className="mt-1 text-text-primary break-words">{n.body}</p>
                </div>
              ))}
            </div>
            <form
              onSubmit={addInternalNote}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder={t("webmail.internal_note_placeholder")}
                className="flex-1 min-w-0 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-primary"
              />
              <button
                type="submit"
                className="rounded-lg bg-amber-700 hover:bg-amber-800 px-3 py-1.5 text-xs font-medium text-white shrink-0"
              >
                {t("webmail.add_internal_note")}
              </button>
            </form>
          </PanelCard>
        </section>
      </div>

      <Modal
        open={composeOpen}
        title={t("webmail.compose")}
        onClose={() => setComposeOpen(false)}
      >
        <div className="space-y-3">
          <input
            type="text"
            placeholder={t("webmail.to_placeholder")}
            className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary"
          />
          <input
            type="text"
            placeholder={t("webmail.subject_placeholder")}
            className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary"
          />
          <textarea
            rows={5}
            value={draftBody}
            onChange={(e) => setDraftBody(e.target.value)}
            placeholder={t("webmail.attach_files")}
            className="w-full rounded-lg border border-border-subtle bg-bg-elevated p-3 text-xs text-text-primary"
          />
        </div>
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setDraftBody(
                "Thank you for reaching out. We have validated your mail gateway configuration cleanly.",
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle px-3 py-1.5 text-xs text-text-secondary"
          >
            <Sparkles className="h-3.5 w-3.5 text-accent-primary" />
            {t("webmail.ai_draft_helper")}
          </button>
          <button
            type="button"
            onClick={() => setComposeOpen(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-4 py-1.5 text-xs font-medium text-white"
          >
            <Send className="h-3.5 w-3.5" />
            {t("webmail.send_message")}
          </button>
        </div>
      </Modal>
    </div>
  );
};

export default MailWorkspacePage;

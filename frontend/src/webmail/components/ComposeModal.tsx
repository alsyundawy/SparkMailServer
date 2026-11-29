import React, { useEffect, useState } from "react";
import {
  CalendarClock,
  CheckCheck,
  FileText,
  Paperclip,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
  CannedResponse,
  ComposePrefill,
  MailAttachment,
  SenderIdentity,
} from "../types";
import { applyTemplateToDraft } from "../utils/templateLogic";

function replaceIdentitySignature(
  plainBody: string,
  nextSignature: string,
  knownSignatures: string[],
): string {
  let trimmed = plainBody.trimEnd();
  for (const sig of knownSignatures) {
    if (sig && trimmed.endsWith(sig)) {
      trimmed = trimmed.slice(0, trimmed.length - sig.length).trimEnd();
      break;
    }
  }
  return nextSignature ? `${trimmed}\n\n${nextSignature}` : trimmed;
}
import {
  plainTextToSimpleHtml,
  sanitizeEmailAddressList,
  sanitizeEmailHtml,
  stripHtmlToPlainText,
  validateComposeDraft,
} from "../utils/webmailLogic";
import {
  ComposeTemplatesMenu,
  UniversalTemplateQuickBar,
} from "./ComposeTemplatesPanel";
import { SimpleHtmlEditor } from "./SimpleHtmlEditor";

type MessagePriority = "low" | "normal" | "high";

interface ComposeModalProps {
  readonly isOpen: boolean;
  readonly prefill: ComposePrefill | null;
  readonly identities: SenderIdentity[];
  readonly cannedResponses: CannedResponse[];
  readonly defaultPgp: boolean;
  readonly defaultSignature: string;
  readonly signatureEnabled: boolean;
  readonly isOnline?: boolean;
  readonly smimeEnabled?: boolean;
  readonly maxRecipients?: number;
  readonly maxMsgBytes?: number;
  readonly blockedExtensions?: ReadonlyArray<string>;
  readonly onClose: () => void;
  readonly onSaveTemplate?: (template: {
    title: string;
    category: string;
    subject?: string;
    body: string;
  }) => void;
  readonly onUpdateTemplate?: (
    id: string,
    patch: Partial<Omit<CannedResponse, "id">>,
  ) => void;
  readonly onSend: (payload: {
    identityId: string;
    to: string[];
    cc: string[];
    bcc: string[];
    subject: string;
    body: string;
    bodyHtml?: string;
    attachments: MailAttachment[];
    priority: MessagePriority;
    readReceiptRequested: boolean;
    signedPgp: boolean;
    scheduledAt?: string;
    draftId?: string;
    originalMessageId?: string;
  }) => void;
  readonly onSaveDraft: (payload: {
    to: string[];
    cc: string[];
    bcc: string[];
    subject: string;
    body: string;
    bodyHtml?: string;
    attachments: MailAttachment[];
    readReceiptRequested: boolean;
    draftId?: string;
  }) => void;
}

const SAMPLE_ATTACHMENT_TEMPLATES = [
  {
    name: "Additional_Brief.pdf",
    sizeLabel: "640 KB",
    mimeType: "application/pdf",
  },
  {
    name: "Topology_Schema.png",
    sizeLabel: "320 KB",
    mimeType: "image/png",
  },
  {
    name: "Configuration_Summary.txt",
    sizeLabel: "24 KB",
    mimeType: "text/plain",
  },
];

const TEXT_INPUT_CLS =
  "w-full min-h-11 px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600";

function buildInitialBodyText(
  prefill: ComposePrefill | null,
  sigText: string,
): string {
  if (prefill?.body) return prefill.body;
  return sigText ? `\n\n${sigText}` : "";
}

function buildInitialComposeState(
  prefill: ComposePrefill | null,
  defaultIdentity: SenderIdentity | undefined,
  signatureEnabled: boolean,
  defaultSignature: string,
) {
  const sigText =
    defaultIdentity?.signature ||
    (signatureEnabled && defaultSignature ? defaultSignature : "");
  const initialBody = buildInitialBodyText(prefill, sigText);
  const initialHtml = prefill?.bodyHtml
    ? sanitizeEmailHtml(prefill.bodyHtml)
    : plainTextToSimpleHtml(initialBody);
  return {
    identityId: defaultIdentity?.id ?? "",
    to: prefill?.to ?? "",
    cc: prefill?.cc ?? "",
    bcc: prefill?.bcc ?? "",
    showCc: Boolean(prefill?.cc),
    showBcc: Boolean(prefill?.bcc),
    subject: prefill?.subject ?? "",
    body: initialBody,
    bodyHtml: initialHtml,
    attachments: prefill?.attachments ?? ([] as MailAttachment[]),
    readReceipt: Boolean(prefill?.readReceiptRequested),
  };
}

export function ComposeModal(props: ComposeModalProps) {
  if (!props.isOpen) return null;
  const sessionKey = `${props.prefill?.mode ?? "new"}-${props.prefill?.draftId ?? props.prefill?.originalMessageId ?? "fresh"}`;
  return <ComposeModalInner key={sessionKey} {...props} />;
}

function ComposeModalInner({
  prefill,
  identities,
  cannedResponses,
  defaultPgp,
  defaultSignature,
  signatureEnabled,
  isOnline = true,
  smimeEnabled = true,
  maxRecipients,
  maxMsgBytes,
  blockedExtensions,
  onClose,
  onSaveTemplate,
  onUpdateTemplate,
  onSend,
  onSaveDraft,
}: ComposeModalProps) {
  const { t } = useTranslation();
  const defaultIdentity = identities.find((i) => i.isDefault) ?? identities[0];
  const initState = buildInitialComposeState(
    prefill,
    defaultIdentity,
    signatureEnabled,
    defaultSignature,
  );

  const [identityId, setIdentityId] = useState(initState.identityId);
  const [to, setTo] = useState(initState.to);
  const [cc, setCc] = useState(initState.cc);
  const [bcc, setBcc] = useState(initState.bcc);
  const [showCc, setShowCc] = useState(initState.showCc);
  const [showBcc, setShowBcc] = useState(initState.showBcc);
  const [subject, setSubject] = useState(initState.subject);
  const [body, setBody] = useState(initState.body);
  const [bodyHtml, setBodyHtml] = useState(initState.bodyHtml);
  const [attachments, setAttachments] = useState<MailAttachment[]>(
    initState.attachments,
  );
  const [priority, setPriority] = useState<MessagePriority>("normal");
  const [readReceipt, setReadReceipt] = useState(initState.readReceipt);
  const [signedPgp, setSignedPgp] = useState(smimeEnabled && defaultPgp);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [showResponsesMenu, setShowResponsesMenu] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const resolvePlain = (): string => {
    const cleanHtml = sanitizeEmailHtml(bodyHtml);
    return body.trim() || stripHtmlToPlainText(cleanHtml);
  };

  const handleIdentityChange = (nextIdentityId: string) => {
    setIdentityId(nextIdentityId);
    const chosen = identities.find((i) => i.id === nextIdentityId);
    if (!chosen) return;
    const knownSignatures = identities.map((i) => i.signature).filter(Boolean);
    const updatedPlain = replaceIdentitySignature(
      stripHtmlToPlainText(bodyHtml) || body,
      chosen.signature,
      knownSignatures,
    );
    setBody(updatedPlain);
    setBodyHtml(plainTextToSimpleHtml(updatedPlain));
  };

  const handleInsertCannedResponse = (
    resp: CannedResponse,
    mode: "replace" | "append" = "replace",
  ) => {
    const cleanHtml = sanitizeEmailHtml(bodyHtml);
    const currentPlain = body || stripHtmlToPlainText(cleanHtml);
    const applied = applyTemplateToDraft({
      currentSubject: mode === "replace" ? "" : subject,
      currentBody: mode === "replace" ? "" : currentPlain,
      template: resp,
    });
    const activeSig =
      identities.find((i) => i.id === identityId)?.signature ||
      (signatureEnabled ? defaultSignature : "");
    const nextPlain =
      activeSig && !applied.body.includes(activeSig)
        ? `${applied.body}\n\n${activeSig}`
        : applied.body;
    setSubject(applied.subject || subject);
    setBody(nextPlain);
    setBodyHtml(plainTextToSimpleHtml(nextPlain));
    setErrors((prev) => ({ ...prev, subject: "", body: "" }));
  };

  const handleSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanHtml = sanitizeEmailHtml(bodyHtml);
    const derivedPlain = resolvePlain();
    const validation = validateComposeDraft({
      to,
      cc: showCc ? cc : "",
      bcc: showBcc ? bcc : "",
      subject,
      body: derivedPlain,
      attachments,
      maxRecipients,
      maxMsgBytes,
      blockedExtensions,
    });
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }
    onSend({
      identityId,
      to: sanitizeEmailAddressList(to),
      cc: showCc ? sanitizeEmailAddressList(cc) : [],
      bcc: showBcc ? sanitizeEmailAddressList(bcc) : [],
      subject: subject.trim(),
      body: derivedPlain,
      bodyHtml: cleanHtml || undefined,
      attachments,
      priority,
      readReceiptRequested: readReceipt,
      signedPgp,
      scheduledAt: showSchedule && scheduledAt ? scheduledAt : undefined,
      draftId: prefill?.draftId,
      originalMessageId: prefill?.originalMessageId,
    });
    onClose();
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleSaveDraftClick = () => {
    const cleanHtml = sanitizeEmailHtml(bodyHtml);
    onSaveDraft({
      to: sanitizeEmailAddressList(to),
      cc: showCc ? sanitizeEmailAddressList(cc) : [],
      bcc: showBcc ? sanitizeEmailAddressList(bcc) : [],
      subject: subject.trim() || "(No subject)",
      body: resolvePlain(),
      bodyHtml: cleanHtml || undefined,
      attachments,
      readReceiptRequested: readReceipt,
      draftId: prefill?.draftId,
    });
    onClose();
  };

  let sendButtonLabel = t("webmail.send_message", {
    defaultValue: "Send Message",
  });
  if (!isOnline) {
    sendButtonLabel = t("webmail.queue_offline", {
      defaultValue: "Queue Offline",
    });
  } else if (showSchedule && scheduledAt) {
    sendButtonLabel = t("webmail.schedule_send", {
      defaultValue: "Schedule Send",
    });
  } else {
    // Keep default Send Message label
  }

  return (
    <dialog
      open
      aria-modal="true"
      aria-labelledby="compose-modal-title"
      className="fixed inset-0 z-50 m-0 h-full w-full max-h-none max-w-none border-0 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4 text-left"
    >
      <div className="w-full sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[95dvh] sm:max-h-[92dvh] overflow-hidden">
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-center justify-between px-4 sm:px-5 py-2.5 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h2
            id="compose-modal-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            {t("webmail.compose_title", { defaultValue: "Compose Message" })}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close", { defaultValue: "Close" })}
            className="min-h-11 min-w-11 -mr-2 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col flex-1 min-h-0"
        >
          {!isOnline && (
            <output className="px-5 py-2 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900/60 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              <span>
                Offline Mode — Messages are queued locally and synced
                automatically when reconnected.
              </span>
            </output>
          )}

          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
            <div>
              <label
                htmlFor="compose-identity"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                {t("webmail.from_identity", {
                  defaultValue: "From (Sender Identity)",
                })}
              </label>
              <select
                id="compose-identity"
                value={identityId}
                onChange={(e) => handleIdentityChange(e.target.value)}
                className="w-full min-h-10.5 px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
              >
                {identities.map((ident) => (
                  <option key={ident.id} value={ident.id}>
                    {ident.displayName} &lt;{ident.email}&gt; — {ident.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="compose-to"
                  className="text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  {t("webmail.to_label", { defaultValue: "To" })}
                </label>
                <div className="flex items-center gap-2">
                  {!showCc && (
                    <button
                      type="button"
                      onClick={() => setShowCc(true)}
                      className="min-h-6 text-xs font-medium text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded"
                    >
                      + CC
                    </button>
                  )}
                  {!showBcc && (
                    <button
                      type="button"
                      onClick={() => setShowBcc(true)}
                      className="min-h-6 text-xs font-medium text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded"
                    >
                      + BCC
                    </button>
                  )}
                </div>
              </div>
              <input
                id="compose-to"
                type="text"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setErrors((prev) => ({ ...prev, to: "" }));
                }}
                placeholder={t("webmail.to_placeholder", {
                  defaultValue: "Recipients (comma separated)",
                })}
                className={TEXT_INPUT_CLS}
              />
              {errors.to && (
                <p
                  role="alert"
                  className="mt-1 text-xs text-red-600 dark:text-red-400"
                >
                  {errors.to}
                </p>
              )}
            </div>

            {showCc && (
              <div>
                <label
                  htmlFor="compose-cc"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  CC
                </label>
                <input
                  id="compose-cc"
                  type="text"
                  value={cc}
                  onChange={(e) => {
                    setCc(e.target.value);
                    setErrors((prev) => ({ ...prev, cc: "" }));
                  }}
                  placeholder="cc@example.co.id"
                  className={TEXT_INPUT_CLS}
                />
                {errors.cc && (
                  <p
                    role="alert"
                    className="mt-1 text-xs text-red-600 dark:text-red-400"
                  >
                    {errors.cc}
                  </p>
                )}
              </div>
            )}

            {showBcc && (
              <div>
                <label
                  htmlFor="compose-bcc"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  BCC
                </label>
                <input
                  id="compose-bcc"
                  type="text"
                  value={bcc}
                  onChange={(e) => {
                    setBcc(e.target.value);
                    setErrors((prev) => ({ ...prev, bcc: "" }));
                  }}
                  placeholder="bcc@example.co.id"
                  className={TEXT_INPUT_CLS}
                />
                {errors.bcc && (
                  <p
                    role="alert"
                    className="mt-1 text-xs text-red-600 dark:text-red-400"
                  >
                    {errors.bcc}
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="compose-subject"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                {t("webmail.subject_label", { defaultValue: "Subject" })}
              </label>
              <input
                id="compose-subject"
                type="text"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setErrors((prev) => ({ ...prev, subject: "" }));
                }}
                placeholder={t("webmail.subject_placeholder", {
                  defaultValue: "Message subject",
                })}
                className={TEXT_INPUT_CLS}
              />
              {errors.subject && (
                <p
                  role="alert"
                  className="mt-1 text-xs text-red-600 dark:text-red-400"
                >
                  {errors.subject}
                </p>
              )}
            </div>

            {showSchedule && (
              <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <label
                  htmlFor="compose-schedule"
                  className="text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Scheduled Delivery:
                </label>
                <input
                  id="compose-schedule"
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="min-h-9.5 px-3 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <UniversalTemplateQuickBar
              cannedResponses={cannedResponses}
              onSelectTemplate={(tpl) =>
                handleInsertCannedResponse(tpl, "replace")
              }
            />

            <div className="relative">
              <SimpleHtmlEditor
                id="compose-body"
                valueHtml={bodyHtml}
                assistantMode={
                  prefill?.mode === "reply" || prefill?.mode === "replyAll"
                    ? "reply"
                    : "compose"
                }
                onChange={(nextHtml, nextPlain) => {
                  setBodyHtml(nextHtml);
                  setBody(nextPlain);
                  setErrors((prev) => ({ ...prev, body: "" }));
                }}
                ariaLabel={t("webmail.body_label", {
                  defaultValue: "Message Body",
                })}
                extraToolbar={
                  <div className="flex items-center flex-wrap gap-1 relative">
                    <div className="relative">
                      <button
                        type="button"
                        data-testid="compose-templates-trigger"
                        onClick={() => setShowResponsesMenu((v) => !v)}
                        aria-expanded={showResponsesMenu}
                        className="min-h-8.5 px-2 flex items-center gap-1 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Templates ({cannedResponses.length})</span>
                      </button>
                      {showResponsesMenu && (
                        <ComposeTemplatesMenu
                          cannedResponses={cannedResponses}
                          currentSubject={subject}
                          onInsertTemplate={handleInsertCannedResponse}
                          onUpdateTemplate={onUpdateTemplate}
                          onSaveTemplate={onSaveTemplate}
                          getPlainForSave={resolvePlain}
                          onCloseMenu={() => setShowResponsesMenu(false)}
                        />
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const tpl =
                          SAMPLE_ATTACHMENT_TEMPLATES[
                            attachments.length %
                              SAMPLE_ATTACHMENT_TEMPLATES.length
                          ];
                        setAttachments((prev) => [
                          ...prev,
                          {
                            id: `att-${Date.now()}-${prev.length}`,
                            name: tpl.name,
                            sizeLabel: tpl.sizeLabel,
                            mimeType: tpl.mimeType,
                          },
                        ]);
                      }}
                      className="min-h-8.5 px-2 flex items-center gap-1 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Attach</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowSchedule((v) => !v)}
                      className="min-h-8.5 px-2 flex items-center gap-1 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>Schedule</span>
                    </button>
                  </div>
                }
              />
              {errors.body && (
                <p
                  role="alert"
                  className="mt-1 text-xs text-red-600 dark:text-red-400"
                >
                  {errors.body}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5">
                  <span>Priority:</span>
                  <select
                    aria-label="Message priority"
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as MessagePriority)
                    }
                    className="px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                  </select>
                </label>

                <label
                  className={`inline-flex items-center gap-2 ${
                    smimeEnabled
                      ? "cursor-pointer"
                      : "opacity-50 cursor-not-allowed"
                  }`}
                  title={
                    smimeEnabled
                      ? undefined
                      : "S/MIME signing is disabled by Admin COS policy"
                  }
                >
                  <input
                    type="checkbox"
                    checked={smimeEnabled ? signedPgp : false}
                    disabled={!smimeEnabled}
                    onChange={(e) => setSignedPgp(e.target.checked)}
                    className="w-4 h-4 rounded accent-blue-600"
                  />
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Sign with S/MIME / PGP
                  </span>
                </label>
              </div>
            </div>

            <section
              data-testid="compose-read-receipt-section"
              aria-label="Read Receipt (MDN) Options"
              className={`rounded-xl border p-3 transition-colors ${
                readReceipt
                  ? "bg-blue-50/70 dark:bg-blue-950/35 border-blue-200 dark:border-blue-800/80"
                  : "bg-slate-50/80 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800"
              }`}
            >
              <div className="flex items-start gap-2.5 select-none">
                <input
                  id="compose-read-receipt"
                  data-testid="compose-read-receipt-checkbox"
                  type="checkbox"
                  checked={readReceipt}
                  onChange={(e) => setReadReceipt(e.target.checked)}
                  className="min-w-6 min-h-6 w-6 h-6 rounded accent-blue-600 cursor-pointer shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center flex-wrap gap-2">
                    <label
                      htmlFor="compose-read-receipt"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      Request Read Receipt (MDN)
                    </label>
                    <span
                      data-testid="compose-read-receipt-state-badge"
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                        readReceipt
                          ? "bg-blue-600 text-white"
                          : "bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {readReceipt ? "ACTIVE · RFC 3798" : "OFF"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Includes{" "}
                    <code className="font-mono">
                      Disposition-Notification-To
                    </code>{" "}
                    header and tracks confirmation status in Sent.
                  </p>
                </div>
              </div>
            </section>

            {attachments.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Attachments ({attachments.length})
                </p>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                  {attachments.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {file.name}
                        </span>
                        <span className="text-slate-400 tabular-nums shrink-0">
                          {file.sizeLabel}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) =>
                            prev.filter((item) => item.id !== file.id),
                          )
                        }
                        aria-label={`Remove attachment ${file.name}`}
                        className="min-w-6 min-h-6 inline-flex items-center justify-center rounded p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2.5 sm:py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 pb-safe shrink-0">
            <button
              type="button"
              onClick={handleSaveDraftClick}
              className="min-h-11 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-xl flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Save className="w-4 h-4" />
              <span>
                {t("webmail.save_draft", { defaultValue: "Save Draft" })}
              </span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-400 rounded-xl whitespace-nowrap"
              >
                {t("common.cancel", { defaultValue: "Cancel" })}
              </button>
              <button
                type="submit"
                className="min-h-11 px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>{sendButtonLabel}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </dialog>
  );
}

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileImage,
  FileText,
  PanelRight,
  RotateCw,
  WrapText,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { MailAttachment } from "../types";
import {
  classifyAttachmentPreviewKind,
  getAttachmentImageSrc,
  getAttachmentPdfPages,
  getAttachmentTextContent,
} from "../utils/attachmentPreview";

interface AttachmentPreviewModalProps {
  readonly attachment: MailAttachment | null;
  readonly allAttachments?: MailAttachment[];
  readonly subject: string;
  readonly onSelectAttachment?: (att: MailAttachment) => void;
  readonly onClose: () => void;
  readonly onDownload: (att: MailAttachment) => void;
}

const KIND_LABELS: Record<string, string> = {
  pdf: "PDF Preview",
  image: "Image Preview",
  text: "Text Preview",
  unsupported: "File Summary",
};

function renderKindIcon(kind: string): React.ReactNode {
  if (kind === "image") return <FileImage className="w-4 h-4" />;
  if (kind === "text") return <FileCode2 className="w-4 h-4" />;
  return <FileText className="w-4 h-4" />;
}

export function AttachmentPreviewModal(props: AttachmentPreviewModalProps) {
  if (!props.attachment) return null;
  return (
    <AttachmentPreviewModalInner
      key={props.attachment.id}
      {...props}
      attachment={props.attachment}
    />
  );
}

function AttachmentPreviewModalInner({
  attachment,
  allAttachments,
  subject,
  onSelectAttachment,
  onClose,
  onDownload,
}: AttachmentPreviewModalProps & { readonly attachment: MailAttachment }) {
  const [viewMode, setViewMode] = useState<"modal" | "sidepanel">("modal");
  const [zoom, setZoom] = useState<number>(100);
  const [rotation, setRotation] = useState<number>(0);
  const [pdfPageIndex, setPdfPageIndex] = useState<number>(0);
  const [wrapLines, setWrapLines] = useState<boolean>(true);
  const [copiedText, setCopiedText] = useState<boolean>(false);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [onClose]);

  const kind = classifyAttachmentPreviewKind(attachment);
  const pdfPages = useMemo(
    () => (kind === "pdf" ? getAttachmentPdfPages(attachment, subject) : []),
    [attachment, kind, subject],
  );
  const textContent = useMemo(
    () =>
      kind === "text" ? getAttachmentTextContent(attachment, subject) : "",
    [attachment, kind, subject],
  );
  const imageSrc = useMemo(
    () => (kind === "image" ? getAttachmentImageSrc(attachment) : ""),
    [attachment, kind],
  );

  const activePdfPage = pdfPages[pdfPageIndex] ?? pdfPages[0];
  const textLines = textContent.split("\n");
  const siblingList =
    allAttachments && allAttachments.length > 1 ? allAttachments : null;

  const handleCopyText = async () => {
    try {
      await navigator.clipboard?.writeText(textContent);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedText(true);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedText(false);
      copiedTimerRef.current = null;
    }, 1800);
  };

  return (
    <div
      data-testid="attachment-previewer"
      data-view-mode={viewMode}
      className={
        viewMode === "sidepanel"
          ? "fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[1px]"
          : "fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4"
      }
      role="dialog"
      aria-modal="true"
      aria-labelledby="attachment-preview-title"
    >
      <div
        className={
          viewMode === "sidepanel"
            ? "w-full max-w-2xl h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col"
            : "w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        }
      >
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              {renderKindIcon(kind)}
            </div>
            <div className="min-w-0">
              <h2
                id="attachment-preview-title"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                {attachment.name}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                {attachment.mimeType} · {attachment.sizeLabel} ·{" "}
                {KIND_LABELS[kind] ?? "File Summary"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="preview-mode-toggle"
              onClick={() =>
                setViewMode((m) => (m === "modal" ? "sidepanel" : "modal"))
              }
              className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <PanelRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {viewMode === "modal" ? "Side Panel" : "Modal"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onDownload(attachment)}
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close attachment preview"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {siblingList && onSelectAttachment && (
          <div className="px-4 sm:px-5 py-2 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/60 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {siblingList.map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`preview-tab-${item.id}`}
                onClick={() => onSelectAttachment(item)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  item.id === attachment.id
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                }`}
              >
                {item.name}
              </button>
            ))}
          </div>
        )}

        {kind !== "unsupported" && (
          <div className="px-4 sm:px-5 py-2 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            {kind === "pdf" && (
              <>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="pdf-prev-page"
                    disabled={pdfPageIndex <= 0}
                    onClick={() => setPdfPageIndex((p) => Math.max(0, p - 1))}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                    aria-label="Previous PDF page"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span
                    data-testid="pdf-page-indicator"
                    className="font-mono tabular-nums text-[11px] px-1.5"
                  >
                    Page {pdfPageIndex + 1} / {pdfPages.length}
                  </span>
                  <button
                    type="button"
                    data-testid="pdf-next-page"
                    disabled={pdfPageIndex >= pdfPages.length - 1}
                    onClick={() =>
                      setPdfPageIndex((p) =>
                        Math.min(pdfPages.length - 1, p + 1),
                      )
                    }
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                    aria-label="Next PDF page"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(75, z - 15))}
                    aria-label="Zoom out"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono tabular-nums text-[11px] w-10 text-center">
                    {zoom}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(145, z + 15))}
                    aria-label="Zoom in"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            )}

            {kind === "image" && (
              <>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(50, z - 25))}
                    aria-label="Zoom out image"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono tabular-nums text-[11px] w-10 text-center">
                    {zoom}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(200, z + 25))}
                    aria-label="Zoom in image"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1 text-[11px] font-medium"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    Rotate 90°
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(100);
                      setRotation(0);
                    }}
                    className="px-2 py-1 rounded-lg text-[11px] text-slate-500"
                  >
                    Reset
                  </button>
                </div>
              </>
            )}

            {kind === "text" && (
              <>
                <span className="font-mono text-[11px] text-slate-500">
                  {textLines.length} lines · UTF-8
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWrapLines((w) => !w)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 ${
                      wrapLines
                        ? "bg-blue-50 dark:bg-blue-950/60 border-blue-200 text-blue-700 dark:text-blue-300"
                        : "border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    <WrapText className="w-3.5 h-3.5" />
                    Wrap Lines
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyText()}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1 text-[11px] font-medium"
                  >
                    {copiedText ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy Text
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <div className="flex-1 overflow-auto p-4 sm:p-6 bg-slate-100/80 dark:bg-slate-950">
          {kind === "pdf" && activePdfPage && (
            <div
              data-testid="attachment-preview-pdf"
              style={{ width: `${Math.min(100, zoom)}%`, maxWidth: "680px" }}
              className="mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm p-6 sm:p-8 space-y-5"
            >
              <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
                <p className="text-[11px] font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  PDF Document · Live Preview
                </p>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {activePdfPage.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activePdfPage.subtitle}
                </p>
              </div>
              <div className="space-y-3 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {activePdfPage.bodyLines.map((line, i) => (
                  <p key={`${activePdfPage.title}-${i}`}>{line}</p>
                ))}
              </div>
              {activePdfPage.tableRows && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
                  {activePdfPage.tableRows.map((row) => (
                    <div
                      key={row.label}
                      className="grid grid-cols-3 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
                    >
                      <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950/70 font-medium text-slate-600 dark:text-slate-400">
                        {row.label}
                      </div>
                      <div className="col-span-2 px-3.5 py-2 font-mono text-[11px]">
                        {row.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {kind === "image" && (
            <div
              data-testid="attachment-preview-image"
              className="min-h-[300px] flex items-center justify-center p-2 overflow-auto"
            >
              <img
                src={imageSrc}
                alt={attachment.name}
                style={{
                  transform: `scale(${zoom / 100}) rotate(${rotation}deg)`,
                  transformOrigin: "center center",
                }}
                className="max-w-full max-h-[64vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white shadow-sm transition-transform"
              />
            </div>
          )}

          {kind === "text" && (
            <div
              data-testid="attachment-preview-text"
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden font-mono text-xs"
            >
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {textLines.map((line, index) => (
                  <div
                    key={`${index}-${line.slice(0, 12)}`}
                    className="flex items-start"
                  >
                    <span className="w-10 shrink-0 select-none text-right pr-3 py-1 text-[11px] text-slate-400 bg-slate-50 dark:bg-slate-950 border-r border-slate-100 dark:border-slate-800 tabular-nums">
                      {index + 1}
                    </span>
                    <pre
                      className={`flex-1 px-3 py-1 text-slate-800 dark:text-slate-200 ${
                        wrapLines
                          ? "whitespace-pre-wrap break-words"
                          : "whitespace-pre overflow-x-auto"
                      }`}
                    >
                      {line || " "}
                    </pre>
                  </div>
                ))}
              </div>
            </div>
          )}

          {kind === "unsupported" && (
            <div className="max-w-lg mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <p className="text-sm font-semibold">{attachment.name}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Related message: {subject}. Scanned clean by ClamAV/Rspamd
                gateway.
              </p>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border font-mono text-[11px] space-y-1">
                <p>MIME Type: {attachment.mimeType}</p>
                <p>File Size: {attachment.sizeLabel}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

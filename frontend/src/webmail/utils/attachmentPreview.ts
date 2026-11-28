import type { MailAttachment } from "../types";

export type AttachmentPreviewKind = "pdf" | "image" | "text" | "unsupported";

export interface PdfPreviewPage {
  pageNumber: number;
  title: string;
  subtitle: string;
  bodyLines: string[];
  tableRows?: Array<{ label: string; value: string }>;
  footer: string;
}

export function classifyAttachmentPreviewKind(
  att: MailAttachment,
): AttachmentPreviewKind {
  const mime = (att.mimeType || "").toLowerCase();
  const name = (att.name || "").toLowerCase();

  if (mime === "application/pdf" || name.endsWith(".pdf")) {
    return "pdf";
  }
  if (
    mime.startsWith("image/") ||
    /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(name)
  ) {
    return "image";
  }
  if (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    /\.(txt|log|md|csv|json|xml|eml|conf|yaml|yml)$/i.test(name)
  ) {
    return "text";
  }
  return "unsupported";
}

export function getAttachmentPdfPages(
  att: MailAttachment,
  subject: string,
): PdfPreviewPage[] {
  const baseTitle = att.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ");
  return [
    {
      pageNumber: 1,
      title: baseTitle,
      subtitle: `Dokumen Lampiran · ${subject}`,
      bodyLines: [
        "Dokumen ini ditampilkan langsung melalui penampil PDF internal Webmail tanpa perlu mengunduh berkas terlebih dahulu.",
        "Ringkasan Eksekutif: Verifikasi kesiapan layanan email korporat, enkripsi transport TLS 1.3, serta protokol sinkronisasi IMAP IDLE, CalDAV, CardDAV, dan ActiveSync telah diselesaikan sesuai standar operasional.",
      ],
      tableRows: [
        { label: "Nama Berkas", value: att.name },
        { label: "Ukuran & Tipe", value: `${att.sizeLabel} · ${att.mimeType}` },
        {
          label: "Status Verifikasi",
          value: "Bersih (ClamAV / Amavisd Sandbox)",
        },
        { label: "Klasifikasi", value: "Internal Korporat — Read-Only" },
      ],
      footer: "Halaman 1 dari 2 · Pratinjau PDF Internal",
    },
    {
      pageNumber: 2,
      title: "Daftar Tindak Lanjut & Parameter Teknis",
      subtitle: baseTitle,
      bodyLines: [
        "1. Validasi replikasi klaster penyimpanan mailbox dan retensi arsip 3 tahun berjalan stabil.",
        "2. Pengujian failover edge proxy IMAP/SMTP (port 993 & 587) selesai dengan downtime 0 detik.",
        "3. Panduan pemakaian fitur utas percakapan, filter Sieve terjadwal, dan akses offline telah disiapkan untuk seluruh tim.",
      ],
      tableRows: [
        { label: "Jendela Pemeliharaan", value: "Sabtu, 22:00 – 23:30 WIB" },
        {
          label: "Penanggung Jawab",
          value: "Divisi Infrastruktur & Operasi TI",
        },
      ],
      footer: "Halaman 2 dari 2 · Akhir Dokumen",
    },
  ];
}

export function getAttachmentTextContent(
  att: MailAttachment,
  subject: string,
): string {
  if (att.previewText && att.previewText.trim().length > 0) {
    return att.previewText;
  }
  return [
    `# ${att.name}`,
    `# Terkait surat: ${subject}`,
    `# Tipe MIME: ${att.mimeType} (${att.sizeLabel})`,
    "",
    "[2026-11-27 14:20:05 WIB] INFO  IMAP IDLE listener aktif di port 993 (TLS 1.3)",
    "[2026-11-27 14:20:18 WIB] INFO  CalDAV & CardDAV endpoint /dav/ merespons 200 OK (14 ms)",
    "[2026-11-27 14:21:02 WIB] INFO  ActiveSync EAS heartbeat sinkronisasi stabil",
    "[2026-11-27 14:22:45 WIB] INFO  ManageSieve daemon port 4190 siap menerima aturan terjadwal",
    "",
    "Catatan: Konten teks ini dapat disalin atau diperiksa langsung tanpa mengunduh berkas.",
  ].join("\n");
}

export function getAttachmentImageSrc(att: MailAttachment): string {
  if (att.previewImageUrl && att.previewImageUrl.trim().length > 0) {
    return att.previewImageUrl;
  }
  const safeLabel = att.name.replace(/[<>&"']/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="480" viewBox="0 0 840 480">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f8fafc"/>
      <stop offset="100%" stop-color="#eff6ff"/>
    </linearGradient>
  </defs>
  <rect width="840" height="480" rx="18" fill="url(#bg)"/>
  <rect x="28" y="28" width="784" height="424" rx="14" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
  <text x="56" y="74" font-family="system-ui, sans-serif" font-size="20" font-weight="700" fill="#0f172a">Topologi Klaster Webmail &amp; Sinkronisasi Real-Time</text>
  <text x="56" y="98" font-family="monospace" font-size="13" fill="#64748b">${safeLabel} · ${att.sizeLabel}</text>
  <rect x="56" y="138" width="190" height="104" rx="12" fill="#eff6ff" stroke="#2563eb" stroke-width="2"/>
  <text x="151" y="182" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" font-weight="700" fill="#1d4ed8">Edge Proxy TLS 1.3</text>
  <text x="151" y="206" text-anchor="middle" font-family="monospace" font-size="12" fill="#334155">IMAP 993 · SMTP 587</text>
  <line x1="246" y1="190" x2="322" y2="190" stroke="#2563eb" stroke-width="2.5"/>
  <rect x="324" y="138" width="210" height="104" rx="12" fill="#ecfdf5" stroke="#059669" stroke-width="2"/>
  <text x="429" y="182" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" font-weight="700" fill="#047857">Klaster SparkMail</text>
  <text x="429" y="206" text-anchor="middle" font-family="monospace" font-size="12" fill="#334155">ActiveSync · Sieve</text>
  <line x1="534" y1="190" x2="606" y2="190" stroke="#059669" stroke-width="2.5"/>
  <rect x="608" y="138" width="176" height="104" rx="12" fill="#f5f3ff" stroke="#7c3aed" stroke-width="2"/>
  <text x="696" y="182" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" font-weight="700" fill="#6d28d9">Webmail GUI</text>
  <text x="696" y="206" text-anchor="middle" font-family="monospace" font-size="12" fill="#334155">Push &lt; 18ms</text>
  <rect x="56" y="286" width="728" height="122" rx="12" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1.5"/>
  <text x="80" y="324" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#0f172a">Metrik Uji Failover Infrastruktur</text>
  <text x="80" y="354" font-family="monospace" font-size="13" fill="#047857">● Uptime Klaster: 99.99%   ● Downtime Failover: 0 detik</text>
  <text x="80" y="382" font-family="monospace" font-size="13" fill="#1d4ed8">● CalDAV / CardDAV Latency: 14 ms   ● Antivirus: ClamAV OK</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

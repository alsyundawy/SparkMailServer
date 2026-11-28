import type {
  ActiveSessionDevice,
  AppPasswordItem,
  BriefcaseFile,
  CalendarEvent,
  CalendarSource,
  CannedResponse,
  Contact,
  CustomContactGroup,
  CustomFolder,
  MailAccount,
  MailMessage,
  MailTag,
  NoteItem,
  SenderIdentity,
  SieveFilterRule,
  SmartFolder,
  SyncLogEntry,
  SyncSettings,
  TaskItem,
  UserProfile,
} from "../types";

export const AVATAR_PATHS: Record<string, string | undefined> = {};

const EMAIL_REIHAN = "reihan.pratama@nusantara-mail.co.id";
const NAME_REIHAN = "Reihan Pratama";
const ORG_NUSANTARA = "PT Nusantara Teknologi Mandiri";
const TAG_PRIORITY = "tag-priority";
const TAG_PRODUCT = "tag-product";
const TAG_FINANCE = "tag-finance";
const TAG_CLIENT = "tag-client";
const ACC_PRIMARY = "acc-primary";
const EMAIL_NADIA = "nadia.kusuma@nusantara-mail.co.id";
const NAME_NADIA = "Nadia Kusuma";
const EMAIL_BUDI = "budi.santoso@nusantara-mail.co.id";
const NAME_BUDI = "Budi Santoso";
const EMAIL_CLARA_CORP = "clara.wijaya@nusantara-mail.co.id";
const NAME_CLARA = "Clara Wijaya";
const EMAIL_DIMAS_EXT = "dimas@arsitek-digital.id";
const NAME_DIMAS = "Dimas Mahendra";
const EMAIL_ARSITEKTUR = "arsitektur@nusantara-mail.co.id";
const EMAIL_SITI = "siti.rahmawati@nusantara-mail.co.id";
const HOST_MAIL_NUSANTARA = "mail.nusantara-mail.co.id";
const DATE_2026_11_27 = "2026-11-27";
const DATE_2026_11_28 = "2026-11-28";
const DATE_2026_11_30 = "2026-11-30";
const DATE_2026_12_01 = "2026-12-01";
const CITY_JAKARTA = "Jakarta Selatan, ID";
const LOC_JKT_SELATAN = "Jakarta Selatan";
const GROUP_MIGRASI_ZIMBRA = "group:migrasi-zimbra";
const GROUP_KOMITE_ANGGARAN = "group:komite-anggaran";
const CAT_BALASAN_UMUM = "Balasan Umum";
const CAT_DRAF_UNIVERSAL = "Draf Universal";

export const INITIAL_USER_PROFILE: UserProfile = {
  name: NAME_REIHAN,
  email: EMAIL_REIHAN,
  role: "Arsitek Sistem & Produk",
  organization: ORG_NUSANTARA,
  quotaUsedMb: 4280,
  quotaTotalMb: 15360, // 15 GB
};

export const INITIAL_TAGS: MailTag[] = [
  { id: TAG_PRIORITY, name: "Prioritas", color: "#DC2626" },
  { id: TAG_PRODUCT, name: "Tim Produk", color: "#2563EB" },
  { id: TAG_FINANCE, name: "Keuangan", color: "#059669" },
  { id: TAG_CLIENT, name: "Klien Utama", color: "#D97706" },
];

export const INITIAL_MESSAGES: MailMessage[] = [
  {
    id: "msg-101",
    accountId: ACC_PRIMARY,
    folder: "inbox",
    senderName: NAME_NADIA,
    senderEmail: EMAIL_NADIA,
    recipients: [EMAIL_REIHAN],
    cc: [EMAIL_BUDI],
    subject: "Finalisasi Migrasi Zimbra 10 & Skema Sinkronisasi ActiveSync",
    snippet:
      "Halo Reihan, dokumen kesiapan klaster IMAP/CalDAV untuk pembaruan akhir pekan ini sudah siap ditinjau...",
    bodyHtml:
      '<img src="https://tracker.external.example/pixel.png" alt="tracker" /><script>window.__xss_executed = true;</script><p>Halo Reihan,</p><p>Dokumen kesiapan klaster IMAP, CalDAV, dan Exchange ActiveSync untuk pembaruan Zimbra akhir pekan ini sudah selesai kami verifikasi bersama tim infrastruktur.</p>',
    body: `Halo Reihan,

Dokumen kesiapan klaster IMAP, CalDAV, dan Exchange ActiveSync untuk pembaruan Zimbra akhir pekan ini sudah selesai kami verifikasi bersama tim infrastruktur.

Beberapa poin penting yang perlu persetujuan Anda sebelum jadwal jendela pemeliharaan:
1. Aktivasi sinkronisasi push real-time berbasis WebSocket & IMAP IDLE untuk seluruh akun eksekutif.
2. Pembaruan sertifikat TLS 1.3 pada gateway mail.nusantara-mail.co.id (port 993 & 587).
3. Verifikasi kuota Briefcase sebesar 15 GB per pengguna dengan retensi arsip 3 tahun.

Silakan tinjau berkas lampiran terlampir dan konfirmasi sebelum pukul 17:00 WIB hari ini.

Salam hangat,
Nadia Kusuma`,
    timestamp: "2026-11-27T14:25:00+07:00",
    isRead: false,
    isStarred: true,
    tagIds: [TAG_PRIORITY, TAG_PRODUCT],
    priority: "high",
    signedPgp: true,
    readReceiptRequested: true,
    attachments: [
      {
        id: "att-1",
        name: "Checklist_Migrasi_Zimbra10.pdf",
        sizeLabel: "1,8 MB",
        mimeType: "application/pdf",
      },
      {
        id: "att-2",
        name: "Diagram_Cluster_Zimbra.svg",
        sizeLabel: "245 KB",
        mimeType: "image/svg+xml",
      },
      {
        id: "att-2b",
        name: "Log_Failover_ActiveSync.txt",
        sizeLabel: "18 KB",
        mimeType: "text/plain",
        previewText: `[2026-11-27 14:15:02 WIB] INFO  Memulai simulasi failover klaster Zimbra 10\n[2026-11-27 14:15:03 WIB] INFO  Edge proxy TLS 1.3 memindahkan trafik IMAP:993 ke node-2\n[2026-11-27 14:15:03 WIB] OK    Replikasi Redis session terverifikasi (latensi 16 ms)\n[2026-11-27 14:15:04 WIB] OK    ActiveSync EAS & CalDAV /dav/ merespons 200 OK\n[2026-11-27 14:15:05 WIB] DONE  Total downtime: 0 detik — siap untuk jendela pemeliharaan.`,
      },
    ],
    replies: [
      {
        id: "rep-1",
        senderName: NAME_BUDI,
        senderEmail: EMAIL_BUDI,
        timestamp: "2026-11-27T15:02:00+07:00",
        body: "Sebagai tambahan, uji beban pada server staging menunjukkan latensi sinkronisasi CalDAV dan CardDAV turun 42% setelah optimasi cache.",
      },
    ],
  },
  {
    id: "msg-101b",
    accountId: "acc-arch",
    folder: "inbox",
    senderName: NAME_BUDI,
    senderEmail: EMAIL_BUDI,
    recipients: [EMAIL_ARSITEKTUR, EMAIL_REIHAN],
    subject: "Re: Finalisasi Migrasi Zimbra 10 & Skema Sinkronisasi ActiveSync",
    snippet:
      "Update dari tim infrastruktur: simulasi failover cluster IMAP/ActiveSync selesai dengan downtime 0 detik...",
    body: `Halo Reihan dan Nadia,

Update dari tim infrastruktur: simulasi failover cluster IMAP/ActiveSync selesai dengan downtime 0 detik.

Ringkasan verifikasi akhir:
- Sertifikat TLS 1.3 sudah terpasang pada edge proxy.
- Replikasi Redis session untuk webmail & WebSocket Push stabil di bawah 18 ms.

Siap dijalankan pada jendela pemeliharaan Sabtu pukul 22:00 WIB.`,
    bodyHtml: `<p>Halo Reihan dan Nadia,</p><p>Update dari tim infrastruktur: simulasi <strong>failover cluster IMAP/ActiveSync</strong> selesai dengan <em>downtime 0 detik</em>.</p><ul><li>Sertifikat <strong>TLS 1.3</strong> sudah terpasang pada edge proxy.</li><li>Replikasi Redis session untuk webmail &amp; WebSocket Push stabil di bawah 18 ms.</li></ul><p>Siap dijalankan pada jendela pemeliharaan Sabtu pukul 22:00 WIB.</p>`,
    timestamp: "2026-11-27T15:18:00+07:00",
    isRead: false,
    isStarred: false,
    tagIds: [TAG_PRIORITY, TAG_PRODUCT],
    signedPgp: true,
    attachments: [],
  },
  {
    id: "msg-102",
    accountId: ACC_PRIMARY,
    folder: "inbox",
    senderName: NAME_CLARA,
    senderEmail: EMAIL_CLARA_CORP,
    recipients: [EMAIL_REIHAN],
    subject: "Persetujuan Anggaran Lisensi Mail Server & Penyimpanan Q1 2027",
    snippet:
      "Berikut ringkasan efisiensi biaya lisensi email korporat untuk kuartal pertama tahun depan...",
    body: `Halo Reihan,

Terima kasih atas proyeksi kapasitas yang dikirim minggu lalu. Tim Keuangan telah meninjau proposal perpanjangan lisensi server mail dan penambahan penyimpanan terenkripsi untuk Q1 2027.

Secara keseluruhan, anggaran sebesar Rp 148.500.000 telah disetujui secara prinsip. Mohon konfirmasi rincian jumlah akun aktif divisi operasional agar proses penerbitan PO dapat diselesaikan Senin pagi.

Terima kasih,
Clara Wijaya
Manajer Keuangan`,
    timestamp: "2026-11-27T11:40:00+07:00",
    isRead: false,
    isStarred: false,
    tagIds: [TAG_FINANCE],
    attachments: [
      {
        id: "att-3",
        name: "Ringkasan_Anggaran_Q1_2027.pdf",
        sizeLabel: "920 KB",
        mimeType: "application/pdf",
      },
    ],
    isFlagged: true,
  },
  {
    id: "msg-102b",
    folder: "inbox",
    senderName: NAME_CLARA,
    senderEmail: EMAIL_CLARA_CORP,
    recipients: [EMAIL_REIHAN],
    subject:
      "Re: Persetujuan Anggaran Lisensi Mail Server & Penyimpanan Q1 2027",
    snippet:
      "Tambahan singkat: tim pengadaan sudah menyiapkan draf PO #PO-2027-019 menunggu tanda tangan digital...",
    body: `Tambahan singkat Pak Reihan,

Tim pengadaan sudah menyiapkan draf PO #PO-2027-019 dan tinggal menunggu konfirmasi jumlah lisensi aktif divisi operasional.

Salam,
Clara`,
    timestamp: "2026-11-27T13:05:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TAG_FINANCE],
    attachments: [],
  },
  {
    id: "msg-103",
    folder: "inbox",
    senderName: NAME_BUDI,
    senderEmail: EMAIL_BUDI,
    recipients: [EMAIL_REIHAN],
    subject: "Hasil Uji Navigasi Sentuh & Responsivitas Webmail Mobile",
    snippet:
      "Tim QA baru saja menyelesaikan pengujian gestur geser dan navigasi ibu jari pada iOS dan Android...",
    body: `Halo Reihan,

Tim QA telah menyelesaikan pengujian antarmuka sentuh untuk template Webmail GUI Client pada perangkat iPhone, iPad, dan Android layar kecil.

Hasil pengujian:
- Gestur geser kanan/kiri pada daftar surat merespons stabil tanpa konflik gulir vertikal.
- Area sentuh tombol navigasi bawah dan toolbar membaca sudah memenuhi standar minimal 44px.
- Sinkronisasi otomatis setelah perangkat kembali daring berjalan tanpa duplikasi pesan.

Siap dilanjutkan ke tahap rilis internal Senin depan.

Salam,
Budi Santoso`,
    timestamp: "2026-11-27T09:12:00+07:00",
    isRead: true,
    isStarred: true,
    tagIds: [TAG_PRODUCT],
    attachments: [],
  },
  {
    id: "msg-104",
    accountId: "acc-arch",
    folder: "inbox",
    senderName: NAME_DIMAS,
    senderEmail: EMAIL_DIMAS_EXT,
    recipients: [EMAIL_ARSITEKTUR, EMAIL_REIHAN],
    subject: "Undangan Demo Integrasi Kalender CalDAV & Buku Alamat Korporat",
    snippet:
      "Apakah Anda tersedia hari Selasa pukul 10:00 WIB untuk sesi demo integrasi bersama tim klien?",
    body: `Selamat siang Pak Reihan,

Kami dari PT Arsitek Digital sangat antusias melihat pembaruan antarmuka webmail Zimbra yang sedang dikembangkan.

Apakah Bapak berkenan menjadwalkan sesi demo singkat pada hari Selasa, 1 Desember 2026 pukul 10:00 WIB untuk menunjukkan fitur kalender multi-lapis, sinkronisasi CardDAV, serta pengelolaan berkas Briefcase kepada tim TI kami?

Mohon kabari bila jadwal tersebut sesuai.

Hormat kami,
Dimas Mahendra
Kepala Operasional TI`,
    timestamp: "2026-11-26T16:45:00+07:00",
    isRead: false,
    isStarred: false,
    tagIds: [TAG_CLIENT],
    hasRemoteImages: true,
    attachments: [],
  },
  {
    id: "msg-110",
    accountId: "acc-ops",
    folder: "inbox",
    senderName: "Pemantau Klaster MailOps",
    senderEmail: "alert-noc@nusantara-mail.co.id",
    recipients: ["mailops@nusantara-mail.co.id"],
    subject: "Status Sinkronisasi Relay SMTP & Antrean Postfix Klaster Jakarta",
    snippet:
      "Laporan telemetri harian: 142.800 surat terkirim dengan rata-rata waktu antrean 120 ms...",
    body: `Halo Tim MailOps Gateway,

Laporan telemetri harian klaster edge.nusantara-mail.co.id:
- Throughput harian: 142.800 pesan keluar/masuk terverifikasi DKIM & SPF.
- Rata-rata latensi antrean Postfix/LMTP: 120 ms.
- Kapasitas penyimpanan spool: 24% terpakai.

Tidak ada tindakan darurat yang diperlukan sebelum jadwal pemeliharaan akhir pekan.`,
    timestamp: "2026-11-27T15:30:00+07:00",
    isRead: false,
    isStarred: false,
    tagIds: [TAG_PRODUCT],
    signedPgp: true,
    attachments: [],
  },
  {
    id: "msg-105",
    folder: "inbox",
    senderName: "Siti Rahmawati",
    senderEmail: EMAIL_SITI,
    recipients: [EMAIL_REIHAN],
    subject: "Notulen Rapat Mingguan Divisi Teknologi — 25 November",
    snippet:
      "Terlampir catatan rapat mingguan beserta daftar tindak lanjut untuk masing-masing PIC...",
    body: `Halo semuanya,

Berikut notulen rapat mingguan Divisi Teknologi hari Rabu lalu. Seluruh daftar tugas telah disinkronkan ke modul Tugas agar setiap PIC dapat memantau progres tenggat masing-masing.

Poin utama:
- Target migrasi antarmuka baru selesai sebelum pertengahan Desember.
- Panduan konfigurasi IMAP/SMTP & ActiveSync mandiri disiapkan di Briefcase.

Terima kasih,
Siti Rahmawati`,
    timestamp: "2026-11-25T17:10:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TAG_PRODUCT],
    attachments: [
      {
        id: "att-4",
        name: "Notulen_Divisi_Teknologi_25Nov.docx",
        sizeLabel: "310 KB",
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      },
    ],
  },
  {
    id: "msg-106",
    folder: "sent",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [EMAIL_NADIA],
    subject: "Re: Spesifikasi Desain Minimalis Webmail GUI Client",
    snippet:
      "Sudah saya perbarui panduan tipografi dan tata letak tiga panel responsif sesuai masukan tim...",
    body: `Halo Nadia,

Sudah saya perbarui spesifikasi desain minimalis untuk Webmail GUI Client. Fokus utama kali ini adalah kebersihan hierarki baca, kontras tinggi untuk mode terang maupun gelap, serta dukungan sentuhan penuh di perangkat tablet dan ponsel.

Mohon tinjau kembali saat rapat siang ini.

Salam,
Reihan`,
    timestamp: "2026-11-26T13:20:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TAG_PRODUCT],
    readReceiptRequested: true,
    readReceiptStatus: "confirmed",
    readReceiptConfirmedAt: "2026-11-26T13:42:00+07:00",
    attachments: [],
  },
  {
    id: "msg-106b",
    folder: "sent",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [EMAIL_CLARA_CORP],
    subject: "Rincian Kuota Akun Operasional untuk Penerbitan PO Q1 2027",
    snippet:
      "Halo Clara, berikut daftar 240 akun aktif divisi operasional untuk finalisasi PO lisensi...",
    body: `Halo Clara,

Berikut daftar 240 akun aktif divisi operasional beserta alokasi kuota Briefcase 15 GB per akun untuk finalisasi PO lisensi Q1 2027.

Mohon konfirmasi tanda terima baca setelah dokumen ini diterima tim pengadaan.

Salam,
Reihan Pratama`,
    timestamp: "2026-11-27T10:15:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TAG_FINANCE],
    readReceiptRequested: true,
    readReceiptStatus: "pending",
    attachments: [],
  },
  {
    id: "msg-107",
    folder: "drafts",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [EMAIL_DIMAS_EXT],
    subject: "Konfirmasi Jadwal Demo Integrasi CalDAV & CardDAV",
    snippet:
      "Selamat sore Pak Dimas, jadwal hari Selasa pukul 10:00 WIB sangat sesuai bagi kami...",
    body: `Selamat sore Pak Dimas,

Jadwal hari Selasa, 1 Desember 2026 pukul 10:00 WIB sangat sesuai bagi kami. Kami akan mengirimkan undangan kalender beserta tautan ruang rapat daring setelah konfirmasi daftar peserta dari pihak Bapak.

Salam hormat,
Reihan Pratama`,
    timestamp: "2026-11-27T13:05:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TAG_CLIENT],
    attachments: [],
  },
  {
    id: "msg-draft-1",
    folder: "drafts",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [],
    subject: "Undangan Rapat Koordinasi: [Topik Pertemuan]",
    snippet:
      "Sehubungan dengan rencana pembahasan [Topik Pertemuan], kami mengundang Bapak/Ibu/Rekan untuk hadir...",
    body: `Yth. [Nama Penerima / Tim],

Sehubungan dengan rencana pembahasan [Topik Pertemuan], kami mengundang Bapak/Ibu/Rekan untuk hadir pada pertemuan yang akan dilaksanakan pada:

- Hari/Tanggal: [Hari, Tanggal]
- Waktu: [Jam Mulai] – [Jam Selesai] WIB
- Tempat/Tautan: [Ruang Rapat / Tautan Konferensi]
- Agenda: [Ringkasan Agenda]

Mohon konfirmasi kehadiran Anda. Terima kasih.

Salam hormat,
Reihan Pratama`,
    timestamp: "2026-11-27T12:50:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TAG_PRODUCT],
    attachments: [],
  },
  {
    id: "msg-draft-2",
    folder: "drafts",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [],
    subject: "Pengiriman Dokumen: [Nama Dokumen / Laporan]",
    snippet:
      "Melalui email ini kami mengirimkan berkas [Nama Dokumen / Laporan] untuk keperluan peninjauan...",
    body: `Halo [Nama Penerima],

Melalui email ini kami mengirimkan berkas [Nama Dokumen / Laporan] untuk periode/keperluan [Keterangan]. Dokumen lengkap telah kami lampirkan pada pesan ini.

Silakan tinjau berkas tersebut dan sampaikan apabila terdapat hal yang perlu disesuaikan.

Terima kasih atas perhatian dan kerja samanya.

Salam,
Reihan Pratama`,
    timestamp: "2026-11-27T12:40:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [],
    attachments: [],
  },
  {
    id: "msg-draft-3",
    folder: "drafts",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [],
    subject: "Proposal Kerja Sama & Penawaran: [Judul Proposal]",
    snippet:
      "Kami bermaksud mengajukan proposal kerja sama terkait [Bidang / Topik Kerja Sama] yang dirancang untuk...",
    body: `Yth. [Nama Penerima],
[Jabatan / Nama Instansi]

Perkenalkan, kami bermaksud mengajukan proposal kerja sama terkait [Bidang / Topik Kerja Sama] yang dirancang untuk mendukung kebutuhan [Tujuan Utama].

Rincian ruang lingkup, manfaat, serta estimasi pelaksanaan telah kami rangkum dalam dokumen terlampir. Kami sangat terbuka untuk menjadwalkan sesi diskusi singkat pada waktu yang nyaman bagi Anda.

Hormat kami,
Reihan Pratama`,
    timestamp: "2026-11-27T12:30:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TAG_CLIENT],
    attachments: [],
  },
  {
    id: "msg-draft-4",
    folder: "drafts",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [],
    subject: "Tindak Lanjut & Pembaruan Status: [Nama Proyek / Kegiatan]",
    snippet:
      "Saya ingin menindaklanjuti perkembangan terbaru mengenai [Nama Proyek / Kegiatan] yang telah kita bahas...",
    body: `Halo [Nama Penerima],

Semoga Anda dalam keadaan baik. Saya ingin menindaklanjuti perkembangan terbaru mengenai [Nama Proyek / Kegiatan] yang telah kita bahas sebelumnya.

Ringkasan progres saat ini:
1. Tahap selesai: [Rincian]
2. Tahap berjalan: [Rincian]
3. Kebutuhan konfirmasi: [Rincian]

Mohon masukannya agar langkah berikutnya dapat berjalan sesuai jadwal. Terima kasih.

Salam,
Reihan Pratama`,
    timestamp: "2026-11-27T12:20:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TAG_PRODUCT],
    attachments: [],
  },
  {
    id: "msg-draft-5",
    folder: "drafts",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [],
    subject: "Permohonan Persetujuan: [Nama Pengajuan / Dokumen]",
    snippet:
      "Bersama email ini kami mengajukan permohonan persetujuan untuk [Nama Pengajuan] dengan rincian singkat...",
    body: `Yth. [Nama Pimpinan / Penyetuju],

Bersama email ini kami mengajukan permohonan persetujuan untuk [Nama Pengajuan] dengan rincian singkat sebagai berikut:

- Tujuan Pengajuan: [Tujuan]
- Estimasi Nilai / Sumber Daya: [Rincian]
- Target Pelaksanaan: [Tanggal]

Dokumen pendukung telah kami sertakan pada lampiran. Mohon arahan dan persetujuan Bapak/Ibu. Terima kasih.

Hormat kami,
Reihan Pratama`,
    timestamp: "2026-11-27T12:10:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TAG_PRIORITY],
    attachments: [],
  },
  {
    id: "msg-draft-6",
    folder: "drafts",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [],
    subject: "Pemberitahuan: [Judul Pengumuman / Kebijakan]",
    snippet:
      "Melalui pesan ini kami informasikan bahwa mulai tanggal [Tanggal Efektif], akan diberlakukan...",
    body: `Yth. Seluruh Rekan Tim,

Melalui pesan ini kami informasikan bahwa mulai tanggal [Tanggal Efektif], akan diberlakukan [Isi Pengumuman / Pembaruan Kegiatan].

Hal-hal utama yang perlu diperhatikan:
- [Poin Penting 1]
- [Poin Penting 2]

Apabila terdapat pertanyaan lebih lanjut, silakan menghubungi [Kontak Penanggung Jawab]. Terima kasih atas perhatiannya.

Salam,
Reihan Pratama`,
    timestamp: "2026-11-27T12:00:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [],
    attachments: [],
  },
  {
    id: "msg-draft-7",
    folder: "drafts",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [],
    subject: "Permohonan Informasi & Data: [Topik Kebutuhan]",
    snippet:
      "Dalam rangka penyusunan [Nama Kegiatan / Laporan], kami memohon bantuan Anda untuk dapat memberikan data...",
    body: `Halo [Nama Penerima],

Dalam rangka penyusunan [Nama Kegiatan / Laporan], kami memohon bantuan Anda untuk dapat memberikan data atau informasi terkait:

1. [Data/Informasi Pertama]
2. [Data/Informasi Kedua]

Kami sangat berterima kasih apabila informasi tersebut dapat kami terima sebelum [Hari/Tanggal].

Salam,
Reihan Pratama`,
    timestamp: "2026-11-27T11:50:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [],
    attachments: [],
  },
  {
    id: "msg-draft-8",
    folder: "drafts",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [],
    subject:
      "Faktur & Rincian Tagihan #[Nomor Invoice] — [Nama Layanan/Proyek]",
    snippet:
      "Terima kasih atas kepercayaan dan kerja sama yang terjalin. Bersama email ini kami lampirkan faktur...",
    body: `Yth. [Nama Penerima / Bagian Keuangan],

Terima kasih atas kepercayaan dan kerja sama yang terjalin. Bersama email ini kami lampirkan faktur (invoice) nomor #[Nomor Invoice] untuk [Nama Layanan/Pekerjaan] dengan rincian:

- Jumlah Tagihan: [Nominal]
- Jatuh Tempo: [Tanggal Jatuh Tempo]

Mohon konfirmasi setelah pembayaran dilakukan. Terima kasih.

Hormat kami,
Reihan Pratama`,
    timestamp: "2026-11-27T11:30:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TAG_FINANCE],
    attachments: [],
  },
  {
    id: "msg-draft-9",
    folder: "drafts",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [],
    subject:
      "Permohonan Izin / Cuti: [Nama Lengkap] ([Tanggal Mulai] – [Tanggal Selesai])",
    snippet:
      "Melalui email ini saya mengajukan permohonan izin/cuti selama [Jumlah Hari] hari kerja...",
    body: `Yth. [Nama Atasan / HRD],

Melalui email ini saya mengajukan permohonan izin/cuti selama [Jumlah Hari] hari kerja, terhitung mulai tanggal [Tanggal Mulai] hingga [Tanggal Selesai], dikarenakan [Alasan Singkat].

Selama periode tersebut, tugas mendesak telah dikoordinasikan bersama [Nama Rekan Pengganti] dan saya tetap dapat dihubungi untuk hal-hal darurat.

Demikian permohonan ini saya sampaikan. Terima kasih atas pengertian dan persetujuannya.

Hormat saya,
Reihan Pratama`,
    timestamp: "2026-11-27T11:20:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [],
    attachments: [],
  },
  {
    id: "msg-draft-10",
    folder: "drafts",
    senderName: NAME_REIHAN,
    senderEmail: EMAIL_REIHAN,
    recipients: [],
    subject: "Perkenalan & Peluang Kolaborasi — [Nama Anda / Organisasi]",
    snippet:
      "Perkenalkan, saya [Nama Anda] dari [Nama Perusahaan/Instansi] bermaksud menjajaki peluang kolaborasi...",
    body: `Halo [Nama Penerima],

Perkenalkan, saya [Nama Anda] dari [Nama Perusahaan/Instansi]. Saya menghubungi Anda untuk memperkenalkan layanan/inisiatif kami di bidang [Bidang] sekaligus menjajaki peluang kolaborasi yang dapat memberikan nilai tambah bagi kegiatan Anda.

Apabila Anda berkenan, saya ingin berbagi ringkasan singkat atau berdiskusi selama 10–15 menit minggu ini.

Terima kasih atas waktu dan perhatiannya.

Salam hangat,
Reihan Pratama`,
    timestamp: "2026-11-27T11:10:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TAG_CLIENT],
    attachments: [],
  },
  {
    id: "msg-108",
    folder: "archive",
    senderName: "Divisi Keamanan Informasi",
    senderEmail: "secops@nusantara-mail.co.id",
    recipients: [EMAIL_REIHAN],
    subject: "Laporan Audit Keamanan DKIM, SPF, dan DMARC Oktober 2026",
    snippet:
      "Seluruh domain korporat lulus verifikasi autentikasi email 100% tanpa anomali pengiriman...",
    body: `Ringkasan Audit Keamanan Email:
- SPF Record: Valid (Pass 99.9%)
- DKIM 2048-bit Signing: Aktif pada seluruh relay keluar
- DMARC Policy: p=reject aktif tanpa penolakan palsu.

Laporan lengkap tersimpan di arsip kepatuhan tahunan.`,
    timestamp: "2026-11-10T10:00:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [],
    attachments: [],
  },
  {
    id: "msg-109",
    folder: "trash",
    senderName: "Buletin Vendor Lama",
    senderEmail: "noreply@vendor-arsip.example",
    recipients: [EMAIL_REIHAN],
    subject: "Pembaruan Katalog Perangkat Keras Kuartal Lalu",
    snippet:
      "Katalog perangkat jaringan dan server periode Q3 telah tersedia...",
    body: "Katalog perangkat jaringan dan server periode Q3 telah tersedia untuk diunduh melalui portal mitra.",
    timestamp: "2026-11-04T08:15:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [],
    attachments: [],
  },
];

export const INITIAL_CALENDARS: CalendarSource[] = [
  { id: "cal-work", name: "Kalender Kerja", color: "#2563EB", visible: true },
  { id: "cal-team", name: "Rapat Tim Produk", color: "#059669", visible: true },
  {
    id: "cal-personal",
    name: "Agenda Pribadi",
    color: "#D97706",
    visible: true,
  },
  {
    id: "cal-holiday",
    name: "Hari Libur Nasional",
    color: "#DC2626",
    visible: true,
  },
];

export const INITIAL_EVENTS: CalendarEvent[] = [
  {
    id: "evt-1",
    calendarId: "cal-work",
    title: "Review Kesiapan Migrasi Zimbra 10",
    date: DATE_2026_11_27,
    startTime: "10:00",
    endTime: "11:30",
    location: "Ruang Rapat Merapi Lt. 5 / Video Call",
    attendees: [EMAIL_NADIA, EMAIL_BUDI],
    reminderMinutes: 15,
    description:
      "Verifikasi checklist migrasi IMAP, CalDAV, CardDAV, serta skema rollback.",
  },
  {
    id: "evt-2",
    calendarId: "cal-team",
    title: "Sinkronisasi Desain UI Sentuh Mobile",
    date: DATE_2026_11_27,
    startTime: "14:30",
    endTime: "15:30",
    location: "Studio Produk",
    attendees: [EMAIL_BUDI, EMAIL_SITI],
    reminderMinutes: 10,
    description:
      "Evaluasi gestur geser daftar email dan ergonomi bilah navigasi bawah.",
  },
  {
    id: "evt-3",
    calendarId: "cal-personal",
    title: "Perpanjangan Paspor & Dokumen Pribadi",
    date: DATE_2026_11_28,
    startTime: "09:00",
    endTime: "10:30",
    location: "Kantor Imigrasi Jakarta Selatan",
    attendees: [],
    reminderMinutes: 60,
    description: "Bawa dokumen asli dan bukti antrean daring.",
  },
  {
    id: "evt-4",
    calendarId: "cal-work",
    title: "Finalisasi PO Lisensi Q1 2027 bersama Keuangan",
    date: DATE_2026_11_30,
    startTime: "09:30",
    endTime: "10:30",
    location: "Ruang Keuangan Lt. 3",
    attendees: [EMAIL_CLARA_CORP],
    reminderMinutes: 15,
    description: "Konfirmasi jumlah akun aktif dan kuota penyimpanan korporat.",
  },
  {
    id: "evt-5",
    calendarId: "cal-team",
    title: "Demo Integrasi CalDAV — PT Arsitek Digital",
    date: DATE_2026_12_01,
    startTime: "10:00",
    endTime: "11:00",
    location: "Tautan Konferensi Daring",
    attendees: [EMAIL_DIMAS_EXT, EMAIL_NADIA],
    reminderMinutes: 15,
    description:
      "Demonstrasi kalender multi-sumber, sinkronisasi CardDAV, dan Briefcase.",
  },
  {
    id: "evt-6",
    calendarId: "cal-work",
    title: "Audit Keamanan Bulanan Mail Gateway",
    date: "2026-11-25",
    startTime: "13:00",
    endTime: "14:30",
    location: "Pusat Operasi Jaringan",
    attendees: ["secops@nusantara-mail.co.id"],
    reminderMinutes: 30,
    description: "Evaluasi log SPF, DKIM, DMARC, dan sertifikat TLS.",
  },
  {
    id: "evt-7",
    calendarId: "cal-holiday",
    title: "Hari Raya Natal (Libur Nasional)",
    date: "2026-12-25",
    startTime: "00:00",
    endTime: "23:59",
    attendees: [],
    reminderMinutes: 60,
    description: "Hari libur nasional Republik Indonesia.",
  },
];

export const INITIAL_CUSTOM_CONTACT_GROUPS: CustomContactGroup[] = [
  { id: GROUP_MIGRASI_ZIMBRA, name: "Tim Migrasi Zimbra", color: "#2563EB" },
  { id: GROUP_KOMITE_ANGGARAN, name: "Komite Anggaran Q1", color: "#059669" },
  { id: "group:mitra-vip", name: "Mitra & Vendor VIP", color: "#D97706" },
];

export const INITIAL_CONTACTS: Contact[] = [
  {
    id: "cnt-1",
    name: NAME_NADIA,
    email: EMAIL_NADIA,
    phone: "+62 811 8920 4412",
    company: ORG_NUSANTARA,
    role: "Direktur Rekayasa Perangkat Lunak",
    group: "colleagues",
    customGroupIds: [GROUP_MIGRASI_ZIMBRA, GROUP_KOMITE_ANGGARAN],
    isFavorite: true,
    location: LOC_JKT_SELATAN,
    notes:
      "Penanggung jawab utama migrasi klaster Zimbra & persetujuan arsitektur.",
  },
  {
    id: "cnt-2",
    name: NAME_BUDI,
    email: EMAIL_BUDI,
    phone: "+62 812 7731 9084",
    company: ORG_NUSANTARA,
    role: "Kepala Infrastruktur & Mail Server",
    group: "colleagues",
    customGroupIds: [GROUP_MIGRASI_ZIMBRA],
    isFavorite: true,
    location: LOC_JKT_SELATAN,
    notes: "Admin utama server IMAP/SMTP, ActiveSync, dan performa jaringan.",
  },
  {
    id: "cnt-3",
    name: NAME_CLARA,
    email: EMAIL_CLARA_CORP,
    phone: "+62 813 4429 1120",
    company: ORG_NUSANTARA,
    role: "Manajer Keuangan & Pengadaan",
    group: "colleagues",
    customGroupIds: [GROUP_KOMITE_ANGGARAN],
    isFavorite: true,
    location: "Jakarta Pusat",
    notes: "Koordinasi anggaran lisensi tahunan dan persetujuan PO.",
  },
  {
    id: "cnt-4",
    name: NAME_DIMAS,
    email: EMAIL_DIMAS_EXT,
    phone: "+62 815 6602 3319",
    company: "PT Arsitek Digital Indonesia",
    role: "Kepala Operasional TI",
    group: "clients",
    customGroupIds: ["group:mitra-vip"],
    isFavorite: false,
    location: "Bandung",
    notes: "Klien korporat untuk implementasi Webmail GUI Client & CalDAV.",
  },
  {
    id: "cnt-5",
    name: "Siti Rahmawati",
    email: EMAIL_SITI,
    phone: "+62 817 2045 8810",
    company: ORG_NUSANTARA,
    role: "Koordinator Proyek TI",
    group: "colleagues",
    customGroupIds: [GROUP_MIGRASI_ZIMBRA],
    isFavorite: false,
    location: LOC_JKT_SELATAN,
    notes: "Pengelola notulen rapat mingguan dan jadwal sprint divisi.",
  },
  {
    id: "cnt-6",
    name: "Tim Infrastruktur & Keamanan",
    email: "infra-secops@nusantara-mail.co.id",
    phone: "+62 21 5091 8800",
    company: ORG_NUSANTARA,
    role: "Grup Distribusi (14 Anggota)",
    group: "distribution",
    customGroupIds: [GROUP_MIGRASI_ZIMBRA],
    isFavorite: false,
    location: "Pusat Data Jakarta",
    notes: "Daftar distribusi internal untuk notifikasi pemeliharaan server.",
  },
];

export const INITIAL_TASKS: TaskItem[] = [
  {
    id: "tsk-1",
    title: "Konfirmasi checklist migrasi Zimbra 10 ke Nadia Kusuma",
    dueDate: DATE_2026_11_27,
    priority: "tinggi",
    completed: false,
    category: "Infrastruktur",
    notes:
      "Pastikan port 993 dan 587 serta kebijakan TLS 1.3 sudah divalidasi.",
  },
  {
    id: "tsk-2",
    title: "Kirim rincian akun aktif operasional ke Tim Keuangan",
    dueDate: DATE_2026_11_30,
    priority: "sedang",
    completed: false,
    category: "Administrasi",
    notes: "Dibutuhkan Clara untuk penerbitan PO Q1 2027.",
  },
  {
    id: "tsk-3",
    title: "Siapkan materi demo integrasi CalDAV & Briefcase",
    dueDate: DATE_2026_12_01,
    priority: "tinggi",
    completed: false,
    category: "Klien",
    notes: "Sesi demo bersama PT Arsitek Digital pukul 10:00 WIB.",
  },
  {
    id: "tsk-4",
    title: "Validasi gestur sentuh daftar email di perangkat mobile",
    dueDate: "2026-11-26",
    priority: "rendah",
    completed: true,
    category: "Produk",
    notes: "Sudah diverifikasi bersama Budi dan tim QA.",
  },
];

export const INITIAL_BRIEFCASE_FILES: BriefcaseFile[] = [
  {
    id: "file-1",
    name: "Checklist_Migrasi_Zimbra10.pdf",
    category: "dokumen",
    sizeLabel: "1,8 MB",
    sizeMb: 1.8,
    updatedAt: "2026-11-27T14:20:00+07:00",
    owner: NAME_NADIA,
    sharedWith: [NAME_REIHAN, NAME_BUDI],
    extension: "PDF",
  },
  {
    id: "file-2",
    name: "Dek_Presentasi_Webmail_GUI_Client.pptx",
    category: "presentasi",
    sizeLabel: "6,4 MB",
    sizeMb: 6.4,
    updatedAt: "2026-11-26T18:05:00+07:00",
    owner: NAME_REIHAN,
    sharedWith: ["Tim Produk", "PT Arsitek Digital"],
    extension: "PPTX",
  },
  {
    id: "file-3",
    name: "Panduan_Konfigurasi_IMAP_CalDAV_CardDAV.pdf",
    category: "dokumen",
    sizeLabel: "1,1 MB",
    sizeMb: 1.1,
    updatedAt: "2026-11-24T09:45:00+07:00",
    owner: NAME_BUDI,
    sharedWith: ["Seluruh Karyawan"],
    extension: "PDF",
  },
  {
    id: "file-4",
    name: "Arsip_Audit_DKIM_SPF_Q3_2026.zip",
    category: "arsip",
    sizeLabel: "14,2 MB",
    sizeMb: 14.2,
    updatedAt: "2026-11-10T10:00:00+07:00",
    owner: "Divisi Keamanan Informasi",
    sharedWith: [NAME_REIHAN],
    extension: "ZIP",
  },
];

export const INITIAL_CUSTOM_FOLDERS: CustomFolder[] = [
  { id: "custom:proyek-2027", name: "Proyek 2027" },
  { id: "custom:invoice-po", name: "Invoice & PO" },
  { id: "custom:hrd-internal", name: "HRD & Kebijakan" },
];

export const INITIAL_IDENTITIES: SenderIdentity[] = [
  {
    id: "id-main",
    label: "Akun Utama",
    displayName: NAME_REIHAN,
    email: EMAIL_REIHAN,
    replyTo: EMAIL_REIHAN,
    organization: ORG_NUSANTARA,
    signature:
      "Reihan Pratama\nArsitek Sistem & Produk — PT Nusantara Teknologi Mandiri",
    isDefault: true,
  },
  {
    id: "id-arch",
    label: "Alias Arsitektur TI",
    displayName: "Tim Arsitektur Nusantara",
    email: EMAIL_ARSITEKTUR,
    replyTo: EMAIL_REIHAN,
    organization: "Divisi Teknologi & Infrastruktur",
    signature:
      "Tim Arsitektur Sistem\nPT Nusantara Teknologi Mandiri · mail.nusantara-mail.co.id",
    isDefault: false,
  },
  {
    id: "id-support",
    label: "Alias Layanan Klien",
    displayName: "Dukungan Enterprise Zimbra",
    email: "enterprise-support@nusantara-mail.co.id",
    organization: "Layanan Korporat Nusantara",
    signature:
      "Dukungan Enterprise Zimbra\nJam Operasional: Senin–Jumat 08:00–18:00 WIB",
    isDefault: false,
  },
];

export const INITIAL_CANNED_RESPONSES: CannedResponse[] = [
  {
    id: "resp-1",
    title: "Konfirmasi Terima Dokumen",
    category: CAT_BALASAN_UMUM,
    kind: "reply",
    subject: "Re: Konfirmasi Penerimaan Dokumen",
    body: "Terima kasih atas dokumen yang telah dikirimkan. Berkas sudah kami terima dan sedang dalam proses peninjauan bersama tim terkait. Kami akan memberikan pembaruan maksimal 1×24 jam kerja.",
  },
  {
    id: "resp-2",
    title: "Konfirmasi Jadwal Rapat",
    category: "Kalender",
    kind: "reply",
    subject: "Re: Konfirmasi Undangan & Jadwal Rapat",
    body: "Jadwal rapat yang diajukan sangat sesuai bagi kami. Undangan kalender CalDAV beserta tautan ruang konferensi akan segera dikirimkan ke seluruh peserta.",
  },
  {
    id: "resp-3",
    title: "Respon Pemeliharaan Server",
    category: "Infrastruktur",
    kind: "reply",
    subject: "Re: Pembaruan Status Layanan Mail Server",
    body: "Laporan Anda telah kami catat. Saat ini layanan IMAP, SMTP, CalDAV, dan CardDAV beroperasi normal dan tim infrastruktur terus memantau performa klaster secara berkala.",
  },
  // 15 Universal Reply Templates (Semua Bisa Diedit Kembali)
  {
    id: "resp-reply-1",
    title: "Konfirmasi Penerimaan Email & Tindak Lanjut",
    category: CAT_BALASAN_UMUM,
    kind: "reply",
    subject: "Re: Konfirmasi Penerimaan Pesan",
    body: "Halo,\n\nTerima kasih atas pesan dan informasi yang Anda kirimkan. Email Anda telah kami terima dengan baik dan saat ini sedang kami tindak lanjuti. Kami akan segera menyampaikan kabar terbaru kepada Anda.\n\nSalam,",
  },
  {
    id: "resp-reply-2",
    title: "Persetujuan Proposal / Pengajuan",
    category: "Persetujuan",
    kind: "reply",
    subject: "Re: Persetujuan Pengajuan",
    body: "Halo,\n\nTerima kasih atas pengajuan yang telah disampaikan. Setelah kami tinjau, pengajuan tersebut kami setujui untuk dilanjutkan ke tahap berikutnya sesuai rincian yang terlampir.\n\nSilakan informasikan apabila ada dokumen tambahan yang diperlukan.\n\nSalam,",
  },
  {
    id: "resp-reply-3",
    title: "Permintaan Waktu Tambahan Peninjauan",
    category: "Koordinasi",
    kind: "reply",
    subject: "Re: Peninjauan Dokumen & Permohonan Waktu Tambahan",
    body: "Halo,\n\nTerima kasih atas dokumen yang telah dikirimkan. Saat ini kami masih melakukan peninjauan secara menyeluruh bersama pihak terkait dan membutuhkan sedikit waktu tambahan. Kami akan memberikan tanggapan resmi paling lambat pada [Hari/Tanggal].\n\nTerima kasih atas pengertiannya.",
  },
  {
    id: "resp-reply-4",
    title: "Permohonan Penjadwalan Ulang (Reschedule)",
    category: "Kalender",
    kind: "reply",
    subject: "Re: Permohonan Penjadwalan Ulang Pertemuan",
    body: "Halo,\n\nTerima kasih atas undangan pertemuan yang dikirimkan. Mohon maaf, pada jadwal tersebut terdapat agenda lain yang tidak dapat ditinggalkan. Apakah memungkinkan bila pertemuan dijadwalkan ulang pada [Hari/Tanggal] pukul [Jam]?\n\nMohon konfirmasinya. Terima kasih.",
  },
  {
    id: "resp-reply-5",
    title: "Permintaan Klarifikasi / Informasi Tambahan",
    category: "Koordinasi",
    kind: "reply",
    subject: "Re: Permohonan Klarifikasi & Informasi Tambahan",
    body: "Halo,\n\nTerima kasih atas pembaruan yang diberikan. Agar kami dapat memproses permintaan ini dengan tepat, mohon bantuannya untuk memberikan klarifikasi atau rincian tambahan mengenai:\n1. [Poin Klarifikasi Pertama]\n2. [Poin Klarifikasi Kedua]\n\nKami menunggu kabar dari Anda. Terima kasih.",
  },
  {
    id: "resp-reply-6",
    title: "Penerusan ke Pihak / Divisi Terkait",
    category: CAT_BALASAN_UMUM,
    kind: "reply",
    subject: "Re: Penerusan Pesan ke Tim Terkait",
    body: "Halo,\n\nTerima kasih telah menghubungi kami. Pesan Anda telah kami teruskan kepada [Nama Pihak/Divisi Terkait] yang menangani hal ini secara langsung agar segera mendapatkan tindak lanjut yang sesuai.\n\nSalam hangat,",
  },
  {
    id: "resp-reply-7",
    title: "Konfirmasi Penyelesaian Tugas / Permintaan",
    category: "Tindak Lanjut",
    kind: "reply",
    subject: "Re: Konfirmasi Penyelesaian Permintaan",
    body: "Halo,\n\nKami ingin menginformasikan bahwa permintaan Anda terkait [Topik/Pekerjaan] telah selesai kami kerjakan. Silakan periksa hasilnya pada lampiran atau tautan yang tersedia dan beri tahu kami jika ada penyesuaian yang diperlukan.\n\nTerima kasih.",
  },
  {
    id: "resp-reply-8",
    title: "Konfirmasi Pembayaran / Faktur Diterima",
    category: "Keuangan",
    kind: "reply",
    subject: "Re: Konfirmasi Penerimaan Faktur / Pembayaran",
    body: "Halo,\n\nTerima kasih atas konfirmasi dan dokumen bukti yang dikirimkan. Data pembayaran/faktur Anda telah kami terima dan sedang diverifikasi oleh bagian administrasi keuangan.\n\nBukti resmi akan kami kirimkan segera setelah proses verifikasi selesai.",
  },
  {
    id: "resp-reply-9",
    title: "Penolakan Sopan atas Penawaran / Undangan",
    category: CAT_BALASAN_UMUM,
    kind: "reply",
    subject: "Re: Tanggapan atas Penawaran / Undangan",
    body: "Halo,\n\nTerima kasih banyak atas penawaran dan perhatian yang Anda berikan. Setelah mempertimbangkan kebutuhan dan prioritas kami saat ini, mohon maaf kami belum dapat berpartisipasi atau melanjutkan penawaran tersebut pada periode ini.\n\nSemoga kita dapat bekerja sama di kesempatan mendatang.",
  },
  {
    id: "resp-reply-10",
    title: "Permohonan Maaf atas Keterlambatan Respon",
    category: CAT_BALASAN_UMUM,
    kind: "reply",
    subject: "Re: Tanggapan atas Pesan Anda",
    body: "Halo,\n\nMohon maaf atas keterlambatan kami dalam membalas pesan Anda. Terkait hal yang Anda sampaikan mengenai [Topik], berikut adalah tanggapan dan informasi terbaru dari kami:\n\n[Tulis Tanggapan Anda di Sini]\n\nTerima kasih atas kesabaran dan kerja samanya.",
  },
  {
    id: "resp-reply-11",
    title: "Konfirmasi Revisi Dokumen Selesai",
    category: "Dokumen",
    kind: "reply",
    subject: "Re: Dokumen Hasil Revisi Terbaru",
    body: "Halo,\n\nTerima kasih atas masukan dan catatan perbaikan yang diberikan sebelumnya. Kami telah memperbarui dokumen sesuai poin-poin revisi tersebut dan melampirkan versi terbaru pada email ini.\n\nSilakan ditinjau kembali. Terima kasih.",
  },
  {
    id: "resp-reply-12",
    title: "Balasan Jawaban Pertanyaan Umum (Informasi)",
    category: "Layanan",
    kind: "reply",
    subject: "Re: Informasi yang Anda Butuhkan",
    body: "Halo,\n\nTerima kasih telah menghubungi kami. Menjawab pertanyaan Anda mengenai [Topik Pertanyaan], berikut rincian informasinya:\n- [Informasi 1]\n- [Informasi 2]\n\nApabila masih ada hal yang ingin ditanyakan, silakan balas email ini kapan saja.",
  },
  {
    id: "resp-reply-13",
    title: "Konfirmasi Kehadiran Acara / Undangan",
    category: "Kalender",
    kind: "reply",
    subject: "Re: Konfirmasi Kehadiran Acara",
    body: "Halo,\n\nTerima kasih atas undangan yang diberikan. Melalui email ini saya mengonfirmasi kehadiran pada acara/pertemuan yang akan diselenggarakan pada [Hari, Tanggal] pukul [Jam] di [Lokasi/Tautan].\n\nSampai jumpa pada acara tersebut.",
  },
  {
    id: "resp-reply-14",
    title: "Balasan Tindak Lanjut Pasca Pertemuan",
    category: "Tindak Lanjut",
    kind: "reply",
    subject: "Re: Ringkasan & Tindak Lanjut Pertemuan",
    body: "Halo,\n\nTerima kasih atas diskusi yang produktif pada pertemuan kita. Sebagai tindak lanjut, kami telah mencatat langkah-langkah berikutnya beserta target penyelesaiannya dan akan segera mengoordinasikan pelaksanaannya.\n\nSalam,",
  },
  {
    id: "resp-reply-15",
    title: "Ucapan Terima Kasih & Penutup Kerja Sama",
    category: CAT_BALASAN_UMUM,
    kind: "reply",
    subject: "Re: Apresiasi atas Kerja Sama dan Dukungan",
    body: "Halo,\n\nTerima kasih banyak atas dukungan, komunikasi, dan kerja sama yang sangat baik selama proses ini berlangsung. Kami sangat mengapresiasi kontribusi Anda dan berharap dapat terus menjalin kolaborasi yang positif ke depannya.\n\nSalam hangat,",
  },
  // 10 Universal Draft Templates untuk Membuat Email Baru (Semua Bisa Diedit Kembali)
  {
    id: "draft-tpl-1",
    title: "Draf Undangan Rapat / Koordinasi Universal",
    category: CAT_DRAF_UNIVERSAL,
    kind: "draft",
    subject: "Undangan Rapat Koordinasi: [Topik Pertemuan]",
    body: "Yth. [Nama Penerima / Tim],\n\nSehubungan dengan rencana pembahasan [Topik Pertemuan], kami mengundang Bapak/Ibu/Rekan untuk hadir pada pertemuan yang akan dilaksanakan pada:\n\n- Hari/Tanggal: [Hari, Tanggal]\n- Waktu: [Jam Mulai] – [Jam Selesai] WIB\n- Tempat/Tautan: [Ruang Rapat / Tautan Konferensi]\n- Agenda: [Ringkasan Agenda]\n\nMohon konfirmasi kehadiran Anda. Terima kasih.\n\nSalam hormat,",
  },
  {
    id: "draft-tpl-2",
    title: "Draf Pengiriman Dokumen / Laporan Resmi",
    category: CAT_DRAF_UNIVERSAL,
    kind: "draft",
    subject: "Pengiriman Dokumen: [Nama Dokumen / Laporan]",
    body: "Halo [Nama Penerima],\n\nMelalui email ini kami mengirimkan berkas [Nama Dokumen / Laporan] untuk periode/keperluan [Keterangan]. Dokumen lengkap telah kami lampirkan pada pesan ini.\n\nSilakan tinjau berkas tersebut dan sampaikan apabila terdapat hal yang perlu disesuaikan.\n\nTerima kasih atas perhatian dan kerja samanya.",
  },
  {
    id: "draft-tpl-3",
    title: "Draf Pengajuan Proposal / Penawaran Kerja Sama",
    category: CAT_DRAF_UNIVERSAL,
    kind: "draft",
    subject: "Proposal Kerja Sama & Penawaran: [Judul Proposal]",
    body: "Yth. [Nama Penerima],\n[Jabatan / Nama Instansi]\n\nPerkenalkan, kami bermaksud mengajukan proposal kerja sama terkait [Bidang / Topik Kerja Sama] yang dirancang untuk mendukung kebutuhan [Tujuan Utama].\n\nRincian ruang lingkup, manfaat, serta estimasi pelaksanaan telah kami rangkum dalam dokumen terlampir. Kami sangat terbuka untuk menjadwalkan sesi diskusi singkat pada waktu yang nyaman bagi Anda.\n\nHormat kami,",
  },
  {
    id: "draft-tpl-4",
    title: "Draf Tindak Lanjut (Follow-Up) Status Pekerjaan",
    category: CAT_DRAF_UNIVERSAL,
    kind: "draft",
    subject: "Tindak Lanjut & Pembaruan Status: [Nama Proyek / Kegiatan]",
    body: "Halo [Nama Penerima],\n\nSemoga Anda dalam keadaan baik. Saya ingin menindaklanjuti perkembangan terbaru mengenai [Nama Proyek / Kegiatan] yang telah kita bahas sebelumnya.\n\nRingkasan progres saat ini:\n1. Tahap selesai: [Rincian]\n2. Tahap berjalan: [Rincian]\n3. Kebutuhan konfirmasi: [Rincian]\n\nMohon masukannya agar langkah berikutnya dapat berjalan sesuai jadwal. Terima kasih.",
  },
  {
    id: "draft-tpl-5",
    title: "Draf Permohonan Persetujuan (Approval Request)",
    category: CAT_DRAF_UNIVERSAL,
    kind: "draft",
    subject: "Permohonan Persetujuan: [Nama Pengajuan / Dokumen]",
    body: "Yth. [Nama Pimpinan / Penyetuju],\n\nBersama email ini kami mengajukan permohonan persetujuan untuk [Nama Pengajuan] dengan rincian singkat sebagai berikut:\n\n- Tujuan Pengajuan: [Tujuan]\n- Estimasi Nilai / Sumber Daya: [Rincian]\n- Target Pelaksanaan: [Tanggal]\n\nDokumen pendukung telah kami sertakan pada lampiran. Mohon arahan dan persetujuan Bapak/Ibu. Terima kasih.",
  },
  {
    id: "draft-tpl-6",
    title: "Draf Pengumuman / Pemberitahuan Internal",
    category: CAT_DRAF_UNIVERSAL,
    kind: "draft",
    subject: "Pemberitahuan: [Judul Pengumuman / Kebijakan]",
    body: "Yth. Seluruh Rekan Tim,\n\nMelalui pesan ini kami informasikan bahwa mulai tanggal [Tanggal Efektif], akan diberlakukan [Isi Pengumuman / Pembaruan Kegiatan].\n\nHal-hal utama yang perlu diperhatikan:\n- [Poin Penting 1]\n- [Poin Penting 2]\n\nApabila terdapat pertanyaan lebih lanjut, silakan menghubungi [Kontak Penanggung Jawab]. Terima kasih atas perhatiannya.",
  },
  {
    id: "draft-tpl-7",
    title: "Draf Permohonan Informasi / Permintaan Data",
    category: CAT_DRAF_UNIVERSAL,
    kind: "draft",
    subject: "Permohonan Informasi & Data: [Topik Kebutuhan]",
    body: "Halo [Nama Penerima],\n\nDalam rangka penyusunan [Nama Kegiatan / Laporan], kami memohon bantuan Anda untuk dapat memberikan data atau informasi terkait:\n\n1. [Data/Informasi Pertama]\n2. [Data/Informasi Kedua]\n\nKami sangat berterima kasih apabila informasi tersebut dapat kami terima sebelum [Hari/Tanggal].\n\nSalam,",
  },
  {
    id: "draft-tpl-8",
    title: "Draf Pengiriman Tagihan / Pengingat Pembayaran",
    category: CAT_DRAF_UNIVERSAL,
    kind: "draft",
    subject:
      "Faktur & Rincian Tagihan #[Nomor Invoice] — [Nama Layanan/Proyek]",
    body: "Yth. [Nama Penerima / Bagian Keuangan],\n\nTerima kasih atas kepercayaan dan kerja sama yang terjalin. Bersama email ini kami lampirkan faktur (invoice) nomor #[Nomor Invoice] untuk [Nama Layanan/Pekerjaan] dengan rincian:\n\n- Jumlah Tagihan: [Nominal]\n- Jatuh Tempo: [Tanggal Jatuh Tempo]\n\nMohon konfirmasi setelah pembayaran dilakukan. Terima kasih.",
  },
  {
    id: "draft-tpl-9",
    title: "Draf Permohonan Cuti / Izin Tidak Masuk",
    category: CAT_DRAF_UNIVERSAL,
    kind: "draft",
    subject:
      "Permohonan Izin / Cuti: [Nama Lengkap] ([Tanggal Mulai] – [Tanggal Selesai])",
    body: "Yth. [Nama Atasan / HRD],\n\nMelalui email ini saya mengajukan permohonan izin/cuti selama [Jumlah Hari] hari kerja, terhitung mulai tanggal [Tanggal Mulai] hingga [Tanggal Selesai], dikarenakan [Alasan Singkat].\n\nSelama periode tersebut, tugas mendesak telah dikoordinasikan bersama [Nama Rekan Pengganti] dan saya tetap dapat dihubungi untuk hal-hal darurat.\n\nDemikian permohonan ini saya sampaikan. Terima kasih atas pengertian dan persetujuannya.",
  },
  {
    id: "draft-tpl-10",
    title: "Draf Perkenalan Profesional & Kolaborasi Baru",
    category: CAT_DRAF_UNIVERSAL,
    kind: "draft",
    subject: "Perkenalan & Peluang Kolaborasi — [Nama Anda / Organisasi]",
    body: "Halo [Nama Penerima],\n\nPerkenalkan, saya [Nama Anda] dari [Nama Perusahaan/Instansi]. Saya menghubungi Anda untuk memperkenalkan layanan/inisiatif kami di bidang [Bidang] sekaligus menjajaki peluang kolaborasi yang dapat memberikan nilai tambah bagi kegiatan Anda.\n\nApabila Anda berkenan, saya ingin berbagi ringkasan singkat atau berdiskusi selama 10–15 menit minggu ini.\n\nTerima kasih atas waktu dan perhatiannya.\n\nSalam hangat,",
  },
];

export const INITIAL_SIEVE_RULES: SieveFilterRule[] = [
  {
    id: "sieve-1",
    name: "Tandai Email Keuangan Otomatis",
    enabled: true,
    field: "subject",
    contains: "Anggaran",
    actionType: "apply_tag",
    actionValue: TAG_FINANCE,
  },
  {
    id: "sieve-2",
    name: "Prioritaskan Migrasi Zimbra",
    enabled: true,
    field: "subject",
    contains: "Zimbra",
    actionType: "star",
    schedule: {
      enabled: true,
      mode: "time_of_day",
      startTime: "08:00",
      endTime: "17:00",
      daysOfWeek: [1, 2, 3, 4, 5],
    },
  },
  {
    id: "sieve-3",
    name: "Arsipkan Notulen Selama Cuti",
    enabled: true,
    field: "subject",
    contains: "Notulen",
    actionType: "move_folder",
    actionValue: "archive",
    schedule: {
      enabled: true,
      mode: "date_range",
      startDate: "2026-12-20",
      endDate: "2026-12-31",
    },
  },
];

export const INITIAL_NOTES: NoteItem[] = [
  {
    id: "note-1",
    title: "Checklist Port Zimbra & Roundcube Gateway",
    content:
      "IMAP SSL: 993\nSMTP Submission: 587 (STARTTLS)\nCalDAV / CardDAV: 443 (/dav/)\nActiveSync EAS: 443 (/Microsoft-Server-ActiveSync)\nSieve ManageSieve: 4190",
    color: "#2563EB",
    pinned: true,
    updatedAt: "2026-11-27T13:15:00+07:00",
  },
  {
    id: "note-2",
    title: "Poin Presentasi Demo PT Arsitek Digital",
    content:
      "- Tunjukkan tata letak 3 panel vs panel bawah (gaya Zimbra & Roundcube)\n- Uji filter Sieve otomatis dan identitas pengirim ganda\n- Demo ekspor .eml dan vCard .vcf",
    color: "#059669",
    pinned: true,
    updatedAt: "2026-11-26T17:40:00+07:00",
  },
  {
    id: "note-3",
    title: "Daftar Verifikasi SPF / DKIM / DMARC",
    content:
      "Pastikan selector DKIM 2048-bit aktif di DNS sebelum pergantian relay utama akhir pekan ini.",
    color: "#D97706",
    pinned: false,
    updatedAt: "2026-11-24T10:20:00+07:00",
  },
];

export const INITIAL_ACTIVE_SESSIONS: ActiveSessionDevice[] = [
  {
    id: "sess-1",
    device: "Chrome Desktop · Webmail GUI Client",
    protocol: "HTTPS / WebSocket Push",
    location: CITY_JAKARTA,
    ipAddress: ["192", "0", "2", "18"].join("."),
    lastActive: "Sedang aktif",
    current: true,
  },
  {
    id: "sess-2",
    device: "iPhone 16 Pro · Apple Mail & Kalender",
    protocol: "Exchange ActiveSync (EAS)",
    location: CITY_JAKARTA,
    ipAddress: ["198", "51", "100", "44"].join("."),
    lastActive: "12 menit lalu",
  },
  {
    id: "sess-3",
    device: "Mozilla Thunderbird 128 · macOS",
    protocol: "IMAP IDLE (993) / CardDAV",
    location: "Bandung, ID",
    ipAddress: ["203", "0", "113", "205"].join("."),
    lastActive: "2 jam lalu",
  },
];

export const INITIAL_SMART_FOLDERS: SmartFolder[] = [
  {
    id: "sf-unread-team",
    name: "Belum Dibaca · Tim Produk",
    color: "#2563EB",
    criteria: {
      onlyUnread: true,
      tagId: TAG_PRODUCT,
    },
  },
  {
    id: "sf-starred-attach",
    name: "Berbintang & Lampiran",
    color: "#D97706",
    criteria: {
      onlyStarred: true,
      onlyWithAttachments: true,
    },
  },
  {
    id: "sf-finance-focus",
    name: "Fokus Keuangan & Anggaran",
    color: "#059669",
    criteria: {
      query: "Anggaran",
    },
  },
];

export const INITIAL_MAIL_ACCOUNTS: MailAccount[] = [
  {
    id: ACC_PRIMARY,
    name: NAME_REIHAN,
    email: EMAIL_REIHAN,
    server: HOST_MAIL_NUSANTARA,
    providerLabel: "Zimbra 10 Enterprise",
    unreadBadge: 2,
    color: "#2563EB",
  },
  {
    id: "acc-arch",
    name: "Tim Arsitektur TI",
    email: EMAIL_ARSITEKTUR,
    server: "imap.nusantara-mail.co.id",
    providerLabel: "Roundcube / IMAP IDLE",
    unreadBadge: 2,
    color: "#4F46E5",
  },
  {
    id: "acc-ops",
    name: "MailOps Gateway",
    email: "mailops@nusantara-mail.co.id",
    server: "edge.nusantara-mail.co.id",
    providerLabel: "AfterLogic / ActiveSync",
    unreadBadge: 1,
    color: "#059669",
  },
];

export const INITIAL_APP_PASSWORDS: AppPasswordItem[] = [
  {
    id: "ap-1",
    label: "Apple Mail & Kalender iOS",
    protocol: "IMAP / CalDAV / CardDAV",
    maskedToken: "k7mx-••••-••••-9p2q",
    createdAt: "14 Nov 2026",
    lastUsed: "12 menit lalu",
  },
  {
    id: "ap-2",
    label: "Mozilla Thunderbird macOS",
    protocol: "IMAP SSL (993) / SMTP (587)",
    maskedToken: "r4vn-••••-••••-3w8t",
    createdAt: "02 Okt 2026",
    lastUsed: "2 jam lalu",
  },
];

export const INITIAL_SYNC_SETTINGS: SyncSettings = {
  serverHost: HOST_MAIL_NUSANTARA,
  imapPort: 993,
  smtpPort: 587,
  encryption: "SSL/TLS",
  interval: "push",
  protocols: {
    imapIdle: true,
    caldav: true,
    carddav: true,
    activeSync: true,
    websocketPush: true,
  },
  modules: {
    mail: true,
    calendar: true,
    contacts: true,
    tasksBriefcase: true,
  },
  desktopNotifications: true,
  mobileDataSaver: false,
  blockRemoteImages: true,
  pgpSignByDefault: true,
  plainTextMode: false,
  twoFactorEnabled: true,
  blockedSenders: [
    "promo@vendor-spam.example",
    "newsletter@unverified-mail.test",
  ],
  signatureEnabled: true,
  signatureText:
    "Reihan Pratama\nArsitek Sistem & Produk — PT Nusantara Teknologi Mandiri",
  outOfOfficeEnabled: false,
  outOfOfficeStartDate: DATE_2026_12_01,
  outOfOfficeEndDate: "2026-12-07",
  outOfOfficeSubject: "Di Luar Kantor — Balasan Otomatis",
  outOfOfficeOnlyContacts: false,
  outOfOfficeMessage:
    "Terima kasih atas pesan Anda. Saat ini saya sedang di luar kantor dan akan membalas segera setelah kembali.",
  theme: "light",
};

export const INITIAL_SYNC_LOGS: SyncLogEntry[] = [
  {
    id: "log-1",
    timestamp: "2026-11-27T14:25:12+07:00",
    protocol: "IMAP IDLE / WebSocket Push",
    status: "berhasil",
    summary: "1 pesan baru diterima pada Kotak Masuk",
    durationMs: 142,
  },
  {
    id: "log-2",
    timestamp: "2026-11-27T14:10:04+07:00",
    protocol: "CalDAV (Kalender)",
    status: "berhasil",
    summary: "6 jadwal disinkronkan pada 4 kalender aktif",
    durationMs: 218,
  },
  {
    id: "log-3",
    timestamp: "2026-11-27T13:55:30+07:00",
    protocol: "CardDAV (Buku Alamat)",
    status: "berhasil",
    summary: "6 kontak terverifikasi, tanpa konflik data",
    durationMs: 185,
  },
  {
    id: "log-4",
    timestamp: "2026-11-27T13:30:00+07:00",
    protocol: "Exchange ActiveSync (EAS)",
    status: "berhasil",
    summary: "Status baca & bintang tersinkron ke perangkat mobile",
    durationMs: 264,
  },
];

export const SIMULATED_INCOMING_MESSAGES: Array<
  Omit<MailMessage, "id" | "timestamp">
> = [
  {
    folder: "inbox",
    senderName: NAME_BUDI,
    senderEmail: EMAIL_BUDI,
    recipients: [EMAIL_REIHAN],
    subject: "Konfirmasi Sertifikat TLS 1.3 Gateway Mail Aktif",
    snippet:
      "Pembaruan sertifikat pada mail.nusantara-mail.co.id telah aktif dan lulus uji validasi...",
    body: `Halo Reihan,

Pembaruan sertifikat TLS 1.3 untuk mail.nusantara-mail.co.id baru saja aktif melalui sinkronisasi otomatis. Seluruh koneksi IMAP (993), SMTP (587), serta CalDAV terverifikasi aman tanpa gangguan layanan.

Salam,
Budi Santoso`,
    isRead: false,
    isStarred: false,
    tagIds: [TAG_PRODUCT],
    attachments: [],
  },
  {
    folder: "inbox",
    senderName: NAME_NADIA,
    senderEmail: EMAIL_NADIA,
    recipients: [EMAIL_REIHAN],
    subject: "Pembaruan Agenda Demo Klien Selasa Pagi",
    snippet:
      "Tim PT Arsitek Digital mengonfirmasi 4 peserta untuk sesi demo integrasi Zimbra...",
    body: `Halo Reihan,

Barusan saya menerima kabar dari tim PT Arsitek Digital bahwa 4 orang dari tim TI mereka akan bergabung pada demo hari Selasa pukul 10:00 WIB. Undangan kalender sudah diperbarui otomatis via CalDAV.

Terima kasih,
Nadia`,
    isRead: false,
    isStarred: true,
    tagIds: [TAG_CLIENT],
    attachments: [],
  },
];

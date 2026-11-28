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

const CAT_BALASAN_UMUM = "Balasan Umum";
const CAT_DRAF_UNIVERSAL = "Draf Universal";

export const INITIAL_USER_PROFILE: UserProfile = {
  name: "Mailbox User",
  email: "",
  role: "User",
  organization: "SparkMailServer",
  quotaUsedMb: 0,
  quotaTotalMb: 10240,
};

export const INITIAL_TAGS: MailTag[] = [];

export const INITIAL_MESSAGES: MailMessage[] = [];

export const INITIAL_CALENDARS: CalendarSource[] = [
  { id: "cal-work", name: "My Calendar", color: "#2563EB", visible: true },
];

export const INITIAL_EVENTS: CalendarEvent[] = [];

export const INITIAL_CUSTOM_CONTACT_GROUPS: CustomContactGroup[] = [];

export const INITIAL_CONTACTS: Contact[] = [];

export const INITIAL_TASKS: TaskItem[] = [];

export const INITIAL_BRIEFCASE_FILES: BriefcaseFile[] = [];

export const INITIAL_CUSTOM_FOLDERS: CustomFolder[] = [];

export const INITIAL_IDENTITIES: SenderIdentity[] = [];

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

export const INITIAL_SIEVE_RULES: SieveFilterRule[] = [];

export const INITIAL_NOTES: NoteItem[] = [];

export const INITIAL_ACTIVE_SESSIONS: ActiveSessionDevice[] = [];

export const INITIAL_SMART_FOLDERS: SmartFolder[] = [];

export const INITIAL_MAIL_ACCOUNTS: MailAccount[] = [];

export const INITIAL_APP_PASSWORDS: AppPasswordItem[] = [];

export const INITIAL_SYNC_SETTINGS: SyncSettings = {
  serverHost:
    typeof window !== "undefined" ? window.location.hostname : "localhost",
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
  pgpSignByDefault: false,
  plainTextMode: false,
  twoFactorEnabled: false,
  blockedSenders: [],
  signatureEnabled: false,
  signatureText: "",
  outOfOfficeEnabled: false,
  outOfOfficeStartDate: "",
  outOfOfficeEndDate: "",
  outOfOfficeSubject: "Out of Office — Automatic Reply",
  outOfOfficeOnlyContacts: false,
  outOfOfficeMessage: "",
  theme: "light",
};

export const INITIAL_SYNC_LOGS: SyncLogEntry[] = [];

# SparkMailServer — Operator & User Guide (English / Bahasa Indonesia)

> Bilingual quick-start and operational handbook for administrators, helpdesk teams, auditors, and webmail users (`v1.1.3`).

---

## Part 1 — English Guide (`EN`)

### 1.1 Accessing & Authenticating Workspaces

- **Live Backend Authentication:** When served by `sparkmail-web` (signaled automatically via `<meta name="sparkmail-api" content="1" />`), unauthenticated visitors see the accessible `LoginScreen` (full email or bare username without `@`, password, and optional TOTP MFA code). Existing sessions re-hydrate silently via `GET /api/v1/auth/session` with zero browser `401` noise. Accounts flagged `must_change_password=true` automatically receive the **Force Password Reset** modal (`POST /api/v1/auth/change-password`) before continuing.
- **Admin Console (`:19443`, anti-mainstream port):** Domain & Dual-DKIM wizard (`POST /api/v1/admin/mail-domains`), **8-Step Live DNS & FCrDNS Deliverability Check** (`MX`, `SPF`, `DKIM`, `DMARC`, `MTA-STS`, `TLSRPT`, `BIMI`, `FCrDNS`), **Zero-Downtime Dual-Selector DKIM Rollover** (`stage`/`activate`), Domain Routing Mode (`auto` / `local` / `backup_mx` / `remote`) & Pre-DKIM Disclaimers, **Live Server Public IP RBL Monitor + Spamhaus DQS**, **Postfix Postscreen Shield (`25/tcp`)**, **Unbound `respip` RPZ (`54`-Feed Threat-Intel) & Country / NICE-IIX Geo-ACL**, **Bulk CSV Account Provisioner & IMAP/POP3 Migration Sync Jobs**, Account X-Ray (`Folder Pruner`, quota/burst limits, vacation autoresponder, `Login as User`), Distribution List moderation (`open` / `members_only` / `moderated`) + CSV member import, Rspamd Live Analytics & Indonesian Regional Ruleset, **6-Hop Tracking Trace**, **Outbound Suppression List**, **IP Pool Routing**, **Quarantine Digest**, Queue Bulk Intervention (`hold_all` / `release_all` / `delete_by_domain`), Restic Mailbox Restore, and **RFC 8460 TLSRPT**. See [FIREWALL_PORT_MATRIX.md](../security/FIREWALL_PORT_MATRIX.md) for full firewall rules.
- **Webmail & Groupware Suite (`:80/:443`):** Unified single-page top-tab Webmail Workspace (`Mail | Calendar | Contacts | Tasks | Briefcase | Settings`, with `[ Mailbox | Shared Inbox ]` segmented switching and top-right **Account Profile** menu) synchronized with authoritative Administrator Class of Service (`COS`) and MTA policies (`GET/PUT /api/v1/mail/client-config`, enforcing allowed modules, quota bars, message size & recipient caps, blocked extensions, S/MIME, and Sieve access), featuring a topbar **Quick Settings** dropdown (customizable COS-gated navigation tabs, Dark/Light theme, EN/ID language, 3-pane layout, density), `DOMPurify` sanitization with blocked-remote-image badge placeholders, Unified Inbox & Multi-Account Switcher, Conversation Threads, Smart & Custom Folders, Drag & Drop + Swipe gestures, `.eml`/`.mbox` import/export, Attachment Preview, Configurable Keyboard Shortcuts, Advanced Search history, HTML/Plain Text Composer with 28 universal templates, Shared Inbox Collaboration with amber-accented **Private Internal Notes** (`#never-sent-via-smtp`), CalDAV Calendar + Conflict-Checked Room Reservations, Tasks (`VTODO`) + Sticky Notes, CardDAV Contacts + Corporate GAL, Briefcase WebDAV, and the **Settings** Portal (Navigation Tabs & Preferences, Scheduled Sieve Filters, Live Identities/Templates, offline TOTP PNG QR, Scoped App Passwords, Active Sessions, Mobile `.mobileconfig` QR, Vacation Autoresponder). Admin endpoints are strictly blocked with HTTP `403` on `:80/:443`. Admin accounts signed into webmail can launch the Admin Console via the top-right Profile menu when configured.
- **Keyboard Navigation:** Press `Cmd+K` / `Ctrl+K` anywhere to launch the localized **Command Palette** (`EN` / `ID`).

### 1.2 CLI Administration (`sparkmail-cli`), RBL/RPZ & SBOM

```bash
# Bootstrap initial organization, domain, and global admin account (uses CSPRNG password if omitted)
sparkmail-cli -config /etc/sparkmail/sparkmail.yaml prov bootstrap-admin "Acme Corp" acme.example.com postmaster@acme.example.com

# Provision additional mail domain
sparkmail-cli -config /etc/sparkmail/sparkmail.yaml prov domain <org_id> corp.example.com

# Provision mailbox user or update password cleanly (accepts full email or unique bare username)
sparkmail-cli -config /etc/sparkmail/sparkmail.yaml prov create-user acme.example.com alice user
sparkmail-cli -config /etc/sparkmail/sparkmail.yaml prov set-password alice "<StrongPassword>"

# Verify SHA-256 hash chain integrity across audit_logs
sparkmail-cli -config /etc/sparkmail/sparkmail.yaml audit

# Generate CycloneDX 1.5 SBOM manifest & verify all linters
make sbom && make lint
```

### 1.3 Quarantine Digest, Pre-DKIM Disclaimers & Config Validation Rules

1. Quarantine releases execute via **POST confirmation** over loop-free `127.0.0.1:10025` (`no_milters`) or HMAC-SHA256 signed 48h Quarantine Digest release tokens (`/api/v1/quarantine/digest-release`, backed by a persistent 256-bit CSPRNG `quarantine_digest_hmac_key` in `system_settings`), and optionally train Rspamd Bayes ham.
2. Postfix runs `127.0.0.1:10026` (`sparkmail-worker` Milter) _before_ `127.0.0.1:11332` (`Rspamd`), ensuring per-domain HTML/text disclaimers are injected before DKIM signing (while cleanly skipping `multipart/signed` S/MIME/PGP bodies).
3. Config edits always snapshot the previous file, execute native syntax validation (`postfix check`, `doveconf -n`, `rspamadm configtest`, `unbound-checkconf`, `nginx -t`) before reload, and roll back automatically on validation failure.

---

## Bagian 2 — Panduan Bahasa Indonesia (`ID`)

### 2.1 Mengakses & Autentikasi Ruang Kerja

- **Autentikasi Live Backend:** Saat dijalankan melalui `sparkmail-web` (otomatis terdeteksi via `<meta name="sparkmail-api" content="1" />`), pengunjung yang belum login melihat `LoginScreen` (email lengkap atau nama pengguna tanpa `@`, kata sandi, dan TOTP MFA opsional). Pemeriksaan sesi memakai `GET /api/v1/auth/session` tanpa error `401` di konsol browser. Akun baru berstatus `must_change_password=true` otomatis diarahkan ke dialog **Wajib Ganti Kata Sandi** (`POST /api/v1/auth/change-password`).
- **Konsol Admin (`:19443`, port anti-mainstream):** Wizard Domain & Dual-DKIM (`RSA-2048` + `Ed25519`), **Pemeriksa Deliverability DNS 8-Langkah Live & FCrDNS**, **Zero-Downtime Dual-Selector DKIM Rollover**, **Monitor RBL IP Publik via Unbound `127.0.0.1:53` + Spamhaus DQS** (dengan filter kode diagnostik `127.255.255.*`), **Perisai Postfix Postscreen (`25/tcp`)**, **Unbound `respip` RPZ (`54` Feed Threat-Intel) & Geo-ACL Negara / NICE-IIX**, **Provisioner CSV Massal & Sinkronisasi Migrasi IMAP/POP3**, Inspektor Account X-Ray (`Folder Pruner`, batas kuota/burst, autoresponder, `Masuk sebagai Pengguna`), Moderasi Distribution List + impor anggota CSV, Analitik Rspamd & Aturan Phishing Regional Indonesia + ClamAV Unofficial, **Lacak Pipeline 6-Hop**, **Daftar Supresi Bounce Keluar**, **Routing IP Pool**, **Ringkasan Karantina Bertanda Tangan**, Operasi Antrean Massal (`Hold All`, `Release All`, `Delete by Domain`), Pulihkan Kotak Surat Restic, dan **Laporan TLSRPT (RFC 8460)**. Lihat [FIREWALL_PORT_MATRIX.md](../security/FIREWALL_PORT_MATRIX.md) untuk matriks port firewall lengkap.
- **Webmail & Groupware (`:80/:443`):** Ruang Kerja Webmail terisolasi berdesain multi-tab horizontal (`Mail | Calendar | Contacts | Tasks | Briefcase | Settings`, lengkap dengan tombol cepat `[ Mailbox | Shared Inbox ]` dan menu **Profil Akun** di pojok kanan atas) yang disinkronkan langsung dengan kebijakan Class of Service (`COS`) & MTA Administrator (`GET/PUT /api/v1/mail/client-config`, menegakkan modul aktif, kuota, batas ukuran & penerima pesan, ekstensi terblokir, S/MIME, dan akses Sieve), dilengkapi menu **Pengaturan Cepat** pada bar atas (atur tampilan tab navigasi sesuai batas COS Admin, tema Gelap/Terang, bahasa EN/ID, layout 3-panel, kerapatan), proteksi XSS `DOMPurify`, badge gambar pelacak terblokir, Kotak Masuk Terpadu & multi-akun, Utas Percakapan, Smart & Custom Folders, Drag & Drop + geser seluler, impor/ekspor `.eml`/`.mbox`, Pratinjau Lampiran, Pintasan Keyboard dapat disesuaikan, Riwayat Pencarian Lanjutan, Composer HTML/Teks Biasa dengan 28 templat universal, **Catatan Internal Privat** berwarna amber pada Shared Inbox (`#never-sent-via-smtp`), Kalender & Ruang Rapat CalDAV, Tugas (`VTODO`) + Catatan Tempel, Kontak CardDAV + GAL Perusahaan, Briefcase WebDAV, dan Portal **Pengaturan** (Tab Navigasi & Preferensi, Filter Sieve Terjadwal, Identitas & Templat live, QR TOTP offline via `qrcode`, Kata Sandi Aplikasi Terbatas, Sesi Aktif, QR `.mobileconfig` seluler, Balasan Otomatis Liburan). Rute `/api/v1/admin/*` otomatis ditolak dengan HTTP `403`; akun admin pada webmail memperoleh tautan cepat menuju Dashboard Admin Console pada menu Profil Akun.
- **Navigasi Cepat:** Tekan `Cmd+K` / `Ctrl+K` kapan saja untuk membuka **Command Palette** dwibahasa (`EN` / `ID`).

### 2.2 Penanganan Karantina, Milter & Konfigurasi Layanan

1. Pelepasan pesan karantina hanya dilakukan via konfirmasi `POST` ke transport bebas-milter `127.0.0.1:10025` atau tautan token HMAC 48 jam Quarantine Digest (`/api/v1/quarantine/digest-release`, ditandatangani kunci CSPRNG 256-bit persisten `quarantine_digest_hmac_key` di `system_settings`).
2. Urutan Milter Postfix menjalankan `127.0.0.1:10026` (`sparkmail-worker`) sebelum `127.0.0.1:11332` (`Rspamd`) agar penempelan disclaimer domain HTML/teks tetap ikut tertandatangani DKIM tanpa merusak pesan `multipart/signed`.
3. Penyimpanan konfigurasi `Postfix`, `Dovecot 2.4`, `Unbound`, dan `Rspamd` selalu membuat snapshot cadangan, memvalidasi sintaks asli terlebih dahulu, lalu mengembalikan konfigurasi otomatis jika validasi gagal.

### 2.3 Deploy ke VM Staging Lokal

Salin `.env.vm.example` menjadi `.env.vm`, pastikan autentikasi kunci SSH aktif ke `VM_HOST`, lalu jalankan:

```bash
make vm-deploy   # Build biner + SPA dan pasang paket/installer di VM
make vm-sync     # Sinkronisasi cepat biner dan restart layanan systemd
make vm-status   # Periksa status systemd & soket /run/sparkmail/agent.sock
make vm-verify   # Uji endpoint Webmail :443 dan Admin :19443 (HTTPS)
```

### Audit & UI/UX Update Notes (`NOC & SLA` / `View Mail` / `Migration` / `General & Navigation`)

- **NOC & SLA Command Center (`NocSlaPage`):** Available under Admin Console **NOC & SLA Center** (`global_admin`, `domain_admin`, `auditor` read-only), delivering `24h`/`7d`/`30d` SLA availability, monthly error budget consumption, MTTR incident ledger, 13-daemon health/restart controls, and SSRF-safe NOC network/mail diagnostics (`mail_auth`, `dns`, `smtp_starttls`, `tls`, `port`, `ping`, `traceroute`, `rbl`).
- **Zimbra-Parity Admin "View Mail" (`AccountsPage` & `AccountXRayDrawer`):** Administrators can open any delegated user's mailbox read-only inside `:19443` (`View Mail`), export `.eml` files, or click **Open in Webmail (:443)** via a single-use 60s `#view_mail_token=` hash exchange without modifying unread flags or overwriting admin cookies; every inspection records an immutable SHA-256 `audit_logs` entry.
- **Migration Backup & Restore (`BackupsPage`):** Export portable `.tar.gz` archives containing SQL/JSON tables (`{ARGON2ID}` hashes intact), SQLite `VACUUM INTO` snapshot, CAS blobs, and DKIM/MTA configs verified by SHA-256 `manifest.json`; inspect archives preflight; upload & restore with explicit `RESTORE` confirmation (`merge`/`replace`); and configure `local`/`s3`/`sftp` backup destinations + cron schedules.
- **Domain & Mail DNS Tools (`DomainsPage`):** 1-click **Auto-DNS Sync** & BIND zone export, **Per-Domain Policy & 4-Tier Rspamd Scoring**, **ACME Mail TLS Provisioner** (`http-01` / wildcard `dns-01`), and **Mail DNS Zone & Record Manager** (`MX`, `TXT`, `A`, `AAAA`, `CNAME`, `SRV`, `CAA`, `TLSA`).
- **Webmail Settings Tab:** Tab pertama pada Settings Self-Service dinamai **General & Navigation** (`SettingsPortalPage` / `SyncProtocolsTab`) dan mensinkronkan langsung indikator Light/Dark serta visibilitas tab topbar dengan profil COS pengguna.
- **Admin Area Entry & WebTerminal Snippets:** Akun administrator yang login di Webmail `:443` otomatis memperoleh tombol **Admin Area** pada topbar, Command Palette (`Cmd+K`), dan menu profil (`:19443/`). WebTerminal menyediakan 3 kategori snippet CLI (`SparkMailServer`, `SysAdmin`, `Networking`), sinkronisasi ukuran PTY otomatis, dan fitur Self-Service Quarantine langsung di ruang kerja Mail (`Release` / `Delete`).
- **Keamanan & Aksesibilitas:** Seluruh kontrol interaktif Webmail dan Admin mematuhi ukuran target minimum `24x24px` (`WCAG 2.2 SC 2.5.8`), grafik Telemetri Mode Gelap menggunakan palet bar kontras tinggi, kebijakan CORS hanya mengizinkan origin loopback pengembangan atau hostname HTTPS yang sama, dan endpoint WebSocket Terminal memeriksa origin (`ValidateWSOrigin`) sebelum upgrade koneksi.

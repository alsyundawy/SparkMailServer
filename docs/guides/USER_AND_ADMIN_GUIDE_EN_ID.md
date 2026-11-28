# SparkMailServer — Operator & User Guide (English / Bahasa Indonesia)

> Bilingual quick-start and operational handbook for administrators, helpdesk teams, auditors, and webmail users (`v1.0.0`).

---

## Part 1 — English Guide (`EN`)

### 1.1 Accessing & Authenticating Workspaces

- **Live Backend Authentication:** When served by `sparkmail-web` (signaled automatically via `<meta name="sparkmail-api" content="1" />`), unauthenticated visitors see the accessible `LoginScreen` (email/password + optional TOTP MFA code). Existing sessions re-hydrate silently via `GET /api/v1/auth/session` with zero browser `401` noise. Standalone `vite preview` runs in client preview mode cleanly without backend dependencies.
- **Admin Console (`:19443`, anti-mainstream port):** Domain & Dual-DKIM wizard (`POST /api/v1/admin/mail-domains`), Mailbox Directory & Account X-Ray (`Login as User` impersonation), Distribution Lists, Class of Service (COS), PMG Gateway Rules & Dry-Run Simulator, Quarantine Inspector, Queue Controller, Config Editor (`postfix check` / `doveconf -n` / `rspamadm configtest` via CodeMirror), Root PTY Terminal, Restic 3-2-1 Backups, SSO Wizard (`OIDC S256 PKCE` / `SAML` / `LDAPS`), SHA-256 Hash-Chained Audit Logs, 30-Pillar Security Posture, DMARC RUA, eDiscovery, HSM Tiering, and EAS Devices. See [FIREWALL_PORT_MATRIX.md](../security/FIREWALL_PORT_MATRIX.md) for full firewall rules.
- **Webmail & Groupware Suite (`:80/:443`):** JMAP-ready Webmail Workspace (`DOMPurify`, replaced blocked-remote-image badge placeholders instead of broken `<img>` tags, live `POST /api/v1/mail/send` Compose), Shared Inbox Collaboration with amber-accented **Private Internal Notes** (strictly isolated from outbound SMTP), CalDAV Calendar & Conflict-Checked Room Reservations, Tasks (`VTODO`), Contacts & Corporate GAL, Briefcase WebDAV (`GET/PUT/DELETE`), and User Security & Visual Sieve Portal (with offline TOTP PNG QR rendering via `qrcode`). Admin endpoints are strictly blocked with HTTP `403` on `:80/:443`.
- **Keyboard Navigation:** Press `Cmd+K` / `Ctrl+K` anywhere to launch the localized **Command Palette** (`EN` / `ID`).

### 1.2 CLI Administration (`sparkmail-cli`) & SBOM

```bash
# Bootstrap initial organization, domain, and global admin account (uses CSPRNG password if omitted)
sparkmail-cli -config /etc/sparkmail/sparkmail.yaml prov bootstrap-admin "Acme Corp" acme.example.com postmaster@acme.example.com

# Provision additional mail domain
sparkmail-cli -config /etc/sparkmail/sparkmail.yaml prov domain <org_id> corp.example.com

# Verify SHA-256 hash chain integrity across audit_logs
sparkmail-cli -config /etc/sparkmail/sparkmail.yaml audit

# Generate CycloneDX 1.5 SBOM manifest & verify all linters
make sbom && make lint
```

### 1.3 Quarantine & Config Validation Rules

1. Quarantine releases execute via **POST confirmation** over loop-free `127.0.0.1:10025` (`no_milters`) and optionally train Rspamd Bayes ham.
2. Config edits always snapshot the previous file, execute native syntax validation before reload, and roll back automatically on validation failure.

---

## Bagian 2 — Panduan Bahasa Indonesia (`ID`)

### 2.1 Mengakses & Autentikasi Ruang Kerja

- **Autentikasi Live Backend:** Saat dijalankan melalui `sparkmail-web` (otomatis terdeteksi via tag `<meta name="sparkmail-api" content="1" />`), sesi anonim menampilkan layar masuk `LoginScreen` (email/kata sandi + kode TOTP MFA opsional), dan pemeriksaan sesi berjalan via `GET /api/v1/auth/session` tanpa error `401` di konsol browser. Mode `vite preview` berjalan langsung sebagai pratinjau antarmuka.
- **Konsol Admin (`:19443`, port anti-mainstream):** Wizard Domain & Dual-DKIM (`RSA-2048` + `Ed25519`), Direktori Kotak Surat & Inspektor X-Ray (`Masuk sebagai Pengguna`), Daftar Distribusi, Kelas Layanan (`COS`), Mesin Aturan Gateway PMG + Simulator Uji Kering, Karantina & Latih Bayes, Kontrol Antrean Postfix, Editor Konfigurasi Tervalidasi, Terminal PTY Root, Cadangan Restic 3-2-1, Wizard SSO (`OIDC`/`SAML`/`LDAPS`), Log Audit Rantai Hash SHA-256, Postur Keamanan 30 Pilar, Laporan DMARC RUA, eDiscovery, Tiering HSM, dan Perangkat EAS. Lihat [FIREWALL_PORT_MATRIX.md](../security/FIREWALL_PORT_MATRIX.md) untuk daftar port firewall lengkap (gaya Zimbra).
- **Webmail & Groupware (`:80/:443`):** Ruang Kerja Webmail terisolasi pada HTTP/HTTPS standar (proteksi XSS `DOMPurify`, penggantian placeholder gambar jarak jauh terblokir agar tidak muncul ikon gambar rusak, dan Composer `POST /api/v1/mail/send`), Kolaborasi Kotak Masuk Bersama dengan **Catatan Internal Privat** berwarna kuning/amber (tidak pernah ikut terkirim via SMTP keluar), Kalender & Ruang Rapat CalDAV, Tugas (`VTODO`), Kontak & GAL Perusahaan, Briefcase WebDAV, serta Portal Keamanan (QR TOTP offline via `qrcode`) & Filter Sieve Visual. Seluruh rute `/api/v1/admin/*` otomatis ditolak dengan HTTP `403`.
- **Navigasi Cepat:** Tekan `Cmd+K` / `Ctrl+K` kapan saja untuk membuka **Command Palette** dwibahasa (`EN` / `ID`).

### 2.2 Penanganan Karantina & Konfigurasi Layanan

1. Pelepasan pesan karantina hanya dilakukan melalui konfirmasi `POST` ke transport loopback bebas-milter `127.0.0.1:10025` agar tidak masuk kembali ke siklus scan milter.
2. Penyimpanan konfigurasi `Postfix`, `Dovecot 2.4`, dan `Rspamd` selalu membuat snapshot cadangan bertimestamp, memvalidasi sintaks asli terlebih dahulu, lalu mengembalikan konfigurasi otomatis jika validasi gagal.

### 2.3 Deploy ke VM Staging Lokal

Salin `.env.vm.example` menjadi `.env.vm`, pastikan autentikasi kunci SSH aktif ke `VM_HOST` (default `172.16.204.147`), lalu jalankan:

```bash
make vm-deploy   # Build biner + SPA dan pasang paket/installer di VM
make vm-sync     # Sinkronisasi cepat biner dan restart layanan systemd
make vm-status   # Periksa status systemd & soket /run/sparkmail/agent.sock
make vm-verify   # Uji endpoint Webmail :443 dan Admin :19443 (HTTPS)
```

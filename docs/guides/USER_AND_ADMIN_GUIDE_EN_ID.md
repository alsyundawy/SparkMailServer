# SparkMailServer — Operator & User Guide (English / Bahasa Indonesia)

> Bilingual quick-start and operational handbook for administrators, helpdesk teams, auditors, and webmail users.

---

## Part 1 — English Guide (`EN`)

### 1.1 Accessing Workspaces

- **Admin Console (`:2087`):** Domain & Dual-DKIM wizard, Mailbox Directory & Account X-Ray, Distribution Lists, Class of Service (COS), PMG Gateway Rules & Dry-Run Simulator, Quarantine Inspector, Queue Controller, Config Editor (`postfix check` / `doveconf -n` / `rspamadm configtest`), Root PTY Terminal, Restic 3-2-1 Backups, SSO Wizard (`OIDC S256 PKCE` / `SAML` / `LDAPS`), Audit Logs, 30-Pillar Security Posture, DMARC RUA, eDiscovery, HSM Tiering, and EAS Devices.
- **Webmail & Groupware Suite (`:2083`):** JMAP-ready Webmail Workspace (`DOMPurify` + default remote tracking image blocking), Shared Inbox Collaboration with amber-accented **Private Internal Notes** (strictly isolated from outbound SMTP), CalDAV Calendar & Conflict-Checked Room Reservations, Tasks (`VTODO`), Contacts & Corporate GAL, Briefcase WebDAV, and User Security & Visual Sieve Portal.
- **Keyboard Navigation:** Press `Cmd+K` / `Ctrl+K` anywhere to launch the localized **Command Palette**.

### 1.2 CLI Administration (`sparkmail-cli`)

```bash
# Bootstrap initial organization, domain, and global admin account (uses CSPRNG password if omitted)
sparkmail-cli --db /var/lib/sparkmail/sparkmail.db prov bootstrap-admin "Acme Corp" acme.example.com postmaster@acme.example.com

# Provision additional mail domain
sparkmail-cli --db /var/lib/sparkmail/sparkmail.db prov domain <org_id> corp.example.com

# Verify SHA-256 hash chain integrity across audit_logs
sparkmail-cli --db /var/lib/sparkmail/sparkmail.db audit
```

### 1.3 Quarantine & Config Validation Rules

1. Quarantine releases execute via **POST confirmation** over loop-free `127.0.0.1:10025` (`no_milters`) and optionally train Rspamd Bayes ham.
2. Config edits always snapshot the previous file, execute native syntax validation before reload, and roll back automatically on validation failure.

---

## Bagian 2 — Panduan Bahasa Indonesia (`ID`)

### 2.1 Mengakses Ruang Kerja

- **Konsol Admin (`:2087`):** Wizard Domain & Dual-DKIM (`RSA-2048` + `Ed25519`), Direktori Kotak Surat & Inspektor X-Ray, Daftar Distribusi, Kelas Layanan (`COS`), Mesin Aturan Gateway PMG + Simulator Uji Kering, Karantina & Latih Bayes, Kontrol Antrean Postfix, Editor Konfigurasi Tervalidasi, Terminal PTY Root, Cadangan Restic 3-2-1, Wizard SSO (`OIDC`/`SAML`/`LDAPS`), Log Audit Rantai Hash SHA-256, Postur Keamanan 30 Pilar, Laporan DMARC RUA, eDiscovery, Tiering HSM, dan Perangkat EAS.
- **Webmail & Groupware (`:2083`):** Ruang Kerja Webmail (proteksi XSS `DOMPurify` & pemblokiran gambar pelacak jarak jauh secara default), Kolaborasi Kotak Masuk Bersama dengan **Catatan Internal Privat** berwarna kuning/amber (tidak pernah ikut terkirim via SMTP keluar), Kalender & Ruang Rapat CalDAV, Tugas (`VTODO`), Kontak & GAL Perusahaan, Briefcase WebDAV, serta Portal Keamanan & Filter Sieve Visual.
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
make vm-verify   # Uji endpoint HTTPS :2087 dan :2083
```

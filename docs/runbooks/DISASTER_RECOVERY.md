# SparkMailServer Disaster Recovery & Restic Restore Runbook

> **Task ID:** `SMS-1305`

## 1. Recovery Time Objective (RTO) & Recovery Point Objective (RPO)

- **Target RPO:** <= 15 minutes (continuous WAL archiving + Restic incremental snapshots).
- **Target RTO:** <= 30 minutes on fresh Debian 11/12/13, Ubuntu 22.04/24.04/26.04, or EL8/EL9/EL10 VM.

## 2. Encrypted 3-2-1 Snapshot Targets

Every backup executes `restic >= 0.20.0` with isolated cache under `/var/sparkmail/tmp/restic-cache` (never `/tmp`), protecting:

- `/var/vmail` (Dovecot Maildir / Sieve scripts owned by `5000:5000`)
- `/etc/postfix`, `/etc/dovecot`, `/etc/rspamd`, `/etc/sparkmail`
- `/var/sparkmail/blobs` (zstd + AES-256-GCM Content-Addressed Storage objects)
- Database dumps (`/var/sparkmail/tmp/db-dumps/*.sql` or SQLite `.backup`)

## 3. Non-Destructive Weekly Drill Verification

```bash
sparkmail-cli backup test-restore --snapshot latest
```

The privileged agent executes `restic check --read-data-subset=5%` and restores into `/var/sparkmail/tmp/restore-verify/<snapshot>`, validates checksums, and removes temporary staging automatically.

## 4. Full Bare-Metal Node Rebuild Sequence

1. Install OS packages and daemons via `sudo ./installer/install.sh`.
2. Restore `/etc/sparkmail/master.key`, `/var/sparkmail/blobs`, `/var/vmail`, and mail configs from Restic snapshot.
3. Restore database snapshot (PostgreSQL 17/18 via `psql` or SQLite WAL database) and run `sparkmail-cli migrate`.
4. Verify SHA-256 audit log continuity (`sparkmail-cli audit`) and security posture (`curl -sf https://127.0.0.1:19443/api/v1/security/posture`).
5. Restart services (`sparkmail-ctl restart` across `sparkmail-dnscache`, `sparkmail-cache`, `sparkmail-mta`, `sparkmail-store`, `sparkmail-antispam`, `sparkmail-antivirus`, `sparkmail-agent`, `sparkmail-web`, `sparkmail-worker`, `sparkmail-eas`, `sparkmail-proxy`).

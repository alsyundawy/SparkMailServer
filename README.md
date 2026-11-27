# SparkMailServer

> **Enterprise Mail, Collaboration, Gateway & Security Suite** — **Go `1.26` Dual-Plane (`sparkmail-web` + `sparkmail-agent` `SO_PEERCRED`) + Hybrid Core (`Postfix 3.11.8` · `Dovecot 2.4.5` · `Rspamd 4.3.0` · `ClamAV 1.4.7 / 1.5.5`) + React `19` / Vite `8` / Tailwind `v4` (`SparkPanelHost` Bento UI + AdminLTE CRUD Ergonomics)**

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg?style=flat-square)](LICENSE)
[![Status: Blueprint & Tasklist Ready](https://img.shields.io/badge/Status-Blueprint%20%26%20Tasklist%20Ready-f59e0b.svg?style=flat-square)](TASKLIST.md)
[![Go: 1.26](https://img.shields.io/badge/Go-1.26-00ADD8.svg?style=flat-square&logo=go&logoColor=white)](docs/SparkMailServer_Master_Plan_v4.0.md)
[![Frontend: React 19 + Tailwind v4](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Tailwind%20v4-38BDF8.svg?style=flat-square&logo=react&logoColor=white)](docs/SparkMailServer_Master_Plan_v4.0.md)
[![i18n: EN / ID](https://img.shields.io/badge/i18n-EN%20%2F%20ID-10B981.svg?style=flat-square)](TASKLIST.md)

---

**SparkMailServer** is a ground-up enterprise Linux email and collaboration platform targeting **1:1 parity** with **Zimbra Collaboration `10.1`**, **iRedMail `1.8.x`**, **Proxmox Mail Gateway `9.x`**, and modern **Spark / Front Shared Inbox** workflows — engineered without Java/Jetty bloat, shell-pipe log RCEs (`swatchdog`), or insecure legacy PHP panels.

> [!NOTE]
> **Repository Phase Status:** Initialized with the audited Master Release Blueprint and prioritized `99`-task roadmap (**Wave 0 – Wave 5**, zero application code implemented yet pending explicit project-owner authorization).

## Core Architecture Highlights

| Layer                                   | Planned Technology & Security Invariants                                                                                                                                                                                                                                                                                                                                                                                 |
| :-------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Privilege Separation (`Dual-Plane`)** | Unprivileged `sparkmail-web` (zero Linux capabilities, `NoNewPrivileges=yes`, `ProtectSystem=strict`) communicates exclusively with privileged `sparkmail-agent` over Unix socket `SO_PEERCRED` (`CWE-269`).                                                                                                                                                                                                             |
| **Zero-Shell OS Orchestration**         | Zero `/bin/sh -c` or `eval`; all daemon actions route through canonical allowlisted `execsafe.RunDirect` with `unix.Openat2` (`RESOLVE_BENEATH \| RESOLVE_NO_SYMLINKS`) path confinement.                                                                                                                                                                                                                                |
| **Hybrid Mail & Filtering Core**        | **Postfix `3.11.8`** (SMTP smuggling-hardened) · **Dovecot `2.4.5`** (`IMAP4rev2`, `CONDSTORE`, `QRESYNC`, `IDLE`, `LMTP`, `ManageSieve :4190`) · **Rspamd `4.3.0`** (Dual `RSA-2048 + Ed25519` DKIM, `ARC`, `SPF`, `DMARC`, `MTA-STS`, Bayes) · **ClamAV `1.4.7 LTS / 1.5.5`** · **PowerDNS `>= 5.1.7`** · **Coraza WAF `>= v3.8.1`** · **Restic `>= 0.20.0`**.                                                         |
| **Go Collaboration & Gateway Plane**    | Native **JMAP (`RFC 8620/8621`)** + **SSE / VAPID Web Push**, **CalDAV (`RFC 4791` + Room Resources)**, **CardDAV (`RFC 6352` + GAL)**, **Tasks `VTODO`**, **Briefcase WebDAV (`RFC 4918`)**, **PMG Object Rule Engine (`Who`/`What`/`When`/`Action`)**, **Unified Message Tracking Center**, and **Shared Inbox** (passwordless ACLs, assignments, leak-proof internal `@mentions`, live WebSocket collision presence). |
| **Primary Storage & Search**            | **PostgreSQL `17/18`** (`pgx/v5`, declarative monthly partitioning, native `GIN tsvector` FTS) with optional **SQLite `WAL`** and deduplicated `zstd`/S3 **HSM Blob Store**.                                                                                                                                                                                                                                             |
| **UI/UX & Dual-Language `i18n`**        | Zero-CDN React `19` + Vite `8` + Tailwind `v4` (`SparkPanelHost` **OLED Dark `#09090B`** & **WCAG AAA Light `#F8FAFC`** tokens, AdminLTE CRUD DataTables, `Cmd+K`, 18-viewport MIUI/HyperOS mobile stack) with 100%-parity **English (`en`)** and **Indonesian (`id`)** localization.                                                                                                                                    |
| **Target Linux Distributions**          | Native `.deb` (**Debian `12`/`13`**, **Ubuntu `24.04`/`26.04 LTS`**) and `.rpm` (**RHEL / Rocky / AlmaLinux `9`/`10`** `GOAMD64=v3` under **SELinux `Enforcing`**).                                                                                                                                                                                                                                                      |

## Repository Documents & Navigation

| Document                                                                             | Purpose                                                                                                                                          |
| :----------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| [TASKLIST.md](TASKLIST.md)                                                           | Prioritized execution checklist (**99 Tasks** across `P0` CRITICAL, `P1` HIGH, `P2` MEDIUM, `P3` LOW & `Wave 0`–`Wave 5`).                       |
| [docs/SparkMailServer_Master_Plan_v4.0.md](docs/SparkMailServer_Master_Plan_v4.0.md) | Full 14-section architectural blueprint, multi-repo technical audit (`file:line` evidence), CVE/CWE baseline, testing matrix, and rollback plan. |
| [CHANGELOG.md](CHANGELOG.md)                                                         | Versioned project milestone log following Keep a Changelog format.                                                                               |
| [CONTRIBUTING.md](CONTRIBUTING.md)                                                   | Engineering standards, 14-Skill & 30-Pillar governance, Conventional Commits, and pre-PR lint gates.                                             |
| [SECURITY.md](SECURITY.md)                                                           | Vulnerability reporting policy, mandatory security invariants, and minimum upstream version floors.                                              |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)                                             | Community participation guidelines (Contributor Covenant v2.1).                                                                                  |
| [LICENSE](LICENSE)                                                                   | GNU General Public License v3.0 (`GPL-3.0-or-later`).                                                                                            |

## License

Copyright (C) 2025-2026 [Harry Dertin Sutisna Alsyundawy](https://github.com/alsyundawy) ([ALSYUNDAWY IT SOLUTION](https://alsyundawy.com)).
Licensed under the **GNU General Public License v3.0** — see [LICENSE](LICENSE) for full terms.

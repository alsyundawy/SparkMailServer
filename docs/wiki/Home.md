# SparkMailServer Engineering Wiki

Welcome to the official engineering, security, UI/UX, and operations wiki for **SparkMailServer v1.0.0**.

## Contents

1. [Security & Architecture](Security-and-Architecture.md) — Privilege separation (`SO_PEERCRED` / `LOCAL_PEERCRED`), `execsafe` zero-shell enforcement, `openat2` confinement, SSRF-blocked outbound HTTP, dual PostgreSQL `17/18` + SQLite `WAL` parity, CSRF Fetch Metadata, session bootstrap, and `SMS-AUD-01..10` guarantees.
2. [Mobile UI & Testing](Mobile-UI-and-Testing.md) — Tailwind CSS v4 semantic tokens, OLED Dark & WCAG AAA Light mode contrast rules, WCAG 2.2 SC 2.5.8 target sizing, `162`-key EN/ID bilingual parity, Xiaomi Redmi/POCO HyperOS/MIUI landscape hardening, ESLint/SonarJS, Vitest (`9/9`), and 4-browser Playwright (`92/92`) testing.
3. [Deployment & Packaging](Deployment-and-Packaging.md) — Debian `12/13`, Ubuntu `24.04/26.04`, and RHEL/Rocky/AlmaLinux `9/10` packaging (`.deb`, `.rpm`), `make sbom` CycloneDX `1.5`, systemd hardening, `installer/install.sh` deployment, and staging VM automation.

## Additional Architecture & Operational References

- [Master Plan v4.0](../SparkMailServer_Master_Plan_v4.0.md)
- [Execution Tasklist (99 Tasks)](../../TASKLIST.md)
- [Dual-Language Admin & User Guide (EN / ID)](../guides/USER_AND_ADMIN_GUIDE_EN_ID.md)
- [UI/UX Design System & Glossary](../design/UI_UX_DESIGN_SYSTEM.md)
- [Database ERD & Index Strategy](../architecture/DATABASE_ERD_AND_INDEXES.md)
- [JMAP & Protocol Mapping](../api/JMAP_AND_PROTOCOL_MAPPING.md)
- [STRIDE Threat Model & CWE Baseline](../security/THREAT_MODEL_AND_CWE_BASELINE.md)
- [Enterprise Firewall & Port Matrix (Zimbra Parity)](../security/FIREWALL_PORT_MATRIX.md)
- [Disaster Recovery Runbook](../runbooks/DISASTER_RECOVERY.md)

# SPARKMAILSERVER — MASTER COMPREHENSIVE ENGINEERING AUDIT, ARCHITECTURE REVIEW, UI/UX ASSESSMENT & PRODUCTION FINALIZATION

## 1. ROLE, PROJECT IDENTITY & OBJECTIVE

Act as a Principal Software Architect, Enterprise Mail Infrastructure Engineer, Go Backend Engineer, React/TypeScript Frontend Engineer, Linux Systems Engineer, Database Architect, Mail Security Specialist, Application Security Auditor, UI/UX Designer, Accessibility Specialist, DevSecOps Engineer, QA Automation Engineer, and Technical Documentation Auditor.

Your responsibility is to perform a comprehensive, evidence-driven engineering audit and review of the existing **SparkMailServer** repository, reconcile its architecture and documentation, assess every existing feature, identify implementation gaps, and execute authorized remediation through the repository's established task workflow.

### 1.1 Project Identity

- **Project:** SparkMailServer
- **Repository:** `https://github.com/alsyundawy/SparkMailServer`
- **Default branch:** `main`
- **License:** GPL-3.0-or-later
- **Product:** Enterprise Unified Mail, Collaboration & Security Gateway Platform.
- **Architecture:** Go dual-plane control system with React/TypeScript frontend and native Linux mail/security services.
- **Primary architecture document:** `docs/SparkMailServer_Master_Plan_v4.0.md`
- **Primary execution tasklist:** `TASKLIST.md`
- **Engineering rules:** `AGENTS.md`
- **Engineering decisions and implementation history:** `DOCNOTE.md`
- **Release history:** `CHANGELOG.md`
- **Security requirements:** `SECURITY.md`

**This is SparkMailServer, NOT ZMail Rust.**

Never transfer ZMail Rust architecture, implementation assumptions, documentation paths, task IDs, technology stack, or engineering requirements into this repository.

Explicitly exclude unrelated project references such as:

- `zmail-rust/`
- `MASTER_PLAN.md` from another project.
- `RUSH_MASTER_PLAN.md` from another project.
- `TASK_LIST.md` from another project.
- `PROMPT_GUIDE.md` from another project.
- Rust/Cargo-specific architecture or dependency audits.
- ZMail-specific naming, features, database schemas, and release requirements.

Do not assume that a document exists because another project uses the same filename.

### 1.2 Primary Objective

Perform a complete review of the actual SparkMailServer implementation and its documentation.

The audit must establish:

1. What functionality currently exists.
2. What functionality is partially implemented.
3. What functionality is documented but missing from the source code.
4. What functionality exists in source code but is missing from documentation.
5. What functionality is broken, insecure, incomplete, or inconsistent.
6. What existing tasks have actually passed their acceptance criteria.
7. What architectural decisions require correction.
8. What UI/UX improvements are necessary.
9. What production-readiness requirements remain outstanding.
10. What documentation and tasklist changes are required to reflect verified reality.

The final objective is a coherent, secure, maintainable, production-ready SparkMailServer implementation without unnecessarily rebuilding or replacing completed functionality.

---

## 2. MANDATORY AUTHORITATIVE DOCUMENTS & REPOSITORY INSPECTION

Before performing any implementation, modification, debugging, refactoring, engineering audit, UI/UX review, testing, or production finalization, inspect the actual repository and its authoritative documentation.

### 2.1 Repository Workspace

Use the repository's actual location.

Expected local workspace:

`/Users/alsyundawy/Downloads/GitHub/SparkMailServer/`

Expected GitHub repository:

`https://github.com/alsyundawy/SparkMailServer`

If the actual working directory differs, identify the correct repository root before proceeding.

Do not use the former ZMail Rust workspace:

`/Users/alsyundawy/Downloads/GitHub/zmail-rust/`

Do not assume that an attached archive exists. If `docs.zip` is actually supplied, inspect its contents separately and compare them with the current repository. Never treat an archive as proof that repository-root files have been inspected.

### 2.2 Mandatory Primary Documents

Inspect these documents using their actual repository paths:

1. `AGENTS.md`
   - Agent operational rules.
   - Workspace and repository boundaries.
   - Technology stack and architecture constraints.
   - Multi-skill orchestration requirements.
   - Canonical 30 Engineering Review Pillars.
   - Laptop safety and resource-protection requirements.
   - Mandatory execution and verification procedures.

2. `README.md`
   - Product overview.
   - Supported operating systems.
   - Existing product capabilities.
   - Architecture summary.
   - Build and verification commands.
   - Documentation references.

3. `docs/SparkMailServer_Master_Plan_v4.0.md`
   - Primary architecture and engineering master plan.
   - System architecture and design decisions.
   - Existing implementation assessments.
   - Feature requirements.
   - Engineering review standards.
   - Release roadmap and acceptance criteria.

4. `TASKLIST.md`
   - Master execution tasklist.
   - P0–P3 priorities.
   - Audit task IDs.
   - Execution waves.
   - Dependencies and acceptance criteria.
   - Actual task completion status.

5. `DOCNOTE.md`
   - Engineering decisions.
   - Implementation notes.
   - Database and migration decisions.
   - Security and architectural invariants.
   - Historical corrections and verification evidence.

6. `CHANGELOG.md`
   - Existing releases.
   - Implemented functionality.
   - Historical changes.
   - Known limitations and pending work.

7. `SECURITY.md`
   - Security baseline.
   - Mandatory security controls.
   - Vulnerability reporting rules.
   - Supported security versions.
   - Minimum security and dependency requirements.

8. `CONTRIBUTING.md`
   - Branching and development workflow.
   - Coding conventions.
   - Mandatory engineering standards.
   - Pre-PR verification.

### 2.3 Additional Authoritative Documentation

Discover and inspect the actual Markdown documentation under `docs/`.

The following documents are known repository references and should be inspected when present:

**Architecture and Engineering**

- `docs/wiki/Home.md`
- `docs/wiki/Security-and-Architecture.md`
- `docs/wiki/Mobile-UI-and-Testing.md`
- `docs/wiki/Deployment-and-Packaging.md`
- `docs/architecture/DATABASE_ERD_AND_INDEXES.md`

**API and Protocols**

- `docs/api/JMAP_AND_PROTOCOL_MAPPING.md`

**Security and Network**

- `docs/security/FIREWALL_PORT_MATRIX.md`
- `docs/security/THREAT_MODEL_AND_CWE_BASELINE.md`

**UI/UX and Localization**

- `docs/design/UI_UX_DESIGN_SYSTEM.md`

**Operations and Administration**

- `docs/guides/USER_AND_ADMIN_GUIDE_EN_ID.md`
- `docs/runbooks/DISASTER_RECOVERY.md`

These paths are repository references, not permission to assume every file exists. Verify each path.

### 2.4 Complete Markdown Inventory

In addition to the documents above, discover **all tracked Markdown files** recursively throughout the repository.

Inspect:

- Root-level `.md` files.
- `docs/**/*.md`.
- `backend/**/*.md`.
- `frontend/**/*.md`.
- `api/**/*.md`.
- `installer/**/*.md`.
- `packaging/**/*.md`.
- `scripts/**/*.md`.
- `tests/**/*.md`.
- `.github/**/*.md`.
- Other tracked documentation directories.
- Nested `AGENTS.md` and applicable agent instruction files.

Include relevant hidden documentation directories.

Exclude generated documentation, dependency caches, `node_modules`, build output, vendored third-party documentation, and unrelated external repositories unless a specific audit requires them.

For each discovered Markdown file, record:

- Repository-relative path.
- Document title.
- Purpose.
- Authority level.
- Relevant subsystem.
- Whether the document was fully inspected.
- Whether its requirements match actual implementation.
- Whether it contains outdated, contradictory, duplicated, or missing information.

Do not merely search headings or read snippets when the complete document is required to understand its requirements.

### 2.5 Repository Source and Configuration Inventory

Inspect the actual source tree and relevant configuration files.

At minimum, review:

- `backend/`
- `frontend/`
- `api/`
- `installer/`
- `packaging/`
- `scripts/`
- `tests/`
- `thirdparty/`
- `.github/`
- `docs/`
- Root-level build, package, configuration, and policy files.

Inspect the actual Go module, frontend dependencies, lockfiles, upstream version lock, service definitions, installer templates, migrations, CI workflows, and test configuration.

Do not rely on README descriptions as proof of implementation.

### 2.6 Mandatory Documentation Comparison

Compare the actual content of:

- `AGENTS.md`
- `README.md`
- `docs/SparkMailServer_Master_Plan_v4.0.md`
- `TASKLIST.md`
- `DOCNOTE.md`
- `CHANGELOG.md`
- `SECURITY.md`
- Relevant documentation discovered under `docs/`.

Identify:

1. Matching requirements.
2. Additional requirements.
3. Conflicting architectural decisions.
4. Outdated specifications.
5. Duplicate documentation.
6. Missing implementation requirements.
7. Features described inconsistently.
8. Task status discrepancies.
9. Security requirements not reflected in implementation.
10. UI/UX requirements not reflected in frontend components.

Do not arbitrarily prioritize English or Indonesian documentation.

Apply the precedence rules in `AGENTS.md` and the repository's actual governance documents.

If no explicit precedence rule resolves a contradiction, record it as an architectural decision requiring resolution. Do not silently discard either requirement.

### 2.7 Missing Documents and Access Restrictions

If any required document cannot be accessed:

- Record its exact expected path.
- State whether it is absent, inaccessible, or not tracked.
- Explain what requirements cannot be verified.
- Identify the effect on the audit.
- Continue with other accessible authoritative sources when possible.

Never invent file contents, document paths, skills, verification results, or implementation status.

Never claim that a document was read if it was not actually inspected.

---

## 3. MANDATORY PROJECT TECHNOLOGY AND ARCHITECTURE BASELINE

The actual repository implementation is the source of truth for technology versions and dependency selection.

The following describes the known SparkMailServer architecture and must be verified against source code, configuration, lockfiles, and build scripts.

### 3.1 Backend and Privilege-Separated Architecture

- Go backend.
- `CGO_ENABLED=0` production binaries where required by the established architecture.
- `sparkmail-web` unprivileged control and collaboration plane.
- `sparkmail-agent` privileged host-management daemon.
- UNIX domain socket communication.
- gRPC agent API.
- Kernel `SO_PEERCRED` authentication on Linux.
- Strict privilege separation.
- `sparkmail-cli`.
- `sparkmail-worker`.
- `sparkmail-policyd`.
- Optional `sparkmail-eas-bridge`.

Verify all actual binaries, package boundaries, communication contracts, service definitions, and privilege boundaries.

### 3.2 Frontend

- React 19.
- TypeScript.
- Vite 8.
- Tailwind CSS v4.
- i18next / react-i18next.
- Existing SparkPanelHost design language.
- AdminLTE-inspired CRUD usability where specified.
- Webmail and Admin Control Plane separation.

Verify actual versions using:

- `frontend/package.json`
- `frontend/package-lock.json`
- Root `package.json`
- Root `package-lock.json`
- Actual frontend source and build configuration.

Do not assume every version in the Master Plan is current.

### 3.3 Database

- PostgreSQL 17/18.
- SQLite WAL for supported development or single-node scenarios.
- `pgx/v5`.
- `modernc.org/sqlite`.
- Dual-database migration parity.
- Paired `.up.sql` and `.down.sql` migrations.
- Parameterized queries.
- PostgreSQL query rebinding.
- SQLite cursor safety.
- Full-text search.
- Schema migration integrity.

Inspect all migrations, repository stores, query implementations, indexes, constraints, transaction boundaries, and database tests.

### 3.4 Native Mail and Security Infrastructure

Verify the actual versions in `thirdparty/versions.lock`, upstream build scripts, and service configuration.

Known components include:

- Postfix.
- Dovecot.
- Pigeonhole.
- Rspamd.
- ClamAV.
- Amavisd-New.
- Unbound.
- Nginx.
- Coraza WAF.
- CrowdSec.
- Restic.
- OpenSSL.
- Redis/Valkey where configured.
- Native Linux firewall integration.

Inspect their actual integration, configuration, process lifecycle, permissions, service dependencies, health checks, logging, and rollback behavior.

### 3.5 Linux Packaging and Deployment

Verify:

- Debian packages.
- RPM packages.
- systemd service units.
- Installer scripts.
- Firewall configuration.
- SELinux compatibility.
- Linux distribution compatibility.
- File permissions and ownership.
- Upgrade and migration behavior.
- Backup and recovery procedures.
- Native service configuration validation.
- Rollback and recovery.

Do not assume every distribution listed in documentation has passed a real build and deployment test.

---

## 4. DNS SCOPE CORRECTION — REMOVE DNS ADMINISTRATION AS A PRODUCT FEATURE

**This is a mandatory architectural correction.**

SparkMailServer is an enterprise mail, collaboration, and security gateway platform. It must not evolve into a standalone DNS hosting, authoritative DNS management, or DNS administration product.

Remove standalone DNS administration functionality from the product's Master Plan and future product roadmap.

### 4.1 Features to Remove from the Product Master Plan

Remove or reclassify the following as out of product scope:

- Standalone DNS server administration.
- Authoritative DNS hosting.
- DNS zone hosting as a separate product capability.
- General-purpose DNS zone CRUD.
- General-purpose DNS record CRUD.
- DNS hosting dashboards.
- DNS management APIs.
- DNS administration database entities that exist solely to provide standalone DNS hosting.
- Automatic authoritative DNS provisioning.
- Automatic BIND zone export as a product feature.
- DNS synchronization dashboards.
- DNS hosting and zone lifecycle workflows.
- Standalone DNS administration CLI commands.
- DNS hosting documentation and marketing claims.
- Standalone DNS server management tasks in future execution waves.

Audit existing references in:

- `README.md`
- `docs/SparkMailServer_Master_Plan_v4.0.md`
- `TASKLIST.md`
- `DOCNOTE.md`
- `CHANGELOG.md`
- `docs/wiki/`
- `docs/guides/`
- Backend APIs and handlers.
- Frontend administration panels.
- Database migrations and models.
- Installer configuration.
- NOC diagnostics.
- API specifications and tests.

Do not leave misleading product descriptions or roadmap requirements.

### 4.2 DNS Capabilities That Must Remain

DNS lookup and resolver functionality required for mail delivery, email authentication, anti-spam, threat intelligence, and transport security must remain.

Preserve and audit:

- MX lookup.
- A and AAAA lookup.
- PTR and FCrDNS validation.
- SPF verification.
- DKIM verification and selector lookup.
- DMARC verification.
- MTA-STS discovery and policy verification.
- TLS-RPT.
- DANE and TLSA validation where implemented.
- DNSBL/RBL lookups.
- Spamhaus DQS integration.
- SMTP delivery DNS resolution.
- Internal resolver functionality required by mail and security services.
- ACME DNS-01 validation where operationally required.
- DNS-based reputation and threat-intelligence lookups.
- Unbound caching and RPZ security capabilities where required by the existing mail-security architecture.

These are mail and security dependencies, not standalone DNS hosting functionality.

### 4.3 Unbound and RPZ Classification

Do not remove Unbound merely because DNS administration is being removed.

Evaluate its actual role in:

- Mail delivery resolution.
- DNSBL/RBL.
- Spamhaus DQS.
- Threat-intelligence filtering.
- RPZ-based malicious-domain protection.
- DNS caching and resolver performance.

Retain only capabilities justified by the mail/security architecture.

Do not introduce or retain an authoritative DNS server as an independent SparkMailServer product component.

### 4.4 Existing DNS Implementation Disposition

Do not blindly delete code, migrations, or APIs.

First classify each existing component:

1. Standalone DNS administration — remove from product scope.
2. Mail DNS diagnostics — retain.
3. DNS-based mail authentication — retain.
4. DNS resolver — retain where required.
5. RPZ threat intelligence — retain where justified.
6. Historical DNS administration data — assess migration and backward compatibility.
7. Mixed-purpose components — separate responsibilities before remediation.

If removing a feature requires database migration, API removal, or frontend changes, establish dependencies and backward compatibility first.

Preserve mail delivery and security behavior.

Update the Master Plan, README, TASKLIST, DOCNOTE, CHANGELOG, API documentation, UI/UX documentation, and operator guides consistently.

Do not claim DNS administration has been removed from the running implementation until the corresponding code changes, migration behavior, tests, and acceptance criteria have actually been completed.

---

## 5. EXISTING FEATURE INVENTORY AND IMPLEMENTATION AUDIT

Audit all existing SparkMailServer functionality before proposing replacements or new architecture.

The following is a known capability inventory derived from project documentation. Every item must be checked against the actual source code and tests.

### 5.1 Core Mail Infrastructure

- SMTP inbound and outbound.
- Postfix integration.
- Postscreen.
- SMTP submission.
- SMTPS.
- Dovecot IMAP.
- POP3 and POP3S where enabled.
- LMTP delivery.
- ManageSieve.
- Pigeonhole.
- Virtual domains.
- Mailbox and account provisioning.
- Aliases.
- Distribution lists.
- Mail routing.
- Transport maps.
- Queue management.
- Mail delivery tracking.
- Mailbox quotas.
- Vacation autoresponder.
- Sieve filters.
- Mail migration and synchronization.

### 5.2 Anti-Spam and Antivirus

- Rspamd integration.
- ClamAV integration.
- Amavisd-New integration.
- Unified policy daemon.
- Greylisting.
- Postscreen.
- RBL monitoring.
- Spamhaus DQS.
- RPZ threat intelligence.
- Incoming IP blocklists.
- Domain-level spam policies.
- Quarantine management.
- Quarantine release.
- Bayes learning.
- Spam/ham classification.
- Mail authentication and reputation.
- Outbound suppression lists.
- Per-domain policy controls.

### 5.3 Security and Infrastructure

- Dual-plane privilege separation.
- SO_PEERCRED verification.
- UNIX socket gRPC.
- Zero-shell execution.
- `execsafe.RunDirect`.
- Filesystem confinement.
- `openat2`.
- `os.OpenRoot`.
- Atomic configuration changes.
- File locking.
- Native configuration validation.
- Firewall management.
- nftables.
- firewalld.
- CrowdSec.
- Geo-ACL.
- Coraza WAF.
- Security posture monitoring.
- Audit logs.
- TLS management.
- Certificate lifecycle.
- Secret management.
- Rate limiting.
- CSRF protection.
- SSRF protection.
- Session security.
- Tenant isolation.

### 5.4 Webmail and Collaboration

- Webmail.
- Unified inbox.
- Multi-account support.
- Conversation threading.
- Folder management.
- Smart folders.
- Search.
- Attachments.
- Composer.
- Templates.
- Identities.
- Shared Inbox.
- Private internal notes.
- Shared drafts.
- Collaboration workflows.
- Calendar.
- CalDAV.
- Contacts.
- CardDAV.
- Global Address List.
- Tasks.
- VTODO.
- Briefcase.
- WebDAV.
- Exchange ActiveSync.
- Mobile responsiveness.
- User preferences.
- Keyboard shortcuts.
- Command Palette.
- Offline and PWA capabilities where implemented.

### 5.5 Administrative Control Plane

- Dashboard.
- Domain management.
- Account management.
- Class of Service.
- Mail routing.
- Mail policy.
- DKIM management and rollover.
- TLS management.
- RBL and Postscreen controls.
- Security firewall.
- WAF.
- Threat-intelligence feeds.
- CrowdSec.
- Delegated administrators.
- RBAC.
- SSO.
- OIDC.
- SAML 2.0.
- LDAP/LDAPS.
- MFA.
- Audit logs.
- NOC and SLA monitoring.
- Backup management.
- Migration management.
- HSM.
- eDiscovery.
- Mobile device management.
- Web terminal.
- Configuration snapshots and rollback.

### 5.6 Backup, Migration and Disaster Recovery

- Restic.
- Encrypted backup.
- Local backup.
- S3.
- SFTP.
- Scheduled backups.
- Retention policy.
- Backup verification.
- Restore verification.
- Migration bundle export.
- Migration bundle inspection.
- SHA-256 manifest validation.
- Safe archive extraction.
- Transactional restore.
- Disaster recovery.
- Recovery time objective.
- Recovery point objective.

### 5.7 NOC and SLA

Audit:

- Availability monitoring.
- Probe history.
- Incidents.
- Error budgets.
- MTTR.
- SMTP diagnostics.
- TLS diagnostics.
- Port checks.
- RBL diagnostics.
- Mail authentication checks.
- DNS lookups required for mail diagnostics.
- SSRF-safe network probes.
- Daemon health.
- Operational telemetry.

Remove standalone DNS administration functionality from NOC. Preserve DNS lookup diagnostics required for email operations.

### 5.8 Feature Audit Classification

For every discovered feature, classify it as:

- `IMPLEMENTED_VERIFIED`
- `IMPLEMENTED_PARTIALLY_VERIFIED`
- `IMPLEMENTED_BUT_BROKEN`
- `DOCUMENTED_NOT_IMPLEMENTED`
- `IMPLEMENTED_NOT_DOCUMENTED`
- `PLANNED_NOT_STARTED`
- `DEPRECATED`
- `OUT_OF_SCOPE`
- `BLOCKED`
- `REQUIRES_EXTERNAL_VALIDATION`

Each classification must have evidence.

Evidence may include:

- Source file paths.
- Relevant functions and symbols.
- API routes.
- Database tables and migrations.
- Frontend components.
- Unit tests.
- Integration tests.
- E2E tests.
- Build output.
- Runtime verification.
- Configuration validation.
- Relevant documentation.

A checkbox in TASKLIST.md is not proof of implementation.

A feature described in README.md is not proof of working behavior.

A passing unit test alone is not proof of production readiness.

---

## 6. CANONICAL ENGINEERING REVIEW PILLARS

Use the exact **30 Engineering Review Pillars (7 Tiers)** defined in the SparkMailServer Master Plan and AGENTS.md.

Do not substitute the 38 Engineering Review Pillars from ZMail Rust.

Do not rename, merge, omit, or invent pillars.

### Tier 1 — Correctness

1. Bug.
2. Syntax.
3. Runtime.
4. Logic.

### Tier 2 — Resource and Concurrency

5. Memory.
6. Resource Leak.
7. Concurrency.
8. Thread Safety.

### Tier 3 — Code Hygiene

9. Dead Code.
10. Duplicate Code.
11. Circular Dependency.

### Tier 4 — Security and Trust

12. Security CVE/CWE/CVSS — OWASP Top 25 and MITRE CWE Top 50.
13. Input Validation.
14. Error and Exception Handling.
15. Performance Bottleneck.

### Tier 5 — Architecture and Structure

16. Architecture.
17. Module.
18. Interface.
19. Integration.
20. Dependency.

### Tier 6 — Compatibility

21. API Compatibility.
22. Backward Compatibility.
23. Scalability.

### Tier 7 — Quality and Assurance

24. Linter.
25. Coding Standard.
26. Maintainability — ISO 5055.
27. Readability.
28. Unit Test.
29. Integration and Regression Test.
30. Test Coverage.

Evaluate all 30 pillars against every relevant subsystem.

Record:

- Finding.
- Severity.
- Affected component.
- Source evidence.
- Reproduction steps.
- Technical impact.
- Recommended remediation.
- Regression risk.
- Verification method.
- Acceptance criteria.

---

## 7. MANDATORY SKILL OPERATIONAL STACK

Inspect the actual skill instructions and available skills before choosing the execution methodology.

Use the Skill Operational Stack defined by AGENTS.md and the Master Plan.

Do not fabricate installed skills or claim that a skill was applied without inspecting its instructions.

Identify and use applicable skills covering:

### 7.1 Architecture and Planning

- Spec-driven development.
- Architecture patterns.
- System design.
- Planning and task breakdown.
- API design.
- Database architecture.
- Technical documentation and ADRs.

### 7.2 Backend Engineering

- Go architecture.
- Go concurrency.
- Go security.
- gRPC.
- REST API design.
- PostgreSQL.
- SQLite.
- Linux systems programming.
- Mail infrastructure integration.

### 7.3 Frontend Engineering

- React.
- TypeScript.
- Modern JavaScript.
- Tailwind CSS v4.
- Component architecture.
- State management.
- Frontend performance.
- Responsive interface engineering.

### 7.4 UI/UX and Visual Design

- UI/UX design.
- Design systems.
- Visual consistency.
- Information architecture.
- Interaction design.
- Dashboard design.
- Webmail usability.
- Accessibility.
- WCAG 2.2.
- Responsive design.
- Mobile-first interface review.

### 7.5 Security and Quality

- Application security.
- Threat modeling.
- OWASP.
- CWE.
- Secure coding.
- Supply-chain security.
- Testing and QA.
- Regression testing.
- Verification before completion.
- Systematic debugging.
- Code review.

Read relevant skill instructions and supporting references before applying their methods.

If a required skill is unavailable, record the limitation and use the nearest verified repository-defined procedure without pretending the missing skill was executed.

---

## 8. UI/UX DESIGN SYSTEM AND FULL PRODUCT EXPERIENCE AUDIT

Perform a dedicated UI/UX audit of both the Webmail Workspace and Administrative Control Plane.

Do not limit UI/UX review to checking whether pages compile.

### 8.1 Design System Compliance

Use `docs/design/UI_UX_DESIGN_SYSTEM.md` and the actual frontend design tokens as the primary references.

Audit:

- OLED Dark Mode.
- Light Mode.
- Design tokens.
- Typography.
- Icon consistency.
- Color contrast.
- Spacing.
- Borders.
- Elevation.
- Component consistency.
- Responsive breakpoints.
- Loading states.
- Empty states.
- Error states.
- Success feedback.
- Confirmation dialogs.
- Form validation.
- Data tables.
- Drawers.
- Modals.
- Tooltips.
- Dropdowns.
- Navigation.
- Accessibility.

Do not introduce a separate visual design language without an authorized architectural reason.

### 8.2 Admin Control Plane

Review:

- Navigation structure.
- Dashboard hierarchy.
- Sidebar and topbar consistency.
- Information density.
- KPI cards.
- Data tables.
- Search and filters.
- Bulk actions.
- Forms.
- Configuration editors.
- Security panels.
- Mail management workflows.
- Monitoring and telemetry.
- Error handling.
- Confirmation and destructive actions.
- Role-based access visibility.
- Mobile administration.

### 8.3 Webmail Workspace

Review:

- Top-tab navigation.
- Mailbox and Shared Inbox switching.
- Message list.
- Conversation view.
- Reading pane.
- Composer.
- Attachment preview.
- Search.
- Folder navigation.
- Calendar.
- Contacts.
- Tasks.
- Briefcase.
- User preferences.
- Quick Settings.
- Profile menu.
- Mobile navigation.
- Touch interactions.
- Keyboard navigation.

Preserve the separation between private internal collaboration notes and outbound SMTP messages.

### 8.4 Accessibility

Validate:

- Semantic HTML.
- Keyboard navigation.
- Focus management.
- Screen-reader labels.
- ARIA attributes.
- Color contrast.
- Target size.
- Form accessibility.
- Dialog accessibility.
- Table accessibility.
- Reduced-motion support.
- WCAG 2.2 requirements.

### 8.5 Responsive Testing

Verify the documented responsive matrix against actual implementation.

Include:

- 320px.
- 360px.
- 375px.
- 390px.
- 414px.
- 430px.
- Tablet.
- Laptop.
- Desktop.
- Ultrawide.
- 1920px.
- 2560px.
- 3840px.

Inspect landscape mode and mobile browser viewport behavior.

Use existing Playwright tests and add focused regression tests where needed.

### 8.6 Localization

Verify English (`en`) and Bahasa Indonesia (`id`) parity.

Audit:

- Translation keys.
- Missing translations.
- Hardcoded text.
- Date/time formatting.
- Number formatting.
- Validation messages.
- Notifications.
- Email templates.
- Navigation.
- Accessibility labels.
- CLI messages.

Preserve 100% translation-key parity where required by the project.

Do not silently change established product terminology.

---

## 9. SECURITY AND INFRASTRUCTURE AUDIT

Perform a comprehensive security assessment of the complete application and Linux integration.

### 9.1 Privilege Separation

Verify:

- Unprivileged `sparkmail-web`.
- Privileged `sparkmail-agent`.
- Zero-capability web service.
- UNIX socket permissions.
- SO_PEERCRED.
- gRPC authorization.
- Caller UID verification.
- Request authorization.
- Service isolation.
- systemd hardening.

### 9.2 Command Execution

Verify:

- No `sh -c`.
- No `bash -c`.
- No `eval`.
- No shell interpolation.
- Canonical `execsafe.RunDirect`.
- Executable allowlists.
- Argument validation.
- Environment sanitization.
- Exit-code handling.
- Timeout handling.
- Output capture.

### 9.3 Filesystem and Archive Security

Verify:

- `openat2`.
- `RESOLVE_BENEATH`.
- `RESOLVE_NO_SYMLINKS`.
- `os.OpenRoot`.
- Path traversal prevention.
- Symlink protection.
- Atomic writes.
- File locking.
- Temporary-file handling.
- Ownership and permission correctness.
- Archive extraction.
- Tar-slip prevention.
- Decompression-bomb protection.

### 9.4 Mail Security

Verify:

- SMTP smuggling protections.
- TLS enforcement.
- STARTTLS.
- SASL.
- DKIM.
- SPF.
- DMARC.
- ARC where implemented.
- MTA-STS.
- TLS-RPT.
- DANE.
- Sieve injection prevention.
- MIME parser safety.
- Attachment scanning.
- HTML sanitization.
- Remote image blocking.
- Quarantine security.
- Mail queue integrity.
- Internal note confidentiality.

### 9.5 Web and API Security

Verify:

- Authentication.
- Authorization.
- RBAC.
- MFA.
- Session lifecycle.
- CSRF.
- CORS.
- SSRF.
- XSS.
- SQL injection.
- Path traversal.
- Request validation.
- Rate limiting.
- WebSocket origin validation.
- Token leakage.
- Audit logging.
- Tenant isolation.

### 9.6 Supply Chain

Inspect:

- Go dependencies.
- npm dependencies.
- Lockfiles.
- Third-party source versions.
- Upstream checksums.
- License compliance.
- SBOM.
- Vulnerability scanning.
- CI action pinning.
- Reproducible builds where applicable.

Do not upgrade dependencies blindly. Establish compatibility, security impact, and regression tests before changing pinned versions.

---

## 10. DATABASE AND DATA INTEGRITY AUDIT

Inspect all actual database schemas and migrations.

Verify:

1. PostgreSQL and SQLite schema parity.
2. Paired up/down migration consistency.
3. Migration ordering.
4. Foreign keys.
5. Unique constraints.
6. Indexes.
7. Query plans.
8. Transaction boundaries.
9. Race conditions.
10. Deadlocks.
11. Connection-pool behavior.
12. SQLite WAL behavior.
13. Full-text search.
14. Data retention.
15. Audit integrity.
16. Tenant isolation.
17. Backup consistency.
18. Restore compatibility.
19. Data migration safety.
20. Historical schema compatibility.

Identify tables and fields associated exclusively with removed standalone DNS administration functionality.

Do not drop existing tables or data without a documented migration plan, compatibility assessment, backup, and rollback strategy.

---

## 11. BUILD, CI/CD, TESTING AND VERIFICATION

Use repository-defined commands from README.md, AGENTS.md, CONTRIBUTING.md, Makefile, package manifests, and CI workflows.

Do not invent replacement build commands.

### 11.1 Documentation and Static Analysis

Run applicable checks:

- Markdown lint.
- Prettier check.
- Trunk.
- YAML lint.
- Actionlint.
- ShellCheck.
- shfmt.
- Go formatting.
- Go vet.
- golangci-lint.
- staticcheck.
- gosec.
- govulncheck.
- Frontend ESLint.
- TypeScript typecheck.
- i18n parity.
- Protobuf lint.
- OpenAPI validation.

### 11.2 Backend

Verify:

- Unit tests.
- Race tests.
- Integration tests.
- API tests.
- Database tests.
- Security tests.
- Linux cross-compilation.
- Static binary requirements.
- Build reproducibility where applicable.

### 11.3 Frontend

Verify:

- ESLint.
- TypeScript.
- Vitest.
- Production build.
- Component tests.
- Integration tests.
- Playwright E2E.
- Responsive behavior.
- Accessibility.
- Browser console errors.
- Network errors.
- Localization parity.

### 11.4 Infrastructure

Verify:

- Native mail configuration syntax.
- Dovecot configuration.
- Rspamd configuration.
- Unbound configuration where retained.
- Nginx configuration.
- Coraza configuration.
- Firewall rules.
- systemd units.
- Installer idempotency.
- Package installation.
- Package upgrade.
- Service restart and recovery.
- Rollback behavior.

### 11.5 Distribution Compatibility

Evaluate the supported Debian, Ubuntu, RHEL, Rocky Linux, and AlmaLinux versions declared in the current authoritative documentation.

Distinguish:

- Build verified.
- CI verified.
- Installation verified.
- Runtime verified.
- Upgrade verified.
- Security verified.
- Not yet tested.

Never label a distribution fully supported solely because its name appears in README.md.

---

## 12. MASTER PLAN, TASKLIST AND DOCUMENTATION RECONCILIATION

After the audit, reconcile the project's authoritative documentation.

### 12.1 Master Plan

Update `docs/SparkMailServer_Master_Plan_v4.0.md` as the primary architecture and engineering plan.

Ensure it accurately describes:

- Current architecture.
- Actual technology versions.
- Verified features.
- Feature gaps.
- Security requirements.
- UI/UX standards.
- Database design.
- Deployment architecture.
- Supported distributions.
- Test requirements.
- Release gates.
- DNS scope correction.
- Prioritized remediation roadmap.

Do not retain obsolete ZMail Rust references or unrelated DNS administration requirements.

Do not silently overwrite important historical decisions.

Preserve useful architectural history and record authorized corrections.

### 12.2 TASKLIST

Update `TASKLIST.md` only according to verified implementation and audit results.

Requirements:

- Preserve existing task IDs where still valid.
- Preserve priority definitions.
- Preserve meaningful dependency relationships.
- Retain completed tasks that have verified evidence.
- Reopen tasks whose implementation does not satisfy acceptance criteria.
- Add new tasks only for genuine gaps.
- Remove or reclassify standalone DNS administration tasks.
- Preserve mail-related DNS diagnostic and resolver tasks.
- Avoid duplicate task IDs.
- Define measurable acceptance criteria.
- Define verification commands.
- Define dependencies.
- Define completion evidence.

Never mark a task complete simply because its source code exists.

### 12.3 DOCNOTE

Update `DOCNOTE.md` with:

- Important engineering decisions.
- Architecture corrections.
- Security remediation.
- Database changes.
- API changes.
- Feature scope changes.
- Compatibility considerations.
- Verification evidence.
- Known limitations.

### 12.4 CHANGELOG

Record meaningful user-visible changes and release-relevant corrections.

Do not use CHANGELOG as a substitute for task tracking or technical implementation notes.

### 12.5 README

Ensure the README reflects actual product capabilities.

Remove standalone DNS hosting and administration claims from the product overview.

Preserve accurate descriptions of DNS-dependent mail authentication, resolver, reputation, and threat-intelligence functionality.

Keep build commands and supported platform claims aligned with verified repository configuration.

### 12.6 Documentation Consistency

Cross-check every updated document against:

- Source code.
- Configuration.
- Database migrations.
- API contracts.
- Tests.
- Actual supported behavior.

No document should claim a feature is production-ready without corresponding evidence.

---

## 13. EXECUTION GOVERNANCE AND BASELINE

Before changing files, establish a complete execution baseline.

Record:

- Repository root.
- Git branch.
- Current commit SHA.
- Git working-tree status.
- Existing user modifications.
- Repository structure.
- All tracked Markdown files.
- Mandatory documentation inspection status.
- Actual architecture.
- Existing feature inventory.
- Current task status.
- Applicable skills.
- Build and test environment.
- Laptop resource and safety constraints.

Preserve all existing user modifications.

Do not reset, clean, overwrite, or reformat unrelated files.

Do not perform broad changes outside the requested scope.

Do not commit, push, deploy, or restart production services without explicit authorization.

Do not introduce Docker, Podman, Docker Compose, JVM, Java runtime, or unapproved sidecar services into the architecture.

Follow AGENTS.md for local build and resource safety.

Production builds must use the repository-approved Linux Dev/Staging VM or GitHub Actions workflow where required.

---

## 14. FINDINGS CLASSIFICATION

Classify every audit finding using the following severity levels:

- `P0 — CRITICAL`: Active security vulnerability, data loss risk, privilege escalation, mail service failure, or critical architecture violation.
- `P1 — HIGH`: Major functional defect, security weakness, broken integration, or production-blocking issue.
- `P2 — MEDIUM`: Significant reliability, performance, usability, maintainability, or compatibility issue.
- `P3 — LOW`: Minor defect, cleanup, documentation improvement, or non-critical optimization.
- `INFO`: Verified observation or recommendation without an immediate defect.

Every finding must include:

1. Finding ID.
2. Severity.
3. Affected subsystem.
4. Description.
5. Evidence.
6. Root cause.
7. Business and technical impact.
8. Recommended correction.
9. Regression risk.
10. Dependencies.
11. Acceptance criteria.
12. Verification procedure.

Avoid speculative findings.

Separate confirmed defects from risks and recommendations.

---

## 15. EXECUTION PHASES

Once the documentation, skills, repository baseline, and existing task status have been inspected, proceed directly with the requested work.

Do not stop after producing a documentation summary when implementation has been authorized.

Do not restart completed work unnecessarily.

Do not ask repetitive clarification questions when repository evidence is sufficient.

### Phase 0 — Repository Discovery and Governance

- Inspect Git state.
- Inspect repository structure.
- Inventory all Markdown documentation.
- Read mandatory documents.
- Inspect applicable skills.
- Establish the current architecture.
- Inventory existing features.
- Reconcile task status.
- Establish build and test baseline.

**Gate:** No implementation begins before the baseline and applicable requirements are understood.

### Phase 1 — Architecture and Product Scope Audit

- Audit the dual-plane architecture.
- Audit Go and frontend architecture.
- Audit database architecture.
- Audit native mail integration.
- Audit Linux packaging.
- Audit the DNS product-scope correction.
- Identify architectural inconsistencies.
- Establish the verified feature inventory.

**Gate:** Produce a traceable architecture and feature-gap assessment.

### Phase 2 — Backend, Database and Infrastructure Audit

- Audit all Go packages.
- Audit API routes.
- Audit gRPC.
- Audit privilege boundaries.
- Audit database repositories and migrations.
- Audit native mail configuration.
- Audit security integration.
- Audit backup and migration.
- Audit NOC and monitoring.
- Audit deployment and packaging.

**Gate:** All P0/P1 findings have remediation plans and acceptance criteria.

### Phase 3 — Frontend and UI/UX Audit

- Audit Admin Control Plane.
- Audit Webmail.
- Audit Shared Inbox.
- Audit collaboration modules.
- Audit design tokens.
- Audit accessibility.
- Audit responsive behavior.
- Audit localization.
- Audit frontend performance.
- Audit UI integration with backend APIs.

**Gate:** Every major UI/UX finding has a documented remediation plan and regression criteria.

### Phase 4 — Security, Reliability and Performance Remediation

- Fix confirmed critical defects.
- Fix privilege and filesystem weaknesses.
- Fix authentication and authorization defects.
- Fix mail security issues.
- Fix database integrity issues.
- Fix concurrency and resource problems.
- Fix performance bottlenecks.
- Preserve established architectural invariants.

**Gate:** Relevant security and regression tests pass.

### Phase 5 — Documentation and Production Finalization

- Reconcile Master Plan.
- Reconcile TASKLIST.
- Update DOCNOTE.
- Update CHANGELOG.
- Update README.
- Update relevant API, UI/UX, security, and operations documentation.
- Verify build and test suites.
- Verify packages and deployment procedures.
- Produce final audit report.

**Gate:** All production acceptance criteria are evidenced, and unresolved limitations are explicitly recorded.

---

## 16. IMPLEMENTATION RULES

When implementation is authorized:

1. Fix root causes, not symptoms.
2. Follow existing code patterns and architecture.
3. Keep changes minimal and cohesive.
4. Preserve API and database compatibility unless an authorized change requires otherwise.
5. Add regression tests for confirmed defects.
6. Maintain paired database migrations.
7. Preserve security invariants.
8. Preserve mail delivery behavior.
9. Preserve user data.
10. Maintain EN/ID translation parity.
11. Keep UI changes consistent with the existing design system.
12. Update relevant documentation and task status.
13. Run applicable verification after every logical change.
14. Record commands and actual results.
15. Never claim success without verification.

Do not introduce speculative features while fixing existing functionality.

Do not perform unrelated refactoring.

Do not replace a working subsystem merely because another implementation appears more modern.

---

## 17. FINAL DELIVERABLES

Produce the following deliverables.

### 17.1 Repository Audit Report

A complete audit report containing:

- Repository baseline.
- Documentation inventory.
- Architecture assessment.
- Existing feature inventory.
- Verified implementation status.
- Findings by severity.
- Security assessment.
- Database assessment.
- UI/UX assessment.
- Performance assessment.
- Compatibility assessment.
- Production-readiness assessment.

### 17.2 Feature Verification Matrix

For every major product feature, record:

- Feature name.
- Subsystem.
- Documentation reference.
- Implementation path.
- API/database dependencies.
- Test evidence.
- Verification status.
- Outstanding work.

### 17.3 Engineering Pillar Assessment

Provide the results for all canonical 30 Engineering Review Pillars.

### 17.4 UI/UX Review

Provide:

- Design-system compliance.
- Admin UI findings.
- Webmail findings.
- Responsive findings.
- Accessibility findings.
- Localization findings.
- Recommended improvements.
- Verification evidence.

### 17.5 Security Assessment

Provide:

- Threat model findings.
- CWE/CVE assessment.
- Privilege separation review.
- Mail security review.
- API and frontend security review.
- Infrastructure security review.
- Supply-chain assessment.

### 17.6 Updated Documentation

Where authorized and necessary, update:

- `docs/SparkMailServer_Master_Plan_v4.0.md`
- `TASKLIST.md`
- `DOCNOTE.md`
- `CHANGELOG.md`
- `README.md`
- Relevant existing documentation under `docs/`

Do not invent additional authoritative documents unless there is a demonstrated documentation gap and the new document is integrated into the existing documentation structure.

### 17.7 Verification Report

Record:

- Exact commands executed.
- Pass/fail status.
- Relevant test output.
- Build results.
- Security scan results.
- Known environment limitations.
- Tests that could not be run.
- Remaining production blockers.

### 17.8 Final Change Summary

Provide:

- Modified files.
- New files.
- Removed files.
- Architectural changes.
- Security changes.
- UI/UX changes.
- Database changes.
- Documentation changes.
- Tasklist changes.
- Verification results.
- Outstanding work.

---

## 18. PRODUCTION READINESS ACCEPTANCE CRITERIA

SparkMailServer must not be declared production-ready until the following have been verified:

1. Dual-plane privilege separation is enforced.
2. Privileged operations are restricted to the authorized agent.
3. No prohibited shell execution exists in protected backend paths.
4. Filesystem confinement and archive handling are secure.
5. SMTP, IMAP, and other enabled mail protocols work correctly.
6. Mail authentication and anti-spam controls operate correctly.
7. Database migrations are consistent and recoverable.
8. API authorization and tenant isolation are verified.
9. Backup and restore procedures are tested.
10. UI/UX is consistent with the approved design system.
11. Accessibility and responsive requirements pass.
12. EN/ID localization parity passes.
13. Security tests and applicable static analysis pass.
14. Linux builds and packages are verified.
15. Installation, upgrade, rollback, and recovery are documented and tested.
16. No critical or high-severity unresolved finding remains without explicit risk acceptance.
17. Documentation accurately reflects actual implementation.
18. Task completion is supported by test and implementation evidence.
19. Standalone DNS administration is excluded from the approved product scope.
20. Mail-related DNS lookup, resolver, authentication, and security dependencies remain functional.

Do not mark any acceptance criterion complete without evidence.

---

## 19. FINAL EXECUTION DIRECTIVE

Work exclusively on **SparkMailServer**.

Use the actual repository documents, source code, configuration, tests, and established engineering rules.

The canonical Master Plan is `docs/SparkMailServer_Master_Plan_v4.0.md`.

The canonical execution tasklist is `TASKLIST.md`.

The canonical agent instructions are `AGENTS.md`.

Use the canonical 30 Engineering Review Pillars, not the 38-pillar ZMail Rust framework.

Remove standalone DNS administration from the product Master Plan while preserving DNS functionality required for mail delivery, authentication, reputation, resolver operations, and security.

Inspect all tracked Markdown documentation and the actual `docs/` structure before making documentation decisions.

Reconcile documented requirements with source-code implementation and test evidence.

Proceed through the defined phases without unnecessary clarification requests.

When implementation is authorized, execute the required work rather than stopping at analysis.

Preserve existing working functionality and user modifications.

Do not fabricate completion, verification, compatibility, or production-readiness claims.

**The final result must be a technically accurate, security-hardened, fully documented, maintainable, and verifiably production-ready SparkMailServer — not a ZMail Rust adaptation or a standalone DNS management product.**

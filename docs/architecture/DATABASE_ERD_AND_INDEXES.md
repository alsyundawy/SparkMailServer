# SparkMailServer — Dual-DB (PostgreSQL 17/18 + SQLite WAL) 34-Table ERD & Partition Plan

> **Task ID:** `SMS-004`
> **Compatibility:** Additive evolution preserving `SparkPanelHost` `001–003` core schema while delivering full **34-table** SparkMailServer enterprise schema on **PostgreSQL 17/18 (`pgx/v5`)** and **SQLite `WAL` (`modernc.org/sqlite`)**.

## 1. Dual-Backend Portability & Partitioning Strategy

| Aspect                  | PostgreSQL `17/18` (`pgx/v5`)                                                                                        | SQLite `WAL` (`modernc.org/sqlite`)                                       |
| :---------------------- | :------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------ |
| **Timestamps**          | `TIMESTAMPTZ NOT NULL DEFAULT now()`                                                                                 | `TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`                            |
| **Booleans**            | `BOOLEAN NOT NULL DEFAULT TRUE/FALSE`                                                                                | `BOOLEAN NOT NULL DEFAULT TRUE/FALSE` (`0`/`1` portable)                  |
| **Identifiers**         | `TEXT PRIMARY KEY` (UUIDv7 / opaque string) or `BIGINT GENERATED ALWAYS AS IDENTITY` for partitioned logs            | `TEXT PRIMARY KEY` / `INTEGER PRIMARY KEY AUTOINCREMENT`                  |
| **Full-Text Search**    | `TSVECTOR` generated/stored column + `GIN` index (`to_tsvector('simple', ...)`)                                      | `FTS5` virtual table (`messages_fts`) or normalized `LIKE`/token fallback |
| **Range Partitioning**  | Declarative monthly `PARTITION BY RANGE (created_at)` on `mail_tracking_events`, `audit_logs`, `telemetry_snapshots` | Indexed base table with automated retention pruning worker                |
| **Migration Integrity** | `schema_migrations` (`version`, `sha256`, `applied_at`) — startup aborts on checksum drift (`SMS-AUD-07`)            | Identical `schema_migrations` checksum verification + paired `*.down.sql` |

## 2. Entity-Relationship Overview (34 Core Tables Across 5 Subsystems)

```mermaid
erDiagram
    organizations ||--o{ domains : owns
    domains ||--o{ domain_aliases : aliases
    domains ||--o{ classes_of_service : defines
    organizations ||--o{ accounts : contains
    classes_of_service ||--o{ accounts : governs
    accounts ||--o{ account_identities : sends_as
    accounts ||--o{ auth_devices : secures
    accounts ||--o{ user_sessions : authenticates
    accounts ||--o{ roles_permissions : grants

    domains ||--o{ aliases : routes
    domains ||--o{ distribution_lists : groups
    distribution_lists ||--o{ distribution_list_members : includes
    accounts ||--o{ mailboxes : owns
    mailboxes ||--o{ threads : groups
    threads ||--o{ messages : holds
    messages ||--o{ attachments : attaches
    accounts ||--o{ sieve_scripts : filters
    accounts ||--o| vacations : autoresponds

    domains ||--o{ shared_inboxes : hosts
    shared_inboxes ||--o{ shared_inbox_members : authorizes
    shared_inboxes ||--o{ assignments : tracks
    threads ||--o{ internal_comments : discusses
    threads ||--o{ presence_indicators : locks
    shared_inboxes ||--o{ shared_drafts : drafts
    shared_inboxes ||--o{ team_templates : templates
    shared_inboxes ||--o{ auto_assignment_rules : routes

    accounts ||--o{ calendars : owns
    calendars ||--o{ calendar_events : stores
    accounts ||--o{ address_books : owns
    address_books ||--o{ contacts : stores
    calendars ||--o{ tasks : schedules
    accounts ||--o{ briefcase_files : stores
    briefcase_files ||--o{ briefcase_versions : versions
    briefcase_files ||--o{ briefcase_share_links : shares

    domains ||--o{ gateway_rule_objects : scopes
    gateway_rule_objects ||--o{ gateway_rules : binds
    domains ||--o{ transport_maps : relays
    domains ||--o{ quarantine_items : isolates
    domains ||--o{ mail_tracking_events : traces
    domains ||--o{ throttle_policies : caps
    domains ||--o{ blacklist_whitelist_entries : overrides
```

## 3. Complete 34-Table Catalog & Index Specification

### Subsystem A: Identity, Multi-Tenancy, RBAC & COS (`9` Tables)

|  #  | Table                | Key Columns & Constraints                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Critical Indexes                                                       |
| :-: | :------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------- |
|  1  | `organizations`      | `id`, `name UNIQUE`, `slug UNIQUE`, `status`, `max_domains`, `max_accounts`, `created_at`                                                                                                                                                                                                                                                                                                                                                                                                                                        | `UNIQUE(slug)`                                                         |
|  2  | `domains`            | `id`, `org_id FK->organizations`, `domain_name UNIQUE`, `dkim_selector`, `dkim_rsa_public`, `dkim_ed25519_public`, `mta_sts_mode`, `catchall_address`, `disclaimer_html`, `disclaimer_text`, `auth_mode`, `status`, `created_at`                                                                                                                                                                                                                                                                                                 | `idx_domains_org(org_id)`                                              |
|  3  | `domain_aliases`     | `id`, `domain_id FK->domains`, `alias_domain UNIQUE`, `active`, `created_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `idx_domain_aliases_dom(domain_id)`                                    |
|  4  | `classes_of_service` | `id`, `org_id FK->organizations`, `name`, `quota_mb`, `max_send_hour`, `max_msg_bytes`, `retention_days`, `imap_enabled`, `pop3_enabled`, `jmap_enabled`, `dav_enabled`, `eas_enabled`, `sieve_enabled`, `smime_enabled`, `is_default`, `created_at`                                                                                                                                                                                                                                                                             | `UNIQUE(org_id, name)`                                                 |
|  5  | `accounts`           | `id`, `org_id FK->organizations`, `domain_id FK->domains`, `cos_id FK->classes_of_service`, `email UNIQUE`, `local_part`, `display_name`, `password_hash`, `password_scheme`, `role` (`global_admin`\|`domain_admin`\|`inbox_manager`\|`helpdesk`\|`auditor`\|`user`), `locale` (`en`\|`id`), `theme` (`dark`\|`light`\|`system`), `status` (`active`\|`locked`\|`terminating`), `quota_override_mb`, `litigation_hold`, `is_resource`, `resource_type`, `allowed_cidrs_json`, `password_changed_at`, `deleted_at`, `created_at` | `UNIQUE(domain_id, local_part)`, `idx_accounts_org_role(org_id, role)` |
|  6  | `account_identities` | `id`, `account_id FK->accounts`, `display_name`, `from_email`, `reply_to`, `signature_html`, `is_default`, `created_at`                                                                                                                                                                                                                                                                                                                                                                                                          | `idx_identities_acc(account_id)`                                       |
|  7  | `roles_permissions`  | `id`, `account_id FK->accounts`, `scope_type` (`global`\|`org`\|`domain`), `scope_id`, `role`, `granted_by`, `created_at`                                                                                                                                                                                                                                                                                                                                                                                                        | `UNIQUE(account_id, scope_type, scope_id)`                             |
|  8  | `auth_devices`       | `id`, `account_id FK->accounts`, `kind` (`totp`\|`webauthn`\|`app_password`), `name`, `secret_or_hash`, `credential_id`, `scopes_json`, `last_used_at`, `revoked_at`, `created_at`                                                                                                                                                                                                                                                                                                                                               | `idx_auth_devices_acc_kind(account_id, kind)`                          |
|  9  | `user_sessions`      | `id`, `account_id FK->accounts`, `impersonator_id FK->accounts`, `token_hash UNIQUE`, `ip_address`, `user_agent`, `expires_at`, `revoked_at`, `created_at`                                                                                                                                                                                                                                                                                                                                                                       | `idx_sessions_acc(account_id)`, `idx_sessions_exp(expires_at)`         |

### Subsystem B: Mail Core, Routing & Filtering (`9` Tables)

|  #  | Table                       | Key Columns & Constraints                                                                                                                                                                                                                                                                                                                                                                     | Critical Indexes                                                                                              |
| :-: | :-------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| 10  | `aliases`                   | `id`, `domain_id FK->domains`, `source_local_part`, `destination_emails_json`, `keep_local_copy`, `sender_bcc`, `recipient_bcc`, `active`, `created_at`                                                                                                                                                                                                                                       | `UNIQUE(domain_id, source_local_part)`                                                                        |
| 11  | `distribution_lists`        | `id`, `domain_id FK->domains`, `address UNIQUE`, `display_name`, `dl_type` (`static`\|`dynamic`), `dynamic_filter_json`, `moderation_mode`, `send_as_allowed`, `unsubscribe_token_hash`, `active`, `created_at`                                                                                                                                                                               | `idx_dl_dom(domain_id)`                                                                                       |
| 12  | `distribution_list_members` | `id`, `dl_id FK->distribution_lists`, `member_email`, `member_role` (`member`\|`moderator`\|`owner`), `created_at`                                                                                                                                                                                                                                                                            | `UNIQUE(dl_id, member_email)`                                                                                 |
| 13  | `mailboxes`                 | `id`, `account_id FK->accounts`, `name`, `role` (`inbox`\|`drafts`\|`sent`\|`junk`\|`trash`\|`archive`\|`custom`), `parent_id`, `uid_validity`, `next_uid`, `retention_days`, `created_at`                                                                                                                                                                                                    | `UNIQUE(account_id, name)`                                                                                    |
| 14  | `threads`                   | `id`, `account_id FK->accounts`, `subject_normalized`, `participant_summary_json`, `last_message_at`, `message_count`, `unread_count`, `created_at`                                                                                                                                                                                                                                           | `idx_threads_acc_last(account_id, last_message_at DESC)`                                                      |
| 15  | `messages`                  | `id`, `account_id FK->accounts`, `mailbox_id FK->mailboxes`, `thread_id FK->threads`, `rfc_message_id`, `in_reply_to`, `references_json`, `from_addr`, `to_addrs_json`, `cc_addrs_json`, `subject`, `snippet`, `blob_sha256`, `storage_tier` (`hot`\|`cold_s3`\|`cold_posix`), `size_bytes`, `is_seen`, `is_flagged`, `is_draft`, `smime_status`, `received_at`, `search_tsv` (PG `TSVECTOR`) | `idx_msg_mbox_recv(mailbox_id, received_at DESC)`, `idx_msg_thread(thread_id)`, `idx_msg_fts GIN(search_tsv)` |
| 16  | `attachments`               | `id`, `message_id FK->messages`, `filename`, `content_type`, `size_bytes`, `blob_sha256`, `content_id`, `is_inline`, `created_at`                                                                                                                                                                                                                                                             | `idx_att_msg(message_id)`, `idx_att_blob(blob_sha256)`                                                        |
| 17  | `sieve_scripts`             | `id`, `account_id FK->accounts`, `name`, `ast_json`, `compiled_sieve`, `is_active`, `updated_at`, `created_at`                                                                                                                                                                                                                                                                                | `UNIQUE(account_id, name)`                                                                                    |
| 18  | `vacations`                 | `id`, `account_id UNIQUE FK->accounts`, `subject`, `body_text`, `days_interval`, `start_at`, `end_at`, `enabled`, `updated_at`                                                                                                                                                                                                                                                                | `UNIQUE(account_id)`                                                                                          |

### Subsystem C: Shared Inbox Collaboration Engine (`8` Tables)

|  #  | Table                   | Key Columns & Constraints                                                                                                                                                                                                                      | Critical Indexes                                                         |
| :-: | :---------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------- |
| 19  | `shared_inboxes`        | `id`, `domain_id FK->domains`, `address UNIQUE`, `display_name`, `sla_first_response_min`, `sla_resolution_min`, `active`, `created_at`                                                                                                        | `idx_shared_inboxes_dom(domain_id)`                                      |
| 20  | `shared_inbox_members`  | `id`, `shared_inbox_id FK->shared_inboxes`, `account_id FK->accounts`, `role` (`viewer`\|`replier`\|`manager`), `created_at`                                                                                                                   | `UNIQUE(shared_inbox_id, account_id)`                                    |
| 21  | `assignments`           | `id`, `shared_inbox_id FK->shared_inboxes`, `thread_id FK->threads`, `assignee_id FK->accounts`, `state` (`unassigned`\|`open`\|`waiting`\|`resolved`\|`closed`), `due_at`, `snoozed_until`, `first_responded_at`, `resolved_at`, `updated_at` | `UNIQUE(shared_inbox_id, thread_id)`, `idx_assign_snooze(snoozed_until)` |
| 22  | `internal_comments`     | `id`, `shared_inbox_id FK->shared_inboxes`, `thread_id FK->threads`, `author_id FK->accounts`, `body`, `mentions_json`, `created_at`                                                                                                           | `idx_comments_thread(thread_id, created_at)`                             |
| 23  | `presence_indicators`   | `id`, `shared_inbox_id FK->shared_inboxes`, `thread_id FK->threads`, `account_id FK->accounts`, `activity` (`viewing`\|`typing`), `expires_at`, `updated_at`                                                                                   | `UNIQUE(thread_id, account_id)`, `idx_presence_exp(expires_at)`          |
| 24  | `shared_drafts`         | `id`, `shared_inbox_id FK->shared_inboxes`, `thread_id FK->threads`, `author_id FK->accounts`, `subject`, `to_addrs_json`, `body_html`, `version`, `review_status` (`draft`\|`pending_review`\|`approved`), `reviewer_id`, `updated_at`        | `idx_shared_drafts_thread(thread_id)`                                    |
| 25  | `team_templates`        | `id`, `shared_inbox_id FK->shared_inboxes`, `name`, `shortcut`, `subject_tpl`, `body_tpl`, `created_by`, `updated_at`                                                                                                                          | `UNIQUE(shared_inbox_id, name)`                                          |
| 26  | `auto_assignment_rules` | `id`, `shared_inbox_id FK->shared_inboxes`, `priority`, `match_json`, `strategy` (`round_robin`\|`least_open`\|`specific_user`), `target_account_id`, `enabled`, `created_at`                                                                  | `idx_auto_assign_prio(shared_inbox_id, priority)`                        |

### Subsystem D: Groupware — CalDAV, CardDAV, Tasks & Briefcase (`8` Tables? Wait: Exact 8 Below)

|  #  | Table                   | Key Columns & Constraints                                                                                                                                                           | Critical Indexes                                                            |
| :-: | :---------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------- |
| 27  | `calendars`             | `id`, `account_id FK->accounts`, `name`, `color`, `timezone`, `sync_token`, `is_resource`, `remote_ics_url`, `last_remote_sync_at`, `created_at`                                    | `idx_calendars_acc(account_id)`                                             |
| 28  | `calendar_events`       | `id`, `calendar_id FK->calendars`, `uid`, `summary`, `location`, `dtstart`, `dtend`, `rrule`, `exdates_json`, `ical_raw`, `etag`, `status`, `updated_at`                            | `UNIQUE(calendar_id, uid)`, `idx_events_range(calendar_id, dtstart, dtend)` |
| 29  | `address_books`         | `id`, `account_id FK->accounts`, `org_id FK->organizations`, `name`, `is_gal`, `sync_token`, `created_at`                                                                           | `idx_addrbooks_acc(account_id)`                                             |
| 30  | `contacts`              | `id`, `address_book_id FK->address_books`, `uid`, `full_name`, `primary_email`, `vcard_raw`, `etag`, `updated_at`                                                                   | `UNIQUE(address_book_id, uid)`, `idx_contacts_email(primary_email)`         |
| 31  | `tasks`                 | `id`, `calendar_id FK->calendars`, `uid`, `summary`, `priority`, `percent_complete`, `status`, `due_at`, `vtodo_raw`, `etag`, `updated_at`                                          | `UNIQUE(calendar_id, uid)`                                                  |
| 32  | `briefcase_files`       | `id`, `account_id FK->accounts`, `org_id FK->organizations`, `path`, `filename`, `content_type`, `size_bytes`, `current_version`, `blob_sha256`, `etag`, `created_at`, `updated_at` | `UNIQUE(account_id, path)`                                                  |
| 33  | `briefcase_versions`    | `id`, `file_id FK->briefcase_files`, `version_num`, `blob_sha256`, `size_bytes`, `created_by`, `created_at`                                                                         | `UNIQUE(file_id, version_num)`                                              |
| 34  | `briefcase_share_links` | `id`, `file_id FK->briefcase_files`, `token_hash UNIQUE`, `password_hash`, `max_downloads`, `download_count`, `expires_at`, `created_at`                                            | `UNIQUE(token_hash)`, `idx_share_exp(expires_at)`                           |

> **Gateway, Operations & Compatibility Tables (`002–006` Operational Tables):** In addition to the 34 core domain/groupware tables above, operational migrations include `gateway_rule_objects`, `gateway_rules`, `transport_maps`, `quarantine_items`, `mail_tracking_events` (monthly partitioned on PG), `mail_queue_snapshots`, `throttle_policies`, `blacklist_whitelist_entries`, `audit_logs` (SHA-256 hash-chained & monthly partitioned on PG), `backup_jobs`, `cluster_nodes`, `telemetry_snapshots` (monthly partitioned on PG), `mta_global_settings`, `mta_stats_timeseries`, `mail_dns_zones`, `mail_dns_records`, `sla_targets`, `noc_probe_history`, `noc_incidents`, `view_mail_tokens`, `migration_bundles`, `backup_destinations`, `backup_schedules`, and `schema_migrations`.

## 4. Partition Lifecycle Rules (PostgreSQL `17/18`)

- `mail_tracking_events`, `audit_logs`, and `telemetry_snapshots` use declarative `PARTITION BY RANGE (created_at)` with automated monthly partition creation (`YYYY_MM`) and a `DEFAULT` catch-all partition so ingest never fails across month rollovers.
- Retention drop runs `ALTER TABLE ... DETACH PARTITION ... CONCURRENTLY` after Restic archival verification, avoiding `VACUUM` table locks.

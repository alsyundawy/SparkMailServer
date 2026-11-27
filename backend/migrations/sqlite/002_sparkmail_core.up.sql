-- 002_sparkmail_core.up.sql (SQLite WAL)
-- Subsystems B (Mail Core), C (Shared Inbox), D (Groupware), & Operational Gateway Tables

CREATE TABLE IF NOT EXISTS aliases (
    id TEXT PRIMARY KEY,
    domain_id TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
    source_local_part TEXT NOT NULL,
    destination_emails_json TEXT NOT NULL DEFAULT '[]',
    keep_local_copy BOOLEAN NOT NULL DEFAULT FALSE,
    sender_bcc TEXT NOT NULL DEFAULT '',
    recipient_bcc TEXT NOT NULL DEFAULT '',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(domain_id, source_local_part)
);

CREATE TABLE IF NOT EXISTS distribution_lists (
    id TEXT PRIMARY KEY,
    domain_id TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
    address TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL DEFAULT '',
    dl_type TEXT NOT NULL DEFAULT 'static',
    dynamic_filter_json TEXT NOT NULL DEFAULT '{}',
    moderation_mode TEXT NOT NULL DEFAULT 'none',
    send_as_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    unsubscribe_token_hash TEXT NOT NULL DEFAULT '',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_dl_dom ON distribution_lists(domain_id);

CREATE TABLE IF NOT EXISTS distribution_list_members (
    id TEXT PRIMARY KEY,
    dl_id TEXT NOT NULL REFERENCES distribution_lists(id) ON DELETE CASCADE,
    member_email TEXT NOT NULL,
    member_role TEXT NOT NULL DEFAULT 'member',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(dl_id, member_email)
);

CREATE TABLE IF NOT EXISTS mailboxes (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'custom',
    parent_id TEXT NOT NULL DEFAULT '',
    uid_validity INTEGER NOT NULL DEFAULT 1,
    next_uid INTEGER NOT NULL DEFAULT 1,
    retention_days INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(account_id, name)
);

CREATE TABLE IF NOT EXISTS threads (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    subject_normalized TEXT NOT NULL DEFAULT '',
    participant_summary_json TEXT NOT NULL DEFAULT '[]',
    last_message_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    message_count INTEGER NOT NULL DEFAULT 0,
    unread_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_threads_acc_last ON threads(account_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    mailbox_id TEXT NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
    rfc_message_id TEXT NOT NULL DEFAULT '',
    in_reply_to TEXT NOT NULL DEFAULT '',
    references_json TEXT NOT NULL DEFAULT '[]',
    from_addr TEXT NOT NULL DEFAULT '',
    to_addrs_json TEXT NOT NULL DEFAULT '[]',
    cc_addrs_json TEXT NOT NULL DEFAULT '[]',
    subject TEXT NOT NULL DEFAULT '',
    snippet TEXT NOT NULL DEFAULT '',
    body_text TEXT NOT NULL DEFAULT '',
    blob_sha256 TEXT NOT NULL DEFAULT '',
    storage_tier TEXT NOT NULL DEFAULT 'hot',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    has_attachment BOOLEAN NOT NULL DEFAULT FALSE,
    is_seen BOOLEAN NOT NULL DEFAULT FALSE,
    is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
    is_draft BOOLEAN NOT NULL DEFAULT FALSE,
    smime_status TEXT NOT NULL DEFAULT 'none',
    received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_msg_mbox_recv ON messages(mailbox_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_msg_thread ON messages(thread_id);
CREATE INDEX IF NOT EXISTS idx_msg_acc_recv ON messages(account_id, received_at DESC);

CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
    message_id UNINDEXED,
    account_id UNINDEXED,
    from_addr,
    to_addrs_json,
    subject,
    body_text,
    tokenize='unicode61'
);

CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    blob_sha256 TEXT NOT NULL,
    content_id TEXT NOT NULL DEFAULT '',
    is_inline BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_att_msg ON attachments(message_id);
CREATE INDEX IF NOT EXISTS idx_att_blob ON attachments(blob_sha256);

CREATE TABLE IF NOT EXISTS sieve_scripts (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    ast_json TEXT NOT NULL DEFAULT '{}',
    compiled_sieve TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(account_id, name)
);

CREATE TABLE IF NOT EXISTS vacations (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
    subject TEXT NOT NULL DEFAULT '',
    body_text TEXT NOT NULL DEFAULT '',
    days_interval INTEGER NOT NULL DEFAULT 7,
    start_at TIMESTAMP,
    end_at TIMESTAMP,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Subsystem C: Shared Inbox Collaboration Engine
CREATE TABLE IF NOT EXISTS shared_inboxes (
    id TEXT PRIMARY KEY,
    domain_id TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
    address TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL DEFAULT '',
    sla_first_response_min INTEGER NOT NULL DEFAULT 60,
    sla_resolution_min INTEGER NOT NULL DEFAULT 480,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_shared_inboxes_dom ON shared_inboxes(domain_id);

CREATE TABLE IF NOT EXISTS shared_inbox_members (
    id TEXT PRIMARY KEY,
    shared_inbox_id TEXT NOT NULL REFERENCES shared_inboxes(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'replier',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(shared_inbox_id, account_id)
);

CREATE TABLE IF NOT EXISTS assignments (
    id TEXT PRIMARY KEY,
    shared_inbox_id TEXT NOT NULL REFERENCES shared_inboxes(id) ON DELETE CASCADE,
    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
    assignee_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
    state TEXT NOT NULL DEFAULT 'unassigned',
    due_at TIMESTAMP,
    snoozed_until TIMESTAMP,
    first_responded_at TIMESTAMP,
    resolved_at TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(shared_inbox_id, thread_id)
);
CREATE INDEX IF NOT EXISTS idx_assign_snooze ON assignments(snoozed_until);

CREATE TABLE IF NOT EXISTS internal_comments (
    id TEXT PRIMARY KEY,
    shared_inbox_id TEXT NOT NULL REFERENCES shared_inboxes(id) ON DELETE CASCADE,
    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    mentions_json TEXT NOT NULL DEFAULT '[]',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_comments_thread ON internal_comments(thread_id, created_at);

CREATE TABLE IF NOT EXISTS presence_indicators (
    id TEXT PRIMARY KEY,
    shared_inbox_id TEXT NOT NULL REFERENCES shared_inboxes(id) ON DELETE CASCADE,
    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    activity TEXT NOT NULL DEFAULT 'viewing',
    expires_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(thread_id, account_id)
);
CREATE INDEX IF NOT EXISTS idx_presence_exp ON presence_indicators(expires_at);

CREATE TABLE IF NOT EXISTS shared_drafts (
    id TEXT PRIMARY KEY,
    shared_inbox_id TEXT NOT NULL REFERENCES shared_inboxes(id) ON DELETE CASCADE,
    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    subject TEXT NOT NULL DEFAULT '',
    to_addrs_json TEXT NOT NULL DEFAULT '[]',
    body_html TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1,
    review_status TEXT NOT NULL DEFAULT 'draft',
    reviewer_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_shared_drafts_thread ON shared_drafts(thread_id);

CREATE TABLE IF NOT EXISTS team_templates (
    id TEXT PRIMARY KEY,
    shared_inbox_id TEXT NOT NULL REFERENCES shared_inboxes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    shortcut TEXT NOT NULL DEFAULT '',
    subject_tpl TEXT NOT NULL DEFAULT '',
    body_tpl TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(shared_inbox_id, name)
);

CREATE TABLE IF NOT EXISTS auto_assignment_rules (
    id TEXT PRIMARY KEY,
    shared_inbox_id TEXT NOT NULL REFERENCES shared_inboxes(id) ON DELETE CASCADE,
    priority INTEGER NOT NULL DEFAULT 100,
    match_json TEXT NOT NULL DEFAULT '{}',
    strategy TEXT NOT NULL DEFAULT 'round_robin',
    target_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_auto_assign_prio ON auto_assignment_rules(shared_inbox_id, priority);

-- Subsystem D: Groupware (CalDAV, CardDAV, Tasks & Briefcase)
CREATE TABLE IF NOT EXISTS calendars (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#2563EB',
    timezone TEXT NOT NULL DEFAULT 'UTC',
    sync_token TEXT NOT NULL DEFAULT '1',
    is_resource BOOLEAN NOT NULL DEFAULT FALSE,
    remote_ics_url TEXT NOT NULL DEFAULT '',
    last_remote_sync_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_calendars_acc ON calendars(account_id);

CREATE TABLE IF NOT EXISTS calendar_events (
    id TEXT PRIMARY KEY,
    calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
    uid TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    dtstart TIMESTAMP NOT NULL,
    dtend TIMESTAMP NOT NULL,
    rrule TEXT NOT NULL DEFAULT '',
    exdates_json TEXT NOT NULL DEFAULT '[]',
    ical_raw TEXT NOT NULL DEFAULT '',
    etag TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'CONFIRMED',
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(calendar_id, uid)
);
CREATE INDEX IF NOT EXISTS idx_events_range ON calendar_events(calendar_id, dtstart, dtend);

CREATE TABLE IF NOT EXISTS address_books (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    is_gal BOOLEAN NOT NULL DEFAULT FALSE,
    sync_token TEXT NOT NULL DEFAULT '1',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_addrbooks_acc ON address_books(account_id);

CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    address_book_id TEXT NOT NULL REFERENCES address_books(id) ON DELETE CASCADE,
    uid TEXT NOT NULL,
    full_name TEXT NOT NULL DEFAULT '',
    primary_email TEXT NOT NULL DEFAULT '',
    vcard_raw TEXT NOT NULL DEFAULT '',
    etag TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(address_book_id, uid)
);
CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(primary_email);

CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
    uid TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    priority INTEGER NOT NULL DEFAULT 5,
    percent_complete INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'NEEDS-ACTION',
    due_at TIMESTAMP,
    vtodo_raw TEXT NOT NULL DEFAULT '',
    etag TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(calendar_id, uid)
);

CREATE TABLE IF NOT EXISTS briefcase_files (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    path TEXT NOT NULL,
    filename TEXT NOT NULL,
    content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    current_version INTEGER NOT NULL DEFAULT 1,
    blob_sha256 TEXT NOT NULL,
    etag TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(account_id, path)
);

CREATE TABLE IF NOT EXISTS briefcase_versions (
    id TEXT PRIMARY KEY,
    file_id TEXT NOT NULL REFERENCES briefcase_files(id) ON DELETE CASCADE,
    version_num INTEGER NOT NULL,
    blob_sha256 TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(file_id, version_num)
);

CREATE TABLE IF NOT EXISTS briefcase_share_links (
    id TEXT PRIMARY KEY,
    file_id TEXT NOT NULL REFERENCES briefcase_files(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL DEFAULT '',
    max_downloads INTEGER NOT NULL DEFAULT 0,
    download_count INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_share_exp ON briefcase_share_links(expires_at);

-- Operational, Security & Gateway Tables
CREATE TABLE IF NOT EXISTS gateway_rule_objects (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE CASCADE,
    obj_kind TEXT NOT NULL,
    name TEXT NOT NULL,
    definition_json TEXT NOT NULL DEFAULT '{}',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS gateway_rules (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE CASCADE,
    priority INTEGER NOT NULL DEFAULT 100,
    direction TEXT NOT NULL DEFAULT 'all',
    name TEXT NOT NULL,
    who_obj_id TEXT REFERENCES gateway_rule_objects(id) ON DELETE SET NULL,
    what_obj_id TEXT REFERENCES gateway_rule_objects(id) ON DELETE SET NULL,
    when_obj_id TEXT REFERENCES gateway_rule_objects(id) ON DELETE SET NULL,
    action_kind TEXT NOT NULL,
    action_params_json TEXT NOT NULL DEFAULT '{}',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_gw_rules_prio ON gateway_rules(priority, enabled);

CREATE TABLE IF NOT EXISTS transport_maps (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE CASCADE,
    domain_pattern TEXT NOT NULL UNIQUE,
    nexthop TEXT NOT NULL,
    tls_policy TEXT NOT NULL DEFAULT 'may',
    backup_mx BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS quarantine_items (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE CASCADE,
    qid TEXT NOT NULL UNIQUE,
    sender TEXT NOT NULL,
    recipient TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    score REAL NOT NULL DEFAULT 0,
    symbols_json TEXT NOT NULL DEFAULT '[]',
    spool_path TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'quarantined',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_quarantine_dom ON quarantine_items(domain_id, created_at DESC);

CREATE TABLE IF NOT EXISTS mail_tracking_events (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE SET NULL,
    queue_id TEXT NOT NULL DEFAULT '',
    message_id TEXT NOT NULL DEFAULT '',
    sender TEXT NOT NULL DEFAULT '',
    recipient TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    relay_host TEXT NOT NULL DEFAULT '',
    dsn_code TEXT NOT NULL DEFAULT '',
    delay_ms INTEGER NOT NULL DEFAULT 0,
    detail TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_tracking_created ON mail_tracking_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tracking_sender ON mail_tracking_events(sender, created_at DESC);

CREATE TABLE IF NOT EXISTS throttle_policies (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE CASCADE,
    scope_addr TEXT NOT NULL UNIQUE,
    msgs_per_minute INTEGER NOT NULL DEFAULT 60,
    msgs_per_hour INTEGER NOT NULL DEFAULT 500,
    burst_limit INTEGER NOT NULL DEFAULT 30,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS blacklist_whitelist_entries (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE CASCADE,
    list_kind TEXT NOT NULL,
    pattern TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(list_kind, pattern)
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    seq_num INTEGER NOT NULL UNIQUE,
    actor_account_id TEXT NOT NULL DEFAULT '',
    actor_email TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT NOT NULL DEFAULT '',
    ip_address TEXT NOT NULL DEFAULT '',
    detail_json TEXT NOT NULL DEFAULT '{}',
    prev_hash TEXT NOT NULL,
    entry_hash TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS backup_jobs (
    id TEXT PRIMARY KEY,
    repo_url TEXT NOT NULL,
    snapshot_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cluster_nodes (
    id TEXT PRIMARY KEY,
    hostname TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL,
    api_endpoint TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'healthy',
    last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS telemetry_snapshots (
    id TEXT PRIMARY KEY,
    cpu_percent REAL NOT NULL DEFAULT 0,
    ram_used_mb INTEGER NOT NULL DEFAULT 0,
    queue_depth INTEGER NOT NULL DEFAULT 0,
    waf_blocked_24h INTEGER NOT NULL DEFAULT 0,
    spam_blocked_24h INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_telemetry_created ON telemetry_snapshots(created_at DESC);

CREATE TABLE IF NOT EXISTS blob_objects (
    sha256 TEXT PRIMARY KEY,
    storage_tier TEXT NOT NULL DEFAULT 'hot',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    compressed_bytes INTEGER NOT NULL DEFAULT 0,
    ref_count INTEGER NOT NULL DEFAULT 0,
    wrapped_dek TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS dmarc_reports (
    id TEXT PRIMARY KEY,
    domain_name TEXT NOT NULL,
    org_name TEXT NOT NULL,
    report_id TEXT NOT NULL,
    date_begin TIMESTAMP NOT NULL,
    date_end TIMESTAMP NOT NULL,
    total_count INTEGER NOT NULL DEFAULT 0,
    spf_pass INTEGER NOT NULL DEFAULT 0,
    dkim_pass INTEGER NOT NULL DEFAULT 0,
    raw_json TEXT NOT NULL DEFAULT '{}',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(domain_name, report_id)
);

CREATE TABLE IF NOT EXISTS eas_devices (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,
    device_type TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    sync_key TEXT NOT NULL DEFAULT '0',
    remote_wipe_pending BOOLEAN NOT NULL DEFAULT FALSE,
    last_sync_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(account_id, device_id)
);

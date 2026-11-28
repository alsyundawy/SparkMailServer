-- 005_zimbra_mta_cos_stats.up.sql (PostgreSQL 17/18)
-- Zimbra MTA Config, Telemetry Timeseries, Class of Service (COS) & Distribution List Rich Extensions

ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS theme_default TEXT NOT NULL DEFAULT 'system';
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS locale_default TEXT NOT NULL DEFAULT 'en';
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS polling_interval_sec INTEGER NOT NULL DEFAULT 60;
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS session_timeout_min INTEGER NOT NULL DEFAULT 720;
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS password_min_length INTEGER NOT NULL DEFAULT 8;
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS password_max_age_days INTEGER NOT NULL DEFAULT 0;
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS mfa_required BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS contacts_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS calendar_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS tasks_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS briefcase_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS notes_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS blocked_extensions_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS max_recipients_per_msg INTEGER NOT NULL DEFAULT 100;
ALTER TABLE classes_of_service ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';

ALTER TABLE distribution_lists ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE distribution_lists ADD COLUMN IF NOT EXISTS reply_to_mode TEXT NOT NULL DEFAULT 'list';
ALTER TABLE distribution_lists ADD COLUMN IF NOT EXISTS reply_to_address TEXT NOT NULL DEFAULT '';
ALTER TABLE distribution_lists ADD COLUMN IF NOT EXISTS hide_from_gal BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE distribution_lists ADD COLUMN IF NOT EXISTS allow_external_senders BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE distribution_lists ADD COLUMN IF NOT EXISTS max_msg_kb INTEGER NOT NULL DEFAULT 0;

ALTER TABLE aliases ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE aliases ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS mta_global_settings (
    id TEXT PRIMARY KEY,
    milter_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    milter_bind_port INTEGER NOT NULL DEFAULT 10026,
    max_message_size_kb INTEGER NOT NULL DEFAULT 51200,
    add_x_originating_ip BOOLEAN NOT NULL DEFAULT TRUE,
    policy_service_urls_json TEXT NOT NULL DEFAULT '["inet:127.0.0.1:10031"]',
    reject_invalid_helo_hostname BOOLEAN NOT NULL DEFAULT FALSE,
    reject_non_fqdn_helo_hostname BOOLEAN NOT NULL DEFAULT TRUE,
    reject_non_fqdn_sender BOOLEAN NOT NULL DEFAULT TRUE,
    reject_unknown_client_hostname BOOLEAN NOT NULL DEFAULT TRUE,
    reject_unknown_reverse_client_hostname BOOLEAN NOT NULL DEFAULT TRUE,
    reject_unknown_sender_domain BOOLEAN NOT NULL DEFAULT TRUE,
    reject_unknown_helo_hostname BOOLEAN NOT NULL DEFAULT FALSE,
    client_rbls_json TEXT NOT NULL DEFAULT '["zen.spamhaus.org","b.barracudacentral.org","bl.spamcop.net","bl.mailspike.net","bl.blocklist.de","all.spamrats.com","black.mail.abusix.zone","backscatter.spameating.org"]',
    client_rhsbls_json TEXT NOT NULL DEFAULT '["dbl.spamhaus.org","bsb.spamlookup.net","dblack.mail.abusix.zone","dnsbl.spfbl.net"]',
    reverse_client_rhsbls_json TEXT NOT NULL DEFAULT '["dbl.spamhaus.org"]',
    sender_rhsbls_json TEXT NOT NULL DEFAULT '["dbl.spamhaus.org"]',
    rbl_overrides_json TEXT NOT NULL DEFAULT '[]',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mta_stats_timeseries (
    id TEXT PRIMARY KEY,
    bucket_ts TIMESTAMPTZ NOT NULL,
    msg_sent INTEGER NOT NULL DEFAULT 0,
    msg_received INTEGER NOT NULL DEFAULT 0,
    msg_lmtp INTEGER NOT NULL DEFAULT 0,
    msg_bounced INTEGER NOT NULL DEFAULT 0,
    msg_deferred INTEGER NOT NULL DEFAULT 0,
    bytes_in BIGINT NOT NULL DEFAULT 0,
    bytes_out BIGINT NOT NULL DEFAULT 0,
    spam_count INTEGER NOT NULL DEFAULT 0,
    virus_count INTEGER NOT NULL DEFAULT 0,
    rbl_reject_count INTEGER NOT NULL DEFAULT 0,
    policyd_defer_count INTEGER NOT NULL DEFAULT 0,
    postscreen_drop_count INTEGER NOT NULL DEFAULT 0,
    cpu_pct DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    mem_used_mb DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    disk_used_mb DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    active_sessions INTEGER NOT NULL DEFAULT 0,
    queue_active INTEGER NOT NULL DEFAULT 0,
    queue_deferred INTEGER NOT NULL DEFAULT 0,
    queue_held INTEGER NOT NULL DEFAULT 0,
    queue_incoming INTEGER NOT NULL DEFAULT 0,
    queue_outgoing INTEGER NOT NULL DEFAULT 0,
    queue_corrupt INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_mta_stats_ts ON mta_stats_timeseries(bucket_ts DESC);

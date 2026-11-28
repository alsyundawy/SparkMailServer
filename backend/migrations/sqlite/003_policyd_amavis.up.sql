-- 003_policyd_amavis.up.sql (SQLite WAL)
-- Unified Policy Engine (sparkmail-policyd) & Amavisd-New Content Filter (sparkmail-amavis)

CREATE TABLE IF NOT EXISTS policyd_settings (
    id TEXT PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    dry_run BOOLEAN NOT NULL DEFAULT FALSE,
    dnsbl_zones_json TEXT NOT NULL DEFAULT '["zen.spamhaus.org","bl.spamcop.net","b.barracudacentral.org","psbl.surriel.com","dbl.spamhaus.org"]',
    defer_threshold REAL NOT NULL DEFAULT 4.5,
    reject_threshold REAL NOT NULL DEFAULT 8.5,
    greylist_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    greylist_delay_sec INTEGER NOT NULL DEFAULT 300,
    greylist_max_age_days INTEGER NOT NULL DEFAULT 35,
    auto_whitelist_hits INTEGER NOT NULL DEFAULT 2,
    ipv4_prefix_len INTEGER NOT NULL DEFAULT 24,
    ipv6_prefix_len INTEGER NOT NULL DEFAULT 64,
    normalize_verp BOOLEAN NOT NULL DEFAULT TRUE,
    bypass_sasl_auth BOOLEAN NOT NULL DEFAULT TRUE,
    accounting_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    max_msgs_per_window INTEGER NOT NULL DEFAULT 250,
    max_bytes_per_window INTEGER NOT NULL DEFAULT 262144000,
    window_seconds INTEGER NOT NULL DEFAULT 3600,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS policyd_greylist (
    triplet_key TEXT PRIMARY KEY,
    ip_prefix TEXT NOT NULL,
    sender_norm TEXT NOT NULL,
    recipient TEXT NOT NULL,
    first_seen TIMESTAMP NOT NULL,
    last_seen TIMESTAMP NOT NULL,
    passed_count INTEGER NOT NULL DEFAULT 0,
    blocked_count INTEGER NOT NULL DEFAULT 1,
    auto_whitelisted_until TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_policyd_grey_prefix ON policyd_greylist(ip_prefix, sender_norm);
CREATE INDEX IF NOT EXISTS idx_policyd_grey_last ON policyd_greylist(last_seen);

CREATE TABLE IF NOT EXISTS policyd_accounting (
    scope_key TEXT PRIMARY KEY,
    window_start TIMESTAMP NOT NULL,
    msg_count INTEGER NOT NULL DEFAULT 0,
    bytes_total INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS policyd_events (
    id TEXT PRIMARY KEY,
    client_address TEXT NOT NULL,
    ip_prefix TEXT NOT NULL DEFAULT '',
    sender TEXT NOT NULL DEFAULT '',
    recipient TEXT NOT NULL DEFAULT '',
    sasl_username TEXT NOT NULL DEFAULT '',
    stage TEXT NOT NULL DEFAULT '',
    verdict TEXT NOT NULL DEFAULT 'DUNNO',
    score REAL NOT NULL DEFAULT 0,
    reason TEXT NOT NULL DEFAULT '',
    dry_run BOOLEAN NOT NULL DEFAULT FALSE,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_policyd_events_created ON policyd_events(created_at DESC);

CREATE TABLE IF NOT EXISTS amavis_policies (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE CASCADE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    spam_tag_level REAL NOT NULL DEFAULT 2.0,
    spam_tag2_level REAL NOT NULL DEFAULT 6.2,
    spam_kill_level REAL NOT NULL DEFAULT 8.5,
    virus_quarantine_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    banned_files_quarantine BOOLEAN NOT NULL DEFAULT TRUE,
    av_scan_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    dkim_verify BOOLEAN NOT NULL DEFAULT TRUE,
    max_levels INTEGER NOT NULL DEFAULT 14,
    max_files INTEGER NOT NULL DEFAULT 1500,
    inet_socket_ports TEXT NOT NULL DEFAULT '10024,10027',
    reinject_port INTEGER NOT NULL DEFAULT 10028,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

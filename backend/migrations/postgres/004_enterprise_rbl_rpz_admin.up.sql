-- 004_enterprise_rbl_rpz_admin.up.sql (PostgreSQL 17/18)
-- Enterprise RBL/Postscreen, Unbound v2.7.6 + RPZ, Threat-Intel 54-Feed, Geo-ACL & Multi-Panel Admin Parity

ALTER TABLE domains ADD COLUMN IF NOT EXISTS staged_dkim_selector TEXT NOT NULL DEFAULT '';
ALTER TABLE domains ADD COLUMN IF NOT EXISTS staged_dkim_rsa_public TEXT NOT NULL DEFAULT '';
ALTER TABLE domains ADD COLUMN IF NOT EXISTS staged_dkim_ed25519_public TEXT NOT NULL DEFAULT '';
ALTER TABLE domains ADD COLUMN IF NOT EXISTS bimi_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE domains ADD COLUMN IF NOT EXISTS bimi_svg_url TEXT NOT NULL DEFAULT '';
ALTER TABLE domains ADD COLUMN IF NOT EXISTS bimi_vmc_url TEXT NOT NULL DEFAULT '';
ALTER TABLE domains ADD COLUMN IF NOT EXISTS routing_mode TEXT NOT NULL DEFAULT 'auto';
ALTER TABLE domains ADD COLUMN IF NOT EXISTS routing_nexthop TEXT NOT NULL DEFAULT '';
ALTER TABLE domains ADD COLUMN IF NOT EXISTS outbound_ip TEXT NOT NULL DEFAULT '';
ALTER TABLE domains ADD COLUMN IF NOT EXISTS disclaimer_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE domains ADD COLUMN IF NOT EXISTS disclaimer_exclusions_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE domains ADD COLUMN IF NOT EXISTS quarantine_digest_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE domains ADD COLUMN IF NOT EXISTS quarantine_digest_freq TEXT NOT NULL DEFAULT 'daily';

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS outbound_limit_hour INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ratelimit_burst INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS spam_action_override TEXT NOT NULL DEFAULT '';

ALTER TABLE policyd_settings ADD COLUMN IF NOT EXISTS spamhaus_dqs_key TEXT NOT NULL DEFAULT '';
ALTER TABLE policyd_settings ADD COLUMN IF NOT EXISTS threat_intel_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE policyd_settings ADD COLUMN IF NOT EXISTS threat_intel_penalty DOUBLE PRECISION NOT NULL DEFAULT 5.0;
ALTER TABLE policyd_settings ADD COLUMN IF NOT EXISTS postscreen_enabled BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS rbl_monitor_checks (
    id TEXT PRIMARY KEY,
    ip_address TEXT NOT NULL,
    rbl_zone TEXT NOT NULL,
    listed BOOLEAN NOT NULL DEFAULT FALSE,
    return_code TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT '',
    latency_ms INTEGER NOT NULL DEFAULT 0,
    is_error_code BOOLEAN NOT NULL DEFAULT FALSE,
    checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rbl_checks_checked ON rbl_monitor_checks(checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_rbl_checks_ip_zone ON rbl_monitor_checks(ip_address, rbl_zone);

CREATE TABLE IF NOT EXISTS postscreen_access_entries (
    id TEXT PRIMARY KEY,
    cidr TEXT NOT NULL UNIQUE,
    action TEXT NOT NULL DEFAULT 'permit',
    source TEXT NOT NULL DEFAULT 'manual',
    note TEXT NOT NULL DEFAULT '',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dnscache_rpz_settings (
    id TEXT PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    respip_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    dns_cookies_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    aggressive_nsec BOOLEAN NOT NULL DEFAULT TRUE,
    auto_tune_threads BOOLEAN NOT NULL DEFAULT TRUE,
    active_feeds_json TEXT NOT NULL DEFAULT '[]',
    custom_whitelist_json TEXT NOT NULL DEFAULT '[]',
    last_soa_serial BIGINT NOT NULL DEFAULT 0,
    last_rule_count INTEGER NOT NULL DEFAULT 0,
    last_synced_at TIMESTAMPTZ,
    last_error TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS geo_acl_rules (
    id TEXT PRIMARY KEY,
    country_code TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    target_scope TEXT NOT NULL DEFAULT 'postscreen',
    action TEXT NOT NULL DEFAULT 'allow',
    cidr_count INTEGER NOT NULL DEFAULT 0,
    cidrs_json TEXT NOT NULL DEFAULT '[]',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(country_code, target_scope)
);

CREATE TABLE IF NOT EXISTS tlsrpt_reports (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE CASCADE,
    org_name TEXT NOT NULL DEFAULT '',
    policy_type TEXT NOT NULL DEFAULT '',
    policy_domain TEXT NOT NULL,
    successful_count INTEGER NOT NULL DEFAULT 0,
    failure_count INTEGER NOT NULL DEFAULT 0,
    failure_details_json TEXT NOT NULL DEFAULT '[]',
    report_date TEXT NOT NULL DEFAULT '',
    raw_report_id TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tlsrpt_domain_date ON tlsrpt_reports(policy_domain, report_date DESC);

CREATE TABLE IF NOT EXISTS imap_sync_jobs (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    source_host TEXT NOT NULL,
    source_port INTEGER NOT NULL DEFAULT 993,
    source_tls BOOLEAN NOT NULL DEFAULT TRUE,
    source_username TEXT NOT NULL,
    source_password_enc TEXT NOT NULL DEFAULT '',
    protocol TEXT NOT NULL DEFAULT 'imaps',
    schedule_cron TEXT NOT NULL DEFAULT '0 */4 * * *',
    status TEXT NOT NULL DEFAULT 'idle',
    messages_synced INTEGER NOT NULL DEFAULT 0,
    bytes_synced BIGINT NOT NULL DEFAULT 0,
    last_error TEXT NOT NULL DEFAULT '',
    last_run_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_imap_sync_acc ON imap_sync_jobs(account_id);

CREATE TABLE IF NOT EXISTS outbound_suppression_list (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE CASCADE,
    address TEXT NOT NULL UNIQUE,
    reason TEXT NOT NULL DEFAULT 'hard_bounce',
    dsn_code TEXT NOT NULL DEFAULT '',
    source_qid TEXT NOT NULL DEFAULT '',
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ip_pool_routes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    ip_address TEXT NOT NULL UNIQUE,
    helo_hostname TEXT NOT NULL DEFAULT '',
    weight INTEGER NOT NULL DEFAULT 100,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    rbl_clean BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gateway_security_prefs (
    id TEXT PRIMARY KEY,
    rspamd_id_rules_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    clamav_unofficial_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    clamav_sanesecurity BOOLEAN NOT NULL DEFAULT TRUE,
    clamav_urlhaus BOOLEAN NOT NULL DEFAULT TRUE,
    quarantine_digest_hour INTEGER NOT NULL DEFAULT 8,
    queue_alert_threshold INTEGER NOT NULL DEFAULT 250,
    certbot_reload_services TEXT NOT NULL DEFAULT 'nginx,postfix,dovecot',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

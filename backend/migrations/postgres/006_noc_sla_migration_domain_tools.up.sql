-- 006_noc_sla_migration_domain_tools.up.sql (PostgreSQL 17/18)
-- NOC & SLA Telemetry/Incidents, Mail DNS Zones, Domain Policy/ACME SSL, Delegated View Mail & Migration Bundles

ALTER TABLE domains ADD COLUMN IF NOT EXISTS outbound_limit_hour INTEGER NOT NULL DEFAULT 1000;
ALTER TABLE domains ADD COLUMN IF NOT EXISTS spam_greylist_score DOUBLE PRECISION NOT NULL DEFAULT 4.0;
ALTER TABLE domains ADD COLUMN IF NOT EXISTS spam_header_score DOUBLE PRECISION NOT NULL DEFAULT 6.0;
ALTER TABLE domains ADD COLUMN IF NOT EXISTS spam_quarantine_score DOUBLE PRECISION NOT NULL DEFAULT 10.0;
ALTER TABLE domains ADD COLUMN IF NOT EXISTS spam_reject_score DOUBLE PRECISION NOT NULL DEFAULT 15.0;
ALTER TABLE domains ADD COLUMN IF NOT EXISTS ssl_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE domains ADD COLUMN IF NOT EXISTS ssl_challenge_type TEXT NOT NULL DEFAULT 'http-01';
ALTER TABLE domains ADD COLUMN IF NOT EXISTS ssl_wildcard BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE domains ADD COLUMN IF NOT EXISTS ssl_last_issued_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS mail_dns_zones (
    id TEXT PRIMARY KEY,
    domain_id TEXT REFERENCES domains(id) ON DELETE CASCADE,
    zone_name TEXT NOT NULL UNIQUE,
    primary_ns TEXT NOT NULL DEFAULT '',
    admin_email TEXT NOT NULL DEFAULT '',
    dnssec_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    last_synced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mail_dns_zones_dom ON mail_dns_zones(domain_id);

CREATE TABLE IF NOT EXISTS mail_dns_records (
    id TEXT PRIMARY KEY,
    zone_id TEXT NOT NULL REFERENCES mail_dns_zones(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    record_type TEXT NOT NULL,
    content TEXT NOT NULL,
    ttl INTEGER NOT NULL DEFAULT 300,
    priority INTEGER NOT NULL DEFAULT 0,
    managed BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mail_dns_records_zone ON mail_dns_records(zone_id);

CREATE TABLE IF NOT EXISTS sla_targets (
    id TEXT PRIMARY KEY,
    service_name TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    check_kind TEXT NOT NULL DEFAULT 'daemon',
    target_endpoint TEXT NOT NULL DEFAULT '',
    target_slo_pct DOUBLE PRECISION NOT NULL DEFAULT 99.95,
    latency_budget_ms INTEGER NOT NULL DEFAULT 250,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS noc_probe_history (
    id TEXT PRIMARY KEY,
    service_name TEXT NOT NULL,
    probe_kind TEXT NOT NULL DEFAULT 'daemon',
    target TEXT NOT NULL DEFAULT '',
    healthy BOOLEAN NOT NULL DEFAULT TRUE,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    status_detail TEXT NOT NULL DEFAULT '',
    checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_noc_probe_svc_time ON noc_probe_history(service_name, checked_at DESC);

CREATE TABLE IF NOT EXISTS noc_incidents (
    id TEXT PRIMARY KEY,
    service_name TEXT NOT NULL,
    title TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'warning',
    status TEXT NOT NULL DEFAULT 'open',
    root_cause TEXT NOT NULL DEFAULT '',
    resolution_note TEXT NOT NULL DEFAULT '',
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ,
    created_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_noc_incidents_started ON noc_incidents(started_at DESC);

CREATE TABLE IF NOT EXISTS view_mail_tokens (
    token_hash TEXT PRIMARY KEY,
    admin_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    target_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    reason TEXT NOT NULL DEFAULT '',
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_view_mail_tokens_exp ON view_mail_tokens(expires_at);

CREATE TABLE IF NOT EXISTS migration_bundles (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL UNIQUE,
    bundle_path TEXT NOT NULL DEFAULT '',
    size_bytes BIGINT NOT NULL DEFAULT 0,
    sha256 TEXT NOT NULL DEFAULT '',
    db_dialect TEXT NOT NULL DEFAULT 'sqlite',
    include_blobs BOOLEAN NOT NULL DEFAULT TRUE,
    include_configs BOOLEAN NOT NULL DEFAULT TRUE,
    accounts_count INTEGER NOT NULL DEFAULT 0,
    domains_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ready',
    manifest_json TEXT NOT NULL DEFAULT '{}',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_migration_bundles_created ON migration_bundles(created_at DESC);

CREATE TABLE IF NOT EXISTS backup_destinations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL DEFAULT 'local',
    endpoint TEXT NOT NULL DEFAULT '',
    bucket TEXT NOT NULL DEFAULT '',
    region TEXT NOT NULL DEFAULT '',
    path_prefix TEXT NOT NULL DEFAULT '',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS backup_schedules (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    destination_id TEXT NOT NULL REFERENCES backup_destinations(id) ON DELETE CASCADE,
    cron_expr TEXT NOT NULL DEFAULT '0 2 * * *',
    retention_days INTEGER NOT NULL DEFAULT 30,
    include_blobs BOOLEAN NOT NULL DEFAULT TRUE,
    include_configs BOOLEAN NOT NULL DEFAULT TRUE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    last_status TEXT NOT NULL DEFAULT 'idle',
    last_run_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

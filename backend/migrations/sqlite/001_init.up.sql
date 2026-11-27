-- 001_init.up.sql (SQLite WAL)
-- Subsystem A: Identity, Multi-Tenancy, RBAC & COS + Operations Baseline

CREATE TABLE IF NOT EXISTS organizations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'active',
    max_domains INTEGER NOT NULL DEFAULT 100,
    max_accounts INTEGER NOT NULL DEFAULT 5000,
    branding_json TEXT NOT NULL DEFAULT '{}',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS domains (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    domain_name TEXT NOT NULL UNIQUE,
    dkim_selector TEXT NOT NULL DEFAULT 'default',
    dkim_rsa_public TEXT NOT NULL DEFAULT '',
    dkim_ed25519_public TEXT NOT NULL DEFAULT '',
    mta_sts_mode TEXT NOT NULL DEFAULT 'testing',
    catchall_address TEXT NOT NULL DEFAULT '',
    disclaimer_html TEXT NOT NULL DEFAULT '',
    disclaimer_text TEXT NOT NULL DEFAULT '',
    auth_mode TEXT NOT NULL DEFAULT 'local',
    antispam_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    greylisting_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    arc_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_domains_org ON domains(org_id);

CREATE TABLE IF NOT EXISTS domain_aliases (
    id TEXT PRIMARY KEY,
    domain_id TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
    alias_domain TEXT NOT NULL UNIQUE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_domain_aliases_dom ON domain_aliases(domain_id);

CREATE TABLE IF NOT EXISTS classes_of_service (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    quota_mb INTEGER NOT NULL DEFAULT 5120,
    max_send_hour INTEGER NOT NULL DEFAULT 250,
    max_msg_bytes INTEGER NOT NULL DEFAULT 26214400,
    retention_days INTEGER NOT NULL DEFAULT 0,
    imap_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    pop3_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    jmap_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    dav_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    eas_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    sieve_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    smime_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(org_id, name)
);

CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    domain_id TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
    cos_id TEXT REFERENCES classes_of_service(id) ON DELETE SET NULL,
    email TEXT NOT NULL UNIQUE,
    local_part TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    password_scheme TEXT NOT NULL DEFAULT 'ARGON2ID',
    role TEXT NOT NULL DEFAULT 'user',
    locale TEXT NOT NULL DEFAULT 'en',
    theme TEXT NOT NULL DEFAULT 'dark',
    status TEXT NOT NULL DEFAULT 'active',
    quota_override_mb INTEGER NOT NULL DEFAULT 0,
    litigation_hold BOOLEAN NOT NULL DEFAULT FALSE,
    is_resource BOOLEAN NOT NULL DEFAULT FALSE,
    resource_type TEXT NOT NULL DEFAULT '',
    allowed_cidrs_json TEXT NOT NULL DEFAULT '[]',
    password_changed_at TIMESTAMP,
    deleted_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(domain_id, local_part)
);
CREATE INDEX IF NOT EXISTS idx_accounts_org_role ON accounts(org_id, role);

CREATE TABLE IF NOT EXISTS account_identities (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    from_email TEXT NOT NULL,
    reply_to TEXT NOT NULL DEFAULT '',
    signature_html TEXT NOT NULL DEFAULT '',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_identities_acc ON account_identities(account_id);

CREATE TABLE IF NOT EXISTS roles_permissions (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    scope_type TEXT NOT NULL,
    scope_id TEXT NOT NULL,
    role TEXT NOT NULL,
    granted_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(account_id, scope_type, scope_id)
);

CREATE TABLE IF NOT EXISTS auth_devices (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    secret_or_hash TEXT NOT NULL,
    credential_id TEXT NOT NULL DEFAULT '',
    scopes_json TEXT NOT NULL DEFAULT '[]',
    last_used_at TIMESTAMP,
    revoked_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_auth_devices_acc_kind ON auth_devices(account_id, kind);

CREATE TABLE IF NOT EXISTS user_sessions (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    impersonator_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
    token_hash TEXT NOT NULL UNIQUE,
    ip_address TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    expires_at TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_sessions_acc ON user_sessions(account_id);
CREATE INDEX IF NOT EXISTS idx_sessions_exp ON user_sessions(expires_at);

CREATE TABLE IF NOT EXISTS system_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

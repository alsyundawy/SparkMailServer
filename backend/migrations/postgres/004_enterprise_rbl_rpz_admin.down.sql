-- 004_enterprise_rbl_rpz_admin.down.sql (PostgreSQL)
DROP TABLE IF EXISTS gateway_security_prefs;
DROP TABLE IF EXISTS ip_pool_routes;
DROP TABLE IF EXISTS outbound_suppression_list;
DROP TABLE IF EXISTS imap_sync_jobs;
DROP TABLE IF EXISTS tlsrpt_reports;
DROP TABLE IF EXISTS geo_acl_rules;
DROP TABLE IF EXISTS dnscache_rpz_settings;
DROP TABLE IF EXISTS postscreen_access_entries;
DROP TABLE IF EXISTS rbl_monitor_checks;

ALTER TABLE policyd_settings DROP COLUMN IF EXISTS postscreen_enabled;
ALTER TABLE policyd_settings DROP COLUMN IF EXISTS threat_intel_penalty;
ALTER TABLE policyd_settings DROP COLUMN IF EXISTS threat_intel_enabled;
ALTER TABLE policyd_settings DROP COLUMN IF EXISTS spamhaus_dqs_key;

ALTER TABLE accounts DROP COLUMN IF EXISTS spam_action_override;
ALTER TABLE accounts DROP COLUMN IF EXISTS ratelimit_burst;
ALTER TABLE accounts DROP COLUMN IF EXISTS outbound_limit_hour;
ALTER TABLE accounts DROP COLUMN IF EXISTS must_change_password;

ALTER TABLE domains DROP COLUMN IF EXISTS quarantine_digest_freq;
ALTER TABLE domains DROP COLUMN IF EXISTS quarantine_digest_enabled;
ALTER TABLE domains DROP COLUMN IF EXISTS disclaimer_exclusions_json;
ALTER TABLE domains DROP COLUMN IF EXISTS disclaimer_enabled;
ALTER TABLE domains DROP COLUMN IF EXISTS outbound_ip;
ALTER TABLE domains DROP COLUMN IF EXISTS routing_nexthop;
ALTER TABLE domains DROP COLUMN IF EXISTS routing_mode;
ALTER TABLE domains DROP COLUMN IF EXISTS bimi_vmc_url;
ALTER TABLE domains DROP COLUMN IF EXISTS bimi_svg_url;
ALTER TABLE domains DROP COLUMN IF EXISTS bimi_enabled;
ALTER TABLE domains DROP COLUMN IF EXISTS staged_dkim_ed25519_public;
ALTER TABLE domains DROP COLUMN IF EXISTS staged_dkim_rsa_public;
ALTER TABLE domains DROP COLUMN IF EXISTS staged_dkim_selector;

-- 006_noc_sla_migration_domain_tools.down.sql (PostgreSQL)
DROP TABLE IF EXISTS backup_schedules;
DROP TABLE IF EXISTS backup_destinations;
DROP TABLE IF EXISTS migration_bundles;
DROP TABLE IF EXISTS view_mail_tokens;
DROP TABLE IF EXISTS noc_incidents;
DROP TABLE IF EXISTS noc_probe_history;
DROP TABLE IF EXISTS sla_targets;
DROP TABLE IF EXISTS mail_dns_records;
DROP TABLE IF EXISTS mail_dns_zones;

ALTER TABLE domains DROP COLUMN IF EXISTS ssl_last_issued_at;
ALTER TABLE domains DROP COLUMN IF EXISTS ssl_wildcard;
ALTER TABLE domains DROP COLUMN IF EXISTS ssl_challenge_type;
ALTER TABLE domains DROP COLUMN IF EXISTS ssl_enabled;
ALTER TABLE domains DROP COLUMN IF EXISTS spam_reject_score;
ALTER TABLE domains DROP COLUMN IF EXISTS spam_quarantine_score;
ALTER TABLE domains DROP COLUMN IF EXISTS spam_header_score;
ALTER TABLE domains DROP COLUMN IF EXISTS spam_greylist_score;
ALTER TABLE domains DROP COLUMN IF EXISTS outbound_limit_hour;

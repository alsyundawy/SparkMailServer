-- 005_zimbra_mta_cos_stats.down.sql (PostgreSQL)
DROP TABLE IF EXISTS mta_stats_timeseries;
DROP TABLE IF EXISTS mta_global_settings;

ALTER TABLE aliases DROP COLUMN IF EXISTS updated_at;
ALTER TABLE aliases DROP COLUMN IF EXISTS description;

ALTER TABLE distribution_lists DROP COLUMN IF EXISTS max_msg_kb;
ALTER TABLE distribution_lists DROP COLUMN IF EXISTS allow_external_senders;
ALTER TABLE distribution_lists DROP COLUMN IF EXISTS hide_from_gal;
ALTER TABLE distribution_lists DROP COLUMN IF EXISTS reply_to_address;
ALTER TABLE distribution_lists DROP COLUMN IF EXISTS reply_to_mode;
ALTER TABLE distribution_lists DROP COLUMN IF EXISTS description;

ALTER TABLE classes_of_service DROP COLUMN IF EXISTS description;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS max_recipients_per_msg;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS blocked_extensions_json;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS notes_enabled;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS briefcase_enabled;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS tasks_enabled;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS calendar_enabled;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS contacts_enabled;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS mfa_required;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS password_max_age_days;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS password_min_length;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS session_timeout_min;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS polling_interval_sec;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS locale_default;
ALTER TABLE classes_of_service DROP COLUMN IF EXISTS theme_default;

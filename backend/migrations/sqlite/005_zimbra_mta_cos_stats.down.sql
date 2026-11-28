-- 005_zimbra_mta_cos_stats.down.sql (SQLite)
DROP TABLE IF EXISTS mta_stats_timeseries;
DROP TABLE IF EXISTS mta_global_settings;

ALTER TABLE aliases DROP COLUMN updated_at;
ALTER TABLE aliases DROP COLUMN description;

ALTER TABLE distribution_lists DROP COLUMN max_msg_kb;
ALTER TABLE distribution_lists DROP COLUMN allow_external_senders;
ALTER TABLE distribution_lists DROP COLUMN hide_from_gal;
ALTER TABLE distribution_lists DROP COLUMN reply_to_address;
ALTER TABLE distribution_lists DROP COLUMN reply_to_mode;
ALTER TABLE distribution_lists DROP COLUMN description;

ALTER TABLE classes_of_service DROP COLUMN description;
ALTER TABLE classes_of_service DROP COLUMN max_recipients_per_msg;
ALTER TABLE classes_of_service DROP COLUMN blocked_extensions_json;
ALTER TABLE classes_of_service DROP COLUMN notes_enabled;
ALTER TABLE classes_of_service DROP COLUMN briefcase_enabled;
ALTER TABLE classes_of_service DROP COLUMN tasks_enabled;
ALTER TABLE classes_of_service DROP COLUMN calendar_enabled;
ALTER TABLE classes_of_service DROP COLUMN contacts_enabled;
ALTER TABLE classes_of_service DROP COLUMN mfa_required;
ALTER TABLE classes_of_service DROP COLUMN password_max_age_days;
ALTER TABLE classes_of_service DROP COLUMN password_min_length;
ALTER TABLE classes_of_service DROP COLUMN session_timeout_min;
ALTER TABLE classes_of_service DROP COLUMN polling_interval_sec;
ALTER TABLE classes_of_service DROP COLUMN locale_default;
ALTER TABLE classes_of_service DROP COLUMN theme_default;

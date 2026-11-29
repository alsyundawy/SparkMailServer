export type UserRole =
  | "global_admin"
  | "domain_admin"
  | "inbox_manager"
  | "helpdesk"
  | "auditor"
  | "user";

export type LocaleCode = "en" | "id";
export type ThemeMode = "dark" | "light" | "system";

export interface EffectiveMailboxPolicy {
  account_id: string;
  email: string;
  cos_id: string;
  cos_name: string;
  quota_mb: number;
  used_mb: number;
  max_send_hour: number;
  max_msg_bytes: number;
  max_recipients_per_msg: number;
  retention_days: number;
  imap_enabled: boolean;
  pop3_enabled: boolean;
  jmap_enabled: boolean;
  dav_enabled: boolean;
  eas_enabled: boolean;
  sieve_enabled: boolean;
  smime_enabled: boolean;
  contacts_enabled: boolean;
  calendar_enabled: boolean;
  tasks_enabled: boolean;
  briefcase_enabled: boolean;
  notes_enabled: boolean;
  mfa_required: boolean;
  totp_enabled: boolean;
  polling_interval_sec: number;
  session_timeout_min: number;
  theme_default: string;
  locale_default: string;
  blocked_extensions: string[];
}

export interface MailServerRuntimeInfo {
  host: string;
  domain: string;
  max_message_size_kb: number;
  effective_max_msg_bytes: number;
  ports: {
    imap: number;
    pop3: number;
    smtp: number;
    jmap: number;
    caldav: number;
  };
}

export interface WebmailClientPreferences {
  hidden_sidebar_tabs: string[];
  layout_mode: string;
  reading_pane: string;
  density: string;
  conversations_on: boolean;
  auto_load_images: boolean;
  request_mdn: boolean;
  desktop_alerts: boolean;
}

export interface MailClientConfigResponse {
  account: MailboxAccount;
  policy: EffectiveMailboxPolicy | null;
  server: MailServerRuntimeInfo;
  preferences: WebmailClientPreferences;
  sieve: {
    name: string;
    rules: Array<{
      name: string;
      enabled?: boolean;
      match_all: boolean;
      conditions: Array<{ header: string; operator: string; value: string }>;
      action: string;
      action_type?: string;
      action_arg: string;
      schedule?: {
        enabled: boolean;
        mode?: "time_of_day" | "date_range" | "both";
        start_time?: string;
        end_time?: string;
        days_of_week?: number[];
        start_date?: string;
        end_date?: string;
        invert_outside_window?: boolean;
      };
      stop: boolean;
    }>;
    compiled_sieve: string;
  };
  autoresponder: {
    subject: string;
    body_text: string;
    days_interval: number;
    enabled: boolean;
  };
  identities: Array<{
    id: string;
    display_name: string;
    from_email: string;
    reply_to: string;
    signature_html: string;
    is_default: boolean;
  }>;
  app_passwords: Array<{
    id: string;
    name: string;
    scopes: string[];
    last_used_at?: string | null;
    created_at: string;
  }>;
  sessions: Array<{
    id: string;
    ip_address: string;
    user_agent: string;
    expires_at: string;
    created_at: string;
    is_current: boolean;
  }>;
}

export interface MailboxAccount {
  id: string;
  org_id: string;
  domain_id: string;
  cos_id?: string | null;
  cos_name?: string;
  email: string;
  local_part: string;
  display_name?: string;
  role: UserRole;
  locale: LocaleCode;
  theme: ThemeMode;
  status: "active" | "locked" | "terminating";
  quota_mb: number;
  used_mb: number;
  outbound_limit_hour: number;
  ratelimit_burst?: number;
  spam_action_override?: string;
  must_change_password?: boolean;
  totp_enabled: boolean;
  litigation_hold: boolean;
  effective_policy?: EffectiveMailboxPolicy;
  last_login_at?: string;
  last_login_ip?: string;
  created_at: string;
}

export interface MailDomainItem {
  id: string;
  org_id: string;
  domain_name: string;
  dkim_selector: string;
  staged_dkim_selector?: string;
  dkim_rsa_public: string;
  dkim_ed25519_public: string;
  mta_sts_mode: "none" | "testing" | "enforce";
  catchall_address?: string;
  routing_mode?: "auto" | "local" | "backup_mx" | "remote";
  routing_nexthop?: string;
  outbound_ip?: string;
  disclaimer_enabled?: boolean;
  disclaimer_html?: string;
  disclaimer_text?: string;
  disclaimer_exclusions?: string[];
  bimi_enabled?: boolean;
  bimi_svg_url?: string;
  bimi_vmc_url?: string;
  quarantine_digest_enabled?: boolean;
  quarantine_digest_freq?: "daily" | "weekly";
  outbound_limit_hour: number;
  antispam_enabled: boolean;
  greylisting_enabled: boolean;
  arc_enabled: boolean;
  spam_greylist_score?: number;
  spam_header_score?: number;
  spam_quarantine_score?: number;
  spam_reject_score?: number;
  ssl_enabled?: boolean;
  ssl_challenge_type?: "http-01" | "dns-01";
  ssl_wildcard?: boolean;
  ssl_last_issued_at?: string;
  status: "active" | "suspended";
  created_at: string;
}

export interface CosProfile {
  id: string;
  org_id: string;
  name: string;
  quota_mb: number;
  max_send_hour: number;
  max_msg_bytes: number;
  retention_days: number;
  imap_enabled: boolean;
  pop3_enabled: boolean;
  jmap_enabled: boolean;
  dav_enabled: boolean;
  eas_enabled: boolean;
  sieve_enabled: boolean;
  smime_enabled: boolean;
  is_default: boolean;
  theme_default?: string;
  locale_default?: string;
  polling_interval_sec?: number;
  session_timeout_min?: number;
  password_min_length?: number;
  password_max_age_days?: number;
  mfa_required?: boolean;
  contacts_enabled?: boolean;
  calendar_enabled?: boolean;
  tasks_enabled?: boolean;
  briefcase_enabled?: boolean;
  notes_enabled?: boolean;
  blocked_extensions_json?: string;
  max_recipients_per_msg?: number;
  description?: string;
}

export interface DistributionListItem {
  id: string;
  domain_id: string;
  address: string;
  display_name: string;
  dl_type: "static" | "dynamic";
  moderation_mode:
    "none" | "open" | "moderated" | "members_only" | "moderator_only";
  members_count: number;
  active: boolean;
  description?: string;
  reply_to_mode?: string;
  reply_to_address?: string;
  hide_from_gal?: boolean;
  allow_external_senders?: boolean;
  max_msg_kb?: number;
}

export interface AliasItem {
  id: string;
  domain_id: string;
  domain_name?: string;
  source_local_part: string;
  destination_emails: string[];
  keep_local_copy: boolean;
  sender_bcc?: string;
  recipient_bcc?: string;
  active: boolean;
  description?: string;
}

export interface QuarantineRecord {
  qid: string;
  domain_name: string;
  sender: string;
  recipient: string;
  subject: string;
  score: number;
  symbols: string[];
  status: "quarantined" | "released" | "learned_spam" | "deleted";
  timestamp_unix: number;
  preview_text?: string;
}

export interface TrackingEventRecord {
  id: string;
  queue_id: string;
  rfc_message_id: string;
  sender: string;
  recipient: string;
  stage:
    | "postfix_in"
    | "rspamd"
    | "clamav"
    | "pmg_rule"
    | "dovecot_lmtp"
    | "postfix_out";
  verdict: "delivered" | "quarantined" | "rejected" | "deferred";
  detail: string;
  latency_ms: number;
  created_at: string;
}

export interface GatewayRuleItem {
  id: string;
  name: string;
  direction: "inbound" | "outbound" | "all";
  priority: number;
  enabled: boolean;
  action_type:
    | "accept"
    | "quarantine"
    | "block"
    | "modify_header"
    | "add_disclaimer"
    | "bcc";
  summary: string;
}

export interface PostfixQueueEntry {
  queue_id: string;
  queue_name: string;
  arrival_time: number;
  message_size: number;
  sender: string;
  recipient: string;
  delay_reason?: string;
}

export interface OverviewMetrics {
  domains_total: number;
  accounts_total: number;
  active_sessions: number;
  queue_depth: number;
  quarantined_count: number;
  spam_blocked_24h: number;
  cpu_percent: number;
  ram_used_mb: number;
  ram_total_mb: number;
  waf_blocked_24h: number;
  crowdsec_active_bans: number;
  rbl_listed_provider?: string | null;
  rbl_status?: {
    server_ip: string;
    clean: boolean;
    listed_providers?: string[];
    last_checked?: string;
    results?: RBLCheckResult[];
  };
  services?: ServiceStatusItem[];
}

export interface RBLCheckResult {
  provider: string;
  effective_zone?: string;
  listed: boolean;
  is_error_code?: boolean;
  return_code?: string;
  detail: string;
  latency_ms?: number;
}

export interface PostscreenAccessRule {
  id: string;
  cidr: string;
  action: "permit" | "reject" | "drop" | "dunno";
  source: string;
  note: string;
  enabled: boolean;
}

export interface RPZSettingsData {
  enabled: boolean;
  respip_enabled: boolean;
  dns_cookies_enabled: boolean;
  aggressive_nsec: boolean;
  auto_tune_threads: boolean;
  active_feeds: string[];
  custom_whitelist: string[];
  last_soa_serial: number;
  last_rule_count: number;
  last_synced_at?: string;
  last_error?: string;
}

export interface DeliverabilityCheckItem {
  step: string;
  record_type: string;
  record_name: string;
  status: "pass" | "warn" | "fail";
  ok: boolean;
  expected: string;
  observed: string;
  fix_hint: string;
}

export interface MailboxFolderUsage {
  folder: string;
  message_count: number;
  size_bytes: number;
}

export interface IMAPSyncJobItem {
  id: string;
  account_email: string;
  source_host: string;
  source_port: number;
  source_tls: boolean;
  source_username: string;
  protocol: string;
  schedule_cron: string;
  status: string;
  messages_synced: number;
  bytes_synced: number;
  last_error: string;
}

export interface PolicydSettings {
  id?: string;
  enabled: boolean;
  dry_run: boolean;
  dnsbl_zones: string[];
  spamhaus_dqs_key?: string;
  threat_intel_enabled?: boolean;
  threat_intel_penalty?: number;
  postscreen_enabled?: boolean;
  defer_threshold: number;
  reject_threshold: number;
  greylist_enabled: boolean;
  greylist_delay_sec: number;
  greylist_max_age_days: number;
  auto_whitelist_hits: number;
  ipv4_prefix_len: number;
  ipv6_prefix_len: number;
  normalize_verp: boolean;
  bypass_sasl_auth: boolean;
  accounting_enabled: boolean;
  max_msgs_per_window: number;
  max_bytes_per_window: number;
  window_seconds: number;
}

export interface PolicydEventItem {
  id: string;
  client_address: string;
  ip_prefix: string;
  sender: string;
  recipient: string;
  sasl_username: string;
  stage: string;
  verdict: string;
  score: number;
  reason: string;
  dry_run: boolean;
  latency_ms: number;
  created_at: string;
}

export interface AmavisPolicyConfig {
  id?: string;
  domain_id?: string;
  enabled: boolean;
  spam_tag_level: number;
  spam_tag2_level: number;
  spam_kill_level: number;
  virus_quarantine_enabled: boolean;
  banned_files_quarantine: boolean;
  av_scan_enabled: boolean;
  dkim_verify: boolean;
  max_levels: number;
  max_files: number;
  inet_socket_ports: string;
  reinject_port: number;
}

export interface SecurityPostureReport {
  score: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  unbound_version: string;
  coraza_version: string;
  dovecot_version: string;
  postfix_version: string;
  rspamd_version: string;
  restic_version: string;
  nginx_version?: string;
  clamav_version?: string;
  openssl_version?: string;
  amavis_version?: string;
  policyd_active?: boolean;
  amavis_active?: boolean;
  warnings?: string[];
  checks: Array<{
    id: string;
    pillar: string;
    title: string;
    passed: boolean;
    severity: "critical" | "high" | "medium" | "low";
    detail: string;
    remediation_tab?: string;
  }>;
}

export interface ServiceStatusItem {
  unit: string;
  display_name: string;
  active_state: string;
  sub_state: string;
  version: string;
  port: string;
  memory_bytes: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  read: boolean;
  type: "security" | "system" | "backup" | "mail";
}

export interface MailFolderItem {
  id: string;
  name: string;
  role:
    | "inbox"
    | "drafts"
    | "sent"
    | "junk"
    | "trash"
    | "archive"
    | "shared"
    | "custom";
  unread_count: number;
  total_count: number;
}

export interface MailThreadSummary {
  id: string;
  mailbox_id: string;
  subject: string;
  from_name: string;
  from_email: string;
  snippet: string;
  received_at: string;
  unread: boolean;
  flagged: boolean;
  has_attachment: boolean;
  spf_pass: boolean;
  dkim_pass: boolean;
  dmarc_pass: boolean;
  smime_status?: "none" | "trusted" | "untrusted" | "tampered";
  shared_state?: "unassigned" | "open" | "waiting" | "resolved" | "closed";
  assignee_name?: string;
  body_html: string;
  body_text: string;
}

export interface SharedCommentItem {
  id: string;
  author_name: string;
  author_email: string;
  body: string;
  mentions: string[];
  created_at: string;
}

export interface PresencePeer {
  account_id: string;
  display_name: string;
  activity: "viewing" | "typing";
}

export interface CalendarEventItem {
  id: string;
  calendar_id: string;
  title: string;
  location?: string;
  resource_room?: string;
  start_iso: string;
  end_iso: string;
  rrule?: string;
  status: "confirmed" | "tentative" | "cancelled";
}

export interface TaskTodoItem {
  id: string;
  title: string;
  priority: "high" | "medium" | "low";
  percent_complete: number;
  status: "needs_action" | "in_process" | "completed";
  due_at?: string;
}

export interface ContactRecord {
  id: string;
  full_name: string;
  email: string;
  organization: string;
  phone: string;
  is_gal: boolean;
}

export interface BriefcaseFileRecord {
  id: string;
  filename: string;
  size_bytes: number;
  content_type: string;
  version_num: number;
  share_url?: string;
  updated_at: string;
}

export interface AuditLogEntry {
  id: number;
  actor_user_id: string;
  impersonator_id?: string;
  action: string;
  target_resource: string;
  source_ip: string;
  entry_hash: string;
  created_at: string;
}

export interface BackupSnapshotItem {
  id: string;
  short_id: string;
  target: "local" | "s3" | "sftp";
  size_bytes: number;
  verified: boolean;
  created_at: string;
}

export interface AccountXRayData {
  account: MailboxAccount;
  cos?: CosProfile;
  aliases: string[];
  app_passwords_count: number;
  active_sessions_count: number;
  recent_ips: string[];
}

export interface BrandingSettings {
  brand_name: string;
  login_subtitle: string;
  accent_color: string;
  support_url: string;
  logo_data_url: string;
}

export interface NocSlaSummary {
  target_slo_pct: number;
  availability_24h_pct: number;
  availability_7d_pct: number;
  availability_30d_pct: number;
  probes_24h: number;
  avg_latency_ms: number;
  active_daemons: number;
  total_daemons: number;
  open_incidents: number;
  resolved_incidents_30d: number;
  mttr_minutes: number;
  error_budget_total_min: number;
  error_budget_consumed_min: number;
  error_budget_remaining_min: number;
  error_budget_remaining_pct: number;
  computed_at: string;
}

export interface NocSlaTargetItem {
  id: string;
  service_name: string;
  display_name: string;
  check_kind: string;
  target_endpoint: string;
  target_slo_pct: number;
  latency_budget_ms: number;
  enabled: boolean;
  uptime_24h_pct: number;
  uptime_30d_pct: number;
  probes_30d: number;
  avg_latency_ms: number;
  live_state: string;
}

export interface NocProbeItem {
  id: string;
  service_name: string;
  probe_kind: string;
  target: string;
  healthy: boolean;
  latency_ms: number;
  status_detail: string;
  checked_at: string;
}

export interface NocIncidentItem {
  id: string;
  service_name: string;
  title: string;
  severity: "warning" | "major" | "critical" | "maintenance";
  status: "open" | "acknowledged" | "resolved" | "maintenance";
  root_cause: string;
  resolution_note: string;
  started_at: string;
  resolved_at: string;
  duration_min: number;
  created_by: string;
}

export interface NocServiceDaemonItem {
  unit: string;
  display_name: string;
  active_state: string;
  sub_state: string;
  main_pid: number;
  memory_bytes: number;
}

export interface AdminViewMailboxFolder {
  id: string;
  name: string;
  role: string;
  total_count: number;
  unread_count: number;
}

export interface AdminViewMailMessage {
  id: string;
  mailbox_id: string;
  folder: string;
  folder_name: string;
  thread_id: string;
  rfc_message_id: string;
  from_addr: string;
  to_addrs: string[];
  cc_addrs: string[];
  subject: string;
  snippet: string;
  body_text: string;
  size_bytes: number;
  has_attachment: boolean;
  attachments?: Array<{
    id: string;
    filename: string;
    content_type: string;
    size_bytes: number;
  }>;
  is_seen: boolean;
  is_flagged: boolean;
  is_draft: boolean;
  smime_status: string;
  received_at: string;
}

export interface AdminViewMailboxResponse {
  read_only: boolean;
  account: {
    id: string;
    email: string;
    display_name: string;
    role: UserRole;
    status: string;
    quota_mb: number;
  };
  folders: AdminViewMailboxFolder[];
  messages: AdminViewMailMessage[];
}

export interface AdminViewMailTokenResponse {
  token: string;
  expires_at: string;
  target_email: string;
  hash_param: string;
}

export interface MigrationBundleItem {
  id: string;
  filename: string;
  size_bytes: number;
  sha256: string;
  db_dialect: string;
  include_blobs: boolean;
  include_configs: boolean;
  accounts_count: number;
  domains_count: number;
  status: string;
  created_by: string;
  created_at: string;
}

export interface MigrationBundleInspection {
  valid: boolean;
  checksum_verified: boolean;
  format_version: string;
  sparkmail_version: string;
  created_at: string;
  source_hostname: string;
  db_dialect: string;
  domains_count: number;
  accounts_count: number;
  messages_count: number;
  files_count: number;
  uncompressed_size: number;
  warnings?: string[];
}

export interface BackupDestinationItem {
  id: string;
  name: string;
  kind: "local" | "s3" | "sftp";
  endpoint: string;
  bucket: string;
  region: string;
  path_prefix: string;
  is_default: boolean;
  enabled: boolean;
  created_at: string;
}

export interface BackupScheduleItem {
  id: string;
  name: string;
  destination_id: string;
  destination_name: string;
  cron_expr: string;
  retention_days: number;
  include_blobs: boolean;
  include_configs: boolean;
  enabled: boolean;
  last_status: string;
  last_run_at: string;
  created_at: string;
}

export interface MailDnsRecordItem {
  id: string;
  name: string;
  record_type: string;
  content: string;
  ttl: number;
  priority: number;
  managed: boolean;
  updated_at: string;
}

export interface MailDnsZoneItem {
  id: string;
  domain_id: string;
  zone_name: string;
  primary_ns: string;
  admin_email: string;
  dnssec_enabled: boolean;
  last_synced_at: string;
  records: MailDnsRecordItem[];
}

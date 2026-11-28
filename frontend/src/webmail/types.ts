export type WorkspaceTab = "mail" | "calendar" | "contacts" | "tasks" | "sync";

export type BuiltinMailFolderId =
  | "unified"
  | "inbox"
  | "starred"
  | "snoozed"
  | "sent"
  | "drafts"
  | "archive"
  | "spam"
  | "trash";

export type MailFolderId = BuiltinMailFolderId | `custom:${string}`;

export type StoredMailFolder = Exclude<MailFolderId, "starred" | "unified">;

export interface CustomFolder {
  id: `custom:${string}`;
  name: string;
}

export type MailFilterMode = "all" | "unread" | "attachments";
export type MailLayoutMode = "right" | "bottom" | "list";
export type MailSortMode = "newest" | "oldest" | "sender" | "attachments";
export type MailSearchScope = "all" | "subject" | "sender" | "body";
export type MailDensity = "comfortable" | "compact";

export interface SmartFolderCriteria {
  query?: string;
  senderContains?: string;
  tagId?: string;
  onlyUnread?: boolean;
  onlyStarred?: boolean;
  onlyWithAttachments?: boolean;
  onlyFlagged?: boolean;
}

export interface SmartFolder {
  id: string;
  name: string;
  color: string;
  criteria: SmartFolderCriteria;
}

export interface MailAccount {
  id: string;
  name: string;
  email: string;
  server: string;
  providerLabel: string;
  color?: string;
  avatar?: string;
  unreadBadge: number;
}

export interface AppPasswordItem {
  id: string;
  label: string;
  protocol: string;
  maskedToken: string;
  createdAt: string;
  lastUsed: string;
}

export interface MailTag {
  id: string;
  name: string;
  color: string;
}

export interface MailAttachment {
  id: string;
  name: string;
  sizeLabel: string;
  mimeType: string;
  previewText?: string;
  previewImageUrl?: string;
}

export interface MailReply {
  id: string;
  senderName: string;
  senderEmail: string;
  senderAvatar?: string;
  timestamp: string;
  body: string;
  bodyHtml?: string;
  syncStatus?: "synced" | "pending_offline";
}

export interface MailMessage {
  id: string;
  accountId?: string;
  folder: StoredMailFolder;
  senderName: string;
  senderEmail: string;
  senderAvatar?: string;
  recipients: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  snippet: string;
  body: string;
  bodyHtml?: string;
  timestamp: string;
  isRead: boolean;
  isStarred: boolean;
  tagIds: string[];
  attachments: MailAttachment[];
  replies?: MailReply[];
  priority?: "low" | "normal" | "high";
  readReceiptRequested?: boolean;
  readReceiptStatus?: "pending" | "confirmed";
  readReceiptConfirmedAt?: string;
  snoozedUntil?: string;
  hasRemoteImages?: boolean;
  scheduledAt?: string;
  signedPgp?: boolean;
  isFlagged?: boolean;
  syncStatus?: "synced" | "pending_offline";
  // SparkMailServer Shared Inbox & Gateway trust fields
  smimeStatus?: "trusted" | "untrusted" | "none";
  sharedState?: "open" | "assigned" | "snoozed" | "closed";
  assigneeName?: string;
}

export interface MailThreadGroup {
  threadKey: string;
  subject: string;
  messages: MailMessage[];
  latestMessage: MailMessage;
  totalCount: number;
  hasUnread: boolean;
  hasStarred: boolean;
  hasFlagged: boolean;
  hasAttachments: boolean;
  participants: string[];
}

export interface SenderIdentity {
  id: string;
  label: string;
  displayName: string;
  email: string;
  replyTo?: string;
  organization: string;
  signature: string;
  isDefault: boolean;
}

export interface CannedResponse {
  id: string;
  title: string;
  category: string;
  kind?: "reply" | "draft";
  subject?: string;
  body: string;
  updatedAt?: string;
}

export type SieveField = "sender" | "subject" | "body";
export type SieveActionType =
  "apply_tag" | "move_folder" | "mark_read" | "star";
export type SieveScheduleMode = "time_of_day" | "date_range" | "both";

export interface SieveRuleSchedule {
  enabled: boolean;
  mode: SieveScheduleMode;
  startTime?: string;
  endTime?: string;
  daysOfWeek?: number[];
  startDate?: string;
  endDate?: string;
  invertOutsideWindow?: boolean;
}

export interface SieveFilterRule {
  id: string;
  name: string;
  enabled: boolean;
  field: SieveField;
  contains: string;
  actionType: SieveActionType;
  actionValue?: string;
  schedule?: SieveRuleSchedule;
}

export type ShortcutActionId =
  | "compose"
  | "reply"
  | "delete"
  | "nextMessage"
  | "prevMessage"
  | "focusSearch"
  | "toggleStar"
  | "archive"
  | "toggleFlag"
  | "openHelp";

export interface ShortcutConfig {
  enabled: boolean;
  bindings: Record<ShortcutActionId, string>;
}

export interface SearchHistoryEntry {
  id: string;
  query: string;
  resultCount: number;
  usedAt: string;
}

export interface ActiveSessionDevice {
  id: string;
  device: string;
  protocol: string;
  location: string;
  ipAddress: string;
  lastActive: string;
  current?: boolean;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  color: string;
  pinned: boolean;
  updatedAt: string;
}

export type CalendarViewMode = "month" | "week" | "agenda";

export interface CalendarSource {
  id: string;
  name: string;
  color: string;
  visible: boolean;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location?: string;
  attendees: string[];
  reminderMinutes: number;
  recurrence?: "none" | "daily" | "weekly" | "monthly" | "yearly";
  description?: string;
}

export type BuiltinContactGroupId =
  "all" | "favorites" | "colleagues" | "clients" | "distribution";

export type ContactGroupId = BuiltinContactGroupId | `group:${string}`;

export interface CustomContactGroup {
  id: `group:${string}`;
  name: string;
  color: string;
}

export interface Contact {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  role: string;
  group: Exclude<BuiltinContactGroupId, "all" | "favorites">;
  customGroupIds?: string[];
  isFavorite: boolean;
  isGal?: boolean;
  avatar?: string;
  location?: string;
  notes?: string;
}

export interface OwnQuarantineItem {
  id?: string;
  qid: string;
  sender: string;
  subject: string;
  score: number;
  status: string;
  created_at: string;
}

export type TaskPriority = "tinggi" | "sedang" | "rendah";

export interface TaskItem {
  id: string;
  title: string;
  dueDate: string;
  priority: TaskPriority;
  completed: boolean;
  category: string;
  notes?: string;
}

export type BriefcaseCategory = "all" | "dokumen" | "presentasi" | "arsip";

export interface BriefcaseFile {
  id: string;
  name: string;
  category: Exclude<BriefcaseCategory, "all">;
  sizeLabel: string;
  sizeMb: number;
  updatedAt: string;
  owner: string;
  sharedWith: string[];
  extension: string;
}

export type SyncInterval = "push" | "1m" | "5m" | "15m" | "manual";

export interface SyncSettings {
  serverHost: string;
  imapPort: number;
  smtpPort: number;
  encryption: "SSL/TLS" | "STARTTLS";
  interval: SyncInterval;
  protocols: {
    imapIdle: boolean;
    caldav: boolean;
    carddav: boolean;
    activeSync: boolean;
    websocketPush: boolean;
  };
  modules: {
    mail: boolean;
    calendar: boolean;
    contacts: boolean;
    tasksBriefcase: boolean;
  };
  desktopNotifications: boolean;
  mobileDataSaver: boolean;
  blockRemoteImages: boolean;
  pgpSignByDefault: boolean;
  plainTextMode: boolean;
  twoFactorEnabled: boolean;
  blockedSenders: string[];
  signatureEnabled: boolean;
  signatureText: string;
  outOfOfficeEnabled: boolean;
  outOfOfficeStartDate: string;
  outOfOfficeEndDate: string;
  outOfOfficeSubject?: string;
  outOfOfficeOnlyContacts?: boolean;
  outOfOfficeMessage: string;
  theme: "light" | "dark";
}

export interface SyncLogEntry {
  id: string;
  timestamp: string;
  protocol: string;
  status: "berhasil" | "peringatan";
  summary: string;
  durationMs: number;
}

export interface ComposePrefill {
  mode: "new" | "reply" | "replyAll" | "forward" | "draft";
  to?: string;
  cc?: string;
  bcc?: string;
  subject?: string;
  body?: string;
  bodyHtml?: string;
  attachments?: MailAttachment[];
  readReceiptRequested?: boolean;
  draftId?: string;
  originalMessageId?: string;
}

export interface UserProfile {
  name: string;
  email: string;
  role: string;
  organization: string;
  avatar?: string;
  quotaUsedMb: number;
  quotaTotalMb: number;
}

export type OfflineActionType =
  | "send_message"
  | "quick_reply"
  | "save_draft"
  | "move_folder"
  | "mark_read"
  | "delete_forever";

export interface OfflineQueuedAction {
  id: string;
  type: OfflineActionType;
  targetId: string;
  summary: string;
  createdAt: string;
}

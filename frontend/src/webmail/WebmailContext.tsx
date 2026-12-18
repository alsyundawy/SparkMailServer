import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CheckCircle2, X } from "lucide-react";
import {
  createBriefcaseShareLinkViaApi,
  createCalendarEventViaApi,
  createIdentityViaApi,
  createMailFolderViaApi,
  deleteBriefcaseFileViaApi,
  deleteCalendarEventViaApi,
  deleteContactViaApi,
  deleteIdentityViaApi,
  deleteMailMessageViaApi,
  deleteTaskOrNoteViaApi,
  fetchClientConfigViaApi,
  fetchMessagesViaApi,
  fetchOwnQuarantineViaApi,
  loadRemoteBootstrap,
  mutateMailMessageViaApi,
  mutateOwnQuarantineViaApi,
  revokeAppPasswordViaApi,
  revokeOwnSessionViaApi,
  saveAutoresponderViaApi,
  saveClientConfigViaApi,
  saveSieveRulesViaApi,
  sendMailViaApi,
  toggleTaskCompletedViaApi,
  uploadBriefcaseFileViaApi,
  upsertContactViaApi,
  upsertNoteViaApi,
  upsertTaskViaApi,
} from "./apiAdapter";
import { ComposeModal } from "./components/ComposeModal";
import {
  INITIAL_ACTIVE_SESSIONS,
  INITIAL_APP_PASSWORDS,
  INITIAL_BRIEFCASE_FILES,
  INITIAL_CALENDARS,
  INITIAL_CONTACTS,
  INITIAL_CUSTOM_CONTACT_GROUPS,
  INITIAL_CUSTOM_FOLDERS,
  INITIAL_EVENTS,
  INITIAL_IDENTITIES,
  INITIAL_MAIL_ACCOUNTS,
  INITIAL_MESSAGES,
  INITIAL_NOTES,
  INITIAL_SIEVE_RULES,
  INITIAL_SMART_FOLDERS,
  INITIAL_SYNC_LOGS,
  INITIAL_SYNC_SETTINGS,
  INITIAL_TAGS,
  INITIAL_TASKS,
  INITIAL_USER_PROFILE,
  INITIAL_CANNED_RESPONSES,
} from "./data/seedData";
import type {
  EffectiveMailboxPolicy,
  MailboxAccount,
  MailClientConfigResponse,
  MailServerRuntimeInfo,
  WebmailClientPreferences,
} from "../types";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import type {
  ActiveSessionDevice,
  AppPasswordItem,
  BriefcaseFile,
  CalendarEvent,
  CalendarSource,
  CannedResponse,
  ComposePrefill,
  Contact,
  CustomContactGroup,
  CustomFolder,
  MailAccount,
  MailAttachment,
  MailDensity,
  MailFolderId,
  MailLayoutMode,
  MailMessage,
  MailReply,
  MailTag,
  NoteItem,
  OfflineQueuedAction,
  OwnQuarantineItem,
  SearchHistoryEntry,
  SenderIdentity,
  ShortcutActionId,
  ShortcutConfig,
  SieveFilterRule,
  SmartFolder,
  StoredMailFolder,
  SyncLogEntry,
  SyncSettings,
  TaskItem,
  UserProfile,
} from "./types";
import { exportFolderToMbox } from "./utils/emailPortability";
import {
  enqueueOfflineAction,
  flushOfflineQueue,
  loadMailboxSnapshotFromIdb,
  saveMailboxSnapshotToIdb,
} from "./utils/offlineStore";
import {
  loadSearchHistory,
  recordSearchHistoryEntry,
  removeSearchHistoryEntry,
  saveSearchHistory,
} from "./utils/searchHistory";
import {
  createDefaultShortcutConfig,
  loadShortcutConfig,
  rebindShortcutKey,
  saveShortcutConfig,
} from "./utils/shortcutManager";
import {
  applyDropMessagesToFolder,
  applySieveFilters,
  buildOutgoingMessage,
  bulkAssignContactsToGroup,
  bulkRemoveContactsFromCustomGroup,
  confirmMessageReadReceipt,
  plainTextToSimpleHtml,
  sanitizeEmailHtml,
} from "./utils/webmailLogic";
import {
  clampListPaneWidth,
  readStoredListPaneWidth,
  readStoredMailDensity,
  readStoredMailLayout,
  readStoredThreadMode,
  writeStoredListPaneWidth,
  writeStoredMailDensity,
  writeStoredMailLayout,
  writeStoredThreadMode,
} from "./utils/workspacePrefs";

export interface WorkspacePrefs {
  readonly layoutMode: MailLayoutMode;
  readonly listPaneWidth: number;
  readonly density: MailDensity;
  readonly threadMode: boolean;
}

function loadInitialWorkspacePrefs(): WorkspacePrefs {
  return {
    layoutMode: readStoredMailLayout(),
    listPaneWidth: readStoredListPaneWidth(),
    density: readStoredMailDensity(),
    threadMode: readStoredThreadMode(),
  };
}

function persistWorkspacePrefs(prefs: WorkspacePrefs): void {
  writeStoredMailLayout(prefs.layoutMode);
  writeStoredListPaneWidth(clampListPaneWidth(prefs.listPaneWidth));
  writeStoredMailDensity(prefs.density);
  writeStoredThreadMode(prefs.threadMode);
}

const STORAGE_KEY_PREFIX = "sparkmail_webmail_state_v3";
const LEGACY_STORAGE_KEYS = ["webmail_gui_client_state_v2"] as const;
const SRV_THREAD_PREFIX = "srv-thread-";

function isSyncableServerMsgId(id: string): boolean {
  return !id.startsWith(SRV_THREAD_PREFIX);
}

function resolveStorageKey(accountEmail?: string): string {
  return accountEmail
    ? `${STORAGE_KEY_PREFIX}:${accountEmail.toLowerCase()}`
    : STORAGE_KEY_PREFIX;
}

interface PersistedWebmailState {
  messages: MailMessage[];
  customFolders: CustomFolder[];
  smartFolders: SmartFolder[];
  tags: MailTag[];
  calendars: CalendarSource[];
  events: CalendarEvent[];
  contacts: Contact[];
  customContactGroups: CustomContactGroup[];
  tasks: TaskItem[];
  briefcaseFiles: BriefcaseFile[];
  notes: NoteItem[];
  identities: SenderIdentity[];
  cannedResponses: CannedResponse[];
  sieveRules: SieveFilterRule[];
  mailAccounts: MailAccount[];
  appPasswords: AppPasswordItem[];
  activeSessions: ActiveSessionDevice[];
  syncSettings: SyncSettings;
  syncLogs: SyncLogEntry[];
  offlineQueue: OfflineQueuedAction[];
  userProfile: UserProfile;
  hiddenSidebarTabs?: string[];
}

function mapPollingSecToInterval(
  pollingSec: number | undefined,
  fallback: SyncSettings["interval"],
): SyncSettings["interval"] {
  if (!pollingSec || pollingSec <= 0) return fallback;
  if (pollingSec <= 30) return "push";
  if (pollingSec <= 90) return "1m";
  if (pollingSec <= 450) return "5m";
  return "15m";
}

function resolveRemoteSieveActionType(
  action?: string,
  actionType?: string,
): SieveFilterRule["actionType"] {
  if (actionType === "apply_tag" || action === "apply_tag") {
    return "apply_tag";
  }
  if (actionType === "star" || action === "star") {
    return "star";
  }
  if (actionType === "move_folder" || action === "fileinto") {
    return "move_folder";
  }
  return "mark_read";
}

function mapRemoteSieveRules(
  cfg: MailClientConfigResponse,
  fallback: SieveFilterRule[],
): SieveFilterRule[] {
  const remote = cfg.sieve?.rules;
  if (!remote || remote.length === 0) return fallback;
  return remote.map((r, idx) => {
    const hdr = (r.conditions?.[0]?.header ?? "subject").toLowerCase();
    const field: SieveFilterRule["field"] =
      hdr === "from" ? "sender" : "subject";
    return {
      id: `sieve-remote-${idx}-${r.name}`,
      name: r.name || `Rule ${idx + 1}`,
      enabled: r.enabled ?? true,
      field,
      contains: r.conditions?.[0]?.value ?? "",
      actionType: resolveRemoteSieveActionType(r.action, r.action_type),
      actionValue: r.action_arg || undefined,
      schedule: r.schedule
        ? {
            enabled: Boolean(r.schedule.enabled),
            mode: r.schedule.mode ?? "time_of_day",
            startTime: r.schedule.start_time ?? "08:00",
            endTime: r.schedule.end_time ?? "18:00",
            daysOfWeek: r.schedule.days_of_week ?? [1, 2, 3, 4, 5],
            startDate: r.schedule.start_date,
            endDate: r.schedule.end_date,
            invertOutsideWindow: Boolean(r.schedule.invert_outside_window),
          }
        : undefined,
    };
  });
}

function resolveHydratedMessages(
  prev: PersistedWebmailState,
  remote: Awaited<ReturnType<typeof loadRemoteBootstrap>>,
  idbSnapshot: Partial<PersistedWebmailState> | null | undefined,
): MailMessage[] {
  if (remote.live) {
    const pendingLocal = prev.messages.filter(
      (m) => m.syncStatus === "pending_offline",
    );
    return [...remote.mappedMessages, ...pendingLocal];
  }
  if (
    idbSnapshot?.messages?.length &&
    idbSnapshot.userProfile?.email === prev.userProfile.email
  ) {
    return idbSnapshot.messages;
  }
  return prev.messages;
}

function buildHydratedWebmailState(
  prev: PersistedWebmailState,
  remote: Awaited<ReturnType<typeof loadRemoteBootstrap>>,
  idbSnapshot: Partial<PersistedWebmailState> | null | undefined,
  clientCfg: MailClientConfigResponse | null,
): PersistedWebmailState {
  const mergedMessages = resolveHydratedMessages(prev, remote, idbSnapshot);
  const pickLiveOrPrev = <T,>(liveVal: T | null, fallback: T): T =>
    remote.live && liveVal !== null ? liveVal : fallback;

  const baseState: PersistedWebmailState = {
    ...prev,
    messages: mergedMessages,
    customFolders:
      remote.live && remote.mappedCustomFolders.length > 0
        ? remote.mappedCustomFolders
        : prev.customFolders,
    calendars: pickLiveOrPrev(remote.mappedCalendars, prev.calendars),
    events: remote.live ? remote.mappedEvents : prev.events,
    briefcaseFiles: pickLiveOrPrev(
      remote.mappedBriefcaseFiles,
      prev.briefcaseFiles,
    ),
    contacts: pickLiveOrPrev(remote.mappedContacts, prev.contacts),
    tasks: pickLiveOrPrev(remote.mappedTasks, prev.tasks),
    notes: pickLiveOrPrev(remote.mappedNotes, prev.notes),
  };
  return clientCfg
    ? mergeClientConfigIntoPersistedState(baseState, clientCfg)
    : baseState;
}

function mergeClientConfigIntoPersistedState(
  prev: PersistedWebmailState,
  cfg: MailClientConfigResponse,
): PersistedWebmailState {
  const pol = cfg.policy;
  const srv = cfg.server;
  const ooo = cfg.autoresponder;
  const acctTheme: "light" | "dark" =
    cfg.account?.theme === "light" ? "light" : "dark";
  const mappedIdentities: SenderIdentity[] =
    cfg.identities && cfg.identities.length > 0
      ? cfg.identities.map((it) => ({
          id: it.id,
          label: it.is_default ? "Primary Identity" : "Alias",
          displayName: it.display_name || prev.userProfile.name,
          email: it.from_email,
          replyTo: it.reply_to || undefined,
          organization:
            it.from_email.split("@")[1] ?? prev.userProfile.organization,
          signature: it.signature_html || "",
          isDefault: Boolean(it.is_default),
        }))
      : prev.identities;
  const defaultSig = mappedIdentities.find((i) => i.isDefault)?.signature;

  return {
    ...prev,
    hiddenSidebarTabs: cfg.preferences?.hidden_sidebar_tabs ?? [],
    userProfile: {
      ...prev.userProfile,
      quotaUsedMb:
        pol?.used_mb ?? cfg.account?.used_mb ?? prev.userProfile.quotaUsedMb,
      quotaTotalMb:
        pol?.quota_mb ?? cfg.account?.quota_mb ?? prev.userProfile.quotaTotalMb,
    },
    identities: mappedIdentities,
    sieveRules: mapRemoteSieveRules(cfg, prev.sieveRules),
    appPasswords:
      cfg.app_passwords?.map((ap) => ({
        id: ap.id,
        label: ap.name,
        protocol: ap.scopes?.join(" / ") || "IMAP / SMTP",
        maskedToken: "••••••••",
        createdAt: ap.created_at
          ? new Date(ap.created_at).toLocaleDateString("id-ID")
          : "",
        lastUsed: ap.last_used_at
          ? new Date(ap.last_used_at).toLocaleDateString("id-ID")
          : "Never",
      })) ?? prev.appPasswords,
    activeSessions:
      cfg.sessions?.map((s) => ({
        id: s.id,
        device: s.user_agent || "Browser Session",
        protocol: "HTTPS Session",
        location: "Active Session",
        ipAddress: s.ip_address || "127.0.0.1",
        lastActive: s.created_at
          ? new Date(s.created_at).toLocaleString("id-ID")
          : "Active",
        current: s.is_current,
      })) ?? prev.activeSessions,
    syncSettings: {
      ...prev.syncSettings,
      serverHost: srv?.host || prev.syncSettings.serverHost,
      imapPort: srv?.ports?.imap ?? prev.syncSettings.imapPort,
      smtpPort: srv?.ports?.smtp ?? prev.syncSettings.smtpPort,
      interval: mapPollingSecToInterval(
        pol?.polling_interval_sec,
        prev.syncSettings.interval,
      ),
      twoFactorEnabled: pol?.totp_enabled ?? prev.syncSettings.twoFactorEnabled,
      signatureText: defaultSig ?? prev.syncSettings.signatureText,
      theme: acctTheme,
      outOfOfficeEnabled: ooo?.enabled ?? prev.syncSettings.outOfOfficeEnabled,
      outOfOfficeSubject: ooo?.subject || prev.syncSettings.outOfOfficeSubject,
      outOfOfficeMessage:
        ooo?.body_text || prev.syncSettings.outOfOfficeMessage,
      protocols: {
        ...prev.syncSettings.protocols,
        imapIdle: pol?.imap_enabled ?? prev.syncSettings.protocols.imapIdle,
        caldav: pol?.dav_enabled ?? prev.syncSettings.protocols.caldav,
        carddav: pol?.dav_enabled ?? prev.syncSettings.protocols.carddav,
        activeSync: pol?.eas_enabled ?? prev.syncSettings.protocols.activeSync,
      },
      modules: {
        ...prev.syncSettings.modules,
        calendar: pol?.calendar_enabled ?? prev.syncSettings.modules.calendar,
        contacts: pol?.contacts_enabled ?? prev.syncSettings.modules.contacts,
        tasksBriefcase: Boolean(
          (pol?.tasks_enabled ?? true) ||
          (pol?.briefcase_enabled ?? true) ||
          (pol?.notes_enabled ?? true),
        ),
      },
    },
  };
}

function buildAccountIdentityDefaults(account?: MailboxAccount | null): {
  userProfile: UserProfile;
  mailAccounts: MailAccount[];
  identities: SenderIdentity[];
  serverHost: string;
} {
  const runtimeHost =
    typeof window !== "undefined" ? window.location.hostname : "localhost";
  if (!account?.email) {
    return {
      userProfile: INITIAL_USER_PROFILE,
      mailAccounts: INITIAL_MAIL_ACCOUNTS,
      identities: INITIAL_IDENTITIES,
      serverHost: runtimeHost || INITIAL_SYNC_SETTINGS.serverHost,
    };
  }
  const email = account.email;
  const localPart = email.split("@")[0] || "user";
  const domainPart = email.split("@")[1] || runtimeHost || "localhost";
  const displayName = account.display_name || localPart;
  return {
    userProfile: {
      name: displayName,
      email,
      role: account.role === "user" ? "User" : "Mailbox Operator",
      organization: domainPart,
      quotaUsedMb: account.used_mb || 0,
      quotaTotalMb: account.quota_mb || 10240,
    },
    mailAccounts: [
      {
        id: account.id || "acc-primary",
        name: displayName,
        email,
        server: runtimeHost || domainPart,
        providerLabel: account.cos_name
          ? `COS: ${account.cos_name}`
          : "SparkMail Engine",
        unreadBadge: 0,
        color: "#2563EB",
      },
    ],
    identities: [
      {
        id: "id-primary",
        label: "Primary Identity",
        displayName,
        email,
        organization: domainPart,
        signature: "",
        isDefault: true,
      },
    ],
    serverHost: runtimeHost || domainPart,
  };
}

function buildDefaultPersistedState(
  account?: MailboxAccount | null,
  initialMessages: MailMessage[] = INITIAL_MESSAGES,
): PersistedWebmailState {
  const acctDefaults = buildAccountIdentityDefaults(account);
  return {
    messages: initialMessages,
    customFolders: INITIAL_CUSTOM_FOLDERS,
    smartFolders: INITIAL_SMART_FOLDERS,
    tags: INITIAL_TAGS,
    calendars: INITIAL_CALENDARS,
    events: INITIAL_EVENTS,
    contacts: INITIAL_CONTACTS,
    customContactGroups: INITIAL_CUSTOM_CONTACT_GROUPS,
    tasks: INITIAL_TASKS,
    briefcaseFiles: INITIAL_BRIEFCASE_FILES,
    notes: INITIAL_NOTES,
    identities: acctDefaults.identities,
    cannedResponses: INITIAL_CANNED_RESPONSES,
    sieveRules: INITIAL_SIEVE_RULES,
    mailAccounts: acctDefaults.mailAccounts,
    appPasswords: INITIAL_APP_PASSWORDS,
    activeSessions: INITIAL_ACTIVE_SESSIONS,
    syncSettings: {
      ...INITIAL_SYNC_SETTINGS,
      serverHost: acctDefaults.serverHost,
    },
    syncLogs: INITIAL_SYNC_LOGS,
    offlineQueue: [],
    userProfile: acctDefaults.userProfile,
  };
}

function purgeLegacyStorage(): void {
  if (typeof window === "undefined") return;
  for (const legacyKey of LEGACY_STORAGE_KEYS) {
    try {
      window.localStorage.removeItem(legacyKey);
    } catch {
      // Ignore storage failures
    }
  }
}

function mergeParsedSyncSettings(
  defaults: SyncSettings,
  parsed?: SyncSettings,
): SyncSettings {
  if (!parsed) return defaults;
  return {
    ...defaults,
    ...parsed,
    protocols: { ...defaults.protocols, ...parsed.protocols },
    modules: { ...defaults.modules, ...parsed.modules },
  };
}

function loadInitialPersistedState(
  account?: MailboxAccount | null,
  initialMessages?: MailMessage[],
): PersistedWebmailState {
  purgeLegacyStorage();
  const defaults = buildDefaultPersistedState(account, initialMessages);
  if (typeof window === "undefined") return defaults;
  if (initialMessages && initialMessages.length > 0) return defaults;
  try {
    const raw = window.localStorage.getItem(resolveStorageKey(account?.email));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedWebmailState>;
    if (
      account?.email &&
      parsed.userProfile?.email &&
      parsed.userProfile.email.toLowerCase() !== account.email.toLowerCase()
    ) {
      return defaults;
    }
    return {
      ...defaults,
      ...parsed,
      userProfile: parsed.userProfile?.email
        ? parsed.userProfile
        : defaults.userProfile,
      mailAccounts:
        parsed.mailAccounts && parsed.mailAccounts.length > 0
          ? parsed.mailAccounts
          : defaults.mailAccounts,
      identities:
        parsed.identities && parsed.identities.length > 0
          ? parsed.identities
          : defaults.identities,
      syncSettings: mergeParsedSyncSettings(
        defaults.syncSettings,
        parsed.syncSettings,
      ),
    };
  } catch {
    return defaults;
  }
}

export interface SendMessagePayload {
  identityId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  bodyHtml?: string;
  attachments: MailAttachment[];
  priority: "low" | "normal" | "high";
  readReceiptRequested: boolean;
  signedPgp: boolean;
  scheduledAt?: string;
  draftId?: string;
  originalMessageId?: string;
}

export interface SaveDraftPayload {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  bodyHtml?: string;
  attachments: MailAttachment[];
  readReceiptRequested: boolean;
  draftId?: string;
}

export type ThemePrefChoice = "dark" | "light" | "system";

export interface WebmailContextValue {
  readonly state: PersistedWebmailState;
  readonly isOnline: boolean;
  readonly isSyncing: boolean;
  readonly effectivePolicy: EffectiveMailboxPolicy | null;
  readonly serverConfig: MailServerRuntimeInfo | null;
  readonly hiddenSidebarTabs: string[];
  readonly workspacePrefs: WorkspacePrefs;
  readonly shortcutConfig: ShortcutConfig;
  readonly searchHistory: SearchHistoryEntry[];
  readonly composeOpen: boolean;
  readonly composePrefill: ComposePrefill | null;
  readonly showToast: (message: string) => void;
  readonly openCompose: (prefill?: ComposePrefill | null) => void;
  readonly closeCompose: () => void;
  readonly updateWorkspacePrefs: (patch: Partial<WorkspacePrefs>) => void;
  readonly setSyncSettings: (
    updater: SyncSettings | ((prev: SyncSettings) => SyncSettings),
  ) => void;
  readonly updateState: (
    updater: (prev: PersistedWebmailState) => PersistedWebmailState,
  ) => void;
  readonly toggleSidebarTab: (tabId: string) => void;
  readonly resetSidebarTabs: () => void;
  readonly savePreferencesToServer: (
    patch?: Partial<WebmailClientPreferences> & {
      theme?: ThemePrefChoice;
      locale?: "en" | "id";
      signatureHtml?: string;
    },
  ) => Promise<void>;
  readonly saveAutoresponderConfig: (cfg: {
    enabled: boolean;
    startDate: string;
    endDate: string;
    subject: string;
    onlyContacts: boolean;
    message: string;
  }) => Promise<void>;
  readonly addIdentity: (
    ident: Omit<SenderIdentity, "id" | "isDefault">,
  ) => Promise<void>;
  readonly deleteIdentity: (id: string) => Promise<void>;
  readonly toggleShortcutEnabled: () => void;
  readonly rebindShortcut: (
    actionId: ShortcutActionId,
    rawKey: string,
  ) => string | null;
  readonly resetShortcuts: () => void;
  readonly recordSearchHistory: (query: string, resultCount: number) => void;
  readonly removeSearchHistory: (id: string) => void;
  readonly clearSearchHistory: () => void;
  readonly sendMessage: (payload: SendMessagePayload) => void;
  readonly saveDraft: (payload: SaveDraftPayload) => void;
  readonly sendReply: (
    messageId: string,
    body: string,
    bodyHtml?: string,
  ) => void;
  readonly moveMessagesToFolder: (ids: string[], target: MailFolderId) => void;
  readonly markMessagesRead: (ids: string[], isRead: boolean) => void;
  readonly toggleMessageStar: (id: string) => void;
  readonly toggleMessageFlag: (id: string) => void;
  readonly toggleMessageTag: (id: string, tagId: string) => void;
  readonly deleteForever: (ids: string[]) => void;
  readonly emptyTrash: () => void;
  readonly confirmReadReceipt: (id: string) => void;
  readonly importMessages: (
    items: MailMessage[],
    targetFolder: StoredMailFolder,
  ) => void;
  readonly exportFolderArchive: (folderId: MailFolderId, label: string) => void;
  readonly runSieveRulesNow: () => void;
  readonly saveSieveRules: (rules: SieveFilterRule[]) => void;
  readonly addCustomFolder: (name: string) => void;
  readonly addSmartFolder: (folder: Omit<SmartFolder, "id">) => void;
  readonly deleteSmartFolder: (id: string) => void;
  readonly addTemplate: (tpl: {
    title: string;
    category: string;
    subject?: string;
    body: string;
  }) => void;
  readonly updateTemplate: (
    id: string,
    patch: Partial<Omit<CannedResponse, "id">>,
  ) => void;
  readonly deleteTemplate: (id: string) => void;
  readonly addCalendarEvent: (ev: Omit<CalendarEvent, "id">) => void;
  readonly deleteCalendarEvent: (id: string) => void;
  readonly toggleCalendarVisibility: (calId: string) => void;
  readonly addContact: (contact: Omit<Contact, "id">) => void;
  readonly updateContact: (id: string, patch: Partial<Contact>) => void;
  readonly deleteContacts: (ids: string[]) => void;
  readonly importContacts: (contacts: Array<Omit<Contact, "id">>) => void;
  readonly toggleContactFavorite: (id: string) => void;
  readonly bulkAssignGroup: (ids: string[], groupId: `group:${string}`) => void;
  readonly bulkRemoveGroup: (ids: string[], groupId: string) => void;
  readonly createCustomContactGroup: (name: string, color: string) => void;
  readonly addTask: (task: Omit<TaskItem, "id">) => void;
  readonly toggleTaskCompleted: (id: string) => void;
  readonly deleteTask: (id: string) => void;
  readonly addBriefcaseFile: (
    file: Omit<BriefcaseFile, "id">,
    rawContent?: string,
  ) => void;
  readonly deleteBriefcaseFile: (id: string) => void;
  readonly createBriefcaseShareLink: (
    id: string,
    filename: string,
  ) => Promise<void>;
  readonly quarantineItems: OwnQuarantineItem[];
  readonly releaseQuarantineItem: (
    qid: string,
    action: "release" | "delete",
  ) => Promise<void>;
  readonly addNote: (note: Omit<NoteItem, "id" | "updatedAt">) => void;
  readonly updateNote: (id: string, patch: Partial<NoteItem>) => void;
  readonly deleteNote: (id: string) => void;
  readonly addAppPassword: (
    item: Omit<AppPasswordItem, "id" | "createdAt" | "lastUsed"> & {
      id?: string;
    },
  ) => void;
  readonly revokeAppPassword: (id: string) => void;
  readonly revokeSession: (id: string) => void;
  readonly triggerManualSync: () => void;
}

const WebmailContext = createContext<WebmailContextValue | null>(null);

export function useOptionalWebmail(): WebmailContextValue | null {
  return useContext(WebmailContext);
}

export function useWebmail(): WebmailContextValue {
  const ctx = useContext(WebmailContext);
  if (!ctx) {
    throw new Error("useWebmail must be used inside WebmailProvider");
  }
  return ctx;
}

export function WebmailProvider({
  children,
  account = null,
  initialMessages,
  onThemeChange,
  onLocaleChange,
}: {
  readonly children: React.ReactNode;
  readonly account?: MailboxAccount | null;
  readonly initialMessages?: MailMessage[];
  readonly onThemeChange?: (dark: boolean) => void;
  readonly onLocaleChange?: (locale: "en" | "id") => void;
}) {
  const storageKey = resolveStorageKey(account?.email);
  const { isOnline } = useOnlineStatus();
  const [state, setState] = useState<PersistedWebmailState>(() =>
    loadInitialPersistedState(account, initialMessages),
  );
  const [effectivePolicy, setEffectivePolicy] =
    useState<EffectiveMailboxPolicy | null>(
      () => account?.effective_policy ?? null,
    );
  const [serverConfig, setServerConfig] =
    useState<MailServerRuntimeInfo | null>(null);
  const [workspacePrefs, setWorkspacePrefs] = useState<WorkspacePrefs>(() =>
    loadInitialWorkspacePrefs(),
  );
  const [shortcutConfig, setShortcutConfig] = useState<ShortcutConfig>(() =>
    loadShortcutConfig(),
  );
  const [searchHistory, setSearchHistory] = useState<SearchHistoryEntry[]>(() =>
    loadSearchHistory(),
  );
  const [composeOpen, setComposeOpen] = useState(false);
  const [composePrefill, setComposePrefill] = useState<ComposePrefill | null>(
    null,
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [quarantineItems, setQuarantineItems] = useState<OwnQuarantineItem[]>(
    [],
  );
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const resolvedEffectivePolicy =
    effectivePolicy ?? account?.effective_policy ?? null;

  useEffect(() => {
    let active = true;
    if (initialMessages && initialMessages.length > 0) {
      return () => {
        active = false;
      };
    }
    void (async () => {
      const idbSnapshot =
        await loadMailboxSnapshotFromIdb<Partial<PersistedWebmailState>>();
      const remote = await loadRemoteBootstrap(account?.email);
      const clientCfg = await fetchClientConfigViaApi();
      if (!active) return;
      if (clientCfg?.preferences) {
        const rp = clientCfg.preferences;
        setWorkspacePrefs((prev) => {
          const layout =
            rp.layout_mode === "bottom" ||
            rp.layout_mode === "list" ||
            rp.layout_mode === "right"
              ? rp.layout_mode
              : prev.layoutMode;
          const density =
            rp.density === "compact" || rp.density === "comfortable"
              ? rp.density
              : prev.density;
          const threadMode =
            typeof rp.conversations_on === "boolean"
              ? rp.conversations_on
              : prev.threadMode;
          const next = { ...prev, layoutMode: layout, density, threadMode };
          persistWorkspacePrefs(next);
          return next;
        });
      }
      if (clientCfg?.policy) {
        setEffectivePolicy(clientCfg.policy);
      }
      if (clientCfg?.server) {
        setServerConfig(clientCfg.server);
      }
      if (clientCfg?.account?.theme === "light") {
        onThemeChange?.(false);
      } else if (clientCfg?.account?.theme === "dark") {
        onThemeChange?.(true);
      } else {
        // Keep current theme when backend returns system default
      }
      if (
        clientCfg?.account?.locale === "en" ||
        clientCfg?.account?.locale === "id"
      ) {
        onLocaleChange?.(clientCfg.account.locale);
      }
      setState((prev) =>
        buildHydratedWebmailState(prev, remote, idbSnapshot, clientCfg),
      );
      if (remote.live) {
        setQuarantineItems(remote.quarantineItems);
      }
    })();
    return () => {
      active = false;
    };
  }, [account?.email, initialMessages, onLocaleChange, onThemeChange]);

  useEffect(() => {
    if (initialMessages && initialMessages.length > 0) return;
    try {
      const { hiddenSidebarTabs, syncSettings, ..._sensitive } = state;
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({ hiddenSidebarTabs, syncSettings }),
      );
    } catch {
      // Ignore quota errors
    }
    void saveMailboxSnapshotToIdb(state);
  }, [state, storageKey, initialMessages]);

  useEffect(() => {
    if (!isOnline || state.offlineQueue.length === 0) return undefined;
    const timer = window.setTimeout(() => {
      setState((prev) => {
        if (prev.offlineQueue.length === 0) return prev;
        const flushed = flushOfflineQueue(prev.messages, prev.offlineQueue);
        return {
          ...prev,
          messages: flushed.messages,
          offlineQueue: flushed.remainingQueue,
        };
      });
      showToast("Offline actions synchronized.");
    }, 500);
    return () => window.clearTimeout(timer);
  }, [isOnline, state.offlineQueue.length, showToast]);

  const updateState = useCallback(
    (updater: (prev: PersistedWebmailState) => PersistedWebmailState) => {
      setState(updater);
    },
    [],
  );

  const openCompose = useCallback((prefill: ComposePrefill | null = null) => {
    setComposePrefill(prefill);
    setComposeOpen(true);
  }, []);

  const closeCompose = useCallback(() => {
    setComposeOpen(false);
    setComposePrefill(null);
  }, []);

  const updateWorkspacePrefs = useCallback((patch: Partial<WorkspacePrefs>) => {
    setWorkspacePrefs((prev) => {
      const next = { ...prev, ...patch };
      persistWorkspacePrefs(next);
      return next;
    });
  }, []);

  const setSyncSettings = useCallback(
    (updater: SyncSettings | ((prev: SyncSettings) => SyncSettings)) => {
      setState((prev) => ({
        ...prev,
        syncSettings:
          typeof updater === "function" ? updater(prev.syncSettings) : updater,
      }));
    },
    [],
  );

  const sendMessage = useCallback(
    (payload: SendMessagePayload) => {
      const ident =
        state.identities.find((i) => i.id === payload.identityId) ??
        state.identities[0];
      const msg = buildOutgoingMessage({
        id: `msg-${Date.now()}`,
        senderName: ident?.displayName ?? state.userProfile.name,
        senderEmail: ident?.email ?? state.userProfile.email,
        to: payload.to,
        cc: payload.cc,
        bcc: payload.bcc,
        subject: payload.subject,
        body: payload.body,
        bodyHtml: payload.bodyHtml
          ? sanitizeEmailHtml(payload.bodyHtml)
          : undefined,
        attachments: payload.attachments,
        priority: payload.priority,
        readReceiptRequested: payload.readReceiptRequested,
        signedPgp: payload.signedPgp,
        scheduledAt: payload.scheduledAt,
        timestamp: new Date().toISOString(),
      });
      if (!isOnline) {
        msg.syncStatus = "pending_offline";
      }
      setState((prev) => {
        const filteredDrafts = payload.draftId
          ? prev.messages.filter((m) => m.id !== payload.draftId)
          : prev.messages;
        const nextQueue = isOnline
          ? prev.offlineQueue
          : enqueueOfflineAction(prev.offlineQueue, {
              id: `oq-${Date.now()}`,
              type: "send_message",
              targetId: msg.id,
              summary: `Send: ${msg.subject}`,
              createdAt: new Date().toISOString(),
            });
        return {
          ...prev,
          messages: [msg, ...filteredDrafts],
          offlineQueue: nextQueue,
        };
      });
      if (isOnline) {
        void sendMailViaApi({
          from_email: msg.senderEmail,
          to: payload.to,
          cc: payload.cc,
          bcc: payload.bcc,
          subject: payload.subject,
          body: payload.body,
          body_html: msg.bodyHtml,
          priority: payload.priority,
          read_receipt_requested: payload.readReceiptRequested,
        })
          .then(async () => {
            const refreshed = await fetchMessagesViaApi(
              state.userProfile.email,
            );
            if (refreshed && refreshed.length > 0) {
              setState((prev) => ({
                ...prev,
                messages: [
                  ...refreshed,
                  ...prev.messages.filter(
                    (m) => m.syncStatus === "pending_offline",
                  ),
                ],
              }));
            }
          })
          .catch(() => undefined);
      }
      showToast(
        isOnline
          ? `Sent "${msg.subject}".`
          : `Queued offline: "${msg.subject}".`,
      );
    },
    [isOnline, state.identities, state.userProfile, showToast],
  );

  const saveDraft = useCallback(
    (payload: SaveDraftPayload) => {
      const draftId = payload.draftId ?? `draft-${Date.now()}`;
      const draftMsg: MailMessage = {
        id: draftId,
        accountId: state.mailAccounts[0]?.id,
        folder: "drafts",
        senderName: state.userProfile.name,
        senderEmail: state.userProfile.email,
        recipients: payload.to,
        cc: payload.cc,
        bcc: payload.bcc,
        subject: payload.subject,
        snippet: payload.body.slice(0, 110),
        body: payload.body,
        bodyHtml: payload.bodyHtml,
        timestamp: new Date().toISOString(),
        isRead: true,
        isStarred: false,
        tagIds: [],
        attachments: payload.attachments,
        readReceiptRequested: payload.readReceiptRequested,
      };
      setState((prev) => ({
        ...prev,
        messages: [draftMsg, ...prev.messages.filter((m) => m.id !== draftId)],
      }));
      showToast("Draft saved.");
    },
    [state.mailAccounts, state.userProfile, showToast],
  );

  const sendReply = useCallback(
    (messageId: string, body: string, bodyHtml?: string) => {
      const targetMsg = state.messages.find((m) => m.id === messageId);
      const cleanHtml = bodyHtml
        ? sanitizeEmailHtml(bodyHtml)
        : plainTextToSimpleHtml(body);
      const reply: MailReply = {
        id: `rep-${Date.now()}`,
        senderName: state.userProfile.name,
        senderEmail: state.userProfile.email,
        timestamp: new Date().toISOString(),
        body,
        bodyHtml: cleanHtml || undefined,
        syncStatus: isOnline ? "synced" : "pending_offline",
      };
      setState((prev) => ({
        ...prev,
        messages: prev.messages.map((m) =>
          m.id === messageId
            ? { ...m, replies: [...(m.replies ?? []), reply] }
            : m,
        ),
      }));
      if (isOnline && targetMsg) {
        const replyTo = targetMsg.senderEmail || targetMsg.recipients[0];
        if (replyTo) {
          const rawSubj = targetMsg.subject || "(No subject)";
          const replySubj = /^re:/i.test(rawSubj) ? rawSubj : `Re: ${rawSubj}`;
          void sendMailViaApi({
            from_email: state.userProfile.email,
            to: [replyTo],
            subject: replySubj,
            body,
            body_html: cleanHtml || undefined,
          }).catch(() => undefined);
        }
      }
      showToast(isOnline ? "Reply sent." : "Reply queued offline.");
    },
    [isOnline, state.messages, state.userProfile, showToast],
  );

  const moveMessagesToFolder = useCallback(
    (ids: string[], target: MailFolderId) => {
      setState((prev) => {
        const res = applyDropMessagesToFolder(prev.messages, ids, target);
        return { ...prev, messages: res.messages };
      });
      if (isOnline) {
        for (const id of ids) {
          if (isSyncableServerMsgId(id)) {
            void mutateMailMessageViaApi(id, { folder: target }).catch(
              () => undefined,
            );
          }
        }
      }
      showToast(`Updated ${ids.length} message(s).`);
    },
    [isOnline, showToast],
  );

  const markMessagesRead = useCallback(
    (ids: string[], isRead: boolean) => {
      const idSet = new Set(ids);
      setState((prev) => ({
        ...prev,
        messages: prev.messages.map((m) =>
          idSet.has(m.id) ? { ...m, isRead } : m,
        ),
      }));
      if (isOnline) {
        for (const id of ids) {
          if (isSyncableServerMsgId(id)) {
            void mutateMailMessageViaApi(id, { is_seen: isRead }).catch(
              () => undefined,
            );
          }
        }
      }
    },
    [isOnline],
  );

  const toggleMessageStar = useCallback(
    (id: string) => {
      let nextStar = false;
      setState((prev) => ({
        ...prev,
        messages: prev.messages.map((m) => {
          if (m.id !== id) return m;
          nextStar = !m.isStarred;
          return { ...m, isStarred: nextStar };
        }),
      }));
      if (isOnline && isSyncableServerMsgId(id)) {
        void mutateMailMessageViaApi(id, { is_flagged: nextStar }).catch(
          () => undefined,
        );
      }
    },
    [isOnline],
  );

  const toggleMessageFlag = useCallback(
    (id: string) => {
      let nextFlag = false;
      setState((prev) => ({
        ...prev,
        messages: prev.messages.map((m) => {
          if (m.id !== id) return m;
          nextFlag = !m.isFlagged;
          return { ...m, isFlagged: nextFlag };
        }),
      }));
      if (isOnline && isSyncableServerMsgId(id)) {
        void mutateMailMessageViaApi(id, { is_flagged: nextFlag }).catch(
          () => undefined,
        );
      }
    },
    [isOnline],
  );

  const toggleMessageTag = useCallback((id: string, tagId: string) => {
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => {
        if (m.id !== id) return m;
        const exists = m.tagIds.includes(tagId);
        return {
          ...m,
          tagIds: exists
            ? m.tagIds.filter((t) => t !== tagId)
            : [...m.tagIds, tagId],
        };
      }),
    }));
  }, []);

  const deleteForever = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      setState((prev) => ({
        ...prev,
        messages: prev.messages.filter((m) => !idSet.has(m.id)),
      }));
      if (isOnline) {
        for (const id of ids) {
          if (isSyncableServerMsgId(id)) {
            void deleteMailMessageViaApi(id).catch(() => undefined);
          }
        }
      }
      showToast(`Deleted ${ids.length} message(s) permanently.`);
    },
    [isOnline, showToast],
  );

  const emptyTrash = useCallback(() => {
    const trashIds = state.messages
      .filter((m) => m.folder === "trash")
      .map((m) => m.id);
    setState((prev) => ({
      ...prev,
      messages: prev.messages.filter((m) => m.folder !== "trash"),
    }));
    if (isOnline) {
      for (const id of trashIds) {
        if (isSyncableServerMsgId(id)) {
          void deleteMailMessageViaApi(id).catch(() => undefined);
        }
      }
    }
    showToast("Trash emptied.");
  }, [isOnline, state.messages, showToast]);

  const confirmReadReceipt = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        messages: confirmMessageReadReceipt(prev.messages, id),
      }));
      showToast("Read receipt (MDN) recorded.");
    },
    [showToast],
  );

  const importMessages = useCallback(
    (items: MailMessage[], targetFolder: StoredMailFolder) => {
      const stamped = items.map((m) => ({ ...m, folder: targetFolder }));
      setState((prev) => ({
        ...prev,
        messages: [...stamped, ...prev.messages],
      }));
      showToast(`Imported ${items.length} message(s).`);
    },
    [showToast],
  );

  const exportFolderArchive = useCallback(
    (folderId: MailFolderId, label: string) => {
      const res = exportFolderToMbox(folderId, state.messages, {
        folderLabel: label,
        triggerDownload: true,
      });
      showToast(`Exported ${res.messageCount} message(s) to ${res.filename}.`);
    },
    [state.messages, showToast],
  );

  const runSieveRulesNow = useCallback(() => {
    setState((prev) => {
      const res = applySieveFilters(prev.messages, prev.sieveRules);
      return { ...prev, messages: res.messages };
    });
    showToast("Active Sieve rules executed.");
  }, [showToast]);

  const saveSieveRules = useCallback(
    (rules: SieveFilterRule[]) => {
      if (resolvedEffectivePolicy && !resolvedEffectivePolicy.sieve_enabled) {
        showToast("Sieve filters are disabled by administrator COS policy.");
        return;
      }
      setState((prev) => ({ ...prev, sieveRules: rules }));
      void saveSieveRulesViaApi("sparkmail-rules", rules).catch(
        () => undefined,
      );
      showToast("Sieve filter rules updated.");
    },
    [resolvedEffectivePolicy, showToast],
  );

  const addCustomFolder = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      const id =
        `custom:${clean.toLowerCase().replaceAll(/\s+/g, "-")}` as const;
      setState((prev) => ({
        ...prev,
        customFolders: prev.customFolders.some((f) => f.id === id)
          ? prev.customFolders
          : [...prev.customFolders, { id, name: clean }],
      }));
      if (isOnline) {
        void createMailFolderViaApi(clean).catch(() => undefined);
      }
      showToast(`Folder "${clean}" created.`);
    },
    [isOnline, showToast],
  );

  const addSmartFolder = useCallback(
    (folder: Omit<SmartFolder, "id">) => {
      setState((prev) => ({
        ...prev,
        smartFolders: [
          ...prev.smartFolders,
          { ...folder, id: `sf-${Date.now()}` },
        ],
      }));
      showToast(`Smart folder "${folder.name}" saved.`);
    },
    [showToast],
  );

  const deleteSmartFolder = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        smartFolders: prev.smartFolders.filter((sf) => sf.id !== id),
      }));
      showToast("Smart folder deleted.");
    },
    [showToast],
  );

  const addTemplate = useCallback(
    (tpl: {
      title: string;
      category: string;
      subject?: string;
      body: string;
    }) => {
      setState((prev) => ({
        ...prev,
        cannedResponses: [
          ...prev.cannedResponses,
          {
            id: `tpl-${Date.now()}`,
            ...tpl,
            kind: tpl.category.toLowerCase().includes("draf")
              ? "draft"
              : "reply",
            updatedAt: new Date().toISOString(),
          },
        ],
      }));
      showToast(`Template "${tpl.title}" saved.`);
    },
    [showToast],
  );

  const updateTemplate = useCallback(
    (id: string, patch: Partial<Omit<CannedResponse, "id">>) => {
      setState((prev) => ({
        ...prev,
        cannedResponses: prev.cannedResponses.map((t) =>
          t.id === id
            ? { ...t, ...patch, updatedAt: new Date().toISOString() }
            : t,
        ),
      }));
      showToast("Template updated.");
    },
    [showToast],
  );

  const deleteTemplate = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        cannedResponses: prev.cannedResponses.filter((t) => t.id !== id),
      }));
      showToast("Template removed.");
    },
    [showToast],
  );

  const addCalendarEvent = useCallback(
    (ev: Omit<CalendarEvent, "id">) => {
      const tempId = `evt-${Date.now()}`;
      const calId = ev.calendarId || state.calendars[0]?.id || "cal-work";
      setState((prev) => ({
        ...prev,
        events: [...prev.events, { ...ev, calendarId: calId, id: tempId }],
      }));
      if (isOnline) {
        void createCalendarEventViaApi({
          calendarId: calId,
          title: ev.title,
          date: ev.date,
          startTime: ev.startTime,
          endTime: ev.endTime,
          location: ev.location ?? "",
          recurrence: ev.recurrence,
        })
          .then((srv) => {
            if (!srv?.id) return;
            setState((prev) => ({
              ...prev,
              events: prev.events.map((item) =>
                item.id === tempId
                  ? {
                      ...item,
                      id: srv.id ?? item.id,
                      calendarId: srv.calendarId ?? item.calendarId,
                    }
                  : item,
              ),
            }));
          })
          .catch(() => undefined);
      }
      showToast(`Event "${ev.title}" created.`);
    },
    [isOnline, showToast, state.calendars],
  );

  const deleteCalendarEvent = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        events: prev.events.filter((e) => e.id !== id),
      }));
      if (isOnline) {
        void deleteCalendarEventViaApi(id).catch(() => undefined);
      }
      showToast("Event removed.");
    },
    [isOnline, showToast],
  );

  const toggleCalendarVisibility = useCallback((calId: string) => {
    setState((prev) => ({
      ...prev,
      calendars: prev.calendars.map((c) =>
        c.id === calId ? { ...c, visible: !c.visible } : c,
      ),
    }));
  }, []);

  const addContact = useCallback(
    (contact: Omit<Contact, "id">) => {
      const tempId = `cnt-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        contacts: [...prev.contacts, { ...contact, id: tempId }],
      }));
      if (isOnline) {
        void upsertContactViaApi(contact)
          .then((srvId) => {
            if (srvId && srvId !== tempId) {
              setState((prev) => ({
                ...prev,
                contacts: prev.contacts.map((c) =>
                  c.id === tempId ? { ...c, id: srvId } : c,
                ),
              }));
            }
          })
          .catch(() => undefined);
      }
      showToast(`Contact "${contact.name}" added.`);
    },
    [isOnline, showToast],
  );

  const updateContact = useCallback(
    (id: string, patch: Partial<Contact>) => {
      let updatedContact: Contact | null = null;
      setState((prev) => ({
        ...prev,
        contacts: prev.contacts.map((c) => {
          if (c.id !== id) return c;
          updatedContact = { ...c, ...patch };
          return updatedContact;
        }),
      }));
      if (isOnline && updatedContact && !id.startsWith("gal-")) {
        void upsertContactViaApi(updatedContact).catch(() => undefined);
      }
    },
    [isOnline],
  );

  const deleteContacts = useCallback(
    (ids: string[]) => {
      const removableIds = ids.filter((id) => !id.startsWith("gal-"));
      if (removableIds.length === 0) {
        showToast(
          "Corporate GAL directory contacts are managed by the administrator.",
        );
        return;
      }
      const idSet = new Set(removableIds);
      setState((prev) => ({
        ...prev,
        contacts: prev.contacts.filter((c) => !idSet.has(c.id)),
      }));
      if (isOnline) {
        for (const id of removableIds) {
          void deleteContactViaApi(id).catch(() => undefined);
        }
      }
      showToast(`Removed ${removableIds.length} contact(s).`);
    },
    [isOnline, showToast],
  );

  const importContacts = useCallback(
    (contactsToImport: Array<Omit<Contact, "id">>) => {
      const stamped = contactsToImport.map((c, idx) => ({
        ...c,
        id: `cnt-imp-${Date.now()}-${idx}`,
      }));
      setState((prev) => ({
        ...prev,
        contacts: [...stamped, ...prev.contacts],
      }));
      showToast(`Imported ${stamped.length} contact(s).`);
    },
    [showToast],
  );

  const toggleContactFavorite = useCallback(
    (id: string) => {
      let updatedContact: Contact | null = null;
      setState((prev) => ({
        ...prev,
        contacts: prev.contacts.map((c) => {
          if (c.id !== id) return c;
          updatedContact = { ...c, isFavorite: !c.isFavorite };
          return updatedContact;
        }),
      }));
      if (isOnline && updatedContact && !(updatedContact as Contact).isGal) {
        void upsertContactViaApi(updatedContact).catch(() => undefined);
      }
    },
    [isOnline],
  );

  const bulkAssignGroup = useCallback(
    (ids: string[], groupId: `group:${string}`) => {
      setState((prev) => ({
        ...prev,
        contacts: bulkAssignContactsToGroup(prev.contacts, ids, groupId),
      }));
      showToast(`Assigned ${ids.length} contact(s) to group.`);
    },
    [showToast],
  );

  const bulkRemoveGroup = useCallback(
    (ids: string[], groupId: string) => {
      setState((prev) => ({
        ...prev,
        contacts: bulkRemoveContactsFromCustomGroup(
          prev.contacts,
          ids,
          groupId,
        ),
      }));
      showToast(`Updated ${ids.length} contact(s).`);
    },
    [showToast],
  );

  const createCustomContactGroup = useCallback(
    (name: string, color: string) => {
      const clean = name.trim();
      if (!clean) return;
      const id =
        `group:${clean.toLowerCase().replaceAll(/\s+/g, "-")}` as const;
      setState((prev) => ({
        ...prev,
        customContactGroups: prev.customContactGroups.some((g) => g.id === id)
          ? prev.customContactGroups
          : [...prev.customContactGroups, { id, name: clean, color }],
      }));
      showToast(`Contact group "${clean}" created.`);
    },
    [showToast],
  );

  const addTask = useCallback(
    (task: Omit<TaskItem, "id">) => {
      const tempId = `tsk-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        tasks: [{ ...task, id: tempId }, ...prev.tasks],
      }));
      if (isOnline) {
        void upsertTaskViaApi(task)
          .then((srvId) => {
            if (srvId && srvId !== tempId) {
              setState((prev) => ({
                ...prev,
                tasks: prev.tasks.map((t) =>
                  t.id === tempId ? { ...t, id: srvId } : t,
                ),
              }));
            }
          })
          .catch(() => undefined);
      }
      showToast(`Task "${task.title}" added.`);
    },
    [isOnline, showToast],
  );

  const toggleTaskCompleted = useCallback(
    (id: string) => {
      let nextDone = false;
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== id) return t;
          nextDone = !t.completed;
          return { ...t, completed: nextDone };
        }),
      }));
      if (isOnline) {
        void toggleTaskCompletedViaApi(id, nextDone).catch(() => undefined);
      }
    },
    [isOnline],
  );

  const deleteTask = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== id),
      }));
      if (isOnline) {
        void deleteTaskOrNoteViaApi(id).catch(() => undefined);
      }
      showToast("Task deleted.");
    },
    [isOnline, showToast],
  );

  const addBriefcaseFile = useCallback(
    (file: Omit<BriefcaseFile, "id">, rawContent = "") => {
      const tempId = `file-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        briefcaseFiles: [{ ...file, id: tempId }, ...prev.briefcaseFiles],
      }));
      if (isOnline) {
        void uploadBriefcaseFileViaApi({
          path: file.name,
          contentType: "text/plain",
          content: rawContent || `Uploaded ${file.name}`,
        })
          .then((uploaded) => {
            if (!uploaded?.id) return;
            setState((prev) => ({
              ...prev,
              briefcaseFiles: prev.briefcaseFiles.map((f) =>
                f.id === tempId ? { ...f, id: uploaded.id } : f,
              ),
            }));
          })
          .catch(() => undefined);
      }
      showToast(`Uploaded "${file.name}".`);
    },
    [isOnline, showToast],
  );

  const deleteBriefcaseFile = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        briefcaseFiles: prev.briefcaseFiles.filter((f) => f.id !== id),
      }));
      if (isOnline) {
        void deleteBriefcaseFileViaApi(id).catch(() => undefined);
      }
      showToast("Briefcase file deleted.");
    },
    [isOnline, showToast],
  );

  const createBriefcaseShareLink = useCallback(
    async (id: string, filename: string) => {
      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "https://localhost";
      if (!isOnline) {
        const previewUrl = `${origin}/dav/briefcase/${encodeURIComponent(filename)}`;
        await navigator.clipboard?.writeText(previewUrl).catch(() => undefined);
        showToast(`Preview share link copied: ${previewUrl}`);
        return;
      }
      try {
        const res = await createBriefcaseShareLinkViaApi(id);
        const link = res?.share_token
          ? `${origin}/dav/briefcase/${encodeURIComponent(filename)}?token=${encodeURIComponent(res.share_token)}`
          : `${origin}/dav/briefcase/${encodeURIComponent(filename)}`;
        await navigator.clipboard?.writeText(link).catch(() => undefined);
        showToast(
          `Expiring WebDAV share link copied (${res?.expires_hours ?? 72}h TTL).`,
        );
      } catch {
        showToast("Unable to create share link for this file.");
      }
    },
    [isOnline, showToast],
  );

  const addNote = useCallback(
    (note: Omit<NoteItem, "id" | "updatedAt">) => {
      const tempId = `note-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        notes: [
          {
            ...note,
            id: tempId,
            updatedAt: new Date().toISOString(),
          },
          ...prev.notes,
        ],
      }));
      if (isOnline) {
        void upsertNoteViaApi(note)
          .then((srvId) => {
            if (srvId && srvId !== tempId) {
              setState((prev) => ({
                ...prev,
                notes: prev.notes.map((n) =>
                  n.id === tempId ? { ...n, id: srvId } : n,
                ),
              }));
            }
          })
          .catch(() => undefined);
      }
      showToast("Note created.");
    },
    [isOnline, showToast],
  );

  const updateNote = useCallback(
    (id: string, patch: Partial<NoteItem>) => {
      let updated: NoteItem | null = null;
      setState((prev) => ({
        ...prev,
        notes: prev.notes.map((n) => {
          if (n.id !== id) return n;
          updated = { ...n, ...patch, updatedAt: new Date().toISOString() };
          return updated;
        }),
      }));
      if (isOnline && updated) {
        void upsertNoteViaApi(updated).catch(() => undefined);
      }
    },
    [isOnline],
  );

  const deleteNote = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        notes: prev.notes.filter((n) => n.id !== id),
      }));
      if (isOnline) {
        void deleteTaskOrNoteViaApi(id).catch(() => undefined);
      }
      showToast("Note deleted.");
    },
    [isOnline, showToast],
  );

  const addAppPassword = useCallback(
    (
      item: Omit<AppPasswordItem, "id" | "createdAt" | "lastUsed"> & {
        id?: string;
      },
    ) => {
      const next: AppPasswordItem = {
        ...item,
        id: item.id ?? `ap-${Date.now()}`,
        createdAt: new Date().toLocaleDateString("id-ID"),
        lastUsed: "Never",
      };
      setState((prev) => ({
        ...prev,
        appPasswords: [next, ...prev.appPasswords],
      }));
      showToast(`App password "${item.label}" generated.`);
    },
    [showToast],
  );

  const revokeAppPassword = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        appPasswords: prev.appPasswords.filter((p) => p.id !== id),
      }));
      void revokeAppPasswordViaApi(id).catch(() => undefined);
      showToast("App password revoked.");
    },
    [showToast],
  );

  const revokeSession = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        activeSessions: prev.activeSessions.filter((s) => s.id !== id),
      }));
      void revokeOwnSessionViaApi(id).catch(() => undefined);
      showToast("Session disconnected.");
    },
    [showToast],
  );

  const hiddenSidebarTabs = useMemo(
    () => state.hiddenSidebarTabs ?? [],
    [state.hiddenSidebarTabs],
  );

  const persistPreferencesSnapshot = useCallback(
    (
      nextHidden: string[],
      extra?: {
        theme?: ThemePrefChoice;
        locale?: "en" | "id";
        signatureHtml?: string;
        preferences?: Partial<WebmailClientPreferences>;
      },
    ) => {
      void saveClientConfigViaApi({
        locale: extra?.locale,
        theme: extra?.theme,
        signature_html: extra?.signatureHtml,
        preferences: {
          hidden_sidebar_tabs: nextHidden,
          layout_mode: workspacePrefs.layoutMode,
          reading_pane: workspacePrefs.layoutMode,
          density: workspacePrefs.density,
          conversations_on: workspacePrefs.threadMode,
          ...extra?.preferences,
        },
      }).catch(() => undefined);
    },
    [
      workspacePrefs.density,
      workspacePrefs.layoutMode,
      workspacePrefs.threadMode,
    ],
  );

  const toggleSidebarTab = useCallback(
    (tabId: string) => {
      setState((prev) => {
        const current = prev.hiddenSidebarTabs ?? [];
        const nextHidden = current.includes(tabId)
          ? current.filter((t) => t !== tabId)
          : [...current, tabId];
        persistPreferencesSnapshot(nextHidden);
        return { ...prev, hiddenSidebarTabs: nextHidden };
      });
    },
    [persistPreferencesSnapshot],
  );

  const resetSidebarTabs = useCallback(() => {
    setState((prev) => ({ ...prev, hiddenSidebarTabs: [] }));
    persistPreferencesSnapshot([]);
    showToast("Sidebar navigation reset to administrator defaults.");
  }, [persistPreferencesSnapshot, showToast]);

  const savePreferencesToServer = useCallback(
    async (
      patch?: Partial<WebmailClientPreferences> & {
        theme?: ThemePrefChoice;
        locale?: "en" | "id";
        signatureHtml?: string;
      },
    ) => {
      if (patch?.theme === "light") onThemeChange?.(false);
      if (patch?.theme === "dark") onThemeChange?.(true);
      if (patch?.locale === "en" || patch?.locale === "id") {
        onLocaleChange?.(patch.locale);
      }
      setState((prev) => ({
        ...prev,
        syncSettings: {
          ...prev.syncSettings,
          theme:
            patch?.theme === "light" || patch?.theme === "dark"
              ? patch.theme
              : prev.syncSettings.theme,
          signatureText:
            patch?.signatureHtml ?? prev.syncSettings.signatureText,
        },
      }));
      await saveClientConfigViaApi({
        locale: patch?.locale,
        theme: patch?.theme,
        signature_html: patch?.signatureHtml,
        preferences: {
          hidden_sidebar_tabs: hiddenSidebarTabs,
          layout_mode: workspacePrefs.layoutMode,
          reading_pane: workspacePrefs.layoutMode,
          density: workspacePrefs.density,
          conversations_on: workspacePrefs.threadMode,
          ...patch,
        },
      }).catch(() => undefined);
    },
    [
      hiddenSidebarTabs,
      onLocaleChange,
      onThemeChange,
      workspacePrefs.density,
      workspacePrefs.layoutMode,
      workspacePrefs.threadMode,
    ],
  );

  const saveAutoresponderConfig = useCallback(
    async (cfg: {
      enabled: boolean;
      startDate: string;
      endDate: string;
      subject: string;
      onlyContacts: boolean;
      message: string;
    }) => {
      setState((prev) => ({
        ...prev,
        syncSettings: {
          ...prev.syncSettings,
          outOfOfficeEnabled: cfg.enabled,
          outOfOfficeStartDate: cfg.startDate,
          outOfOfficeEndDate: cfg.endDate,
          outOfOfficeSubject: cfg.subject,
          outOfOfficeOnlyContacts: cfg.onlyContacts,
          outOfOfficeMessage: cfg.message,
        },
      }));
      await saveAutoresponderViaApi({
        subject: cfg.subject,
        body_text: cfg.message,
        days_interval: 7,
        enabled: cfg.enabled,
      }).catch(() => undefined);
      showToast("Out-of-Office responder synchronized with server.");
    },
    [showToast],
  );

  const addIdentity = useCallback(
    async (ident: Omit<SenderIdentity, "id" | "isDefault">) => {
      const created = await createIdentityViaApi({
        display_name: ident.displayName,
        from_email: ident.email,
        reply_to: ident.replyTo,
        signature_html: ident.signature,
        is_default: false,
      }).catch(() => null);
      const nextIdent: SenderIdentity = created ?? {
        ...ident,
        id: `id-${Date.now()}`,
        isDefault: false,
      };
      setState((prev) => ({
        ...prev,
        identities: [...prev.identities, nextIdent],
      }));
      showToast("Sender identity saved.");
    },
    [showToast],
  );

  const deleteIdentity = useCallback(
    async (id: string) => {
      setState((prev) => ({
        ...prev,
        identities: prev.identities.filter((i) => i.id !== id),
      }));
      await deleteIdentityViaApi(id).catch(() => undefined);
      showToast("Sender identity removed.");
    },
    [showToast],
  );

  const releaseQuarantineItem = useCallback(
    async (qid: string, action: "release" | "delete") => {
      if (isOnline) {
        try {
          await mutateOwnQuarantineViaApi(qid, action);
        } catch {
          showToast("Failed to update quarantined message.");
          return;
        }
      }
      setQuarantineItems((prev) => prev.filter((q) => q.qid !== qid));
      if (action === "release" && isOnline) {
        const refreshed = await fetchMessagesViaApi(account?.email).catch(
          () => null,
        );
        if (refreshed) {
          setState((prev) => ({ ...prev, messages: refreshed }));
        }
      }
      showToast(
        action === "release"
          ? `Released ${qid} from Rspamd quarantine to Inbox.`
          : `Deleted quarantined message ${qid}.`,
      );
    },
    [account?.email, isOnline, showToast],
  );

  const triggerManualSync = useCallback(() => {
    setIsSyncing(true);
    const started = Date.now();
    void (async () => {
      try {
        const [remote, clientCfg, qItems] = await Promise.all([
          loadRemoteBootstrap(account?.email),
          fetchClientConfigViaApi(),
          fetchOwnQuarantineViaApi().catch(() => []),
        ]);
        const elapsed = Math.max(12, Date.now() - started);
        if (remote.live) {
          setQuarantineItems(
            qItems.length > 0 ? qItems : remote.quarantineItems,
          );
          if (clientCfg?.policy) setEffectivePolicy(clientCfg.policy);
          if (clientCfg?.server) setServerConfig(clientCfg.server);
          setState((prev) => {
            const pendingLocal = prev.messages.filter(
              (m) => m.syncStatus === "pending_offline",
            );
            const nextState: PersistedWebmailState = {
              ...prev,
              messages: [...remote.mappedMessages, ...pendingLocal],
              events: remote.mappedEvents,
              briefcaseFiles:
                remote.mappedBriefcaseFiles ?? prev.briefcaseFiles,
              contacts: remote.mappedContacts ?? prev.contacts,
              tasks: remote.mappedTasks ?? prev.tasks,
              notes: remote.mappedNotes ?? prev.notes,
              syncLogs: [
                {
                  id: `log-${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  protocol: "SparkMail JMAP / CalDAV / CardDAV / Rspamd",
                  status: "berhasil",
                  summary: `Synced ${remote.mappedMessages.length} msg(s), ${remote.mappedContacts?.length ?? prev.contacts.length} contact(s)/GAL`,
                  durationMs: elapsed,
                },
                ...prev.syncLogs,
              ],
            };
            return clientCfg
              ? mergeClientConfigIntoPersistedState(nextState, clientCfg)
              : nextState;
          });
          showToast("Synchronized with SparkMailServer cleanly.");
        } else {
          setState((prev) => ({
            ...prev,
            syncLogs: [
              {
                id: `log-${Date.now()}`,
                timestamp: new Date().toISOString(),
                protocol: "Preview Mode Cache",
                status: "berhasil",
                summary: "Preview workspace state refreshed",
                durationMs: elapsed,
              },
              ...prev.syncLogs,
            ],
          }));
          showToast("Workspace refreshed.");
        }
      } finally {
        setIsSyncing(false);
      }
    })();
  }, [account?.email, showToast]);

  const toggleShortcutEnabled = useCallback(() => {
    setShortcutConfig((prev) => {
      const next = { ...prev, enabled: !prev.enabled };
      saveShortcutConfig(next);
      return next;
    });
  }, []);

  const rebindShortcut = useCallback(
    (actionId: ShortcutActionId, rawKey: string): string | null => {
      let conflictErr: string | null = null;
      setShortcutConfig((prev) => {
        const res = rebindShortcutKey(prev, actionId, rawKey);
        conflictErr = res.error ?? null;
        if (!res.error) saveShortcutConfig(res.config);
        return res.config;
      });
      return conflictErr;
    },
    [],
  );

  const resetShortcuts = useCallback(() => {
    const def = createDefaultShortcutConfig();
    setShortcutConfig(def);
    saveShortcutConfig(def);
    showToast("Keyboard shortcuts reset to defaults.");
  }, [showToast]);

  const recordSearchHistory = useCallback(
    (query: string, resultCount: number) => {
      setSearchHistory((prev) => {
        const next = recordSearchHistoryEntry(prev, query, resultCount);
        saveSearchHistory(next);
        return next;
      });
    },
    [],
  );

  const removeSearchHistory = useCallback((id: string) => {
    setSearchHistory((prev) => {
      const next = removeSearchHistoryEntry(prev, id);
      saveSearchHistory(next);
      return next;
    });
  }, []);

  const clearSearchHistory = useCallback(() => {
    setSearchHistory([]);
    saveSearchHistory([]);
  }, []);

  const value: WebmailContextValue = useMemo(
    () => ({
      state,
      isOnline,
      isSyncing,
      effectivePolicy: resolvedEffectivePolicy,
      serverConfig,
      hiddenSidebarTabs,
      workspacePrefs,
      shortcutConfig,
      searchHistory,
      composeOpen,
      composePrefill,
      showToast,
      openCompose,
      closeCompose,
      updateWorkspacePrefs,
      setSyncSettings,
      updateState,
      toggleSidebarTab,
      resetSidebarTabs,
      savePreferencesToServer,
      saveAutoresponderConfig,
      addIdentity,
      deleteIdentity,
      toggleShortcutEnabled,
      rebindShortcut,
      resetShortcuts,
      recordSearchHistory,
      removeSearchHistory,
      clearSearchHistory,
      sendMessage,
      saveDraft,
      sendReply,
      moveMessagesToFolder,
      markMessagesRead,
      toggleMessageStar,
      toggleMessageFlag,
      toggleMessageTag,
      deleteForever,
      emptyTrash,
      confirmReadReceipt,
      importMessages,
      exportFolderArchive,
      runSieveRulesNow,
      saveSieveRules,
      addCustomFolder,
      addSmartFolder,
      deleteSmartFolder,
      addTemplate,
      updateTemplate,
      deleteTemplate,
      addCalendarEvent,
      deleteCalendarEvent,
      toggleCalendarVisibility,
      addContact,
      updateContact,
      deleteContacts,
      importContacts,
      toggleContactFavorite,
      bulkAssignGroup,
      bulkRemoveGroup,
      createCustomContactGroup,
      addTask,
      toggleTaskCompleted,
      deleteTask,
      addBriefcaseFile,
      deleteBriefcaseFile,
      createBriefcaseShareLink,
      quarantineItems,
      releaseQuarantineItem,
      addNote,
      updateNote,
      deleteNote,
      addAppPassword,
      revokeAppPassword,
      revokeSession,
      triggerManualSync,
    }),
    [
      state,
      isOnline,
      isSyncing,
      resolvedEffectivePolicy,
      serverConfig,
      hiddenSidebarTabs,
      workspacePrefs,
      shortcutConfig,
      searchHistory,
      composeOpen,
      composePrefill,
      showToast,
      openCompose,
      closeCompose,
      updateWorkspacePrefs,
      setSyncSettings,
      updateState,
      toggleSidebarTab,
      resetSidebarTabs,
      savePreferencesToServer,
      saveAutoresponderConfig,
      addIdentity,
      deleteIdentity,
      toggleShortcutEnabled,
      rebindShortcut,
      resetShortcuts,
      recordSearchHistory,
      removeSearchHistory,
      clearSearchHistory,
      sendMessage,
      saveDraft,
      sendReply,
      moveMessagesToFolder,
      markMessagesRead,
      toggleMessageStar,
      toggleMessageFlag,
      toggleMessageTag,
      deleteForever,
      emptyTrash,
      confirmReadReceipt,
      importMessages,
      exportFolderArchive,
      runSieveRulesNow,
      saveSieveRules,
      addCustomFolder,
      addSmartFolder,
      deleteSmartFolder,
      addTemplate,
      updateTemplate,
      deleteTemplate,
      addCalendarEvent,
      deleteCalendarEvent,
      toggleCalendarVisibility,
      addContact,
      updateContact,
      deleteContacts,
      importContacts,
      toggleContactFavorite,
      bulkAssignGroup,
      bulkRemoveGroup,
      createCustomContactGroup,
      addTask,
      toggleTaskCompleted,
      deleteTask,
      addBriefcaseFile,
      deleteBriefcaseFile,
      createBriefcaseShareLink,
      quarantineItems,
      releaseQuarantineItem,
      addNote,
      updateNote,
      deleteNote,
      addAppPassword,
      revokeAppPassword,
      revokeSession,
      triggerManualSync,
    ],
  );

  return (
    <WebmailContext.Provider value={value}>
      {children}

      <ComposeModal
        isOpen={composeOpen}
        prefill={composePrefill}
        identities={state.identities}
        cannedResponses={state.cannedResponses}
        defaultPgp={state.syncSettings.pgpSignByDefault}
        defaultSignature={state.syncSettings.signatureText}
        signatureEnabled={state.syncSettings.signatureEnabled}
        isOnline={isOnline}
        smimeEnabled={resolvedEffectivePolicy?.smime_enabled ?? true}
        maxRecipients={resolvedEffectivePolicy?.max_recipients_per_msg}
        maxMsgBytes={
          serverConfig?.effective_max_msg_bytes ??
          resolvedEffectivePolicy?.max_msg_bytes
        }
        blockedExtensions={resolvedEffectivePolicy?.blocked_extensions}
        onClose={closeCompose}
        onSaveTemplate={addTemplate}
        onUpdateTemplate={updateTemplate}
        onSend={sendMessage}
        onSaveDraft={saveDraft}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-60 max-w-sm bg-slate-900 dark:bg-slate-800 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center gap-2.5 text-xs font-medium"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="flex-1 min-w-0 truncate">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Close notification"
            className="p-0.5 text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </WebmailContext.Provider>
  );
}

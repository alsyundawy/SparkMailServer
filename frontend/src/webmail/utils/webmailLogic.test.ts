import { expect, test } from "vitest";

const TEST_SENDER_NADIA = "Nadia Kusuma";
const TEST_EMAIL_NADIA = "nadia@nusantara.co.id";
const TEST_USER_REIHAN = "Reihan Pratama";
const TEST_EMAIL_REIHAN = "reihan@nusantara.co.id";
const TEST_EMAIL_CLARA_CORP = "clara@nusantara.co.id";
const TEST_SUBJ_ZIMBRA = "Persetujuan Migrasi Zimbra Cluster";
const TEST_SENDER_BUDI = "Budi Santoso";
const TEST_EMAIL_BUDI = "budi@nusantara.co.id";
const TEST_TAG_PRIORITY = "tag-priority";
const TEST_TAG_PRODUCT = "tag-product";
const TEST_TAG_FINANCE = "tag-finance";
const TEST_CAL_WORK = "cal-work";
const TEST_ATT_PDF_MIME = "application/pdf";
const TEST_DATE_NOV27 = "2026-11-27";
const TEST_EV_DATE_DEC1 = "2026-12-01";
const TEST_DATE_DEC7 = "2026-12-07";
const TEST_STARRED_TOKEN = "is:starred";
const TEST_ACC_PRIMARY = "acc-primary";
const TEST_COMPANY_NUSANTARA = "Nusantara Tech";
const TEST_GROUP_ZIMBRA = "group:zimbra";

import {
  applyDropMessagesToFolder,
  applyDropMessagesToTag,
  applySieveFilters,
  buildEmlContent,
  buildMonthGrid,
  buildOutgoingMessage,
  buildVCardContent,
  buildWeekDates,
  bulkAssignContactsToGroup,
  bulkRemoveContactsFromCustomGroup,
  calculateStoragePercent,
  computeSpamDiagnostics,
  confirmMessageReadReceipt,
  evaluateSmartFolder,
  filterContacts,
  filterMessages,
  formatMailTimestamp,
  generateAppPasswordToken,
  getEventsForDate,
  getFolderCounts,
  getInitials,
  getOutOfOfficeStatus,
  getSmartFolderCounts,
  groupContactsByInitial,
  groupMessagesIntoThreads,
  isSafeEmailUrl,
  normalizeThreadSubject,
  parseVCardContacts,
  plainTextToSimpleHtml,
  resolveMessageAccount,
  sanitizeEmailAddressList,
  sanitizeEmailHtml,
  sortMessages,
  stripHtmlToPlainText,
  validateCalendarEvent,
  validateComposeDraft,
  validateContact,
  validateOutOfOfficeConfig,
  validateSyncConfig,
} from "./webmailLogic";
import { enqueueOfflineAction, flushOfflineQueue } from "./offlineStore";
import {
  applyAutocorrectToText,
  findAutocorrectSuggestions,
  getInlineCompletion,
} from "./writingAssistant";
import {
  DEFAULT_LIST_PANE_WIDTH,
  MAX_LIST_PANE_WIDTH,
  MIN_LIST_PANE_WIDTH,
  clampListPaneWidth,
  readStoredMailDensity,
  readStoredMailLayout,
  readStoredTheme,
  readStoredThreadMode,
  resolveMailLayoutMode,
  resolveThemePreference,
  toggleThemePreference,
  toggleThreePaneLayout,
  writeStoredMailDensity,
  writeStoredThreadMode,
} from "./workspacePrefs";
import {
  applyTemplateToDraft,
  filterEmailTemplates,
  getTemplateCategories,
  resolveTemplateKind,
  validateEmailTemplate,
} from "./templateLogic";
import { INITIAL_CANNED_RESPONSES, INITIAL_MESSAGES } from "../data/seedData";
import {
  parseAdvancedSearchQuery,
  toggleSearchOperatorToken,
} from "./advancedSearch";
import {
  createDefaultShortcutConfig,
  rebindShortcutKey,
  resolveShortcutAction,
} from "./shortcutManager";
import {
  classifyAttachmentPreviewKind,
  getAttachmentImageSrc,
  getAttachmentPdfPages,
  getAttachmentTextContent,
} from "./attachmentPreview";
import {
  formatSieveScheduleLabel,
  isSieveRuleActiveAt,
  validateSieveSchedule,
} from "./sieveSchedule";
import {
  recordSearchHistoryEntry,
  removeSearchHistoryEntry,
} from "./searchHistory";
import {
  buildMboxContent,
  exportFolderToMbox,
  filterMessagesByFolderForMbox,
  parseEmlContent,
  parseImportedEmailContent,
  parseMboxContent,
  SAMPLE_MBOX_IMPORT,
} from "./emailPortability";
import {
  buildCalendarParsePrompt,
  buildSmartReplyPrompt,
  normalizeParsedCalendarEvent,
  normalizeSmartReplyResponse,
} from "./aiMailAssist";
import type {
  CalendarEvent,
  Contact,
  MailAccount,
  MailMessage,
  OfflineQueuedAction,
  SieveFilterRule,
  SmartFolder,
} from "../types";

const sampleMessages: MailMessage[] = [
  {
    id: "m1",
    folder: "inbox",
    senderName: TEST_SENDER_NADIA,
    senderEmail: TEST_EMAIL_NADIA,
    recipients: [TEST_EMAIL_REIHAN],
    subject: TEST_SUBJ_ZIMBRA,
    snippet: "Mohon tinjau jadwal pemeliharaan server IMAP...",
    body: "Mohon tinjau jadwal pemeliharaan server IMAP akhir pekan ini.",
    timestamp: "2026-11-27T09:15:00+07:00",
    isRead: false,
    isStarred: true,
    tagIds: [TEST_TAG_PRIORITY],
    attachments: [
      {
        id: "a1",
        name: "Rencana_Migrasi.pdf",
        sizeLabel: "1.4 MB",
        mimeType: TEST_ATT_PDF_MIME,
      },
    ],
  },
  {
    id: "m2",
    folder: "inbox",
    senderName: TEST_SENDER_BUDI,
    senderEmail: TEST_EMAIL_BUDI,
    recipients: [TEST_EMAIL_REIHAN],
    subject: "Laporan Monitoring ActiveSync",
    snippet: "Sinkronisasi perangkat mobile berjalan stabil.",
    body: "Sinkronisasi perangkat mobile berjalan stabil.",
    timestamp: "2026-11-26T16:40:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TEST_TAG_PRODUCT],
    attachments: [],
  },
  {
    id: "m3",
    folder: "drafts",
    senderName: TEST_USER_REIHAN,
    senderEmail: TEST_EMAIL_REIHAN,
    recipients: [TEST_EMAIL_CLARA_CORP],
    subject: "Draf Anggaran Lisensi Q1",
    snippet: "Berikut rincian pembaruan lisensi Zimbra...",
    body: "Berikut rincian pembaruan lisensi Zimbra.",
    timestamp: "2026-11-25T11:00:00+07:00",
    isRead: true,
    isStarred: false,
    tagIds: [TEST_TAG_FINANCE],
    attachments: [],
  },
  {
    id: "m4",
    folder: "trash",
    senderName: "Promo Otomatis",
    senderEmail: "promo@external.test",
    recipients: [TEST_EMAIL_REIHAN],
    subject: "Penawaran Domain",
    snippet: "Diskon khusus domain...",
    body: "Diskon khusus domain.",
    timestamp: "2026-11-20T08:00:00+07:00",
    isRead: true,
    isStarred: true,
    tagIds: [TEST_TAG_PRIORITY],
    attachments: [],
  },
];

test("filterMessages filters by folder, unread, attachments, tag, and search query", () => {
  const inboxAll = filterMessages(sampleMessages, {
    folder: "inbox",
    tagId: null,
    filterMode: "all",
    searchQuery: "",
  });
  expect(inboxAll).toHaveLength(2);
  expect(inboxAll[0].id).toBe("m1");

  const inboxUnread = filterMessages(sampleMessages, {
    folder: "inbox",
    tagId: null,
    filterMode: "unread",
    searchQuery: "",
  });
  expect(inboxUnread).toHaveLength(1);
  expect(inboxUnread[0].id).toBe("m1");

  const inboxAttachments = filterMessages(sampleMessages, {
    folder: "inbox",
    tagId: null,
    filterMode: "attachments",
    searchQuery: "",
  });
  expect(inboxAttachments).toHaveLength(1);
  expect(inboxAttachments[0].id).toBe("m1");

  // Starred excludes trash items
  const starred = filterMessages(sampleMessages, {
    folder: "starred",
    tagId: null,
    filterMode: "all",
    searchQuery: "",
  });
  expect(starred).toHaveLength(1);
  expect(starred[0].id).toBe("m1");

  // Tag filter excludes trash items
  const byTag = filterMessages(sampleMessages, {
    folder: "inbox",
    tagId: TEST_TAG_PRIORITY,
    filterMode: "all",
    searchQuery: "",
  });
  expect(byTag).toHaveLength(1);
  expect(byTag[0].id).toBe("m1");

  const searchRes = filterMessages(sampleMessages, {
    folder: "inbox",
    tagId: null,
    filterMode: "all",
    searchQuery: "ActiveSync",
  });
  expect(searchRes).toHaveLength(1);
  expect(searchRes[0].id).toBe("m2");
});

test("getFolderCounts accurately counts unread inbox, starred, drafts, and trash", () => {
  const counts = getFolderCounts(sampleMessages);
  expect(counts.inbox).toBe(1);
  expect(counts.starred).toBe(1);
  expect(counts.drafts).toBe(1);
  expect(counts.trash).toBe(1);
});

test("validateComposeDraft catches empty fields and invalid email syntax", () => {
  const emptyRes = validateComposeDraft({ to: "", subject: "", body: "" });
  expect(emptyRes.valid).toBe(false);
  expect(emptyRes.errors.to).toBeTruthy();
  expect(emptyRes.errors.subject).toBeTruthy();
  expect(emptyRes.errors.body).toBeTruthy();

  const badEmail = validateComposeDraft({
    to: "nadia@nusantara.co.id, bukan-email",
    cc: "invalid-cc",
    subject: "Subjek Valid",
    body: "Isi pesan valid",
  });
  expect(badEmail.valid).toBe(false);
  expect(badEmail.errors.to).toBeTruthy();
  expect(badEmail.errors.cc).toBeTruthy();

  const sigOnly = validateComposeDraft({
    to: TEST_EMAIL_NADIA,
    subject: "Subjek",
    body: "\n\n--\nReihan Pratama",
  });
  expect(sigOnly.valid).toBe(false);
  expect(sigOnly.errors.body).toBeTruthy();

  const goodRes = validateComposeDraft({
    to: "nadia@nusantara.co.id, budi@nusantara.co.id",
    cc: TEST_EMAIL_CLARA_CORP,
    subject: "Rapat Koordinasi",
    body: "Halo tim, mari berkoordinasi siang ini.",
  });
  expect(goodRes.valid).toBe(true);
  expect(sanitizeEmailAddressList("a@b.co; c@d.co , ")).toEqual([
    "a@b.co",
    "c@d.co",
  ]);
});

test("validateCalendarEvent enforces title, valid dates, and endTime > startTime", () => {
  const invalidTime = validateCalendarEvent({
    title: "Sinkronisasi Sprint",
    date: TEST_DATE_NOV27,
    startTime: "14:00",
    endTime: "13:00",
  });
  expect(invalidTime.valid).toBe(false);
  expect(invalidTime.errors.endTime).toBeTruthy();

  const validEvent = validateCalendarEvent({
    title: "Sinkronisasi Sprint",
    date: TEST_DATE_NOV27,
    startTime: "10:00",
    endTime: "11:30",
  });
  expect(validEvent.valid).toBe(true);
});

test("buildMonthGrid generates 42 Monday-first cells and buildWeekDates returns 7 consecutive days", () => {
  const grid = buildMonthGrid(2026, 10); // November 2026
  expect(grid).toHaveLength(42);
  const novDays = grid.filter((c) => c.inCurrentMonth);
  expect(novDays).toHaveLength(30);
  expect(novDays[0].dateStr).toBe("2026-11-01");

  const week = buildWeekDates(TEST_DATE_NOV27); // Friday
  expect(week).toHaveLength(7);
  expect(week[0]).toBe("2026-11-23"); // Monday
  expect(week[6]).toBe("2026-11-29"); // Sunday

  const events: CalendarEvent[] = [
    {
      id: "e1",
      calendarId: TEST_CAL_WORK,
      title: "B",
      date: TEST_DATE_NOV27,
      startTime: "14:00",
      endTime: "15:00",
      attendees: [],
      reminderMinutes: 15,
    },
    {
      id: "e2",
      calendarId: TEST_CAL_WORK,
      title: "A",
      date: TEST_DATE_NOV27,
      startTime: "09:00",
      endTime: "10:00",
      attendees: [],
      reminderMinutes: 15,
    },
    {
      id: "e3",
      calendarId: "cal-hidden",
      title: "Hidden",
      date: TEST_DATE_NOV27,
      startTime: "08:00",
      endTime: "09:00",
      attendees: [],
      reminderMinutes: 15,
    },
  ];
  const dayEvents = getEventsForDate(
    events,
    new Set([TEST_CAL_WORK]),
    TEST_DATE_NOV27,
  );
  expect(dayEvents).toHaveLength(2);
  expect(dayEvents[0].title).toBe("A");
});

test("contact filtering, A-Z grouping, and validation work accurately", () => {
  const contacts: Contact[] = [
    {
      id: "c1",
      name: TEST_SENDER_NADIA,
      email: TEST_EMAIL_NADIA,
      phone: "+62 812 1111 2222",
      company: TEST_COMPANY_NUSANTARA,
      role: "VP Engineering",
      group: "colleagues",
      isFavorite: true,
    },
    {
      id: "c2",
      name: TEST_SENDER_BUDI,
      email: TEST_EMAIL_BUDI,
      phone: "+62 813 3333 4444",
      company: TEST_COMPANY_NUSANTARA,
      role: "Infra Lead",
      group: "colleagues",
      isFavorite: false,
    },
  ];

  const favs = filterContacts(contacts, "favorites", "");
  expect(favs).toHaveLength(1);
  expect(favs[0].id).toBe("c1");

  const grouped = groupContactsByInitial(filterContacts(contacts, "all", ""));
  expect(grouped.map((g) => g.letter)).toEqual(["B", "N"]);

  expect(validateContact({ name: "A", email: "bad", phone: "123" }).valid).toBe(
    false,
  );
  expect(
    validateContact({
      name: "Clara Wijaya",
      email: TEST_EMAIL_CLARA_CORP,
      phone: "+628123456789",
    }).valid,
  ).toBe(true);
});

test("validateSyncConfig, calculateStoragePercent, getInitials, and formatMailTimestamp behave predictably", () => {
  expect(
    validateSyncConfig({ serverHost: "bad", imapPort: 0, smtpPort: 70000 })
      .valid,
  ).toBe(false);
  expect(
    validateSyncConfig({
      serverHost: "mail.nusantara.co.id",
      imapPort: 993,
      smtpPort: 587,
    }).valid,
  ).toBe(true);

  expect(calculateStoragePercent(4200, 15000)).toBe(28);
  expect(calculateStoragePercent(20000, 15000)).toBe(100);
  expect(getInitials(TEST_USER_REIHAN)).toBe("RP");

  const sameDay = formatMailTimestamp(
    "2026-11-27T09:30:00",
    new Date("2026-11-27T17:00:00"),
  );
  expect(sameDay).toMatch(/09[.:]30/);
});

test("applySieveFilters executes matching Inbox rules and ignores disabled rules", () => {
  const rules: SieveFilterRule[] = [
    {
      id: "r1",
      name: "Tag ActiveSync",
      enabled: true,
      field: "subject",
      contains: "ActiveSync",
      actionType: "apply_tag",
      actionValue: TEST_TAG_FINANCE,
    },
    {
      id: "r2",
      name: "Disabled Archive",
      enabled: false,
      field: "sender",
      contains: "nadia",
      actionType: "move_folder",
      actionValue: "archive",
    },
  ];
  const { messages, affectedCount } = applySieveFilters(sampleMessages, rules);
  expect(affectedCount).toBe(1);
  const m2 = messages.find((m) => m.id === "m2")!;
  expect(m2.tagIds.includes(TEST_TAG_FINANCE)).toBeTruthy();
  const m1 = messages.find((m) => m.id === "m1")!;
  expect(m1.folder).toBe("inbox");
});

test("sortMessages, buildEmlContent, and buildVCardContent produce standard outputs", () => {
  const bySender = sortMessages(sampleMessages.slice(0, 2), "sender");
  expect(bySender[0].senderName).toBe(TEST_SENDER_BUDI);

  const eml = buildEmlContent(sampleMessages[0]);
  expect(eml).toMatch(/MIME-Version: 1\.0/);
  expect(eml).toMatch(/From: "Nadia Kusuma" <nadia@nusantara\.co\.id>/);
  expect(eml).toMatch(/Authentication-Results:.*dkim=pass/);

  const vcf = buildVCardContent([
    {
      id: "c1",
      name: TEST_SENDER_NADIA,
      email: TEST_EMAIL_NADIA,
      phone: "+62 812 1111 2222",
      company: TEST_COMPANY_NUSANTARA,
      role: "VP Engineering",
      group: "colleagues",
      isFavorite: true,
    },
  ]);
  expect(vcf).toMatch(/BEGIN:VCARD/);
  expect(vcf).toMatch(/FN:Nadia Kusuma/);
  expect(vcf).toMatch(/END:VCARD/);
});

test("filterMessages supports real-time search across subject, sender, and body scopes", () => {
  const withReplies: MailMessage[] = [
    {
      ...sampleMessages[0],
      replies: [
        {
          id: "rep-1",
          senderName: TEST_SENDER_BUDI,
          senderEmail: TEST_EMAIL_BUDI,
          timestamp: "2026-11-27T10:00:00+07:00",
          body: "Konfirmasi token enkripsi unik XYZZY99.",
        },
      ],
    },
    sampleMessages[1],
  ];

  // Match subject scope
  const bySubject = filterMessages(withReplies, {
    folder: "inbox",
    tagId: null,
    filterMode: "all",
    searchQuery: "ActiveSync",
    searchScope: "subject",
  });
  expect(bySubject).toHaveLength(1);
  expect(bySubject[0].id).toBe("m2");

  // Sender query should not match when restricted to subject
  const senderInSubject = filterMessages(withReplies, {
    folder: "inbox",
    tagId: null,
    filterMode: "all",
    searchQuery: "Nadia",
    searchScope: "subject",
  });
  expect(senderInSubject).toHaveLength(0);

  // Match sender scope
  const bySender = filterMessages(withReplies, {
    folder: "inbox",
    tagId: null,
    filterMode: "all",
    searchQuery: "nadia@nusantara",
    searchScope: "sender",
  });
  expect(bySender).toHaveLength(1);
  expect(bySender[0].id).toBe("m1");

  // Match body scope including replies content
  const byBody = filterMessages(withReplies, {
    folder: "inbox",
    tagId: null,
    filterMode: "all",
    searchQuery: "XYZZY99",
    searchScope: "body",
  });
  expect(byBody).toHaveLength(1);
  expect(byBody[0].id).toBe("m1");
});

test("buildOutgoingMessage processes read receipt flag and emits MDN RFC-822 header", () => {
  const withMdn = buildOutgoingMessage({
    id: "msg-out-1",
    senderName: TEST_USER_REIHAN,
    senderEmail: TEST_EMAIL_REIHAN,
    to: [TEST_EMAIL_NADIA],
    cc: [],
    bcc: [],
    subject: "Konfirmasi Kontrak",
    body: "Mohon konfirmasi penerimaan berkas ini.",
    attachments: [],
    priority: "high",
    readReceiptRequested: true,
    signedPgp: true,
    timestamp: "2026-11-27T11:00:00Z",
  });

  expect(withMdn.folder).toBe("sent");
  expect(withMdn.readReceiptRequested).toBe(true);
  const emlWithMdn = buildEmlContent(withMdn);
  expect(emlWithMdn).toMatch(
    /Disposition-Notification-To: <reihan@nusantara\.co\.id>/,
  );

  const withoutMdn = buildOutgoingMessage({
    id: "msg-out-2",
    senderName: TEST_USER_REIHAN,
    senderEmail: TEST_EMAIL_REIHAN,
    to: [TEST_EMAIL_BUDI],
    cc: [],
    bcc: [],
    subject: "Info Singkat",
    body: "Terima kasih atas laporannya.",
    attachments: [],
    priority: "normal",
    readReceiptRequested: false,
    signedPgp: false,
    timestamp: "2026-11-27T11:05:00Z",
  });

  expect(withoutMdn.readReceiptRequested).toBe(false);
  const emlWithoutMdn = buildEmlContent(withoutMdn);
  expect(emlWithoutMdn).not.toMatch(/Disposition-Notification-To:/);
});

test("evaluateSmartFolder and getSmartFolderCounts filter virtual folders accurately", () => {
  const smartFolders: SmartFolder[] = [
    {
      id: "sf-1",
      name: "Belum Dibaca + Prioritas",
      color: "#2563EB",
      criteria: { onlyUnread: true, tagId: TEST_TAG_PRIORITY },
    },
    {
      id: "sf-2",
      name: "Ada Lampiran",
      color: "#059669",
      criteria: { onlyWithAttachments: true },
    },
    {
      id: "sf-3",
      name: "Dari Budi",
      color: "#D97706",
      criteria: { senderContains: "budi" },
    },
  ];

  const counts = getSmartFolderCounts(sampleMessages, smartFolders);
  expect(counts["sf-1"]).toBe(1);
  expect(counts["sf-2"]).toBe(1);
  expect(counts["sf-3"]).toBe(1);

  // Trash item m4 has tag-priority and isStarred=true, must be excluded from Smart Folders
  const sfStarred: SmartFolder = {
    id: "sf-star",
    name: "Berbintang Aktif",
    color: "#DC2626",
    criteria: { onlyStarred: true },
  };
  const starredMatches = evaluateSmartFolder(sampleMessages, sfStarred);
  expect(starredMatches).toHaveLength(1);
  expect(starredMatches[0].id).toBe("m1");
});

test("applyDropMessagesToFolder, applyDropMessagesToTag, computeSpamDiagnostics, and generateAppPasswordToken work cleanly", () => {
  const movedToTrash = applyDropMessagesToFolder(
    sampleMessages,
    ["m1", "m2"],
    "trash",
  );
  expect(movedToTrash.movedCount).toBe(2);
  expect(movedToTrash.messages.find((m) => m.id === "m1")?.folder).toBe(
    "trash",
  );
  expect(movedToTrash.messages.find((m) => m.id === "m2")?.folder).toBe(
    "trash",
  );

  const starredDrop = applyDropMessagesToFolder(
    sampleMessages,
    ["m2"],
    "starred",
  );
  expect(starredDrop.movedCount).toBe(1);
  expect(starredDrop.messages.find((m) => m.id === "m2")?.isStarred).toBe(true);

  const taggedDrop = applyDropMessagesToTag(
    sampleMessages,
    ["m2"],
    TEST_TAG_FINANCE,
  );
  expect(taggedDrop.taggedCount).toBe(1);
  expect(
    taggedDrop.messages
      .find((m) => m.id === "m2")
      ?.tagIds.includes(TEST_TAG_FINANCE),
  ).toBeTruthy();

  const cleanDiag = computeSpamDiagnostics(sampleMessages[0]);
  expect(cleanDiag.dkim).toBe("PASS");
  expect(cleanDiag.spf).toBe("PASS");

  const token = generateAppPasswordToken(123456);
  expect(token).toMatch(/^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/);
});

test("normalizeThreadSubject and groupMessagesIntoThreads group matching subjects into collapsible threads", () => {
  expect(normalizeThreadSubject("Re: Fwd: Re: Migrasi Zimbra 10")).toBe(
    "Migrasi Zimbra 10",
  );
  expect(normalizeThreadSubject("Balas:   Anggaran Q1  ")).toBe("Anggaran Q1");

  const threadedInput: MailMessage[] = [
    sampleMessages[0],
    {
      ...sampleMessages[0],
      id: "m1-reply",
      senderName: TEST_SENDER_BUDI,
      senderEmail: TEST_EMAIL_BUDI,
      subject: "Re: Persetujuan Migrasi Zimbra Cluster",
      timestamp: "2026-11-27T11:30:00+07:00",
      isRead: true,
      isStarred: false,
      attachments: [],
    },
    sampleMessages[1],
  ];

  const groups = groupMessagesIntoThreads(threadedInput);
  expect(groups).toHaveLength(2);
  expect(groups[0].subject).toBe(TEST_SUBJ_ZIMBRA);
  expect(groups[0].totalCount).toBe(2);
  expect(groups[0].latestMessage.id).toBe("m1-reply");
  expect(groups[0].hasUnread).toBe(true);
  expect(groups[0].hasStarred).toBe(true);
  expect(groups[0].hasAttachments).toBe(true);
  expect(groups[0].participants).toEqual([TEST_SENDER_BUDI, TEST_SENDER_NADIA]);
  expect(groups[1].totalCount).toBe(1);
});

test("validateOutOfOfficeConfig and getOutOfOfficeStatus enforce date ranges and compute status accurately", () => {
  expect(
    validateOutOfOfficeConfig({
      enabled: false,
      startDate: "",
      endDate: "",
      message: "",
    }).valid,
  ).toBe(true);

  const invalidRange = validateOutOfOfficeConfig({
    enabled: true,
    startDate: "2026-12-10",
    endDate: "2026-12-05",
    message: "Sedang cuti tahunan.",
  });
  expect(invalidRange.valid).toBe(false);
  expect(invalidRange.errors.endDate).toBeTruthy();

  const emptyMsg = validateOutOfOfficeConfig({
    enabled: true,
    startDate: TEST_EV_DATE_DEC1,
    endDate: "2026-12-05",
    message: "   ",
  });
  expect(emptyMsg.valid).toBe(false);
  expect(emptyMsg.errors.message).toBeTruthy();

  const validOoo = validateOutOfOfficeConfig({
    enabled: true,
    startDate: TEST_EV_DATE_DEC1,
    endDate: TEST_DATE_DEC7,
    message: "Saya sedang cuti hingga 7 Desember.",
  });
  expect(validOoo.valid).toBe(true);

  expect(
    getOutOfOfficeStatus(
      {
        outOfOfficeEnabled: false,
        outOfOfficeStartDate: TEST_EV_DATE_DEC1,
        outOfOfficeEndDate: TEST_DATE_DEC7,
      },
      "2026-12-03",
    ),
  ).toBe("nonaktif");
  expect(
    getOutOfOfficeStatus(
      {
        outOfOfficeEnabled: true,
        outOfOfficeStartDate: TEST_EV_DATE_DEC1,
        outOfOfficeEndDate: TEST_DATE_DEC7,
      },
      TEST_DATE_NOV27,
    ),
  ).toBe("terjadwal");
  expect(
    getOutOfOfficeStatus(
      {
        outOfOfficeEnabled: true,
        outOfOfficeStartDate: TEST_EV_DATE_DEC1,
        outOfOfficeEndDate: TEST_DATE_DEC7,
      },
      "2026-12-03",
    ),
  ).toBe("aktif");
  expect(
    getOutOfOfficeStatus(
      {
        outOfOfficeEnabled: true,
        outOfOfficeStartDate: TEST_EV_DATE_DEC1,
        outOfOfficeEndDate: TEST_DATE_DEC7,
      },
      "2026-12-09",
    ),
  ).toBe("berakhir");
});

test("sanitizeEmailHtml blocks XSS vectors while preserving safe rich HTML formatting", () => {
  expect(isSafeEmailUrl("https://nusantara-mail.co.id/docs")).toBe(true);
  expect(isSafeEmailUrl("mailto:nadia@nusantara-mail.co.id")).toBe(true);
  expect(isSafeEmailUrl("javascript:alert(1)")).toBe(false);
  expect(isSafeEmailUrl("data:text/html,<script>alert(1)</script>")).toBe(
    false,
  );

  const malicious = `<p onclick="alert(1)">Halo <strong>Tim</strong></p><script>alert("xss")</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">Bahaya</a><a href="https://example.com/guide">Panduan</a>`;
  const safe = sanitizeEmailHtml(malicious);

  expect(safe).not.toMatch(/<script/i);
  expect(safe).not.toMatch(/onclick/i);
  expect(safe).not.toMatch(/onerror/i);
  expect(safe).not.toMatch(/javascript:/i);
  expect(safe).toMatch(/<strong>Tim<\/strong>/);
  expect(safe).toMatch(/href="https:\/\/example\.com\/guide"/);
  expect(safe).toMatch(/rel="noopener noreferrer"/);

  expect(
    stripHtmlToPlainText("<p>Baris 1</p><p><strong>Baris 2</strong></p>"),
  ).toBe("Baris 1\nBaris 2");
  expect(plainTextToSimpleHtml("Halo <Tim>\nBaris 2")).toBe(
    "<p>Halo &lt;Tim&gt;<br />Baris 2</p>",
  );

  const emptyHtmlDraft = validateComposeDraft({
    to: TEST_EMAIL_NADIA,
    subject: "Tes HTML",
    body: "<p><br /></p>",
  });
  expect(emptyHtmlDraft.valid).toBe(false);
  expect(emptyHtmlDraft.errors.body).toBeTruthy();
});

test("enqueueOfflineAction deduplicates idempotent mutations and flushOfflineQueue syncs pending emails and replies", () => {
  let queue: OfflineQueuedAction[] = [];
  queue = enqueueOfflineAction(queue, {
    id: "q1",
    type: "mark_read",
    targetId: "m1",
    summary: "Mark read 1",
    createdAt: "2026-11-27T12:00:00Z",
  });
  queue = enqueueOfflineAction(queue, {
    id: "q2",
    type: "mark_read",
    targetId: "m1",
    summary: "Mark read 2",
    createdAt: "2026-11-27T12:01:00Z",
  });
  queue = enqueueOfflineAction(queue, {
    id: "q3",
    type: "send_message",
    targetId: "m-offline-1",
    summary: "Kirim surat offline",
    createdAt: "2026-11-27T12:02:00Z",
  });

  // Repeated mark_read for same message id is collapsed into 1 entry
  expect(queue).toHaveLength(2);
  expect(queue[0].id).toBe("q2");
  expect(queue[1].id).toBe("q3");

  const offlineMessages: MailMessage[] = [
    {
      ...sampleMessages[0],
      syncStatus: "pending_offline",
      replies: [
        {
          id: "rep-off-1",
          senderName: TEST_USER_REIHAN,
          senderEmail: TEST_EMAIL_REIHAN,
          timestamp: "2026-11-27T12:03:00Z",
          body: "Balasan offline",
          syncStatus: "pending_offline",
        },
      ],
    },
    sampleMessages[1],
  ];

  const flushed = flushOfflineQueue(offlineMessages, queue);
  expect(flushed.syncedCount).toBe(2);
  expect(flushed.remainingQueue).toHaveLength(0);
  expect(flushed.messages[0].syncStatus).toBe("synced");
  expect(flushed.messages[0].replies?.[0].syncStatus).toBe("synced");
});

test("applyAutocorrectToText, findAutocorrectSuggestions, and getInlineCompletion support bilingual compose and reply drafting", () => {
  const corrected = applyAutocorrectToText(
    "Terimkasih atas komfirmasi dokumn ini. silahkan tinjau teh report.",
  );
  expect(corrected.text).toBe(
    "Terima kasih atas konfirmasi dokumen ini. Silakan tinjau the report.",
  );
  expect(corrected.corrections).toHaveLength(5);

  const suggestions = findAutocorrectSuggestions(
    "Mohon kirim atachment dan jadawl rapat",
  );
  expect(suggestions.map((s) => s.to)).toEqual(["attachment", "jadwal"]);

  // Compose mode predictive completion
  const composePred = getInlineCompletion("Mohon konfirmasi", "compose");
  expect(composePred).toBeTruthy();
  if (!composePred) throw new Error("Expected composePred");
  expect(composePred.fullPhrase).toBe(
    "Mohon konfirmasi ketersediaan jadwal Anda.",
  );
  expect(composePred.suffix).toBe(" ketersediaan jadwal Anda.");

  // Reply mode predictive completion prioritizes reply phrases
  const replyPred = getInlineCompletion("Baik, siap", "reply");
  expect(replyPred).toBeTruthy();
  if (!replyPred) throw new Error("Expected replyPred");
  expect(replyPred.fullPhrase).toBe("Baik, siap dilaksanakan sesuai jadwal.");

  // Ignores signature block after --\n
  const withSig = getInlineCompletion(
    "Terima kasih atas inf\n\n--\nReihan Pratama",
    "compose",
  );
  expect(withSig).toBeTruthy();
  if (!withSig) throw new Error("Expected withSig");
  expect(withSig.fullPhrase).toBe("Terima kasih atas informasinya.");

  // Too short prefix returns null
  expect(getInlineCompletion("Mo", "compose")).toBeNull();
});

test("workspacePrefs resolves theme persistence, 3-pane layout switching, and clamped split pane width", () => {
  expect(resolveThemePreference("dark", "light")).toBe("dark");
  expect(resolveThemePreference("light", "dark")).toBe("light");
  expect(resolveThemePreference("invalid", "dark")).toBe("dark");
  expect(resolveThemePreference(null, "light")).toBe("light");

  expect(toggleThemePreference("light")).toBe("dark");
  expect(toggleThemePreference("dark")).toBe("light");

  expect(resolveMailLayoutMode("right")).toBe("right");
  expect(resolveMailLayoutMode("bottom")).toBe("bottom");
  expect(resolveMailLayoutMode("list")).toBe("list");
  expect(resolveMailLayoutMode("unknown")).toBe("right");
  expect(resolveMailLayoutMode(null)).toBe("right");

  expect(toggleThreePaneLayout("right")).toBe("list");
  expect(toggleThreePaneLayout("list")).toBe("right");
  expect(toggleThreePaneLayout("bottom")).toBe("right");

  expect(clampListPaneWidth(120)).toBe(MIN_LIST_PANE_WIDTH);
  expect(clampListPaneWidth(900)).toBe(MAX_LIST_PANE_WIDTH);
  expect(clampListPaneWidth(415.6)).toBe(416);
  expect(clampListPaneWidth(Number.NaN)).toBe(DEFAULT_LIST_PANE_WIDTH);
});

test("templateLogic validates snippets, filters by query/category, and applies templates preserving signatures", () => {
  const invalid = validateEmailTemplate({ title: "A", body: "ok" });
  expect(invalid.valid).toBe(false);
  expect(invalid.errors.title).toBeTruthy();
  expect(invalid.errors.body).toBeTruthy();

  const valid = validateEmailTemplate({
    title: "Follow-up Penawaran",
    body: "Halo, mohon konfirmasi status penawaran Q1.",
  });
  expect(valid.valid).toBe(true);

  const templates = [
    {
      id: "t1",
      title: "Konfirmasi Invoice",
      category: "Keuangan",
      subject: "Konfirmasi Pembayaran Invoice",
      body: "Pembayaran Anda telah kami verifikasi.",
    },
    {
      id: "t2",
      title: "Jadwal Demo",
      category: "Kalender",
      subject: "Undangan Demo Produk",
      body: "Berikut tautan rapat untuk sesi demo.",
    },
  ];

  expect(getTemplateCategories(templates)).toEqual(["Kalender", "Keuangan"]);
  expect(filterEmailTemplates(templates, "invoice")).toHaveLength(1);
  expect(filterEmailTemplates(templates, "", "Kalender")).toHaveLength(1);

  // Applying template when subject is empty fills subject and preserves signature
  const applied = applyTemplateToDraft({
    currentSubject: "",
    currentBody: "\n\n--\nReihan Pratama",
    template: templates[0],
  });
  expect(applied.subject).toBe("Konfirmasi Pembayaran Invoice");
  expect(applied.body).toBe(
    "Pembayaran Anda telah kami verifikasi.\n\n--\nReihan Pratama",
  );

  // Applying template when subject already exists preserves existing subject and appends body
  const appended = applyTemplateToDraft({
    currentSubject: "Subjek Kustom",
    currentBody: "Halo tim,\n\n--\nReihan Pratama",
    template: templates[1],
  });
  expect(appended.subject).toBe("Subjek Kustom");
  expect(appended.body).toBe(
    "Halo tim,\n\nBerikut tautan rapat untuk sesi demo.\n\n--\nReihan Pratama",
  );
});

test("advancedSearch parses from:, has:attachment, date:range, is:starred operators and filters messages accurately", () => {
  const parsed = parseAdvancedSearchQuery(
    "from:nadia has:attachment date:2026-11-26..2026-11-27 is:starred migrasi",
  );
  expect(parsed.fromTerms).toEqual(["nadia"]);
  expect(parsed.hasAttachment).toBe(true);
  expect(parsed.isStarred).toBe(true);
  expect(parsed.dateFrom).toBe("2026-11-26");
  expect(parsed.dateTo).toBe(TEST_DATE_NOV27);
  expect(parsed.freeText).toBe("migrasi");
  expect(parsed.hasOperators).toBe(true);

  // Filter sampleMessages using structured operators
  const byFromAndAttachment = filterMessages(sampleMessages, {
    folder: "inbox",
    tagId: null,
    filterMode: "all",
    searchQuery: "from:nadia has:attachment",
  });
  expect(byFromAndAttachment).toHaveLength(1);
  expect(byFromAndAttachment[0].id).toBe("m1");

  const byDateRange = filterMessages(sampleMessages, {
    folder: "inbox",
    tagId: null,
    filterMode: "all",
    searchQuery: "date:2026-11-26..2026-11-26",
  });
  expect(byDateRange).toHaveLength(1);
  expect(byDateRange[0].id).toBe("m2");

  const byStarred = filterMessages(sampleMessages, {
    folder: "inbox",
    tagId: null,
    filterMode: "all",
    searchQuery: TEST_STARRED_TOKEN,
  });
  expect(byStarred).toHaveLength(1);
  expect(byStarred[0].id).toBe("m1");

  // Toggle helper adds and removes tokens cleanly
  const added = toggleSearchOperatorToken("migrasi", TEST_STARRED_TOKEN);
  expect(added).toBe("migrasi is:starred");
  const removed = toggleSearchOperatorToken(added, TEST_STARRED_TOKEN);
  expect(removed).toBe("migrasi");
});

test("shortcutManager maps c/r/d/j/k defaults, rebinds safely, and prevents conflicts", () => {
  const defaults = createDefaultShortcutConfig();
  expect(resolveShortcutAction("c", defaults)).toBe("compose");
  expect(resolveShortcutAction("R", defaults)).toBe("reply");
  expect(resolveShortcutAction("d", defaults)).toBe("delete");
  expect(resolveShortcutAction("j", defaults)).toBe("nextMessage");
  expect(resolveShortcutAction("k", defaults)).toBe("prevMessage");

  // Rebind delete to 'x'
  const rebound = rebindShortcutKey(defaults, "delete", "x");
  expect(rebound.error).toBeUndefined();
  expect(resolveShortcutAction("x", rebound.config)).toBe("delete");
  expect(resolveShortcutAction("d", rebound.config)).toBeNull();

  // Conflict rejection when rebinding compose to already-used 'r'
  const conflict = rebindShortcutKey(rebound.config, "compose", "r");
  expect(conflict.error).toBeTruthy();
  expect(conflict.config.bindings.compose).toBe("c");

  // Master disable blocks all shortcut resolution
  expect(
    resolveShortcutAction("c", { ...defaults, enabled: false }),
  ).toBeNull();
});

test("attachmentPreview classifies PDF, image, text, and unsupported files cleanly", () => {
  const pdfAtt = {
    id: "p1",
    name: "Laporan.pdf",
    sizeLabel: "1 MB",
    mimeType: TEST_ATT_PDF_MIME,
  };
  const imgAtt = {
    id: "i1",
    name: "Diagram.png",
    sizeLabel: "200 KB",
    mimeType: "image/png",
  };
  const txtAtt = {
    id: "t1",
    name: "server.log",
    sizeLabel: "12 KB",
    mimeType: "text/plain",
    previewText: "LINE 1\nLINE 2",
  };
  const binAtt = {
    id: "b1",
    name: "data.xlsx",
    sizeLabel: "500 KB",
    mimeType: "application/vnd.ms-excel",
  };

  expect(classifyAttachmentPreviewKind(pdfAtt)).toBe("pdf");
  expect(classifyAttachmentPreviewKind(imgAtt)).toBe("image");
  expect(classifyAttachmentPreviewKind(txtAtt)).toBe("text");
  expect(classifyAttachmentPreviewKind(binAtt)).toBe("unsupported");

  expect(getAttachmentPdfPages(pdfAtt, "Uji PDF")).toHaveLength(2);
  expect(
    getAttachmentImageSrc(imgAtt).startsWith("data:image/svg+xml"),
  ).toBeTruthy();
  expect(getAttachmentTextContent(txtAtt, "Uji Teks")).toBe("LINE 1\nLINE 2");
});

test("sieveSchedule evaluates working-hours, overnight/inverted, and vacation date ranges inside applySieveFilters", () => {
  const workRule: SieveFilterRule = {
    id: "sr-work",
    name: "Filter Jam Kerja",
    enabled: true,
    field: "subject",
    contains: "Zimbra",
    actionType: "apply_tag",
    actionValue: TEST_TAG_FINANCE,
    schedule: {
      enabled: true,
      mode: "time_of_day",
      startTime: "08:00",
      endTime: "17:00",
      daysOfWeek: [1, 2, 3, 4, 5],
    },
  };

  // Friday 2026-11-27 at 10:30 local -> inside working hours
  const insideWork = new Date(2026, 10, 27, 10, 30, 0);
  // Friday 2026-11-27 at 21:00 local -> outside working hours
  const outsideWork = new Date(2026, 10, 27, 21, 0, 0);

  expect(isSieveRuleActiveAt(workRule, insideWork)).toBe(true);
  expect(isSieveRuleActiveAt(workRule, outsideWork)).toBe(false);
  expect(
    formatSieveScheduleLabel(workRule.schedule).includes("08:00–17:00"),
  ).toBeTruthy();

  const appliedInside = applySieveFilters(
    sampleMessages,
    [workRule],
    insideWork,
  );
  expect(appliedInside.affectedCount).toBe(1);
  const appliedOutside = applySieveFilters(
    sampleMessages,
    [workRule],
    outsideWork,
  );
  expect(appliedOutside.affectedCount).toBe(0);

  // Vacation date range rule
  const vacRule: SieveFilterRule = {
    ...workRule,
    id: "sr-vac",
    schedule: {
      enabled: true,
      mode: "date_range",
      startDate: "2026-12-20",
      endDate: "2026-12-31",
    },
  };
  expect(isSieveRuleActiveAt(vacRule, new Date(2026, 11, 24, 12, 0))).toBe(
    true,
  );
  expect(isSieveRuleActiveAt(vacRule, new Date(2026, 10, 27, 12, 0))).toBe(
    false,
  );

  // Invalid date range caught by validator
  expect(
    validateSieveSchedule({
      enabled: true,
      mode: "date_range",
      startDate: "2026-12-31",
      endDate: "2026-12-20",
    }),
  ).toBeTruthy();
});

test("searchHistory deduplicates case-insensitively, caps length, and removes entries", () => {
  let history = recordSearchHistoryEntry(
    [],
    "from:nadia has:attachment",
    1,
    "2026-11-27T10:00:00Z",
  );
  history = recordSearchHistoryEntry(
    history,
    TEST_STARRED_TOKEN,
    2,
    "2026-11-27T10:01:00Z",
  );
  history = recordSearchHistoryEntry(
    history,
    "FROM:NADIA has:attachment",
    3,
    "2026-11-27T10:02:00Z",
  );

  expect(history).toHaveLength(2);
  expect(history[0].query).toBe("FROM:NADIA has:attachment");
  expect(history[0].resultCount).toBe(3);

  const afterRemove = removeSearchHistoryEntry(history, history[0].id);
  expect(afterRemove).toHaveLength(1);
  expect(afterRemove[0].query).toBe(TEST_STARRED_TOKEN);
});

test("emailPortability parses .eml and .mbox imports and builds valid .mbox archives", () => {
  const importedSample = parseImportedEmailContent(
    SAMPLE_MBOX_IMPORT,
    "arsip.mbox",
    "inbox",
  );
  expect(importedSample).toHaveLength(2);
  expect(importedSample[0].senderName).toBe("Alex Morgan");
  expect(importedSample[0].folder).toBe("inbox");
  expect(importedSample[0].priority).toBe("high");
  expect(importedSample[1].senderEmail).toBe("support@example.org");

  const singleEml = parseEmlContent(
    "From: Admin <admin@kampus.ac.id>\nTo: user@kampus.ac.id\nSubject: Uji Impor EML\n\nHalo dunia.",
    "archive",
  );
  expect(singleEml).toBeTruthy();
  if (!singleEml) throw new Error("Expected singleEml");
  expect(singleEml.folder).toBe("archive");
  expect(singleEml.subject).toBe("Uji Impor EML");

  // Round-trip bulk export to .mbox and parse back
  const mbox = buildMboxContent(sampleMessages.slice(0, 2));
  const reparsed = parseMboxContent(mbox, "inbox");
  expect(reparsed).toHaveLength(2);
  expect(reparsed[0].subject).toBe(sampleMessages[0].subject);
  expect(reparsed[1].subject).toBe(sampleMessages[1].subject);
});

test("confirmMessageReadReceipt transitions pending outgoing MDN state to confirmed with timestamp", () => {
  const outgoing = buildOutgoingMessage({
    id: "msg-mdn-1",
    senderName: TEST_USER_REIHAN,
    senderEmail: TEST_EMAIL_REIHAN,
    to: [TEST_EMAIL_NADIA],
    cc: [],
    bcc: [],
    subject: "Uji MDN Status",
    body: "Mohon konfirmasi tanda terima baca.",
    attachments: [],
    priority: "normal",
    readReceiptRequested: true,
    signedPgp: false,
    timestamp: "2026-11-27T11:00:00Z",
  });
  expect(outgoing.readReceiptRequested).toBe(true);
  expect(outgoing.readReceiptStatus).toBe("pending");

  const updated = confirmMessageReadReceipt(
    [outgoing],
    "msg-mdn-1",
    "2026-11-27T11:15:00Z",
  );
  expect(updated[0].readReceiptStatus).toBe("confirmed");
  expect(updated[0].readReceiptConfirmedAt).toBe("2026-11-27T11:15:00Z");
});

test("exportFolderToMbox filters messages by folderId and formats single .mbox archive", () => {
  const refDate = new Date("2026-11-27T12:00:00Z");
  const inboxExport = exportFolderToMbox("inbox", sampleMessages, {
    folderLabel: "Kotak Masuk",
    triggerDownload: false,
    referenceDate: refDate,
  });
  expect(inboxExport.folderId).toBe("inbox");
  expect(inboxExport.messageCount).toBe(2);
  expect(inboxExport.filename).toBe("webmail-kotak-masuk-2026-11-27.mbox");
  expect(
    inboxExport.mboxContent.includes(
      "Subject: Persetujuan Migrasi Zimbra Cluster",
    ),
  ).toBeTruthy();
  expect(
    inboxExport.mboxContent.includes("Subject: Laporan Monitoring ActiveSync"),
  ).toBeTruthy();

  // Starred virtual folder excludes trash messages
  const starredFiltered = filterMessagesByFolderForMbox(
    sampleMessages,
    "starred",
  );
  expect(starredFiltered).toHaveLength(1);
  expect(starredFiltered[0].id).toBe("m1");
});

test("aiMailAssist builds Smart Reply and Calendar Parse prompts and normalizes structured JSON outputs", () => {
  const emailCtx = {
    subject: "Undangan Demo Integrasi Kalender CalDAV & Buku Alamat Korporat",
    senderName: "Dimas Mahendra",
    senderEmail: "dimas@arsitek-digital.id",
    body: "Apakah Bapak berkenan menjadwalkan sesi demo singkat pada hari Selasa, 1 Desember 2026 pukul 10:00 WIB di Ruang Konferensi Daring?",
    referenceDate: TEST_DATE_NOV27,
  };

  const replyPrompt = buildSmartReplyPrompt(emailCtx);
  expect(
    replyPrompt.includes("Dimas Mahendra <dimas@arsitek-digital.id>"),
  ).toBeTruthy();
  expect(replyPrompt.includes("3 opsi balasan")).toBeTruthy();

  const replies = normalizeSmartReplyResponse(
    JSON.stringify({
      replies: [
        "Baik Pak Dimas, jadwal Selasa pukul 10:00 WIB sesuai bagi kami.",
        "Terima kasih undangannya, mohon kirimkan daftar peserta dari tim TI Bapak.",
        "Apakah sesi demo dapat dimulai pukul 10:30 WIB di hari yang sama?",
      ],
    }),
  );
  expect(replies).toHaveLength(3);
  expect(replies[0].includes("Selasa pukul 10:00 WIB")).toBeTruthy();

  const calPrompt = buildCalendarParsePrompt(emailCtx);
  expect(calPrompt.includes(TEST_DATE_NOV27)).toBeTruthy();

  const parsedEvent = normalizeParsedCalendarEvent(
    JSON.stringify({
      title: "Sesi Demo Integrasi CalDAV & CardDAV",
      date: TEST_EV_DATE_DEC1,
      startTime: "10:00",
      endTime: "11:00",
      location: "Ruang Konferensi Daring",
      description:
        "Demo kalender multi-lapis, sinkronisasi CardDAV, dan Briefcase.",
    }),
    emailCtx,
  );
  expect(parsedEvent.title).toBe("Sesi Demo Integrasi CalDAV & CardDAV");
  expect(parsedEvent.date).toBe(TEST_EV_DATE_DEC1);
  expect(parsedEvent.startTime).toBe("10:00");
  expect(parsedEvent.endTime).toBe("11:00");
  expect(parsedEvent.location).toBe("Ruang Konferensi Daring");
  expect(
    parsedEvent.attendees.includes("dimas@arsitek-digital.id"),
  ).toBeTruthy();
});

test("Unified Inbox aggregates unread messages across all configured accounts and resolves account badges", () => {
  const accounts: MailAccount[] = [
    {
      id: TEST_ACC_PRIMARY,
      name: TEST_USER_REIHAN,
      email: TEST_EMAIL_REIHAN,
      server: "mail.nusantara.co.id",
      providerLabel: "Zimbra 10",
      unreadBadge: 1,
      color: "#2563EB",
    },
    {
      id: "acc-arch",
      name: "Tim Arsitektur TI",
      email: "arsitektur@nusantara.co.id",
      server: "imap.nusantara.co.id",
      providerLabel: "Roundcube",
      unreadBadge: 1,
      color: "#4F46E5",
    },
    {
      id: "acc-ops",
      name: "MailOps Gateway",
      email: "mailops@nusantara.co.id",
      server: "edge.nusantara.co.id",
      providerLabel: "AfterLogic",
      unreadBadge: 1,
      color: "#059669",
    },
  ];

  const multiAccMessages: MailMessage[] = [
    {
      ...sampleMessages[0],
      id: "u1",
      accountId: TEST_ACC_PRIMARY,
      isRead: false,
    },
    {
      ...sampleMessages[1],
      id: "u2",
      accountId: "acc-arch",
      isRead: false,
    },
    {
      ...sampleMessages[0],
      id: "u3",
      accountId: undefined,
      recipients: ["mailops@nusantara.co.id"],
      isRead: false,
    },
    {
      ...sampleMessages[1],
      id: "u4-read",
      accountId: TEST_ACC_PRIMARY,
      isRead: true,
    },
    {
      ...sampleMessages[3],
      id: "u5-trash-unread",
      folder: "trash",
      isRead: false,
    },
  ];

  const counts = getFolderCounts(multiAccMessages);
  expect(counts.unified).toBe(3);

  const unifiedAll = filterMessages(multiAccMessages, {
    folder: "unified",
    tagId: null,
    filterMode: "all",
    searchQuery: "",
    mailAccounts: accounts,
  });
  expect(unifiedAll).toHaveLength(3);

  // Filter unified inbox by specific account
  const unifiedArchOnly = filterMessages(multiAccMessages, {
    folder: "unified",
    tagId: null,
    filterMode: "all",
    searchQuery: "",
    accountFilterId: "acc-arch",
    mailAccounts: accounts,
  });
  expect(unifiedArchOnly).toHaveLength(1);
  expect(unifiedArchOnly[0].id).toBe("u2");

  // Resolve account by recipient email when accountId is omitted
  const resolvedOps = resolveMessageAccount(multiAccMessages[2], accounts);
  expect(resolvedOps?.id).toBe("acc-ops");
  expect(resolvedOps?.name).toBe("MailOps Gateway");
});

test("Contact grouping supports multi-select bulk assignment, custom group filtering, removal, and vCard import", () => {
  const baseContacts: Contact[] = [
    {
      id: "c1",
      name: TEST_SENDER_NADIA,
      email: TEST_EMAIL_NADIA,
      phone: "+62811111111",
      company: "PT Nusantara",
      role: "VP",
      group: "colleagues",
      customGroupIds: [TEST_GROUP_ZIMBRA],
      isFavorite: true,
    },
    {
      id: "c2",
      name: TEST_SENDER_BUDI,
      email: TEST_EMAIL_BUDI,
      phone: "+62822222222",
      company: "PT Nusantara",
      role: "Infra Lead",
      group: "colleagues",
      customGroupIds: [],
      isFavorite: false,
    },
    {
      id: "c3",
      name: "Dimas Mahendra",
      email: "dimas@arsitek.id",
      phone: "+62833333333",
      company: "PT Arsitek",
      role: "CTO",
      group: "clients",
      customGroupIds: [],
      isFavorite: false,
    },
  ];

  // Bulk assign c2 and c3 to custom group TEST_GROUP_ZIMBRA
  const afterBulkCustom = bulkAssignContactsToGroup(
    baseContacts,
    ["c2", "c3"],
    TEST_GROUP_ZIMBRA,
  );
  const zimbraGroupMembers = filterContacts(
    afterBulkCustom,
    TEST_GROUP_ZIMBRA,
    "",
  );
  expect(zimbraGroupMembers).toHaveLength(3);

  // Bulk remove c1 and c3 from TEST_GROUP_ZIMBRA
  const afterRemoveCustom = bulkRemoveContactsFromCustomGroup(
    afterBulkCustom,
    ["c1", "c3"],
    TEST_GROUP_ZIMBRA,
  );
  const remainingZimbra = filterContacts(
    afterRemoveCustom,
    TEST_GROUP_ZIMBRA,
    "",
  );
  expect(remainingZimbra).toHaveLength(1);
  expect(remainingZimbra[0].id).toBe("c2");

  // Bulk reassign c1 and c2 built-in category to 'distribution'
  const afterBulkBuiltin = bulkAssignContactsToGroup(
    afterRemoveCustom,
    ["c1", "c2"],
    "distribution",
  );
  expect(filterContacts(afterBulkBuiltin, "distribution", "")).toHaveLength(2);

  // Round-trip vCard export and import parsing
  const vcfText = buildVCardContent(baseContacts);
  const imported = parseVCardContacts(vcfText);
  expect(imported).toHaveLength(3);
  expect(imported[0].name).toBe(TEST_SENDER_NADIA);
  expect(imported[0].email).toBe(TEST_EMAIL_NADIA);
});

test("Universal reply templates (18 total: 3 initial + 15 new) and universal draft templates (10) are seeded, filterable, editable, and plain text mode strips all HTML code", () => {
  const replyTemplates = filterEmailTemplates(
    INITIAL_CANNED_RESPONSES,
    "",
    "all",
    "reply",
  );
  const draftTemplates = filterEmailTemplates(
    INITIAL_CANNED_RESPONSES,
    "",
    "all",
    "draft",
  );

  expect(replyTemplates).toHaveLength(18);
  expect(draftTemplates).toHaveLength(10);
  expect(INITIAL_CANNED_RESPONSES).toHaveLength(28);

  // Verify all 15 new universal reply templates exist and pass validation
  for (let i = 1; i <= 15; i += 1) {
    const tpl = INITIAL_CANNED_RESPONSES.find(
      (item) => item.id === `resp-reply-${i}`,
    );
    expect(tpl).toBeTruthy();
    if (!tpl) throw new Error(`Expected resp-reply-${i}`);
    expect(resolveTemplateKind(tpl)).toBe("reply");
    expect(
      validateEmailTemplate({ title: tpl.title, body: tpl.body }).valid,
    ).toBe(true);
  }

  // Verify all 10 universal draft templates exist in INITIAL_CANNED_RESPONSES while INITIAL_MESSAGES stays empty (no pre-seeded emails)
  expect(INITIAL_MESSAGES).toHaveLength(0);
  for (let i = 1; i <= 10; i += 1) {
    const draftTpl = INITIAL_CANNED_RESPONSES.find(
      (item) => item.id === `draft-tpl-${i}`,
    );
    expect(draftTpl).toBeTruthy();
    if (!draftTpl) throw new Error(`Expected draft-tpl-${i}`);
    expect(resolveTemplateKind(draftTpl)).toBe("draft");
    expect(
      validateEmailTemplate({ title: draftTpl.title, body: draftTpl.body })
        .valid,
    ).toBe(true);
  }

  // Verify Plain Text mode strips all HTML tags/code and round-trips cleanly back to HTML
  const sampleRichHtml =
    "<p>Halo <strong>Bapak/Ibu</strong>,</p><p>Terima kasih atas <em>konfirmasinya</em>.<br />Salam hangat.</p>";
  const plain = stripHtmlToPlainText(sampleRichHtml);
  expect(plain).not.toMatch(/<\/?[a-z][\s\S]*>/i);
  expect(plain.includes("Halo Bapak/Ibu,")).toBeTruthy();
  expect(plain.includes("Terima kasih atas konfirmasinya.")).toBeTruthy();

  const editedPlain = `${plain}\nCatatan tambahan yang diedit.`;
  const convertedHtml = plainTextToSimpleHtml(editedPlain);
  expect(convertedHtml).toMatch(/^<p>[\s\S]*<\/p>$/);
  expect(
    stripHtmlToPlainText(convertedHtml).includes(
      "Catatan tambahan yang diedit.",
    ),
  ).toBe(true);
});

test("workspacePrefs persists density, threadMode, layout, and theme cleanly", () => {
  expect(clampListPaneWidth(100)).toBe(MIN_LIST_PANE_WIDTH);
  expect(clampListPaneWidth(999)).toBe(MAX_LIST_PANE_WIDTH);
  expect(clampListPaneWidth(Number.NaN)).toBe(DEFAULT_LIST_PANE_WIDTH);
  expect(resolveMailLayoutMode("bottom")).toBe("bottom");
  expect(resolveMailLayoutMode("unknown")).toBe("right");
  expect(resolveThemePreference(null, "dark")).toBe("dark");
  expect(toggleThemePreference("dark")).toBe("light");
  expect(toggleThreePaneLayout("right")).toBe("list");

  writeStoredMailDensity("compact");
  expect(readStoredMailDensity()).toBe("compact");
  writeStoredMailDensity("comfortable");
  expect(readStoredMailDensity()).toBe("comfortable");

  writeStoredThreadMode(false);
  expect(readStoredThreadMode()).toBe(false);
  writeStoredThreadMode(true);
  expect(readStoredThreadMode()).toBe(true);

  expect(readStoredMailLayout()).toBe("right");
  expect(readStoredTheme()).toBeNull();
});

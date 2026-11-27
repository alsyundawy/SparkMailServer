# SparkMailServer — JMAP (`RFC 8620/8621`) & Protocol Mapping

> **Task ID:** `SMS-005`

## 1. JMAP Capabilities & Endpoints

- **Discovery:** `GET /.well-known/jmap` -> redirects/serves authenticated `GET /api/user/v1/jmap/session`.
- **Supported URNs:**
  - `urn:ietf:params:jmap:core`
  - `urn:ietf:params:jmap:mail`
  - `urn:ietf:params:jmap:submission`
  - `urn:ietf:params:jmap:vacationresponse`
- **Live Push:** `GET /api/user/v1/jmap/events` (`text/event-stream`) + `POST /api/user/v1/push/subscriptions` (`RFC 8030` VAPID).

## 2. Method-to-Storage Mapping

| JMAP Method                                    | Backing Tables & Services                                       | Security / Concurrency Invariants                                                        |
| :--------------------------------------------- | :-------------------------------------------------------------- | :--------------------------------------------------------------------------------------- |
| `Mailbox/get`, `Mailbox/changes`               | `mailboxes`, `shared_inboxes` + `shared_inbox_members`          | Enforces account/ACL ownership; contextual per-user read state                           |
| `Thread/get`                                   | `threads`, `messages`, `assignments`                            | Deterministic `messageIds` ordering; includes Shared Inbox badge metadata                |
| `Email/query`, `Email/get`, `Email/set`        | `messages`, `attachments`, `blob` store, `search` GIN/FTS       | `Email/get` returns server-sanitized `htmlBody` + blocked remote image flags             |
| `EmailSubmission/set`                          | `account_identities`, `smtp_outbound_guard`, Postfix submission | Rejects any `internal_comments` payload reference (`RSK-004`), enforces Send-As/COS caps |
| `VacationResponse/get`, `VacationResponse/set` | `vacations`, `sieve` compiler (`SMS-AUD-03`)                    | RFC 5228 dot-stuffed + `sievec` compiled under `vmail` (`5000:5000`)                     |

## 3. CalDAV / CardDAV / Briefcase WebDAV Paths

- **CalDAV (`RFC 4791`):** `/dav/calendars/{email}/` + `/.well-known/caldav`
- **CardDAV (`RFC 6352`):** `/dav/addressbooks/{email}/` + `/dav/gal/{domain}/` + `/.well-known/carddav`
- **Briefcase WebDAV (`RFC 4918`):** `/dav/briefcase/{email}/` + public `/share/{token}`

> **Copy for reference.** The sources of truth are `backend/docs/STAFF_API.md` and `backend/docs/ADMIN_API.md` in the app repo. Where they differ, STAFF_API.md wins (it says so itself); when this copy and the backend files differ, the backend files win: update this copy from them. Both copied on 2026-11-22 from `main` (app v2.14.0, content limits `2026-11-21.1`). How the panel reads the open points: [ARCHITECTURE.md](ARCHITECTURE.md#12-contract-notes).

---

<!-- backend/docs/STAFF_API.md (main, v2.14.0) -->

# Admin panel v2 contract: staff accounts, permissions, support workflow, Remote Config

Source of truth for the backend and panel builders (Nov 6). Extends `ADMIN_API.md`; where they differ, this file wins. All routes under `/api/v1`. Errors keep `{ statusCode, message, code?, requestId, retryAt?, details? }`. Lists keep `{ items, meta: { page, limit, total, totalPages } }`.

## 0. Decisions (from the product owner)
- The panel signs in with **username and password** only. No email, no email codes. App-user sign-in (email OTP, Google, Apple) is unchanged.
- **Staff accounts are a separate store** (`staff_accounts`), never app users. `ADMIN_EMAILS` / `CLINICIAN_EMAILS` stop granting anything: app accounts are plain users again (migration strips `admin` / `clinician` from `users.roles`; the env vars are removed from validation with a startup warning if still set).
- Passwords: **Argon2id** (`@node-rs/argon2`; memoryCost 19456 KiB, timeCost 2, parallelism 1 or stronger). Never logged, never returned.
- Sessions: opaque **HttpOnly cookie** `tw_staff_sid`; nothing in localStorage/sessionStorage. **CSRF**: every POST/PUT/PATCH/DELETE on a staff route needs header `X-CSRF-Token` equal to the session's token (timing-safe compare) AND an `Origin` in `PANEL_ORIGINS` (exact match). 403 `CSRF_FAILED` otherwise.
- **TOTP MFA** (RFC 6238, SHA-1, 6 digits, 30 s, ±1 step, a used step can't be reused) is required for every account holding the Owner role; optional for others. 10 single-use recovery codes, stored hashed. No email MFA.
- First Owner: only from env secrets through a CLI (`npm run staff:bootstrap-owner`), only when no Owner exists, no defaults.
- Permissions are enforced in the backend; deny by default; the panel only mirrors them.

## 1. Cookies, CORS, origins
- Cookie `tw_staff_sid`: `HttpOnly`, `Secure` (env `STAFF_COOKIE_SECURE`, default true in production, false otherwise), `SameSite` from `STAFF_COOKIE_SAMESITE` (`strict` default; `none` only for cross-site deployments, then Secure is forced), `Path=/api/v1`, no `Domain`. Max-Age = absolute session lifetime.
- Session lifetime: idle `STAFF_SESSION_IDLE_MINUTES` (default 60), absolute `STAFF_SESSION_MAX_HOURS` (default 12). Stored as SHA-256 of the id in `staff_sessions` with TTL on `expiresAt`.
- `PANEL_ORIGINS`: comma list of exact panel origins (e.g. `https://panel.thirdwheel.app`). CORS allows them with `credentials: true`; staff writes check `Origin` against it. `PANEL_URL` stays the link base for n8n payloads.
- The panel calls the API with `credentials: 'include'`.

## 2. Staff authentication (`staff/auth/*`, public routes with their own guard and rate limits)
Login rate limits: 10 attempts / minute / IP (throttler; per route, `STAFF_LOGIN_RATE_LIMIT`, see §10) and per account: 5 failures → locked 15 min (doubling, max 24 h) → 423 `ACCOUNT_LOCKED` with `retryAt`. Unknown usernames and disabled accounts answer exactly like a wrong password (401 `INVALID_CREDENTIALS`) and cost the same time (dummy Argon2 verify).

| Route | Body | Answer |
|---|---|---|
| `POST staff/auth/login` | `{ username, password }` | `{ status: 'ok', staff: StaffMe, csrfToken }` + cookie, or `{ status: 'mfa_required', challenge }` (no cookie; challenge 5 min, single use), or `{ status: 'mfa_enrollment_required', staff, csrfToken }` + restricted cookie, or `{ status: 'password_change_required', staff, csrfToken }` + restricted cookie |
| `POST staff/auth/login/mfa` | `{ challenge, code }` or `{ challenge, recoveryCode }` | same as `ok` above (or a restricted status if a password change is pending). 401 `MFA_INVALID`; 5 wrong codes kill the challenge |
| `GET staff/auth/session` | | `{ staff: StaffMe, csrfToken, restricted: null \| 'mfa_enrollment' \| 'password_change' }`; 401 `STAFF_SESSION_REQUIRED` when none (the panel then shows sign-in) |
| `POST staff/auth/logout` | | 204, session revoked, cookie cleared |
| `POST staff/auth/password` | `{ currentPassword, newPassword }` | 204; revokes every other session; clears `mustChangePassword` |
| `POST staff/auth/mfa/setup` | `{ password }` | `{ secret (base32), otpauthUrl }` (pending until enabled; allowed in restricted mfa_enrollment) |
| `POST staff/auth/mfa/enable` | `{ code }` | `{ recoveryCodes: string[10] }` shown once; session becomes unrestricted |
| `POST staff/auth/mfa/recovery-codes` | `{ code }` | new `{ recoveryCodes }`, old ones void |
| `POST staff/auth/mfa/disable` | `{ password, code }` | 204; 409 `MFA_REQUIRED_FOR_ROLE` for Owners |
| `GET staff/auth/sessions` | | own sessions `[{ id, current, createdAt, lastSeenAt, userAgent }]` |
| `DELETE staff/auth/sessions/:id` | | 204 (own only) |

`StaffMe = { id, username, displayName, roles: string[], permissions: Permission[], mfaEnabled, mustChangePassword, lastLoginAt }`.
Password policy: 12 to 128 characters, not containing the username, not in a small built-in common-password list → 400 `WEAK_PASSWORD` with `details`.
Restricted sessions can only call `staff/auth/session`, `logout`, `password` and `mfa/setup|enable` (others: 403 `SESSION_RESTRICTED`, see §10).

## 3. Staff and roles (Owner-only permissions)
| Route | Permission | Notes |
|---|---|---|
| `GET admin/staff` | `staff.read` | `[{ id, username, displayName, roles, disabled, mfaEnabled, mustChangePassword, lockedUntil, lastLoginAt, createdAt }]` |
| `POST admin/staff` | `staff.manage` | `{ username (3..40, [a-z0-9._-]), displayName, roles }` → `{ staff, temporaryPassword }` (server-generated, shown once, `mustChangePassword: true`). 409 `USERNAME_TAKEN` |
| `PATCH admin/staff/:id` | `staff.manage` | `{ displayName?, roles? }`. A role change revokes that account's sessions. 409 `SELF_ROLE_CHANGE` on your own roles; 409 `LAST_OWNER` if it would leave no active Owner. Adding Owner forces MFA enrollment at next sign-in |
| `POST admin/staff/:id/disable` / `enable` | `staff.manage` | disable revokes sessions; 409 `SELF_ACTION`; 409 `LAST_OWNER` |
| `POST admin/staff/:id/reset-password` | `staff.manage` | `{ temporaryPassword }` once; revokes sessions; `mustChangePassword` |
| `POST admin/staff/:id/reset-mfa` | `staff.manage` | clears TOTP and recovery codes; revokes sessions (Owner re-enrolls at sign-in) |
| `GET admin/staff/:id/sessions`, `DELETE admin/staff/:id/sessions` | `staff.read` / `staff.manage` | revoke all |
| `GET admin/permissions` | `staff.read` | the catalog: `[{ key, group, label, ownerOnly }]` in catalog order (§10) |
| `GET admin/roles` | `staff.read` | built-in + custom `[{ key, name, description, permissions, builtin, holders }]` |
| `POST admin/roles` | `roles.manage` | `{ key ([a-z][a-z0-9_]{2,39}), name, description?, permissions }`; 400 `INVALID_PERMISSIONS` (`customRoleProblems`) |
| `PATCH admin/roles/:key` / `DELETE admin/roles/:key` | `roles.manage` | built-ins can't change (409 `BUILTIN_ROLE`); a change revokes holders' sessions; delete only when nobody holds it (409 `ROLE_IN_USE`) |

Every staff, role and session change is audited (`staff.*`, `role.*`), never with passwords, codes or secrets.

## 4. Permissions on existing routes (replace every `@Roles(...)` with `@StaffRoute(...)`)
| Routes | Permission |
|---|---|
| `GET admin/stats` | `dashboard.read` (each part is null unless the caller also holds that area's read permission) |
| `GET admin/content*`, versions, changes, facets | `content.read` |
| `POST admin/content`, `PUT/DELETE .../draft`, `POST admin/content/import` | `content.edit` |
| `POST .../submit` | `content.submit` |
| `POST .../approve`, `POST .../request-changes` | `content.approve` |
| `POST .../unpublish`, `.../restore`, `.../rollback` | `content.unpublish` |
| catalog item writes, `GET catalog/admin/items`, experiences writes, `PUT/DELETE ideas/:id/booking-link`, held-booking venue relay | `catalog.manage` |
| `GET admin/users`, `GET admin/users/:id` | `users.read` (the detail's `safety` part only with `safety.read`, `support` part only with `support.read`; `withheld` names the parts left out, §10) |
| `POST admin/users/:id/sign-out` | `users.signout` |
| `POST .../suspend`, `.../unsuspend` | `users.suspend` |
| `PUT .../tags` | `users.tags` |
| `POST .../unlink` | `users.unlink` |
| `DELETE admin/users/:id` | `users.delete` |
| `POST/DELETE .../plus` | `users.plus` |
| support routes | see §5 |
| `GET admin/safety/*` | `safety.read` (each list and detail view writes an audit entry `safety.view`) |
| `POST admin/safety/flags/:id/*` | `safety.handle` |
| `GET admin/ai/settings*` | `ai.read`; `PUT`, rollback: `ai.edit`; `POST admin/ai/test`: `ai.test` |
| `GET admin/integrations/*` | `integrations.read`; writes: `integrations.manage` |
| `GET admin/audit` | `audit.read` |
| Remote Config | see §6 |
The old `GET admin/me` is removed (use `staff/auth/session`). Content approval keeps every rule (clinician gate = `content.approve`, `expectedRev`, provenance, held acknowledgement, `selfApproved` recorded when the approver last edited the draft). Actor ids in content, audit and AI logs become `staff:<id>` with `byName` (display name) instead of an email. `STAFF_ACCOUNT` / `SELF_ACTION` checks against app users are gone (staff are not app users).

## 5. Support workflow
Statuses `open | in_progress | waiting_for_user | resolved | closed` (migration: existing `open` → `open`, `closed` → `closed`). Priority `low | normal | high | urgent` (default `normal`). Assignee: a staff id or null.
| Route | Permission |
|---|---|
| `GET support/tickets?status=&priority=&assignee=me\|unassigned\|<staffId>&userId=&q=&page=&limit=` | `support.read` |
| `GET support/tickets/:id` | `support.read`: ticket + `timeline` (created, status, assignee, priority, note, reply events, oldest first) |
| `GET support/tickets/:id/screenshot` | `support.read` |
| `GET support/assignees` | `support.read`: active staff holding `support.read` `[{ id, displayName }]` |
| `PUT support/tickets/:id/status` `{ status, expectedVersion }` | `support.resolve` |
| `PUT support/tickets/:id/assignee` `{ staffId \| null, expectedVersion }` | `support.assign` (assignee must hold `support.read`) |
| `PUT support/tickets/:id/priority` `{ priority, expectedVersion }` | `support.prioritize` |
| `POST support/tickets/:id/notes` `{ text 1..4000 }` | `support.note`: internal, never sent |
| `POST support/tickets/:id/replies` `{ text 1..8000 }` | `support.reply`: creates a reply with `delivery: { status: 'pending' \| 'sent' \| 'failed', provider, attempts, lastError, sentAt }` |
| `POST support/tickets/:id/replies/:replyId/retry` | `support.reply` |
Tickets carry `version` (409 `TICKET_CONFLICT` on a stale `expectedVersion`). Replies go out through a `SupportReplySender` port that uses the configured email provider. Without a real provider (`OUTBOUND_DRIVER=log`, today's only driver, in every environment: the same notion of a provider as `infrastructure/outbound`, `DELIVERING_OUTBOUND_DRIVERS`) a reply stays **`pending` with `lastError: 'NO_EMAIL_PROVIDER'`** and `GET support/delivery-status` answers `{ provider: 'none', canSend: false }` so the panel shows the dependency. Only a provider's acceptance marks a reply `sent`. Timeline entries never include the user's email address in the panel; the reply goes to the account's email server-side. Status changes, assignment, priority, notes and replies are audited (never with text).

**As built (`feature/support-remote-config`).**
- Ticket (list row): `{ id, ref, userId, kind, topic, text, device, hasScreenshot, status, priority, assignee: staffId | null, assigneeName: string | null, version, createdAt, updatedAt }`. `GET support/tickets/:id` adds `timeline: TimelineEntry[]`, oldest first.
- `TimelineEntry = { id, type, at, actor, actorName }` plus: `status` / `priority` → `from, to`; `assignee` → `from, to, fromName, toName`; `note` → `text`; `reply` → `text, delivery: { status, provider, attempts, lastError, sentAt }`; `created` → nothing more (`actor: 'user'`, `actorName: null`). Staff entries have `actor: 'staff:<id>'` and the display name at the time.
- `version` goes up with every status, assignee or priority change (only those take `expectedVersion`). Notes and replies do not bump it, so writing a note never makes someone else's status change fail. A stale `expectedVersion` (also one lost to a concurrent write) is 409 `TICKET_CONFLICT`. Setting the value a ticket already has is a no-op: 200 with the ticket, no version bump, no entry, no audit.
- Filters: `assignee=me` is the caller; `q` is a ref (`TW-SUP-1A2B3C`, any case, prefix optional) or words in the ticket text (case-insensitive). `userId` is an app user id. All filters combine (AND).
- Assignee: `PUT .../assignee` asks the staff module over the bus (`staff.with-permission { permission: 'support.read' }` → `[{ id, displayName }]`, contract `libs/common/src/messaging/contracts/staff.contracts.ts`). An id not in that list is 400 `ASSIGNEE_NOT_ELIGIBLE`; `null` unassigns. Without a handler (staff module not built yet) or when it fails, `GET support/assignees` answers `[]` and every assignment is refused; it never guesses.
- Delivery: `SupportReplySender` port (`modules/support/delivery/support-reply.sender.ts`). A reply is saved `pending` and a `support.reply.deliver` task is queued (TaskQueue; BullMQ retries a throw). With `OUTBOUND_DRIVER=log` it stays `pending`, `provider: null`, `attempts: 0`, `lastError: 'NO_EMAIL_PROVIDER'`. With a provider: the task reads the address from `auth.account.contact` (server-side only), and only the provider's acceptance sets `sent` (`attempts` +1, `sentAt`). A refusal sets `failed` + `lastError: 'SEND_FAILED'` (a code, never the provider's message) and throws so the queue retries; an account without an email is `failed` + `NO_RECIPIENT` (no attempt). Retry: 404 `REPLY_NOT_FOUND`, 409 `REPLY_ALREADY_SENT`; otherwise back to `pending` and queued again.
- The reply email: subject `[Thirdwheel] Re: your message <ref>`, the reply text, the reference and a line that support never asks for a password or code. The user's own words are not repeated.
- Audit (target `support_ticket:<id>`, meta always has `userId`): `support.status { from, to }`, `support.assign { from, to }`, `support.priority { from, to }`, `support.note { noteId }`, `support.reply { replyId }` (retry adds `retry: true`). The old `support.ticket_status` is gone.
- Limits: notes 1..4000 and replies 1..8000 characters, never blank (400). A ticket holds at most 500 timeline entries (409 `TICKET_TIMELINE_FULL`).
- Dashboard and user page: `support.admin.stats.open` and `support.admin.user-summary.open` now count tickets still needing staff (`open`, `in_progress`, `waiting_for_user`).
- Privacy export: each ticket now lists the replies sent to the person (`{ text, at, delivery }`); internal notes are not exported.
- App side unchanged: `POST support/messages` / `support/problems`, the receipt, the 20-a-day cap and `support.ticket_created`.
- Migration `20261106-10-support-workflow`: status kept (only unknown values become `open`), `priority: 'normal'`, unassigned, `version: 0`, the stored `ref`, and a timeline with one `created` entry at `createdAt`. Writes only missing fields.

## 6. Remote Config (`app-config` module)
Reconciled on Nov 6 with release v2.0.0 (ARCHITECTURE.md deviation 36): one module with the staff draft → publish → rollback model below, on v2.0.0's public shape and feature catalog, so the released app keeps working unchanged.

Public, read-only (no auth): `GET app-config` → `{ version, updatedAt, features: Record<FeatureKey, boolean>, maintenance: { enabled, message | null }, minAppVersion | null, recommendedAppVersion | null }` with `Cache-Control: public, max-age=30` and an `ETag` (`"v<version>-<hash>"`; `If-None-Match` answers 304). Only public fields: no staff identity, no note, never secrets. `maintenance.message` is `null` while maintenance is off (a drafted notice never shows early). Before anything is published: the defaults as `version: 0`, `updatedAt: 1970-01-01T00:00:00.000Z`. `updatedAt` is the published version's `publishedAt`.

Admin (staff session, StaffRoute; no `@Roles`):
| Route | Permission |
|---|---|
| `GET admin/app-config` | `config.read`: `{ draft: { config, version, changed }, published, features: [{ key, label, description }], limits: { maintenanceMessageMax, noteMax }, updatedAt, updatedBy, updatedByName }` |
| `PUT admin/app-config/draft` `{ config, baseVersion }` | `config.edit` |
| `POST admin/app-config/publish` `{ note?, baseVersion }` | `config.publish`: the draft becomes the next published version |
| `GET admin/app-config/versions?page=&limit=` | `config.read`: published versions, newest first |
| `POST admin/app-config/rollback` `{ version, note?, baseVersion }` | `config.rollback`: republishes an earlier version (`0` = the defaults) as a new version |

`config` (the draft, a published version's `config`, and the body of a draft save) is `{ features, maintenance: { enabled, message }, minAppVersion, recommendedAppVersion }`. The names `minVersion` / `recommendedVersion` and the keys `spicy` / `calendar` are gone.

**Feature keys** (libs/common `FEATURE_KEYS`; labels and descriptions from `FEATURE_DESCRIPTIONS`, served in `features`): `thirdEar`, `aiCreate`, `voiceInput`, `plusPurchases`, `venueBooking`, `league`, `calendarSync`, `photoUploads`. A switch only hides or disables; it never grants access, skips consent or changes a plan, and the API keeps its own checks. Off: the API answers **403 `FEATURE_DISABLED`** (`details`: the keys that are off) on the routes below, after authentication (`@RequiresFeature`, FeatureGateGuard in libs/common: route-level, so it runs after the JWT and staff guards and can only refuse; when the switches can't be read they count as on).

| Key | App (v2.0.0 client, `src/services/remoteConfig.ts`) | API routes refused while off |
|---|---|---|
| `thirdEar` | Tab bar pill says "Third Ear isn’t available right now"; `ThirdEarScreen` shows the unavailable state | `POST chat/messages`, `chat/side-plan`, `chat/design/quiz`, `chat/design/game`, `chat/cards/*`. Open: every read, `DELETE chat/messages`, `PUT chat/settings`, `POST chat/transcribe` |
| `aiCreate` | Third Ear's make-a-quiz/game flows (`ThirdEarScreen`, `third-ear/flows.tsx`) | `POST chat/design/quiz`, `chat/design/game`, `chat/cards/quiz`, `chat/cards/game` |
| `voiceInput` | Mic in Third Ear, the recorder (`services/recorder.ts`) | `POST chat/transcribe`, `POST recordings` |
| `plusPurchases` | Purchase and restore buttons (`features/plus`) | `POST subscription/purchase`, `restore`, `resubscribe` (the store webhook always runs) |
| `venueBooking` | Book a place on Do cards (`cards/do/DetailScreen.tsx`) | `GET ideas/:id/booking-link`, `POST bookings`, `POST bookings/by-idea/:id/respond` (cancelling and the staff read `GET ideas/:id/booking-link/admin` stay open) |
| `league` | League entry points and screens (`ExploreScreen`, `us/UsHome`, `us/League`, `us/LeagueLog`) | League writes: series, shelf, stakes, phone stack, results, share (reads and deletes stay open) |
| `calendarSync` | Plans Connect banner, Settings › Calendar shows the unavailable state | `POST calendar/google` (disconnecting stays open) |
| `photoUploads` | Photo pickers (`services/media.ts`, Third Ear) | Profile, partner, memory, plan and league shelf/result photo uploads (viewing and removing stay open) |

Spicy has no switch: the app has no Remote Config gate for it, and the API already enforces Spicy per couple (18+, both switches, 403 `SPICY_OFF`).

**Rules and flow.**
- `baseVersion` is `draft.version` from `GET admin/app-config` (0 before anyone saved a draft; the draft is then the published config). Every draft save, publish and rollback bumps it; a stale one, or losing a race, is 409 `CONFIG_CONFLICT`. A rollback also makes the rolled-back config the draft, so unpublished draft edits are dropped (their author gets 409 and reloads).
- `PUT admin/app-config/draft` merges: omitted fields keep the draft's value; `features` may name a subset. Validation is libs/common `applyAppConfigUpdate`: known feature keys only (`features.x is not a feature key (known: …)`), booleans, `maintenance` has only `enabled` and `message`, the message trimmed, at most 280 characters, no control characters, required while maintenance is on, versions `MAJOR.MINOR.PATCH` (no prefix, no leading zeros, up to five digits a part) or null, `recommendedAppVersion` not below `minAppVersion`. Every problem → 400 `INVALID_CONFIG` with `details: string[]`. A save that changes nothing saves nothing. The app sees nothing until a publish.
- `POST .../publish` re-checks the draft against today's rules; publishing what the app already gets is 409 `CONFIG_UNCHANGED` (allowed once when nothing was ever published). `POST .../rollback`: `version` 0 = the defaults; an unknown version is 404 `CONFIG_VERSION_NOT_FOUND`; equal to what is live is 409 `CONFIG_UNCHANGED`; the snapshot is re-checked against today's rules. `note` ≤ 300 (one line). Both answer the same view as `GET`.
- `published` and each `versions` item: `{ version, config, kind: 'seed' | 'publish' | 'rollback', note, rolledBackFrom, publishedBy, publishedByName, publishedAt }`. `publishedBy` is `staff:<id>`, `system` (the migration's default) or `user:<id>` for a version saved by v2.0.0's admin route (its `publishedByName` is the admin's email then).
- Caching: each API process keeps the published version in memory for 10 s; a publish or rollback drops it at once and announces `app-config.changed { version, at }` so other instances drop theirs. A failed read serves the last known version. Gated modules read the switches over the bus (`app-config.features`).
- Audit (target `app_config`, never the note or the message text): `config.draft { draftVersion, changed }`, `config.publish { version, previousVersion, changed, featuresOff, featuresTurnedOff, maintenance, minAppVersion, recommendedAppVersion }`, `config.rollback { …the same, from }`.
- Storage and migrations: `app_config_versions` (append-only; v2.0.0's flat row: `features`, `maintenance`, `minAppVersion`, `recommendedAppVersion`, `createdAt`, plus `kind`, `note`, `rolledBackFrom`, `publishedBy`, `publishedByName`, `publishedAt`) and `app_config_draft` (`_id: 'draft'`). `20261106-11-app-config-default` seeds version 1 (`kind: 'seed'`, every feature on) only into an empty collection. `20261107-01-app-config-draft-publish` (repeatable) rewrites rows saved by v2.0.0 (adds the publish fields: `publishedBy: user:<by>`, `publishedByName: byEmail`, `publishedAt: createdAt`, `kind` publish or rollback; removes nothing) and rows and drafts saved before the reconciliation (nested `config` with `minVersion` / `recommendedVersion`, `calendar` → `calendarSync`, `spicy` dropped). The published config, its number and its time are kept; a second run changes nothing.

The app (v2.0.0 client) fetches `GET app-config` at start and when it returns to the foreground (at most every 30 s), caches the last valid config, shows the maintenance screen while enabled, Update required below `minAppVersion`, an update banner below `recommendedAppVersion`, and gates the 8 keys as above.

## 7. Staff AI separation
`POST admin/ai/test` (`ai.test`) never reads app-user data (no profiles, chats, safety data); test runs are not stored in chat collections and are audited without the text. Optional context: `{ contentId }` adds that item's **published** snapshot (read-only) to the test prompt. The panel's AI can never write content; suggestions go through the normal draft and review flow.

## 8. Audit
`audit.recorded` keeps its shape; `actor` = `staff:<id>` (plus `actorName` in views), `apikey:<name>` or `system`. Never passwords, codes, tokens, secrets, ticket text, note text or chat text.

## 9. Environment (names only; no defaults for secrets)
`PANEL_ORIGINS`, `STAFF_COOKIE_SECURE`, `STAFF_COOKIE_SAMESITE`, `STAFF_SESSION_IDLE_MINUTES`, `STAFF_SESSION_MAX_HOURS`, `STAFF_LOGIN_RATE_LIMIT` (added, §10), `STAFF_BOOTSTRAP_OWNER_USERNAME`, `STAFF_BOOTSTRAP_OWNER_PASSWORD`, `STAFF_BOOTSTRAP_OWNER_DISPLAY_NAME`. Support replies use `OUTBOUND_DRIVER` (v2.0.0; `log` only today, never a provider); the earlier `EMAIL_DRIVER` is gone. Production requires `PANEL_ORIGINS` (the panel's origin; `CORS_ORIGINS` is optional) and refuses `STAFF_COOKIE_SAMESITE=none` with `STAFF_COOKIE_SECURE=false` among v2.0.0's fail-closed checks (`productionConfigProblems`). Removed: `ADMIN_EMAILS`, `CLINICIAN_EMAILS` (warning if set). Panel: `VITE_API_URL` (required for production builds; must be https unless localhost); `VITE_API_MOCKS` is refused by production builds.

## 10. As built (backend, `feature/staff-auth`, Nov 6)
Where the build differs from or pins down §0 to §4, §7 to §9. Each item is also marked inline above where it changes a rule.

**Modules and data.** `modules/staff` owns `staff_accounts`, `staff_sessions`, `staff_roles` and `staff_login_challenges` (DATABASE.md). The global `StaffGuard` (registered by the staff module, after `JwtAuthGuard` and `RolesGuard`) runs for every `StaffRoute` / `StaffSession` route in every module. Other modules ask the staff module over the bus: `staff.names` `{ ids }` → `[{ id, displayName }]` (views), `staff.with-permission` `{ permission }` → active holders sorted by display name (support assignees; contract shared with the support branch).

**Guard order and codes.** Cookie → session (absolute and idle expiry; `lastSeenAt` slides, written at most every 30 s) → account (missing or disabled: 401, row deleted) → restricted check → CSRF (POST/PUT/PATCH/DELETE: exact `Origin` in `PANEL_ORIGINS` AND `X-CSRF-Token` equal to the session's token, timing-safe; a missing `Origin` fails too) → permissions. Codes: 401 `STAFF_SESSION_REQUIRED` (an unknown cookie is also cleared), 403 `SESSION_RESTRICTED` with `details: ['mfa_enrollment' | 'password_change']` (new code; §2 named no code), 403 `CSRF_FAILED`, 403 `INSUFFICIENT_PERMISSION` with `details` = the missing permissions. A request carrying the staff cookie skips the app-wide origin middleware so a foreign `Origin` reads `CSRF_FAILED`, not `ORIGIN_REJECTED`.

**Restriction is computed, not stored.** A session's restriction is derived from the account on every request: `mustChangePassword` → `password_change`, else Owner without MFA → `mfa_enrollment`. So changing the password or enabling MFA lifts it on the same session, and adding the Owner role (which also ends sessions) makes the next sign-in restricted. `staff_sessions.restricted` keeps the value at sign-in for the record only. `mfa/setup` is allowed in either restriction; `password` too.

**Sign-in.**
- Rate limit: `STAFF_LOGIN_RATE_LIMIT` (default 10) a minute per IP **and per route** (the throttler keys by route: `login`, `login/mfa`, `mfa/setup`, `mfa/enable`, `mfa/recovery-codes` and `mfa/disable` each have their own counter). New env var; not a secret.
- `login` and `login/mfa` refuse a browser `Origin` that is not in `PANEL_ORIGINS` (403 `CSRF_FAILED`, login CSRF); tools without an `Origin` (curl) may sign in.
- Lockout counts wrong passwords, wrong MFA codes at `login/mfa` and wrong current passwords inside a session (`password`, `mfa/setup`, `mfa/disable`) on one counter, so a known password can't be used to brute-force the TOTP step. Failures reset only after a full sign-in (after the MFA step when MFA is on). The request that makes the fifth failure already answers 423 `ACCOUNT_LOCKED` with `retryAt`; locks double per lock since the last good sign-in (15, 30, 60 min… 24 h). A locked account answers 423 even with the right password (an unknown username never does: it can't be locked, which reveals that a locked name exists; accepted).
- Unknown usernames, malformed usernames and disabled accounts run one dummy Argon2id verify (same parameters) and answer exactly like a wrong password.
- Argon2id parameters: m = 19456 KiB, t = 2, p = 1, 32-byte output (the OWASP floor, about 30 to 60 ms). Hashes are PHC strings.
- The MFA challenge is a random 256-bit value stored as SHA-256; single use (deleted on success; two racing requests: one wins); 5 wrong codes delete it; TTL index on `expiresAt` (5 min).
- TOTP: SHA-1, 6 digits, 30 s, ±1 step, 160-bit secret; a code is accepted only for a step later than the last one used (conditional write on `mfa.lastUsedStep`), so a code and anything older can't be reused, even across challenges. otpauth URL `otpauth://totp/Thirdwheel%20Admin:<username>?secret=…&issuer=Thirdwheel%20Admin&algorithm=SHA1&digits=6&period=30`.
- Recovery codes: `xxxx-xxxx-xxxx` (12 of a 31-letter alphabet, about 59 bits), case, spaces and dashes ignored; stored as HMAC-SHA256 with the server pepper (`OTP_PEPPER`), so a database copy alone can't be brute-forced; consumed with a conditional `$pull`.
- In-session code errors (`mfa/enable`, `mfa/recovery-codes`, `mfa/disable`) are 400 `MFA_INVALID` (not 401, which the panel reads as "signed out"); `login/mfa` keeps 401 `MFA_INVALID`.
- New codes: 400 `PASSWORD_INCORRECT` (wrong current password in a session), 409 `MFA_SETUP_REQUIRED` (enable without setup), 409 `MFA_ALREADY_ENABLED`, 409 `MFA_NOT_ENABLED`, 404 `SESSION_NOT_FOUND`.
- `mfa/enable` also ends every other session of the account (they started before two-step sign-in was on). `password` ends every other session (as §2 says) and refuses the current password as the new one (`WEAK_PASSWORD`).
- Cookie: `tw_staff_sid`, `HttpOnly`, `SameSite` from `STAFF_COOKIE_SAMESITE`, `Path=/api/v1`, no `Domain`, `Max-Age` = `STAFF_SESSION_MAX_HOURS`. `Secure` = `STAFF_COOKIE_SECURE`, default true when `NODE_ENV=production`, forced true with `SameSite=None`. Logout and ending your current session clear it. The cookie value is 256 random bits; only its SHA-256 is stored; the CSRF token (256 bits) is sealed with the field cipher (it must be answered again by `GET staff/auth/session`). The client address is kept only as an HMAC (`ipHash`).
- `GET staff/auth/sessions` answers `[{ id, current, createdAt, lastSeenAt, userAgent }]` (`id` is the row id, never the cookie value).
- Password policy also refuses a password of only one or two different characters; the built-in common list holds 12+ character entries only (shorter ones fail the length rule).

**Staff and roles (§3).**
- `GET admin/permissions` answers a flat list in catalog order: `[{ key, group, label, ownerOnly }]`.
- `POST admin/staff`: the temporary password is 4 groups of 5 (`xxxxx-xxxxx-xxxxx-xxxxx`, about 115 bits). Unknown role keys: 400 `INVALID_ROLES` with `details`; a bad username 400 `INVALID_USERNAME`; display name 1..80.
- `PATCH admin/staff/:id`: `SELF_ROLE_CHANGE` only when your roles would actually change (same set in another order is a no-op); your own display name may change. Sessions end only when the role set changes.
- `reset-password` also clears a lock; `reset-password` and `reset-mfa` on your own account: 409 `SELF_ACTION` (use the own-account routes). `enable` has no extra rule.
- `LAST_OWNER` is checked on role changes and disable; since only Owners hold `staff.manage` and they can't change or disable themselves, it guards races and data repaired by hand.
- Custom roles: `INVALID_PERMISSIONS` details also name duplicates; key must not be a built-in key (409 `ROLE_EXISTS`, also for an existing custom key); bad key or name: 400 `INVALID_ROLE`; unknown key on PATCH/DELETE: 404 `ROLE_NOT_FOUND`. Permissions are stored in catalog order. A PATCH that changes permissions ends every holder's session; a name-only change does not. `holders` counts disabled accounts too (a disabled holder still blocks DELETE).
- Errors for unknown staff ids: 404 `STAFF_NOT_FOUND`.

**Existing routes (§4).**
- `GET admin/users/:id` adds `withheld: ('safety' | 'support')[]`: parts left out (and never fetched) for lack of `safety.read` / `support.read`; `unavailable` lists only parts whose owner failed.
- `GET admin/stats`: account, signup, suspension, couple and Plus counts need `users.read`; `content` `content.read`; `safety` `safety.read`; `support` `support.read`; `webhooks` `integrations.read`. A part without its permission is null and is not fetched.
- `admin/safety` views write `safety.view` (target `safety_flag:list` with `{ filters, page, count }`, or `safety_flag:<id>` with `{ userId, kind, level, status }`). `GET admin/safety/summary` (counts only) is not audited.
- Views name staff with `*ByName` / `byName` / `actorName` next to the actor id (`staff:<id>`): content (`liveApprovedByName`, `draft.byName`, `provenance.clearedBy.byName`, versions `approvedByName` and `byName`, changes `byName`), AI settings history (`updatedByName`), safety (notes `byName`, `reviewedByName`, escalations `byName`), audit (`actorName`). Rows written before Nov 6 keep their app-user id and email: `*ByEmail` / `actorEmail` stay and are filled only for them.
- Content keeps `CLINICIAN_ONLY` as the domain code when an actor without `content.approve` reaches approve or request-changes (the guard answers `INSUFFICIENT_PERMISSION` first in practice). `selfApproved` is recorded when the approver's `staff:<id>` is the draft's last editor.
- Also moved to permissions (not listed in §4): `GET catalog/admin/items` and catalog, experiences, booking-link and venue-relay writes (`catalog.manage`). `support.controller.ts` is left to the support branch: until it moves to StaffRoute its routes keep `@Roles('admin')`, which nobody holds now, so they are closed to everyone (the route-coverage test lists them as pending).
- `STAFF_ACCOUNT` (admin delete, n8n `user.suspend`) and `SELF_ACTION` on app accounts are gone. App accounts are `roles: ['user']` only (`auth/me` and admin rows); the auth module rewrites a stored former staff role on the next request.

**AI (§7).** `POST admin/ai/test` takes optional `contentId` (slug); the content module answers `content.admin.published-snapshot` (live and not retired) or null → 404 `CONTENT_NOT_PUBLISHED`; content module unreachable → 503 `CONTENT_UNAVAILABLE`. The snapshot (catalog and body JSON, capped at 6000 characters) goes into the user message as read-only reference text; the answer gains `context: { contentId, version } | null`. Audit `ai.test` (target `ai-settings:test`, meta `{ mode, source, provider, draft, contentId?, contentVersion? }`). Tests prove the service asks the bus only for the snapshot and that chat collections do not change.

**Audit (§8).** Unauthenticated events (`staff.login_failed`, `staff.mfa_failed`, `staff.reauth_failed`, `staff.locked`, `staff.bootstrap_owner`) have actor `system` and target `staff:<id>`; unknown usernames are not audited. Other actions: `staff.login` (meta `{ via, status }`), `staff.logout`, `staff.password_change`, `staff.mfa_enable`, `staff.mfa_disable`, `staff.recovery_codes`, `staff.recovery_code_used`, `staff.session_revoke`, `staff.create`, `staff.update`, `staff.disable`, `staff.enable`, `staff.reset_password`, `staff.reset_mfa`, `staff.sessions_revoke`, `role.create`, `role.update`, `role.delete` (target `role:<key>`).

**Environment (§9).** Added `STAFF_LOGIN_RATE_LIMIT` (default 10). Validation: `PANEL_ORIGINS` entries must be exact origins (no path or trailing slash), https in production except `localhost`; `STAFF_SESSION_IDLE_MINUTES` 5..1440, `STAFF_SESSION_MAX_HOURS` 1..168; production refuses `STAFF_COOKIE_SAMESITE=none` with `STAFF_COOKIE_SECURE=false`. The bootstrap variables are read only by the CLI and are not validated at API startup. Support replies use `OUTBOUND_DRIVER` (reconciled with v2.0.0).

**Bootstrap CLI.** `npm run staff:bootstrap-owner` (ts-node) or `npm run staff:bootstrap-owner:prod` (built). Exit 0 and one line with the username; exit 2 with `Refused: …` (missing variable, bad username, display name over 80, password fails the policy, an active Owner exists); exit 1 on other errors. A disabled Owner does not count as active. The Owner is created with `mustChangePassword: false` and no MFA, so the first sign-in is restricted to MFA enrollment.

---

<!-- backend/docs/ADMIN_API.md (main, v2.14.0; STAFF_API.md replaces its Roles, panel Auth and support sections) -->

# Thirdwheel Admin API · shared contract (v1)

Source of truth for the backend builders and the panel builder. All routes sit under `/api/v1`.
Errors use the existing shape `{ statusCode, message, code?, requestId, retryAt? }`. Every 429 has `code: 'RATE_LIMITED'`, `retryAt` and a `Retry-After` header (seconds), exposed to the panel by CORS.
Lists use the existing pagination: query `page` (1-based), `limit` (≤100); response
`{ items, meta: { page, limit, total, totalPages } }` (`Paginated` / `paginate` in `libs/common/src`).

## Staff accounts, roles and permissions (Nov 6: STAFF_API.md)
- **Superseded.** The panel no longer signs in with app accounts. Staff are separate accounts (`staff_accounts`) with a username, password (Argon2id), TOTP for Owners and an HttpOnly session cookie; every admin route needs a permission (`@StaffRoute`), checked on every request from the account's roles (deny by default). Contract, routes, codes and the permission of each route: [STAFF_API.md](STAFF_API.md) §0 to §4 and §10.
- `ADMIN_EMAILS` / `CLINICIAN_EMAILS` grant nothing (a startup warning says so when set); app accounts are `roles: ['user']` only and get 401 `STAFF_SESSION_REQUIRED` on panel routes. Refusals are 403 `INSUFFICIENT_PERMISSION` with `details` (the missing permissions), not `INSUFFICIENT_ROLE`.
- `GET admin/me` is removed: the panel reads `GET staff/auth/session`.
- Actors in logs and views are `staff:<id>` with a display name (`actorName`, `byName`, `*ByName`); rows written before Nov 6 keep their app-user id and email (`actorEmail`, `byEmail`).
- The role names below ("admin", "clinician") describe the v1 contract; read them as the permissions in STAFF_API.md §4 (content approval = `content.approve`).

## Auth for the panel
Superseded by STAFF_API.md §2 (`POST staff/auth/login`, `login/mfa`, `GET staff/auth/session`, `logout`, CSRF header and exact panel Origin on writes). App-user sign-in (email OTP, Google, Apple) is unchanged and grants no panel access.

## Audit
Every admin/clinician/n8n write publishes `audit.recorded` (contract in `admin.contracts.ts`). The admin module stores it.
- `GET admin/audit?actor=&action=&target=&page=&limit=` (`audit.read`) → page of `{ id, actor, actorName, actorEmail, action, target, meta, at }` (`actorName` for `staff:<id>`; `actorEmail` only for entries written before Nov 6 by an app-user id). `actor` matches exactly; `action` and `target` match exactly or as a prefix (`content.`, `user:<id>`, `webhook:`).

## Dashboard
- `GET admin/me`: removed Nov 6 (use `GET staff/auth/session`).
- `GET admin/stats` (`dashboard.read`; each part only with its area's read permission, else null: STAFF_API.md §10) → `{ accounts, signups7d, suspended, couples, plus, grants, content: { live, inReview, changesRequested, retired, needsReview }, safety: { open, openHigh, last24h }, support: { open }, webhooks: { failed24h } }`. Each part comes from its owner via bus requests; a part that fails reads `null`.

## Users & couples (admin module aggregates; owners write)
- `GET admin/users?q=&plan=free|plus|paid_by_partner|cancelled|payment_problem&linked=true|false&suspended=true|false&tag=&from=&to=&page=&limit=` (admin)
  - `q` matches email (contains) OR name (users module). from/to = registration date (ISO date).
  - Row: `{ userId, email, name, createdAt, plan, plus, linked, partner: { userId, name } | null, suspended, tags }`
- `GET admin/users/:id` (admin) → `{ account: AdminAccountRow, profile: AdminProfileView | null, couple: { coupleId, linkedAt, partner: { userId, name, email } } | null, subscription: AdminSubscriptionView | null, safety: { open, total, lastAt }, support: { total, open }, unavailable: ('profile'|'couple'|'subscription'|'safety'|'support')[], withheld: ('safety'|'support')[] }` (`unavailable` names the parts that are null because their owner failed, not because there is nothing; `withheld` the parts left out because the caller lacks `safety.read` / `support.read`)
- AdminSubscriptionView: `{ userId, state, plus, renewsAt, grant: { until, by, note } | null, experiencesUsed, source: 'store'|'admin_grant'|'partner'|'none', verification: 'mock'|'store'|null }`. `source` says where the current Plus comes from (same precedence as the app's state); `verification` says how the store purchase behind it (own or the partner's) was checked: `mock` while the server runs the development receipt verifier (`mock:<product>:<transaction>`, no App Store or Play check), `store` with a real adapter, null when no store purchase is involved. Show `mock` as unverified. No revenue or billing figures.
- `POST admin/users/:id/sign-out` (admin) → `{ ok: true }` (revokes refresh tokens, bumps token version)
- `POST admin/users/:id/suspend` `{ reason (1..300) }` → AdminAccountRow. Also signs out.
- `POST admin/users/:id/unsuspend` → AdminAccountRow
- `PUT admin/users/:id/tags` `{ tags: string[] (≤20, each 1..32, [a-z0-9-]) }` → AdminAccountRow
- `POST admin/users/:id/plus` `{ days: 1..365, note?: ≤200 }` → AdminSubscriptionView. Plus by admin grant until now+days; follows the existing "one plan covers both partners" rule; emits `subscription.changed`. No trial concept.
- `DELETE admin/users/:id/plus` → AdminSubscriptionView (ends the admin grant now)
- `POST admin/users/:id/unlink` → `{ unlinked: boolean }` (same path as the person ending the relationship: `couples.unlink`)
- `DELETE admin/users/:id` `{ confirmEmail }` (must equal the account email, else 400 `CONFIRM_MISMATCH`) → `{ deleted: true }`. Same erase path as self-deletion (`account.deletion_requested`). (Nov 6: `STAFF_ACCOUNT` and `SELF_ACTION` are gone; staff are not app users.)

## Safety (metadata only, never text or matched words)
App → API:
- `POST safety/signals` (user) `{ kind: 'crisis'|'safety'|'heat', surface: 'third-ear'|'quiz'|'answer'|'other', helplineShown: boolean }` → 202 `{ ok: true }`. Throttle 30/hour/user. Extra fields rejected (global whitelist pipe).
Server side: `chat.risk_detected` → flag with surface `third-ear-server`. Owner, 7 Dec (Third Ear simplified): the server no longer writes heat flags (`chat/pause` is gone); `kind: 'heat'` stays valid from older app builds and in the filter.
Folding: same user + kind with an open flag whose lastAt is within 10 min → `count++`, `lastAt` updated, no new event.
Levels: crisis high, safety medium, heat low. Retention: deleted 180 days after lastAt (TTL), and on account deletion. Included in the person's data export (kind, level, surface, dates, status; staff notes included).
Panel (`safety.read` for reads, `safety.handle` for review, notes and escalate; every list and detail view writes an audit entry `safety.view`, never text):
- `GET admin/safety/flags?status=open|reviewed|escalated&level=&kind=&surface=third-ear|third-ear-server|quiz|answer|other&userId=&from=&to=&page=&limit=` → page of SafetyFlag (every filter runs on the server; an unknown surface is 400)
- `GET admin/safety/flags/:id` → SafetyFlag
- `POST admin/safety/flags/:id/review` `{ note?: ≤2000 }` → SafetyFlag (status reviewed)
- `POST admin/safety/flags/:id/notes` `{ text: 1..2000 }` → SafetyFlag
- `POST admin/safety/flags/:id/escalate` `{ note?: ≤500 }` → SafetyFlag (status escalated; event `safety.flag_escalated`)
- `GET admin/safety/summary` → `{ open, openHigh, openMedium, openLow, last24h, last7d }`
SafetyFlag: `{ id, userId, userEmail, kind, level, surface, helplineShown, count, status, firstAt, lastAt, notes: [{ id, by, byName, byEmail, text, at }], reviewedBy, reviewedByName, reviewedAt, escalations: [{ by, byName, at, note }] }` (`by` = `staff:<id>`; `byEmail` only for notes written before Nov 6)

## Reports (SAFE-02, user reports; API on the app repo's `release/1.0.1-rc-integration`, not deployed yet)
Source of truth: the app repo's `backend/apps/api/src/modules/reports/` and `docs/release-readiness/PANEL_HANDOFF_SAFE-02.md`. Today's production API answers 404 on these routes; the panel shows its error state.
Permissions: `reports.read` (list, summary, detail), `reports.act` (status moves, notes). Built-in: Owner, `safety_reviewer` and `user_moderator` hold both. Missing: 403 `INSUFFICIENT_PERMISSION`.
- `GET admin/reports?status=open|in_review|actioned|dismissed|closed&target=&reason=&ai=true|false&reportedUserId=&reporterId=&from=&to=&page=&limit=` → page of ReportListItem. With a status: oldest first (a queue); without: newest first. Never carries reported text or the reporter's note. Audited `reports.view`.
- `GET admin/reports/summary` → `{ open, in_review, actioned, dismissed, closed }` (queue tabs and the nav badge; admin/stats has no report counts).
- `GET admin/reports/:id` → ReportDetail (list item + `reporterEmail`, `reportedEmail`, `snapshot: { text, context, note } | null`, `snapshotPurged`, `aiMeta`, `history`, `staffNotes`, `retention: { snapshotPurgesAt, recordDeletedAt }`). 404 `REPORT_NOT_FOUND`. Audited `reports.view`.
- `POST admin/reports/:id/status` `{ status, outcome?, note? ≤2000, expectedVersion }` → ReportDetail. Moves: open → in_review | actioned | dismissed; in_review → actioned | dismissed; actioned | dismissed → closed. `outcome` required with actioned (`content_removed`, `account_warned`, `account_suspended`, `couple_unlinked`, `ai_review`, `other`). 409 `INVALID_TRANSITION`, 409 `REPORT_STALE` (panel reloads and says "Someone changed this report. Reload it and try again."), 400 `OUTCOME_REQUIRED`. The outcome is a record only: suspend, unlink or delete from the user page.
- `POST admin/reports/:id/notes` `{ text: 1..2000 }` → ReportDetail. 400 `INVALID_NOTE`. Staff only.
Retention (owner decision SAFE-02): snapshot purged 90 days after the first resolve (actioned or dismissed), record 365 days after; unresolved = "Kept until resolved".
Not built (no API): a duplicate-subscription indicator, an AI re-consent warning, an SLA. Never notify the reported person or tell the reporter the outcome.

## Content (Release 1 quizzes, games, Do cards; clinician gate)
Item (admin/clinician view):
```
ContentItem {
  id, code, pillar: 'quiz'|'play'|'do', kind,
  live: ContentSnapshot | null, liveVersion: number, livePublishedAt, liveApprovedBy,
  liveSeeded: boolean, liveApprovalLabel: string | null,   // seeded = approver id 'workbook': NOT a sign-off in this system
  draft: { snapshot: ContentSnapshot, state: 'editing'|'in_review'|'changes_requested', note: string|null, by, at, source: 'panel'|'n8n' } | null,
  retired: boolean,
  rev: number,                       // send back as expectedRev on every write
  provenance: Provenance | null,     // seeded items only
  needsReview: boolean,              // live has parts no clinician has reviewed here
  heldMatch: { reasons: [{ field: 'title'|'category'|'world'|'sub', value, held: { type, world, item, why } }] } | null,
  limits: { template: LimitBoard | null, issues: (LimitIssue & { blocksApprove: boolean, live: boolean })[], blocksApprove: boolean },  // "Content panel limits" below
  createdAt, updatedAt
}
Provenance {
  source: 'release1-bundle',
  cleared: string[],                                  // parts that are the workbook's word for word
  flagged: { part, reason }[],                        // what the seed analysis found (never changes)
  needsReview: { part, reason }[],                    // what still needs a clinician for live
  notes: string[],                                    // screen labels, default slider ends, trimmed design notes
  clearedBy: { by, byEmail, at, version, via: 'approved'|'rollback'|'migration' } | null
}
ContentSnapshot { catalog: CatalogFields, body: { intro?, cards?: Card[], steps?: DoPlanStep[], deck?: object, howYouPlay?: 'One phone'|'Two phones', howItPlays?, how?, safety?, need?: string[], followUp? } }
```
`CatalogFields` = the Explore row (`CatalogEntry` in `backend/apps/api/src/modules/explore/domain/release1.ts`): title, meta, emoji?, where[], category, sub?, minutes, duration, vibes[], play?, only?, price, type?, sensitive?, scoring?, screen?, code?… (`id`, `kind`, `pillar`, `code` inside it are always the item's; the server sets them.)
Explore lists a live item only when its catalog has string `title`, `meta`, `category` and `duration`, number `minutes`, and arrays `where` and `vibes` (`liveEntry`, 7 Dec); a live item missing one still counts as live but never reaches the app. The panel always writes `meta` (empty when there's no count or time), `duration` (from the minutes, like "5 min", when no time was entered) and `vibes` (empty) on every import and save (`src/features/content/lib/listing.ts`).
`Card` = a workbook card (`src/features/cards/content/workbook.ts` in the app) without `n` (array order is the card order): text, intro?, secondary?, followUp?, softCheck?, early?, pick?, label?, scale?, item?, items?, list?. Steps are `DoPlanStep` (`src/features/cards/content/doSteps.ts`: title, body, minutes?, swapAt?, lead?, swap?), the source the Do screens build their steps from.
Which body field plays (the seed follows it, the app reads it): `type-*` kinds play `deck` (the `TYPE_IDEAS` deck, with `howYouPlay`, and for games `howItPlays` and `safety`); `quiz-turn` and `quiz-deck` play `cards`; `do-home` and `do-outside` play `steps` with `intro` (the card's blurb) and `need`; Draw Me in 30 and Phone Stack carry the workbook's `how` and `safety`. Every item has `followUp` (the workbook's follow-up chip).
Views also carry `liveApprovedByName`, `draft.byName`, `provenance.clearedBy.byName`, versions `approvedByName` / `byName` and changes `byName` (staff display names, Nov 6), and `liveApprovedByEmail` / `draft.byEmail` / `*ByEmail` for entries written before staff accounts. Seeded content: 170 items (110 quizzes, 28 games, 32 Do cards); venues and shelf games are not content.

**Seeded approval is not a sign-off.** The seed stores approver id `workbook` (kept for compatibility) and version action `seeded`. Views add `liveSeeded` / version `seeded: true` and the label "Seeded from the Release 1 bundle, not a sign-off in this system". Provenance (generated by `backend/scripts/content-provenance.cjs` into `content/domain/content.provenance.ts`) says which parts are the workbook's and which were written elsewhere: `steps` (Do blurb, What you need and steps an AI wrote from research notes, `doSteps.ts`: 30 items), `cards.options` / `deck.options` (answer options set by hand in `scripts/release1-workbook.py` PICK / SCALE / ITEM: 18 items), `deck` (deck lines written in the app's `play/types/content.ts`, including the trivia games' sample answers: 23 items). 70 of 170 items need clinical review. Parts named: `followUp`, `cards`, `deck`, `how`, `howItPlays`, `safety`, `steps`, `cards.options`, `deck.options`.
**Clearing the flags (simplest honest rule).** Any approve after a submit clears `needsReview` for the whole item (the clinician approved the whole snapshot); the change log entry `approved` names the clinician (`by`) and lists `meta.clearedReview`, and `provenance.clearedBy` records who, when and which version. A rollback to a seeded version (approver `workbook`) brings the flags back (`meta.restoredReview`); a rollback to a clinician-approved version clears them (`via: 'rollback'`). Migration `20261105-01-content-provenance` backfills existing databases (`via: 'migration'` when live was already clinician-approved). The app ignores provenance.

Panel routes (read: admin or clinician; write: as noted):
- `GET admin/content?pillar=&q=&state=live|editing|in_review|changes_requested|retired&category=&type=&only=&needsReview=true|false&page=&limit=` → page of ContentSummary `{ id, code, pillar, kind, title, category, type, only, liveVersion, draftState, retired, rev, needsReview, held, limitBlocks, updatedAt }` (`limitBlocks`: content limits that would refuse approving the current draft, 0 without a draft)
- `GET admin/content/limits` (`content.read`) → ContentLimitsSpec `{ version, source, templates: TemplateLimits[] }`: the content panel limits per Figma template (see "Content panel limits" below). Static; the panel builds its form hints and inline checks from it.
- `GET admin/content/limits/report` (`content.read`) → `{ version, items: [{ id, code, pillar, title, template, liveVersion, errors, advice, issues: string[] }] }`: live content (published, not retired) that breaks its template's limits. Read-only: nothing is unpublished.
- `GET admin/content/facets` → `{ categories: string[], types: string[], kinds: string[] }`
- `GET admin/content/:id` → ContentItem
- `POST admin/content` (admin) `{ id (slug), code?, pillar, kind, snapshot }` → ContentItem (new, draft editing). 409 `CONTENT_EXISTS`.
- `PUT admin/content/:id/draft` (admin) `{ snapshot, expectedRev }` → ContentItem. Creates the draft from live when none; editing an in_review or changes_requested draft moves it back to editing. Content limits never refuse a save: they come back as warnings in `limits`.
- `DELETE admin/content/:id/draft?expectedRev=` (admin) → ContentItem
- `POST admin/content/:id/submit` (admin) `{ note?, expectedRev }` → in_review
- `POST admin/content/:id/approve` (clinician) `{ note?, expectedRev, acknowledgeHeld? }` → draft becomes live, liveVersion+1, version saved, event `content.published` (action published). `expectedRev` is the revision of the draft the clinician reviewed. 409 `NOT_IN_REVIEW`, `CONTENT_CONFLICT`, `DECK_TOO_SHORT` (a new-board deck under 5 distinct cards; the Spin wheel (3 to 8 slices) and Rock paper scissors (no list) have only their own limits), `CONTENT_LIMIT` (the draft breaks its template's limits; `details: string[]` one `field: message` line each, `issues: LimitIssue[]` the same, structured), `HELD_CONTENT` (the draft matches the held list and `acknowledgeHeld: true` was not sent; `details` name the matches). Checked in that order, after the clinician gate. Change log `meta`: `selfApproved: true` when the approver is the draft's last editor, `acknowledgedHeld: true`, `clearedReview: string[]`. The same flags go into the audit event.
- `POST admin/content/:id/request-changes` (clinician) `{ note (required), expectedRev }` → changes_requested
- `POST admin/content/:id/unpublish` (admin) `{ expectedRev }` → retired (hidden from the app and Explore). Event action unpublished. 409 `NOT_PUBLISHED` for an item that was never approved (discard its draft instead).
- `POST admin/content/:id/restore` (admin) `{ expectedRev }` → not retired. Event action restored. 409 `NOT_PUBLISHED` when there is no approved version to show.
- **Server `561eda46` (7 Dec, not deployed; panel branch `feature/content-delete-moved`):** `DELETE admin/content/:id?expectedRev=` (permission `content.delete`: Owner and Content editor, not Content reviewer) → 204. Only for a record that isn't live (unpublished, or never approved); 409 `CONTENT_LIVE` for a live one (unpublish first), 409 `CONTENT_CONFLICT` as for any write. The draft goes too; the change log and versions stay, so the app's past play history still resolves; the id and code are free again at once. The change log keeps a `deleted` entry (`meta.deleted: { code, pillar, kind }`); old versions are kept aside under `<id>~deleted~<time>` and a new record with the id starts at v1. A once-live deleted id stays in `content/published` `retired` until a new record with it goes live. Audit `content.delete` with code, pillar, kind, liveVersion, retired, draftState. The panel hides Delete until the session carries `content.delete`.
- `GET admin/content/:id/versions` → `[{ version, publishedAt, approvedBy, approvedByEmail, action: 'published'|'rolled_back'|'seeded', note, by, byEmail, from, seeded, approvalLabel }]` (newest first; a rollback keeps the original approver in `approvedBy`, `by` is the admin who rolled back, `from` the version that went live again)
- `GET admin/content/:id/versions/:version` → `{ version, snapshot, … }`
- `POST admin/content/:id/rollback` (admin) `{ version, note?, expectedRev }` → live = that (already approved) snapshot as a new version (action rolled_back). Event action rolled_back. 409 `ALREADY_LIVE` for the live version, 404 `VERSION_NOT_FOUND`.
- `GET admin/content/:id/changes?page=&limit=` → page of `{ action, by, byEmail, note, at, meta: { version?, summary?: string[], state?, selfApproved?, acknowledgedHeld?, clearedReview?: string[], restoredReview?: string[], movedFrom?: { pillar, kind }, deleted?: { code, pillar, kind } } | null }` (action `deleted` too), newest first. `summary` names what changed ("catalog.title", "body.cards: 2 changed, 1 added"), never the text.
- `POST admin/content/import` (admin) `{ items: ContentImportItem[] (≤200), note?, dryRun? }` → ContentImportResult `{ created, updated, rejected, results: [{ id, status: 'created'|'updated'|'rejected', reason?, details?, replacedDraft?, held?, limits?, matchedCode?, askedId?, movedFrom? }], dryRun }` (`limits`: the content limits the imported draft breaks, `field: message` lines; a warning: the draft still lands in review, and approval refuses it until they are fixed) (drafts in review, never live). `dryRun: true` checks every item exactly as a real import would (validation, pillar and kind of an existing id, ids listed twice, held list) and writes nothing; the panel uses it for its preview. `replacedDraft` on an update is the draft state that import replaces (null = none). The panel imports JSON only: the workbook is an .xlsx converted by `scripts/release1-workbook.py` (product decision: no xlsx import in the panel).
Validation: snapshot JSON ≤ 256 KB; card text 1..1000 (≤ 100 cards); title 1..120; where ⊂ anywhere|home|out|outside|apart (non-empty); minutes 1..10080 (a week: the seeded week-long Do cards are 10080, so 600 would reject them); step title 1..200 and body 1..1000 (≤ 30 steps); every other string ≤ 1000; `type-*` kinds need a `deck` with a `type`, `quiz-turn` and `quiz-deck` need at least one card. Id: slug `[a-z0-9][a-z0-9-]{0,79}`; code like `Q-1-01`. Rejected with 400 `INVALID_CONTENT` and `details: string[]` (passed through by the error filter).
**Concurrency (client controlled).** Every item view and summary carries `rev`, bumped on every write. Every write on an item (PUT and DELETE draft, submit, approve, request-changes, rollback, unpublish, restore) requires `expectedRev` (400 without it); when the item's `rev` differs, 409 `CONTENT_CONFLICT` with `details: ['rev: you had N, the item is at M']` and nothing changes. Create and import do not take it (an import replaces the draft by design; n8n has no revision to send).
**Held content.** `heldMatch` compares the current snapshot's catalog with the workbook's "Not in this release" sheet (`HELD_CONTENT`, generated from the app's `WB_HELD`): a title containing a held item's name ("Repair walk, 20 minutes"), or a category / world / sub naming Clear the air (`clear-air`, `clear-the-air`). Held rows have no codes, so codes are not matched. Summaries carry `held`. Approve then needs `acknowledgeHeld: true`; nothing is ever published automatically.
Other errors: 404 `CONTENT_NOT_FOUND`, 409 `CONTENT_CONFLICT` (someone else changed the item first: reload), 409 `NO_DRAFT` (discard or submit without a draft), 409 `ALREADY_IN_REVIEW`, 403 `CLINICIAN_ONLY` (also checked in the domain), 400 `NOTE_REQUIRED`, 409 `ALREADY_RETIRED` / `NOT_RETIRED`, 409 `PILLAR_MISMATCH` (an import can't change an item's pillar or kind). Server `561eda46` (7 Dec, option a, not deployed): an import of a record that isn't live (unpublished or never approved) takes the file's pillar and kind; its result carries `movedFrom: { pillar, kind }` (the old ones, also in a dry run) and the change log entry `meta.movedFrom`. A live record still answers 409 `PILLAR_MISMATCH`. Restore and rollback refuse a snapshot of the old pillar or kind (409 `PILLAR_MISMATCH`): approve the moved draft first.
Notes: approving a draft of a retired item updates live but keeps it hidden (not in `content/published` items, not in Explore; the event carries `retired: true`). An account with both roles may approve its own draft (not decided by the product owner; recorded as `selfApproved`). The panel list sorts by pillar, code, id; `title`, `category`, `type`, `only` come from the draft when there is one, else live. `POST admin/content/import` from the panel stores `source: 'panel'`; n8n's `content.import` stores `source: 'n8n'`.
App routes:
- `GET content/manifest` (user) → `{ revision, updatedAt }` (global counter that goes up on every publish / rollback / unpublish / restore)
- `GET content/published?since=<revision>` (user) → `{ revision, items: PublishedContentItem[], retired: string[] }` (items whose live changed after `since`; since=0 returns everything that differs from the bundled seed: versions after the seed, items made in the panel and approved (their version 1), restored items, plus all retired). Each item stores the revision its live state last changed at; the revision is read before the items, so a publish racing the read is fetched again next time.
Seed: migration `20261104-01-seed-content` loads the bundled Release 1 content (generated `content.data.ts`) as live version 1 (`approvedBy: 'workbook'`, action seeded). Insert-only: never overwrites an existing item.

## Content panel limits (batch 2 handover, row 3; Nov 19)

Owner, Nov 19: the limits are ours to set; hard limits are what a board needs to play plus the 5-card rule, Figma's ideal sizes are advice.

Version `2026-11-21.1` (`CONTENT_LIMITS_VERSION`; round 2, 21 Nov: a Cook together item needs an ingredients list and 2 or more steps, both **strict**; 20 Nov handover rows 4.2 to 4.4: no option icon on Pick one, Something else read from `body.ownAnswer`, the Fill the blank skip pair deleted; owner answers, Nov 20: the Partner picks board needs 5 prompts (answer 2) and every quiz needs its description (answer 4), both **strict**). In the table, **error** refuses approval (409 `CONTENT_LIMIT`) and **advice** only warns; a rule with no label is an error (the detail page rules are advice, except the required quiz description). Quiz decks (`QUIZ_DECK`): error 5 to 20 cards, advice 8 to 15 (Figma's ideal).

**Source.** The handover asks for a "Content panel limits" note on the first frame of each template (Figma file `9LtIKRlz23eCyhh9HarWzd`, page `1775:7`, rows Quiz 2087:9809, Games 2087:9810, Play 2087:9811, Do 2087:9812). On Nov 19 those notes were not on the page (no node named or reading "Content panel limits", and 2087:9811 does not exist). The rules below come from what the page does carry: the content matrix "Content to enter (per card / deck)" table `1959:11793` (fields, count per deck, spicy version, fixed labels), the content matrix `1816:18349` (modes, spicy, ends on) and each template's tag row (`Tags · <template>`, 2087:*: type, modes, skins). Code: `content/domain/content-limits.ts` (`CONTENT_LIMITS`, served by `GET admin/content/limits`). When the notes land, update that file and this table together.

**How it works.**
- Each content item plays one board (`boardOf`, the same rules as the app's `src/features/session/content/variants.ts`): a new-board `body.deck.type` names it; G-1-03 → Swipe to choose, G-1-07 → Act It Out deck, G-1-06 → Draw It; Quiz 4 → Pick one, V-TX → Open answer, V-NH → Never have I ever, V-YNM → Hold the heart (Spicy decks on the spicy skin, the others on the light skin, 19 Nov part 2 row 2.3; Kids Q-6-05 keeps its own screen); Play 9 → Shelf; Do `sub: Cook together` → Cook together; Do 3 / `do-outside` → Outdoor; G-2-02, G-4-04, screen V-RU and decks V-2T / L-WJ → Partner picks. Anything else has no template and no limits (the other Release 1 formats keep their own rules), except a quiz's description: a quiz on no board is checked for it alone, as `template: detail-page`.
- `error` rules: warnings while editing (item `limits`, import `limits`), refusal at approve (409 `CONTENT_LIMIT`). `advice` rules: always warnings. The shared detail page rules (one-line description; on quiz boards, a number in the description must be the card count) are advice on every quiz and game board.
- **Strict rules (owner answers, Nov 20).** A Partner picks deck under 5 prompts and a quiz without a description are refused at approve even when live already has the problem (`strict: true` on the rule and the issue; never `live`-grandfathered), so such content never ships. Nothing live is unpublished: the report lists it, and the app hides Partner picks decks under 5 prompts by code (`RELEASE1_HIDDEN_CODES`, reason `below-limit`: G-2-02 and G-4-04 today; in production only, development and preview play them with app-side dummy prompts) and shows no description block while a quiz has none.
- **Existing content is never unpublished.** Approval is refused only for problems the baseline doesn't already have as badly: the same field and rule, on the same board, not further outside the limit, goes through (`live: true` on the issue). The baseline is live, or, for a Release 1 item held for review in production (never live), the bundled snapshot it was seeded from. Content made in the panel, imported or drawn on Figma has no baseline: every limit applies. `GET admin/content/limits/report` lists what live content breaks.
- `LimitIssue` = `{ field (concrete path, e.g. body.cards[3].pick), rule: 'count'|'setting'|'required'|'fixed'|'blank'|'one-line'|'number-matches-count'|'spicy', severity: 'error'|'advice', message, min?, max?, actual?, values?, strict? }`. Spicy = `catalog.only: 'spicy'` or `catalog.category: 'spicy'` (issue field `catalog.only`).
- `TemplateLimits` = `{ template, name, row: 'quiz'|'games'|'play'|'do', section (Figma node), kind: 'board'|'flow-part', type (tag), appliesTo, modes: ('together'|'later'|'solo'|'bothPhones')[], spicy: 'never'|'only'|'allowed', skins: ('light'|'spicy')[], ending, fields: FieldLimit[], fixed: string[] (labels the app fixes), notInModel: string[] (fields Figma lists that the content model doesn't carry yet) }`. `FieldLimit` = `{ field, alt?, label, rule, min?, max?, minFrom?, values?, ordered?, optional?, skipWhen?, countOf?, strict? (never grandfathered), oneText? (count: one text where the list goes counts as one), severity, figma (the Figma wording) }`. The report row's `template` may also be `detail-page` (a quiz on no board).

Modes: T = Together on my phone, L = Me now, Alex later, S = Just me, B = Together on both phones.

| Template (row · Figma) | Board: what plays it | Field | Rule | Modes | Spicy | Skins | Ends on |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Detail page (Quiz · 1779:312), flow part | every quiz and game | `body.intro` | advice: one line; quiz boards: any number is the card count | T L S B | as the item | light, spicy | the board |
| | every quiz (pillar `quiz`, any board or none) | `body.intro` (or `body.howItPlays`) | error, strict: required (owner answer 4; the app hides the block until it's filled) | | | | |
| Pick one (Quiz · 1779:318) | `pick-one`: Quiz 4 (quiz-turn) | `body.cards` | error: 5 to 20 questions; advice: 8 to 15 | T L S | allowed | light, spicy | Finished → Result page → Explore |
| | | `body.cards[].text` | required | | | | |
| | | `body.cards[].pick` | exactly 3 options (a `scale` card is skipped); labels only, the app numbers them 1, 2, 3 (no icon, row 4.2) | | | | |
| | | `body.ownAnswer` | optional boolean, no limit rule: `false` hides “Something else” (the last option card); missing = on (row 4.3) | | | | |
| Fill the blank (Quiz · 1775:8) | `fill-the-blank` deck | `body.cards` | error: 5 to 20 statements; advice: 8 to 15 | T L S | never | light | Finished → Result page → Explore |
| | | `body.cards[].text` | required; the blank marked `___` exactly once | | | | |
| | | `body.deck.words` | fixed, in order: Always · Usually · Sometimes · Rarely · Never (if present) | | | | |
| Hold the heart (Quiz · 1779:316) | `hold-the-heart`: V-YNM (not Kids Q-6-05) | `body.deck.cards` | error: 5 to 20 statements; advice: 8 to 15 | T L S | allowed | spicy, light | Finished → Result page (3 states) → Explore; no Hold the heart result and no matches-only setting (row 2.3) |
| | | `body.deck.cards[].text` | required | | | | |
| You or Me · Swipe to choose (Quiz · 1779:317) | `swipe-to-choose` deck, G-1-03 | `body.cards` (G-1-03: `body.deck.rounds`) | error: 5 to 20 statements; advice: 8 to 15 | T L S | never | light | Finished → Result page → Explore |
| | | `body.cards[].text` (`body.deck.rounds[].q`) | required | | | | |
| | | `body.deck.answers` | fixed set: `{me}` · `{p}` · Both · Neither (if present) | | | | |
| You or Me · Spin the bottle (Quiz · 1779:317) | `spin-the-bottle` deck | `body.cards` | error: 5 to 20 statements; advice: 8 to 15 | T L S | only | spicy | Finished (spicy) → reveal page |
| | | `body.cards[].text` | required | | | | |
| | | `body.deck.answers` | fixed set: Both · `{p}` · Neither · `{me}` (if present) | | | | |
| Never have I ever (Quiz · 1784:9876) | `never-have-i-ever`: V-NH | `body.deck.statements` | error: 5 to 20 statements; advice: 8 to 15 (a spicy deck is its own deck, same count) | T L S | allowed | light, spicy | Finished → Result page → Explore |
| | | `body.deck.statements[].q` | required | | | | |
| Open answer (Quiz · 1782:2224) | `open-answer`: V-TX | `body.deck.questions` | error: 5 to 20 questions; advice: 8 to 15 | T L S | allowed | light, spicy | Finished → Result page → Explore |
| | | `body.deck.questions[].q` | required | | | | |
| Open answer › Partner picks (Quiz · 1782:2224, 2097:12107) | `partner-picks`: Two Truths & a Lie G-2-02, Pick-up Duel G-4-04, Posting us online Q-5-15 (V-RU) | `body.deck.prompts` (else `body.deck.prompt` = 1, `body.deck.scenarios`, `body.cards`) | error, strict: at least 5 prompts (owner answer 2: three lines each from the starter, one pick each from the other, "1 of 5") | T L | allowed | light, spicy | Finished → Result page → Explore |
| Result page (Quiz · 1772:8663), flow part | every quiz | none | fixed copy; question text reused | T L S | as the quiz | light, spicy | Done → Explore |
| Card deck (Games · 2060:65198) | `pick-a-card` deck | `body.deck.cards` | error: at least 5 (a deal shows 3); advice: at least 12 (the first four deals never repeat a card) | T B | never | light | Finished (“Deck done.”) → Explore |
| | | `body.deck.cards[].tag`, `[].text` | required | | | | |
| | | `body.deck.deal`, `body.deck.rounds` | settings: exactly 3 a deal, exactly 9 deals (if present) | | | | |
| | | `body.deck.decks[].words` | at least 6 (Act It Out: 6 cards; if present) | | | | |
| Card deck · Act It Out deck (Games · 2060:65198) | `act-it-out`: G-1-07 | `body.deck.prompts` | at least 6 cards | T B | never | light | Finished → Explore |
| | | `body.deck.prompts[].answer` | required | | | | |
| Scratch (Games · 1779:314) | `scratch-and-do` deck | `body.deck.dares` | error: at least 5 dares; advice: at least 8 (one session) | T B | never | light | Finished → Explore |
| | | `body.deck.dares[].tag`, `[].text` | required (badge and dare) | | | | |
| | | `body.deck.headline`, `body.deck.revealed` | fixed: “What’s under the foil?”, “Here’s your mission.” (if present) | | | | |
| Spin wheel (Games · 2060:65196) | `spin-and-play` deck | `body.deck.slices` | 3 to 8 (handover 19 Nov part 2, row 3.2: the wheel draws as many equal slices as the deck has; not counted by `DECK_TOO_SHORT`) | T B | never | light | Finished → Explore |
| | | `body.deck.slices[].label`, `[].prompt` | required | | | | |
| | | `body.deck.spins` | setting: exactly 8 (if present) | | | | |
| Slots (Games · 2060:65197) | `date-slots` deck | `body.deck.reels` | exactly 3 | T B | never | light | Finished → Explore |
| | | `body.deck.reels[].label` | required | | | | |
| | | `body.deck.reels[].words` | exactly 6 each (18 words) | | | | |
| | | `body.deck.pulls` | setting: exactly 10 (if present) | | | | |
| Timer challenge (Games · 2060:65199) | `beat-the-clock` deck | `body.deck.challenges` | at least 1, and at least `body.deck.rounds` (one per round) | T B | never | light | Finished (“Clock beaten.”) → Explore |
| | | `body.deck.challenges[]` | required | | | | |
| | | `body.deck.seconds` | setting: exactly 60 (if present) | | | | |
| Draw & guess (Games · 1779:315) | `draw-it` deck, G-1-06 | `body.deck.words` | at least 6 (3 each; decoys come from the same deck) | T B | never | light | Final score → Explore |
| | | `body.deck.words[]` | required | | | | |
| Rock paper scissors (Games · 2060:65201) | `rock-paper-scissors` deck | none (handover 19 Nov part 2, row 3.3: no dare list; the round's winner writes the dare in the game) | | T B | never | light | Final score → back to where the game started |
| Finished & Final score (Games · 1779:319), flow part | every game | none | fixed copy and score rules (head-to-head: only the winner) | T B | as the game | light, spicy | Back to where the game started; Our league updates in the background (no League updated screen, row 3.1) |
| Shelf log (Play · 1786:16884) | `shelf`: Play 9 | none in the model | no spicy version | T (offline) | never | light | Saved to Our league, back on the game (no League updated screen) |
| Cook together (Do · 1782:2225) | `cook-together`: sub Cook together | `body.ingredients` (else `body.need`) | at least 1, **strict** (round 2 D61) | T B | never | light | How was it? (At home) |
| | | `body.steps` | at least 2, **strict** (round 2 D66) | | | | |
| | | `body.steps[].body` (else `.text`) | required | | | | |
| Outdoor (Do · 1816:38089) | `outdoor`: Do 3, do-outside | none in the model | no spicy version | T (in person) | never | light, spicy | Celebration on the next open (How was it? · Outdoor) |
| Activity end (Do · 1816:74523), flow part | Outdoor and Cook together | none | fixed copy | T B | never | light, spicy | Saved to Us › Past |

Fields Figma lists that the content model doesn't carry yet (`notInModel` per template, never validated): overline direction (Hold the heart), helper line and sticker (Open answer), heroes and library images, Shelf quick rules, tags, score setup and game slot, Cook serves, difficulty, ingredients, tools, step roles and chat prompts, Outdoor place, budget, distance, vibe, what to bring, best time, tips, location and booking link, the How was it? activity noun, How it works steps per mode. Draw It (G-1-06) has no word list in the content (the words live in the app), so it is reported as `body.deck.words: at least 6 words, has 0`.

**Ambiguous in Figma (decided here, open for the designer).** Hold the heart: the content table says Spicy only, the tag row shows Spicy skin and Light skin, and a "Light skin · non-spicy decks" row (2074:8058) exists: spicy `allowed`; since 19 Nov part 2 (row 2.3) the light Bucket List decks play it too and end on the shared Result page (no "Result: matches only" field: the light skin has no matches-only setting). Outdoor: the content table says no spicy version (Out hides Spicy), the tag row shows Spicy skin: spicy `never`, skins light and spicy (the end screens). Rock paper scissors: no dare list since the 19 Nov part 2 handover (row 3.3; was 5 dares required, 10 advice). Card deck: "3 cards per deal × 9 deals" doesn't say how many distinct cards: 5 required, 12 advice (owner, Nov 19). Cook together "6 steps per recipe (sample)" is not a limit. Pick one "3 options (always)" also covers Release 1 cards with 2 or no options (the app pads them today); they stay live and go through approval unchanged, but a new card needs 3.

## Weekly questions (owner, 10 Dec; panel Content › Weekly questions)

Server `327345d3`, deployed 11 Dec; panel `src/features/weekly-questions`. The bank One question a week draws from: the built-in questions (`source: 'built-in'`) and the ones made in the panel (`source: 'panel'`, key `panel_<12 hex>`) in one list.

- `GET admin/weekly-questions` (`content.read`) → `{ groups: [{ key, label, depth, minStage, unlockAfterDays, hint }], questions: [{ key, group, groupLabel, text, only, active, source, order, updatedAt }], counts: { total, live, off } }`
- `POST admin/weekly-questions` (`content.edit`) `{ group, text, only? }` → 201 the question, off
- `POST admin/weekly-questions/import` (`content.edit`) `{ questions: [1..100] }` → 201 `{ created }`, all off; all or nothing
- `PATCH admin/weekly-questions/:key` (`content.edit`) → the question; only a panel question that is off
- `POST admin/weekly-questions/:key/publish` (`content.approve`) and `/unpublish` (`content.unpublish`) → the question, on or off
- `DELETE admin/weekly-questions/:key` (`content.delete`) → 204; only a panel question that is off

`group` is one of `appreciation`, `know_me`, `feeling_close`, `dreams`, `repair`, `closeness_fun`; `only` is `kids_home`, `long_distance`, `blended` or null (every couple); `text` is 1 to 140 characters, one line, not in the bank yet (ignoring letter case, curly quotes and spacing).
Errors: 400 `INVALID_QUESTION` (`details`, `questions[i].field: …` on import), 409 `QUESTION_TAKEN`, 409 `QUESTION_LIVE` (turn it off first), 409 `BUILT_IN_QUESTION`, 404 `QUESTION_NOT_FOUND`. Audit `weekly-question.create|update|publish|unpublish|delete`, target `weekly-question:<key>` (never the text).

## AI engine (admin; clinician read-only)
- `GET admin/ai/settings` → `{ current: AiRuntimeSettings, defaults: { provider, anthropic, openai, prompts: { modes: Record<mode,string>, quizStyle: string }, supports: { temperature: { anthropic: false, openai: true } } }, keys: { anthropic: boolean, openai: boolean }, modes: string[], locked: { chatRules: string, chatOutput: string, quizRules: string } }`. Before any save `current` is the environment's settings with `version: 0`. `supports` says which client takes a temperature (the Anthropic client takes none; effort is its control).
- `PUT admin/ai/settings` (admin) `{ provider, anthropic, openai, fallbackOnly, prompts, note? }` → AiRuntimeSettings (version+1). 400 `PROVIDER_NOT_CONFIGURED` when the chosen provider (anthropic or openai) has no API key. Prompt text ≤ 1500 chars each; null or blank = default. `prompts.modes` keys must be in `modes` (else 400 `INVALID_AI_SETTINGS`); missing keys are stored as null. `openai.temperature` 0..2 or null. `anthropic.effort` low|medium|high|xhigh|max. `note` ≤ 300. Optional `baseVersion` (integer ≥ 0): the version the change was made on (`current.version` when the page loaded); when another save landed since, 409 `SETTINGS_CONFLICT` and nothing is saved. Without it the save goes over whatever is current, and two saves at the same moment still answer 409 `SETTINGS_CONFLICT`.
- `GET admin/ai/settings/history?page=&limit=` → page of `{ version, updatedAt, updatedBy, updatedByName, updatedByEmail, note, settings }` (`updatedByEmail` only for versions saved before Nov 6) (newest first; `settings` is the full AiRuntimeSettings of that version)
- `POST admin/ai/settings/rollback` (admin) `{ version, baseVersion? }` (409 `SETTINGS_CONFLICT` as for PUT) → AiRuntimeSettings (as a new version, note "Rollback to version N"). 404 `VERSION_NOT_FOUND`; 400 `PROVIDER_NOT_CONFIGURED` if that version's provider has lost its key.
- **Third Ear simplified (owner, 7 Dec; server `94871722`):** `modes` is vent, side, decode, kind, practise, coparent, feelings, needs. `session`, `prep` and `heat` are retired: a save that still sends their keys is accepted and the keys are dropped (any other unknown key is still 400). `POST admin/ai/test` takes those eight or `quiz`; the retired three are 400. The locked chat rules drop "unless writing a prep note" and, like the quiz rules, end with the they/them rule. The panel lists the eight modes plus the quiz result writer.
- `POST admin/ai/test` (`ai.test`) `{ mode, text ≤ 1000, draft?: settings, contentId?: slug }` → 200 `{ source: 'ai'|'fallback'|'risk', reply, latencyMs, provider, model, context: { contentId, version } | null }`. Never reads app-user data and stores nothing; audited as `ai.test` without the text. `contentId` adds that item's published snapshot read-only (404 `CONTENT_NOT_PUBLISHED`, 503 `CONTENT_UNAVAILABLE`); STAFF_API.md §7, §10. `mode` is a Third Ear mode or `quiz` (the quiz result writer). Runs `detectRisk` first (and on the model's reply); nothing is stored. `draft` is validated like PUT. AI off (fallbackOnly, provider none) or a failed or malformed reply → `source: 'fallback'` with an explanation in `reply`. Throttle 10/min.
- Editable: the task line per Third Ear mode and the quiz result style. Locked (returned read-only in `locked`): who Third Ear is, the safety rules, the JSON output contracts, the quiz privacy rules. The AI quiz and game question prompt is not editable.
- Every save and rollback publishes `ai-engine.settings_changed` and `audit.recorded` (actions `ai.settings.update`, `ai.settings.rollback`, target `ai-settings:<version>`).
API keys stay in env and are never returned.

## Integrations (n8n) (admin)
Setup, examples and n8n workflows: [N8N_INTEGRATION.md](N8N_INTEGRATION.md).
Webhooks:
- `GET admin/integrations/webhooks` → `[Webhook]`; Webhook `{ id, name, url, events: WebhookEvent[], enabled, createdAt, lastDeliveryAt, lastStatus: 'delivered'|'failed'|null, secretHint (last 4) }`. `lastStatus` is the outcome of the latest attempt.
- `POST admin/integrations/webhooks` `{ name (1..80), url, events, enabled }` → 201 `{ webhook, secret }` (secret shown once, `whsec_` + 32 random bytes base64url). URL rules (400 `WEBHOOK_URL_INVALID`): http(s) only, no user name or password, ≤ 2000 chars; in production https only and the host must not be or resolve to a loopback, private, link-local, CGNAT, multicast or metadata address (checked again before every attempt; redirects are not followed). `events` may not contain `ping`.
- `PATCH admin/integrations/webhooks/:id` `{ name?, url?, events?, enabled? }` → Webhook
- `DELETE admin/integrations/webhooks/:id` → 204 (its deliveries stay in the log until they expire; queued attempts fail with "The webhook was deleted")
- `POST admin/integrations/webhooks/:id/rotate-secret` → 200 `{ webhook, secret }`
- `POST admin/integrations/webhooks/:id/test` → 200 Delivery (event `ping`, status pending; sent even when the webhook is disabled or not subscribed)
- `GET admin/integrations/deliveries?webhookId=&event=&status=pending|delivered|failed&page=&limit=` → page of Delivery `{ id, webhookId, event, status, attempts, lastStatusCode, lastError, nextAttemptAt, createdAt, deliveredAt, payload }`, newest first
- `POST admin/integrations/deliveries/:id/retry` → 200 Delivery: a fresh run of 6 attempts with the same delivery id, in any status (attempts still queued from the earlier run are dropped). 404 `DELIVERY_NOT_FOUND`.
- Not found: 404 `WEBHOOK_NOT_FOUND`. Every write publishes `audit.recorded` (`webhook.create`, `webhook.update`, `webhook.delete`, `webhook.rotate_secret`, `webhook.test`, `webhook.delivery_retry`; never the secret).
WebhookEvent: `crisis.alert`, `support.ticket.created`, `content.published`, `user.subscription.changed` (+ `ping` for tests only).
Envelope (JSON body): `{ id: 'evt_<random>', type, createdAt, data }`. `id` is shared by every webhook that gets the event; `X-Thirdwheel-Delivery` is per webhook and stays the same across retries (dedupe on it).
Headers: `Content-Type: application/json`, `User-Agent: Thirdwheel-Webhooks/1`, `X-Thirdwheel-Event`, `X-Thirdwheel-Delivery` (delivery id), `X-Thirdwheel-Timestamp` (unix seconds), `X-Thirdwheel-Signature: v1=<hex HMAC-SHA256(secret, `${timestamp}.${rawBody}`)>`.
Retries: 2xx = delivered. Otherwise retry with backoff 1m, 5m, 30m, 2h, 6h (6 attempts total), then failed. Timeout 10 s. Deliveries kept 30 days, and deleted with the account of the person their payload names.
Payload `data`:
- `crisis.alert`: `{ flagId, userId, kind, level, surface, helplineShown, count, at, escalated: boolean, escalatedBy: string|null, note: string|null, panelUrl }` (only high and medium flags, plus every escalation). `panelUrl` = `PANEL_URL/safety/<flagId>`.
- `support.ticket.created`: `{ ticketId, ref, userId, kind, topic, text, hasScreenshot, at, panelUrl }`. `panelUrl` = `PANEL_URL/support/<ticketId>`.
- `content.published`: `{ itemId, code, pillar, title, version, action, by, at, retired }` (`retired: true` = the item is unpublished, so this version is not visible in the app: do not announce it)
- `user.subscription.changed`: `{ userId, state, plus, at }`
- `ping`: `{ message: 'Thirdwheel webhook test', at }`
API keys (incoming):
- `GET admin/integrations/api-keys` → `[{ id, name, prefix, scopes, createdAt, lastUsedAt, revokedAt }]` (`lastUsedAt` is written at most once a minute)
- `POST admin/integrations/api-keys` `{ name (1..80), scopes: ('users.flag'|'content.import')[] (≥ 1) }` → 201 `{ apiKey, key }` (key shown once: `twk_<prefix8>_<secret>`; stored as SHA-256 hash)
- `DELETE admin/integrations/api-keys/:id` → revokes (204; revoking again is a no-op). 404 `API_KEY_NOT_FOUND`.
Incoming action (public route, API key):
- `POST integrations/n8n/action` headers `X-Api-Key: twk_…`, optional `Idempotency-Key` (8..80 of `A-Za-z0-9_-`; the shared idempotency mechanism, per API key: a retry within 24 h gets the first answer with `Idempotent-Replay: true`, a duplicate while the first runs gets 409 `REQUEST_IN_PROGRESS`). Body `{ action, data }`:
  - `user.suspend` `{ userId, reason (1..300) }` (scope users.flag) → `auth.admin.suspend`. (Nov 6: staff are separate accounts, so an automation can't lock anyone out of the panel; the `STAFF_ACCOUNT` check is gone.)
  - `user.unsuspend` `{ userId }` (users.flag) → `auth.admin.unsuspend`
  - `user.tag` `{ userId, add?: string[], remove?: string[] }` (users.flag; each tag 1..32 of `[a-z0-9-]`, ≤ 20 per list, at least one tag in all) → `auth.admin.tags`
  - `content.import` `{ items: ContentImportItem[] 1..200, note? ≤ 500 }` (content.import) → `content.import` → drafts in review only
  - Response 200 `{ ok: true, action, result }` (`result` = the owner's answer). 401 `API_KEY_INVALID`, 403 `API_KEY_SCOPE`, 400 `UNKNOWN_ACTION`, 400 `INVALID_ACTION_DATA` (with `details`), 400 `IDEMPOTENCY_KEY_INVALID` (an `Idempotency-Key` that is not 8..80 of `A-Za-z0-9_-`; nothing runs), 503 `ACTION_UNAVAILABLE` (the owning module does not answer); the owner's own errors pass through. Throttle 60/min per key; 20 failed key checks a minute from one address get 429 `RATE_LIMITED` (also for a valid key from that address until the minute ends). Audit actor `apikey:<name>`, action `n8n.<action>`.
Bus: the integrations module answers `integrations.admin.stats` → `{ webhooks (enabled), failed24h }`.

## Support (admin)
**Superseded by `STAFF_API.md` §5 (panel v2 support workflow, `feature/support-remote-config`)**: staff permissions, statuses, priority, assignee, `expectedVersion`, notes, replies, timeline, filters, `support/assignees`, `support/delivery-status`, audit actions `support.status|assign|priority|note|reply`. The text below is the v1 inbox, kept for history.

`GET support/tickets?status=&page=&limit=`, `GET support/tickets/:id` (one ticket, for deep links; 404 `TICKET_NOT_FOUND`), `PUT support/tickets/:id/status` `{ status: open|closed }` (404 `TICKET_NOT_FOUND`; audit `support.ticket_status`, target `support_ticket:<id>`, meta `{ userId, status }`), `GET support/tickets/:id/screenshot` (404 `TICKET_NOT_FOUND` or `SCREENSHOT_NOT_FOUND`). Ticket: `{ id, ref, userId, kind: message|problem, topic, text, device, hasScreenshot, status, createdAt }`. The support module publishes `support.ticket_created` after a ticket is saved.
Not built and not in the requirements (open product decisions): replies to the person from the panel, internal notes, assignment, priority. The app tells the person "Support will reply by email" (Help & legal › Contact support), and each ticket is emailed to `SUPPORT_INBOX_EMAIL` when set; nothing in PROJECT_CONTEXT §10 or the Figma-derived screens asks for in-panel replies.

## Remote Config (panel v2)
See `STAFF_API.md` §6: `GET app-config` (public), `GET admin/app-config`, `PUT admin/app-config/draft`, `POST admin/app-config/publish`, `GET admin/app-config/versions`, `POST admin/app-config/rollback` (permissions `config.*`, audit `config.draft|publish|rollback`, target `app_config`).

## Website content (panel › Website, Owner only)
The backend's `backend/docs/WEBSITE_API.md` is the contract (shared with the website, `site-thirdwheel`); this is a summary.

- Permissions `website.read`, `website.edit`, `website.publish`: **Owner-only** (`ownerOnly`, never in a custom role).
- Public, published content only: `GET website/content` → `{ version, publishedAt, documents }`; `GET website/media/<id>.<ext>` (404 unless a published document uses the image).
- Panel: `GET admin/website` → `{ documents: [{ key, label, path, rev, draft, published, publishedVersion, changed, placeholders, updatedAt, updatedByName, publishedAt, publishedByName }], siteUrl, limits, refreshConfigured }`; `GET admin/website/:key`.
- `PUT admin/website/:key/draft` `{ content, expectedRev }`, `POST …/discard` `{ expectedRev }` → the document.
- `POST …/publish` `{ expectedRev, note? }`, `POST …/revert` `{ version, expectedRev, note? }` → `{ document, refresh: { configured, ok, status, error } }`.
- `GET …/versions?page=` (without content), `GET …/versions/:version` (with content; 0 = launch content).
- `POST admin/website/refresh` → `refresh`. `POST admin/website/media` (multipart `file`) → `{ id, url, contentType, size, width, height }`; `GET admin/website/media/<id>.<ext>`.
- Codes: 400 `INVALID_WEBSITE_CONTENT` (`details`), 409 `WEBSITE_CONFLICT`, 409 `WEBSITE_UNCHANGED`, 404 `WEBSITE_VERSION_NOT_FOUND`, 404 `WEBSITE_MEDIA_NOT_FOUND`, 422 `WEBSITE_IMAGE_REFUSED`, 409 `WEBSITE_REFRESH_NOT_CONFIGURED`.
- Preview: the panel frames `<siteUrl>/preview` and posts `{ type: 'thirdwheel:preview', view, documents }` to it after the frame says `{ type: 'thirdwheel:preview-ready' }`. The website must list this panel's origin in its `NEXT_PUBLIC_PANEL_ORIGINS`.
- Audit: `website.draft|discard|publish|revert|media.upload|refresh`, target `website:<key>`; field names and numbers only.

## Legacy catalog and experiences (existing routes, admin)
`GET/POST catalog/items`, `PATCH/DELETE catalog/items/:id`; `GET/POST experiences`, `PATCH/DELETE experiences/:id`. Read the controllers/DTOs for exact shapes. Venue booking links: `PUT/DELETE ideas/:id/booking-link`.
- `GET catalog/admin/items?where=&kind=&maxUsd=&page=&limit=` (admin) → page of the ideas with `tags` and `refPrefix` (the public `GET catalog/items` strips both), read fresh.
- `POST catalog/items`: `id` is optional; without it the server takes the next free id after every id ever used (retired ideas keep theirs). 409 `CATALOG_ITEM_EXISTS`. `PATCH` and `DELETE`: 404 `CATALOG_ITEM_NOT_FOUND`. A `null` optional field in a PATCH clears it (the panel sends null for fields the admin emptied). `per` (the price suffix the app appends to the price) is stored with exactly one leading space, whatever was sent; migration `20261104-30` repairs suffixes an earlier save had trimmed.
- Experiences: 409 `EXPERIENCE_EXISTS`, 404 `EXPERIENCE_NOT_FOUND`; null clears an optional field as above. `DELETE ideas/:id/booking-link`: 404 `BOOKING_LINK_NOT_FOUND`.
- Every write is audited: `catalog.item.create|update|retire` (`catalog_item:<id>`, update meta `fields`), `experience.create|update|retire` (`experience:<id>`), `booking_link.set|remove` (`booking_link:<card id>`, set meta `{ host, paid, venue }`, never the full URL).

## CORS
Nov 6: the panel's exact origins go in `PANEL_ORIGINS` (CORS with credentials, `X-CSRF-Token` allowed; staff writes must carry one of them as `Origin`). `CORS_ORIGINS` stays for the app's browser origins (no credentials). `PANEL_URL` stays the link base for n8n payloads. The panel's dev server may still proxy `/api` to the API.

## Changes from v1 (`feature/admin-users-safety`)
What the users, auth, subscription, partners, support, safety and admin builds changed or pinned down:
- Pagination is the existing `{ items, meta: { page, limit, total, totalPages } }` (fixed above).
- Request names are the ones in `admin.contracts.ts` (`auth.admin.sign-out`, `auth.admin.suspend`, `auth.admin.unsuspend`, `auth.admin.tags`), not `auth.admin.accounts.*` for the actions.
- `AdminAccountQuery` gains `qIds` (name matches from `users.admin.find-by-name`, OR-ed with the email match) and `excludeIds` (plan=free and linked=false leave the owner's list out). `from` / `to` there are instants, `to` exclusive.
- `GET admin/users`: `from` / `to` take `YYYY-MM-DD` (a UTC day, both ends inclusive) or an ISO instant. `plan=free` means "not in plus, paid_by_partner, cancelled or payment_problem"; `subscription.admin.ids-by-state` can only list people who have or had Plus (and their partners). Owner lists are capped at 5000 ids. `name`, `plan`, `plus` and `linked` read null when that owner fails; `name` is null when the profile has none.
- `GET admin/users/:id`: `profile`, `couple`, `subscription`, `safety` and `support` each read null when their owner fails or has no handler yet. Unknown id: 404 `USER_NOT_FOUND` (also on every user action).
- `GET admin/stats`: `content` and `webhooks` read null until the content and integrations modules answer.
- User actions (`POST`) answer 200, not 201. `DELETE admin/users/:id/plus` with no running grant changes nothing and answers the current view.
- `AdminAccountRow.suspendedReason` is null when not suspended. A suspended account is also refused at Google / Apple sign-in. Suspend and tags are validated again at the bus for n8n: 400 `INVALID_REASON`, `INVALID_TAGS` (tags are trimmed and lower-cased there; the HTTP route takes `[a-z0-9-]{1,32}` as is). `subscription.admin.grant`: 400 `INVALID_DAYS`, `INVALID_NOTE`.
- Admin grant: a running grant reads `plus` for the person (also over a cancelled store plan) and `paid_by_partner` for the partner; `renewsAt` is the person's own store plan only. `subscription.changed` is published at the grant, at revoke and when it ends on its own date. The app's `GET subscription` gains `grant: { until } | null`.
- Audit actions written by the admin module: `user.sign_out`, `user.suspend` (meta `reason`), `user.unsuspend`, `user.tags` (meta `tags`), `user.plus_grant` (meta `days`, `until`, `note`), `user.plus_revoke`, `user.unlink` (meta `unlinked`), `user.delete`; target `user:<id>`. The safety module writes `safety.review`, `safety.note`, `safety.escalate` with target `safety_flag:<id>` and meta `{ userId, kind, level, status }` (never the note). Owners called over the bus do not write audit entries; the caller does. Audit `meta` over 2 KB is dropped.
- Safety: `chat.pause_started` flags use surface `third-ear-server`, and server flags have `helplineShown: false`. A repeat that folds sets `helplineShown` once any repeat showed it. `from` / `to` on the flag list filter `lastAt` (a date counts its whole UTC day); `last24h` / `last7d` count flags with activity (`lastAt`) in the window. Review works on open and escalated flags and its note becomes a staff note; escalate works from any status and can repeat (each one is an event). Unknown flag: 404 `FLAG_NOT_FOUND`. The 30-an-hour limit is per person; the app's `surface` cannot be `third-ear-server`.


## Remote Config (app features, maintenance, app versions)

Reconciled Nov 6 (ARCHITECTURE.md deviation 36): one `app-config` module. The staff panel edits a **draft** and **publishes** it as a numbered version, or **rolls back** to an earlier one, each with its own permission (`config.read`, `config.edit`, `config.publish`, `config.rollback`; `StaffRoute`, staff session cookie and CSRF). The public read, the 8 feature keys and the gate are v2.0.0's. v2.0.0's `PUT admin/app-config` (direct save), `GET admin/app-config/history`, `expectedVersion`, `@Roles('admin')` and the `APP_CONFIG_*` codes are gone. Full contract: `STAFF_API.md` §6.

Storage: `app_config_versions`, one row per published version (append-only, highest in effect): v2.0.0's flat snapshot (`features`, `maintenance`, `minAppVersion`, `recommendedAppVersion`, `createdAt`) plus `kind` (`seed` | `publish` | `rollback`), `note`, `rolledBackFrom`, `publishedBy`, `publishedByName`, `publishedAt`. `app_config_draft` holds the one draft (`_id: 'draft'`, `config`, `version`, `updatedAt`, `updatedBy`, `updatedByName`). Rows saved by v2.0.0 are rewritten by migration `20261107-01-app-config-draft-publish` (`publishedBy: user:<by>`, `publishedByName: byEmail`, `publishedAt: createdAt`; nothing removed, the live config unchanged).

### Feature keys
| key | label | what "off" does on the server |
|---|---|---|
| `thirdEar` | Third Ear | 403 on `POST chat/messages`, `chat/side-plan`, `chat/design/quiz`, `chat/design/game`, every `POST chat/cards/*`. Reading/deleting your own chat, settings, transcription, memory/talks/hints stay open. |
| `aiCreate` | AI quiz and game design | 403 on `POST chat/design/quiz`, `chat/design/game`, `chat/cards/quiz`, `chat/cards/game` (all four also need `thirdEar`). |
| `voiceInput` | Voice input | 403 on `POST chat/transcribe`, `POST recordings`. |
| `plusPurchases` | Plus purchases | 403 on `POST subscription/purchase`, `restore`, `resubscribe`. `POST subscription/webhook` (store notifications) is never gated. |
| `venueBooking` | Book a place | 403 on `GET ideas/:id/booking-link`, `POST bookings`, `POST bookings/by-idea/:ideaId/respond`. Cancelling (`DELETE bookings/by-idea/:ideaId`), the staff read `GET ideas/:id/booking-link/admin` and link editing stay open. |
| `league` | Our league | 403 on league writes: `POST league/series`, `POST us/league/shelf`, `PUT us/league/shelf/:key/photo`, `PUT us/league/stakes`, `POST us/league/phone-stack`, `POST us/league/results`, `PATCH us/league/results/:id`, `PUT us/league/results/:id/photo`, `.../share`, `.../share/decision`. Reads and `DELETE us/league/results/:id` stay open. |
| `calendarSync` | Google Calendar | 403 on `POST calendar/google`. Disconnect (`DELETE calendar`) stays open. |
| `photoUploads` | Photo uploads | 403 on `PUT users/me/photo`, `PUT users/me/partner-photo`, `PUT plans/:id/photo`, `POST us/memories/:id/photos`, and the two league photo PUTs (those also need `league`). Viewing/removing photos stay open. |

Rule: a switch only refuses. The gate (`@RequiresFeature`, FeatureGateGuard in libs/common) is route-level, so it runs after the global JWT and staff guards (no token → 401, never 403); it never grants access and never skips Plus checks. If the switches can't be read the gate treats features as on and logs a warning; with a cached version it keeps serving that. A switch never traps data (reads, deletes, disconnects, staff tools, store webhook stay open). Staff ops' earlier global gate (503) is gone; the Third Ear routes only it covered (`chat/side-plan`, `chat/design/*`) now carry `@RequiresFeature`.
Gate error: `403 { code: "FEATURE_DISABLED", message: "Voice input is switched off for now. Try again later.", details: ["voiceInput"] }` (`details` = the keys that are off).
Third Ear off: the chat routes 403, but the app's on-device crisis check and helplines (Need help now?) do not depend on the server and stay available.

### `GET /api/v1/app-config` (public, no auth)
Headers: `Cache-Control: public, max-age=30`, `ETag: "v<version>-<hash12>"`; `If-None-Match` → 304. (ETag is not in CORS `exposedHeaders`, so web JS can't read it, but the browser cache revalidates by itself; native reads it fine.)
```json
{ "version": 3, "updatedAt": "2026-11-06T08:00:00.000Z",
  "features": { "thirdEar": true, "aiCreate": true, "voiceInput": false, "plusPurchases": true, "venueBooking": true, "league": true, "calendarSync": true, "photoUploads": true },
  "maintenance": { "enabled": false, "message": null },
  "minAppVersion": "1.2.0", "recommendedAppVersion": null }
```
`updatedAt` is the published version's `publishedAt`. Before anything is published: version 0, `updatedAt` `1970-01-01T00:00:00.000Z`, every feature true, maintenance off, versions null (a migrated database has the seed as version 1 with the same values). No staff id/name/note. `maintenance.message` is null while maintenance is off. Server memory cache 10 s, dropped at once on a publish or rollback by the same instance (`app-config.changed`); other instances drop theirs on the event.

### Staff routes (StaffRoute; no session 401, missing permission 403 `INSUFFICIENT_PERMISSION`)
`GET /api/v1/admin/app-config` (`config.read`) → `AdminAppConfigView`, also the answer of every write:
```json
{ "draft": { "config": { "features": { ... }, "maintenance": { "enabled": false, "message": "Drafted notice kept here" }, "minAppVersion": "1.2.0", "recommendedAppVersion": null },
             "version": 5, "changed": ["maintenance.message"] },
  "published": { "version": 3, "config": { ... }, "kind": "publish", "note": "Voice provider outage", "rolledBackFrom": null,
                 "publishedBy": "staff:6718...", "publishedByName": "Lina", "publishedAt": "..." },
  "features": [ { "key": "thirdEar", "label": "Third Ear", "description": "..." }, ... ],
  "limits": { "maintenanceMessageMax": 280, "noteMax": 300 },
  "updatedAt": "...", "updatedBy": "staff:6718...", "updatedByName": "Lina" }
```
`draft.version` is the `baseVersion` every write sends (0 before anyone saved a draft; the draft is then the published config). `features` lists the 8 keys with labels and descriptions (libs/common `FEATURE_DESCRIPTIONS`).

`PUT /api/v1/admin/app-config/draft` (`config.edit`) `{ "config": { "features": { "voiceInput": true }, "maintenance": { "enabled": true, "message": "We are updating Thirdwheel. Back by 10:00 UAE time." }, "minAppVersion": "1.2.0", "recommendedAppVersion": null }, "baseVersion": 5 }`. Omitted fields keep the draft's value; `features` and `maintenance` merge; `null` clears a version or the message. The app sees nothing until a publish. A change that changes nothing saves nothing.

`POST /api/v1/admin/app-config/publish` (`config.publish`) `{ "baseVersion": 6, "note": "Planned update" }`: the draft becomes the next version (re-checked against today's rules).

`GET /api/v1/admin/app-config/versions?page=1&limit=20` (`config.read`) → `{ items: Version[], meta }`, newest first.

`POST /api/v1/admin/app-config/rollback` (`config.rollback`) `{ "version": 1, "baseVersion": 7, "note": "Undo" }`: version 1 is published again as a NEW version (`kind: 'rollback'`, `rolledBackFrom: 1`) and becomes the draft. `version: 0` restores the defaults.

Errors:
- `400 INVALID_CONFIG` with `details: string[]` (every problem): unknown feature key, non-boolean switch, version not `MAJOR.MINOR.PATCH` (e.g. `1.4`, `v1.4.0`, `1.4.0-beta` rejected), `recommendedAppVersion` below `minAppVersion`, maintenance message over 280 chars or with control characters, maintenance on with no/blank message, unknown maintenance field, note over 300.
- `409 CONFIG_CONFLICT` when `baseVersion` ≠ the draft's version (also when two writes race). Nothing saved.
- `409 CONFIG_UNCHANGED` when a publish or rollback would give the app what it already gets.
- `404 CONFIG_VERSION_NOT_FOUND` for a rollback to a version never published.
- Unknown body fields (including the old `minVersion` / `recommendedVersion`, `expectedVersion`): generic ValidationPipe 400 (forbidNonWhitelisted).

### Audit (`audit.recorded`, visible in `GET admin/audit?action=config.`)
```json
{ "actor": "staff:<id>", "action": "config.draft" | "config.publish" | "config.rollback", "target": "app_config",
  "meta": { "version": 4, "previousVersion": 3, "changed": ["features.voiceInput", "maintenance.enabled"],
            "featuresOff": ["voiceInput"], "featuresTurnedOff": ["voiceInput"], "maintenance": false,
            "minAppVersion": "1.2.0", "recommendedAppVersion": null, "from": 1 /* rollback only */ },
  "at": "ISO" }
```
`config.draft` meta is `{ draftVersion, changed }`. Never the note or the maintenance text. Also `app-config.changed { version, at }` on the bus (no staff identity).

## Third Ear / panel separation (verified, `apps/api/src/__tests__/staff-boundaries.spec.ts`)
Source-scan tests:
- Nothing outside `modules/chat` imports chat code (only `app.module.ts` registers it).
- Chat collection names (`chat_messages`, `chat_talks`, `chat_learnings`, `couple_hints`, `chat_settings`, `chat_history_hidden`, `third_ear_fair_use`) appear only in `modules/chat` and operator scripts under `database/` (migrations, the new demo-data cleanup).
- Staff modules (staff, admin, ai-engine, safety, integrations, app-config) import only their own code, config and infrastructure; inject no chat model; ask other modules only `*.admin.*`, `couples.unlink`, `content.import`, `app-config.*`; never `gather`.
- ai-engine (settings + `admin/ai/test`) makes one bus request only, `content.admin.published-snapshot` (a published content item for a dry run with `contentId`), never a gather; publishes only `ai-engine.settings_changed` and `audit.recorded`.
- Chat answers no bus requests; its only gather is `privacy.collect`, called only by the privacy module's self-export (no `@Roles` in privacy controller).
- No `admin/*` controller lives in `modules/chat`; chat controllers have no `@Roles` and no admin paths.
Behaviour tests:
- `AiEngineService.test()` for every mode with a bus that records any use: zero bus calls, zero repository writes, one LLM call with no history/images, purpose `admin-test:<mode>`, the neutral sample person, only the typed text. Crisis text: no model call, no bus use.
- `toAdminProfile` with sentinel values in partner nickname, things to avoid, dietary, accessibility, cycle date, budget: none reach the view; exact key list asserted.
- `AdminService.user()` (with every staff permission) asks only admin-view patterns and its JSON carries no private sentinel; safety reaches the panel as counts; `withheld` lists sections held back for missing permissions.
- `SafetyFlagSchema` has no text/message/content/words/transcript path (staff notes only).
No leaks found; nothing fixed.

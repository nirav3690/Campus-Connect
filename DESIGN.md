# Campus-Connect — Architecture & Design (`DESIGN.md`)

> **Course:** IT643 — Design & Technology (D&T)  
> **Project:** Campus-Connect (`sbg-portal` implementation)  
> **Live URL:** <https://campus-connect-sbg.onrender.com>  
> **Repository:** <https://github.com/nirav3690/Campus-Connect>  
> **Source Root:** [`sbg-portal/`](./sbg-portal/) (Node.js 24 built-in `node:http` + `node:sqlite`)

---

## 1. Ubiquitous Language Alignment

This design uses the domain terms established in [`UBIQUITOUS_LANGUAGE.md`](./UBIQUITOUS_LANGUAGE.md) rather than ad-hoc synonyms (*no "blogs", "followers", "circles", or "sub-sites"*):

| Ubiquitous Term | Meaning in `Campus-Connect` | Codebase Mapping (`sbg-portal/`) |
| :--- | :--- | :--- |
| **Student** | Authenticated institutional community member (`@dau.ac.in`). | Row in `users` with `global_role = 'student'` (`server/auth.js:174-181`). |
| **Club Member** | `Student` explicitly enrolled on an active club's `Member Roster` by an authorized lead. | Row in `members` with `status = 'Active'` (`server/routes/members.js:186-189`). |
| **Club Convener / Deputy Convener** | Designated leads holding tenant-scoped authority for assigned clubs (`primaryRole = 'club'`). | Rows in `group_roles` with `role IN ('convener', 'deputy_convener')` (`server/auth.js:123-135`). |
| **Platform Administrator** | Institutional overseer provisioning clubs, roles, venues, archives, and portal links. | Row in `users` with `global_role = 'admin'` or legacy `accounts` (`id = 'admin'`) (`server/auth.js:124`). |
| **Club (Tenant)** | Autonomous campus organization sharing one **Multi-Tenant Dashboard Template**. | Row in `groups` (`id`, `content`, `is_active`) referenced as `groupId` / `group_id` (`server/db.js:98-101`). |
| **Notification** | Structured, time-bounded broadcast item with **External Destination (Link-Out)** (`externalLinkUrl`). | Row in `notifications` (`server/routes/notifications.js:70-83`). |
| **Audience Scope** | Visibility classification: **`PUBLIC`** (campus-wide **Centralized Feed**) or **`MEMBERS_ONLY`** (**Personalized Layer (Member Feed)**). | `notificationScopes: ['PUBLIC', 'MEMBERS_ONLY']` (`server/config.js:85`, `server/routes/notifications.js:13-15`). |
| **Member Roster** | Convener-managed institutional email list controlling `MEMBERS_ONLY` visibility. | `members` table + `/api/members*` routes (`server/routes/members.js:91-365`). |

> **Reconciled Domain Evolution Note:**  
> 1. `UBIQUITOUS_LANGUAGE.md` originally illustrated institutional emails as `@college.edu`; runtime configuration defaults `INSTITUTION_EMAIL_DOMAIN` to `dau.ac.in` (`sbg-portal/server/config.js:30`).  
> 2. Alongside notification broadcasts, the implemented portal manages four companion operational entities rooted in the same `Club (Tenant)` model: **Public Event** (`events` in `server/routes/publishing.js`), **Venue** & **Venue Booking** (`venues`, `bookings`, `booking_venues` in `server/routes/bookings.js`), and **Event Report** / **Report Exemption** (`reports`, `report_exemptions` in `server/routes/reports.js`). Both layers share the `group_id` ownership boundary and `Platform Administrator` oversight.

---

## 2. Five Rules the Product Enforces

1. **Institutional Email Guardrail & Roster Boundary (No Self-Subscription):**  
   Only valid `@dau.ac.in` addresses (`INSTITUTION_EMAIL_DOMAIN`) may sign in or be enrolled on a `Member Roster`. Every newly verified user defaults to `student` (`users.global_role = 'student'`), institutional OTPs are hashed with SHA-256, rate-limited, single-use, and never written to HTTP responses or server logs, and students can never add themselves to any club roster (`sbg-portal/server/auth.js:18-31, 174-181, 295-357`; `sbg-portal/server/routes/members.js:169-193`).

2. **Dual-Stream Notification Visibility & Immediate Revocation:**  
   `PUBLIC` notifications appear in the `Centralized Feed`, while `MEMBERS_ONLY` notifications are filtered server-side so only `Platform Administrators`, the owning club's `Club Convener` / `Deputy Convener`, or `Club Members` with `status = 'Active'` in `members` can retrieve them. Changing a member to `Resigned` or deleting the row revokes access on the next request (`sbg-portal/server/routes/notifications.js:13-16`; `sbg-portal/server/routes/members.js:299-330`).

3. **Multi-Tenant Ownership Isolation:**  
   Every club action — reading/editing/importing/exporting a `Member Roster`, publishing or editing `Notifications`, submitting or cancelling `Bookings`, editing club profiles/events, and filing `Event Reports` — is checked against `account.managedGroups` (`requireGroupAccess` / `manage`). Conveners or deputies targeting another club's `groupId` in query strings or request bodies receive HTTP `403`, leaving cross-tenant authority exclusively with `Platform Administrators` (`sbg-portal/server/auth.js:158-167`; `sbg-portal/server/workflows.js:8-13`; `sbg-portal/server/routes/members.js:97-100`).

4. **Venue Booking Capacity, Conflict & Advance Notice Governance:**  
   Venue bookings enforce active venue status, attendance headroom (`attendees <= sum(venue.capacity)`), audience-specific lead times (`Open for all`: 20 days, `Co-curricular`: 14 days, `Closed club`: 1 day), and interval overlap rejection (`409`) against `Approved` bookings across both `daily` and `continuous` multi-day spans; touching endpoints (e.g., `16:00-18:00` followed by `18:00-20:00`) remain permitted, automatic venues confirm immediately when conflict-free, and student master schedules strip private `permissionUrl` and `reviewNote` fields (`sbg-portal/server/config.js:87`; `sbg-portal/server/routes/bookings.js:70-155`).

5. **Optimistic Concurrency & Spreadsheet Export Hygiene:**  
   Concurrent edits to events, club profiles, `Member Roster` rows, `Notifications`, `Venues`, `Bookings`, `Event Reports`, and `portal_settings` must present a matching integer `version` and fail with HTTP `409` on stale writes rather than overwriting silently. Batch roster imports execute inside a single `BEGIN IMMEDIATE` transaction, and both roster and report CSV exports prepend `'` to any cell starting with formula-execution tokens (`=`, `+`, `-`, `@`, `\t`, `\r`, `\n`, normalized via NFKC for reports) (`sbg-portal/server/workflows.js:15-19`; `sbg-portal/server/routes/members.js:195-280`; `sbg-portal/server/http.js:23-37`; `sbg-portal/server/routes/reports.js:68-76`).

---

## 3. Three Key Design Decisions

### Decision 1 — Decomposing the Monolithic Runtime into Single-Purpose Server Modules
- **Principle Applied:** **Single Responsibility Principle (SRP)** & **Common Closure Principle (CCP)**.
- **Code Location:** [`sbg-portal/server.cjs:16-34`](./sbg-portal/server.cjs#L16-L34) (`apiRouters` dispatch), delegating to:
  - Transport & validation: [`sbg-portal/server/http.js:5-122`](./sbg-portal/server/http.js#L5-L122)
  - Database lifecycle & schema migration: [`sbg-portal/server/db.js:1-163`](./sbg-portal/server/db.js#L1-L163)
  - Auth, OTP, cookies & RBAC: [`sbg-portal/server/auth.js:1-448`](./sbg-portal/server/auth.js#L1-L448)
  - Domain routers: `server/routes/public.js`, `auth.js`, `publishing.js`, `members.js`, `notifications.js`, `bookings.js`, `reports.js`
- **What It Looked Like Before:** The initial publishing prototype ran as a single monolithic `server.cjs` combining HTTP setup, static allowlisting, DDL initialization, credential hashing, SSE listeners, and event handlers alongside a monolithic frontend `workspace.js` script.
- **Why It Was Changed:** Separating transport, persistence, auth, and domain routers allows independent changes (e.g., evolving booking overlap rules in `bookings.js` or OTP delivery in `auth.js`) without destabilizing public static serving, reduces `server.cjs` to a 133-line composition root, and cleanly parallelized multi-developer implementation across auth/rosters and notifications/bookings/reports.

### Decision 2 — Extracting Cross-Workflow Governance Primitives into `workflows.js`
- **Principle Applied:** **Don't Repeat Yourself (DRY)** / **Depth over Repetition** (centralizing shared authorization and concurrency invariants behind narrow helpers).
- **Code Location:** [`sbg-portal/server/workflows.js:8-58`](./sbg-portal/server/workflows.js#L8-L58) (`manage` at `8-13`, `checkVersion` at `15-19`, `existing` at `21-24`, `choice` at `26-29`, `integer` at `31-36`, `record` at `38-45`, `save` at `48-58`), consumed across:
  - [`sbg-portal/server/routes/notifications.js:61-86`](./sbg-portal/server/routes/notifications.js#L61-L86)
  - [`sbg-portal/server/routes/bookings.js:19-20, 126-175, 196-205`](./sbg-portal/server/routes/bookings.js#L196-L205)
  - [`sbg-portal/server/routes/reports.js:41-49, 98-117`](./sbg-portal/server/routes/reports.js#L98-L117)
- **What It Looked Like Before:** Early feature work on notifications, bookings, and reports duplicated active-group checks, `version` mismatch errors, camelCase/snake_case row mapping, enum validation, and `INSERT` / `UPDATE` SQL builders independently across three route files, risking subtle `403` vs. `404` vs. `409` status drift.
- **Why It Was Changed:** Putting `manage()`, `checkVersion()`, and `save()` in one audited 60-line module eliminates three copies of tenant + optimistic-lock + persistence logic while keeping SQL table and column identifiers restricted to static literal field maps inside route handlers (`workflows.js:47-58`). *(Legacy `server/routes/publishing.js:51-63` intentionally retained its earlier signature for backward compatibility with pre-existing event drafts.)*

### Decision 3 — Revision-Only SSE Broadcasts & Non-Destructive Legacy Schema Upgrade
- **Principle Applied:** **Information Hiding (Boundary Confidentiality)** & **Safe In-Place Database Migration**.
- **Code Locations:**
  - SSE stream broadcasts only revision integers: [`sbg-portal/server/sse.js:6-21`](./sbg-portal/server/sse.js#L6-L21) triggered via `bump()` + `broadcast()` at [`sbg-portal/server/routes/notifications.js:84-88`](./sbg-portal/server/routes/notifications.js#L84-L88), while row visibility stays inside authenticated [`sbg-portal/server/routes/notifications.js:13-16`](./sbg-portal/server/routes/notifications.js#L13-L16).
  - Non-destructive legacy schema upgrade: [`sbg-portal/server/db.js:40-92`](./sbg-portal/server/db.js#L40-L92) (`upgradePrototypeSchema`).
- **What It Looked Like Before:** Pushing modified objects directly over Server-Sent Events (`/api/publication/updates`) would broadcast `MEMBERS_ONLY` notices into unauthenticated or non-member browser tabs; meanwhile, the prototype SQLite `sessions` table declared `account_id TEXT NOT NULL`, preventing `user_email` institutional sessions from coexisting in upgraded prototype databases.
- **Why It Was Changed:** Sending only `revision` ticks keeps private notices strictly behind authenticated `/api/notifications` SQL joins (`sse.js:7`). For persistence upgrades, `db.js:68-91` toggles `PRAGMA foreign_keys = OFF` outside the table rebuild transaction (`BEGIN IMMEDIATE`), migrates existing access-code rows into `sessions_migrated` with `CHECK (account_id IS NOT NULL OR user_email IS NOT NULL)`, and preserves pre-upgrade events, club edits, and logged-in cookies without manual database dumps.

---

## 4. Architectural Boundary

```
  Untrusted Browser / Reverse Proxy / IdP / Email API (Outside World)
  ════════════════════════════════════════════════════════════════════════
     │                                             ▲                ▲
     ▼                                             │                │
  [ HTTP Transport & Validation Boundary ]   [ Email / OIDC ]  [ SQLite WAL ]
  - server.cjs:26-34,94-101                  - auth.js:11-13   - db.js:8-32
    (ALLOWED_HOSTS, Origin===origin CSRF)      249-293         - BEGIN IMMEDIATE
  - server/http.js:5-122                     - routes/auth.js    prepared SQL
    (readJSON, RequestError, serveStaticFile)  154-183
     │                                             ▲                ▲
  ───┴─────────────────────────────────────────────┴────────────────┴─────
                   [ Core Domain & Workflow Rules ]
     auth.js (OTP hashes, RBAC) · workflows.js (manage, checkVersion)
     routes/members.js · notifications.js · bookings.js · reports.js
```

- **Where Core Logic Stops and the Outside World Begins:**
  1. **Inbound Edge (`sbg-portal/server.cjs:26-34, 94-101`, `sbg-portal/server/http.js:5-122`):** Rejects unknown `Host` headers (`421`), mutating cross-origin requests (`403`), oversized/non-JSON bodies (`413`/`415`/`400`), malformed URLs/dates (`textField`, `linkField`, `dayField`), and static path traversal outside `config.staticFiles` + `assets/`. Core route handlers receive clean objects and emit typed `RequestError` domain errors.
  2. **Outbound Side-Effect Edge (`sbg-portal/server/auth.js:11-13, 249-293`, `sbg-portal/server/routes/auth.js:154-183`, `sbg-portal/server/db.js:8-32`):** All SQLite disk calls sit inside `db.js` helpers (`transaction()`, `readGroup()`, `readEvent()`), while external HTTP calls (`fetch` to Resend / webhook endpoints and university OIDC token/userinfo endpoints) sit exclusively inside `deliverOtpEmail` and `/api/auth/sso/callback`.
- **Which Dependency This Boundary Protects Against:**
  It isolates all access control, `MEMBERS_ONLY` visibility queries, booking conflict detection, and concurrency checks from **external email providers (Resend / webhooks), institutional OIDC identity providers, and browser transport coupling**. In tests, [`sbg-portal/tests/helpers.js:9-52`](./sbg-portal/tests/helpers.js#L9-L52) injects a local HTTP webhook (`OTP_DELIVERY=webhook`) so every auth, roster, notification, and restart flow executes offline without mocking domain logic.

---

## 5. AI Use Disclosure

- **How AI Tools Were Used:**  
  AI assistance (Antigravity / Gemini) was used to help decompose the prototype `server.cjs` and frontend scripts into focused modules, draft the backward-compatible SQLite migration in `db.js`, scaffold and refine backend route handlers (`auth.js`, `members.js`, `notifications.js`, `bookings.js`, `reports.js`), author multi-suite integration tests under `sbg-portal/tests/`, prepare Render Free Blueprint deployment docs (`DEPLOYMENT.md`, `render.yaml`), and cross-check this documentation against source line numbers. All architectural choices, course constraints, and verification runs were reviewed and executed locally.

- **One AI Suggestion Explicitly Rejected — and Why:**  
  - **Rejected Suggestion:** During early OTP auth prototyping, an AI workflow proposed (a) returning `devCode` in `POST /api/auth/otp/request` (`OTP_ECHO_DEV=1`) / logging OTP codes to console output for easy testing, and (b) auto-promoting institutional logins to `'admin'` via an `ADMIN_EMAILS` environment variable inside login handlers.
  - **Why Rejected:** Both conveniences weaken security boundaries. Returning or logging 6-digit OTPs defeats email-ownership verification and risks leaking credentials into hosting stdout logs (`sbg-portal/server/auth.js:312-318`), while auto-promoting logins creates an accidental privilege-escalation surface (`createInstitutionalSession` at `sbg-portal/server/auth.js:174-181`). We replaced both with an out-of-band webhook fake mailer for tests ([`sbg-portal/tests/helpers.js:9-35`](./sbg-portal/tests/helpers.js#L9-L35)), explicit CLI / `BOOTSTRAP_*` provisioning ([`sbg-portal/server/auth.js:405-421`](./sbg-portal/server/auth.js#L405-L421)), and explicit negative assertions in [`sbg-portal/tests/auth.test.js:11, 36, 40, 86-95`](./sbg-portal/tests/auth.test.js#L30-L95).  
  *(Additionally, an earlier AI-suggested sweep removing all DAU/DAIICT campus club data in favor of generic placeholders was rejected by the team so the portal stays grounded in DAU's actual 30 clubs and `@dau.ac.in` configuration.)*


# Campus-Connect — Ubiquitous Language (`UBIQUITOUS_LANGUAGE.md`)

> **Course:** IT643 — Design & Technology (D&T)  
> **Project:** Campus-Connect — Centralized DAU Club Notification & Governance Platform (`sbg-portal/`)  
> **Repository:** <https://github.com/nirav3690/Campus-Connect>  
> **Domain:** Institutional Identity, Multi-Tenant Notification Feeds, Roster Access Control, Venue & Report Governance

---

## 1. Domain Vision & Purpose

Dhirubhai Ambani University (DAU) hosts 30 recognized student clubs and committees (`groups` seeded in [`sbg-portal/server/db.js:98-102`](./sbg-portal/server/db.js#L98-L102)). Rather than replacing club portfolios or social channels, Campus-Connect acts as a **lightweight, centralized broadcast and governance hub**: announcements link out to external club destinations and are partitioned strictly into **Public** feeds (`CENTRALIZED FEED`) and **Members-Only** feeds (`MEMBER FEED`) controlled by each club's official roster, unified alongside venue bookings and post-event reporting in one **Multi-Tenant Dashboard Template**.

---

## 2. Core Terminology (`Term`, `Definition`, `Aliases to avoid`, `Named in code at`)

### 2.1 Roles & Identities

| Term | Definition | Aliases to avoid | Named in code at |
| :--- | :--- | :--- | :--- |
| **Student** | Any authenticated campus community member verified via `@dau.ac.in` (`INSTITUTION_EMAIL_DOMAIN`). Can browse `Centralized Feed`, join rosters when added by a lead, and inspect redaction-safe venue schedules. | Guest, subscriber, random user | [`sbg-portal/server/schema.sql:35-42`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L35-L42) (`users`, default `global_role = 'student'`); [`sbg-portal/server/auth.js:18-31, 174-181`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/auth.js#L18-L31) |
| **Club Member** | A `Student` currently marked `Active` on a specific club's `Member Roster`. Unlocks `MEMBERS_ONLY` notifications for that club immediately; membership cannot be self-claimed. | Follower, subscriber, fan, circle member | [`sbg-portal/server/schema.sql:82-99`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L82-L99) (`members`, `status = 'Active'`); [`sbg-portal/server/auth.js:69-71`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/auth.js#L69-L71) (`memberGroups`) |
| **Club Convener** | Primary designated lead for one or more clubs, holding full club-scoped authority over rosters, notices, venue requests, profiles, and reports. | Club Admin, Site Owner | [`sbg-portal/server/schema.sql:45-52`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L45-L52) (`group_roles`, `role = 'convener'`); [`sbg-portal/server/auth.js:123-135`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/auth.js#L123-L135) (`managedGroups`, primary role `'club'`) |
| **Deputy Convener** | Co-lead delegated by governance assignment to publish notices, manage rosters, submit venue requests, and file reports for their assigned club(s). | Co-Admin, Moderator | [`sbg-portal/server/schema.sql:48`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L48) (`role = 'deputy_convener'`); [`sbg-portal/server/auth.js:222`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/auth.js#L222) |
| **Platform Administrator** | Institutional overseer (`global_role = 'admin'` or bootstrap `admin` account) managing venues, booking approvals/rejections, report exemptions, archives, global role assignments, and portal links across all clubs. | Superuser, Root, SBG Moderator | [`sbg-portal/server/schema.sql:39`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L39) (`global_role = 'admin'`); [`sbg-portal/server/auth.js:144-148`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/auth.js#L144-L148) (`requireAdmin`) |
| **Access-Code Account** | Local/fallback credential account (`id = 'admin'` or `<group-id>`) issuing `sbg_publishing` sessions alongside institutional OTP logins. | Service token, dev bypass | [`sbg-portal/server/schema.sql:55-60`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L55-L60) (`accounts`); [`sbg-portal/server/auth.js:98-113, 373-397`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/auth.js#L98-L113) (`authType = 'access_code'`) |

### 2.2 Domain Entities & Operational Aggregates

| Term | Definition | Aliases to avoid | Named in code at |
| :--- | :--- | :--- | :--- |
| **Club (Tenant)** | Autonomous campus club or student committee operating as an isolated ownership tenant within the single application. | Sub-site, department, workspace | [`sbg-portal/server/schema.sql:12-18`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L12-L18) (`groups` table); `group_id` / `groupId` in [`server/workflows.js:8-13`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/workflows.js#L8-L13) |
| **Notification** | Concise, structured announcement scoped to one club with expiry and optional **External Destination (Link-Out)**. | Blog post, article, thread, chat message | [`sbg-portal/server/schema.sql:102-119`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L102-L119) (`notifications`); [`server/routes/notifications.js:49-90`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/routes/notifications.js#L49-L90) |
| **Audience Scope** | Visibility partition on a `Notification`: `PUBLIC` (campus-wide) or `MEMBERS_ONLY` (restricted to owning club's active `Member Roster`). | Privacy level, channel type | [`sbg-portal/server/config.js:85`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/config.js#L85) (`notificationScopes`); [`server/schema.sql:108`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L108) (`audience_scope`) |
| **Member Roster** | Convener-managed list of `@dau.ac.in` addresses (`Active` or `Resigned`) controlling `MEMBERS_ONLY` access per club. | User group, circle, mailing list, subscribers | [`sbg-portal/server/schema.sql:82-99`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L82-L99) (`members`); [`server/routes/members.js:91-365`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/routes/members.js#L91-L365) |
| **Category Tag** | Standardized notification taxonomy (`Recruitment`, `Workshop`, `Meeting`, `Competition`, `General Update`). | Hashtag, free-form label | [`sbg-portal/server/config.js:86`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/config.js#L86) (`notificationTags`); [`server/schema.sql:109`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L109) (`category_tag`) |
| **External Destination (Link-Out)** | HTTP/HTTPS link routing users out to registration forms, portfolios, reports, or photo drives rather than rebuilding CMS hosting inside Campus-Connect. | Attachment blob, CMS article | [`sbg-portal/server/routes/notifications.js:77`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/routes/notifications.js#L77) (`external_link_url`); [`server/http.js:68-81`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/http.js#L68-L81) (`linkField`) |
| **Public Event** | Calendar/programme event submitted by a club and published onto `/api/publication` (and archived after completion). | Feed notice, calendar note | [`sbg-portal/server/schema.sql:21-32`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L21-L32) (`events`); [`server/routes/publishing.js:65-100`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/routes/publishing.js#L65-L100) |
| **Venue** | Bookable physical campus facility with capacity and `Manual` or `Automatic` approval policy. | Room, campus space, hall | [`sbg-portal/server/schema.sql:122-132`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L122-L132) (`venues`); [`server/routes/bookings.js:18-40`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/routes/bookings.js#L18-L40) |
| **Venue Booking** | Time-bounded facility reservation (`daily` or `continuous`) validated against capacity, lead window, and approved slot collisions. | Room hold, calendar block | [`sbg-portal/server/schema.sql:135-164`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L135-L164) (`bookings`, `booking_venues`); [`server/routes/bookings.js:78-175`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/routes/bookings.js#L78-L175) |
| **Event Report & Exemption** | Post-event documentation (`attendance`, `level`, summary, `document_url`, `photos_url`) or an admin-granted waiver for a completed `Public Event`. | Feedback form, audit log | [`sbg-portal/server/schema.sql:167-190`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/schema.sql#L167-L190) (`reports`, `report_exemptions`); [`server/routes/reports.js:33-60`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/routes/reports.js#L33-L60) |

### 2.3 Feed & UI Architecture Terms

| Term | Definition | Aliases to avoid | Named in code at |
| :--- | :--- | :--- | :--- |
| **Centralized Feed** | Campus-wide authenticated notification view aggregating active `PUBLIC` notices across active clubs with search/tag/date/expiry filters. | Broadcast email, global chat | [`sbg-portal/server/routes/notifications.js:9-38`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/routes/notifications.js#L9-L38); [`frontend/notifications.js:5-60`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/frontend/notifications.js#L5-L60) |
| **Personalized Layer (Member Feed)** | Authenticated view surfacing `MEMBERS_ONLY` notices strictly for clubs where the user is `Active` in `members`, manages the club, or is an admin. | Private DM, follower inbox | [`sbg-portal/server/routes/notifications.js:13-16`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/routes/notifications.js#L13-L16); [`frontend/notifications.js:8-9, 28`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/frontend/notifications.js#L8-L9) |
| **Multi-Tenant Dashboard Template** | Single shared UI component shell hydrating dynamically per authenticated account's `role` and `managedGroups`. | Separate club sites, sub-portals | [`sbg-portal/frontend/shared.js:6-40, 89-106`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/frontend/shared.js#L89-L106) (`sharedDashboard`, `routeShared`) |

---

## 3. Flagged Ambiguities (and Which Term Wins)

Every overloading or synonym split discovered between project prose and the `sbg-portal/` codebase is declared explicitly below:

1. **`Admin` vs. `Platform Administrator` vs. `Club Convener (Admin)`**
   - **Ambiguity:** Early domain prose wrote `Club Convener (Admin)`, whereas the codebase strictly separates `global_role = 'admin'` (`requireAdmin`) from club leads (`role = 'club'` derived from `group_roles`).
   - **Which Term Wins:** **`Platform Administrator`** (`role: 'admin'`) owns campus-wide admin routes (`/api/auth/roles`, `/api/venues`, booking reviews, report exemptions, archives, settings). **`Club Convener`** and **`Deputy Convener`** (`role: 'club'`) own only their assigned club tenants — never call a club convener "Admin".

2. **`Club` vs. `Group` vs. `Tenant`**
   - **Ambiguity:** `groups`, `group_id`, `groupId`, and `managedGroups` appear throughout SQLite tables and API payloads because SBG governs both clubs and committees, while domain specs say **Club (Tenant)**.
   - **Which Term Wins:** **`Club (Tenant)`** in domain documentation (explicitly spanning both clubs and student committees stored in `groups`), mapped to `groupId` / `groups` in API contracts.

3. **`Role` (RBAC Governance Permission vs. Primary Account Role vs. Roster Designation)**
   - **Ambiguity:** The identifier `role` denotes three different concepts in code: `users.global_role` (`'student'` | `'admin'`), `group_roles.role` (`'convener'` | `'deputy_convener'`, folded into `/api/auth/me.role === 'club'`), and `members.designation` exposed as JSON `role` (e.g., `"Guitarist"`, `"Coordinator"` at [`server/routes/members.js:175`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/server/routes/members.js#L175)).
   - **Which Term Wins:** **`Governance Role`** (`admin`, `convener`, `deputy_convener`, `student`) for authorization vs. **`Member Designation`** for non-privileged roster job titles.

4. **`Event` vs. `Notification` & `Audience` vs. `Audience Scope`**
   - **Ambiguity:** `events` (`audience: 'Open for all' | 'Co-curricular' | 'Club only'`) drives public programme calendars and advance notice windows, while `notifications` (`audience_scope: 'PUBLIC' | 'MEMBERS_ONLY'`) drives campus/member feeds.
   - **Which Term Wins:** **`Public Event`** for calendar/booking entities and **`Audience`** (`Open for all`, `Co-curricular`, `Closed club` / `Club only`) for event/booking notice windows; **`Notification`** and **`Audience Scope`** (`PUBLIC`, `MEMBERS_ONLY`) exclusively for feed broadcasts.

5. **`Venue` vs. `Space` & `Institutional User` vs. `Access-Code Account`**
   - **Ambiguity:** UI labels in [`sharedVenues`](file:///d:/sem%203%20lab/D&T/project/sbg-portal/frontend/shared.js#L108-L115) use "Campus spaces" while the API/schema use `venues`; similarly `sessions` authenticates either `users` (`authType: 'institutional'`) or fallback CLI `accounts` (`authType: 'access_code'`).
   - **Which Term Wins:** **`Venue`** for bookable rooms/grounds; **`Student` / `User`** for institutional email accounts and **`Access-Code Account`** for emergency CLI access codes.

---

## 4. Core Domain Events & Invariants

| Domain Event | Code Trigger | Enforced Postcondition |
| :--- | :--- | :--- |
| `PublishPublicNotification` | `POST /api/notifications` (`audienceScope: 'PUBLIC'`) | Visible to all authenticated users on `/api/notifications`; increments `publication.revision` and emits SSE tick. |
| `PublishMembersOnlyNotification` | `POST /api/notifications` (`audienceScope: 'MEMBERS_ONLY'`) | Hidden from non-members and excluded from `/api/publication` and SSE payloads; readable only by admin, club leads, or `Active` roster members. |
| `EnrollMember` / `ImportRoster` | `POST /api/members`, `POST /api/members/import` | Validates `@dau.ac.in`, enforces single-group ownership, and unlocks `MEMBERS_ONLY` feed on `/api/auth/me` immediately. |
| `RevokeMember` | `PATCH /api/members/:id` (`Resigned`) or `DELETE` | Drops club from `memberGroups` and revokes `MEMBERS_ONLY` query visibility on the next request. |

1. **Email Domain Guardrail:** Institutional sign-in and roster enrollment accept only exact `@dau.ac.in` (`INSTITUTION_EMAIL_DOMAIN`) addresses.
2. **Strict Roster Boundary (No Self-Subscription):** Students cannot add themselves to any `members` row (`403`).
3. **Link-Out Principle:** Notifications and reports store external `http`/`https` URLs (`externalLinkUrl`, `documentUrl`, `photosUrl`) rather than binary CMS uploads.
4. **Multi-Tenant Query Isolation:** All shared routes scope queries and writes by `group_id` / `managedGroups` unless the caller is `Platform Administrator`.
5. **Feed Dual-Stream Isolation:** Neither `/api/publication` nor SSE `/api/publication/updates` ever transmits `MEMBERS_ONLY` notice bodies or titles.

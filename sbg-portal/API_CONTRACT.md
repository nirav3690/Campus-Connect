# Campus-Connect — SQLite Schema & API Contract

Canonical contract shared across **Achyut** (Frontend), **Nirav** (Auth, Members, Deployment), and **Akshay** (Notification Feed, Venue Bookings, Reports).

---

## 1. Architecture & File Ownership

```text
sbg-portal/
├── index.html                  # App shell + script loading order (classic scripts; works on file:// and http://)
├── styles.css / campus.css     # Editorial & workspace styles
├── data/
│   ├── directory.js            # DAU club/committee directory & leadership
│   └── content.js              # Sourced DAU events, campus spaces & links
├── frontend/
│   ├── core.js                 # Shared DOM, date, sanitization, CSV & form helpers
│   ├── router.js               # Home page, hash router & menu overlay
│   ├── public-directory.js     # Clubs, Committees, Group Profile, About pages
│   ├── public-events.js        # Public Events, Event Detail, Calendar, Venues, Archive
│   ├── publication.js          # Live SSE sync + publishing workspace UI
│   ├── workspace-state.js      # Local preview storage state & helpers (to be replaced by API calls)
│   ├── workspace-auth.js       # Preview sign-in & workspace dashboard hub
│   ├── workspace-bookings.js   # Venue booking policy, conflict checks, forms & request queue
│   ├── workspace-reports.js    # Post-event reports & CSV export
│   ├── workspace-members.js    # Member roster UI
│   ├── workspace-admin.js      # Clubs/Venues admin, event archives & portal settings
│   ├── shared.js               # Live shared workspace loader, dashboard & form helpers
│   └── notifications.js        # Live public & members-only notification feed UI
├── tests/                      # Node.js automated test suite (node --test tests/*.test.js)
├── server.cjs                  # CLI entrypoint + HTTP dispatcher
└── server/
    ├── config.js               # Env config (PORT, HOST, DATA_DIR, INSTITUTION_EMAIL_DOMAIN, ALLOWED_HOSTS)
    ├── schema.sql              # Complete SQLite DDL
    ├── db.js                   # SQLite init, transaction(), seed & record mappers
    ├── http.js                 # RequestError, JSON body/response helpers, validators, static files
    ├── auth.js                 # Session cookies, role guards, access-code sign-in
    ├── sse.js                  # EventSource live-update stream (/api/publication/updates)
    ├── workflows.js            # Shared validation, optimistic locking & SQLite CRUD helpers
    └── routes/
        ├── public.js           # [Live] Health, public programme snapshot, SSE stream
        ├── publishing.js       # [Live] Publishing workspace CRUD & event review
        ├── auth.js             # [Nirav] /api/auth/me (live) + institutional SSO/OTP
        ├── members.js          # [Nirav] /api/members/* roster governance
        ├── notifications.js    # [Akshay] /api/notifications/* public & members-only feed
        ├── bookings.js         # [Akshay] /api/venues/* & /api/bookings/* shared storage
        └── reports.js          # [Akshay] /api/reports/*, /api/archives/* & /api/settings
```

---

## 2. SQLite Schema Summary (`server/schema.sql`)

All tables are initialized automatically on server start via `server/schema.sql`.

| Table | Purpose | Key Columns & Constraints | Owner |
| :--- | :--- | :--- | :--- |
| `publication` | Monotonic SSE revision counter | `id = 1`, `revision` | Shared |
| `groups` | Club & Committee tenants | `id`, `content` (JSON), `is_active`, `version` | Shared |
| `events` | Campus events & approvals | `id`, `group_id -> groups`, `content`, `status` (`Pending\|Published\|Rejected\|Unpublished`), `feature_order`, `archived`, `version` | Shared |
| `users` | Institutional user accounts | `email` (PK, `@dau.ac.in`), `display_name`, `roll_number`, `global_role` (`student\|admin`) | **Nirav** |
| `group_roles` | Convener / Deputy tenant bindings | `(group_id, email)` PK, `role` (`convener\|deputy_convener`) | **Nirav** |
| `accounts` | Local CLI fallback accounts | `id`, `role` (`admin\|club`), `group_id`, `code_hash` | Shared |
| `sessions` | Unified HTTP-only sessions | `token_hash` (PK), `account_id` OR `user_email`, `expires` | **Nirav** |
| `auth_challenges` | Institutional email OTP tokens | `id`, `email`, `code_hash`, `expires`, `consumed` | **Nirav** |
| `members` | Authoritative club member rosters | `id`, `group_id`, `student_email`, `status` (`Active\|Resigned`), `UNIQUE(group_id, student_email)` | **Nirav** |
| `notifications` | Broadcast feed items | `id`, `group_id`, `title`, `summary`, `body_markdown`, `audience_scope` (`PUBLIC\|MEMBERS_ONLY`), `category_tag`, `external_link_url`, `expires_at`, `archived` | **Akshay** |
| `venues` | Campus bookable spaces | `id`, `name` (UNIQUE), `capacity`, `location`, `approval_mode` (`Manual\|Automatic`), `active` | **Akshay** |
| `bookings` | Venue reservation requests | `id`, `group_id`, `event_id`, `audience`, `mode` (`daily\|continuous`), `date`, `through`, `start_time`, `end_time`, `attendees`, `status` (`Pending\|Approved\|Rejected\|Cancelled`), `version` | **Akshay** |
| `booking_venues` | Venues linked to each booking | `(booking_id, venue_id)` PK | **Akshay** |
| `reports` | Post-event documentation | `id`, `event_id` (UNIQUE), `group_id`, `attendance`, `level`, `summary`, `document_url`, `photos_url` | **Akshay** |
| `report_exemptions` | Admin reporting waivers | `event_id` (PK), `exempted_by`, `reason` | **Akshay** |
| `portal_settings` | Global governance & template links | `id = 1`, `constitution_url`, `linkedin_url`, `report_template_url`, `awards_template_url` | **Akshay** |

---

## 3. REST & SSE API Contract

All non-GET mutations require same-origin `Origin` header and `Content-Type: application/json`.  
Errors return `{ "error": "Human-readable message" }` with standard HTTP status codes (`400`, `401`, `403`, `404`, `409`, `413`, `415`, `422`, `429`, `501`).

### A. Public & Live Updates (Live — `server/routes/public.js`)
| Method | Endpoint | Auth | Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | `200 { ok: true, revision }` |
| `GET` | `/api/publication` | Public | `200 { revision, events[], groups[] }` (excludes `archived=1` and `Club only` events) |
| `GET` | `/api/publication/updates` | Public | `text/event-stream` emitting `revision` numbers on mutation |

### B. Institutional Auth, SSO & Roles (`server/routes/auth.js` — Nirav — Live)
| Method | Endpoint | Auth | Request / Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/auth/config` | Public | `200 { institutionName, emailDomain, otpConfigured, ssoConfigured }` |
| `GET` | `/api/auth/me` | Session | `200 { id, email, displayName, rollNumber, role, group, managedGroups[], groupRoles[], memberGroups[], authType, institutionName, emailDomain, ssoConfigured }` |
| `POST` | `/api/auth/sign-out` | Session | `200 { ok: true }` (clears session cookies) |
| `POST` | `/api/auth/otp/request` | Public | `{ email }` → validates `@INSTITUTION_EMAIL_DOMAIN`, stores salted SHA-256 OTP in `auth_challenges`, sends via configured email provider (`resend` or `webhook`); never returns or logs codes (`202 { ok, challengeId, expiresIn, delivery }`) |
| `POST` | `/api/auth/otp/verify` | Public | `{ email, code, challengeId?, displayName?, rollNumber? }` → rate-limited (5 wrong tries max), defaults new users to `student`, creates `sessions` row, sets `HttpOnly` cookie, returns `/api/auth/me` payload |
| `GET` | `/api/auth/roles` | Admin | `200 { admins[], groupRoles[] }` |
| `PUT` | `/api/auth/roles` | Admin | `{ scope: 'global', email, role: 'admin'\|'student' }` OR `{ scope: 'group', groupId, email, role: 'convener'\|'deputy_convener'\|'remove' }` |
| `GET` | `/api/auth/sso/login` & `/callback` | Public | PKCE OIDC Authorization Code flow restricted to `INSTITUTION_EMAIL_DOMAIN` (`501` until `OIDC_*` env vars are configured) |

Sample `GET /api/auth/me` response (used by Akshay’s feed and booking authorization):
```json
{
  "id": "convener@dau.ac.in",
  "email": "convener@dau.ac.in",
  "displayName": "Aarav Mehta",
  "rollNumber": "202401001",
  "role": "club",
  "group": "music-club",
  "managedGroups": ["music-club"],
  "groupRoles": [{ "groupId": "music-club", "role": "convener" }],
  "memberGroups": ["photography-and-movie-making-club"],
  "authType": "institutional",
  "institutionName": "Dhirubhai Ambani University",
  "emailDomain": "dau.ac.in",
  "ssoConfigured": false
}
```

### C. Member Roster Governance (`server/routes/members.js` — Nirav — Live)
| Method | Endpoint | Auth | Request / Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/members` | Club / Admin | Query: `group=<id>`, `status=Active\|Resigned`, `q`. Returns `200 { group, members[] }` (`club` restricted to `managedGroups`; `student` gets `403`) |
| `POST` | `/api/members` | Club / Admin | `{ groupId, name, email, role?, roll?, phone?, since? }` → enforces `@INSTITUTION_EMAIL_DOMAIN`, rejects duplicates (`409`), inserts `Active` member (`201`) |
| `POST` | `/api/members/import` | Club / Admin | `{ groupId, rows: [...] }` or `{ groupId, csv: "..." }`, optional `updateExisting: boolean` → transactional batch import (up to 500 rows), returns `{ groupId, added, updated, skipped, errors[] }` |
| `PATCH` | `/api/members/:id` | Club / Admin | `{ version, name?, email?, role?, roll?, phone?, since?, status?: 'Active'\|'Resigned', left?, reason? }` → optimistic locking (`409`), updates member or marks resigned (`200`) |
| `DELETE` | `/api/members/:id` | Club / Admin | Permanently removes member row (`200 { ok: true, id }`) |
| `GET` | `/api/members/export` | Club / Admin | Query: `group=<id>`. `text/csv` attachment with formula-injection neutralization |

### D. Student Notification Feed (`server/routes/notifications.js` — Akshay)
| Method | Endpoint | Auth | Request / Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/notifications` | Student+ | Query: `group`, `tag`, `scope` (`PUBLIC\|MEMBERS_ONLY`), `q`, `includeExpired=false`. **Server-side rule:** return `MEMBERS_ONLY` rows **only** when `group_id IN (SELECT group_id FROM members WHERE student_email = ? AND status = 'Active')` or user manages that group / is `admin`. |
| `POST` | `/api/notifications` | Club / Admin | `{ groupId, title, summary, bodyMarkdown, audienceScope, categoryTag, externalLinkUrl, venue?, eventDate?, expiresAt? }` → `201`, increments revision & broadcasts SSE |
| `PATCH` | `/api/notifications/:id` | Club / Admin | `{ version, ...fields, archived? }` → `200`, increments revision & broadcasts SSE |

### E. Venues & Bookings (`server/routes/bookings.js` — Akshay)
| Method | Endpoint | Auth | Request / Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/venues` | Public / Session | `200 { venues[] }` (`active = 1` for public/clubs; all for admin) |
| `POST` | `/api/venues` | Admin | `{ name, category, capacity, location, approvalMode, active }` → `201` |
| `PATCH` | `/api/venues/:id` | Admin | `{ version, ...fields }` → `200` |
| `GET` | `/api/bookings` | Session | Query: `scope=schedule\|mine\|queue`, `status`, `venue`, `month`. `schedule` returns `Approved` bookings; `mine` returns `managedGroups`; `queue` requires `admin`. |
| `POST` | `/api/bookings` | Club / Admin | `{ groupId, eventId?, name, description, audience, mode, date, through, startTime, endTime, attendees, venues[], permissionUrl? }` → transactional notice check (`20/14/1` days), capacity sum check, overlap conflict check (`409` on overlap), sets `Approved` if all venues have `approval_mode = 'Automatic'`, else `Pending` (`201`). |
| `PATCH` | `/api/bookings/:id` | Club (`Pending`) / Admin | `{ version, ...fields }` → re-runs validation & conflict checks (`200`) |
| `POST` | `/api/bookings/:id/review` | Admin (or Club `Cancelled`) | `{ action: 'Approved'\|'Rejected'\|'Cancelled', approvedVenues?, note?, version }` → checks overlap atomically before approving (`200`) |

### F. Reports, Exemptions, Archives & Settings (`server/routes/reports.js` — Akshay)
| Method | Endpoint | Auth | Request / Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/reports` | Club / Admin | `200 { events[], reports[], exemptions[] }` (past approved events with computed status `Outstanding\|Submitted\|Exempt`) |
| `PUT` | `/api/reports/:eventId` | Club / Admin | `{ attendance, level, summary, documentUrl, photosUrl, participantsUrl?, awardsUrl? }` → upserts `reports` if event is eligible and not exempt (`200`) |
| `POST` | `/api/reports/:eventId/exemption` | Admin | `{ exempt: boolean, reason? }` → toggles `report_exemptions` (`409` if report already submitted) |
| `GET` | `/api/reports/export` | Admin | `text/csv` export of all submitted reports |
| `PATCH` | `/api/archives/:eventId` | Admin | `{ archived: boolean, version }` → toggles `events.archived` and broadcasts SSE update |
| `GET` | `/api/settings` | Public | `200 { constitutionUrl, linkedinUrl, reportTemplateUrl, awardsTemplateUrl, version }` |
| `PATCH` | `/api/settings` | Admin | `{ version, constitutionUrl, linkedinUrl, reportTemplateUrl, awardsTemplateUrl }` → `200` |


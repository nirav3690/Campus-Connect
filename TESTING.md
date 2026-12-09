# Campus-Connect — Test Verification & Critique (`TESTING.md`)

> **Course:** IT643 — Design & Technology (D&T)  
> **Suite Location:** [`sbg-portal/tests/`](./sbg-portal/tests/) (`node --test tests/*.test.js` via `cd sbg-portal && npm test`)  
> **Run Mode:** Black-box HTTP + SQLite integration tests spawning live `node server.cjs` child processes against ephemeral `DATA_DIR` folders and a localhost fake OTP email webhook ([`tests/helpers.js:9-100`](./sbg-portal/tests/helpers.js#L9-L100)), plus an isolated Node `vm` frontend check (`tests/frontend.test.js`).

---

## 1. Rule-to-Test Verification Matrix

Every row below maps one of the **five enforced rules** in [`DESIGN.md`](./DESIGN.md#2-five-rules-the-product-enforces) directly to the test assertions that verify it:

| Rule Enforced | Test `file:line` | If Untested — What Stops You? |
| :--- | :--- | :--- |
| **1. Institutional Email Guardrail & Roster Boundary** (`@dau.ac.in` only, hashed/rate-limited single-use OTPs, never logged/echoed, default `student` role, no self-subscription) | [`sbg-portal/tests/auth.test.js:19-95`](./sbg-portal/tests/auth.test.js#L19-L95) (`@gmail.com` / subdomain `422`, `devCode` absent, log scan clean, 5-attempt lockout, expired `401`, reuse `401`, `student` default, non-promotion despite `ADMIN_EMAILS`); [`sbg-portal/tests/auth.test.js:145-169`](./sbg-portal/tests/auth.test.js#L145-L169) (`BOOTSTRAP_*`); [`sbg-portal/tests/members.test.js:37-46, 66-91`](./sbg-portal/tests/members.test.js#L37-L46) (`401`/`403` no self-subscribe, `@gmail.com` `422`, duplicate `409`) | A loose domain check (allowing `user@sub.dau.ac.in` or Gmail), OTP brute-force without challenge lockout, OTP leakage to stdout logs, or students adding themselves directly to `members` would silently bypass campus access control. |
| **2. Dual-Stream Notification Visibility & Immediate Revocation** (`PUBLIC` campus feed vs. `MEMBERS_ONLY` restricted to active roster; immediate loss on `Resigned`/`DELETE`; revision-only SSE) | [`sbg-portal/tests/notifications.test.js:118-178`](./sbg-portal/tests/notifications.test.js#L118-L178) (`PUBLIC` visible pre-join, `MEMBERS_ONLY` unlocked on `POST /api/members` `201`, revoked immediately on `Resigned` `PATCH` at `148-156` and `DELETE` at `170-178`); [`sbg-portal/tests/notifications.test.js:239-276`](./sbg-portal/tests/notifications.test.js#L239-L276) (SSE stream carries `revision` only, omitting `secretTitle`) | Ex-members could keep reading private club rehearsals via cached queries or omitted `status = 'Active'` SQL predicates, or real-time SSE events could leak `MEMBERS_ONLY` titles into unauthenticated browser tabs. |
| **3. Multi-Tenant Ownership Isolation** (Conveners/Deputies scoped to `managedGroups`; cross-club requests blocked with `403`) | [`sbg-portal/tests/members.test.js:48-63`](./sbg-portal/tests/members.test.js#L48-L63) (list/create/import/export on `programming-club` rejected `403` for `music-club` convener & deputy); [`sbg-portal/tests/notifications.test.js:58-68`](./sbg-portal/tests/notifications.test.js#L58-L68); [`sbg-portal/tests/bookings.test.js:209-213`](./sbg-portal/tests/bookings.test.js#L209-L213); [`sbg-portal/tests/reports.test.js:95-105`](./sbg-portal/tests/reports.test.js#L95-L105); [`sbg-portal/tests/publishing.test.js:69-75`](./sbg-portal/tests/publishing.test.js#L69-L75) | Modifying a `groupId` in query params or JSON bodies could let one club's representative read or overwrite another club's student roster, venue requests, profiles, or reports. |
| **4. Venue Booking Capacity, Conflict & Notice Governance** (`20/14/1`-day windows, capacity limit, daily & multi-day `continuous` `409` overlap, auto/partial review, schedule redaction) | [`sbg-portal/tests/bookings.test.js:38-184`](./sbg-portal/tests/bookings.test.js#L38-L184) (admin-only venue CRUD, 20-day `422`, over-capacity `422`, auto-approve + touching slot allowed + overlap `409`, schedule omits `permissionUrl`/`reviewNote`, capacity shrink blocked `409`); [`sbg-portal/tests/bookings.test.js:216-229, 259-347`](./sbg-portal/tests/bookings.test.js#L259-L347) (partial venue approval, 14-day check, interior-day continuous clash `409`, rejection notes) | Double-booked halls, events oversized for venue fire capacity, leaked faculty permission URLs on public calendars, or unapproved short-notice events would go undetected until two clubs collide at the same venue. |
| **5. Concurrency Safety & Spreadsheet Export Hygiene** (Optimistic `version` lock `409`, transactional CSV import, `'` formula escaping) | [`sbg-portal/tests/members.test.js:93-98, 114-141`](./sbg-portal/tests/members.test.js#L93-L141) (stale `version: 99` `409`, atomic batch import summary `added: 2, skipped: 1, errors: 1`, `'=HYPERLINK` neutralization); [`sbg-portal/tests/notifications.test.js:181-186`](./sbg-portal/tests/notifications.test.js#L181-L186); [`sbg-portal/tests/bookings.test.js:280-284`](./sbg-portal/tests/bookings.test.js#L280-L284); [`sbg-portal/tests/reports.test.js:124-127`](./sbg-portal/tests/reports.test.js#L124-L127) (`'=CMD(` neutralized) | Two co-leads saving in separate tabs would silently clobber roster resignations or bookings, or a hostile string in a roster row/report summary could trigger spreadsheet formula execution when opened in Excel. |

*(Supporting Regression Checks Also Executed in the Same Suite: Prototype schema upgrade without data or session loss in [`tests/upgrade.test.js:13-135`](./sbg-portal/tests/upgrade.test.js#L13-L135), and full server restart persistence for bookings, reports, and settings in [`tests/reports.test.js:195-283`](./sbg-portal/tests/reports.test.js#L195-L283).)*

---

## 2. Rule Coverage Summary

- **Rules Tested:** **5 of 5** enforced rules have end-to-end HTTP + SQLite integration assertions exercising real validation, error status codes, and persistence.
- **Unverified / Mocked External Boundaries:**  
  1. **Live Resend Email & University OIDC IdP:** OTP verification is tested through the local webhook fake mailer (`OTP_DELIVERY=webhook`, `helpers.js:9-52`), and `/api/auth/sso/login` is tested only for its unconfigured `501` guard ([`tests/auth.test.js:129-137`](./sbg-portal/tests/auth.test.js#L129-L137)) rather than a live Resend API key or university OIDC tenant.  
  2. **Browser UI Execution:** Frontend views run inside a Node `vm` mock rather than headless Chromium (see weak-test critique below).

---

## 3. Critique: One Weak Test and Why

- **Target Test:** [`sbg-portal/tests/frontend.test.js:8-132`](./sbg-portal/tests/frontend.test.js#L8-L132) (`"loads all scripts from index.html in order and renders public & preview routes"`).
- **Why It Is Weak:**
  1. **No-Op DOM & Always-Failing Network Stubs:** Every DOM element returned by `getElementById` / `querySelector` comes from `fakeNode()` (`lines 14-25`), where `addEventListener`, `classList.toggle`, and `setAttribute` do nothing, `querySelectorAll` always returns `[]`, and `fetch` resolves statically to `{ ok: false }` (`line 69`).
  2. **Trivial Output Assertions:** Across 21 hash routes (`lines 81-101`), the test checks `appEl.innerHTML.length > 50` and a handful of substring checks (`'Event records'`, `'Shared rosters'`, `'Report tracking'` at `94, 120-132`).
  3. **Bugs That Pass Undetected:** Because event listeners never fire and live `fetch()` payloads are never exercised against `server.cjs`, this test passes even if:
     - A submit button handler in `workspace-members.js` or `notifications.js` is unbound or sends the wrong HTTP verb/JSON field name (e.g., `version` missing, causing live `409` failures);
     - An injected empty-state or runtime fallback string happens to exceed 50 characters;
     - CSS classes hide an interactive dialog or break layout geometry.
- **How to Replace/Strengthen It:** Keep `frontend.test.js` strictly as a fast script-load smoke check, and supplement it with a real browser test (e.g., Playwright against `node server.cjs`) that submits an OTP login, adds a roster member via the UI form, and verifies the rendered DOM reflects `MEMBERS_ONLY` notices end-to-end.


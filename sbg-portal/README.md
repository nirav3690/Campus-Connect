# SBG / DAU — Premium Website Redesign

A standalone frontend for the Student Body Government website at Dhirubhai Ambani University, modularized for **Campus-Connect** development. The original landing page opens the student-facing site.

## Run locally with shared publishing

From this folder, use Node.js 24 or later. The service binds to `127.0.0.1:8137` by default and stores changes in `.sbg-local/publishing.sqlite` (configurable via `PORT`/`SBG_PORT`, `HOST`, `DATA_DIR`/`SBG_DATA_DIR`, `ALLOWED_HOSTS`, `PUBLIC_ORIGIN`, and `INSTITUTION_EMAIL_DOMAIN`). The first run imports the existing public programme and directory.

```powershell
node server.cjs account admin
node server.cjs account club music-club
node server.cjs user-role admin@dau.ac.in admin
node server.cjs group-role music-club convenor@dau.ac.in convener
node server.cjs
```

Run automated tests with `node --test tests/*.test.js`. See [DEPLOYMENT.md](./DEPLOYMENT.md) for shared hosting (Render / Docker / persistent SQLite disk / OTP & OIDC setup).

Each account command displays a generated access code in your terminal. Save it privately. Run `node server.cjs groups` to find other group IDs. Reissuing a code signs out existing sessions for that account.

Open `http://127.0.0.1:8137/`. From **Menu → Student login → Open publishing workspace**, sign in as `admin` or the group ID. Club submissions follow the event notice rules. Administrators can review pending events, edit or unpublish published entries, and pin up to three featured events. Organisers can publish changes to their own public profiles and leadership. Public Events, Calendar, Archive, and group pages refresh after a published change.

## Run as a standalone preview

Open `index.html` in a modern browser for the standalone frontend and its sample workspaces. Shared publishing is available when running the Node service above.

## Project structure & documentation

- [API_CONTRACT.md](./API_CONTRACT.md) — Complete SQLite schema, REST/SSE API contract, and backend module ownership between teammates.
- `data/` — DAU club/committee directory (`directory.js`) and sourced events/spaces (`content.js`).
- `frontend/` — Modular frontend scripts split by public pages, live publishing, and workspace features (`bookings`, `reports`, `members`, `admin`).
- `server/` — Modular Node.js backend (`config.js`, `schema.sql`, `db.js`, `http.js`, `auth.js`, `sse.js`, and `routes/*`).

## What to try

- **Public site** — Browse About SBG, the searchable club and committee directory, campus spaces, and a sourced programme of published events. The archive includes documented campus events from 2022 onward.
- **Club preview** — Open **Student login** from the main menu, then choose **Club preview**. Register an event, request venue time, update a pending booking, manage a roster, and submit a report for the sample Design Thinking Workshop.
- **Admin preview** — Leave the club preview and select **Admin preview**. Open **Booking requests** or **Event registrations** to review pending items. An approved booking appears in the master schedule. Use **View preview events** to see public events approved in this browser. Admins can manage groups and venues, track report submissions and exemptions, export reports and rosters, update portal links, and archive completed events.

## Data and integration

Published content in `data/content.js` was checked on 4 December 2026. Each event detail links to its DAU or organiser source. Group names and public contact details come from the [DAU Dean (Students) directory](https://www.daiict.ac.in/dean-students).

The local workspace uses sample events, venues, bookings, reports and rosters. Changes are stored in the current browser. Use fictional information when trying the forms. The workflow is based on the [published SBG feature and route documentation](https://github.com/sbg-core-coder/SBG-Website).

## Photos

Place supplied images under `assets/` and add them to `campusPhotos` in `data/content.js`. Use `sbg-core-team` for the About photo, `synapse-2026`, `concours-2026` and `ifest-2026` for the featured events, and group IDs such as `music-club` for their profiles. A photo entry includes `src`, `alt`, and optional `credit`, `source` and `position` fields. Event and group photos also appear on their relevant cards.

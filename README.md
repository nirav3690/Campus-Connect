# Campus-Connect: Centralized Campus Notification & Club Operations Portal

> **Course:** IT643 — Design & Technology (D&T) Lab Project  
> **Live URL:** <https://campus-connect-sbg.onrender.com>  
> **Repository:** <https://github.com/nirav3690/Campus-Connect>

A centralized, multi-tenant campus portal built on Node.js 24 (`node:http` + `node:sqlite`) that unifies DAU club announcements (`PUBLIC` and roster-gated `MEMBERS_ONLY` feeds), event publishing, venue bookings, shared club rosters, and post-event reporting in one dashboard.

---

## Live Deployment

- **App:** <https://campus-connect-sbg.onrender.com>
- **Health Check:** <https://campus-connect-sbg.onrender.com/api/health>
- **Deploy Config:** [`render.yaml`](./render.yaml) & [`sbg-portal/DEPLOYMENT.md`](./sbg-portal/DEPLOYMENT.md)

---

## Run Locally (4 Commands)

Requires **Node.js 24+** (uses built-in `node:sqlite`, zero external runtime dependencies):

```powershell
cd sbg-portal
npm test
node server.cjs doctor
node server.cjs
```

- Opens the portal at `http://127.0.0.1:8137/` with SQLite stored in `.sbg-local/publishing.sqlite`.
- Optional local provisioning: run `node server.cjs user-role <email>@dau.ac.in admin` or configure `RESEND_API_KEY` / `BOOTSTRAP_*` in [`sbg-portal/.env.example`](./sbg-portal/.env.example).
- For offline sample preview without a server, open [`sbg-portal/index.html`](./sbg-portal/index.html) directly in a browser.

---

## Course & Project Documentation

| Document | Purpose |
| :--- | :--- |
| [**`UBIQUITOUS_LANGUAGE.md`**](./UBIQUITOUS_LANGUAGE.md) | Canonical domain glossary, `Named in code at` references, invariants, and resolved ambiguities |
| [**`DESIGN.md`**](./DESIGN.md) | Five enforced rules, three architecture/design decisions, boundary definition, and AI disclosure |
| [**`TESTING.md`**](./TESTING.md) | Rule-to-test matrix (`file:line`), rule coverage count, and weak-test critique |
| [**`PROBLEM_STATEMENT.md`**](./PROBLEM_STATEMENT.md) | Target audience, campus communication pain points, and scope |
| [**`sbg-portal/README.md`**](./sbg-portal/README.md) | Detailed SBG portal setup, CLI commands, and preview workflows |
| [**`sbg-portal/API_CONTRACT.md`**](./sbg-portal/API_CONTRACT.md) | Complete SQLite schema, REST/SSE endpoints, and module boundaries |

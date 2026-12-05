# Shared Deployment Guide (`sbg-portal`)

This service uses **Node.js 24+** (`node:sqlite`, zero external npm dependencies) and persists all data in a single SQLite database (`$DATA_DIR/publishing.sqlite`).

## 1. Option A — Deploy via Render (`render.yaml`)

1. Create a **Web Service** on Render pointing at `sbg-portal/` (it auto-detects `Dockerfile` and `render.yaml`).
2. Attach the persistent disk mounted at `/data` (required so `publishing.sqlite` survives redeploys and restarts).
3. Set the required secrets in Render:
   - `PUBLIC_ORIGIN=https://<your-service>.onrender.com`
   - `ALLOWED_HOSTS=<your-service>.onrender.com`
   - Email OTP delivery: set `OTP_DELIVERY=resend`, `RESEND_API_KEY`, and `EMAIL_FROM` (or `OTP_DELIVERY=webhook` + `EMAIL_WEBHOOK_URL`), **or** configure `OIDC_*` for Google Workspace / institutional SSO.
   - Provision initial admin & conveners via CLI (`node server.cjs user-role <email>@dau.ac.in admin`). Signing in alone never grants admin or organiser permissions.
4. Verify health at `GET https://<your-service>.onrender.com/api/health`.

## 2. Option B — Deploy via Docker on any VM / Railway / Fly.io

```powershell
docker build -t campus-connect-sbg .
docker run -d --name sbg-portal -p 8137:8137 -v sbg_data:/data `
  -e PUBLIC_ORIGIN=https://your-domain.example `
  -e ALLOWED_HOSTS=your-domain.example `
  -e OTP_DELIVERY=resend `
  -e RESEND_API_KEY=re_xxxxxxxxx `
  campus-connect-sbg
```

## 3. Provisioning Admins & Club Conveners

- **Via CLI (local or container shell):**
  ```powershell
  node server.cjs user-role admin@dau.ac.in admin
  node server.cjs group-role music-club convenor@dau.ac.in convener
  node server.cjs group-role music-club deputy@dau.ac.in deputy_convener
  ```
- **Via API (once signed in as Platform Admin):**
  - `PUT /api/auth/roles` with `{ "scope": "group", "groupId": "music-club", "email": "convenor@dau.ac.in", "role": "convener" }`
  - `PUT /api/auth/roles` with `{ "scope": "global", "email": "other@dau.ac.in", "role": "admin" }`


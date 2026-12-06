# Shared Deployment Guide (`sbg-portal`)

This service runs on **Node.js 24+** (`node:sqlite`, zero external npm dependencies) and persists all data in `$DATA_DIR/publishing.sqlite`.

---

## 1. Choose Your Sign-In Delivery Method

Because `sbg-portal` enforces `@dau.ac.in` addresses (`INSTITUTION_EMAIL_DOMAIN=dau.ac.in`):

- **Option A — University Google Workspace OIDC (Recommended if you don’t control `@dau.ac.in` DNS):**
  Create a free OAuth 2.0 Web Client in Google Cloud Console (`Authorized redirect URI`: `https://<your-host>/api/auth/sso/callback`) and set:
  ```env
  OIDC_CLIENT_ID=...
  OIDC_CLIENT_SECRET=...
  OIDC_AUTH_URL=https://accounts.google.com/o/oauth2/v2/auth
  OIDC_TOKEN_URL=https://oauth2.googleapis.com/token
  OIDC_USERINFO_URL=https://openidconnect.googleapis.com/v1/userinfo
  OIDC_SCOPE=openid email profile
  ```
  When configured, `#/login` shows **Sign in with University SSO** restricted to `@dau.ac.in` (`hd=dau.ac.in`).

- **Option B — Email OTP via Resend or Webhook:**
  - Set `OTP_DELIVERY=resend`, `RESEND_API_KEY=...`, and `EMAIL_FROM=...` (requires a verified sender domain in Resend), **or**
  - Set `OTP_DELIVERY=webhook`, `EMAIL_WEBHOOK_URL=https://...`, and optional `EMAIL_WEBHOOK_SECRET=...`.

*(Access-code publishing accounts created via `node server.cjs account ...` remain available as an emergency/local fallback.)*

---

## 2. Deploy to Render (Blueprint)

A root [`render.yaml`](../render.yaml) is included at the repository root (`rootDir: sbg-portal`).

1. In Render, choose **New → Blueprint** and select `nirav3690/Campus-Connect`.
2. Render attaches the persistent disk mounted at `/data` (required so `publishing.sqlite` survives redeploys/restarts; note Render disks require a paid `starter` instance).
3. Render automatically injects `RENDER_EXTERNAL_URL` and `RENDER_EXTERNAL_HOSTNAME`, which `server/config.js` auto-detects for `PUBLIC_ORIGIN` and `ALLOWED_HOSTS`.
4. Add your chosen auth secrets (`OIDC_*` or `RESEND_API_KEY` + `EMAIL_FROM`).
5. Check `GET https://<your-service>.onrender.com/api/health` and run `node server.cjs doctor` in the Render Shell.

---

## 3. Deploy via Docker / Railway / Fly.io / VPS

1. **Test locally with Docker Compose:**
   ```powershell
   cd sbg-portal
   copy .env.example .env
   docker compose up --build
   ```
2. **Manual Docker run (any Linux VM / Railway / Fly.io):**
   ```powershell
   docker build -t campus-connect-sbg .
   docker run -d --name sbg-portal -p 8137:8137 -v sbg_data:/data `
     -e PUBLIC_ORIGIN=https://your-domain.example `
     -e ALLOWED_HOSTS=your-domain.example `
     -e TRUST_PROXY=1 `
     -e OTP_DELIVERY=resend `
     -e RESEND_API_KEY=re_xxxxxxxxx `
     campus-connect-sbg
   ```
   *(Note: If your host mounts `/data` owned by `root`, ensure UID `1000` (`node`) can write to it, e.g., `chown -R 1000:1000 /path/to/data` or `RAILWAY_RUN_UID=0`.)*

---

## 4. Post-Deploy Provisioning & Smoke Checklist

1. **Run readiness check inside the deployed container/shell:**
   ```powershell
   node server.cjs doctor
   ```
2. **Grant initial Platform Admin and Club Conveners:**
   ```powershell
   node server.cjs user-role your-admin@dau.ac.in admin
   node server.cjs group-role music-club convenor@dau.ac.in convener
   node server.cjs group-role music-club deputy@dau.ac.in deputy_convener
   ```
   *(Admins can also assign roles via `PUT /api/auth/roles` once signed in.)*
3. **Verify across 3 accounts on the live URL:**
   - **Student account:** Sign in (`@dau.ac.in`), confirm `role: "student"`, verify `PUBLIC` notices load and `MEMBERS_ONLY` notices are hidden until added to the club’s roster.
   - **Club organiser (`convener` / `deputy`):** Add the student to `/#/members`, verify `MEMBERS_ONLY` notice becomes visible immediately for the student, then mark `Resigned` and verify immediate revocation.
   - **Admin account:** Test event approval, booking review, report exemption, archive toggle, and restart persistence.

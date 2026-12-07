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

---

## 2. Deploy to Render (Free Blueprint)

A root [`render.yaml`](../render.yaml) is included at the repository root (`rootDir: sbg-portal`, `plan: free`).

1. In Render, choose **New → Blueprint** and select `nirav3690/Campus-Connect`.
2. Render automatically injects `RENDER_EXTERNAL_URL` and `RENDER_EXTERNAL_HOSTNAME`, which `server/config.js` auto-detects for `PUBLIC_ORIGIN` and `ALLOWED_HOSTS`.
3. Add environment variables in Render Dashboard → **Environment**:
   - Sign-in config: `OIDC_*` (Option A) **or** `OTP_DELIVERY` + `RESEND_API_KEY` / `EMAIL_WEBHOOK_URL` (Option B).
   - **Startup provisioning (since Render Free has no Shell tab):**
     - `BOOTSTRAP_ADMIN_EMAILS=<your-admin>@dau.ac.in`
     - `BOOTSTRAP_GROUP_ROLES=music-club:<convenor>@dau.ac.in:convener`
     - *(Optional publishing fallback)* `BOOTSTRAP_ADMIN_CODE=<strong-passphrase>` so `admin` can also sign in at `#/publishing`.
4. Check `GET https://<your-service>.onrender.com/api/health`.

> [!NOTE]
> Render Free instances spin down after 15 minutes of inactivity and use an ephemeral filesystem (SQLite resets on restart/redeploy, and `BOOTSTRAP_*` re-provisions your initial roles on wake-up). If you need permanent persistence across restarts, upgrade Render to Starter + attach a `/data` persistent disk, or deploy via Docker on a persistent host.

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
   *(Note: If your host mounts `/data` owned by `root`, ensure UID `1000` (`node`) can write to it, e.g., `chown -R 1000:1000 /path/to/data`.)*

---

## 4. Provisioning & Smoke Checklist

- **Hosts with shell access:** run `node server.cjs doctor`, `node server.cjs user-role <email>@dau.ac.in admin`, and `node server.cjs group-role <group-id> <email>@dau.ac.in convener`.
- **Verify across 3 accounts on the live URL:**
  - **Student account:** Sign in (`@dau.ac.in`), confirm `role: "student"`, verify `PUBLIC` notices load and `MEMBERS_ONLY` notices stay hidden until added to a club’s roster.
  - **Club organiser (`convener` / `deputy`):** Add the student to `/#/members`, verify `MEMBERS_ONLY` notice appears immediately for the student, then mark `Resigned` and verify immediate revocation.
  - **Admin account:** Test event approval, booking review, report exemption, and archive toggle.

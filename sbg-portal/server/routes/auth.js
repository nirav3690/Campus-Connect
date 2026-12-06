const { createHash, randomBytes } = require('node:crypto');
const config = require('../config');
const { db } = require('../db');
const { RequestError, sendJSON, redirect, readJSON, textField } = require('../http');
const {
  parseCookies,
  formatCookie,
  formatSessionCookie,
  buildAuthPayload,
  accountFrom,
  requireAdmin,
  normalizeInstitutionalEmail,
  createInstitutionalSession,
  assignGlobalRole,
  assignGroupRole,
  requestEmailOtp,
  verifyEmailOtp,
  signOut
} = require('../auth');

function base64UrlSha256(value) {
  return createHash('sha256').update(value).digest('base64url');
}

function encodeSsoState(payload) {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function decodeSsoState(token) {
  try {
    return JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

async function handleAuthRoutes(req, res, pathname, origin, searchParams) {
  if (!pathname.startsWith('/api/auth')) return false;

  if (req.method === 'GET' && pathname === '/api/auth/config') {
    sendJSON(res, 200, {
      institutionName: config.institutionName,
      emailDomain: config.emailDomain,
      otpConfigured: config.otpConfigured,
      ssoConfigured: config.oidc.configured
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/auth/me') {
    const account = accountFrom(req);
    if (!account) throw new RequestError(401, 'Not signed in.');
    sendJSON(res, 200, buildAuthPayload(account));
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/sign-out') {
    signOut(req, res, origin);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/otp/request') {
    const body = await readJSON(req);
    const result = await requestEmailOtp(req, body);
    sendJSON(res, 202, result);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/otp/verify') {
    const body = await readJSON(req);
    const { token, account } = verifyEmailOtp(req, body);
    sendJSON(res, 200, buildAuthPayload(account), {
      'Set-Cookie': formatSessionCookie(token, config.sessionSeconds, origin)
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/auth/roles') {
    requireAdmin(req);
    const admins = db.prepare("SELECT email, display_name AS displayName, last_login_at AS lastLoginAt FROM users WHERE global_role = 'admin' ORDER BY email").all();
    const groupRoles = db.prepare(`
      SELECT gr.group_id AS groupId, gr.email, gr.role, gr.assigned_by AS assignedBy, gr.assigned_at AS assignedAt, u.display_name AS displayName
      FROM group_roles gr
      LEFT JOIN users u ON u.email = gr.email
      ORDER BY gr.group_id, gr.email
    `).all();
    sendJSON(res, 200, { admins, groupRoles });
    return true;
  }

  if (req.method === 'PUT' && pathname === '/api/auth/roles') {
    const admin = requireAdmin(req);
    const body = await readJSON(req);
    const email = normalizeInstitutionalEmail(body.email);
    const scope = textField(body, 'scope', 20, { required: true });

    if (scope === 'global') {
      const role = textField(body, 'role', 20, { required: true });
      const updated = assignGlobalRole(email, role);
      sendJSON(res, 200, { ok: true, user: updated });
      return true;
    }

    if (scope === 'group') {
      const groupId = textField(body, 'groupId', 120, { required: true });
      const role = textField(body, 'role', 20, { required: true });
      const updated = assignGroupRole(groupId, email, role, admin.id);
      sendJSON(res, 200, { ok: true, groupId, roles: updated });
      return true;
    }

    throw new RequestError(422, 'Role scope must be "global" or "group".');
  }

  if (req.method === 'GET' && pathname === '/api/auth/sso/login') {
    if (!config.oidc.configured) {
      throw new RequestError(501, 'University OIDC SSO is not configured yet. Configure OIDC_* variables or use /api/auth/otp/request.');
    }
    const state = randomBytes(24).toString('base64url');
    const codeVerifier = randomBytes(32).toString('base64url');
    const nextParam = searchParams.get('next') || '#/workspace';
    const safeNext = /^#\/[a-z0-9/?=&_-]*$/i.test(nextParam) ? nextParam : '#/workspace';
    const redirectUri = config.oidc.redirectUri || `${origin}/api/auth/sso/callback`;

    const authUrl = new URL(config.oidc.authUrl);
    authUrl.searchParams.set('client_id', config.oidc.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', config.oidc.scope);
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', base64UrlSha256(codeVerifier));
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('hd', config.emailDomain);

    const stateCookie = encodeSsoState({ state, codeVerifier, next: safeNext, exp: Math.floor(Date.now() / 1000) + 600 });
    redirect(res, authUrl.href, {
      'Set-Cookie': formatCookie(config.ssoStateCookie, stateCookie, 600, origin, '/api/auth/sso')
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/auth/sso/callback') {
    if (!config.oidc.configured) {
      throw new RequestError(501, 'University OIDC SSO is not configured yet.');
    }
    const code = searchParams.get('code') || '';
    const state = searchParams.get('state') || '';
    const cookies = parseCookies(req);
    const saved = decodeSsoState(cookies[config.ssoStateCookie] || '');
    if (!code || !state || !saved || saved.state !== state || saved.exp < Math.floor(Date.now() / 1000)) {
      throw new RequestError(400, 'Invalid or expired SSO login state.');
    }

    const redirectUri = config.oidc.redirectUri || `${origin}/api/auth/sso/callback`;
    const tokenResponse = await fetch(config.oidc.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: config.oidc.clientId,
        client_secret: config.oidc.clientSecret,
        code_verifier: saved.codeVerifier
      })
    });
    if (!tokenResponse.ok) throw new RequestError(502, 'Could not exchange SSO authorization code.');
    const tokens = await tokenResponse.json();
    if (!tokens.access_token) throw new RequestError(502, 'Missing SSO access token.');

    const profileResponse = await fetch(config.oidc.userinfoUrl, {
      headers: { Authorization: `Bearer ${tokens.access_token}` }
    });
    if (!profileResponse.ok) throw new RequestError(502, 'Could not fetch university account profile.');
    const profile = await profileResponse.json();
    if (profile.email_verified === false) {
      throw new RequestError(403, 'Verify your institutional email before signing in.');
    }
    const email = normalizeInstitutionalEmail(profile.email);
    const { token } = createInstitutionalSession(req, {
      email,
      displayName: typeof profile.name === 'string' ? profile.name.slice(0, 120) : ''
    });

    redirect(res, `/${saved.next || '#/workspace'}`, {
      'Set-Cookie': [
        formatCookie(config.ssoStateCookie, '', 0, origin, '/api/auth/sso'),
        formatCookie(config.sessionCookie, token, config.sessionSeconds, origin)
      ]
    });
    return true;
  }

  return false;
}

module.exports = { handleAuthRoutes };

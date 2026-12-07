const { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } = require('node:crypto');
const config = require('./config');
const { db, transaction, readGroup } = require('./db');
const { RequestError, textField, sendJSON } = require('./http');

const loginAttempts = new Map();
const otpRequestLimits = new Map();
const otpVerifyLimits = new Map();
let customEmailSender = null;

function setEmailSender(sender) {
  customEmailSender = typeof sender === 'function' ? sender : null;
}

const hash = value => createHash('sha256').update(value).digest('hex');
const now = () => Math.floor(Date.now() / 1000);

function normalizeInstitutionalEmail(rawValue) {
  if (typeof rawValue !== 'string') {
    throw new RequestError(422, `Enter a valid @${config.emailDomain} email address.`);
  }
  const email = rawValue.trim().toLowerCase();
  if (!email || email.length > 160 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
    throw new RequestError(422, `Enter a valid @${config.emailDomain} email address.`);
  }
  const [, domain] = email.split('@');
  if (domain !== config.emailDomain) {
    throw new RequestError(422, `Only institutional @${config.emailDomain} email addresses are allowed.`);
  }
  return email;
}

function parseCookies(req) {
  const result = Object.create(null);
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = val;
  }
  return result;
}

function tokenFrom(req) {
  const cookies = parseCookies(req);
  const candidate = cookies[config.sessionCookie] || cookies[config.legacySessionCookie] || '';
  return /^[A-Za-z0-9_-]{43}$/.test(candidate) ? candidate : '';
}

function formatCookie(name, value, seconds, origin = '', pathPrefix = '/api') {
  const secure = origin.startsWith('https://') ? '; Secure' : '';
  return `${name}=${value}; Path=${pathPrefix}; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`;
}

function formatSessionCookie(token, seconds, origin = '') {
  return formatCookie(config.sessionCookie, token, seconds, origin, '/api');
}

function clearSessionCookies(origin = '') {
  return [
    formatCookie(config.sessionCookie, '', 0, origin),
    formatCookie(config.legacySessionCookie, '', 0, origin)
  ];
}

function buildAuthPayload(account) {
  const memberGroups = account.email
    ? db.prepare("SELECT group_id FROM members WHERE student_email = ? AND status = 'Active' ORDER BY group_id").all(account.email).map(r => r.group_id)
    : [];
  const groupRoles = account.email
    ? db.prepare('SELECT group_id AS groupId, role FROM group_roles WHERE email = ? ORDER BY group_id').all(account.email)
    : account.managedGroups.map(groupId => ({ groupId, role: 'convener' }));
  return {
    id: account.id,
    email: account.email,
    displayName: account.displayName || null,
    rollNumber: account.rollNumber || null,
    role: account.role,
    group: account.group_id,
    managedGroups: account.managedGroups,
    groupRoles,
    memberGroups,
    authType: account.authType,
    institutionName: config.institutionName,
    emailDomain: config.emailDomain,
    ssoConfigured: config.oidc.configured
  };
}

function accountFrom(req) {
  const token = tokenFrom(req);
  if (!token) return null;
  const tokenHash = hash(token);
  const currentNow = now();

  const legacy = db.prepare(`
    SELECT a.id, a.role, a.group_id
    FROM sessions s
    JOIN accounts a ON a.id = s.account_id
    WHERE s.token_hash = ? AND s.expires > ?
  `).get(tokenHash, currentNow);
  if (legacy) {
    return {
      id: legacy.id,
      email: null,
      role: legacy.role,
      group_id: legacy.group_id,
      managedGroups: legacy.group_id ? [legacy.group_id] : [],
      authType: 'access_code'
    };
  }

  const user = db.prepare(`
    SELECT u.email, u.display_name, u.roll_number, u.global_role
    FROM sessions s
    JOIN users u ON u.email = s.user_email
    WHERE s.token_hash = ? AND s.expires > ?
  `).get(tokenHash, currentNow);
  if (!user) return null;

  const managed = db.prepare('SELECT group_id, role FROM group_roles WHERE email = ? ORDER BY group_id').all(user.email);
  const isAdmin = user.global_role === 'admin';
  const primaryRole = isAdmin ? 'admin' : (managed.length ? 'club' : 'student');
  return {
    id: user.email,
    email: user.email,
    displayName: user.display_name,
    rollNumber: user.roll_number,
    role: primaryRole,
    group_id: managed[0]?.group_id || null,
    managedGroups: managed.map(row => row.group_id),
    authType: 'institutional'
  };
}

function requireAuth(req) {
  const account = accountFrom(req);
  if (!account) throw new RequestError(401, 'Sign in to continue.');
  return account;
}

function requireAdmin(req) {
  const account = requireAuth(req);
  if (account.role !== 'admin') throw new RequestError(403, 'This action requires an administrator.');
  return account;
}

function requirePublishingAccess(req) {
  const account = requireAuth(req);
  if (account.role !== 'admin' && account.role !== 'club') {
    throw new RequestError(403, 'This action requires club organiser or administrator permissions.');
  }
  return account;
}

function requireGroupAccess(req, groupId) {
  const account = requirePublishingAccess(req);
  if (!groupId || !readGroup(groupId)) {
    throw new RequestError(404, 'This group is unavailable.');
  }
  if (account.role === 'club' && !account.managedGroups.includes(groupId)) {
    throw new RequestError(403, 'You do not have permission to manage this group.');
  }
  return account;
}

function createInstitutionalSession(req, { email, displayName = '', rollNumber = '' }) {
  const previousToken = tokenFrom(req);
  const token = randomBytes(32).toString('base64url');

  transaction(() => {
    db.prepare(`
      INSERT INTO users (email, display_name, roll_number, global_role, last_login_at)
      VALUES (?, ?, ?, 'student', datetime('now'))
      ON CONFLICT(email) DO UPDATE SET
        display_name = CASE WHEN excluded.display_name != '' THEN excluded.display_name ELSE users.display_name END,
        roll_number = CASE WHEN excluded.roll_number != '' THEN excluded.roll_number ELSE users.roll_number END,
        last_login_at = datetime('now')
    `).run(email, displayName, rollNumber);

    db.prepare('DELETE FROM sessions WHERE expires <= ? OR token_hash = ?').run(now(), previousToken ? hash(previousToken) : '');
    db.prepare('INSERT INTO sessions (token_hash, user_email, expires) VALUES (?, ?, ?)').run(hash(token), email, now() + config.sessionSeconds);
  });

  const user = db.prepare('SELECT email, display_name, roll_number, global_role FROM users WHERE email = ?').get(email);
  const managed = db.prepare('SELECT group_id, role FROM group_roles WHERE email = ? ORDER BY group_id').all(email);
  const isAdmin = user.global_role === 'admin';
  const account = {
    id: user.email,
    email: user.email,
    displayName: user.display_name,
    rollNumber: user.roll_number,
    role: isAdmin ? 'admin' : (managed.length ? 'club' : 'student'),
    group_id: managed[0]?.group_id || null,
    managedGroups: managed.map(row => row.group_id),
    authType: 'institutional'
  };
  return { token, account };
}

function assignGlobalRole(rawEmail, globalRole) {
  const email = normalizeInstitutionalEmail(rawEmail);
  if (globalRole !== 'admin' && globalRole !== 'student') {
    throw new RequestError(422, 'Global role must be "admin" or "student".');
  }
  transaction(() => {
    db.prepare(`
      INSERT INTO users (email, global_role) VALUES (?, ?)
      ON CONFLICT(email) DO UPDATE SET global_role = excluded.global_role
    `).run(email, globalRole);
  });
  return db.prepare('SELECT email, display_name, global_role FROM users WHERE email = ?').get(email);
}

function assignGroupRole(groupId, rawEmail, role, assignedBy = 'cli') {
  if (!groupId || !readGroup(groupId)) {
    throw new RequestError(404, 'Choose a valid group from the directory.');
  }
  const email = normalizeInstitutionalEmail(rawEmail);
  if (!['convener', 'deputy_convener', 'remove'].includes(role)) {
    throw new RequestError(422, 'Group role must be "convener", "deputy_convener", or "remove".');
  }
  transaction(() => {
    if (role === 'remove') {
      db.prepare('DELETE FROM group_roles WHERE group_id = ? AND email = ?').run(groupId, email);
    } else {
      db.prepare('INSERT OR IGNORE INTO users (email) VALUES (?)').run(email);
      db.prepare(`
        INSERT INTO group_roles (group_id, email, role, assigned_by)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(group_id, email) DO UPDATE SET role = excluded.role, assigned_by = excluded.assigned_by, assigned_at = datetime('now')
      `).run(groupId, email, role, assignedBy);
    }
  });
  return db.prepare('SELECT group_id AS groupId, email, role, assigned_by AS assignedBy, assigned_at AS assignedAt FROM group_roles WHERE group_id = ? ORDER BY email').all(groupId);
}

function checkRateLimit(bucketMap, key, limit, windowSeconds, message) {
  const current = now();
  const entry = bucketMap.get(key);
  const window = entry && entry.until > current ? entry : { count: 0, until: current + windowSeconds };
  if (window.count >= limit) throw new RequestError(429, message);
  window.count += 1;
  bucketMap.set(key, window);
}

async function deliverOtpEmail(email, code) {
  if (customEmailSender) {
    await customEmailSender({
      email,
      code,
      expiresIn: config.otpTtlSeconds,
      institution: config.institutionName
    });
    return;
  }

  if (config.otpDelivery === 'resend') {
    if (!config.resendApiKey) throw new RequestError(503, 'RESEND_API_KEY is not configured.');
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: config.emailFrom,
        to: [email],
        subject: `${code} is your ${config.institutionName} SBG Portal sign-in code`,
        text: `Use verification code ${code} to sign in. It expires in ${Math.round(config.otpTtlSeconds / 60)} minutes.`
      })
    });
    if (!response.ok) throw new RequestError(502, 'Could not deliver the verification email.');
    return;
  }

  if (config.otpDelivery === 'webhook') {
    if (!config.emailWebhookUrl) throw new RequestError(503, 'EMAIL_WEBHOOK_URL is not configured.');
    const headers = { 'Content-Type': 'application/json' };
    if (config.emailWebhookSecret) headers.Authorization = `Bearer ${config.emailWebhookSecret}`;
    const response = await fetch(config.emailWebhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email, code, expiresIn: config.otpTtlSeconds, institution: config.institutionName })
    });
    if (!response.ok) throw new RequestError(502, 'Could not deliver the verification email.');
    return;
  }

  throw new RequestError(503, 'Institutional email delivery is not configured yet. Configure RESEND_API_KEY or EMAIL_WEBHOOK_URL.');
}

async function requestEmailOtp(req, body) {
  const email = normalizeInstitutionalEmail(body.email);
  const ip = req.socket?.remoteAddress || 'unknown';
  checkRateLimit(otpRequestLimits, `ip:${ip}`, 15, 60, 'Too many verification code requests. Wait a minute.');
  checkRateLimit(otpRequestLimits, `email:${email}`, 5, 60, 'Wait a minute before requesting another code for this email.');

  const challengeId = randomUUID();
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  const codeHash = hash(`${challengeId}:${email}:${code}`);
  const expires = now() + config.otpTtlSeconds;

  transaction(() => {
    db.prepare('UPDATE auth_challenges SET consumed = 1 WHERE email = ? AND consumed = 0').run(email);
    db.prepare('INSERT INTO auth_challenges (id, email, code_hash, attempts, expires, consumed) VALUES (?, ?, ?, 0, ?, 0)')
      .run(challengeId, email, codeHash, expires);
  });

  await deliverOtpEmail(email, code);
  return {
    ok: true,
    challengeId,
    expiresIn: config.otpTtlSeconds,
    delivery: customEmailSender ? 'custom' : config.otpDelivery
  };
}

function verifyEmailOtp(req, body) {
  const email = normalizeInstitutionalEmail(body.email);
  const ip = req.socket?.remoteAddress || 'unknown';
  checkRateLimit(otpVerifyLimits, `ip:${ip}`, 30, 60, 'Too many verification attempts. Wait a minute before trying again.');
  checkRateLimit(otpVerifyLimits, `email:${email}`, 12, 60, 'Too many verification attempts for this email. Wait a minute.');

  const code = textField(body, 'code', 12, { required: true, label: 'verification code' });
  if (!/^\d{6}$/.test(code)) throw new RequestError(422, 'Enter the 6-digit verification code.');
  const challengeId = textField(body, 'challengeId', 80);
  const displayName = textField(body, 'displayName', 120);
  const rollNumber = textField(body, 'rollNumber', 40);

  const challenge = challengeId
    ? db.prepare('SELECT * FROM auth_challenges WHERE id = ? AND email = ? AND consumed = 0 AND expires > ?').get(challengeId, email, now())
    : db.prepare('SELECT * FROM auth_challenges WHERE email = ? AND consumed = 0 AND expires > ? ORDER BY expires DESC LIMIT 1').get(email, now());

  if (!challenge) {
    throw new RequestError(401, 'The verification code is invalid or expired. Request a new code.');
  }
  if (challenge.attempts >= 5) {
    db.prepare('UPDATE auth_challenges SET consumed = 1 WHERE id = ?').run(challenge.id);
    throw new RequestError(429, 'Too many incorrect codes. Request a new verification code.');
  }

  const expectedHash = hash(`${challenge.id}:${email}:${code}`);
  const valid = timingSafeEqual(Buffer.from(expectedHash, 'hex'), Buffer.from(challenge.code_hash, 'hex'));
  if (!valid) {
    const nextAttempts = challenge.attempts + 1;
    db.prepare('UPDATE auth_challenges SET attempts = ?, consumed = ? WHERE id = ?')
      .run(nextAttempts, nextAttempts >= 5 ? 1 : 0, challenge.id);
    throw new RequestError(401, 'The verification code is incorrect.');
  }

  otpVerifyLimits.delete(`email:${email}`);
  db.prepare('UPDATE auth_challenges SET consumed = 1 WHERE id = ?').run(challenge.id);
  return createInstitutionalSession(req, { email, displayName, rollNumber });
}

function accountCommand(role, group) {
  if (role !== 'admin' && (role !== 'club' || !group || !readGroup(group))) {
    throw new Error('Use “node server.cjs account admin” or “node server.cjs account club <group-id>”. Run “node server.cjs groups” for group IDs.');
  }
  const id = role === 'admin' ? 'admin' : group;
  const code = randomBytes(24).toString('base64url');
  transaction(() => {
    db.prepare(`INSERT INTO accounts (id, role, group_id, code_hash) VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET code_hash = excluded.code_hash`).run(id, role, role === 'admin' ? null : group, hash(code));
    db.prepare('DELETE FROM sessions WHERE account_id = ?').run(id);
  });
  console.log(`Publishing account: ${id}\nAccess code: ${code}`);
}

function signInWithCode(req, res, body, origin) {
  const key = req.socket?.remoteAddress || 'unknown';
  const window = loginAttempts.get(key);
  const attempts = window && window.until > now() ? window : { count: 0, until: now() + 60 };
  if (attempts.count >= 12) throw new RequestError(429, 'Wait a minute before trying to sign in again.');
  const id = textField(body, 'account', 120).toLowerCase();
  const code = textField(body, 'code', 100);
  const user = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  const valid = timingSafeEqual(Buffer.from(hash(code), 'hex'), Buffer.from(user?.code_hash || hash(''), 'hex'));
  if (!user || !valid) {
    attempts.count += 1;
    loginAttempts.set(key, attempts);
    throw new RequestError(401, 'The account or access code is incorrect.');
  }
  loginAttempts.delete(key);
  const previousToken = tokenFrom(req);
  const token = randomBytes(32).toString('base64url');
  transaction(() => {
    db.prepare('DELETE FROM sessions WHERE expires <= ? OR token_hash = ?').run(now(), previousToken ? hash(previousToken) : '');
    db.prepare('INSERT INTO sessions (token_hash, account_id, expires) VALUES (?, ?, ?)').run(hash(token), id, now() + config.sessionSeconds);
  });
  sendJSON(res, 200, { id, role: user.role, group: user.group_id }, {
    'Set-Cookie': formatSessionCookie(token, config.sessionSeconds, origin)
  });
}

function signOut(req, res, origin) {
  const token = tokenFrom(req);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
  sendJSON(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookies(origin) });
}

function applyBootstrapEnv() {
  for (const email of config.bootstrapAdminEmails) {
    assignGlobalRole(email, 'admin');
  }
  for (const { groupId, email, role } of config.bootstrapGroupRoles) {
    assignGroupRole(groupId, email, role, 'bootstrap');
  }
  if (config.bootstrapAdminCode) {
    if (config.bootstrapAdminCode.length < 8) {
      throw new Error('BOOTSTRAP_ADMIN_CODE must be at least 8 characters.');
    }
    transaction(() => {
      db.prepare(`INSERT INTO accounts (id, role, group_id, code_hash) VALUES ('admin', 'admin', NULL, ?)
        ON CONFLICT(id) DO UPDATE SET code_hash = excluded.code_hash`).run(hash(config.bootstrapAdminCode));
    });
  }
}

module.exports = {
  hash,
  now,
  parseCookies,
  tokenFrom,
  formatCookie,
  formatSessionCookie,
  clearSessionCookies,
  normalizeInstitutionalEmail,
  buildAuthPayload,
  accountFrom,
  requireAuth,
  requireAdmin,
  requirePublishingAccess,
  requireGroupAccess,
  createInstitutionalSession,
  assignGlobalRole,
  assignGroupRole,
  setEmailSender,
  requestEmailOtp,
  verifyEmailOtp,
  accountCommand,
  signInWithCode,
  signOut,
  applyBootstrapEnv
};

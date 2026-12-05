const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const config = require('./config');
const { db, transaction, readGroup } = require('./db');
const { RequestError, textField, sendJSON } = require('./http');

const loginAttempts = new Map();

const hash = value => createHash('sha256').update(value).digest('hex');
const now = () => Math.floor(Date.now() / 1000);

function tokenFrom(req) {
  const cookies = req.headers.cookie || '';
  const pattern = new RegExp(`(?:^|;\\s*)(?:${config.sessionCookie}|${config.legacySessionCookie})=([A-Za-z0-9_-]{43})(?=;|$)`);
  return cookies.match(pattern)?.[1] || '';
}

function formatCookie(token, seconds, origin = '') {
  const secure = origin.startsWith('https://') ? '; Secure' : '';
  return `${config.sessionCookie}=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure}`;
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
    SELECT u.email, u.display_name, u.global_role
    FROM sessions s
    JOIN users u ON u.email = s.user_email
    WHERE s.token_hash = ? AND s.expires > ?
  `).get(tokenHash, currentNow);
  if (!user) return null;

  const managed = db.prepare('SELECT group_id, role FROM group_roles WHERE email = ?').all(user.email);
  const primaryRole = user.global_role === 'admin' ? 'admin' : (managed.length ? 'club' : 'student');
  return {
    id: user.email,
    email: user.email,
    displayName: user.display_name,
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
  const key = req.socket.remoteAddress;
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
  sendJSON(res, 200, { id, role: user.role, group: user.group_id }, { 'Set-Cookie': formatCookie(token, config.sessionSeconds, origin) });
}

function signOut(req, res, origin) {
  const token = tokenFrom(req);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
  sendJSON(res, 200, { ok: true }, { 'Set-Cookie': formatCookie('', 0, origin) });
}

module.exports = {
  hash,
  now,
  tokenFrom,
  formatCookie,
  accountFrom,
  requireAuth,
  requireAdmin,
  requirePublishingAccess,
  accountCommand,
  signInWithCode,
  signOut
};


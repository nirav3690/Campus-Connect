const { createHash, randomBytes, randomUUID, timingSafeEqual } = require('node:crypto');
const { createServer } = require('node:http');
const { mkdirSync } = require('node:fs');
const { readFile, realpath, stat } = require('node:fs/promises');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { campusGroups, campusLeadership } = require('./campus-directory.js');
const { publishedEvents, festivalFeatures, studentFestivalLinks } = require('./campus-content.js');

const root = __dirname;
const dataDir = path.resolve(process.env.SBG_DATA_DIR || path.join(root, '.sbg-local'));
const sessionSeconds = 8 * 60 * 60;
const sessionCookie = 'sbg_publishing';
const audiences = ['Open for all', 'Co-curricular', 'Club only'];
const categories = ['Arts', 'Community', 'Conference', 'Culture', 'Professional', 'Sports', 'Technology', 'Workshop', 'Other'];
const indiaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });

mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'publishing.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS publication (id INTEGER PRIMARY KEY CHECK(id = 1), revision INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS groups (id TEXT PRIMARY KEY, content TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, group_id TEXT REFERENCES groups(id), content TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('Pending', 'Published', 'Rejected', 'Unpublished')),
    feature_order INTEGER, note TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('admin', 'club')),
    group_id TEXT REFERENCES groups(id), code_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL
  );
`);

function transaction(operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

transaction(() => {
  if (db.prepare('SELECT revision FROM publication WHERE id = 1').get()) return;
  const insertGroup = db.prepare('INSERT INTO groups (id, content) VALUES (?, ?)');
  for (const group of campusGroups) {
    const [convenor = '', deputy = ''] = campusLeadership[group.id] || [];
    insertGroup.run(group.id, JSON.stringify({ ...group, ...studentFestivalLinks[group.id], convenor, deputy }));
  }
  const insertEvent = db.prepare("INSERT INTO events (id, group_id, content, status, feature_order) VALUES (?, ?, ?, 'Published', ?)");
  for (const event of publishedEvents) {
    const rank = festivalFeatures.indexOf(event.id) + 1;
    insertEvent.run(event.id, event.group || null, JSON.stringify(event), rank || null);
  }
  db.prepare('INSERT INTO publication (id, revision) VALUES (1, 1)').run();
});

const hash = value => createHash('sha256').update(value).digest('hex');
const now = () => Math.floor(Date.now() / 1000);
const revision = () => db.prepare('SELECT revision FROM publication WHERE id = 1').get().revision;
const bump = () => db.prepare('UPDATE publication SET revision = revision + 1 WHERE id = 1').run();
const eventRecord = ({ content, status, feature_order, note, version }) => ({ ...JSON.parse(content), status, featured: feature_order, note, version });
const groupRecord = ({ content, version }) => ({ ...JSON.parse(content), version });
const readEvent = id => db.prepare('SELECT * FROM events WHERE id = ?').get(id);
const readGroup = id => db.prepare('SELECT * FROM groups WHERE id = ?').get(id);
const isPublic = event => event.status === 'Published' && event.audience !== 'Club only';

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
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

function textField(body, field, limit, { required = false, label = field } = {}) {
  const value = body[field] ?? '';
  if (typeof value !== 'string' || value.trim().length > limit || (required && !value.trim())) {
    throw new RequestError(422, `Enter a valid ${label} (maximum ${limit} characters).`);
  }
  return value.trim();
}

function linkField(body, field) {
  const value = textField(body, field, 600);
  if (!value) return '';
  let url;
  try { url = new URL(value); } catch { throw new RequestError(422, `Enter a complete ${field} URL.`); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new RequestError(422, `Use an HTTP or HTTPS ${field} URL.`);
  return url.href;
}

function dayField(value) {
  if (!/^20\d\d-\d{2}-\d{2}$/.test(value)) throw new RequestError(422, 'Choose a valid event date.');
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new RequestError(422, 'Choose a valid event date.');
  return value;
}

function readEventFields(body, group, id) {
  const required = { required: true };
  const date = dayField(textField(body, 'date', 10, required));
  const through = dayField(textField(body, 'through', 10) || date);
  const start = textField(body, 'start', 5);
  const end = textField(body, 'end', 5);
  const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if ((start && !clock.test(start)) || (end && (!clock.test(end) || !start)) || through < date || (through === date && end && end <= start)) {
    throw new RequestError(422, 'Choose an end date and time after the start.');
  }
  const category = textField(body, 'category', 20, required);
  const audience = textField(body, 'audience', 20, required);
  if (!categories.includes(category) || !audiences.includes(audience)) throw new RequestError(422, 'Choose a category and audience from the list.');
  return { id, group, name: textField(body, 'name', 120, required), description: textField(body, 'description', 1500, required),
    category, audience, date, through, start, end, venue: textField(body, 'venue', 120, required),
    source: linkField(body, 'source'), programme: linkField(body, 'programme') };
}

function initialStatus(event, account) {
  if (account.role === 'admin') return 'Pending';
  const today = indiaDate.format(new Date());
  if (event.date < today) throw new RequestError(422, 'Choose today or a future date for a club event.');
  const notice = (Date.parse(event.date) - Date.parse(today)) / 86400000;
  const minimum = { 'Open for all': 20, 'Co-curricular': 14, 'Club only': 0 };
  return notice >= minimum[event.audience] ? 'Published' : 'Pending';
}

function readableEvent(id, account) {
  const row = readEvent(id);
  if (!row || (account.role === 'club' && row.group_id !== account.group_id)) throw new RequestError(404, 'This event is unavailable.');
  return row;
}

function checkVersion(body, row) {
  if (body.version !== row.version) throw new RequestError(409, 'This record was updated in another tab. Reload the workspace and try again.');
}

function saveEvent(body, account, id) {
  return transaction(() => {
    const previous = id ? eventRecord(readableEvent(id, account)) : null;
    if (previous) {
      checkVersion(body, previous);
      if (account.role === 'club' && previous.status === 'Published') throw new RequestError(409, 'Ask an administrator to change a published event.');
    }
    const group = account.role === 'club' ? account.group_id : textField(body, 'group', 120);
    if (group && !readGroup(group)) throw new RequestError(422, 'Choose a group from the directory.');
    const record = readEventFields(body, group || null, id || `event-${randomUUID()}`);
    const status = account.role === 'admin' && previous ? previous.status : initialStatus(record, account);
    if (previous?.time && !record.start) record.time = previous.time;
    const visible = isPublic({ ...record, status });
    if (previous) {
      db.prepare('UPDATE events SET group_id = ?, content = ?, status = ?, feature_order = ?, note = ?, version = version + 1 WHERE id = ?')
        .run(record.group, JSON.stringify(record), status, visible ? previous.featured : null, status === 'Rejected' ? previous.note : '', id);
    } else {
      db.prepare('INSERT INTO events (id, group_id, content, status) VALUES (?, ?, ?, ?)').run(record.id, record.group, JSON.stringify(record), status);
    }
    if (visible || (previous && isPublic(previous))) bump();
    return eventRecord(readEvent(record.id));
  });
}

function reviewEvent(id, body) {
  return transaction(() => {
    const row = readEvent(id);
    if (!row) throw new RequestError(404, 'This event is unavailable.');
    checkVersion(body, row);
    const record = eventRecord(row);
    let status = record.status;
    let featured = record.featured;
    let note = record.note;
    switch (body.action) {
      case 'publish':
        if (status === 'Published') throw new RequestError(409, 'This event is already published.');
        status = 'Published'; note = ''; break;
      case 'reject':
        if (status !== 'Pending') throw new RequestError(409, 'Only pending requests can be rejected.');
        status = 'Rejected'; note = textField(body, 'note', 500); break;
      case 'unpublish':
        if (status !== 'Published') throw new RequestError(409, 'This event is no longer published.');
        status = 'Unpublished'; featured = null; break;
      case 'feature': {
        if (!isPublic(record) || featured) throw new RequestError(409, 'Choose a public event that has not been featured.');
        const { count, next } = db.prepare('SELECT COUNT(*) AS count, COALESCE(MAX(feature_order), 0) + 1 AS next FROM events WHERE feature_order IS NOT NULL').get();
        if (count >= 3) throw new RequestError(409, 'Remove one featured event before adding another.');
        featured = next;
        break;
      }
      case 'unfeature':
        if (!featured) throw new RequestError(409, 'This event is not featured.');
        featured = null; break;
      default: throw new RequestError(422, 'Choose a valid review action.');
    }
    db.prepare('UPDATE events SET status = ?, feature_order = ?, note = ?, version = version + 1 WHERE id = ?').run(status, featured, note, id);
    if (isPublic(record) !== isPublic({ ...record, status }) || featured !== record.featured) bump();
    return eventRecord(readEvent(id));
  });
}

function saveGroup(id, body, account) {
  if (account.role === 'club' && id !== account.group_id) throw new RequestError(403, 'You can only edit your own group.');
  return transaction(() => {
    const row = readGroup(id);
    if (!row) throw new RequestError(404, 'This group is unavailable.');
    checkVersion(body, row);
    const content = JSON.parse(row.content);
    const email = textField(body, 'email', 160);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RequestError(422, 'Enter a valid public contact email.');
    Object.assign(content, { email, description: textField(body, 'description', 1500, { required: true }), activities: textField(body, 'activities', 1800),
      convenor: textField(body, 'convenor', 120), deputy: textField(body, 'deputy', 120) });
    for (const key of ['website', 'instagram', 'linkedin', 'youtube']) content[key] = linkField(body, key);
    db.prepare('UPDATE groups SET content = ?, version = version + 1 WHERE id = ?').run(JSON.stringify(content), id);
    bump();
    return groupRecord(readGroup(id));
  });
}

const listeners = new Set();
const loginAttempts = new Map();
const assetsRoot = path.join(root, 'assets');
const files = new Set(['index.html', 'app.js', 'campus-directory.js', 'campus-content.js', 'campus.js', 'workspace.js', 'publication.js', 'campus.css', 'styles.css']);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif' };

function sendJSON(res, status, payload, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(payload));
}

async function readJSON(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new RequestError(415, 'Send JSON to this endpoint.');
  const limit = 16384;
  if (Number(req.headers['content-length']) > limit) throw new RequestError(413, 'This request is too large.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new RequestError(413, 'This request is too large.');
    chunks.push(chunk);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid object');
    return parsed;
  } catch { throw new RequestError(400, 'The request body must be a JSON object.'); }
}

function tokenFrom(req) {
  return (req.headers.cookie || '').match(/(?:^|;\s*)sbg_publishing=([A-Za-z0-9_-]{43})(?=;|$)/)?.[1] || '';
}

function accountFrom(req) {
  const token = tokenFrom(req);
  return token ? db.prepare(`SELECT a.id, a.role, a.group_id FROM sessions s JOIN accounts a ON a.id = s.account_id
    WHERE s.token_hash = ? AND s.expires > ?`).get(hash(token), now()) : null;
}

function cookie(token, seconds) {
  return `${sessionCookie}=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${seconds}`;
}

function signIn(req, res, body) {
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
    db.prepare('INSERT INTO sessions (token_hash, account_id, expires) VALUES (?, ?, ?)').run(hash(token), id, now() + sessionSeconds);
  });
  sendJSON(res, 200, { id, role: user.role, group: user.group_id }, { 'Set-Cookie': cookie(token, sessionSeconds) });
}

function broadcast() {
  const update = `id: ${revision()}\ndata: ${revision()}\n\n`;
  for (const listener of listeners) {
    if (!listener.write(update)) listener.end();
  }
}

function subscribe(res) {
  if (listeners.size >= 100) throw new RequestError(503, 'The live feed is busy.');
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  res.write(`retry: 3000\nid: ${revision()}\ndata: ${revision()}\n\n`);
  listeners.add(res);
  const heartbeat = setInterval(() => { if (!res.write(': keepalive\n\n')) res.end(); }, 25000);
  res.on('close', () => { listeners.delete(res); clearInterval(heartbeat); });
  res.on('error', () => res.destroy());
}

async function api(req, res, pathname, origin) {
  const method = req.method;
  if (method === 'GET' && pathname === '/api/publication') {
    const events = db.prepare("SELECT * FROM events WHERE status = 'Published'").all().map(eventRecord).filter(isPublic)
      .map(({ status, note, version, ...entry }) => entry);
    const groups = db.prepare('SELECT content FROM groups ORDER BY id').all().map(row => JSON.parse(row.content));
    return sendJSON(res, 200, { revision: revision(), events, groups });
  }
  if (method === 'GET' && pathname === '/api/publication/updates') return subscribe(res);
  if (method !== 'GET' && req.headers.origin !== origin) throw new RequestError(403, 'Open the publishing tools from this site.');
  if (method === 'POST' && pathname === '/api/publishing/sign-in') return signIn(req, res, await readJSON(req));

  const account = accountFrom(req);
  if (!account) throw new RequestError(401, 'Sign in to the publishing workspace.');
  if (method === 'POST' && pathname === '/api/publishing/sign-out') {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(tokenFrom(req)));
    return sendJSON(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
  }
  if (method === 'GET' && pathname === '/api/publishing/workspace') {
    const admin = account.role === 'admin';
    const events = admin ? db.prepare('SELECT * FROM events').all() : db.prepare('SELECT * FROM events WHERE group_id = ?').all(account.group_id);
    const groups = admin ? db.prepare('SELECT * FROM groups ORDER BY id').all() : [readGroup(account.group_id)];
    return sendJSON(res, 200, { account: { id: account.id, role: account.role, group: account.group_id }, events: events.map(eventRecord), groups: groups.map(groupRecord), categories, audiences });
  }

  const match = /^\/api\/publishing\/(events|groups)\/([a-z0-9-]+)(\/review)?$/.exec(pathname);
  const create = method === 'POST' && pathname === '/api/publishing/events';
  if (!create && (!match || method !== (match[3] ? 'POST' : 'PATCH'))) throw new RequestError(404, 'This endpoint is unavailable.');
  const body = await readJSON(req);
  const previous = revision();
  let result;
  if (create) result = saveEvent(body, account);
  else if (match[3] && match[1] === 'events') {
    if (account.role !== 'admin') throw new RequestError(403, 'This action requires an administrator.');
    result = reviewEvent(match[2], body);
  } else if (match[3]) throw new RequestError(404, 'This endpoint is unavailable.');
  else if (match[1] === 'groups') result = saveGroup(match[2], body, account);
  else result = saveEvent(body, account, match[2]);
  if (revision() !== previous) broadcast();
  return sendJSON(res, create ? 201 : 200, result);
}

async function staticFile(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new RequestError(405, 'Method unavailable.');
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  const ext = path.extname(name).toLowerCase();
  let target;
  try {
    if (files.has(name)) target = path.join(root, name);
    else if (/^assets\/[\w./-]+$/.test(name) && ['.png', '.jpeg', '.jpg', '.webp', '.avif', '.gif'].includes(ext)) {
      target = await realpath(path.resolve(root, name));
      const relative = path.relative(await realpath(assetsRoot), target);
      if (relative.startsWith('..') || path.isAbsolute(relative)) target = null;
    }
    if (!target || !(await stat(target)).isFile()) throw new Error('File unavailable');
    const file = await readFile(target);
    res.writeHead(200, { 'Content-Type': types[ext], 'Content-Length': file.length, 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : file);
  } catch { throw new RequestError(404, 'This file is unavailable.'); }
}

const command = process.argv[2];
if (command === 'account') accountCommand(process.argv[3], process.argv[4]);
else if (command === 'groups') campusGroups.forEach(group => console.log(`${group.id}\t${group.name}`));
else if (command) throw new Error('Use “node server.cjs”, “node server.cjs groups” or “node server.cjs account”.');
else {
  const port = Number(process.env.SBG_PORT || 8137);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('SBG_PORT must be between 1024 and 65535.');
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const server = createServer({ requestTimeout: 20000 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    try {
      if (!hosts.has(req.headers.host)) throw new RequestError(421, 'Use the local SBG address.');
      const origin = `http://${req.headers.host}`;
      const url = new URL(req.url, origin);
      if (url.origin !== origin) throw new RequestError(400, 'Invalid request target.');
      if (url.pathname.startsWith('/api/')) await api(req, res, url.pathname, origin);
      else await staticFile(req, res, decodeURIComponent(url.pathname));
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (!(error instanceof RequestError)) console.error(error);
      sendJSON(res, error.status || 500, { error: error.status ? error.message : 'The publishing service could not complete this request.' });
    }
  });
  server.listen(port, '127.0.0.1', () => console.log(`SBG is running at http://127.0.0.1:${port}/`));
}

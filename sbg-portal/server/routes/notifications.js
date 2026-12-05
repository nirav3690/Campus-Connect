const { randomUUID } = require('node:crypto');
const { db, transaction, bump } = require('../db');
const { requireAuth, requirePublishingAccess } = require('../auth');
const { sendJSON, readJSON, RequestError, textField, dayField, linkField } = require('../http');
const { broadcast } = require('../sse');
const { notificationScopes, notificationTags } = require('../config');
const { query, record, manage, checkVersion, existing, choice, save } = require('../workflows');

function feed(req) {
  const account = requireAuth(req);
  const params = query(req);
  // Every filter is an additional restriction on the session's visible rows.
  const clauses = [`g.is_active=1 AND n.archived=0 AND
    (n.audience_scope='PUBLIC' OR ?='admin' OR n.group_id IN (SELECT value FROM json_each(?))
     OR EXISTS (SELECT 1 FROM members m WHERE m.group_id=n.group_id AND m.student_email=? AND m.status='Active'))`];
  const values = [account.role, JSON.stringify(account.managedGroups), account.email];
  if (params.get('includeExpired') !== 'true') {
    clauses.push("(n.expires_at IS NULL OR julianday(n.expires_at)>julianday('now'))");
  }
  for (const [filter, column] of [['group','group_id'], ['scope','audience_scope'], ['tag','category_tag']]) {
    if (params.get(filter)) {
      clauses.push('n.' + column + '=?');
      values.push(params.get(filter));
    }
  }
  if (params.get('q')) {
    clauses.push(`instr(lower(n.title||' '||n.summary||' '||n.body_markdown||' '||n.venue||' '||json_extract(g.content,'$.name')),lower(?))>0`);
    values.push(params.get('q').trim());
  }
  for (const [filter, operator] of [['from','>='], ['to','<=']]) {
    if (params.get(filter)) {
      clauses.push(`coalesce(nullif(n.event_date,''),date(n.published_at,'+330 minutes'))${operator}?`);
      values.push(dayField(params.get(filter)));
    }
  }
  return db.prepare(`SELECT n.* FROM notifications n JOIN groups g ON g.id=n.group_id
    WHERE ${clauses.join(' AND ')} ORDER BY n.published_at DESC,n.rowid DESC`).all(...values).map(record);
}

function expiry(input) {
  if (!input) return null;
  dayField(input.slice(0, 10));
  if (input.length === 10) input += 'T23:59:59.999+05:30';
  if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(input) ||
      !Number.isFinite(Date.parse(input))) throw new RequestError(422, 'Choose a valid expiry date or timestamp with a time zone.');
  return new Date(input).toISOString();
}

async function handleNotificationRoutes(req, res, pathname) {
  const match = /^\/api\/notifications(?:\/([^/]+))?$/.exec(pathname);
  if (!match) return false;
  const id = match[1];
  if (!id && req.method === 'GET') {
    sendJSON(res, 200, { notifications: feed(req) });
    return true;
  }
  if (req.method !== (id ? 'PATCH' : 'POST')) return false;
  const body = await readJSON(req);
  const notification = transaction(() => {
    const account = requirePublishingAccess(req);
    const previous = id && record(existing(db.prepare('SELECT * FROM notifications WHERE id=?').get(id)));
    const group = previous?.groupId || textField(body, 'groupId', 120, { required: true });
    manage(account, group);
    if (previous) {
      checkVersion(body, previous);
      if (body.groupId !== undefined && body.groupId !== group) throw new RequestError(422, 'A notice cannot change groups.');
    }
    const item = { archived: false, ...previous, ...body };
    const eventDate = textField(item, 'eventDate', 10);
    const result = save('notifications', id || randomUUID(), {
      group_id: group,
      title: textField(item, 'title', 160, { required: true }),
      summary: textField(item, 'summary', 500, { required: true }),
      body_markdown: textField(item, 'bodyMarkdown', 2000),
      audience_scope: choice(item.audienceScope, notificationScopes, 'audience'),
      category_tag: choice(item.categoryTag, notificationTags, 'category'),
      external_link_url: linkField(item, 'externalLinkUrl'),
      event_date: eventDate && dayField(eventDate),
      venue: textField(item, 'venue', 150),
      author_email: previous?.authorEmail ?? account.email ?? account.id,
      expires_at: expiry(textField(item, 'expiresAt', 40)),
      archived: Number(choice(item.archived, [true, false], 'archive state'))
    }, id);
    bump();
    return result;
  });
  broadcast();
  sendJSON(res, id ? 200 : 201, { notification });
  return true;
}

module.exports = { handleNotificationRoutes };

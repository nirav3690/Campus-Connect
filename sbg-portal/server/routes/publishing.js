const { randomUUID } = require('node:crypto');
const config = require('../config');
const { db, transaction, revision, bump, readEvent, readGroup, eventRecord, groupRecord, isPublicEvent } = require('../db');
const { RequestError, sendJSON, readJSON, textField, linkField, dayField } = require('../http');
const { requirePublishingAccess, signInWithCode, signOut } = require('../auth');
const { broadcast } = require('../sse');

const indiaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });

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
  if (!config.categories.includes(category) || !config.audiences.includes(audience)) {
    throw new RequestError(422, 'Choose a category and audience from the list.');
  }
  return {
    id,
    group,
    name: textField(body, 'name', 120, required),
    description: textField(body, 'description', 1500, required),
    category,
    audience,
    date,
    through,
    start,
    end,
    venue: textField(body, 'venue', 120, required),
    source: linkField(body, 'source'),
    programme: linkField(body, 'programme')
  };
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
  if (!row || (account.role === 'club' && !account.managedGroups.includes(row.group_id))) {
    throw new RequestError(404, 'This event is unavailable.');
  }
  return row;
}

function checkVersion(body, row) {
  if (body.version !== row.version) {
    throw new RequestError(409, 'This record was updated in another tab. Reload the workspace and try again.');
  }
}

function saveEvent(body, account, id) {
  return transaction(() => {
    const previous = id ? eventRecord(readableEvent(id, account)) : null;
    if (previous) {
      checkVersion(body, previous);
      if (account.role === 'club' && previous.status === 'Published') {
        throw new RequestError(409, 'Ask an administrator to change a published event.');
      }
    }
    const requestedGroup = textField(body, 'group', 120);
    let group = requestedGroup;
    if (account.role === 'club') {
      if (requestedGroup && !account.managedGroups.includes(requestedGroup)) {
        throw new RequestError(403, 'You do not have permission to publish for this group.');
      }
      group = requestedGroup || previous?.group || account.group_id;
    }
    if (group && !readGroup(group)) throw new RequestError(422, 'Choose a group from the directory.');
    if (previous?.archived) throw new RequestError(409, 'Restore this archived event before editing.');
    if (previous && (group || null) !== (previous.group || null) &&
        db.prepare(`SELECT 1 FROM reports WHERE event_id=? UNION ALL SELECT 1 FROM bookings WHERE event_id=?
          UNION ALL SELECT 1 FROM report_exemptions WHERE event_id=?`).get(id, id, id)) {
      throw new RequestError(409, 'This event has linked records and cannot change groups.');
    }
    const record = readEventFields(body, group || null, id || `event-${randomUUID()}`);
    const status = account.role === 'admin' && previous ? previous.status : initialStatus(record, account);
    if (previous?.time && !record.start) record.time = previous.time;
    const visible = isPublicEvent({ ...record, status });
    if (previous) {
      db.prepare("UPDATE events SET group_id = ?, content = ?, status = ?, feature_order = ?, note = ?, version = version + 1, updated_at = datetime('now') WHERE id = ?")
        .run(record.group, JSON.stringify(record), status, visible ? previous.featured : null, status === 'Rejected' ? previous.note : '', id);
    } else {
      db.prepare('INSERT INTO events (id, group_id, content, status) VALUES (?, ?, ?, ?)').run(record.id, record.group, JSON.stringify(record), status);
    }
    if (visible || (previous && isPublicEvent(previous))) bump();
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
    if (record.archived) throw new RequestError(409, 'Restore this archived event before reviewing.');
    let featured = record.featured;
    let note = record.note;
    switch (body.action) {
      case 'publish':
        if (status === 'Published') throw new RequestError(409, 'This event is already published.');
        status = 'Published';
        note = '';
        break;
      case 'reject':
        if (status !== 'Pending') throw new RequestError(409, 'Only pending requests can be rejected.');
        status = 'Rejected';
        note = textField(body, 'note', 500);
        break;
      case 'unpublish':
        if (status !== 'Published') throw new RequestError(409, 'This event is no longer published.');
        status = 'Unpublished';
        featured = null;
        break;
      case 'feature': {
        if (!isPublicEvent(record) || featured) throw new RequestError(409, 'Choose a public event that has not been featured.');
        const { count, next } = db.prepare('SELECT COUNT(*) AS count, COALESCE(MAX(feature_order), 0) + 1 AS next FROM events WHERE feature_order IS NOT NULL').get();
        if (count >= 3) throw new RequestError(409, 'Remove one featured event before adding another.');
        featured = next;
        break;
      }
      case 'unfeature':
        if (!featured) throw new RequestError(409, 'This event is not featured.');
        featured = null;
        break;
      default:
        throw new RequestError(422, 'Choose a valid review action.');
    }
    db.prepare("UPDATE events SET status = ?, feature_order = ?, note = ?, version = version + 1, updated_at = datetime('now') WHERE id = ?")
      .run(status, featured, note, id);
    if (isPublicEvent(record) !== isPublicEvent({ ...record, status }) || featured !== record.featured) bump();
    return eventRecord(readEvent(id));
  });
}

function saveGroup(id, body, account) {
  if (account.role === 'club' && !account.managedGroups.includes(id)) {
    throw new RequestError(403, 'You can only edit your own group.');
  }
  return transaction(() => {
    const row = readGroup(id);
    if (!row) throw new RequestError(404, 'This group is unavailable.');
    checkVersion(body, row);
    const content = JSON.parse(row.content);
    const email = textField(body, 'email', 160);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RequestError(422, 'Enter a valid public contact email.');
    Object.assign(content, {
      email,
      description: textField(body, 'description', 1500, { required: true }),
      activities: textField(body, 'activities', 1800),
      convenor: textField(body, 'convenor', 120),
      deputy: textField(body, 'deputy', 120)
    });
    for (const key of ['website', 'instagram', 'linkedin', 'youtube']) content[key] = linkField(body, key);
    db.prepare("UPDATE groups SET content = ?, version = version + 1, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(content), id);
    bump();
    return groupRecord(readGroup(id));
  });
}

async function handlePublishingRoutes(req, res, pathname, origin) {
  if (!pathname.startsWith('/api/publishing')) return false;
  const method = req.method;

  if (method === 'POST' && pathname === '/api/publishing/sign-in') {
    signInWithCode(req, res, await readJSON(req), origin);
    return true;
  }

  const account = requirePublishingAccess(req);
  if (method === 'POST' && pathname === '/api/publishing/sign-out') {
    signOut(req, res, origin);
    return true;
  }

  if (method === 'GET' && pathname === '/api/publishing/workspace') {
    const admin = account.role === 'admin';
    const events = admin
      ? db.prepare('SELECT * FROM events').all()
      : db.prepare(`SELECT * FROM events WHERE group_id IN (${account.managedGroups.map(() => '?').join(',') || 'NULL'})`).all(...account.managedGroups);
    const groups = admin
      ? db.prepare('SELECT * FROM groups ORDER BY id').all()
      : account.managedGroups.map(readGroup).filter(Boolean);
    sendJSON(res, 200, {
      account: { id: account.id, role: account.role, group: account.group_id },
      events: events.map(eventRecord),
      groups: groups.map(groupRecord),
      categories: config.categories,
      audiences: config.audiences
    });
    return true;
  }

  const match = /^\/api\/publishing\/(events|groups)\/([a-z0-9-]+)(\/review)?$/.exec(pathname);
  const create = method === 'POST' && pathname === '/api/publishing/events';
  if (!create && (!match || method !== (match[3] ? 'POST' : 'PATCH'))) {
    throw new RequestError(404, 'This endpoint is unavailable.');
  }

  const body = await readJSON(req);
  const previous = revision();
  let result;
  if (create) {
    result = saveEvent(body, account);
  } else if (match[3] && match[1] === 'events') {
    if (account.role !== 'admin') throw new RequestError(403, 'This action requires an administrator.');
    result = reviewEvent(match[2], body);
  } else if (match[3]) {
    throw new RequestError(404, 'This endpoint is unavailable.');
  } else if (match[1] === 'groups') {
    result = saveGroup(match[2], body, account);
  } else {
    result = saveEvent(body, account, match[2]);
  }
  if (revision() !== previous) broadcast();
  sendJSON(res, create ? 201 : 200, result);
  return true;
}

module.exports = { handlePublishingRoutes };

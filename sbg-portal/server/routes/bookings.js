const { randomUUID } = require('node:crypto');
const { db, transaction, readEvent } = require('../db');
const { accountFrom, requireAdmin, requireAuth, requirePublishingAccess } = require('../auth');
const { sendJSON, readJSON, RequestError, textField, dayField, linkField } = require('../http');
const { bookingWindows } = require('../config');
const { query, today, record, manage, checkVersion, existing, choice, integer, save } = require('../workflows');

const required = { required: true };
const venueRow = id => db.prepare('SELECT * FROM venues WHERE id=?').get(id);
const bookingSelect = `SELECT b.*, (SELECT json_group_array(venue_id) FROM booking_venues
  WHERE booking_id=b.id) AS venues FROM bookings b`;

function bookingRecord(row) {
  const { requestedVenuesJson, venues, ...item } = record(row);
  return { ...item, venues: JSON.parse(venues), requestedVenues: JSON.parse(requestedVenuesJson) };
}

function saveVenue(id, body) {
  const previous = id && record(existing(venueRow(id)));
  if (previous) checkVersion(body, previous);
  const item = { active: true, approvalMode: 'Manual', ...previous, ...body };
  const name = textField(item, 'name', 150, required);
  if (db.prepare('SELECT id FROM venues WHERE name=? COLLATE NOCASE AND id<>?').get(name, id || '')) {
    throw new RequestError(409, 'A venue with this name already exists.');
  }
  const capacity = integer(item.capacity, 0, 100000, 'capacity');
  if (previous && capacity < previous.capacity) {
    const conflict = db.prepare(`SELECT 1 FROM bookings b JOIN booking_venues bv ON bv.booking_id=b.id
      WHERE bv.venue_id=? AND b.status='Approved' AND b.through>=? AND b.attendees>
      (SELECT sum(v.capacity) FROM booking_venues x JOIN venues v ON v.id=x.venue_id WHERE x.booking_id=b.id)-?`)
      .get(id, today(), previous.capacity - capacity);
    if (conflict) throw new RequestError(409, 'An approved booking needs the existing capacity.');
  }
  return save('venues', id || randomUUID(), {
    name, category: textField(item, 'category', 150, required), capacity,
    location: textField(item, 'location', 150, required),
    approval_mode: choice(item.approvalMode, ['Manual','Automatic'], 'approval mode'),
    active: Number(choice(item.active, [true,false], 'availability'))
  }, id);
}

function list(req) {
  const account = requireAuth(req);
  const p = query(req);
  const scope = choice(p.get('scope') || 'schedule', ['schedule','queue','mine'], 'scope');
  const clauses = ['1=1'], args = [];
  if (scope === 'queue') requireAdmin(req);
  if (scope === 'mine') {
    requirePublishingAccess(req);
    clauses.push('b.group_id IN (SELECT value FROM json_each(?))');
    args.push(JSON.stringify(account.managedGroups));
  }
  if (scope === 'schedule') clauses.push("b.status='Approved'");
  if (p.get('status')) {
    clauses.push('b.status=?');
    args.push(choice(p.get('status'), ['Pending','Approved','Rejected','Cancelled'], 'status'));
  }
  if (p.get('venue')) {
    clauses.push('EXISTS (SELECT 1 FROM booking_venues WHERE booking_id=b.id AND venue_id=?)');
    args.push(p.get('venue'));
  }
  if (p.get('month')) {
    const month = p.get('month');
    dayField(month + '-01');
    clauses.push('b.date<=? AND b.through>=?');
    args.push(month + '-31', month + '-01');
  }
  const items = db.prepare(bookingSelect + ' WHERE ' + clauses.join(' AND ') + ' ORDER BY b.date DESC')
    .all(...args).map(bookingRecord);
  if (scope !== 'schedule') return items;
  // Never share permission documents, review notes or contact details through the master schedule.
  return items.map(({id, groupId, name, mode, date, through, startTime, endTime, venues, status}) =>
    ({id, groupId, name, mode, date, through, startTime, endTime, venues, status}));
}

// The shared date range has at most three different patterns: first day,
// last day and an interior day. Touching endpoints do not overlap.
function overlaps(a, b) {
  const first = a.date > b.date ? a.date : b.date;
  const last = a.through < b.through ? a.through : b.through;
  if (first > last) return false;
  function bounds(item, date) {
    return [item.mode === 'daily' || date === item.date ? item.startTime : '00:00',
      item.mode === 'daily' || date === item.through ? item.endTime : '24:00'];
  }
  const days = [first, last];
  if (Date.parse(last) - Date.parse(first) > 86400000) days.push(null);
  return days.some(day => {
    const [x,y] = bounds(a, day);
    const [s,t] = bounds(b, day);
    return x < t && s < y;
  });
}

function checkAvailability(item, ids, id) {
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
      ids.some(k => typeof k !== 'string')) throw new RequestError(422, 'Select distinct venues.');
  const venues = ids.map(venueRow);
  if (venues.some(v => !v?.active)) throw new RequestError(422, 'One or more venues are unavailable.');
  if (item.attendees > venues.reduce((sum, v) => sum + v.capacity, 0)) {
    throw new RequestError(422, 'Attendance exceeds the combined venue capacity.');
  }
  const rows = db.prepare(`SELECT b.* FROM bookings b WHERE b.status='Approved'
    AND b.id<>? AND b.date<=? AND b.through>=? AND EXISTS (SELECT 1 FROM booking_venues
    WHERE booking_id=b.id AND venue_id IN (SELECT value FROM json_each(?)))`)
    .all(id, item.through, item.date, JSON.stringify(ids));
  if (rows.some(row => overlaps(item, record(row)))) {
    throw new RequestError(409, 'An approved booking overlaps this time. Choose another venue or time.');
  }
  return venues.every(v => v.approval_mode === 'Automatic');
}

function assign(id, venues) {
  db.prepare('DELETE FROM booking_venues WHERE booking_id=?').run(id);
  const insert = db.prepare('INSERT INTO booking_venues (booking_id,venue_id) VALUES (?,?)');
  for (const venue of venues) insert.run(id, venue);
}

function submit(account, id, previous, body) {
  if (previous && previous.status !== 'Pending' && !(account.role === 'admin' && previous.status === 'Approved')) {
    throw new RequestError(409, 'This booking cannot be edited.');
  }
  const item = { mode: 'daily', ...previous, ...body };
  const groupId = textField(item, 'groupId', 120, required);
  if (previous && previous.groupId !== groupId) throw new RequestError(422, 'A booking cannot change groups.');
  manage(account, groupId);
  const eventId = textField(item, 'eventId', 120);
  if (eventId && readEvent(eventId)?.group_id !== groupId) throw new RequestError(422, 'Choose an event owned by this group.');
  const audience = choice(item.audience, Object.keys(bookingWindows), 'audience');
  const mode = choice(item.mode, ['daily','continuous'], 'booking mode');
  const date = dayField(textField(item, 'date', 10, required));
  const through = dayField(textField(item, 'through', 10) || date);
  const startTime = textField(item, 'startTime', 5, required);
  const endTime = textField(item, 'endTime', 5, required);
  const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!clock.test(startTime) || !clock.test(endTime) || through < date ||
      ((date === through || mode === 'daily') && endTime <= startTime)) {
    throw new RequestError(422, 'Enter a valid time range with the end after the start.');
  }
  const notice = bookingWindows[audience];
  if (Date.parse(date) - Date.parse(today()) < notice * 86400000) {
    throw new RequestError(422, `This audience requires ${notice} day(s) advance notice.`);
  }
  const attendees = integer(item.attendees, 1, 100000, 'attendance');
  const automatic = checkAvailability({date, through, mode, startTime, endTime, attendees}, item.venues, id);
  save('bookings', id, {
    group_id: groupId, event_id: eventId || null, name: textField(item, 'name', 120, required),
    description: textField(item, 'description', 1000, required), audience, mode, date, through,
    start_time: startTime, end_time: endTime, attendees, permission_url: linkField(item, 'permissionUrl'),
    submitted_by: previous?.submittedBy || account.id,
    status: automatic || previous?.status === 'Approved' ? 'Approved' : 'Pending',
    requested_venues_json: JSON.stringify(previous?.status === 'Approved' ? previous.requestedVenues : item.venues)
  }, previous);
  assign(id, item.venues);
}

function review(account, previous, body) {
  const status = choice(body.action, ['Approved','Rejected','Cancelled'], 'decision');
  if (status !== 'Cancelled' && account.role !== 'admin') throw new RequestError(403, 'Only an administrator can review bookings.');
  if (previous.status !== 'Pending' && !(previous.status === 'Approved' && status === 'Cancelled')) {
    throw new RequestError(409, 'This booking is no longer available for that action.');
  }
  if (status === 'Approved') {
    if (previous.date < today()) throw new RequestError(422, 'The booking date has passed.');
    const ids = body.approvedVenues === undefined ? previous.venues : body.approvedVenues;
    if (!Array.isArray(ids) || ids.some(k => !previous.venues.includes(k))) {
      throw new RequestError(422, 'Approve only requested venues.');
    }
    checkAvailability(previous, ids, previous.id);
    assign(previous.id, ids);
  }
  save('bookings', previous.id, {
    status, review_note: textField(body, 'note', 500), reviewed_by: account.id
  }, true);
}

async function handleBookingRoutes(req, res, pathname) {
  const match = /^\/api\/(venues|bookings)(?:\/([^/]+)(\/review)?)?$/.exec(pathname);
  if (!match) return false;
  const [,kind,id,decision] = match;
  if (!id && req.method === 'GET') {
    const items = kind === 'bookings' ? list(req) :
      db.prepare("SELECT * FROM venues WHERE active=1 OR ?='admin' ORDER BY name").all(accountFrom(req)?.role || '').map(record);
    sendJSON(res, 200, { [kind]: items });
    return true;
  }
  if ((kind === 'venues' && decision) || req.method !== (id && !decision ? 'PATCH' : 'POST')) return false;
  const body = await readJSON(req);
  const result = transaction(() => {
    if (kind === 'venues') {
      requireAdmin(req);
      return { venue: saveVenue(id, body) };
    }
    const account = requirePublishingAccess(req);
    const key = id || randomUUID();
    const read = () => bookingRecord(existing(db.prepare(bookingSelect + ' WHERE b.id=?').get(key)));
    const previous = id && read();
    if (previous) {
      manage(account, previous.groupId);
      checkVersion(body, previous);
    }
    if (decision) review(account, previous, body);
    else submit(account, key, previous, body);
    return { booking: read() };
  });
  sendJSON(res, id ? 200 : 201, result);
  return true;
}

module.exports = { handleBookingRoutes };

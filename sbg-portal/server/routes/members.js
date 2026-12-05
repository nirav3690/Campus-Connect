const { randomUUID } = require('node:crypto');
const { db, transaction, readGroup } = require('../db');
const { RequestError, sendJSON, sendCSV, readJSON, textField } = require('../http');
const { requirePublishingAccess, requireGroupAccess, normalizeInstitutionalEmail } = require('../auth');

const indiaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });

function rosterDateField(value, label = 'date') {
  if (!/^(19|20)\d\d-\d{2}-\d{2}$/.test(value)) {
    throw new RequestError(422, `Enter a valid ${label} (YYYY-MM-DD).`);
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RequestError(422, `Enter a valid ${label} (YYYY-MM-DD).`);
  }
  return value;
}

function memberRecord(row) {
  return {
    id: row.id,
    group: row.group_id,
    name: row.name,
    role: row.designation,
    email: row.student_email,
    roll: row.roll_number,
    phone: row.phone,
    since: row.joined_on,
    left: row.left_on,
    reason: row.leave_reason,
    status: row.status,
    addedBy: row.added_by,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"' && csvText[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && csvText[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);

  if (rows.length < 2) throw new RequestError(422, 'CSV must include a header row and at least one member row.');
  const headers = rows[0].map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  return rows.slice(1).map(values => {
    const obj = {};
    headers.forEach((header, idx) => {
      const value = values[idx] ?? '';
      if (header === 'name' || header === 'fullname') obj.name = value;
      else if (header === 'email' || header === 'studentemail') obj.email = value;
      else if (header === 'role' || header === 'designation') obj.role = value;
      else if (header === 'roll' || header === 'rollnumber') obj.roll = value;
      else if (header === 'phone' || header === 'mobile') obj.phone = value;
      else if (header === 'since' || header === 'joined' || header === 'joinedon') obj.since = value;
    });
    return obj;
  });
}

function listMembers(req, res, searchParams) {
  const account = requirePublishingAccess(req);
  const requestedGroup = searchParams.get('group') || '';
  const statusFilter = searchParams.get('status') || '';
  const query = (searchParams.get('q') || '').trim().toLowerCase();

  let targetGroups;
  if (requestedGroup) {
    requireGroupAccess(req, requestedGroup);
    targetGroups = [requestedGroup];
  } else if (account.role === 'admin') {
    targetGroups = null;
  } else {
    targetGroups = account.managedGroups;
  }

  const conditions = [];
  const params = [];
  if (targetGroups) {
    if (!targetGroups.length) {
      sendJSON(res, 200, { group: null, members: [] });
      return;
    }
    conditions.push(`group_id IN (${targetGroups.map(() => '?').join(',')})`);
    params.push(...targetGroups);
  }
  if (statusFilter) {
    if (!['Active', 'Resigned'].includes(statusFilter)) throw new RequestError(422, 'Invalid status filter.');
    conditions.push('status = ?');
    params.push(statusFilter);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  let rows = db.prepare(`SELECT * FROM members ${where} ORDER BY status ASC, name COLLATE NOCASE ASC`).all(...params).map(memberRecord);
  if (query) {
    rows = rows.filter(m => `${m.name} ${m.email} ${m.role} ${m.roll}`.toLowerCase().includes(query));
  }

  sendJSON(res, 200, { group: requestedGroup || account.group_id || null, members: rows });
}

function exportMembers(req, res, searchParams) {
  const account = requirePublishingAccess(req);
  const requestedGroup = searchParams.get('group') || (account.role === 'club' ? account.group_id : '');
  let rows;
  let filename;

  if (requestedGroup) {
    requireGroupAccess(req, requestedGroup);
    rows = db.prepare('SELECT * FROM members WHERE group_id = ? ORDER BY status ASC, name COLLATE NOCASE ASC').all(requestedGroup).map(memberRecord);
    filename = `${requestedGroup}-roster.csv`;
  } else {
    rows = db.prepare('SELECT * FROM members ORDER BY group_id ASC, status ASC, name COLLATE NOCASE ASC').all().map(memberRecord);
    filename = 'sbg-all-rosters.csv';
  }

  const groupNames = new Map(
    db.prepare('SELECT id, content FROM groups').all().map(r => [r.id, JSON.parse(r.content).name])
  );
  sendCSV(
    res,
    filename,
    ['Group', 'Name', 'Designation', 'Email', 'Roll number', 'Phone', 'Joined', 'Status', 'Left', 'Reason'],
    rows.map(item => [
      groupNames.get(item.group) || item.group,
      item.name,
      item.role,
      item.email,
      item.roll,
      item.phone,
      item.since,
      item.status,
      item.left,
      item.reason
    ])
  );
}

function createMember(req, res, body) {
  const caller = requirePublishingAccess(req);
  const groupId = textField(body, 'groupId', 120) || textField(body, 'group', 120) || caller.group_id;
  const account = requireGroupAccess(req, groupId);

  const name = textField(body, 'name', 100, { required: true, label: 'member name' });
  const designation = textField(body, 'role', 80) || textField(body, 'designation', 80) || 'Member';
  const email = normalizeInstitutionalEmail(body.email);
  const roll = textField(body, 'roll', 40);
  const phone = textField(body, 'phone', 32);
  const sinceRaw = textField(body, 'since', 10);
  const since = sinceRaw ? rosterDateField(sinceRaw, 'tenure start date') : indiaDate.format(new Date());

  const existing = db.prepare('SELECT id FROM members WHERE group_id = ? AND student_email = ?').get(groupId, email);
  if (existing) throw new RequestError(409, 'That email is already in this roster.');

  const id = `member-${randomUUID()}`;
  db.prepare(`
    INSERT INTO members (id, group_id, student_email, name, designation, roll_number, phone, status, joined_on, added_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?)
  `).run(id, groupId, email, name, designation, roll, phone, since, account.id);

  const created = db.prepare('SELECT * FROM members WHERE id = ?').get(id);
  sendJSON(res, 201, memberRecord(created));
}

function importMembers(req, res, body) {
  const caller = requirePublishingAccess(req);
  const groupId = textField(body, 'groupId', 120) || textField(body, 'group', 120) || caller.group_id;
  const account = requireGroupAccess(req, groupId);
  const updateExisting = body.updateExisting === true;

  let rawRows;
  if (Array.isArray(body.rows)) {
    rawRows = body.rows;
  } else if (typeof body.csv === 'string') {
    rawRows = parseCsvRows(body.csv);
  } else {
    throw new RequestError(422, 'Provide either a "rows" array or "csv" text.');
  }

  if (rawRows.length > 500) {
    throw new RequestError(422, 'Import at most 500 members per batch.');
  }

  const today = indiaDate.format(new Date());
  const summary = { groupId, added: 0, updated: 0, skipped: 0, errors: [] };

  transaction(() => {
    const findExisting = db.prepare('SELECT * FROM members WHERE group_id = ? AND student_email = ?');
    const insertStmt = db.prepare(`
      INSERT INTO members (id, group_id, student_email, name, designation, roll_number, phone, status, joined_on, added_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?)
    `);
    const updateStmt = db.prepare(`
      UPDATE members
      SET name = ?, designation = ?, roll_number = ?, phone = ?, status = 'Active', left_on = '', leave_reason = '', version = version + 1, updated_at = datetime('now')
      WHERE id = ?
    `);

    rawRows.forEach((row, index) => {
      const rowNum = index + 1;
      if (!row || typeof row !== 'object') {
        summary.skipped += 1;
        summary.errors.push({ row: rowNum, email: '', reason: 'Invalid row object' });
        return;
      }
      try {
        const email = normalizeInstitutionalEmail(row.email);
        const name = textField(row, 'name', 100, { required: true, label: 'member name' });
        const designation = textField(row, 'role', 80) || textField(row, 'designation', 80) || 'Member';
        const roll = textField(row, 'roll', 40);
        const phone = textField(row, 'phone', 32);
        const sinceRaw = textField(row, 'since', 10);
        const since = sinceRaw ? rosterDateField(sinceRaw, 'tenure start date') : today;

        const existing = findExisting.get(groupId, email);
        if (existing) {
          if (updateExisting) {
            updateStmt.run(name, designation, roll, phone, existing.id);
            summary.updated += 1;
          } else {
            summary.skipped += 1;
            summary.errors.push({ row: rowNum, email, reason: 'Already in roster' });
          }
          return;
        }
        insertStmt.run(`member-${randomUUID()}`, groupId, email, name, designation, roll, phone, since, account.id);
        summary.added += 1;
      } catch (error) {
        summary.skipped += 1;
        summary.errors.push({
          row: rowNum,
          email: typeof row.email === 'string' ? row.email.trim() : '',
          reason: error.message
        });
      }
    });
  });

  sendJSON(res, 200, summary);
}

function updateMember(req, res, id, body) {
  const existing = db.prepare('SELECT * FROM members WHERE id = ?').get(id);
  if (!existing) throw new RequestError(404, 'This member record is unavailable.');
  requireGroupAccess(req, existing.group_id);

  if (body.version !== existing.version) {
    throw new RequestError(409, 'This member record was updated in another tab. Reload the roster and try again.');
  }

  const name = body.name !== undefined ? textField(body, 'name', 100, { required: true, label: 'member name' }) : existing.name;
  const designation = body.role !== undefined
    ? textField(body, 'role', 80, { required: true, label: 'designation' })
    : body.designation !== undefined
      ? textField(body, 'designation', 80, { required: true, label: 'designation' })
      : existing.designation;
  const email = body.email !== undefined ? normalizeInstitutionalEmail(body.email) : existing.student_email;
  const roll = body.roll !== undefined ? textField(body, 'roll', 40) : existing.roll_number;
  const phone = body.phone !== undefined ? textField(body, 'phone', 32) : existing.phone;
  const since = body.since !== undefined ? rosterDateField(textField(body, 'since', 10, { required: true }), 'tenure start date') : existing.joined_on;

  const status = body.status !== undefined ? textField(body, 'status', 20, { required: true }) : existing.status;
  if (!['Active', 'Resigned'].includes(status)) {
    throw new RequestError(422, 'Status must be "Active" or "Resigned".');
  }

  let leftOn = existing.left_on;
  let leaveReason = existing.leave_reason;
  if (status === 'Resigned') {
    const rawLeft = textField(body, 'left', 10);
    leftOn = rawLeft ? rosterDateField(rawLeft, 'resignation date') : (existing.left_on || indiaDate.format(new Date()));
    leaveReason = body.reason !== undefined ? textField(body, 'reason', 300) : existing.leave_reason;
  } else {
    leftOn = '';
    leaveReason = '';
  }

  if (email !== existing.student_email) {
    const duplicate = db.prepare('SELECT id FROM members WHERE group_id = ? AND student_email = ? AND id != ?').get(existing.group_id, email, id);
    if (duplicate) throw new RequestError(409, 'That email is already in this roster.');
  }

  db.prepare(`
    UPDATE members
    SET student_email = ?, name = ?, designation = ?, roll_number = ?, phone = ?, status = ?,
        joined_on = ?, left_on = ?, leave_reason = ?, version = version + 1, updated_at = datetime('now')
    WHERE id = ?
  `).run(email, name, designation, roll, phone, status, since, leftOn, leaveReason, id);

  const updated = db.prepare('SELECT * FROM members WHERE id = ?').get(id);
  sendJSON(res, 200, memberRecord(updated));
}

function deleteMember(req, res, id) {
  const existing = db.prepare('SELECT * FROM members WHERE id = ?').get(id);
  if (!existing) throw new RequestError(404, 'This member record is unavailable.');
  requireGroupAccess(req, existing.group_id);

  db.prepare('DELETE FROM members WHERE id = ?').run(id);
  sendJSON(res, 200, { ok: true, id });
}

async function handleMemberRoutes(req, res, pathname, _origin, searchParams) {
  if (!pathname.startsWith('/api/members')) return false;
  const method = req.method;

  if (method === 'GET' && pathname === '/api/members') {
    listMembers(req, res, searchParams);
    return true;
  }
  if (method === 'GET' && pathname === '/api/members/export') {
    exportMembers(req, res, searchParams);
    return true;
  }
  if (method === 'POST' && pathname === '/api/members') {
    createMember(req, res, await readJSON(req));
    return true;
  }
  if (method === 'POST' && pathname === '/api/members/import') {
    importMembers(req, res, await readJSON(req, 131072));
    return true;
  }

  const match = /^\/api\/members\/([a-z0-9-]+)$/i.exec(pathname);
  if (match && method === 'PATCH') {
    updateMember(req, res, match[1], await readJSON(req));
    return true;
  }
  if (match && method === 'DELETE') {
    deleteMember(req, res, match[1]);
    return true;
  }

  throw new RequestError(404, 'This endpoint is unavailable.');
}

module.exports = { handleMemberRoutes };

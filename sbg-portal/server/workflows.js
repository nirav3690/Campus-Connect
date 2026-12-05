const { db, readGroup } = require('./db');
const { RequestError } = require('./http');

const indiaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });
const today = () => indiaDate.format(new Date());
const query = req => new URL(req.url, 'http://localhost').searchParams;

function manage(account, groupId) {
  if (account.role !== 'admin' && !account.managedGroups.includes(groupId)) {
    throw new RequestError(403, 'You do not manage this group.');
  }
  if (!readGroup(groupId)?.is_active) throw new RequestError(422, 'Choose an active group.');
}

function checkVersion(body, row) {
  if (body.version !== row.version) {
    throw new RequestError(409, 'This record has changed. Reload the page before saving again.');
  }
}

function existing(row) {
  if (!row) throw new RequestError(404, 'Record unavailable.');
  return row;
}

function choice(value, choices, name) {
  if (!choices.includes(value)) throw new RequestError(422, 'Choose a valid ' + name + '.');
  return value;
}

function integer(value, min, max, name) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RequestError(422, `Enter a whole number from ${min} to ${max} for ${name}.`);
  }
  return value;
}

function record(row) {
  const result = {};
  for (const [key, value] of Object.entries(row)) {
    result[key.replace(/_([a-z])/g, (_, c) => c.toUpperCase())] =
      ['active', 'archived'].includes(key) ? Boolean(value) : value;
  }
  return result;
}

// Table and column names come only from literal field lists in route handlers.
function save(table, id, fields, update) {
  const keys = Object.keys(fields);
  const values = Object.values(fields);
  if (update) {
    db.prepare(`UPDATE ${table} SET ${keys.map(k => k + '=?').join(',')}, version=version+1,
      updated_at=datetime('now') WHERE id=?`).run(...values, id);
  } else {
    db.prepare(`INSERT INTO ${table} (id,${keys.join(',')}) VALUES (?,${keys.map(() => '?').join(',')})`).run(id, ...values);
  }
  return record(db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id));
}

module.exports = { today, query, manage, checkVersion, existing, choice, integer, record, save };

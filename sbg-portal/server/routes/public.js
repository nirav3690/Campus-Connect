const { db, revision, eventRecord, isPublicEvent } = require('../db');
const { sendJSON } = require('../http');
const { subscribe } = require('../sse');

function handlePublicRoutes(req, res, pathname) {
  if (req.method === 'GET' && pathname === '/api/health') {
    db.prepare('SELECT 1').get();
    sendJSON(res, 200, { ok: true, revision: revision() });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/publication') {
    const events = db
      .prepare("SELECT * FROM events WHERE status = 'Published' AND archived = 0")
      .all()
      .map(eventRecord)
      .filter(isPublicEvent)
      .map(({ status, note, version, archived, ...entry }) => entry);
    const groups = db
      .prepare('SELECT content FROM groups WHERE is_active = 1 ORDER BY id')
      .all()
      .map(row => JSON.parse(row.content));
    sendJSON(res, 200, { revision: revision(), events, groups });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/publication/updates') {
    subscribe(res);
    return true;
  }

  return false;
}

module.exports = { handlePublicRoutes };


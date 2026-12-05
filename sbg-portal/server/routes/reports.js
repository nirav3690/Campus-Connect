const { randomUUID } = require('node:crypto');
const { db, transaction, readEvent, eventRecord, bump } = require('../db');
const { requireAdmin, requirePublishingAccess } = require('../auth');
const { sendJSON, readJSON, RequestError, textField, linkField } = require('../http');
const { broadcast } = require('../sse');
const { reportLevels } = require('../config');
const { today, record, manage, checkVersion, existing, choice, integer, save } = require('../workflows');

const settings = () => record(db.prepare('SELECT * FROM portal_settings WHERE id=1').get());
const completed = event => event.status === 'Published' && (event.through || event.date) < today();
const submitted = id => db.prepare('SELECT * FROM reports WHERE event_id=?').get(id);
const waiver = id => db.prepare('SELECT * FROM report_exemptions WHERE event_id=?').get(id);

function tracking(account) {
  const rows = db.prepare(`SELECT e.* FROM events e JOIN groups g ON e.group_id=g.id
    WHERE e.status='Published' AND (?='admin' OR (g.is_active=1 AND
    e.group_id IN (SELECT value FROM json_each(?)))) ORDER BY json_extract(e.content,'$.date') DESC`)
    .all(account.role, JSON.stringify(account.managedGroups));
  const events = [], reports = [], exemptions = [];
  for (const row of rows) {
    const event = eventRecord(row);
    if (!completed(event)) continue;
    const report = submitted(row.id);
    const exemption = waiver(row.id);
    if (report && report.group_id !== row.group_id) continue;
    if (report) reports.push(record(report));
    if (exemption) exemptions.push(record(exemption));
    events.push({ ...event, reportStatus: report ? 'Submitted' : exemption ? 'Exempt' : 'Outstanding' });
  }
  return { events, reports, exemptions };
}

function saveReport(body, account, row) {
  if (waiver(row.id)) throw new RequestError(409, 'This event is exempt. Restore the requirement first.');
  const report = submitted(row.id);
  if (report && report.group_id !== row.group_id) throw new RequestError(409, 'Report ownership has changed.');
  if (body.version !== undefined) checkVersion(body, report || { version: 0 });
  const document = linkField(body, 'documentUrl');
  const photos = linkField(body, 'photosUrl');
  if (!document || !photos) throw new RequestError(422, 'Provide the report and photo links.');
  return save('reports', report?.id || randomUUID(), {
    event_id: row.id, group_id: row.group_id,
    attendance: integer(body.attendance, 0, 1000000, 'attendance'),
    level: choice(body.level, reportLevels, 'event level'),
    summary: textField(body, 'summary', 2000, { required: true }),
    document_url: document, photos_url: photos,
    participants_url: linkField(body, 'participantsUrl'), awards_url: linkField(body, 'awardsUrl'),
    submitted_by: account.id
  }, report);
}

function exemption(body, account, id) {
  if (choice(body.exempt, [true, false], 'exemption state')) {
    if (submitted(id)) throw new RequestError(409, 'A report was already submitted for this event.');
    db.prepare(`INSERT INTO report_exemptions(event_id,exempted_by,reason) VALUES (?,?,?)
      ON CONFLICT(event_id) DO UPDATE SET exempted_by=excluded.exempted_by,reason=excluded.reason`)
      .run(id, account.id, textField(body, 'reason', 500));
  } else db.prepare('DELETE FROM report_exemptions WHERE event_id=?').run(id);
  return { exempt: body.exempt };
}

function exportReports(res) {
  const rows = db.prepare(`SELECT json_extract(e.content,'$.name') AS event,
    json_extract(g.content,'$.name') AS club,json_extract(e.content,'$.date') AS date,r.*
    FROM reports r JOIN groups g ON g.id=r.group_id JOIN events e ON e.id=r.event_id ORDER BY date DESC`).all();
  const lines = [['Event','Group','Date','Attendance','Level','Summary','Report','Photos','Participants','Awards'],
    ...rows.map(r => [r.event,r.club,r.date,r.attendance,r.level,r.summary,r.document_url,r.photos_url,r.participants_url,r.awards_url])];
  function cell(value) {
    const s = String(value ?? '');
    const risky = /^[\s\x00-\x1f]*[=+@-]|^[\t\r\n]/u.test(s.normalize('NFKC'));
    return '"' + (risky ? "'" : '') + s.replaceAll('"', '""') + '"';
  }
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Disposition': 'attachment; filename="sbg-event-reports.csv"' });
  res.end(lines.map(row => row.map(cell).join(',')).join('\r\n'));
}

async function handleReportRoutes(req, res, path) {
  if (req.method === 'GET') {
    if (path === '/api/settings') sendJSON(res, 200, settings());
    else if (path === '/api/reports') sendJSON(res, 200, tracking(requirePublishingAccess(req)));
    else if (path === '/api/reports/export') {
      requireAdmin(req);
      exportReports(res);
    } else return false;
    return true;
  }
  const match = /^\/api\/(reports|archives)\/([^/]+)(\/exemption)?$/.exec(path);
  const links = path === '/api/settings';
  if (!links && !match) return false;
  const [,kind,id,waive] = match || [];
  const archive = kind === 'archives';
  if ((archive && waive) || req.method !== (links || archive ? 'PATCH' : waive ? 'POST' : 'PUT')) return false;
  const body = await readJSON(req);
  const result = transaction(() => {
    const account = links || archive || waive ? requireAdmin(req) : requirePublishingAccess(req);
    if (links) {
      const previous = settings();
      checkVersion(body, previous);
      const values = { ...previous, ...body };
      bump();
      return save('portal_settings', 1, {
        constitution_url: linkField(values, 'constitutionUrl'), linkedin_url: linkField(values, 'linkedinUrl'),
        report_template_url: linkField(values, 'reportTemplateUrl'), awards_template_url: linkField(values, 'awardsTemplateUrl')
      }, true);
    }
    const row = existing(readEvent(id));
    if (!archive) manage(account, row.group_id);
    if (!completed(eventRecord(row))) throw new RequestError(422, 'Only completed, published events are eligible.');
    if (archive) {
      checkVersion(body, row);
      const archived = Number(choice(body.archived, [true, false], 'archive state'));
      save('events', id, { archived, feature_order: archived ? null : row.feature_order }, true);
      bump();
      return { event: eventRecord(readEvent(id)) };
    }
    return waive ? exemption(body, account, id) : { report: saveReport(body, account, row) };
  });
  if (archive || links) broadcast();
  sendJSON(res, 200, result);
  return true;
}

module.exports = { handleReportRoutes };

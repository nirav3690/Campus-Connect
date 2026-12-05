const { mkdirSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');
const { campusGroups, campusLeadership } = require('../data/directory.js');
const { publishedEvents, festivalFeatures, studentFestivalLinks } = require('../data/content.js');

mkdirSync(config.dataDir, { recursive: true });

const db = new DatabaseSync(config.dbPath);
const schemaSql = readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schemaSql);

const defaultVenues = [
  { id: 'auditorium', name: 'Auditorium', category: 'Performance', capacity: 300, location: 'DAU campus', approval_mode: 'Manual' },
  { id: 'seminar-hall', name: 'Seminar Hall', category: 'Indoor', capacity: 80, location: 'DAU campus', approval_mode: 'Manual' },
  { id: 'amphitheatre', name: 'Amphitheatre', category: 'Outdoor', capacity: 450, location: 'DAU campus', approval_mode: 'Manual' },
  { id: 'student-activity-room', name: 'Student Activity Room', category: 'Indoor', capacity: 40, location: 'DAU campus', approval_mode: 'Automatic' },
  { id: 'open-lawn', name: 'Open Lawn', category: 'Outdoor', capacity: 800, location: 'DAU campus', approval_mode: 'Automatic' }
];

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

// The original publishing service predates the shared schema. CREATE TABLE IF
// NOT EXISTS leaves those tables untouched. Upgrade them before serving requests.
transaction(() => {
  const has = (table, column) => db.prepare('PRAGMA table_info(' + table + ')').all().some(c => c.name === column);
  if (!has('groups', 'is_active')) {
    db.exec("ALTER TABLE groups ADD is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)); ALTER TABLE groups ADD updated_at TEXT NOT NULL DEFAULT ''");
  }
  if (!has('events', 'archived')) {
    db.exec(`ALTER TABLE events ADD archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1));
      ALTER TABLE events ADD created_at TEXT NOT NULL DEFAULT '';
      ALTER TABLE events ADD updated_at TEXT NOT NULL DEFAULT ''`);
  }
  if (!has('sessions', 'user_email')) {
    db.exec(`ALTER TABLE sessions RENAME TO old_sessions;
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY, account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
        user_email TEXT REFERENCES users(email) ON DELETE CASCADE, expires INTEGER NOT NULL,
        CHECK(account_id IS NOT NULL OR user_email IS NOT NULL)
      );
      INSERT INTO sessions(token_hash, account_id, expires) SELECT token_hash, account_id, expires FROM old_sessions;
      DROP TABLE old_sessions;
      CREATE INDEX idx_sessions_expires ON sessions(expires)`);
  }
  if (!db.prepare('SELECT revision FROM publication WHERE id = 1').get()) {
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
  }

  const venueCount = db.prepare('SELECT COUNT(*) AS count FROM venues').get().count;
  if (venueCount === 0) {
    const insertVenue = db.prepare('INSERT INTO venues (id, name, category, capacity, location, approval_mode) VALUES (?, ?, ?, ?, ?, ?)');
    for (const venue of defaultVenues) {
      insertVenue.run(venue.id, venue.name, venue.category, venue.capacity, venue.location, venue.approval_mode);
    }
  }

  db.prepare('INSERT OR IGNORE INTO portal_settings (id) VALUES (1)').run();
});

const revision = () => db.prepare('SELECT revision FROM publication WHERE id = 1').get().revision;
const bump = () => db.prepare('UPDATE publication SET revision = revision + 1 WHERE id = 1').run();
const readEvent = id => db.prepare('SELECT * FROM events WHERE id = ?').get(id);
const readGroup = id => db.prepare('SELECT * FROM groups WHERE id = ?').get(id);
const eventRecord = ({ content, status, feature_order, note, archived, version }) => ({
  ...JSON.parse(content),
  status,
  featured: feature_order,
  note,
  archived: Boolean(archived),
  version
});
const groupRecord = ({ content, is_active, version }) => ({
  ...JSON.parse(content),
  isActive: Boolean(is_active),
  version
});
const isPublicEvent = event => !event.archived && event.status === 'Published' && event.audience !== 'Club only';

module.exports = {
  db,
  transaction,
  revision,
  bump,
  readEvent,
  readGroup,
  eventRecord,
  groupRecord,
  isPublicEvent
};

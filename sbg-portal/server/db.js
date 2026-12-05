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

function columnMap(tableName) {
  return new Map(db.prepare(`PRAGMA table_info(${tableName})`).all().map(col => [col.name, col]));
}

// The original publishing service predates the shared schema. CREATE TABLE IF
// NOT EXISTS leaves those tables untouched. Upgrade them before serving requests.
function upgradePrototypeSchema() {
  const groupCols = columnMap('groups');
  if (!groupCols.has('is_active')) {
    db.exec('ALTER TABLE groups ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))');
  }
  if (!groupCols.has('updated_at')) {
    db.exec("ALTER TABLE groups ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''");
    db.exec("UPDATE groups SET updated_at = datetime('now') WHERE updated_at = ''");
  }

  const eventCols = columnMap('events');
  if (!eventCols.has('archived')) {
    db.exec('ALTER TABLE events ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1))');
  }
  if (!eventCols.has('created_at')) {
    db.exec("ALTER TABLE events ADD COLUMN created_at TEXT NOT NULL DEFAULT ''");
    db.exec("UPDATE events SET created_at = datetime('now') WHERE created_at = ''");
  }
  if (!eventCols.has('updated_at')) {
    db.exec("ALTER TABLE events ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''");
    db.exec("UPDATE events SET updated_at = datetime('now') WHERE updated_at = ''");
  }

  const challengeCols = columnMap('auth_challenges');
  if (!challengeCols.has('attempts')) {
    db.exec('ALTER TABLE auth_challenges ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0');
  }

  const sessionCols = columnMap('sessions');
  if (!sessionCols.has('user_email') || sessionCols.get('account_id')?.notnull === 1) {
    db.exec('PRAGMA foreign_keys = OFF');
    try {
      transaction(() => {
        db.exec(`
          CREATE TABLE sessions_migrated (
            token_hash TEXT PRIMARY KEY,
            account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
            user_email TEXT REFERENCES users(email) ON DELETE CASCADE,
            expires INTEGER NOT NULL,
            CHECK (account_id IS NOT NULL OR user_email IS NOT NULL)
          );
          INSERT INTO sessions_migrated (token_hash, account_id, user_email, expires)
          SELECT token_hash, account_id, NULL, expires FROM sessions;
          DROP TABLE sessions;
          ALTER TABLE sessions_migrated RENAME TO sessions;
          CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires);
        `);
      });
    } finally {
      db.exec('PRAGMA foreign_keys = ON');
    }
  }
}

upgradePrototypeSchema();

transaction(() => {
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

function cleanupExpired(nowSeconds = Math.floor(Date.now() / 1000)) {
  db.prepare('DELETE FROM sessions WHERE expires <= ?').run(nowSeconds);
  db.prepare('DELETE FROM auth_challenges WHERE expires <= ? OR consumed = 1').run(nowSeconds);
}

function closeDb() {
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch {}
  try { db.close(); } catch {}
}

module.exports = {
  db,
  transaction,
  revision,
  bump,
  readEvent,
  readGroup,
  eventRecord,
  groupRecord,
  isPublicEvent,
  cleanupExpired,
  closeDb
};

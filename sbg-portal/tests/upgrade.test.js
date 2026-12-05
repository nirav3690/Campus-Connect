const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { startTestServer } = require('./helpers');

const sha256 = value => createHash('sha256').update(value).digest('hex');

describe('Prototype Database Upgrade Compatibility', () => {
  test('upgrades an earlier prototype SQLite DB without losing events, groups, accounts, or active sessions', async () => {
    const legacyDir = mkdtempSync(path.join(tmpdir(), 'sbg-legacy-upgrade-'));
    const dbPath = path.join(legacyDir, 'publishing.sqlite');

    // Seed an exact earlier-prototype database schema (commit 4fb5feb)
    const legacyDb = new DatabaseSync(dbPath);
    legacyDb.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE publication (id INTEGER PRIMARY KEY CHECK(id = 1), revision INTEGER NOT NULL);
      CREATE TABLE groups (id TEXT PRIMARY KEY, content TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE events (
        id TEXT PRIMARY KEY, group_id TEXT REFERENCES groups(id), content TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('Pending', 'Published', 'Rejected', 'Unpublished')),
        feature_order INTEGER, note TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('admin', 'club')),
        group_id TEXT REFERENCES groups(id), code_hash TEXT NOT NULL
      );
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL
      );
    `);

    const legacyGroup = {
      id: 'music-club',
      name: 'Music Club',
      type: 'Club',
      category: 'Arts',
      email: 'music_club@dau.ac.in',
      description: 'Legacy custom description preserved across upgrade.',
      convenor: 'Legacy Convenor',
      deputy: 'Legacy Deputy'
    };
    const legacyPublished = {
      id: 'legacy-concert-2026',
      group: 'music-club',
      name: 'Legacy Campus Concert',
      description: 'Preserved published concert from prototype DB.',
      category: 'Culture',
      audience: 'Open for all',
      date: '2026-12-28',
      through: '2026-12-28',
      start: '19:00',
      end: '21:00',
      venue: 'Amphitheatre'
    };
    const legacyPending = {
      id: 'legacy-pending-jam',
      group: 'music-club',
      name: 'Legacy Pending Jam',
      description: 'Preserved pending submission.',
      category: 'Arts',
      audience: 'Open for all',
      date: '2026-12-30',
      through: '2026-12-30',
      start: '17:00',
      end: '19:00',
      venue: 'Seminar Hall'
    };

    legacyDb.prepare('INSERT INTO publication (id, revision) VALUES (1, 7)').run();
    legacyDb.prepare('INSERT INTO groups (id, content, version) VALUES (?, ?, 3)').run('music-club', JSON.stringify(legacyGroup));
    legacyDb.prepare("INSERT INTO events (id, group_id, content, status, feature_order, version) VALUES (?, ?, ?, 'Published', 1, 2)")
      .run('legacy-concert-2026', 'music-club', JSON.stringify(legacyPublished));
    legacyDb.prepare("INSERT INTO events (id, group_id, content, status, note, version) VALUES (?, ?, ?, 'Pending', 'Check AV', 1)")
      .run('legacy-pending-jam', 'music-club', JSON.stringify(legacyPending));

    const accessCode = 'legacy-secret-access-code';
    const sessionToken = randomBytes(32).toString('base64url');
    const futureExpiry = Math.floor(Date.now() / 1000) + 3600;
    legacyDb.prepare("INSERT INTO accounts (id, role, group_id, code_hash) VALUES ('music-club', 'club', 'music-club', ?)")
      .run(sha256(accessCode));
    legacyDb.prepare('INSERT INTO sessions (token_hash, account_id, expires) VALUES (?, ?, ?)')
      .run(sha256(sessionToken), 'music-club', futureExpiry);
    legacyDb.close();

    const ctx = await startTestServer(18204, {}, legacyDir);
    try {
      // Public publication preserves revision and legacy published event + custom group
      const pub = await ctx.api('/api/publication');
      assert.equal(pub.status, 200);
      assert.equal(pub.data.revision, 7);
      assert.ok(pub.data.events.some(e => e.id === 'legacy-concert-2026' && e.featured === 1));
      assert.equal(pub.data.groups.find(g => g.id === 'music-club')?.description, 'Legacy custom description preserved across upgrade.');

      // Existing pre-upgrade access-code session cookie continues working!
      const legacyCookie = `sbg_publishing=${sessionToken}`;
      const ws = await ctx.api('/api/publishing/workspace', { cookie: legacyCookie });
      assert.equal(ws.status, 200);
      assert.equal(ws.data.events.length, 2);
      assert.ok(ws.data.events.some(e => e.id === 'legacy-pending-jam' && e.note === 'Check AV'));

      // Legacy access-code sign-in still works
      const reLogin = await ctx.api('/api/publishing/sign-in', {
        method: 'POST',
        body: { account: 'music-club', code: accessCode }
      });
      assert.equal(reLogin.status, 200);

      // Institutional auth & member rosters work on the upgraded database
      ctx.cli('group-role', 'music-club', 'upgraded.lead@dau.ac.in', 'convener');
      const inst = await ctx.signInOtp('upgraded.lead@dau.ac.in');
      assert.equal(inst.user.role, 'club');

      const addMember = await ctx.api('/api/members', {
        method: 'POST',
        cookie: inst.cookie,
        body: { groupId: 'music-club', name: 'Upgraded Member', email: 'upgraded.member@dau.ac.in', role: 'Member' }
      });
      assert.equal(addMember.status, 201);

      // Verify SQLite foreign keys integrity after migration
      const checkDb = new DatabaseSync(dbPath);
      const fkIssues = checkDb.prepare('PRAGMA foreign_key_check').all();
      assert.deepEqual(fkIssues, []);
      checkDb.close();
    } finally {
      await ctx.close();
      rmSync(legacyDir, { recursive: true, force: true });
    }
  });
});

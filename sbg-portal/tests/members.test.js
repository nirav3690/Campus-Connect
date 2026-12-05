const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

describe('Member Roster Governance API', () => {
  let ctx;
  let adminCookie;
  let convenerCookie;
  let deputyCookie;
  let studentCookie;

  before(async () => {
    ctx = await startTestServer(18202);
    ctx.cli('user-role', 'platform.admin@dau.ac.in', 'admin');
    adminCookie = (await ctx.signInOtp('platform.admin@dau.ac.in')).cookie;

    await ctx.api('/api/auth/roles', {
      method: 'PUT',
      cookie: adminCookie,
      body: { scope: 'group', groupId: 'music-club', email: 'music.convener@dau.ac.in', role: 'convener' }
    });
    await ctx.api('/api/auth/roles', {
      method: 'PUT',
      cookie: adminCookie,
      body: { scope: 'group', groupId: 'music-club', email: 'music.deputy@dau.ac.in', role: 'deputy_convener' }
    });

    convenerCookie = (await ctx.signInOtp('music.convener@dau.ac.in')).cookie;
    deputyCookie = (await ctx.signInOtp('music.deputy@dau.ac.in')).cookie;
    studentCookie = (await ctx.signInOtp('bob@dau.ac.in')).cookie;
  });

  after(async () => {
    await ctx.close();
  });

  test('blocks unauthenticated users and students from roster operations (no self-subscribe)', async () => {
    assert.equal((await ctx.api('/api/members?group=music-club')).status, 401);
    assert.equal((await ctx.api('/api/members?group=music-club', { cookie: studentCookie })).status, 403);
    assert.equal((await ctx.api('/api/members', {
      method: 'POST',
      cookie: studentCookie,
      body: { groupId: 'music-club', name: 'Bob', email: 'bob@dau.ac.in' }
    })).status, 403);
    assert.equal((await ctx.api('/api/members/export?group=music-club', { cookie: studentCookie })).status, 403);
  });

  test('enforces cross-group tenant isolation across all endpoints for convener and deputy', async () => {
    for (const cookie of [convenerCookie, deputyCookie]) {
      assert.equal((await ctx.api('/api/members?group=programming-club', { cookie })).status, 403);
      assert.equal((await ctx.api('/api/members', {
        method: 'POST',
        cookie,
        body: { groupId: 'programming-club', name: 'Bob', email: 'bob@dau.ac.in' }
      })).status, 403);
      assert.equal((await ctx.api('/api/members/import', {
        method: 'POST',
        cookie,
        body: { groupId: 'programming-club', rows: [{ name: 'Bob', email: 'bob@dau.ac.in' }] }
      })).status, 403);
      assert.equal((await ctx.api('/api/members/export?group=programming-club', { cookie })).status, 403);
    }
  });

  test('supports CRUD, email guardrail, optimistic locking, resignation, and immediate /api/auth/me membership updates', async () => {
    const badEmail = await ctx.api('/api/members', {
      method: 'POST',
      cookie: convenerCookie,
      body: { groupId: 'music-club', name: 'External User', email: 'user@gmail.com', role: 'Vocalist' }
    });
    assert.equal(badEmail.status, 422);

    const createRes = await ctx.api('/api/members', {
      method: 'POST',
      cookie: deputyCookie,
      body: { groupId: 'music-club', name: 'Bob Student', email: 'bob@dau.ac.in', role: 'Guitarist', roll: '202401002' }
    });
    assert.equal(createRes.status, 201);
    const created = createRes.data;
    assert.equal(created.status, 'Active');
    assert.equal(created.version, 1);

    const bobMe = await ctx.api('/api/auth/me', { cookie: studentCookie });
    assert.deepEqual(bobMe.data.memberGroups, ['music-club']);

    const dupRes = await ctx.api('/api/members', {
      method: 'POST',
      cookie: convenerCookie,
      body: { groupId: 'music-club', name: 'Bob Duplicate', email: 'BOB@dau.ac.in' }
    });
    assert.equal(dupRes.status, 409);

    const staleRes = await ctx.api(`/api/members/${created.id}`, {
      method: 'PATCH',
      cookie: convenerCookie,
      body: { version: 99, role: 'Lead Guitarist' }
    });
    assert.equal(staleRes.status, 409);

    const resignRes = await ctx.api(`/api/members/${created.id}`, {
      method: 'PATCH',
      cookie: convenerCookie,
      body: { version: created.version, status: 'Resigned', reason: 'Graduated' }
    });
    assert.equal(resignRes.status, 200);
    assert.equal(resignRes.data.status, 'Resigned');
    assert.equal(resignRes.data.reason, 'Graduated');

    // Resignation revokes active membership immediately
    const bobMeAfter = await ctx.api('/api/auth/me', { cookie: studentCookie });
    assert.deepEqual(bobMeAfter.data.memberGroups, []);
  });

  test('supports transactional CSV batch import, formula-safe export, admin access, and delete revocation', async () => {
    const csvInput = [
      'name,email,role,roll',
      'Carol Lead,carol@dau.ac.in,Drummer,202401003',
      '=HYPERLINK("http://evil"),formula@dau.ac.in,Keys,202401004',
      'Invalid Gmail,bad@yahoo.com,Member,202401005'
    ].join('\n');

    const importRes = await ctx.api('/api/members/import', {
      method: 'POST',
      cookie: convenerCookie,
      body: { groupId: 'music-club', csv: csvInput }
    });
    assert.equal(importRes.status, 200);
    assert.equal(importRes.data.added, 2);
    assert.equal(importRes.data.skipped, 1);
    assert.equal(importRes.data.errors.length, 1);

    // Admin can read and export any group roster
    const adminList = await ctx.api('/api/members?group=music-club', { cookie: adminCookie });
    assert.equal(adminList.status, 200);
    assert.ok(adminList.data.members.length >= 2);

    const exportRes = await ctx.api('/api/members/export?group=music-club', { cookie: convenerCookie });
    assert.equal(exportRes.status, 200);
    assert.match(exportRes.headers.get('content-type'), /text\/csv/);
    assert.ok(exportRes.data.includes("'=HYPERLINK"), 'Formula injection prefix must be neutralized');

    // Carol active membership is reflected, then revoked on DELETE
    const carolSession = await ctx.signInOtp('carol@dau.ac.in');
    assert.deepEqual(carolSession.user.memberGroups, ['music-club']);

    const carolRecord = adminList.data.members.find(m => m.email === 'carol@dau.ac.in');
    const delRes = await ctx.api(`/api/members/${carolRecord.id}`, {
      method: 'DELETE',
      cookie: convenerCookie
    });
    assert.equal(delRes.status, 200);

    const carolMeAfter = await ctx.api('/api/auth/me', { cookie: carolSession.cookie });
    assert.deepEqual(carolMeAfter.data.memberGroups, []);
  });
});

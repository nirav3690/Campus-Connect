const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

describe('Notifications & MEMBERS_ONLY Feed Governance', () => {
  let ctx;
  let adminCookie;
  let musicConvenerCookie;
  let musicDeputyCookie;
  let progConvenerCookie;
  let studentCookie;
  let student2Cookie;

  before(async () => {
    ctx = await startTestServer(18205);
    ctx.cli('user-role', 'sbg.admin@dau.ac.in', 'admin');
    ctx.cli('group-role', 'music-club', 'music.convener@dau.ac.in', 'convener');
    ctx.cli('group-role', 'music-club', 'music.deputy@dau.ac.in', 'deputy_convener');
    ctx.cli('group-role', 'programming-club', 'prog.convener@dau.ac.in', 'convener');

    adminCookie = (await ctx.signInOtp('sbg.admin@dau.ac.in')).cookie;
    musicConvenerCookie = (await ctx.signInOtp('music.convener@dau.ac.in')).cookie;
    musicDeputyCookie = (await ctx.signInOtp('music.deputy@dau.ac.in')).cookie;
    progConvenerCookie = (await ctx.signInOtp('prog.convener@dau.ac.in')).cookie;
    studentCookie = (await ctx.signInOtp('listener@dau.ac.in')).cookie;
    student2Cookie = (await ctx.signInOtp('second.listener@dau.ac.in')).cookie;
  });

  after(async () => {
    await ctx.close();
  });

  test('enforces authentication and organiser group permissions for publishing notices', async () => {
    assert.equal((await ctx.api('/api/notifications')).status, 401);
    assert.equal((await ctx.api('/api/notifications', {
      method: 'POST',
      body: {
        groupId: 'music-club',
        title: 'Anon',
        summary: 'Nope',
        audienceScope: 'PUBLIC',
        categoryTag: 'General Update'
      }
    })).status, 401);

    assert.equal((await ctx.api('/api/notifications', {
      method: 'POST',
      cookie: studentCookie,
      body: {
        groupId: 'music-club',
        title: 'Student attempt',
        summary: 'Should fail',
        audienceScope: 'PUBLIC',
        categoryTag: 'General Update'
      }
    })).status, 403);

    assert.equal((await ctx.api('/api/notifications', {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: {
        groupId: 'programming-club',
        title: 'Cross-tenant',
        summary: 'Should fail',
        audienceScope: 'PUBLIC',
        categoryTag: 'General Update'
      }
    })).status, 403);
  });

  test('controls MEMBERS_ONLY visibility and immediate revocation via shared club rosters', async () => {
    const pubRes = await ctx.api('/api/notifications', {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: {
        groupId: 'music-club',
        title: 'Open Jam Night',
        summary: 'Everyone on campus is welcome.',
        audienceScope: 'PUBLIC',
        categoryTag: 'General Update',
        eventDate: '2026-12-20',
        venue: 'Amphitheatre'
      }
    });
    assert.equal(pubRes.status, 201);

    const memMusicRes = await ctx.api('/api/notifications', {
      method: 'POST',
      cookie: musicDeputyCookie,
      body: {
        groupId: 'music-club',
        title: 'Music Rehearsal Call',
        summary: 'Internal setlist rehearsal for active music club members.',
        bodyMarkdown: 'Bring tuners and cables.',
        audienceScope: 'MEMBERS_ONLY',
        categoryTag: 'Meeting',
        eventDate: '2026-12-22',
        venue: 'Student Activity Room'
      }
    });
    assert.equal(memMusicRes.status, 201);
    const musicNotice = memMusicRes.data.notification;

    const memProgRes = await ctx.api('/api/notifications', {
      method: 'POST',
      cookie: progConvenerCookie,
      body: {
        groupId: 'programming-club',
        title: 'Internal ICPC Prep',
        summary: 'Programming club internal team selection.',
        audienceScope: 'MEMBERS_ONLY',
        categoryTag: 'Competition'
      }
    });
    assert.equal(memProgRes.status, 201);

    // Before joining: student sees PUBLIC notice only, not MEMBERS_ONLY
    const beforeFeed = await ctx.api('/api/notifications', { cookie: studentCookie });
    assert.equal(beforeFeed.status, 200);
    assert.deepEqual(beforeFeed.data.notifications.map(n => n.title), ['Open Jam Night']);

    const beforeMembersOnly = await ctx.api('/api/notifications?scope=MEMBERS_ONLY', { cookie: studentCookie });
    assert.equal(beforeMembersOnly.data.notifications.length, 0);

    // Convener adds student to music-club roster -> immediate /api/auth/me and MEMBERS_ONLY visibility
    const addMember = await ctx.api('/api/members', {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: { groupId: 'music-club', name: 'Listener One', email: 'listener@dau.ac.in', role: 'Vocalist' }
    });
    assert.equal(addMember.status, 201);
    const memberRecord = addMember.data;

    const studentMe = await ctx.api('/api/auth/me', { cookie: studentCookie });
    assert.deepEqual(studentMe.data.memberGroups, ['music-club']);

    const afterAddFeed = await ctx.api('/api/notifications?scope=MEMBERS_ONLY', { cookie: studentCookie });
    assert.deepEqual(afterAddFeed.data.notifications.map(n => n.title), ['Music Rehearsal Call']);

    // Other club convener does not see music-club MEMBERS_ONLY notice, while admin sees all
    const progFeed = await ctx.api('/api/notifications?scope=MEMBERS_ONLY', { cookie: progConvenerCookie });
    assert.deepEqual(progFeed.data.notifications.map(n => n.title), ['Internal ICPC Prep']);

    const adminFeed = await ctx.api('/api/notifications?scope=MEMBERS_ONLY', { cookie: adminCookie });
    assert.equal(adminFeed.data.notifications.length, 2);

    // Marking student Resigned immediately revokes MEMBERS_ONLY visibility
    const resignRes = await ctx.api(`/api/members/${memberRecord.id}`, {
      method: 'PATCH',
      cookie: musicDeputyCookie,
      body: { version: memberRecord.version, status: 'Resigned', reason: 'Stepped back' }
    });
    assert.equal(resignRes.status, 200);

    const afterResignFeed = await ctx.api('/api/notifications?scope=MEMBERS_ONLY', { cookie: studentCookie });
    assert.equal(afterResignFeed.data.notifications.length, 0);

    // Adding second student and then deleting immediately grants then revokes MEMBERS_ONLY visibility
    const addSecond = await ctx.api('/api/members', {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: { groupId: 'music-club', name: 'Listener Two', email: 'second.listener@dau.ac.in', role: 'Bassist' }
    });
    assert.equal(addSecond.status, 201);
    assert.deepEqual(
      (await ctx.api('/api/notifications?scope=MEMBERS_ONLY', { cookie: student2Cookie })).data.notifications.map(n => n.title),
      ['Music Rehearsal Call']
    );

    const delRes = await ctx.api(`/api/members/${addSecond.data.id}`, {
      method: 'DELETE',
      cookie: musicConvenerCookie
    });
    assert.equal(delRes.status, 200);
    assert.equal(
      (await ctx.api('/api/notifications?scope=MEMBERS_ONLY', { cookie: student2Cookie })).data.notifications.length,
      0
    );

    // Editing, optimistic lock check, filtering, expiry, and archiving
    const stalePatch = await ctx.api(`/api/notifications/${musicNotice.id}`, {
      method: 'PATCH',
      cookie: musicConvenerCookie,
      body: { version: 99, title: 'Stale' }
    });
    assert.equal(stalePatch.status, 409);

    const changeGroupPatch = await ctx.api(`/api/notifications/${musicNotice.id}`, {
      method: 'PATCH',
      cookie: musicConvenerCookie,
      body: { version: musicNotice.version, groupId: 'programming-club' }
    });
    assert.equal(changeGroupPatch.status, 422);

    const crossEdit = await ctx.api(`/api/notifications/${musicNotice.id}`, {
      method: 'PATCH',
      cookie: progConvenerCookie,
      body: { version: musicNotice.version, title: 'Hijack' }
    });
    assert.equal(crossEdit.status, 403);

    const searchFeed = await ctx.api('/api/notifications?q=Jam&tag=General+Update&from=2026-12-19&to=2026-12-21', {
      cookie: studentCookie
    });
    assert.deepEqual(searchFeed.data.notifications.map(n => n.title), ['Open Jam Night']);

    // Expired notice is excluded unless includeExpired=true
    const expiredRes = await ctx.api('/api/notifications', {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: {
        groupId: 'music-club',
        title: 'Past Auditions',
        summary: 'Closed yesterday.',
        audienceScope: 'PUBLIC',
        categoryTag: 'Recruitment',
        expiresAt: '2020-01-01T10:00:00+05:30'
      }
    });
    assert.equal(expiredRes.status, 201);

    const activeOnly = await ctx.api('/api/notifications?scope=PUBLIC', { cookie: studentCookie });
    assert.equal(activeOnly.data.notifications.some(n => n.title === 'Past Auditions'), false);

    const withExpired = await ctx.api('/api/notifications?scope=PUBLIC&includeExpired=true', { cookie: studentCookie });
    assert.equal(withExpired.data.notifications.some(n => n.title === 'Past Auditions'), true);

    // Archiving hides from feed even with includeExpired=true
    const archiveRes = await ctx.api(`/api/notifications/${expiredRes.data.notification.id}`, {
      method: 'PATCH',
      cookie: musicConvenerCookie,
      body: { version: expiredRes.data.notification.version, archived: true }
    });
    assert.equal(archiveRes.status, 200);
    const afterArchive = await ctx.api('/api/notifications?scope=PUBLIC&includeExpired=true', { cookie: studentCookie });
    assert.equal(afterArchive.data.notifications.some(n => n.title === 'Past Auditions'), false);
  });

  test('broadcasts revision-only SSE updates without leaking private notices into /api/publication or stream', async () => {
    const controller = new AbortController();
    const sseRes = await fetch(`${ctx.baseUrl}/api/publication/updates`, { signal: controller.signal });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();

    const firstChunk = await reader.read();
    const initialText = decoder.decode(firstChunk.value);
    const initialRev = Number(/data:\s*(\d+)/.exec(initialText)?.[1]);
    assert.ok(Number.isInteger(initialRev));

    const secretTitle = 'Top Secret Member Audition';
    const postRes = await ctx.api('/api/notifications', {
      method: 'POST',
      cookie: musicConvenerCookie,
      body: {
        groupId: 'music-club',
        title: secretTitle,
        summary: 'Private member-only schedule.',
        audienceScope: 'MEMBERS_ONLY',
        categoryTag: 'Recruitment'
      }
    });
    assert.equal(postRes.status, 201);

    const nextChunk = await reader.read();
    const nextText = decoder.decode(nextChunk.value);
    const nextRev = Number(/data:\s*(\d+)/.exec(nextText)?.[1]);
    assert.equal(nextRev, initialRev + 1);
    assert.equal(nextText.includes(secretTitle), false);

    controller.abort();

    const pubRes = await ctx.api('/api/publication');
    assert.equal(pubRes.status, 200);
    assert.equal(JSON.stringify(pubRes.data).includes(secretTitle), false);
  });
});

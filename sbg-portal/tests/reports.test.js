const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

function pastDay(daysAgo) {
  const istNow = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const date = new Date(`${istNow}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}

describe('Post-Event Reports, Exemptions, Archives & Portal Settings', () => {
  let ctx;
  let adminCookie;
  let musicConvenerCookie;
  let progConvenerCookie;
  let studentCookie;

  before(async () => {
    ctx = await startTestServer(18207);
    ctx.cli('user-role', 'reports.admin@dau.ac.in', 'admin');
    ctx.cli('group-role', 'music-club', 'music.rep@dau.ac.in', 'convener');
    ctx.cli('group-role', 'programming-club', 'prog.rep@dau.ac.in', 'convener');

    adminCookie = (await ctx.signInOtp('reports.admin@dau.ac.in')).cookie;
    musicConvenerCookie = (await ctx.signInOtp('music.rep@dau.ac.in')).cookie;
    progConvenerCookie = (await ctx.signInOtp('prog.rep@dau.ac.in')).cookie;
    studentCookie = (await ctx.signInOtp('student.rep@dau.ac.in')).cookie;
  });

  after(async () => {
    await ctx.close();
  });

  test('supports post-event report submission, exemptions, formula-safe CSV export, archiving, and settings', async () => {
    // Admin creates & publishes a completed (past) event for music-club
    const completedDate = pastDay(5);
    const ev1Res = await ctx.api('/api/publishing/events', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        group: 'music-club',
        name: 'Winter Jam Completed',
        description: 'Completed music showcase.',
        category: 'Culture',
        audience: 'Open for all',
        date: completedDate,
        venue: 'Amphitheatre'
      }
    });
    assert.equal(ev1Res.status, 201);
    const ev1Pub = await ctx.api(`/api/publishing/events/${ev1Res.data.id}/review`, {
      method: 'POST',
      cookie: adminCookie,
      body: { action: 'publish', version: ev1Res.data.version }
    });
    assert.equal(ev1Pub.status, 200);
    const ev1 = ev1Pub.data;

    // Second completed event for exemption testing
    const ev2Res = await ctx.api('/api/publishing/events', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        group: 'programming-club',
        name: 'Algo Workshop Completed',
        description: 'Completed coding workshop.',
        category: 'Technology',
        audience: 'Co-curricular',
        date: completedDate,
        venue: 'Seminar Hall'
      }
    });
    const ev2Pub = await ctx.api(`/api/publishing/events/${ev2Res.data.id}/review`, {
      method: 'POST',
      cookie: adminCookie,
      body: { action: 'publish', version: ev2Res.data.version }
    });
    const ev2 = ev2Pub.data;

    // Student cannot access /api/reports
    assert.equal((await ctx.api('/api/reports', { cookie: studentCookie })).status, 403);

    // Music convener sees music-club's completed event as Outstanding
    const musicTracking = await ctx.api('/api/reports', { cookie: musicConvenerCookie });
    assert.equal(musicTracking.status, 200);
    const trackedEv1 = musicTracking.data.events.find(e => e.id === ev1.id);
    assert.equal(trackedEv1.reportStatus, 'Outstanding');
    assert.equal(musicTracking.data.events.some(e => e.id === ev2.id), false);

    // Cross-group report submission is blocked
    assert.equal((await ctx.api(`/api/reports/${ev1.id}`, {
      method: 'PUT',
      cookie: progConvenerCookie,
      body: {
        attendance: 120,
        level: 'Institute',
        summary: 'Unauthorized',
        documentUrl: 'https://example.org/report.pdf',
        photosUrl: 'https://example.org/photos'
      }
    })).status, 403);

    // Music convener submits report (with formula-like summary to test CSV sanitization)
    const reportRes = await ctx.api(`/api/reports/${ev1.id}`, {
      method: 'PUT',
      cookie: musicConvenerCookie,
      body: {
        attendance: 180,
        level: 'Institute',
        summary: '=CMD("calc") Great turnout and performances.',
        documentUrl: 'https://example.org/report.pdf',
        photosUrl: 'https://example.org/photos'
      }
    });
    assert.equal(reportRes.status, 200);
    assert.equal(reportRes.data.report.attendance, 180);

    // Admin exports reports CSV with formula injection neutralized
    assert.equal((await ctx.api('/api/reports/export', { cookie: musicConvenerCookie })).status, 403);
    const exportRes = await ctx.api('/api/reports/export', { cookie: adminCookie });
    assert.equal(exportRes.status, 200);
    assert.match(exportRes.headers.get('content-type'), /text\/csv/);
    assert.ok(exportRes.data.includes("'=CMD("));

    // Admin grants exemption on ev2 -> blocks report submission until restored
    const exemptRes = await ctx.api(`/api/reports/${ev2.id}/exemption`, {
      method: 'POST',
      cookie: adminCookie,
      body: { exempt: true, reason: 'Informal session' }
    });
    assert.equal(exemptRes.status, 200);

    const blockedReport = await ctx.api(`/api/reports/${ev2.id}`, {
      method: 'PUT',
      cookie: progConvenerCookie,
      body: {
        attendance: 40,
        level: 'Institute',
        summary: 'Blocked while exempt',
        documentUrl: 'https://example.org/r.pdf',
        photosUrl: 'https://example.org/p'
      }
    });
    assert.equal(blockedReport.status, 409);

    // Admin archives ev1 -> excluded from /api/publication and cannot be edited until restored
    const archiveRes = await ctx.api(`/api/archives/${ev1.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { archived: true, version: ev1.version }
    });
    assert.equal(archiveRes.status, 200);
    assert.equal(archiveRes.data.event.archived, true);

    const pubAfterArchive = await ctx.api('/api/publication');
    assert.equal(pubAfterArchive.data.events.some(e => e.id === ev1.id), false);

    // Restore ev1 -> returns to /api/publication
    const restoreRes = await ctx.api(`/api/archives/${ev1.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { archived: false, version: archiveRes.data.event.version }
    });
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.data.event.archived, false);
    const pubAfterRestore = await ctx.api('/api/publication');
    assert.equal(pubAfterRestore.data.events.some(e => e.id === ev1.id), true);

    // Portal settings update (admin only)
    const settingsBefore = await ctx.api('/api/settings');
    assert.equal(settingsBefore.status, 200);
    assert.equal((await ctx.api('/api/settings', {
      method: 'PATCH',
      cookie: musicConvenerCookie,
      body: { version: settingsBefore.data.version, constitutionUrl: 'https://example.org/const.pdf' }
    })).status, 403);

    const settingsUpdated = await ctx.api('/api/settings', {
      method: 'PATCH',
      cookie: adminCookie,
      body: {
        version: settingsBefore.data.version,
        constitutionUrl: 'https://example.org/const.pdf',
        linkedinUrl: 'https://linkedin.com/company/sbg-dau'
      }
    });
    assert.equal(settingsUpdated.status, 200);
    assert.equal(settingsUpdated.data.constitutionUrl, 'https://example.org/const.pdf');
  });
});

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const { startTestServer } = require('./helpers');

describe('Institutional Auth, OTP & RBAC', () => {
  let ctx;

  before(async () => {
    ctx = await startTestServer(18201, { ADMIN_EMAILS: 'should.not.promote@dau.ac.in' });
    ctx.cli('user-role', 'platform.admin@dau.ac.in', 'admin');
  });

  after(async () => {
    await ctx.close();
  });

  test('rejects wrong-domain and invalid emails on OTP request', async () => {
    for (const email of ['student@gmail.com', 'student@sub.dau.ac.in', 'not-an-email']) {
      const res = await ctx.api('/api/auth/otp/request', {
        method: 'POST',
        body: { email }
      });
      assert.equal(res.status, 422);
      assert.match(res.data.error, /dau\.ac\.in/);
    }
  });

  test('never returns OTP in responses or logs, rejects wrong/reused/expired codes, and defaults new users to student', async () => {
    const req1 = await ctx.api('/api/auth/otp/request', {
      method: 'POST',
      body: { email: '  Alice@DAU.AC.IN ' }
    });
    assert.equal(req1.status, 202);
    assert.equal(req1.data.devCode, undefined);

    const code1 = ctx.mailer.lastCodeFor('alice@dau.ac.in');
    assert.ok(/^\d{6}$/.test(code1));
    assert.ok(!JSON.stringify(req1.data).includes(code1), 'OTP must never be returned in API response');

    // 5 wrong guesses lock out the challenge
    const wrongCode = code1 === '000000' ? '111111' : '000000';
    for (let attempt = 1; attempt <= 5; attempt++) {
      const fail = await ctx.api('/api/auth/otp/verify', {
        method: 'POST',
        body: { email: 'alice@dau.ac.in', code: wrongCode, challengeId: req1.data.challengeId }
      });
      assert.equal(fail.status, 401);
    }

    const exhausted = await ctx.api('/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'alice@dau.ac.in', code: code1, challengeId: req1.data.challengeId }
    });
    assert.equal(exhausted.status, 401);

    // Expired challenge must be rejected
    const reqExp = await ctx.api('/api/auth/otp/request', { method: 'POST', body: { email: 'expired.user@dau.ac.in' } });
    assert.equal(reqExp.status, 202);
    const expCode = ctx.mailer.lastCodeFor('expired.user@dau.ac.in');
    const db = new DatabaseSync(path.join(ctx.dataDir, 'publishing.sqlite'));
    db.prepare('UPDATE auth_challenges SET expires = expires - 3600 WHERE id = ?').run(reqExp.data.challengeId);
    db.close();
    const expRes = await ctx.api('/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'expired.user@dau.ac.in', code: expCode, challengeId: reqExp.data.challengeId }
    });
    assert.equal(expRes.status, 401);

    // Fresh sign-in succeeds and grants student role by default
    const signed = await ctx.signInOtp('Alice@DAU.AC.IN', { displayName: 'Alice Student', rollNumber: '202401001' });
    assert.equal(signed.user.role, 'student');
    assert.equal(signed.user.email, 'alice@dau.ac.in');
    assert.equal(signed.user.authType, 'institutional');
    assert.deepEqual(signed.user.managedGroups, []);
    assert.deepEqual(signed.user.memberGroups, []);

    // Reusing the already-verified code must fail
    const reuseRes = await ctx.api('/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'alice@dau.ac.in', code: signed.code, challengeId: signed.challengeId }
    });
    assert.equal(reuseRes.status, 401);

    // Verify no OTP code ever leaked to stdout/stderr logs
    const serverLogs = ctx.getLogs();
    for (const entry of ctx.mailer.sent) {
      assert.ok(!serverLogs.includes(entry.code), 'OTP code must never be written to server logs');
    }

    // Signing in alone never promotes to admin even if ADMIN_EMAILS is set in env
    const nonPromoted = await ctx.signInOtp('should.not.promote@dau.ac.in');
    assert.equal(nonPromoted.user.role, 'student');
  });

  test('supports explicit admin provisioning, group_roles convener/deputy resolution, and sign-out', async () => {
    const adminSession = await ctx.signInOtp('platform.admin@dau.ac.in');
    assert.equal(adminSession.user.role, 'admin');

    const assign = await ctx.api('/api/auth/roles', {
      method: 'PUT',
      cookie: adminSession.cookie,
      body: { scope: 'group', groupId: 'music-club', email: 'music.lead@dau.ac.in', role: 'convener' }
    });
    assert.equal(assign.status, 200);

    const assignDeputy = await ctx.api('/api/auth/roles', {
      method: 'PUT',
      cookie: adminSession.cookie,
      body: { scope: 'group', groupId: 'chess-club', email: 'music.lead@dau.ac.in', role: 'deputy_convener' }
    });
    assert.equal(assignDeputy.status, 200);

    const leadSession = await ctx.signInOtp('music.lead@dau.ac.in');
    assert.equal(leadSession.user.role, 'club');
    assert.deepEqual(leadSession.user.managedGroups, ['chess-club', 'music-club']);

    const me = await ctx.api('/api/auth/me', { cookie: leadSession.cookie });
    assert.equal(me.status, 200);
    assert.equal(me.data.authType, 'institutional');
    assert.deepEqual(me.data.managedGroups, ['chess-club', 'music-club']);

    const signOutRes = await ctx.api('/api/auth/sign-out', { method: 'POST', cookie: leadSession.cookie, body: {} });
    assert.equal(signOutRes.status, 200);
    assert.equal((await ctx.api('/api/auth/me', { cookie: leadSession.cookie })).status, 401);
  });

  test('returns 501 for unconfigured OIDC SSO login and exposes auth config + doctor check', async () => {
    const res = await ctx.api('/api/auth/sso/login');
    assert.equal(res.status, 501);

    const cfg = await ctx.api('/api/auth/config');
    assert.equal(cfg.status, 200);
    assert.equal(cfg.data.emailDomain, 'dau.ac.in');
    assert.equal(cfg.data.otpConfigured, true);
    assert.equal(cfg.data.ssoConfigured, false);

    const doctor = JSON.parse(ctx.cli('doctor'));
    assert.equal(doctor.foreignKeyIssues, 0);
    assert.equal(doctor.counts.groups, 30);
    assert.equal(doctor.otpConfigured, true);
  });

  test('supports startup BOOTSTRAP_* provisioning for shell-less hosts without promoting random sign-ins', async () => {
    const bootCtx = await startTestServer(18209, {
      BOOTSTRAP_ADMIN_EMAILS: 'boot.admin@dau.ac.in',
      BOOTSTRAP_GROUP_ROLES: 'music-club:boot.lead@dau.ac.in:convener',
      BOOTSTRAP_ADMIN_CODE: 'boot-admin-secret-123'
    });
    try {
      const admin = await bootCtx.signInOtp('boot.admin@dau.ac.in');
      assert.equal(admin.user.role, 'admin');

      const lead = await bootCtx.signInOtp('boot.lead@dau.ac.in');
      assert.equal(lead.user.role, 'club');
      assert.deepEqual(lead.user.managedGroups, ['music-club']);

      const regular = await bootCtx.signInOtp('normal.student@dau.ac.in');
      assert.equal(regular.user.role, 'student');

      const codeSignIn = await bootCtx.api('/api/publishing/sign-in', {
        method: 'POST',
        body: { account: 'admin', code: 'boot-admin-secret-123' }
      });
      assert.equal(codeSignIn.status, 200);
    } finally {
      await bootCtx.close();
    }
  });
});

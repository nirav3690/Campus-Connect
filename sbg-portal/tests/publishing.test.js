const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

describe('Public Programme, Static Security & Publishing', () => {
  let ctx;

  before(async () => {
    ctx = await startTestServer(18203);
  });

  after(async () => {
    await ctx.close();
  });

  test('serves public frontend files and blocks internal server files', async () => {
    const htmlRes = await ctx.api('/');
    assert.equal(htmlRes.status, 200);
    assert.ok(htmlRes.data.includes('SBG — DAU'));

    assert.equal((await ctx.api('/frontend/core.js')).status, 200);
    assert.equal((await ctx.api('/server.cjs')).status, 404);
    assert.equal((await ctx.api('/server/schema.sql')).status, 404);
    assert.equal((await ctx.api('/package.json')).status, 404);
  });

  test('exposes healthcheck and initial DAU publication snapshot', async () => {
    const health = await ctx.api('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);

    const pub = await ctx.api('/api/publication');
    assert.equal(pub.status, 200);
    assert.equal(pub.data.groups.length, 30);
    assert.ok(pub.data.groups.some(g => g.id === 'dau-theatres-group' && g.email.endsWith('@dau.ac.in')));
  });

  test('supports CLI account sign-in and institutional club publishing isolation', async () => {
    const cliOut = ctx.cli('account', 'admin');
    const code = cliOut.match(/Access code:\s*(\S+)/)[1];

    const signIn = await ctx.api('/api/publishing/sign-in', {
      method: 'POST',
      body: { account: 'admin', code }
    });
    assert.equal(signIn.status, 200);

    // Assign institutional music-club convener via CLI
    ctx.cli('group-role', 'music-club', 'music.cli@dau.ac.in', 'convener');
    const club = await ctx.signInOtp('music.cli@dau.ac.in');

    // Club can edit its own profile
    const ws = await ctx.api('/api/publishing/workspace', { cookie: club.cookie });
    assert.equal(ws.status, 200);
    const musicGroup = ws.data.groups[0];

    const patchOwn = await ctx.api('/api/publishing/groups/music-club', {
      method: 'PATCH',
      cookie: club.cookie,
      body: {
        version: musicGroup.version,
        description: musicGroup.description,
        convenor: 'Updated Convenor'
      }
    });
    assert.equal(patchOwn.status, 200);
    assert.equal(patchOwn.data.convenor, 'Updated Convenor');

    // Club cannot edit another group's profile
    const patchOther = await ctx.api('/api/publishing/groups/programming-club', {
      method: 'PATCH',
      cookie: club.cookie,
      body: { version: 1, description: 'Hijack attempt' }
    });
    assert.equal(patchOther.status, 403);
  });
});


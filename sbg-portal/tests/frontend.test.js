const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

describe('Frontend Modules & Standalone Preview Compatibility', () => {
  test('loads all scripts from index.html in order and renders public & preview routes', () => {
    const portalDir = path.resolve(__dirname, '..');
    const html = fs.readFileSync(path.join(portalDir, 'index.html'), 'utf8');
    const srcs = [...html.matchAll(/src="([^"]+)"/g)].map(m => m[1]);
    assert.equal(srcs.length, 15);

    const fakeNode = () => ({
      innerHTML: '',
      textContent: '',
      hidden: false,
      disabled: false,
      classList: { toggle: () => {}, contains: () => false },
      setAttribute: () => {},
      addEventListener: () => {},
      querySelector: () => fakeNode(),
      querySelectorAll: () => [],
      contains: () => false
    });

    const appEl = fakeNode();
    const nodesById = new Map([['app', appEl]]);
    const doc = {
      title: '',
      body: { classList: { toggle: () => {} } },
      getElementById: id => {
        if (!nodesById.has(id)) nodesById.set(id, fakeNode());
        return nodesById.get(id);
      },
      querySelector: () => fakeNode(),
      querySelectorAll: () => [],
      addEventListener: () => {}
    };

    const sessionStore = new Map();
    const localStore = new Map();

    const ctx = {
      window: { addEventListener: () => {}, scrollTo: () => {}, setTimeout, scrollY: 0 },
      document: doc,
      location: { hash: '#/', protocol: 'file:' },
      localStorage: {
        getItem: k => localStore.get(k) ?? null,
        setItem: (k, v) => localStore.set(k, v)
      },
      sessionStorage: {
        getItem: k => sessionStore.get(k) ?? null,
        setItem: (k, v) => sessionStore.set(k, v)
      },
      scrollTo: () => {},
      scrollY: 0,
      Intl,
      URL,
      URLSearchParams,
      Date,
      Map,
      Set,
      FormData: class { get() { return ''; } getAll() { return []; } },
      Event: class {},
      EventSource: class { addEventListener() {} },
      Blob: class {},
      IntersectionObserver: class { observe() {} disconnect() {} unobserve() {} },
      fetch: async () => ({ ok: false, headers: { get: () => '' } }),
      setInterval,
      clearInterval,
      setTimeout,
      clearTimeout
    };

    vm.createContext(ctx);
    for (const src of srcs) {
      vm.runInContext(fs.readFileSync(path.join(portalDir, src), 'utf8'), ctx, { filename: src });
    }

    for (const hash of ['#/', '#/events', '#/clubs', '#/committees', '#/about', '#/venues', '#/calendar', '#/archive', '#/login', '#/policy']) {
      ctx.location.hash = hash;
      ctx.route();
      assert.ok(appEl.innerHTML.length > 50, `Expected rendered HTML for ${hash}`);
    }

    // Standalone preview workspace and demo roster still work over file://
    ctx.setDemoRole('club');
    for (const hash of ['#/workspace', '#/members', '#/booking', '#/my-bookings', '#/reports', '#/archives']) {
      ctx.location.hash = hash;
      ctx.route();
      assert.ok(appEl.innerHTML.length > 50, `Expected club preview HTML for ${hash}`);
    }
    assert.ok(appEl.innerHTML.includes('Event records'));

    ctx.setDemoRole('admin');
    for (const hash of ['#/workspace', '#/admin/requests', '#/admin/venues', '#/admin/event-reports', '#/admin/settings']) {
      ctx.location.hash = hash;
      ctx.route();
      assert.ok(appEl.innerHTML.length > 50, `Expected admin preview HTML for ${hash}`);
    }

    // Live shared-mode views render cleanly with shared API data
    ctx.setDemoRole('');
    const sharedSample = {
      live: true,
      admin: true,
      me: { id: 'admin@dau.ac.in', email: 'admin@dau.ac.in', role: 'admin', managedGroups: ['music-club'], memberGroups: [] },
      groups: [{ id: 'music-club', name: 'Music Club', type: 'Club', category: 'Arts', description: 'Music', isActive: true }],
      venues: [{ id: 'auditorium', name: 'Auditorium', category: 'Performance', capacity: 300, location: 'DAU', approval: 'Manual', active: true, version: 1 }],
      bookings: [],
      events: [{ id: 'ev-1', group: 'music-club', name: 'Past Event', date: '2025-01-10', through: '2025-01-10', status: 'Published', archived: false, version: 1 }],
      managed: [{ id: 'music-club', name: 'Music Club', isActive: true }],
      archived: [],
      reports: [],
      exemptions: [],
      settings: { version: 1, constitution: 'https://example.org/c.pdf', linkedin: '', reportTemplate: '', awardsTemplate: '' }
    };
    ctx.sharedDashboard(sharedSample);
    assert.ok(appEl.innerHTML.includes('Shared rosters'));
    ctx.reportPage(new URLSearchParams(), true, sharedSample);
    assert.ok(appEl.innerHTML.includes('Report tracking'));
    assert.ok(nodesById.get('reportRows').innerHTML.includes('Past Event'));
    ctx.entityAdminPage('venues', new URLSearchParams(), sharedSample);
    assert.ok(appEl.innerHTML.includes('Manage venues'));
    assert.ok(nodesById.get('entityRows').innerHTML.includes('Auditorium'));
    ctx.workspaceArchivePage(sharedSample);
    assert.ok(appEl.innerHTML.includes('Event records'));
    assert.ok(nodesById.get('workspaceArchives').innerHTML.includes('Past Event'));
    ctx.workspaceSettingsPage(sharedSample);
    assert.ok(appEl.innerHTML.includes('Portal settings'));
  });
});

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
    const doc = {
      title: '',
      body: { classList: { toggle: () => {} } },
      getElementById: id => (id === 'app' ? appEl : fakeNode()),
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
    ctx.location.hash = '#/workspace';
    ctx.route();
    assert.ok(appEl.innerHTML.includes('Club workspace'));

    ctx.location.hash = '#/members';
    ctx.route();
    assert.ok(appEl.innerHTML.includes('Demo Convenor'));
  });
});

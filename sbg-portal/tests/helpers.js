const { execFileSync, spawn } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const path = require('node:path');

const portalDir = path.resolve(__dirname, '..');

async function startFakeMailer() {
  const sent = [];
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/send') {
      res.writeHead(404);
      return res.end();
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    sent.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}/send`,
    sent,
    lastCodeFor(email) {
      const target = email.trim().toLowerCase();
      return [...sent].reverse().find(item => item.email === target)?.code || '';
    },
    async close() {
      await new Promise(resolve => server.close(resolve));
    }
  };
}

async function startTestServer(port, extraEnv = {}, existingDataDir = null) {
  const ownsDataDir = !existingDataDir;
  const dataDir = existingDataDir || mkdtempSync(path.join(tmpdir(), 'sbg-test-'));
  const mailer = await startFakeMailer();
  const logs = [];

  const env = {
    ...process.env,
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: String(port),
    DATA_DIR: dataDir,
    OTP_DELIVERY: 'webhook',
    EMAIL_WEBHOOK_URL: mailer.url,
    ...extraEnv
  };
  const baseUrl = `http://127.0.0.1:${port}`;
  const server = spawn('node', ['server.cjs'], { cwd: portalDir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', chunk => logs.push(chunk.toString('utf8')));
  server.stderr.on('data', chunk => logs.push(chunk.toString('utf8')));

  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 80));
  }
  if (!ready) {
    server.kill();
    await mailer.close();
    if (ownsDataDir) rmSync(dataDir, { recursive: true, force: true });
    throw new Error(`Test server on port ${port} failed to start:\n${logs.join('')}`);
  }

  function cli(...args) {
    return execFileSync('node', ['server.cjs', ...args], { cwd: portalDir, env, encoding: 'utf8' });
  }

  async function api(pathname, { method = 'GET', body, cookie, headers = {} } = {}) {
    const reqHeaders = { ...headers };
    if (cookie) reqHeaders.Cookie = cookie;
    if (method !== 'GET' && method !== 'HEAD') reqHeaders.Origin = baseUrl;
    if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${pathname}`, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: 'manual'
    });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    const nextCookie = setCookies.length ? setCookies.map(c => c.split(';')[0]).join('; ') : '';
    return { status: res.status, headers: res.headers, data, cookie: nextCookie };
  }

  async function signInOtp(email, extra = {}) {
    const reqRes = await api('/api/auth/otp/request', { method: 'POST', body: { email } });
    if (reqRes.status !== 202) throw new Error(`OTP request failed: ${reqRes.status} ${JSON.stringify(reqRes.data)}`);
    const code = mailer.lastCodeFor(email);
    if (!code) throw new Error(`Fake mailer did not receive OTP for ${email}`);
    const verifyRes = await api('/api/auth/otp/verify', {
      method: 'POST',
      body: { email, code, challengeId: reqRes.data.challengeId, ...extra }
    });
    if (verifyRes.status !== 200) throw new Error(`OTP verify failed: ${verifyRes.status} ${JSON.stringify(verifyRes.data)}`);
    return { cookie: verifyRes.cookie, user: verifyRes.data, code, challengeId: reqRes.data.challengeId };
  }

  async function close() {
    await new Promise(resolve => {
      if (server.exitCode !== null) return resolve();
      server.once('close', resolve);
      server.kill();
    });
    await mailer.close();
    if (ownsDataDir) rmSync(dataDir, { recursive: true, force: true });
  }

  return {
    baseUrl,
    dataDir,
    mailer,
    getLogs: () => logs.join(''),
    cli,
    api,
    signInOtp,
    close
  };
}

module.exports = { startTestServer };

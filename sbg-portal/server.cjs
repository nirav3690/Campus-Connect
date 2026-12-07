const { createServer } = require('node:http');
const config = require('./server/config');
const { campusGroups } = require('./data/directory.js');
const { db, cleanupExpired, closeDb } = require('./server/db');
const { accountCommand, assignGlobalRole, assignGroupRole, applyBootstrapEnv } = require('./server/auth');
const { closeSseListeners } = require('./server/sse');
const { RequestError, sendJSON, resolveOrigin, serveStaticFile } = require('./server/http');
const { handlePublicRoutes } = require('./server/routes/public');
const { handleAuthRoutes } = require('./server/routes/auth');
const { handlePublishingRoutes } = require('./server/routes/publishing');
const { handleMemberRoutes } = require('./server/routes/members');
const { handleNotificationRoutes } = require('./server/routes/notifications');
const { handleBookingRoutes } = require('./server/routes/bookings');
const { handleReportRoutes } = require('./server/routes/reports');

const apiRouters = [
  handlePublicRoutes,
  handleAuthRoutes,
  handlePublishingRoutes,
  handleMemberRoutes,
  handleNotificationRoutes,
  handleBookingRoutes,
  handleReportRoutes
];

async function routeApi(req, res, pathname, origin, searchParams) {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== origin) {
    throw new RequestError(403, 'Open the publishing tools from this site.');
  }
  for (const handle of apiRouters) {
    if (await handle(req, res, pathname, origin, searchParams)) return;
  }
  throw new RequestError(404, 'This endpoint is unavailable.');
}

const command = process.argv[2];
if (command === 'account') {
  accountCommand(process.argv[3], process.argv[4]);
  closeDb();
} else if (command === 'user-role') {
  const updated = assignGlobalRole(process.argv[3], process.argv[4]);
  console.log(`Updated user: ${updated.email} -> ${updated.global_role}`);
  closeDb();
} else if (command === 'group-role') {
  const roles = assignGroupRole(process.argv[3], process.argv[4], process.argv[5], 'cli');
  console.log(`Updated roles for ${process.argv[3]}:`, roles);
  closeDb();
} else if (command === 'groups') {
  campusGroups.forEach(group => console.log(`${group.id}\t${group.name}`));
  closeDb();
} else if (command === 'doctor') {
  const fkIssues = db.prepare('PRAGMA foreign_key_check').all();
  const counts = {
    groups: db.prepare('SELECT COUNT(*) AS c FROM groups').get().c,
    events: db.prepare('SELECT COUNT(*) AS c FROM events').get().c,
    venues: db.prepare('SELECT COUNT(*) AS c FROM venues').get().c,
    admins: db.prepare("SELECT COUNT(*) AS c FROM users WHERE global_role = 'admin'").get().c,
    groupRoles: db.prepare('SELECT COUNT(*) AS c FROM group_roles').get().c,
    accessCodeAccounts: db.prepare('SELECT COUNT(*) AS c FROM accounts').get().c
  };
  const report = {
    nodeVersion: process.version,
    nodeEnv: config.nodeEnv,
    host: config.host,
    port: config.port,
    dataDir: config.dataDir,
    publicOrigin: config.publicOrigin || null,
    allowedHosts: [...config.allowedHosts],
    trustProxy: config.trustProxy,
    institutionEmailDomain: config.emailDomain,
    otpDelivery: config.otpDelivery,
    otpConfigured: config.otpConfigured,
    ssoConfigured: config.oidc.configured,
    foreignKeyIssues: fkIssues.length,
    counts
  };
  console.log(JSON.stringify(report, null, 2));
  closeDb();
  if (fkIssues.length > 0) process.exit(1);
} else if (command) {
  closeDb();
  throw new Error('Use “node server.cjs”, “node server.cjs groups”, “node server.cjs account”, “node server.cjs user-role”, “node server.cjs group-role”, or “node server.cjs doctor”.');
} else {
  cleanupExpired();
  applyBootstrapEnv();
  const cleanupTimer = setInterval(() => cleanupExpired(), 60 * 60 * 1000);
  cleanupTimer.unref?.();

  const server = createServer({ requestTimeout: 20000 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    try {
      if (!config.allowedHosts.has('*') && !config.allowedHosts.has(req.headers.host)) {
        throw new RequestError(421, 'Use an allowed SBG host address.');
      }
      const origin = resolveOrigin(req);
      const url = new URL(req.url, origin);
      if (url.origin !== origin) throw new RequestError(400, 'Invalid request target.');
      if (url.pathname.startsWith('/api/')) await routeApi(req, res, url.pathname, origin, url.searchParams);
      else await serveStaticFile(req, res, decodeURIComponent(url.pathname));
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (!(error instanceof RequestError)) console.error(error);
      sendJSON(res, error.status || 500, {
        error: error.status ? error.message : 'The publishing service could not complete this request.'
      });
    }
  });

  let shuttingDown = false;
  function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(cleanupTimer);
    closeSseListeners();
    server.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(0);
    }, 3000).unref?.();
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.listen(config.port, config.host, () => {
    console.log(`SBG is running at http://${config.host}:${config.port}/`);
  });
}

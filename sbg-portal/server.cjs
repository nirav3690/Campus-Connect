const { createServer } = require('node:http');
const config = require('./server/config');
const { campusGroups } = require('./data/directory.js');
const { accountCommand } = require('./server/auth');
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

async function routeApi(req, res, pathname, origin) {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== origin) {
    throw new RequestError(403, 'Open the publishing tools from this site.');
  }
  for (const handle of apiRouters) {
    if (await handle(req, res, pathname, origin)) return;
  }
  throw new RequestError(404, 'This endpoint is unavailable.');
}

const command = process.argv[2];
if (command === 'account') {
  accountCommand(process.argv[3], process.argv[4]);
} else if (command === 'groups') {
  campusGroups.forEach(group => console.log(`${group.id}\t${group.name}`));
} else if (command) {
  throw new Error('Use “node server.cjs”, “node server.cjs groups” or “node server.cjs account”.');
} else {
  const server = createServer({ requestTimeout: 20000 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    try {
      if (!config.allowedHosts.has('*') && !config.allowedHosts.has(req.headers.host)) {
        throw new RequestError(421, 'Use the local SBG address.');
      }
      const origin = resolveOrigin(req);
      const url = new URL(req.url, origin);
      if (url.origin !== origin) throw new RequestError(400, 'Invalid request target.');
      if (url.pathname.startsWith('/api/')) await routeApi(req, res, url.pathname, origin);
      else await serveStaticFile(req, res, decodeURIComponent(url.pathname));
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (!(error instanceof RequestError)) console.error(error);
      sendJSON(res, error.status || 500, {
        error: error.status ? error.message : 'The publishing service could not complete this request.'
      });
    }
  });

  server.listen(config.port, config.host, () => {
    console.log(`SBG is running at http://${config.host}:${config.port}/`);
  });
}

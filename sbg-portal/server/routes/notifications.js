const { RequestError } = require('../http');
const { requireAuth } = require('../auth');

// TODO (Akshay): Implement Student Notification Feed & Members-Only endpoints:
// - GET   /api/notifications                (PUBLIC + joined MEMBERS_ONLY feed for signed-in student)
// - POST  /api/notifications                (Convener/Deputy/Admin creates notification)
// - PATCH /api/notifications/:id            (Edit or archive/expire notification)
// Enforce Invariant #5: never return MEMBERS_ONLY payloads unless user is Active in group's members table.
function handleNotificationRoutes(req, _res, pathname) {
  if (!pathname.startsWith('/api/notifications')) return false;
  requireAuth(req);
  throw new RequestError(501, 'Notifications endpoint is scaffolded — see API_CONTRACT.md.');
}

module.exports = { handleNotificationRoutes };


const { RequestError } = require('../http');
const { requirePublishingAccess } = require('../auth');

// TODO (Nirav): Implement authoritative club member roster endpoints:
// - GET    /api/members?group=<id>
// - POST   /api/members
// - POST   /api/members/import        (CSV batch roster enrollment)
// - PATCH  /api/members/:id           (edit details or mark resigned)
// - DELETE /api/members/:id
// - GET    /api/members/export?group=<id>
// Enforce INSTITUTION_EMAIL_DOMAIN validation and Convener/Deputy/Admin-only governance.
function handleMemberRoutes(req, _res, pathname) {
  if (!pathname.startsWith('/api/members')) return false;
  requirePublishingAccess(req);
  throw new RequestError(501, 'Member roster endpoint is scaffolded — see API_CONTRACT.md.');
}

module.exports = { handleMemberRoutes };


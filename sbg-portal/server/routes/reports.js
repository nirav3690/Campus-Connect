const { RequestError } = require('../http');
const { requireAuth } = require('../auth');

// TODO (Akshay): Implement Event Reports, Exemptions, Archives & Portal Settings endpoints:
// - GET   /api/reports                      (Outstanding / Submitted / Exempt tracking)
// - PUT   /api/reports/:eventId             (Submit or edit post-event report)
// - POST  /api/reports/:eventId/exemption   (Admin toggles reporting exemption)
// - GET   /api/reports/export               (Admin CSV export)
// - PATCH /api/archives/:eventId            (Admin toggle completed event archive flag)
// - GET   /api/settings                     (Public/workspace links)
// - PATCH /api/settings                     (Admin update portal links)
function handleReportRoutes(req, _res, pathname) {
  if (!pathname.startsWith('/api/reports') && !pathname.startsWith('/api/archives') && !pathname.startsWith('/api/settings')) {
    return false;
  }
  if (req.method !== 'GET' || pathname !== '/api/settings') requireAuth(req);
  throw new RequestError(501, 'Reports, archives & settings endpoint is scaffolded — see API_CONTRACT.md.');
}

module.exports = { handleReportRoutes };


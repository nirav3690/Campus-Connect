const { RequestError } = require('../http');
const { requireAuth } = require('../auth');

// TODO (Akshay): Implement Shared Venue & Booking endpoints:
// - GET   /api/venues
// - POST  /api/venues                       (Admin only)
// - PATCH /api/venues/:id                   (Admin only)
// - GET   /api/bookings                     (Master schedule / own group bookings / admin queue)
// - POST  /api/bookings                     (Notice window, capacity, overlap check + auto/manual approval)
// - PATCH /api/bookings/:id                 (Edit pending booking)
// - POST  /api/bookings/:id/review          (Admin approve subset/all, reject, or cancel)
function handleBookingRoutes(req, _res, pathname) {
  if (!pathname.startsWith('/api/venues') && !pathname.startsWith('/api/bookings')) return false;
  if (req.method !== 'GET' || pathname.startsWith('/api/bookings')) requireAuth(req);
  throw new RequestError(501, 'Venues & bookings endpoint is scaffolded — see API_CONTRACT.md.');
}

module.exports = { handleBookingRoutes };


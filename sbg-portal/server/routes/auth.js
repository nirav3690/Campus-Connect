const { db } = require('../db');
const { RequestError, sendJSON } = require('../http');
const { accountFrom, signOut } = require('../auth');

function handleAuthRoutes(req, res, pathname, origin) {
  if (!pathname.startsWith('/api/auth')) return false;

  if (req.method === 'GET' && pathname === '/api/auth/me') {
    const account = accountFrom(req);
    if (!account) throw new RequestError(401, 'Not signed in.');
    const memberGroups = account.email
      ? db.prepare("SELECT group_id FROM members WHERE student_email = ? AND status = 'Active'").all(account.email).map(r => r.group_id)
      : [];
    sendJSON(res, 200, {
      id: account.id,
      email: account.email,
      displayName: account.displayName || null,
      role: account.role,
      group: account.group_id,
      managedGroups: account.managedGroups,
      memberGroups,
      authType: account.authType
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/sign-out') {
    signOut(req, res, origin);
    return true;
  }

  // TODO (Nirav): Implement institutional @dau.ac.in OAuth/SSO or email OTP verification
  // using users, group_roles, auth_challenges, and sessions tables (see API_CONTRACT.md).
  if (
    (req.method === 'POST' && (pathname === '/api/auth/otp/request' || pathname === '/api/auth/otp/verify')) ||
    (req.method === 'GET' && (pathname === '/api/auth/sso/login' || pathname === '/api/auth/sso/callback'))
  ) {
    throw new RequestError(501, 'Institutional sign-in endpoint is scaffolded — see API_CONTRACT.md.');
  }

  return false;
}

module.exports = { handleAuthRoutes };


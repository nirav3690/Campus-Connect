const path = require('node:path');

const root = path.resolve(__dirname, '..');
const port = Number(process.env.PORT || process.env.SBG_PORT || 8137);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error('PORT / SBG_PORT must be an integer between 1024 and 65535.');
}

const nodeEnv = process.env.NODE_ENV || 'development';
const host = process.env.HOST || '127.0.0.1';
const dataDir = path.resolve(process.env.DATA_DIR || process.env.SBG_DATA_DIR || path.join(root, '.sbg-local'));
const rawOrigin = process.env.PUBLIC_ORIGIN
  || process.env.RENDER_EXTERNAL_URL
  || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : '')
  || (process.env.FLY_APP_NAME ? `https://${process.env.FLY_APP_NAME}.fly.dev` : '');
const publicOrigin = rawOrigin ? new URL(rawOrigin).origin : '';

const allowedHosts = new Set(
  process.env.ALLOWED_HOSTS
    ? process.env.ALLOWED_HOSTS.split(',').map(item => item.trim()).filter(Boolean)
    : [`127.0.0.1:${port}`, `localhost:${port}`]
);
if (!process.env.ALLOWED_HOSTS) {
  if (publicOrigin) allowedHosts.add(new URL(publicOrigin).host);
  if (process.env.RENDER_EXTERNAL_HOSTNAME) allowedHosts.add(process.env.RENDER_EXTERNAL_HOSTNAME.trim());
  if (process.env.RAILWAY_PUBLIC_DOMAIN) allowedHosts.add(process.env.RAILWAY_PUBLIC_DOMAIN.trim());
  if (process.env.FLY_APP_NAME) allowedHosts.add(`${process.env.FLY_APP_NAME.trim()}.fly.dev`);
}

const emailDomain = (process.env.INSTITUTION_EMAIL_DOMAIN || 'dau.ac.in').toLowerCase().replace(/^@/, '');
const bootstrapAdminEmails = (process.env.BOOTSTRAP_ADMIN_EMAILS || '')
  .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const bootstrapGroupRoles = (process.env.BOOTSTRAP_GROUP_ROLES || '')
  .split(',').map(s => s.trim()).filter(Boolean)
  .map(entry => {
    const [groupId = '', email = '', role = 'convener'] = entry.split(':').map(p => p.trim());
    return { groupId, email: email.toLowerCase(), role };
  });
const bootstrapAdminCode = (process.env.BOOTSTRAP_ADMIN_CODE || '').trim();

const oidc = {
  clientId: process.env.OIDC_CLIENT_ID || '',
  clientSecret: process.env.OIDC_CLIENT_SECRET || '',
  authUrl: process.env.OIDC_AUTH_URL || '',
  tokenUrl: process.env.OIDC_TOKEN_URL || '',
  userinfoUrl: process.env.OIDC_USERINFO_URL || '',
  redirectUri: process.env.OIDC_REDIRECT_URI || (publicOrigin ? `${publicOrigin}/api/auth/sso/callback` : ''),
  scope: process.env.OIDC_SCOPE || 'openid email profile'
};
oidc.configured = Boolean(oidc.clientId && oidc.clientSecret && oidc.authUrl && oidc.tokenUrl && oidc.userinfoUrl);

module.exports = {
  root,
  assetsRoot: path.join(root, 'assets'),
  nodeEnv,
  port,
  host,
  dataDir,
  dbPath: path.join(dataDir, 'publishing.sqlite'),
  publicOrigin,
  allowedHosts,
  trustProxy: process.env.TRUST_PROXY === '1',
  institutionName: process.env.INSTITUTION_NAME || 'Dhirubhai Ambani University',
  emailDomain,
  bootstrapAdminEmails,
  bootstrapGroupRoles,
  bootstrapAdminCode,
  otpTtlSeconds: Number(process.env.OTP_TTL_SECONDS || 600),
  otpDelivery: process.env.OTP_DELIVERY || (process.env.RESEND_API_KEY ? 'resend' : process.env.EMAIL_WEBHOOK_URL ? 'webhook' : 'none'),
  resendApiKey: process.env.RESEND_API_KEY || '',
  emailFrom: process.env.EMAIL_FROM || `SBG Portal <noreply@${emailDomain}>`,
  emailWebhookUrl: process.env.EMAIL_WEBHOOK_URL || '',
  emailWebhookSecret: process.env.EMAIL_WEBHOOK_SECRET || '',
  get otpConfigured() {
    return (this.otpDelivery === 'resend' && Boolean(this.resendApiKey)) ||
      (this.otpDelivery === 'webhook' && Boolean(this.emailWebhookUrl));
  },
  oidc,
  sessionSeconds: 8 * 60 * 60,
  sessionCookie: 'sbg_publishing',
  legacySessionCookie: 'cc_session',
  ssoStateCookie: 'sbg_sso_state',
  audiences: ['Open for all', 'Co-curricular', 'Club only'],
  categories: ['Arts', 'Community', 'Conference', 'Culture', 'Professional', 'Sports', 'Technology', 'Workshop', 'Other'],
  notificationScopes: ['PUBLIC', 'MEMBERS_ONLY'],
  notificationTags: ['Recruitment', 'Workshop', 'Meeting', 'Competition', 'General Update'],
  bookingWindows: { 'Closed club': 1, 'Co-curricular': 14, 'Open for all': 20 },
  reportLevels: ['Institute', 'Inter-college', 'Regional', 'National', 'International'],
  staticFiles: new Set([
    'index.html',
    'styles.css',
    'campus.css',
    'data/directory.js',
    'data/content.js',
    'frontend/core.js',
    'frontend/workspace-state.js',
    'frontend/publication.js',
    'frontend/public-directory.js',
    'frontend/public-events.js',
    'frontend/workspace-auth.js',
    'frontend/workspace-bookings.js',
    'frontend/workspace-reports.js',
    'frontend/workspace-members.js',
    'frontend/workspace-admin.js',
    'frontend/shared.js',
    'frontend/notifications.js',
    'frontend/router.js'
  ]),
  mimeTypes: {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.png': 'image/png',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml'
  }
};

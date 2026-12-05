PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

-- Tracks live publication revision for SSE clients
CREATE TABLE IF NOT EXISTS publication (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 1
);

-- Club and Committee tenants (UBIQUITOUS_LANGUAGE.md: Club Tenant)
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Campus events (public programme + internal club-only events)
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  group_id TEXT REFERENCES groups(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Pending', 'Published', 'Rejected', 'Unpublished')),
  feature_order INTEGER,
  note TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Institutional user accounts (Nirav: University Sign-In)
CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY,              -- e.g., student@dau.ac.in
  display_name TEXT NOT NULL DEFAULT '',
  roll_number TEXT NOT NULL DEFAULT '',
  global_role TEXT NOT NULL DEFAULT 'student' CHECK (global_role IN ('student', 'admin')),
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Tenant leadership mapping for multi-club conveners & deputy conveners
CREATE TABLE IF NOT EXISTS group_roles (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  email TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('convener', 'deputy_convener')),
  assigned_by TEXT NOT NULL DEFAULT 'system',
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (group_id, email)
);

-- Local CLI access-code accounts (dev / bootstrap fallback)
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('admin', 'club')),
  group_id TEXT REFERENCES groups(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL
);

-- Unified HTTP-only sessions (supports institutional SSO users or local CLI accounts)
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
  user_email TEXT REFERENCES users(email) ON DELETE CASCADE,
  expires INTEGER NOT NULL,
  CHECK (account_id IS NOT NULL OR user_email IS NOT NULL)
);

-- Email OTP / magic-link challenges for institutional verification
CREATE TABLE IF NOT EXISTS auth_challenges (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires INTEGER NOT NULL,
  consumed INTEGER NOT NULL DEFAULT 0 CHECK (consumed IN (0, 1))
);

-- Authoritative club member rosters (Nirav: Members API, joined by Akshay: Feed API)
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  student_email TEXT NOT NULL,
  name TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT 'Member',
  roll_number TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Resigned')),
  joined_on TEXT NOT NULL,
  left_on TEXT NOT NULL DEFAULT '',
  leave_reason TEXT NOT NULL DEFAULT '',
  added_by TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (group_id, student_email)
);

-- Student notification feed items (Akshay: Public & Members-Only Feed)
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  body_markdown TEXT NOT NULL DEFAULT '',
  audience_scope TEXT NOT NULL CHECK (audience_scope IN ('PUBLIC', 'MEMBERS_ONLY')),
  category_tag TEXT NOT NULL CHECK (category_tag IN ('Recruitment', 'Workshop', 'Meeting', 'Competition', 'General Update')),
  external_link_url TEXT NOT NULL DEFAULT '',
  venue TEXT NOT NULL DEFAULT '',
  event_date TEXT NOT NULL DEFAULT '',
  author_email TEXT NOT NULL,
  published_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Campus bookable venues (Akshay: Venue & Booking storage)
CREATE TABLE IF NOT EXISTS venues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 0 CHECK (capacity >= 0),
  location TEXT NOT NULL,
  approval_mode TEXT NOT NULL DEFAULT 'Manual' CHECK (approval_mode IN ('Manual', 'Automatic')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Venue booking requests & approved reservations
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  audience TEXT NOT NULL CHECK (audience IN ('Open for all', 'Co-curricular', 'Closed club')),
  mode TEXT NOT NULL DEFAULT 'daily' CHECK (mode IN ('daily', 'continuous')),
  date TEXT NOT NULL,
  through TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  attendees INTEGER NOT NULL CHECK (attendees >= 1),
  permission_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),
  review_note TEXT NOT NULL DEFAULT '',
  requested_venues_json TEXT NOT NULL DEFAULT '[]',
  submitted_by TEXT NOT NULL,
  reviewed_by TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Many-to-many assignment of venues to a booking
CREATE TABLE IF NOT EXISTS booking_venues (
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  venue_id TEXT NOT NULL REFERENCES venues(id) ON DELETE RESTRICT,
  PRIMARY KEY (booking_id, venue_id)
);

-- Post-event documentation reports (Akshay: Reports & Exemptions)
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE REFERENCES events(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  attendance INTEGER NOT NULL CHECK (attendance >= 0),
  level TEXT NOT NULL CHECK (level IN ('Institute', 'Inter-college', 'Regional', 'National', 'International')),
  summary TEXT NOT NULL,
  document_url TEXT NOT NULL,
  photos_url TEXT NOT NULL,
  participants_url TEXT NOT NULL DEFAULT '',
  awards_url TEXT NOT NULL DEFAULT '',
  submitted_by TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Reporting exemptions granted by platform administrators
CREATE TABLE IF NOT EXISTS report_exemptions (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  exempted_by TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Global portal resource links
CREATE TABLE IF NOT EXISTS portal_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  constitution_url TEXT NOT NULL DEFAULT '',
  linkedin_url TEXT NOT NULL DEFAULT '',
  report_template_url TEXT NOT NULL DEFAULT '',
  awards_template_url TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_events_status_group ON events(status, group_id);
CREATE INDEX IF NOT EXISTS idx_members_email_status ON members(student_email, status);
CREATE INDEX IF NOT EXISTS idx_notifications_feed ON notifications(archived, audience_scope, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_group ON notifications(group_id, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_schedule ON bookings(status, date, through);
CREATE INDEX IF NOT EXISTS idx_booking_venues_venue ON booking_venues(venue_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires);
CREATE INDEX IF NOT EXISTS idx_auth_challenges_email ON auth_challenges(email, consumed);


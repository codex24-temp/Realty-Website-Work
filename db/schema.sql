CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('home', 'commercial', 'plot', 'agricultural')),
  listing_type TEXT NOT NULL CHECK (listing_type IN ('sale', 'rent')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'sold', 'rented', 'unavailable')),
  price INTEGER NOT NULL CHECK (price > 0),
  address TEXT NOT NULL,
  locality TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pincode TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  bedrooms INTEGER,
  bathrooms INTEGER,
  area_sqft INTEGER,
  plot_dimensions TEXT NOT NULL DEFAULT '',
  commercial_subtype TEXT NOT NULL DEFAULT '',
  furnishing TEXT NOT NULL DEFAULT '',
  photos_json TEXT NOT NULL DEFAULT '[]',
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT,
  archived_at TEXT
);
CREATE INDEX IF NOT EXISTS listings_public_idx ON listings(status, archived_at, created_at);
CREATE INDEX IF NOT EXISTS listings_city_idx ON listings(city, locality);

CREATE TABLE IF NOT EXISTS property_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  viewed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS property_views_listing_date_idx ON property_views(listing_id, viewed_at);

CREATE TABLE IF NOT EXISTS inquiries (
  id TEXT PRIMARY KEY,
  listing_id TEXT REFERENCES listings(id) ON DELETE SET NULL,
  listing_title TEXT NOT NULL,
  visitor_name TEXT NOT NULL,
  visitor_phone TEXT NOT NULL,
  visitor_email TEXT NOT NULL DEFAULT '',
  preferred_time TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'viewing_scheduled', 'completed', 'closed')),
  whatsapp_status TEXT NOT NULL DEFAULT 'not_configured' CHECK (whatsapp_status IN ('not_configured', 'pending', 'sent', 'failed')),
  whatsapp_error TEXT NOT NULL DEFAULT '',
  whatsapp_sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS inquiries_created_idx ON inquiries(created_at);
CREATE INDEX IF NOT EXISTS inquiries_listing_date_idx ON inquiries(listing_id, created_at);
CREATE INDEX IF NOT EXISTS inquiries_status_idx ON inquiries(status, created_at);

CREATE TABLE IF NOT EXISTS seller_submissions (
  id TEXT PRIMARY KEY,
  owner_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  property_title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('home', 'commercial', 'plot', 'agricultural')),
  locality TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  asking_price INTEGER,
  area_sqft INTEGER,
  description TEXT NOT NULL DEFAULT '',
  media_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'follow_up', 'listed', 'closed')),
  admin_notes TEXT NOT NULL DEFAULT '',
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS seller_submissions_created_idx ON seller_submissions(created_at DESC);
CREATE INDEX IF NOT EXISTS seller_submissions_status_idx ON seller_submissions(status, created_at DESC);

CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  listing_id TEXT,
  inquiry_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS activity_created_idx ON activity_log(created_at);

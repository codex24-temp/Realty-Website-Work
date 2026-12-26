"use strict";

require("dotenv").config();

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { Transform, pipeline } = require("node:stream");
const { promisify } = require("node:util");
const express = require("express");
const session = require("express-session");
const Database = require("better-sqlite3");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit").rateLimit;
const multer = require("multer");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const PRODUCTION = process.env.NODE_ENV === "production";
const DATA_DIRECTORY = path.resolve(ROOT, "data");
const LISTING_STAGING_DIRECTORY = path.join(path.dirname(DATABASE_PATH), "listing-staging");
const DATABASE_PATH = path.resolve(ROOT, process.env.DATABASE_PATH || "./data/realty.sqlite");
const UPLOAD_DIRECTORY = path.resolve(ROOT, process.env.UPLOAD_DIRECTORY || "./data/uploads");
const SELLER_UPLOAD_DIRECTORY = path.resolve(ROOT, process.env.SELLER_UPLOAD_DIRECTORY || "./data/seller-uploads");
const SESSION_MAX_AGE = 8 * 60 * 60 * 1000;
const STATUS_VALUES = ["draft", "published", "sold", "rented", "unavailable"];
const INQUIRY_STATUS_VALUES = ["new", "contacted", "viewing_scheduled", "completed", "closed"];
const SELL_SUBMISSION_STATUS_VALUES = ["new", "contacted", "follow_up", "listed", "closed"];
const scryptAsync = promisify(crypto.scrypt);

if (PRODUCTION && (!process.env.SESSION_SECRET || Buffer.byteLength(process.env.SESSION_SECRET) < 32)) {
  throw new Error("Set SESSION_SECRET to a random value of at least 32 bytes before production startup.");
}

fs.mkdirSync(DATA_DIRECTORY, { recursive: true });
fs.mkdirSync(UPLOAD_DIRECTORY, { recursive: true });
fs.mkdirSync(SELLER_UPLOAD_DIRECTORY, { recursive: true });
fs.mkdirSync(LISTING_STAGING_DIRECTORY, { recursive: true });
fs.mkdirSync(path.dirname(DATABASE_PATH), { recursive: true });

const db = new Database(DATABASE_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(fs.readFileSync(path.join(ROOT, "db", "schema.sql"), "utf8"));

function migrateListingCategoryConstraint() {
  const table = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'listings'").get();
  if (!table || String(table.sql).includes("'agricultural'")) return;

  db.pragma("foreign_keys = OFF");
  try {
    db.exec("BEGIN IMMEDIATE");
    db.exec(`CREATE TABLE listings_with_agricultural (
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
    )`);
    db.exec(`INSERT INTO listings_with_agricultural
      (id, title, category, listing_type, status, price, address, locality, city, state, pincode, description,
       bedrooms, bathrooms, area_sqft, plot_dimensions, commercial_subtype, furnishing, photos_json, featured,
       created_at, updated_at, published_at, archived_at)
      SELECT id, title, category, listing_type, status, price, address, locality, city, state, pincode, description,
       bedrooms, bathrooms, area_sqft, plot_dimensions, commercial_subtype, furnishing, photos_json, featured,
       created_at, updated_at, published_at, archived_at FROM listings`);
    db.exec("DROP TABLE listings");
    db.exec("ALTER TABLE listings_with_agricultural RENAME TO listings");
    db.exec("CREATE INDEX listings_public_idx ON listings(status, archived_at, created_at)");
    db.exec("CREATE INDEX listings_city_idx ON listings(city, locality)");
    db.exec("COMMIT");
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch (_) {}
    throw error;
  } finally {
    db.pragma("foreign_keys = ON");
  }
}
migrateListingCategoryConstraint();

function now() { return new Date().toISOString(); }
function isEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "")); }
function cleanText(value, max) { return String(value == null ? "" : value).trim().slice(0, max); }
function intOrNull(value, field, minimum, maximum) {
  if (value == null || String(value).trim() === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < minimum || n > maximum) throw httpError(400, field + " must be a whole number in the allowed range.");
  return n;
}
function httpError(status, message) { const error = new Error(message); error.status = status; return error; }
function digits(value) { return String(value || "").replace(/\D/g, ""); }
function jsonArray(value) { try { const result = JSON.parse(value || "[]"); return Array.isArray(result) ? result : []; } catch (_) { return []; } }
function randomToken(bytes = 32) { return crypto.randomBytes(bytes).toString("hex"); }

function makePasswordHash(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return { salt, hash: hash.toString("hex") };
}

async function checkPassword(password, salt, expectedHex) {
  try {
    const actual = await scryptAsync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    const expected = Buffer.from(expectedHex, "hex");
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch (_) { return false; }
}

function bootstrapAdminFromEnvironment() {
  if (db.prepare("SELECT id FROM admins LIMIT 1").get()) return;
  const email = cleanText(process.env.ADMIN_EMAIL, 254).toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || "");
  if (!email && !password) {
    console.warn("Admin account not initialized. Set ADMIN_EMAIL and ADMIN_PASSWORD for the first startup.");
    return;
  }
  if (!isEmail(email)) throw new Error("ADMIN_EMAIL must be a valid email address for first-time admin setup.");
  if (password.length < 12) throw new Error("ADMIN_PASSWORD must be at least 12 characters for first-time admin setup.");
  const secret = makePasswordHash(password);
  db.prepare("INSERT INTO admins (id, email, password_salt, password_hash, created_at) VALUES (1, ?, ?, ?, ?)")
    .run(email, secret.salt, secret.hash, now());
  delete process.env.ADMIN_PASSWORD;
  console.info("Created the single admin account from the first-startup environment values. Remove them from .env now.");
}
bootstrapAdminFromEnvironment();
require("./scripts/seed-demo-listings")(db, ROOT);

class SQLiteSessionStore extends session.Store {
  constructor(database) {
    super();
    this.database = database;
    this.getStatement = database.prepare("SELECT data, expires_at FROM sessions WHERE sid = ?");
    this.setStatement = database.prepare("INSERT INTO sessions (sid, data, expires_at) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at");
    this.touchStatement = database.prepare("UPDATE sessions SET expires_at = ? WHERE sid = ?");
    this.deleteStatement = database.prepare("DELETE FROM sessions WHERE sid = ?");
    this.writeCount = 0;
    database.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
  }
  get(sid, callback) {
    try {
      const row = this.getStatement.get(sid);
      if (!row || row.expires_at <= Date.now()) {
        if (row) this.deleteStatement.run(sid);
        return callback(null, null);
      }
      return callback(null, JSON.parse(row.data));
    } catch (error) { return callback(error); }
  }
  set(sid, value, callback) {
    try {
      const expires = value.cookie && value.cookie.expires ? new Date(value.cookie.expires).getTime() : Date.now() + SESSION_MAX_AGE;
      this.setStatement.run(sid, JSON.stringify(value), expires);
      this.writeCount += 1;
      if (this.writeCount % 100 === 0) this.database.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
      if (callback) callback(null);
    } catch (error) { if (callback) callback(error); }
  }
  touch(sid, value, callback) {
    try {
      const expires = value.cookie && value.cookie.expires ? new Date(value.cookie.expires).getTime() : Date.now() + SESSION_MAX_AGE;
      this.touchStatement.run(expires, sid);
      if (callback) callback(null);
    } catch (error) { if (callback) callback(error); }
  }
  destroy(sid, callback) {
    try { this.deleteStatement.run(sid); if (callback) callback(null); }
    catch (error) { if (callback) callback(error); }
  }
}

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1" || process.env.RENDER === "true") app.set("trust proxy", 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      imgSrc: ["'self'", "data:", "https:", "blob:"],
      mediaSrc: ["'self'", "blob:"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "https://fonts.googleapis.com"],
      upgradeInsecureRequests: PRODUCTION ? [] : null
    }
  },
  crossOriginEmbedderPolicy: false,
  hsts: PRODUCTION ? undefined : false,
  referrerPolicy: { policy: "strict-origin-when-cross-origin" }
}));
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "100kb" }));
app.use(session({
  name: "realty.sid",
  secret: process.env.SESSION_SECRET || randomToken(32),
  store: new SQLiteSessionStore(db),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "strict",
    secure: PRODUCTION,
    maxAge: SESSION_MAX_AGE,
    path: "/"
  }
}));

const publicFiles = new Map([
  ["/", "index.html"], ["/index.html", "index.html"], ["/search.html", "search.html"],
  ["/property.html", "property.html"], ["/admin", "admin.html"], ["/admin.html", "admin.html"],
  ["/sell.html", "sell.html"],
  ["/privacy.html", "privacy.html"], ["/terms.html", "terms.html"],
  ["/assets/radhe-urban-realty-logo.png", "assets/radhe-urban-realty-logo.png"],
  ["/videos/hero.mp4", "videos/hero.mp4"],
  ["/styles.css", "styles.css"], ["/site.js", "site.js"], ["/config.js", "config.js"],
  ["/home.js", "home.js"], ["/search-page.js", "search-page.js"],
  ["/property.js", "property.js"], ["/sell.js", "sell.js"], ["/admin.js", "admin.js"], ["/favicon.svg", "favicon.svg"]
]);

app.use("/demo-photos", express.static(path.join(ROOT, "demo-photos"), {
  dotfiles: "deny", index: false, fallthrough: false, maxAge: "7d"
}));

app.use("/uploads", express.static(UPLOAD_DIRECTORY, {
  dotfiles: "deny", fallthrough: false, index: false, maxAge: PRODUCTION ? "7d" : 0,
  setHeaders(response) { response.setHeader("X-Content-Type-Options", "nosniff"); }
}));

function asListing(row) {
  const photos = jsonArray(row.photos_json);
  const first = photos.find(item => item.kind !== "video" && !/\.(mp4|webm)$/i.test(item.url || "")) || {};
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    listingType: row.listing_type,
    status: row.status,
    price: row.price,
    address: row.address,
    locality: row.locality,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    description: row.description,
    bedrooms: row.bedrooms,
    bathrooms: row.bathrooms,
    areaSqft: row.area_sqft,
    plotDimensions: row.plot_dimensions,
    commercialSubtype: row.commercial_subtype,
    furnishing: row.furnishing,
    photos,
    photoUrl: first.url || "",
    photoAlt: first.alt || "",
    featured: Boolean(row.featured),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    archivedAt: row.archived_at || null
  };
}

function parseListingInput(body) {
  const title = cleanText(body.title, 180);
  const category = cleanText(body.category, 30);
  const listingType = cleanText(body.listingType, 20);
  const status = cleanText(body.status || "draft", 20).toLowerCase();
  const price = Number(body.price);
  const address = cleanText(body.address, 300);
  const locality = cleanText(body.locality, 120);
  const city = cleanText(body.city, 120);
  const state = cleanText(body.state, 120);
  const pincode = cleanText(body.pincode, 12);
  if (!title || !address || !city || !state) throw httpError(400, "Title, full street address, city, and state are required.");
  if (!["home", "commercial", "plot", "agricultural"].includes(category)) throw httpError(400, "Choose a valid property type.");
  if (!["sale", "rent"].includes(listingType)) throw httpError(400, "Choose sale or rent.");
  if (!STATUS_VALUES.includes(status)) throw httpError(400, "Choose a valid listing status.");
  if (!Number.isSafeInteger(price) || price <= 0 || price > 1000000000000) throw httpError(400, "Enter a valid price in rupees.");
  if (pincode && !/^\d{6}$/.test(pincode)) throw httpError(400, "Enter a 6-digit Indian PIN code or leave it blank.");
  return {
    title, category, listingType, status, price, address, locality, city, state, pincode,
    description: cleanText(body.description, 12000),
    bedrooms: category === "home" ? intOrNull(body.bedrooms, "Bedrooms", 0, 50) : null,
    bathrooms: category === "home" ? intOrNull(body.bathrooms, "Bathrooms", 0, 50) : null,
    areaSqft: intOrNull(body.areaSqft, "Area", 1, 100000000),
    plotDimensions: category === "plot" || category === "agricultural" ? cleanText(body.plotDimensions, 120) : "",
    commercialSubtype: category === "commercial" ? cleanText(body.commercialSubtype, 120) : "",
    furnishing: category === "home" ? cleanText(body.furnishing, 60) : "",
    featured: ["1", "true", "on"].includes(String(body.featured || "").toLowerCase())
  };
}

function imageExtension(file) {
  const b = file.buffer;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ".jpg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ".png";
  if (b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return ".webp";
  return "";
}

function validSellerMedia(file) {
  let descriptor;
  try {
    descriptor = fs.openSync(file.path, "r");
    const header = Buffer.alloc(16);
    const bytesRead = fs.readSync(descriptor, header, 0, header.length, 0);
    if (bytesRead < 4) return false;
    const bytes = header.subarray(0, bytesRead);
    if (file.mimetype === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (file.mimetype === "image/png") return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (file.mimetype === "image/webp") return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    if (file.mimetype === "image/heic" || file.mimetype === "image/heif") {
      const brand = bytes.length >= 12 && bytes.toString("ascii", 4, 8) === "ftyp" ? bytes.toString("ascii", 8, 12) : "";
      return ["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(brand);
    }
    if (file.mimetype === "video/mp4" || file.mimetype === "video/quicktime") return bytes.length >= 12 && bytes.toString("ascii", 4, 8) === "ftyp";
    if (file.mimetype === "video/webm") return bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    return false;
  } catch (_) {
    return false;
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
  }
}

function removeUploadedFiles(files) {
  (Array.isArray(files) ? files : Object.values(files || {}).flat()).forEach(file => {
    try { fs.unlinkSync(file.path); } catch (_) {}
  });
}

function makePhotoList(existing, body, files, title) {
  const oldPhotos = existing ? jsonArray(existing.photos_json) : [];
  let retained = oldPhotos.map(photo => photo.url);
  if (Object.prototype.hasOwnProperty.call(body, "retainedPhotos")) {
    try { retained = JSON.parse(body.retainedPhotos || "[]"); }
    catch (_) { throw httpError(400, "The retained photo list is invalid."); }
    if (!Array.isArray(retained)) throw httpError(400, "The retained photo list is invalid.");
  }
  const keep = oldPhotos.filter(photo => retained.includes(photo.url));
  const uploads = files || [];
  const allFiles = Array.isArray(uploads) ? uploads : [...(uploads.photos || []), ...(uploads.videos || [])];
  const isVideo = item => item.kind === "video" || /\.(mp4|webm)$/i.test(item.url || "");
  const videoCount = keep.filter(isVideo).length + allFiles.filter(file => file.fieldname === "videos").length;
  const photoCount = keep.filter(item => !isVideo(item)).length + allFiles.filter(file => file.fieldname !== "videos").length;
  if (photoCount > 8 || videoCount > 2) throw httpError(400, "A listing can have at most 8 photos and 2 videos.");
  const extensionByFile = allFiles.map(file => {
    const descriptor = fs.openSync(file.path, "r");
    const header = Buffer.alloc(16);
    let size;
    try { size = fs.readSync(descriptor, header, 0, header.length, 0); }
    finally { fs.closeSync(descriptor); }
    const bytes = header.subarray(0, size);
    if (file.fieldname !== "videos") {
      if (file.size > 8 * 1024 * 1024) throw httpError(400, "Each photograph must be 8 MB or smaller.");
      return imageExtension({ buffer: bytes });
    }
    if (file.mimetype === "video/mp4" && size >= 12 && bytes.toString("ascii", 4, 8) === "ftyp") return ".mp4";
    if (file.mimetype === "video/webm" && size >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return ".webm";
    return "";
  });
  if (extensionByFile.some(extension => !extension)) throw httpError(400, "Upload valid JPEG, PNG, WebP, MP4 or WebM files.");
  const alt = cleanText(body.photoAlt, 180) || title;
  const added = allFiles.map((file, index) => {
    const filename = crypto.randomUUID() + extensionByFile[index];
    fs.copyFileSync(file.path, path.join(UPLOAD_DIRECTORY, filename), fs.constants.COPYFILE_EXCL);
    return { url: "/uploads/" + filename, alt, kind: file.fieldname === "videos" ? "video" : "image" };
  });
  return keep.concat(added);
}

function recordActivity(type, summary, listingId = null, inquiryId = null) {
  db.prepare("INSERT INTO activity_log (event_type, summary, listing_id, inquiry_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(type, cleanText(summary, 240), listingId, inquiryId, now());
}

function parseRange(value) {
  if (!value) return null;
  const parts = String(value).split("-");
  if (parts.length !== 2) return null;
  const low = parts[0] === "" ? 0 : Number(parts[0]);
  const high = parts[1] === "" ? Infinity : Number(parts[1]);
  if (!Number.isFinite(low) || (high !== Infinity && !Number.isFinite(high)) || low < 0 || high < low) return null;
  return [low, high];
}

function escapeLike(value) { return value.replace(/[\\%_]/g, match => "\\" + match); }

function findPublicListings(query) {
  const where = ["status = 'published'", "archived_at IS NULL"];
  const values = [];
  if (String(query.featured) === "1") where.push("featured = 1");
  const listingType = cleanText(query.for, 20).toLowerCase();
  const category = cleanText(query.type || query.category, 30).toLowerCase();
  if (["sale", "rent"].includes(listingType)) { where.push("listing_type = ?"); values.push(listingType); }
  if (["home", "commercial", "plot", "agricultural"].includes(category)) { where.push("category = ?"); values.push(category); }
  const location = cleanText(query.location || query.q, 120);
  if (location) {
    const pattern = "%" + escapeLike(location) + "%";
    where.push("(title LIKE ? ESCAPE '\\' OR address LIKE ? ESCAPE '\\' OR locality LIKE ? ESCAPE '\\' OR city LIKE ? ESCAPE '\\' OR state LIKE ? ESCAPE '\\' OR id LIKE ? ESCAPE '\\')");
    values.push(pattern, pattern, pattern, pattern, pattern, pattern);
  }
  const priceRange = parseRange(query.price);
  if (priceRange) { where.push("price >= ? AND price < ?"); values.push(priceRange[0], priceRange[1]); }
  const areaMin = query.areaMin === "" || query.areaMin == null ? null : Number(query.areaMin);
  const areaMax = query.areaMax === "" || query.areaMax == null ? null : Number(query.areaMax);
  if (Number.isFinite(areaMin) && areaMin >= 0) { where.push("area_sqft >= ?"); values.push(areaMin); }
  if (Number.isFinite(areaMax) && areaMax >= 0) { where.push("area_sqft <= ?"); values.push(areaMax); }
  const beds = Number(query.beds);
  if (Number.isInteger(beds) && beds >= 1 && beds <= 50) { where.push("category = 'home' AND bedrooms >= ?"); values.push(beds); }

  const order = query.sort === "price-asc" ? "price ASC, created_at DESC" :
    query.sort === "price-desc" ? "price DESC, created_at DESC" :
      "featured DESC, created_at DESC";
  const limitValue = Number(query.limit);
  const offsetValue = Number(query.offset);
  const limit = Number.isInteger(limitValue) ? Math.max(1, Math.min(500, limitValue)) : 100;
  const offset = Number.isInteger(offsetValue) ? Math.max(0, Math.min(1000000, offsetValue)) : 0;
  const clause = where.join(" AND ");
  const total = db.prepare("SELECT COUNT(*) AS count FROM listings WHERE " + clause).get(...values).count;
  const rows = db.prepare("SELECT * FROM listings WHERE " + clause + " ORDER BY " + order + " LIMIT ? OFFSET ?")
    .all(...values, limit, offset);
  return { items: rows.map(asListing), total, limit, offset };
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 6,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Wait 15 minutes and try again." }
});
const inquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 12,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "We could not accept another request from this connection right now. Please call or message us." }
});
const viewLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false
});
const sellerSubmissionLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "We could not accept another property submission right now. Please try again later or contact us directly." }
});
const listingPhotoUpload = multer({
  storage: multer.diskStorage({
    destination: LISTING_STAGING_DIRECTORY,
    filename(_request, _file, callback) { callback(null, crypto.randomUUID() + ".tmp"); }
  }),
  limits: { fileSize: 40 * 1024 * 1024, files: 10, fields: 24, fieldSize: 12000 },
  fileFilter(_request, file, callback) {
    if (file.fieldname === "photos" && ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) return callback(null, true);
    if (file.fieldname === "videos" && ["video/mp4", "video/webm"].includes(file.mimetype)) return callback(null, true);
    return callback(httpError(400, "Use JPEG, PNG, WebP, MP4 or WebM files."));
  }
}).fields([{ name: "photos", maxCount: 8 }, { name: "videos", maxCount: 2 }]);
const sellerMediaExtensions = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "image/heif": ".heif",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm"
};
const sellerMediaMimeByExtension = Object.fromEntries(Object.entries(sellerMediaExtensions).map(([mime, extension]) => [extension, mime]));
const sellerMediaUpload = multer({
  storage: {
    _handleFile(request, file, callback) {
      const filename = crypto.randomUUID() + (sellerMediaExtensions[file.mimetype] || ".upload");
      const target = path.join(SELLER_UPLOAD_DIRECTORY, filename);
      let fileSize = 0;
      request.sellerMediaBytes = Number(request.sellerMediaBytes || 0);
      const budget = new Transform({
        transform(chunk, _encoding, next) {
          fileSize += chunk.length;
          const totalSize = request.sellerMediaBytes + chunk.length;
          if (totalSize > 180 * 1024 * 1024) return next(httpError(413, "Keep all photos and videos together under 180 MB."));
          request.sellerMediaBytes = totalSize;
          next(null, chunk);
        }
      });
      const output = fs.createWriteStream(target, { flags: "wx" });
      pipeline(file.stream, budget, output, error => {
        if (error) {
          return fs.unlink(target, () => callback(error));
        }
        callback(null, { destination: SELLER_UPLOAD_DIRECTORY, filename, path: target, size: fileSize });
      });
    },
    _removeFile(_request, file, callback) {
      fs.unlink(file.path, error => callback(error && error.code !== "ENOENT" ? error : null));
    }
  },
  limits: { fileSize: 40 * 1024 * 1024, files: 12, fields: 16, fieldSize: 12000 },
  fileFilter(_request, file, callback) {
    if (!sellerMediaExtensions[file.mimetype]) {
      const extension = path.extname(file.originalname || "").toLowerCase();
      if (sellerMediaMimeByExtension[extension]) file.mimetype = sellerMediaMimeByExtension[extension];
    }
    if (sellerMediaExtensions[file.mimetype]) return callback(null, true);
    return callback(httpError(400, "Upload JPEG, PNG, WebP, HEIC, MP4, MOV, or WebM files."));
  }
});

function secureMatch(expectedValue, actualValue) {
  const expected = Buffer.from(String(expectedValue || ""));
  const actual = Buffer.from(String(actualValue || ""));
  return expected.length > 0 && expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function requireAdmin(request, response, next) {
  if (!request.session || !Number.isInteger(request.session.adminId)) return response.status(401).json({ error: "Please sign in to continue." });
  next();
}

function requireCsrf(request, response, next) {
  if (!secureMatch(request.session.csrfToken, request.get("x-csrf-token"))) {
    return response.status(403).json({ error: "This form expired. Refresh the page and try again." });
  }
  next();
}

function findAdmin() { return db.prepare("SELECT id, email, password_salt, password_hash FROM admins WHERE id = 1").get(); }

function whatsappConfig() {
  const version = cleanText(process.env.WHATSAPP_GRAPH_API_VERSION || "v27.0", 20);
  const phoneNumberId = cleanText(process.env.WHATSAPP_PHONE_NUMBER_ID, 80);
  const token = String(process.env.WHATSAPP_ACCESS_TOKEN || "");
  const recipient = digits(process.env.WHATSAPP_ALERT_TO);
  const templateName = cleanText(process.env.WHATSAPP_TEMPLATE_NAME, 120);
  const language = cleanText(process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en", 20);
  return {
    configured: /^v\d+\.\d+$/.test(version) && !!phoneNumberId && !!token && recipient.length >= 10 && recipient.length <= 15 && !!templateName,
    version, phoneNumberId, token, recipient, templateName, language
  };
}

async function sendWhatsAppInquiry(inquiryId) {
  const settings = whatsappConfig();
  if (!settings.configured) {
    db.prepare("UPDATE inquiries SET whatsapp_status = 'not_configured', whatsapp_error = '', updated_at = ? WHERE id = ?").run(now(), inquiryId);
    return "not_configured";
  }
  const inquiry = db.prepare("SELECT i.*, l.title AS current_listing_title FROM inquiries i LEFT JOIN listings l ON l.id = i.listing_id WHERE i.id = ?").get(inquiryId);
  if (!inquiry) return "failed";
  db.prepare("UPDATE inquiries SET whatsapp_status = 'pending', whatsapp_error = '', updated_at = ? WHERE id = ?").run(now(), inquiryId);
  const values = [
    inquiry.visitor_name,
    inquiry.visitor_phone,
    inquiry.visitor_email || "Not provided",
    inquiry.current_listing_title || inquiry.listing_title,
    inquiry.preferred_time || "Not specified",
    inquiry.message || "No message"
  ];
  const payload = {
    messaging_product: "whatsapp",
    to: settings.recipient,
    type: "template",
    template: {
      name: settings.templateName,
      language: { code: settings.language },
      components: [{ type: "body", parameters: values.map(text => ({ type: "text", text: cleanText(text, 900) })) }]
    }
  };
  try {
    const response = await fetch("https://graph.facebook.com/" + settings.version + "/" + encodeURIComponent(settings.phoneNumberId) + "/messages", {
      method: "POST",
      headers: { Authorization: "Bearer " + settings.token, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(cleanText(result && result.error && result.error.message, 400) || "WhatsApp provider rejected the notification.");
    db.prepare("UPDATE inquiries SET whatsapp_status = 'sent', whatsapp_error = '', whatsapp_sent_at = ?, updated_at = ? WHERE id = ?")
      .run(now(), now(), inquiryId);
    return "sent";
  } catch (error) {
    db.prepare("UPDATE inquiries SET whatsapp_status = 'failed', whatsapp_error = ?, updated_at = ? WHERE id = ?")
      .run(cleanText(error.message, 400), now(), inquiryId);
    return "failed";
  }
}

app.get("/healthz", (_request, response) => response.json({ ok: true }));
app.get("/api/csrf", (request, response) => {
  if (!request.session.csrfToken) request.session.csrfToken = randomToken();
  response.setHeader("Cache-Control", "no-store");
  response.json({ csrfToken: request.session.csrfToken });
});

app.get("/api/listings", (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.json(findPublicListings(request.query));
});

app.get("/api/listings/:id", (request, response) => {
  const row = db.prepare("SELECT * FROM listings WHERE id = ? AND status = 'published' AND archived_at IS NULL").get(request.params.id);
  if (!row) return response.status(404).json({ error: "This property is no longer available." });
  response.setHeader("Cache-Control", "no-store");
  response.json({ listing: asListing(row) });
});

app.post("/api/listings/:id/view", viewLimiter, (request, response) => {
  if (Number.isInteger(request.session.adminId)) return response.status(204).end();
  const row = db.prepare("SELECT id FROM listings WHERE id = ? AND status = 'published' AND archived_at IS NULL").get(request.params.id);
  if (!row) return response.status(404).end();
  db.prepare("INSERT INTO property_views (listing_id, viewed_at) VALUES (?, ?)").run(row.id, now());
  response.status(204).end();
});

app.post("/api/inquiries", inquiryLimiter, async (request, response, next) => {
  try {
    if (cleanText(request.body.website, 200)) return response.status(202).json({ ok: true });
    const listingId = cleanText(request.body.listingId, 80);
    if (/^demo-\d+$/.test(listingId)) return response.status(400).json({ error: "This is a demonstration property and cannot be viewed." });
    const listing = db.prepare("SELECT id, title FROM listings WHERE id = ? AND status = 'published' AND archived_at IS NULL").get(listingId);
    if (!listing) return response.status(404).json({ error: "This property is no longer available." });

    const visitorName = cleanText(request.body.name, 120);
    const visitorPhone = cleanText(request.body.phone, 40);
    const phoneDigits = digits(visitorPhone);
    const visitorEmail = cleanText(request.body.email, 254).toLowerCase();
    const preferredTime = cleanText(request.body.preferredTime, 80);
    const message = cleanText(request.body.message, 1500);
    if (!visitorName) return response.status(400).json({ error: "Enter your name." });
    if (phoneDigits.length < 10 || phoneDigits.length > 15) return response.status(400).json({ error: "Enter a valid phone number with country code if needed." });
    if (visitorEmail && !isEmail(visitorEmail)) return response.status(400).json({ error: "Enter a valid email address or leave it blank." });

    const id = crypto.randomUUID();
    const createdAt = now();
    db.prepare("INSERT INTO inquiries (id, listing_id, listing_title, visitor_name, visitor_phone, visitor_email, preferred_time, message, status, whatsapp_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', 'not_configured', ?, ?)")
      .run(id, listing.id, listing.title, visitorName, visitorPhone, visitorEmail, preferredTime, message, createdAt, createdAt);
    recordActivity("inquiry_created", "New viewing request for " + listing.title, listing.id, id);
    const whatsappStatus = await sendWhatsAppInquiry(id);
    response.status(201).json({ ok: true, message: "Your viewing request has been sent.", whatsappStatus });
  } catch (error) { next(error); }
});

app.post("/api/sell", sellerSubmissionLimiter, sellerMediaUpload.array("media", 12), (request, response, next) => {
  const files = request.files || [];
  try {
    if (cleanText(request.body.website, 200)) {
      removeUploadedFiles(files);
      return response.status(202).json({ ok: true, message: "Thank you. The property team will contact you to confirm the details." });
    }
    const ownerName = cleanText(request.body.name, 120);
    const phone = cleanText(request.body.phone, 40);
    const email = cleanText(request.body.email, 254).toLowerCase();
    const propertyTitle = cleanText(request.body.propertyTitle, 180);
    const category = cleanText(request.body.category, 30);
    const locality = cleanText(request.body.locality, 120);
    const city = cleanText(request.body.city, 120);
    const state = cleanText(request.body.state, 120);
    const askingPrice = request.body.askingPrice == null || String(request.body.askingPrice).trim() === "" ? null : Number(request.body.askingPrice);
    const areaSqft = intOrNull(request.body.areaSqft, "Area", 1, 100000000);
    const description = cleanText(request.body.description, 3000);
    const consent = ["1", "true", "on"].includes(String(request.body.consent || "").toLowerCase());
    const phoneDigits = digits(phone);
    if (!ownerName || !phone || phoneDigits.length < 10 || phoneDigits.length > 15) throw httpError(400, "Enter your name and a valid phone number with 10 to 15 digits.");
    if (email && !isEmail(email)) throw httpError(400, "Enter a valid email address or leave it blank.");
    if (!propertyTitle || !city || !state) throw httpError(400, "Property name, city, and state are required.");
    if (!["home", "commercial", "plot", "agricultural"].includes(category)) throw httpError(400, "Choose a valid property type.");
    if (askingPrice !== null && (!Number.isSafeInteger(askingPrice) || askingPrice < 1 || askingPrice > 1000000000000)) throw httpError(400, "Enter a valid expected price in rupees or leave it blank.");
    if (!consent) throw httpError(400, "Please agree that the team may contact you about this property submission.");
    if (files.length > 12) throw httpError(400, "A submission can include at most 12 photos and videos.");
    if (files.reduce((sum, file) => sum + file.size, 0) > 180 * 1024 * 1024) throw httpError(413, "Keep all photos and videos together under 180 MB.");
    if (files.some(file => !validSellerMedia(file))) throw httpError(400, "One or more files could not be read. Upload supported photo or video files and try again.");

    const media = files.map(file => ({
      filename: file.filename,
      name: cleanText(String(file.originalname || "").replace(/[\\/\u0000-\u001f]/g, " "), 180) || "Property media",
      kind: file.mimetype.startsWith("video/") ? "video" : "image",
      mimeType: file.mimetype,
      size: file.size
    }));
    const id = crypto.randomUUID();
    const createdAt = now();
    db.prepare("INSERT INTO seller_submissions (id, owner_name, phone, email, property_title, category, locality, city, state, asking_price, area_sqft, description, media_json, consent_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, ownerName, phone, email, propertyTitle, category, locality, city, state, askingPrice, areaSqft, description, JSON.stringify(media), createdAt, createdAt, createdAt);
    recordActivity("seller_submission_created", "New Sell submission: " + propertyTitle);
    response.status(201).json({ ok: true, message: "Thank you. The property team will contact you to confirm the details before anything is listed." });
  } catch (error) {
    removeUploadedFiles(files);
    next(error);
  }
});

app.post("/api/admin/login", loginLimiter, requireCsrf, async (request, response, next) => {
  try {
    const admin = findAdmin();
    if (!admin) return response.status(503).json({ error: "Admin sign-in has not been initialized. Set the first admin credentials on the server." });
    const email = cleanText(request.body.email, 254).toLowerCase();
    const password = String(request.body.password || "");
    const validPassword = await checkPassword(password, admin.password_salt, admin.password_hash);
    const valid = (email === admin.email.toLowerCase()) && validPassword;
    if (!valid) return response.status(401).json({ error: "Email or password is incorrect." });
    request.session.regenerate(error => {
      if (error) return next(error);
      request.session.adminId = admin.id;
      request.session.csrfToken = randomToken();
      request.session.save(saveError => {
        if (saveError) return next(saveError);
        response.setHeader("Cache-Control", "no-store");
        response.json({ ok: true, admin: { email: admin.email }, csrfToken: request.session.csrfToken });
      });
    });
  } catch (error) { next(error); }
});

app.get("/api/admin/session", (request, response) => {
  if (!Number.isInteger(request.session.adminId)) return response.status(401).json({ error: "Not signed in." });
  const admin = findAdmin();
  if (!admin || admin.id !== request.session.adminId) return response.status(401).json({ error: "Not signed in." });
  if (!request.session.csrfToken) request.session.csrfToken = randomToken();
  response.setHeader("Cache-Control", "no-store");
  response.json({ admin: { email: admin.email }, csrfToken: request.session.csrfToken });
});

app.post("/api/admin/logout", requireAdmin, requireCsrf, (request, response, next) => {
  request.session.destroy(error => {
    if (error) return next(error);
    response.clearCookie("realty.sid", { httpOnly: true, sameSite: "strict", secure: PRODUCTION, path: "/" });
    response.json({ ok: true });
  });
});

app.patch("/api/admin/password", requireAdmin, requireCsrf, async (request, response, next) => {
  try {
    const admin = findAdmin();
    const oldPassword = String(request.body.currentPassword || "");
    const newPassword = String(request.body.newPassword || "");
    if (!admin || !(await checkPassword(oldPassword, admin.password_salt, admin.password_hash))) {
      return response.status(400).json({ error: "Current password is incorrect." });
    }
    if (newPassword.length < 12 || newPassword.length > 200) return response.status(400).json({ error: "Use a password between 12 and 200 characters." });
    const replacement = makePasswordHash(newPassword);
    db.prepare("UPDATE admins SET password_salt = ?, password_hash = ? WHERE id = 1").run(replacement.salt, replacement.hash);
    request.session.regenerate(error => {
      if (error) return next(error);
      request.session.adminId = admin.id;
      request.session.csrfToken = randomToken();
      request.session.save(saveError => {
        if (saveError) return next(saveError);
        response.json({ ok: true, csrfToken: request.session.csrfToken });
      });
    });
  } catch (error) { next(error); }
});

function dashboardOverview() {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const published = db.prepare("SELECT COUNT(*) AS count FROM listings WHERE status = 'published' AND archived_at IS NULL").get().count;
  const newInquiries = db.prepare("SELECT COUNT(*) AS count FROM inquiries WHERE status = 'new'").get().count;
  const newSellerSubmissions = db.prepare("SELECT COUNT(*) AS count FROM seller_submissions WHERE status = 'new'").get().count;
  const views30 = db.prepare("SELECT COUNT(*) AS count FROM property_views WHERE viewed_at >= ?").get(since).count;
  const inquiries30 = db.prepare("SELECT COUNT(*) AS count FROM inquiries WHERE created_at >= ?").get(since).count;
  return {
    publishedListings: published,
    newInquiries,
    newSellerSubmissions,
    views30,
    inquiries30,
    interestRate30: views30 ? Math.round((inquiries30 / views30) * 1000) / 10 : null
  };
}

function adminListings() {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const rows = db.prepare("SELECT l.*, (SELECT COUNT(*) FROM property_views v WHERE v.listing_id = l.id AND v.viewed_at >= ?) AS views_30, (SELECT COUNT(*) FROM inquiries i WHERE i.listing_id = l.id AND i.created_at >= ?) AS inquiries_30 FROM listings l ORDER BY l.archived_at IS NOT NULL, l.updated_at DESC")
    .all(since, since);
  return rows.map(row => ({
    ...asListing(row),
    views30: row.views_30,
    inquiries30: row.inquiries_30,
    interestRate30: row.views_30 ? Math.round((row.inquiries_30 / row.views_30) * 1000) / 10 : null
  }));
}

app.get("/api/admin/overview", requireAdmin, (_request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.json({ overview: dashboardOverview(), listings: adminListings() });
});

app.get("/api/admin/listings", requireAdmin, (_request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.json({ listings: adminListings() });
});

app.get("/api/admin/inquiries", requireAdmin, (request, response) => {
  const status = cleanText(request.query.status, 40);
  const where = status && INQUIRY_STATUS_VALUES.includes(status) ? "WHERE i.status = ?" : "";
  const rows = db.prepare("SELECT i.*, COALESCE(l.title, i.listing_title) AS current_listing_title FROM inquiries i LEFT JOIN listings l ON l.id = i.listing_id " + where + " ORDER BY i.created_at DESC LIMIT 500")
    .all(...(where ? [status] : []));
  response.setHeader("Cache-Control", "no-store");
  response.json({ inquiries: rows.map(row => ({
    id: row.id,
    listingId: row.listing_id,
    listingTitle: row.current_listing_title,
    name: row.visitor_name,
    phone: row.visitor_phone,
    email: row.visitor_email,
    preferredTime: row.preferred_time,
    message: row.message,
    status: row.status,
    whatsappStatus: row.whatsapp_status,
    whatsappError: row.whatsapp_error,
    createdAt: row.created_at
  })) });
});

app.get("/api/admin/sell-submissions", requireAdmin, (request, response) => {
  const status = cleanText(request.query.status, 40);
  const where = status && SELL_SUBMISSION_STATUS_VALUES.includes(status) ? "WHERE status = ?" : "";
  const rows = db.prepare("SELECT * FROM seller_submissions " + where + " ORDER BY created_at DESC LIMIT 500")
    .all(...(where ? [status] : []));
  response.setHeader("Cache-Control", "no-store");
  response.json({ submissions: rows.map(row => ({
    id: row.id,
    name: row.owner_name,
    phone: row.phone,
    email: row.email,
    propertyTitle: row.property_title,
    category: row.category,
    locality: row.locality,
    city: row.city,
    state: row.state,
    askingPrice: row.asking_price,
    areaSqft: row.area_sqft,
    description: row.description,
    media: jsonArray(row.media_json).map(item => Object.assign({}, item, {
      url: "/api/admin/sell-submissions/" + encodeURIComponent(row.id) + "/media/" + encodeURIComponent(item.filename || "")
    })),
    status: row.status,
    adminNotes: row.admin_notes,
    consentAt: row.consent_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  })) });
});

app.get("/api/admin/sell-submissions/:id/media/:filename", requireAdmin, (request, response, next) => {
  const submission = db.prepare("SELECT media_json FROM seller_submissions WHERE id = ?").get(request.params.id);
  if (!submission) return response.status(404).end();
  const filename = request.params.filename;
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp|heic|heif|mp4|mov|webm)$/i.test(filename)) return response.status(404).end();
  const media = jsonArray(submission.media_json).find(item => item.filename === filename);
  if (!media) return response.status(404).end();
  response.setHeader("Cache-Control", "private, no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.sendFile(path.join(SELLER_UPLOAD_DIRECTORY, filename), error => { if (error) next(error); });
});

app.patch("/api/admin/sell-submissions/:id", requireAdmin, requireCsrf, (request, response) => {
  const status = cleanText(request.body.status, 40);
  if (!SELL_SUBMISSION_STATUS_VALUES.includes(status)) return response.status(400).json({ error: "Choose a valid Sell submission status." });
  const submission = db.prepare("SELECT id, property_title FROM seller_submissions WHERE id = ?").get(request.params.id);
  if (!submission) return response.status(404).json({ error: "Sell submission not found." });
  db.prepare("UPDATE seller_submissions SET status = ?, admin_notes = ?, updated_at = ? WHERE id = ?")
    .run(status, cleanText(request.body.adminNotes, 2000), now(), submission.id);
  recordActivity("seller_submission_updated", "Updated Sell submission: " + submission.property_title + " (" + status.replaceAll("_", " ") + ")");
  response.json({ ok: true });
});

app.delete("/api/admin/sell-submissions/:id", requireAdmin, requireCsrf, (request, response) => {
  const submission = db.prepare("SELECT id, property_title, media_json FROM seller_submissions WHERE id = ?").get(request.params.id);
  if (!submission) return response.status(404).json({ error: "Sell submission not found." });
  db.prepare("DELETE FROM seller_submissions WHERE id = ?").run(submission.id);
  jsonArray(submission.media_json).forEach(item => {
    const filename = String(item.filename || "");
    if (!/^[0-9a-f-]{36}\.(jpg|png|webp|heic|heif|mp4|mov|webm)$/i.test(filename)) return;
    try { fs.unlinkSync(path.join(SELLER_UPLOAD_DIRECTORY, filename)); } catch (_) {}
  });
  recordActivity("seller_submission_deleted", "Deleted Sell submission: " + submission.property_title);
  response.json({ ok: true });
});

app.get("/api/admin/activity", requireAdmin, (_request, response) => {
  const rows = db.prepare("SELECT id, event_type, summary, listing_id, inquiry_id, created_at FROM activity_log ORDER BY created_at DESC, id DESC LIMIT 100").all();
  response.setHeader("Cache-Control", "no-store");
  response.json({ events: rows.map(row => ({
    id: row.id, type: row.event_type, summary: row.summary, listingId: row.listing_id,
    inquiryId: row.inquiry_id, createdAt: row.created_at
  })) });
});

app.post("/api/admin/listings", requireAdmin, requireCsrf, listingPhotoUpload, (request, response, next) => {
  try {
    const input = parseListingInput(request.body);
    const photos = makePhotoList(null, request.body, request.files, input.title);
    const id = crypto.randomUUID();
    const createdAt = now();
    const publishedAt = input.status === "published" ? createdAt : null;
    db.prepare("INSERT INTO listings (id, title, category, listing_type, status, price, address, locality, city, state, pincode, description, bedrooms, bathrooms, area_sqft, plot_dimensions, commercial_subtype, furnishing, photos_json, featured, created_at, updated_at, published_at) VALUES (@id, @title, @category, @listing_type, @status, @price, @address, @locality, @city, @state, @pincode, @description, @bedrooms, @bathrooms, @area_sqft, @plot_dimensions, @commercial_subtype, @furnishing, @photos_json, @featured, @created_at, @updated_at, @published_at)")
      .run({
        id, title: input.title, category: input.category, listing_type: input.listingType, status: input.status,
        price: input.price, address: input.address, locality: input.locality, city: input.city, state: input.state,
        pincode: input.pincode, description: input.description, bedrooms: input.bedrooms, bathrooms: input.bathrooms,
        area_sqft: input.areaSqft, plot_dimensions: input.plotDimensions, commercial_subtype: input.commercialSubtype,
        furnishing: input.furnishing, photos_json: JSON.stringify(photos), featured: input.featured ? 1 : 0,
        created_at: createdAt, updated_at: createdAt, published_at: publishedAt
      });
    recordActivity("listing_created", "Added property: " + input.title, id);
    response.status(201).json({ listing: asListing(db.prepare("SELECT * FROM listings WHERE id = ?").get(id)) });
  } catch (error) { next(error); }
  finally { removeUploadedFiles(request.files); }
});

app.patch("/api/admin/listings/:id", requireAdmin, requireCsrf, listingPhotoUpload, (request, response, next) => {
  try {
    const existing = db.prepare("SELECT * FROM listings WHERE id = ?").get(request.params.id);
    if (!existing) return response.status(404).json({ error: "Property not found." });
    const input = parseListingInput(request.body);
    const photos = makePhotoList(existing, request.body, request.files, input.title);
    const updatedAt = now();
    const publishedAt = input.status === "published" ? (existing.published_at || updatedAt) : existing.published_at;
    db.prepare("UPDATE listings SET title = @title, category = @category, listing_type = @listing_type, status = @status, price = @price, address = @address, locality = @locality, city = @city, state = @state, pincode = @pincode, description = @description, bedrooms = @bedrooms, bathrooms = @bathrooms, area_sqft = @area_sqft, plot_dimensions = @plot_dimensions, commercial_subtype = @commercial_subtype, furnishing = @furnishing, photos_json = @photos_json, featured = @featured, updated_at = @updated_at, published_at = @published_at WHERE id = @id")
      .run({
        id: existing.id, title: input.title, category: input.category, listing_type: input.listingType, status: input.status,
        price: input.price, address: input.address, locality: input.locality, city: input.city, state: input.state,
        pincode: input.pincode, description: input.description, bedrooms: input.bedrooms, bathrooms: input.bathrooms,
        area_sqft: input.areaSqft, plot_dimensions: input.plotDimensions, commercial_subtype: input.commercialSubtype,
        furnishing: input.furnishing, photos_json: JSON.stringify(photos), featured: input.featured ? 1 : 0,
        updated_at: updatedAt, published_at: publishedAt
      });
    recordActivity("listing_updated", "Updated property: " + input.title, existing.id);
    response.json({ listing: asListing(db.prepare("SELECT * FROM listings WHERE id = ?").get(existing.id)) });
  } catch (error) { next(error); }
  finally { removeUploadedFiles(request.files); }
});

app.delete("/api/admin/listings/:id", requireAdmin, requireCsrf, (request, response) => {
  const listing = db.prepare("SELECT id, title, archived_at FROM listings WHERE id = ?").get(request.params.id);
  if (!listing) return response.status(404).json({ error: "Property not found." });
  if (!listing.archived_at) {
    db.prepare("UPDATE listings SET archived_at = ?, updated_at = ? WHERE id = ?").run(now(), now(), listing.id);
    recordActivity("listing_archived", "Removed property from the public site: " + listing.title, listing.id);
  }
  response.json({ ok: true });
});

app.post("/api/admin/listings/:id/restore", requireAdmin, requireCsrf, (request, response) => {
  const listing = db.prepare("SELECT id, title, archived_at FROM listings WHERE id = ?").get(request.params.id);
  if (!listing) return response.status(404).json({ error: "Property not found." });
  if (listing.archived_at) {
    db.prepare("UPDATE listings SET archived_at = NULL, updated_at = ? WHERE id = ?").run(now(), listing.id);
    recordActivity("listing_restored", "Restored property: " + listing.title, listing.id);
  }
  response.json({ ok: true });
});

app.patch("/api/admin/inquiries/:id", requireAdmin, requireCsrf, (request, response) => {
  const status = cleanText(request.body.status, 40);
  if (!INQUIRY_STATUS_VALUES.includes(status)) return response.status(400).json({ error: "Choose a valid request status." });
  const inquiry = db.prepare("SELECT id, listing_id, listing_title, status FROM inquiries WHERE id = ?").get(request.params.id);
  if (!inquiry) return response.status(404).json({ error: "Viewing request not found." });
  db.prepare("UPDATE inquiries SET status = ?, updated_at = ? WHERE id = ?").run(status, now(), inquiry.id);
  recordActivity("inquiry_status", "Changed viewing request status to " + status.replaceAll("_", " "), inquiry.listing_id, inquiry.id);
  response.json({ ok: true });
});

app.delete("/api/admin/inquiries/:id", requireAdmin, requireCsrf, (request, response) => {
  const inquiry = db.prepare("SELECT id, listing_id FROM inquiries WHERE id = ?").get(request.params.id);
  if (!inquiry) return response.status(404).json({ error: "Viewing request not found." });
  db.prepare("DELETE FROM inquiries WHERE id = ?").run(inquiry.id);
  recordActivity("inquiry_deleted", "Deleted stored visitor contact details", inquiry.listing_id);
  response.json({ ok: true });
});

app.post("/api/admin/inquiries/:id/notify", requireAdmin, requireCsrf, async (request, response, next) => {
  try {
    const inquiry = db.prepare("SELECT id FROM inquiries WHERE id = ?").get(request.params.id);
    if (!inquiry) return response.status(404).json({ error: "Viewing request not found." });
    const status = await sendWhatsAppInquiry(inquiry.id);
    response.json({ ok: status === "sent", whatsappStatus: status });
  } catch (error) { next(error); }
});

for (const [url, filename] of publicFiles) {
  app.get(url, (request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    response.sendFile(path.join(ROOT, filename), error => { if (error) next(error); });
  });
}

app.use((request, response) => {
  if (request.path.startsWith("/api/")) return response.status(404).json({ error: "This endpoint was not found." });
  response.status(404).type("text").send("This page is not available.");
});

app.use((error, request, response, _next) => {
  const status = error instanceof multer.MulterError ? (error.code === "LIMIT_FILE_SIZE" ? 413 : 400) : (Number.isInteger(error.status) ? error.status : 500);
  let message = status >= 500 ? "Something went wrong. Please try again." : cleanText(error.message, 300);
  if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") message = request.path === "/api/sell" ? "Each photo or video must be 40 MB or smaller." : "Each property photograph must be 8 MB or smaller.";
  if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_COUNT") message = request.path === "/api/sell" ? "A Sell submission can include at most 12 photos and videos." : "A listing can have at most 8 photographs.";
  if (status >= 500) console.error("Request failed with an internal server error.");
  if (response.headersSent) return;
  if (request.path.startsWith("/api/")) return response.status(status).json({ error: message });
  response.status(status).type("text").send(status >= 500 ? "Something went wrong." : message);
});

app.listen(PORT, () => {
  console.info("Property website listening on http://localhost:" + PORT);
});

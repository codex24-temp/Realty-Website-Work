"use strict";

require("dotenv").config();

const crypto = require("node:crypto");
const path = require("node:path");
const Database = require("better-sqlite3");

const root = path.resolve(__dirname, "..");
const databasePath = path.resolve(root, process.env.DATABASE_PATH || "./data/realty.sqlite");
const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const password = String(process.env.ADMIN_PASSWORD || "");

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Set a valid ADMIN_EMAIL in the private environment file first.");
  process.exit(1);
}
if (password.length < 12 || password.length > 200) {
  console.error("Set an ADMIN_PASSWORD between 12 and 200 characters first.");
  process.exit(1);
}

const db = new Database(databasePath);
try {
  const admin = db.prepare("SELECT id FROM admins WHERE id = 1").get();
  if (!admin) {
    console.error("No admin account exists yet. Start the server once with ADMIN_EMAIL and ADMIN_PASSWORD to create it.");
    process.exitCode = 1;
  } else {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("hex");
    db.prepare("UPDATE admins SET email = ?, password_salt = ?, password_hash = ? WHERE id = 1").run(email, salt, hash);
    db.prepare("DELETE FROM sessions").run();
    console.info("Updated the single administrator credentials and ended all sessions. Remove ADMIN_PASSWORD from the private environment file now.");
  }
} finally {
  db.close();
}

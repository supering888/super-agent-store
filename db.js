// Super Agent Store — 数据库层
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// FunctionWeb 运行时只能写 TMPDIR
const DB_DIR = process.env.DB_DIR || path.join(__dirname, 'data');
if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });

const db = new Database(path.join(DB_DIR, 'store.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// 建表
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  referral_code TEXT UNIQUE NOT NULL,
  referred_by TEXT,
  credits REAL DEFAULT 0,
  balance REAL DEFAULT 0,
  avatar TEXT,
  bio TEXT,
  role TEXT DEFAULT 'user',
  is_banned INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS plugins (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  author TEXT NOT NULL,
  category TEXT,
  stars INTEGER DEFAULT 0,
  forks INTEGER DEFAULT 0,
  description TEXT,
  install_cmd TEXT,
  github TEXT,
  license TEXT,
  language TEXT,
  verified INTEGER DEFAULT 0,
  active INTEGER DEFAULT 1,
  featured INTEGER DEFAULT 0,
  preview TEXT,
  is_paid INTEGER DEFAULT 0,
  price REAL DEFAULT 0,
  commission_rate REAL DEFAULT 20,
  updated_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS favorites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plugin_id TEXT NOT NULL REFERENCES plugins(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, plugin_id)
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plugin_id TEXT NOT NULL REFERENCES plugins(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  content TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, plugin_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  plugin_id TEXT NOT NULL REFERENCES plugins(id),
  price REAL NOT NULL,
  status TEXT DEFAULT 'pending',
  referrer_id INTEGER,
  referrer_commission REAL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS referral_clicks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referrer_code TEXT NOT NULL,
  visitor_id TEXT,
  plugin_id TEXT,
  clicked_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_plugins_category ON plugins(category);
CREATE INDEX IF NOT EXISTS idx_plugins_featured ON plugins(featured);
CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_referrer ON orders(referrer_id);
`);

module.exports = db;

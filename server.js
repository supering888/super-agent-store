// Super Agent Store v2.0 — Zero-Dependency Node.js Server
// 只用 Node.js 内建模块：http, fs, path, crypto, url, querystring
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const url = require('url');
const qs = require('querystring');

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;

// ─── 极简 cookie-based session ───
const sessions = new Map(); // token -> { userId, createdAt }
const SESSION_COOKIE = 'saas_sid';
const SESSION_TTL = 7 * 24 * 3600 * 1000;

// ─── SQLite（从本地加载 better-sqlite3，如果没有就 fallback JSON file）───
let db;
try {
  const Database = require(path.join(ROOT, 'node_modules/better-sqlite3'));
  const DB_DIR = process.env.DB_DIR || path.join(ROOT, 'data');
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
  db = new Database(path.join(DB_DIR, 'store.db'));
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
  avatar TEXT, bio TEXT, role TEXT DEFAULT 'user', is_banned INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS plugins (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, author TEXT NOT NULL, category TEXT,
  stars INTEGER DEFAULT 0, forks INTEGER DEFAULT 0, description TEXT,
  description_short TEXT, keywords TEXT,
  install_cmd TEXT, github TEXT, license TEXT, language TEXT,
  verified INTEGER DEFAULT 0, active INTEGER DEFAULT 1, featured INTEGER DEFAULT 0,
  preview TEXT, is_paid INTEGER DEFAULT 0, price REAL DEFAULT 0,
  commission_rate REAL DEFAULT 20, updated_at TEXT,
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
  user_id INTEGER NOT NULL, plugin_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  content TEXT, created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, plugin_id)
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, plugin_id TEXT NOT NULL,
  price REAL NOT NULL, status TEXT DEFAULT 'pending',
  referrer_id INTEGER, referrer_commission REAL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
  `);
  console.log('✅ SQLite 已连接');
} catch (e) {
  console.log('⚠️ better-sqlite3 未找到，使用 JSON 文件存储:', e.message);
  db = null;
}

// ─── JSON fallback storage ───
const jsonStore = {
  users: {},        // id -> user
  plugins: {},      // id -> plugin
  favorites: [],   // {userId, pluginId}
  reviews: [],
  orders: [],
  referralClicks: [],
  nextUserId: 1,
};

// JSON 存储目录：Vercel / Serverless 上只能写 /tmp
const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp' : ROOT);
const JSON_FILE = path.join(DATA_DIR, 'data.json');

function loadJson() {
  try {
    if (fs.existsSync(JSON_FILE)) {
      Object.assign(jsonStore, JSON.parse(fs.readFileSync(JSON_FILE, 'utf8')));
    }
  } catch (e) {
    console.log('loadJson skip:', e.message);
  }
}
function saveJson() {
  try {
    fs.writeFileSync(JSON_FILE, JSON.stringify(jsonStore));
  } catch (e) {
    console.log('saveJson failed (read-only fs?):', e.message);
  }
}
loadJson();

// ─── 数据库操作统一层 ───
function getPlugins() {
  if (db) return db.prepare('SELECT * FROM plugins ORDER BY stars DESC').all();
  return Object.values(jsonStore.plugins).sort((a, b) => b.stars - a.stars);
}

function getPluginById(id) {
  if (db) return db.prepare('SELECT * FROM plugins WHERE id = ?').get(id);
  return jsonStore.plugins[id] || null;
}

function getUserById(id) {
  if (db) return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  return Object.values(jsonStore.users).find(u => u.id === id) || null;
}

function getUserByLogin(login) {
  if (db) return db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(login, login);
  return Object.values(jsonStore.users).find(u => u.username === login || u.email === login) || null;
}

function getUserByReferralCode(code) {
  if (db) return db.prepare('SELECT * FROM users WHERE referral_code = ?').get(code);
  return Object.values(jsonStore.users).find(u => u.referral_code === code.toUpperCase()) || null;
}

function createUser(username, email, password, referralCode) {
  const hash = crypto.createHash('sha256').update(password + ':saas-v1').digest('hex');
  const code = 'SAAS-' + crypto.randomBytes(3).toString('hex').toUpperCase();
  const user = {
    username, email, password_hash: hash, referral_code: code,
    referred_by: referralCode || null, credits: 0, balance: 0,
    role: 'user', is_banned: 0,
  };
  if (db) {
    const info = db.prepare(`INSERT INTO users (username, email, password_hash, referral_code, referred_by) VALUES (?, ?, ?, ?, ?)`)
      .run(username, email, hash, code, referralCode || null);
    user.id = info.lastInsertRowid;
  } else {
    user.id = jsonStore.nextUserId++;
    jsonStore.users[user.id] = user;
    saveJson();
  }
  return user;
}

function verifyPassword(password, hash) {
  return crypto.createHash('sha256').update(password + ':saas-v1').digest('hex') === hash;
}

// 初始化插件数据（UPSERT 让重新部署时更新）
function seedPlugins() {
  try {
    const data = require('./plugins-seed.json');
    if (db) {
      const ins = db.prepare(`
        INSERT INTO plugins (id, name, author, category, stars, forks, description, description_short, keywords, install_cmd, github, license, language, verified, active, featured, preview, updated_at)
        VALUES (@id, @name, @author, @category, @stars, @forks, @description, @description_short, @keywords, @install_cmd, @github, @license, @language, @verified, @active, @featured, @preview, @updated_at)
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name, stars=excluded.stars, forks=excluded.forks,
          description=excluded.description, description_short=excluded.description_short,
          keywords=excluded.keywords, install_cmd=excluded.install_cmd,
          github=excluded.github, license=excluded.license, language=excluded.language,
          verified=excluded.verified, active=excluded.active, featured=excluded.featured,
          preview=excluded.preview, updated_at=excluded.updated_at
      `);
      const tx = db.transaction((list) => list.forEach(p => ins.run(p)));
      tx(data.plugins);
      console.log(`✅ 插件数据已加载（${db.prepare('SELECT COUNT(*) as c FROM plugins').get().c} 个）`);
    } else {
      data.plugins.forEach(p => { jsonStore.plugins[p.id] = p; });
      saveJson();
      console.log(`✅ JSON 存储：${Object.keys(jsonStore.plugins).length} 个插件`);
    }
  } catch (e) {
    console.log('📝 seed error:', e.message);
  }
}

// ─── 静态文件服务 ───
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res) {
  let pathname = url.parse(req.url).pathname;
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/plugins') pathname = '/plugins.html';
  if (pathname === '/plugin') pathname = '/detail.html';
  if (pathname === '/about') pathname = '/about.html';
  if (pathname === '/login') pathname = '/login.html';
  if (pathname === '/register') pathname = '/login.html';
  if (pathname === '/me') pathname = '/me.html';

  // 查询参数保留给前端 JS 解析
  const filepath = path.join(ROOT, 'public', pathname);
  if (filepath.includes('..') || !filepath.startsWith(path.join(ROOT, 'public'))) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  if (!fs.existsSync(filepath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('404 Not Found'); return;
  }
  const ext = path.extname(filepath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filepath).pipe(res);
}

// ─── SSR: 插件详情页（让 Google 能爬到完整内容）───
// 默认 SITE_URL，实际运行时会根据请求 Host 动态覆盖
const DEFAULT_SITE_URL = 'https://37mvdadi5d1ouugq5kg.traesite.cn';
function getSiteUrl(req) {
  const host = req?.headers?.host;
  if (host) {
    const proto = req.headers['x-forwarded-proto'] || 'https';
    return `${proto}://${host}`;
  }
  return process.env.SITE_URL || DEFAULT_SITE_URL;
}
const CATEGORY_NAMES = {
  dev: '开发者工具', model: 'AI 模型', ui: '界面 & 皮肤',
  workflow: '工作流', memory: '记忆 & 知识', integration: '集成 & API', vision: '视觉 & 多模态',
};

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderPluginSSR(plugin, siteUrl) {
  const SITE_URL = siteUrl || DEFAULT_SITE_URL;
  const title = `${plugin.name} — DSH 插件 · Super Agent Store`;
  const desc = plugin.description_short || plugin.description.slice(0, 150);
  const keywords = plugin.keywords || `${plugin.name},DSH插件,DeepSeek Harness`;
  const url = `${SITE_URL}/plugin/${plugin.id}`;
  const categoryName = CATEGORY_NAMES[plugin.category] || plugin.category;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: plugin.name,
    applicationCategory: 'DeveloperApplication',
    applicationSubCategory: categoryName,
    operatingSystem: 'Web,macOS,Windows,Linux',
    offers: { '@type': 'Offer', price: plugin.is_paid ? plugin.price : 0, priceCurrency: 'CNY', availability: 'https://schema.org/InStock' },
    description: plugin.description_short || plugin.description,
    softwareVersion: plugin.updated_at,
    author: { '@type': 'Person', name: plugin.author },
    license: plugin.license,
    codeRepository: plugin.github,
    url: url,
    inLanguage: 'zh-CN',
    aggregateRating: { '@type': 'AggregateRating', ratingValue: 4.8, reviewCount: plugin.stars },
  };

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(desc)}">
  <meta name="keywords" content="${escapeHtml(keywords)}">
  <meta name="author" content="${escapeHtml(plugin.author)}">
  <meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large">
  <link rel="canonical" href="${url}">
  <!-- Open Graph -->
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Super Agent Store">
  <meta property="og:title" content="${escapeHtml(plugin.name)}">
  <meta property="og:description" content="${escapeHtml(desc)}">
  <meta property="og:url" content="${url}">
  <meta property="og:locale" content="zh_CN">
  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${escapeHtml(plugin.name)}">
  <meta name="twitter:description" content="${escapeHtml(desc)}">
  <!-- JSON-LD Schema -->
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
  <link rel="stylesheet" href="/css/styles.css">
</head>
<body>
  <div id="nav-placeholder"></div>
  <div class="max-w-5xl mx-auto px-4 md:px-6 py-8">
    <a href="/plugins" class="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-white mb-6">← 返回插件市场</a>

    <article class="card !p-6 md:!p-8 glow-border mb-6">
      <div class="flex flex-col md:flex-row gap-6">
        <div class="w-20 h-20 md:w-24 md:h-24 rounded-2xl bg-gradient-agent/20 border border-agent-primary/30 flex items-center justify-center text-5xl md:text-6xl flex-shrink-0">${plugin.preview || '📦'}</div>
        <div class="flex-1 min-w-0">
          <div class="flex items-start gap-3 flex-wrap">
            <h1 class="text-2xl md:text-3xl font-black text-white">${escapeHtml(plugin.name)}</h1>
            ${plugin.verified ? '<span class="badge-verified">✓ Verified</span>' : ''}
            ${plugin.active ? '<span class="badge-active">● Active</span>' : ''}
            ${plugin.is_paid ? `<span class="badge bg-gradient-agent text-white">💰 ¥${plugin.price}</span>` : '<span class="badge bg-green-500/10 text-green-400 border border-green-500/20">🆓 免费</span>'}
          </div>
          <div class="flex items-center gap-2 text-sm text-gray-500 mt-2 flex-wrap">
            <span>@${escapeHtml(plugin.author)}</span><span>·</span><span>${escapeHtml(categoryName)}</span><span>·</span><span>${escapeHtml(plugin.language)}</span><span>·</span><span>${escapeHtml(plugin.license)}</span><span>·</span><span>${escapeHtml(plugin.updated_at)}</span>
          </div>
          <p class="text-gray-300 mt-4 leading-relaxed">${escapeHtml(plugin.description)}</p>
          <div class="flex items-center gap-5 mt-4 flex-wrap text-sm">
            <div class="flex items-center gap-1.5"><span class="text-yellow-400">⭐</span><span class="font-semibold text-white">${(plugin.stars || 0).toLocaleString()}</span></div>
            <div class="flex items-center gap-1.5"><span class="text-green-400">🍴</span><span class="font-semibold text-white">${(plugin.forks || 0).toLocaleString()}</span></div>
          </div>
        </div>
      </div>
    </article>

    <div class="grid md:grid-cols-5 gap-4 mb-6">
      <div class="card md:col-span-3">
        <div class="flex items-center justify-between mb-3">
          <h2 class="font-bold text-white flex items-center gap-2">📦 安装命令</h2>
          <a href="${escapeHtml(plugin.github)}" target="_blank" rel="noopener" class="text-xs text-gray-400 hover:text-agent-primary">查看源码 ↗</a>
        </div>
        <pre class="install-command break-all"><code>${escapeHtml(plugin.install_cmd)}</code></pre>
        <div class="flex items-center gap-2 mt-4 flex-wrap">
          <button onclick="navigator.clipboard.writeText(\`${plugin.install_cmd.replace(/`/g, '\\`')}\`);this.textContent='✅ 已复制'" class="btn-primary !py-2.5 !px-5 text-sm">📋 一键复制</button>
          <a href="${escapeHtml(plugin.github)}" target="_blank" rel="noopener" class="btn-secondary !py-2.5 !px-5 text-sm">🔗 GitHub</a>
        </div>
      </div>
      <div class="card md:col-span-2">
        <h2 class="font-bold text-white mb-4">⚡ 4 步装完</h2>
        <div class="grid grid-cols-4 gap-2 text-center">
          ${['📋','💻','▶️','🔄'].map((i, idx) => `<div><div class="w-10 h-10 rounded-full bg-agent-card border border-agent-border mx-auto flex items-center justify-center text-lg">${i}</div><div class="text-[10px] text-gray-400 mt-1">${['复制','终端','执行','重启'][idx]}</div></div>`).join('')}
        </div>
      </div>
    </div>

    <div class="card mb-6">
      <h2 class="font-bold text-white mb-3 flex items-center gap-2">🛡️ 安全与信任</h2>
      <div class="grid sm:grid-cols-3 gap-4 text-sm">
        <div><div class="text-green-400 font-semibold mb-1">✓ 开源可审计</div><div class="text-gray-500 text-xs leading-relaxed">源码托管在 GitHub，MIT 许可自由使用。</div></div>
        <div><div class="text-green-400 font-semibold mb-1">✓ 社区人工审核</div><div class="text-gray-500 text-xs leading-relaxed">Verified 徽章表示经过人工核对源码与安装可用性。</div></div>
        <div><div class="text-yellow-400 font-semibold mb-1">⚠️ 使用须知</div><div class="text-gray-500 text-xs leading-relaxed">插件在本地运行，权限等于你本人。安装前建议查 README。</div></div>
      </div>
    </div>

    <div class="card">
      <h2 class="font-bold text-white mb-3">🔍 相关关键词</h2>
      <div class="flex flex-wrap gap-2">
        ${keywords.split(',').map(k => `<span class="text-xs px-2 py-1 rounded bg-agent-card border border-agent-border text-gray-400">${escapeHtml(k.trim())}</span>`).join('')}
      </div>
    </div>
  </div>

  <div id="footer-placeholder"></div>
  <script src="/js/common.js"></script>
</body>
</html>`;
}

// ─── Sitemap ───
function renderSitemap(siteUrl) {
  const SITE_URL = siteUrl || DEFAULT_SITE_URL;
  const plugins = getPlugins();
  const today = new Date().toISOString().split('T')[0];
  const urls = [
    { loc: '/', priority: '1.0', changefreq: 'daily' },
    { loc: '/plugins', priority: '0.9', changefreq: 'daily' },
    { loc: '/about', priority: '0.7', changefreq: 'weekly' },
    ...plugins.map(p => ({ loc: `/plugin/${p.id}`, priority: '0.8', changefreq: 'weekly', lastmod: p.updated_at || today })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${SITE_URL}${u.loc}</loc>
    <lastmod>${u.lastmod || today}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`).join('\n')}
</urlset>`;
  return xml;
}

// ─── Session helpers ───
function readSession(req) {
  const cookie = (req.headers.cookie || '').split('; ').find(c => c.startsWith(SESSION_COOKIE + '='));
  if (!cookie) return null;
  const token = cookie.split('=')[1];
  const sess = sessions.get(token);
  if (!sess || Date.now() - sess.createdAt > SESSION_TTL) { sessions.delete(token); return null; }
  return sess;
}

function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Max-Age=${SESSION_TTL / 1000}; SameSite=Lax`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; Max-Age=0`);
}

// ─── JSON API ───
function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => data += c);
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
    req.on('error', reject);
  });
}

// ─── 路由 ───
async function handleApi(req, res) {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;
  const params = parsed.query;
  let handled = true;

  // 统计
  if (pathname === '/api/stats' && req.method === 'GET') {
    const allPlugins = getPlugins();
    const users = db ? db.prepare('SELECT COUNT(*) as c FROM users').get().c : Object.keys(jsonStore.users).length;
    const verified = allPlugins.filter(p => p.verified).length;
    const stars = allPlugins.reduce((s, p) => s + p.stars, 0);
    json(res, { total_plugins: allPlugins.length, total_stars: stars, total_users: users, verified_plugins: verified });
    return handled;
  }

  // 插件列表
  if (pathname === '/api/plugins' && req.method === 'GET') {
    let plugins = getPlugins();
    if (params.cat && params.cat !== 'all') plugins = plugins.filter(p => p.category === params.cat);
    if (params.q) plugins = plugins.filter(p => !params.q || p.name.includes(params.q) || p.description.includes(params.q));
    if (params.featured === '1') plugins = plugins.filter(p => p.featured);
    if (params.sort === 'newest') plugins.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
    else if (params.sort === 'forks') plugins.sort((a, b) => b.forks - a.forks);
    else if (params.sort === 'random') plugins.sort(() => Math.random() - 0.5);
    else plugins.sort((a, b) => b.stars - a.stars);

    const sess = readSession(req);
    let favorites = [];
    if (sess) {
      if (db) favorites = db.prepare('SELECT plugin_id FROM favorites WHERE user_id = ?').all(sess.userId).map(f => f.plugin_id);
      else favorites = jsonStore.favorites.filter(f => f.userId === sess.userId).map(f => f.pluginId);
    }
    const list = plugins.map(p => ({ ...p, is_favorite: favorites.includes(p.id) }));
    json(res, { plugins: list, total: list.length });
    return handled;
  }

  // 插件随机
  if (pathname === '/api/plugins/random' && req.method === 'GET') {
    const random = getPlugins().sort(() => Math.random() - 0.5).slice(0, 8);
    json(res, { plugins: random });
    return handled;
  }

  // 插件 top
  if (pathname === '/api/plugins/top' && req.method === 'GET') {
    json(res, { plugins: getPlugins().slice(0, 10) });
    return handled;
  }

  // 插件详情
  if (pathname.startsWith('/api/plugins/') && req.method === 'GET' && !pathname.includes('/favorite')) {
    const id = pathname.replace('/api/plugins/', '').replace(/\/$/, '');
    const plugin = getPluginById(id);
    if (!plugin) { json(res, { error: '插件不存在' }, 404); return handled; }
    const sess = readSession(req);
    plugin.is_favorite = false;
    if (sess) {
      plugin.is_favorite = db
        ? !!db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND plugin_id = ?').get(sess.userId, id)
        : jsonStore.favorites.some(f => f.userId === sess.userId && f.pluginId === id);
    }
    json(res, { plugin });
    return handled;
  }

  // 收藏
  if (pathname.startsWith('/api/plugins/') && pathname.endsWith('/favorite') && req.method === 'POST') {
    const sess = readSession(req);
    if (!sess) { json(res, { error: '请先登录' }, 401); return handled; }
    const id = pathname.replace('/api/plugins/', '').replace('/favorite', '');
    if (!getPluginById(id)) { json(res, { error: '插件不存在' }, 404); return handled; }

    let existing;
    if (db) {
      existing = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND plugin_id = ?').get(sess.userId, id);
      if (existing) db.prepare('DELETE FROM favorites WHERE user_id = ? AND plugin_id = ?').run(sess.userId, id);
      else db.prepare('INSERT INTO favorites (user_id, plugin_id) VALUES (?, ?)').run(sess.userId, id);
    } else {
      const idx = jsonStore.favorites.findIndex(f => f.userId === sess.userId && f.pluginId === id);
      if (idx >= 0) jsonStore.favorites.splice(idx, 1);
      else jsonStore.favorites.push({ userId: sess.userId, pluginId: id });
      saveJson();
    }
    json(res, { favorited: !existing });
    return handled;
  }

  // 认证: me
  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const sess = readSession(req);
    if (!sess) { json(res, { user: null }); return handled; }
    const u = getUserById(sess.userId);
    if (!u) { json(res, { user: null }); return handled; }
    json(res, { user: { id: u.id, username: u.username, email: u.email, referral_code: u.referral_code, balance: u.balance } });
    return handled;
  }

  // 注册
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    const body = await parseBody(req);
    const { username, email, password, referral_code } = body;
    if (!username || !email || !password) { json(res, { error: '缺少必要字段' }, 400); return handled; }
    if (password.length < 6) { json(res, { error: '密码至少 6 位' }, 400); return handled; }

    const exist = getUserByLogin(username) || getUserByLogin(email);
    if (exist) { json(res, { error: '用户名或邮箱已被占用' }, 400); return handled; }

    let referredBy = referral_code ? (getUserByReferralCode(referral_code)?.referral_code || null) : null;
    const user = createUser(username, email, password, referredBy);
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, { userId: user.id, createdAt: Date.now() });
    setSessionCookie(res, token);
    json(res, { success: true, user: { id: user.id, username: user.username, email: user.email, referral_code: user.referral_code, balance: user.balance } });
    return handled;
  }

  // 登录
  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const body = await parseBody(req);
    const { login, password } = body;
    const user = getUserByLogin(login);
    if (!user) { json(res, { error: '账号或密码错误' }, 401); return handled; }
    if (!verifyPassword(password, user.password_hash)) { json(res, { error: '账号或密码错误' }, 401); return handled; }

    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, { userId: user.id, createdAt: Date.now() });
    setSessionCookie(res, token);
    json(res, { success: true, user: { id: user.id, username: user.username, email: user.email, referral_code: user.referral_code, balance: user.balance } });
    return handled;
  }

  // 登出
  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const sess = readSession(req);
    if (sess) {
      const cookie = (req.headers.cookie || '').split('; ').find(c => c.startsWith(SESSION_COOKIE + '='));
      if (cookie) sessions.delete(cookie.split('=')[1]);
    }
    clearSessionCookie(res);
    json(res, { success: true });
    return handled;
  }

  // 我的收藏
  if (pathname === '/api/me/favorites' && req.method === 'GET') {
    const sess = readSession(req);
    if (!sess) { json(res, { error: '请先登录' }, 401); return handled; }
    let favs;
    if (db) {
      favs = db.prepare(`SELECT p.* FROM favorites f JOIN plugins p ON f.plugin_id = p.id WHERE f.user_id = ? ORDER BY f.created_at DESC`).all(sess.userId);
    } else {
      const ids = jsonStore.favorites.filter(f => f.userId === sess.userId).map(f => f.pluginId);
      favs = ids.map(id => jsonStore.plugins[id]).filter(Boolean);
    }
    json(res, { favorites: favs });
    return handled;
  }

  return false; // 不是 API
}

// ─── 主请求处理 ───
const server = http.createServer(async (req, res) => {
  try {
    const SITE_URL = getSiteUrl(req);

    // 1. robots.txt
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`User-agent: *
Allow: /
Disallow: /api/
Disallow: /me
Disallow: /login

Sitemap: ${SITE_URL}/sitemap.xml
`);
      return;
    }

    // 2. sitemap.xml
    if (req.url === '/sitemap.xml') {
      res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' });
      res.end(renderSitemap(SITE_URL));
      return;
    }

    // 3. SSR 插件详情页
    if (req.url.startsWith('/plugin/')) {
      const id = req.url.replace('/plugin/', '').split('?')[0];
      const plugin = getPluginById(id);
      if (plugin) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderPluginSSR(plugin, SITE_URL));
        return;
      }
      // 找不到就返回 404 SSR
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!DOCTYPE html><html><head><meta charset="utf-8"><title>插件未找到</title></head><body><h1>插件不存在</h1><a href="/plugins">返回插件市场</a></body></html>');
      return;
    }

    // 4. API 路由
    if (req.url.startsWith('/api/')) {
      const handled = await handleApi(req, res);
      if (handled) return;
      res.writeHead(404); res.end('Not Found'); return;
    }

    // 5. 静态文件
    serveStatic(req, res);
  } catch (e) {
    console.error('💥 Error:', e);
    json(res, { error: '服务器错误' }, 500);
  }
});

// init
seedPlugins();

// Vercel 导出：handler(req, res)
function handler(req, res) {
  const originalUrl = req.url;
  // 把 Vercel 的 URL 还原为我们期望的路径
  // Vercel 有时带 querystring 在 url 里，有时在 query 对象
  if (!originalUrl.startsWith('/')) {
    req.url = '/' + originalUrl;
  }
  server.emit('request', req, res);
}

// 如果直接运行（node server.js），启动监听
if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`\n🤖 Super Agent Store v2.1`);
    console.log(`   ➜ http://${HOST}:${PORT}`);
    console.log(`   ➜ DB: ${db ? 'SQLite' : 'JSON File'}`);
    console.log(`   ➜ Vercel / Trae 双模式兼容\n`);
  });
}

module.exports = handler;

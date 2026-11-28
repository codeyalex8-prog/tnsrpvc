'use strict';
/* ==========================================================================
   TSRP website server — zero extra dependencies.
   - Serves the static site in this folder
   - "Sign in with Discord" (OAuth2 authorization-code flow, scope: identify)
   - Saves each member's profile + settings in data/web-users.json
     (separate from the bot's data/db.json, so the bot is never touched)
   Run:  npm run web      (from the tsrp-bot folder)
   ========================================================================== */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
try { require('dotenv').config({ path: path.join(ROOT, '.env') }); } catch { /* dotenv optional */ }

const PORT = Number(process.env.WEB_PORT) || 3000;
const BASE = (process.env.WEB_BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET;
const API = process.env.DISCORD_API_BASE || 'https://discord.com/api/v10';
const REDIRECT_URI = `${BASE}/auth/callback`;
const SECURE = BASE.startsWith('https://');
const DATA_DIR = path.join(ROOT, 'data');
const USERS_FILE = path.join(DATA_DIR, 'web-users.json');
const SECRET_FILE = path.join(DATA_DIR, 'web-secret.txt');
const SESSION_DAYS = 30;
const PUBLIC_DIR = __dirname;
const BLOCKED = new Set(['server.js', 'README.md']);

fs.mkdirSync(DATA_DIR, { recursive: true });

/* ---------- Session secret (env, or generated once and kept) ---------- */
function loadSecret() {
  if (process.env.WEB_SESSION_SECRET) return process.env.WEB_SESSION_SECRET;
  try { return fs.readFileSync(SECRET_FILE, 'utf8').trim(); } catch { /* create below */ }
  const s = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, s, { mode: 0o600 });
  return s;
}
const SECRET = loadSecret();

/* ---------- Saved profiles ---------- */
let users = {};
try { users = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); } catch { users = {}; }
function saveUsers() {
  const tmp = USERS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(users, null, 2));
  fs.renameSync(tmp, USERS_FILE); // atomic, so a crash can't corrupt the file
}
const DEFAULT_SETTINGS = { applicationUpdates: true, eventAnnouncements: true, showRoblox: false };

function avatarUrl(u) {
  if (u.avatar) return `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.${u.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`;
  const idx = Number((BigInt(u.id) >> 22n) % 6n);
  return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
}
function publicUser(u) {
  return {
    id: u.id, username: u.username, displayName: u.displayName, avatarUrl: u.avatarUrl,
    firstSeen: u.firstSeen, lastLogin: u.lastLogin, settings: { ...DEFAULT_SETTINGS, ...(u.settings || {}) },
  };
}

/* ---------- Signed cookies ---------- */
const b64 = (b) => Buffer.from(b).toString('base64url');
const sign = (v) => crypto.createHmac('sha256', SECRET).update(v).digest('base64url');
function makeToken(payload) { const v = b64(JSON.stringify(payload)); return `${v}.${sign(v)}`; }
function readToken(t) {
  if (!t || !t.includes('.')) return null;
  const [v, s] = t.split('.');
  const good = Buffer.from(sign(v)); const given = Buffer.from(s);
  if (good.length !== given.length || !crypto.timingSafeEqual(good, given)) return null;
  try { const p = JSON.parse(Buffer.from(v, 'base64url').toString()); return p.exp > Date.now() ? p : null; } catch { return null; }
}
function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((c) => { const i = c.indexOf('='); if (i > 0) out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); });
  return out;
}
function cookie(name, value, maxAgeSec) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${SECURE ? '; Secure' : ''}`;
}
function currentUser(req) {
  const p = readToken(cookies(req).tsrp_session);
  return p && users[p.id] ? users[p.id] : null;
}

/* ---------- Helpers ---------- */
const hits = new Map();
function limited(req) { // 40 auth requests / minute / IP
  const ip = req.socket.remoteAddress || 'x', now = Date.now();
  const h = (hits.get(ip) || []).filter((t) => now - t < 60000); h.push(now); hits.set(ip, h);
  return h.length > 40;
}
function json(res, code, obj, extra = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(obj));
}
function redirect(res, to, headers = {}) { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store', ...headers }); res.end(); }
function sameOrigin(req) { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } }
function readBody(req, max = 2048) {
  return new Promise((resolve, reject) => {
    let d = ''; req.on('data', (c) => { d += c; if (d.length > max) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => resolve(d)); req.on('error', reject);
  });
}

/* ---------- Auth routes ---------- */
function login(req, res) {
  if (!CLIENT_ID || !CLIENT_SECRET) return redirect(res, '/dashboard.html?auth=unconfigured');
  const state = crypto.randomBytes(16).toString('hex');
  const url = new URL(`${API.replace('/api/v10', '')}/oauth2/authorize`);
  url.search = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: REDIRECT_URI, response_type: 'code', scope: 'identify', state, prompt: 'none' });
  redirect(res, url.toString(), { 'Set-Cookie': cookie('tsrp_state', state, 600) });
}

async function callback(req, res, q) {
  const fail = (why) => redirect(res, `/dashboard.html?auth=${why}`, { 'Set-Cookie': cookie('tsrp_state', '', 0) });
  if (q.get('error')) return fail('denied');
  const state = q.get('state'), saved = cookies(req).tsrp_state, code = q.get('code');
  if (!state || !saved || !code || state.length !== saved.length || !crypto.timingSafeEqual(Buffer.from(state), Buffer.from(saved))) return fail('state');
  try {
    const tr = await fetch(`${API}/oauth2/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI }),
    });
    if (!tr.ok) return fail('token');
    const { access_token } = await tr.json();
    const ur = await fetch(`${API}/users/@me`, { headers: { Authorization: `Bearer ${access_token}` } });
    if (!ur.ok) return fail('profile');
    const d = await ur.json(); // the access token is used once and never stored
    const now = new Date().toISOString(), prev = users[d.id];
    users[d.id] = {
      id: d.id, username: d.username, displayName: d.global_name || d.username, avatar: d.avatar || null,
      avatarUrl: avatarUrl(d), firstSeen: prev ? prev.firstSeen : now, lastLogin: now,
      settings: prev ? prev.settings : { ...DEFAULT_SETTINGS },
    };
    saveUsers();
    const session = makeToken({ id: d.id, exp: Date.now() + SESSION_DAYS * 864e5 });
    res.writeHead(302, { Location: '/dashboard.html?auth=ok', 'Cache-Control': 'no-store',
      'Set-Cookie': [cookie('tsrp_session', session, SESSION_DAYS * 86400), cookie('tsrp_state', '', 0)] });
    res.end();
  } catch (e) { console.error('[web] sign-in failed:', e.message); fail('error'); }
}

/* ---------- Static files ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.json': 'application/json' };
function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  const within = file.startsWith(PUBLIC_DIR + path.sep);
  const name = path.basename(file);
  const ok = within && !BLOCKED.has(name) && !name.startsWith('.') && fs.existsSync(file) && fs.statSync(file).isFile();
  const send = (f, code) => {
    const type = TYPES[path.extname(f)] || 'application/octet-stream';
    res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': f.endsWith('.html') ? 'no-cache' : 'public, max-age=3600' });
    fs.createReadStream(f).pipe(res);
  };
  if (ok) return send(file, 200);
  send(path.join(PUBLIC_DIR, '404.html'), 404);
}

/* ---------- Server ---------- */
http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  const p = url.pathname;
  try {
    if (p === '/auth/login' && req.method === 'GET') return limited(req) ? json(res, 429, { error: 'slow down' }) : login(req, res);
    if (p === '/auth/callback' && req.method === 'GET') return limited(req) ? json(res, 429, { error: 'slow down' }) : await callback(req, res, url.searchParams);
    if (p === '/auth/logout' && req.method === 'POST') {
      if (!sameOrigin(req)) return json(res, 403, { error: 'bad origin' });
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookie('tsrp_session', '', 0) });
    }
    if (p === '/api/me' && req.method === 'GET') {
      const u = currentUser(req);
      return json(res, 200, { available: true, configured: Boolean(CLIENT_ID && CLIENT_SECRET), signedIn: Boolean(u), user: u ? publicUser(u) : null });
    }
    if (p === '/api/settings' && req.method === 'POST') {
      const u = currentUser(req);
      if (!u) return json(res, 401, { error: 'not signed in' });
      if (!sameOrigin(req) || !/application\/json/.test(req.headers['content-type'] || '')) return json(res, 403, { error: 'bad request' });
      const body = JSON.parse(await readBody(req));
      u.settings = { ...DEFAULT_SETTINGS, ...(u.settings || {}) };
      for (const k of Object.keys(DEFAULT_SETTINGS)) if (typeof body[k] === 'boolean') u.settings[k] = body[k];
      saveUsers();
      return json(res, 200, { ok: true, settings: u.settings });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method not allowed' });
    return serveStatic(req, res, p);
  } catch (e) {
    console.error('[web] error:', e.message);
    if (!res.headersSent) json(res, 400, { error: 'bad request' }); else res.end();
  }
}).listen(PORT, () => {
  console.log(`[web] TSRP website running at ${BASE}`);
  console.log(`[web] Discord sign-in: ${CLIENT_ID && CLIENT_SECRET ? 'configured' : 'NOT configured (set CLIENT_ID and DISCORD_CLIENT_SECRET in .env)'}`);
  console.log(`[web] OAuth redirect URI to add in the Developer Portal: ${REDIRECT_URI}`);
});

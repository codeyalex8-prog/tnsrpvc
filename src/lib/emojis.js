// Looks up the white custom emojis in your server (and the bot's own application emojis).
// Each key tries: EMOJI_<KEY> env override -> the key as an emoji name -> aliases.
// There are NO coloured unicode fallbacks: if a white emoji isn't found, nothing is shown.
// Run /emojis in Discord to see every key and what the bot matched.
// Extra white emojis provided by the owner (used as part of the pool). Add more IDs here or in EMOJI_EXTRA_IDS=id,id,...
const EXTRA_IDS = ['1571979676862259401', '1571979659430862970', '1571979663914311851', '1571979686412820591', '1571979716880244776', '1571979718431866950', '1571979727491563640', '1571979668909981777', '1571979665617195068', '1571979673829642420', '1571979675545239603', '1571979657581039847', '1571979715051528374', '1571979696885858475'];
const cache = new Map();
const assigned = new Map();   // key -> a unique unused emoji, so keys never all collapse onto the same few icons
const norm = new Map(); // simplified name -> emoji, so "Verify_White", "white-verify", "verify2" all match "verify"
const simplify = (n) => n.toLowerCase().replace(/(white|wht)/g, '').replace(/[^a-z0-9]/g, '').replace(/\d+$/, '');

const ALIASES = {
  dashboard: ['dashboard', 'home', 'panel'],
  rules: ['rules', 'guidelines', 'regulations', 'bookbookmark', 'book', 'bookmark'],
  links: ['links', 'link', 'paperplane', 'plane', 'send'],
  departments: ['departments', 'department', 'badge', 'building'],
  sale: ['sale', 'tag', 'pricetag', 'price', 'deal', 'onsale'],
  discord: ['discord', 'chat', 'message', 'bubble', 'speech'],
  game: ['game', 'controller', 'gamepad', 'joystick', 'roblox', 'play'],
  apply: ['apply', 'application', 'form', 'pen', 'pencil', 'clipboard'],
  general: ['general', 'help', 'question', 'info', 'chat'],
  management: ['management', 'crown', 'owner', 'manager', 'staff'],
  assistance: ['assistance', 'tickets', 'ticket', 'support', 'contact', 'switch'],
  sessions: ['sessions', 'session', 'logo', 'tsrp'],
  market: ['market', 'marketplace', 'moneybag', 'shop', 'store'],
  user: ['user', 'person', 'profile', 'member'],
  pin: ['pin', 'pushpin', 'info'],
  players: ['players', 'person', 'user'],
  queue: ['queue', 'calendar', 'clock', 'time'],
  staff: ['staff', 'shield', 'moderator', 'controls'],
  online: ['wifi', 'online', 'signal'],
  wave: ['wave', 'hello', 'waving'],
  bell: ['bell', 'notification', 'ping'],
  claim: ['claim', 'gift', 'check', 'tick'],
  close: ['close', 'lock', 'locked'],
  request: ['request', 'question'],
  escalate: ['escalate', 'arrowup', 'up'],
  check: ['check', 'tick', 'success', 'yes'],
  cross: ['cross', 'fail', 'error', 'no'],
  ban: ['ban', 'hammer'],
  mod: ['mod', 'moderation', 'shield'],
  update: ['update', 'updates', 'announcement', 'megaphone'],
  changes: ['changes', 'new', 'sparkles'],
  career: ['career', 'clipboard', 'application'],
  resources: ['resources', 'paperclip', 'attachment'],
  misc: ['misc', 'paperplane', 'plane'],
  cart: ['cart', 'purchase', 'bag', 'gift'],
  warn: ['warn', 'warning', 'alert'],
  verify: ['verify', 'verified', 'verification', 'checkmark', 'check', 'tick', 'shield'],
  maintenance: ['maintenance', 'wrench', 'tools', 'gear', 'settings', 'warn', 'warning', 'alert'],
  merch: ['merch', 'shirt', 'tshirt', 'hanger', 'bag', 'cart', 'shop', 'market'],
  tos: ['tos', 'terms', 'document', 'scroll', 'file', 'rules', 'book', 'guidelines', 'paperclip'],
  roblox: ['roblox', 'robux', 'profile', 'user'],
  done: ['done', 'complete', 'claim', 'check', 'tick'],
  profile: ['profile', 'user', 'person', 'member'],
  history: ['history', 'mod', 'moderation', 'shield'],
  created: ['created', 'calendar', 'clock', 'time', 'queue'],
  friends: ['friends', 'friend', 'players', 'user'],
  tickets: ['tickets', 'ticket', 'assistance', 'support'],
  owner: ['owner', 'owners', 'crown', 'king', 'staff', 'shield'],
  ai: ['ai', 'robot', 'brain', 'bot', 'sparkles', 'mod', 'shield'],
  strike: ['strike', 'strikes', 'flag', 'warn', 'warning', 'mod'],
  refresh: ['refresh', 'reload', 'sync', 'retry', 'update'],
  backup: ['backup', 'save', 'download', 'disk', 'file', 'document'],
  power: ['power', 'restart', 'shutdown', 'off', 'maintenance', 'warn'],
  dm: ['dm', 'message', 'mail', 'envelope', 'send', 'paperplane'],
  list: ['list', 'lists', 'menu', 'clipboard', 'document', 'file'],
  add: ['add', 'plus', 'new', 'check'],
  remove: ['remove', 'minus', 'delete', 'trash', 'cross'],
  lock: ['lock', 'locked', 'close'],
  unlock: ['unlock', 'unlocked', 'open'],
  jail: ['jail', 'prison', 'cuffs', 'handcuffs', 'mod', 'shield'],
  settings: ['settings', 'gear', 'cog', 'config', 'maintenance', 'staff'],
  say: ['say', 'chat', 'message', 'megaphone', 'update'],
  kick: ['kick', 'boot', 'door', 'exit'],
  timeout: ['timeout', 'mute', 'clock', 'hourglass', 'timer'],
  purge: ['purge', 'broom', 'clean', 'trash', 'bin'],
  slowmode: ['slowmode', 'slow', 'snail', 'turtle'],
  role: ['role', 'roles', 'tag', 'label', 'badge'],
  release: ['release', 'unjail', 'free', 'unlock', 'open'],
  immune: ['immune', 'shield', 'protect', 'protected'],
  test: ['test', 'flask', 'beaker', 'lab', 'experiment'],
  lookup: ['lookup', 'search', 'magnifier', 'find'],
  word: ['word', 'words', 'text', 'abc', 'quote'],
  limit: ['limit', 'gauge', 'meter', 'speed', 'counter'],
  engine: ['engine', 'cpu', 'chip', 'computer', 'pc'],
  home: ['home', 'house', 'dashboard'],
  profile2: ['avatar', 'picture', 'image', 'camera'],
  nick: ['nick', 'nickname', 'name', 'tag', 'idcard'],
  about: ['about', 'info', 'information', 'pin'],
  status2: ['online', 'status', 'wifi', 'signal'],
  restart: ['restart', 'reload', 'repeat', 'loop'],
  shutdown: ['shutdown', 'power', 'off', 'poweroff'],
  errors: ['errors', 'bug', 'error', 'fail', 'cross'],
  boost: ['boost', 'rocket', 'bolt', 'lightning', 'fire'],
  vote: ['vote', 'poll', 'thumbs', 'thumbsup'],
  join: ['join', 'enter', 'login', 'arrow'],
  yt: ['youtube', 'video', 'play'],
  social: ['twitter', 'social', 'share', 'x'],
  giveaway: ['giveaway', 'gift', 'present', 'prize'],
  prize: ['prize', 'gift', 'present', 'trophy'],
  winners: ['winners', 'winner', 'trophy', 'cheers', 'party', 'confetti'],
  enter: ['enter', 'paperplane', 'plane', 'send', 'arrow'],
  arrow: ['arrow', 'forward', 'next', 'right', 'share'],
  thumbs: ['thumbs', 'thumbsup', 'like', 'vote', 'yes'],
  star: ['star', 'favorite', 'favourite', 'rating'],
  swords: ['swords', 'sword', 'crossedswords', 'fight', 'strike'],
  search: ['search', 'magnifier', 'find', 'whois', 'user'],
};

const appIds = new Set();   // the bot's own application emojis (always allowed in the pool)
async function load(client) {
  cache.clear(); norm.clear(); appIds.clear();
  try {
    const app = await client.application.emojis.fetch();
    app.forEach((e) => { cache.set(e.name.toLowerCase(), e); appIds.add(e.id); });
  } catch { /* application emojis unavailable */ }
  for (const g of client.guilds.cache.values()) {
    try {
      const all = await g.emojis.fetch();
      all.forEach((e) => { if (!cache.has(e.name.toLowerCase())) cache.set(e.name.toLowerCase(), e); });
    } catch { /* ignore */ }
  }
  for (const [name, e] of cache) { const k = simplify(name); if (k && !norm.has(k)) norm.set(k, e); }
  const have = new Set([...cache.values()].map((e) => e.id));
  const extra = [...EXTRA_IDS, ...(process.env.EMOJI_EXTRA_IDS || '').split(',').map((x) => x.trim()).filter(Boolean)];
  extra.forEach((id, n) => { if (!have.has(id)) cache.set(`extra${n + 1}`, { id, name: `extra${n + 1}`, animated: false }); });
  console.log(`[emojis] ${cache.size} custom emojis available (${extra.length} extra)`);
}

const parseRaw = (s) => {
  const m = /^<(a?):(\w+):(\d+)>$/.exec(s);
  return m ? { animated: !!m[1], name: m[2], id: m[3] } : null;
};

const db_ = () => require('./db');
function strict(key) {
  const names = [key, ...(ALIASES[key] || []).slice(0, 3)].map((n) => n.toLowerCase());
  for (const n of names) if (cache.has(n)) return cache.get(n);
  for (const n of names) { const hit = norm.get(simplify(n)); if (hit) return hit; }
  return null;
}
// every key with no real name match gets its own unused emoji from the pool (so the panels use ALL your emojis)
function assign() {
  assigned.clear();
  const used = new Set();
  for (const k of Object.keys(ALIASES)) { const h = strict(k); if (h) used.add(h.id); }
  const pool = [...cache.values()].filter((e) => !used.has(e.id) && !/^(tsrp|logo|msu|michigan)/i.test(e.name));
  let n = 0;
  for (const k of Object.keys(ALIASES)) { if (!strict(k) && n < pool.length) assigned.set(k, pool[n++]); }
  console.log(`[emojis] ${used.size} keys matched by name, ${assigned.size} assigned from the unused pool (${Math.max(0, pool.length - n)} left)`);
}

function lookup(key) {
  const override = process.env[`EMOJI_${key.toUpperCase()}`]?.trim();
  if (override) {
    const raw = parseRaw(override);
    if (raw) return raw;
    const hit = cache.get(override.toLowerCase());
    if (hit) return hit;
    if (!/^[a-z0-9_]+$/i.test(override)) return override; // plain unicode
  }
  if (FIXED[key]) return { id: FIXED[key], name: key, animated: false };
  const mid = (db_().getSetting('emojiMap') || {})[key]; const mapped = mid && byId(mid); if (mapped) return mapped;   // placed by the AI (/ownerpanel > System)
  const st = strict(key); if (st) return st;
  const names = [key, ...(ALIASES[key] || [])].map((n) => n.toLowerCase());
  for (const n of names) if (cache.has(n)) return cache.get(n);
  for (const n of names) { const hit = norm.get(simplify(n)); if (hit) return hit; }
  for (const n of names) {
    if (n.length < 4) continue;
    for (const [name, e] of cache) if (inPool(e) && name.includes(n)) return e;   // loose match: only white / bot emojis, never a coloured one
  }
  return null;
}

// ---- the pool: ONLY your white emojis. Used for every button / dropdown that has no name match, and for de-duplicating. ----
// white = bot application emojis + EXTRA_IDS + server emojis with "white"/"wht" in the name (set EMOJI_POOL=all to allow every server emoji).
// Emojis with a fixed job. key -> emoji id (the verification emoji). They are kept out of the filler pool.
const FIXED = { verify: '1576024721168801922' };
const RESERVED = new Set(Object.values(FIXED));
const POOL_ALL = String(process.env.EMOJI_POOL || 'all').toLowerCase() !== 'white';   // default: every emoji in your server (EMOJI_POOL=white limits it to white ones)
function inPool(e) {
  if (!e || LOGO.test(e.name) || RESERVED.has(e.id)) return false;
  return POOL_ALL || appIds.has(e.id) || /^extra\d+$/.test(e.name) || /white|wht/i.test(e.name);
}
const pool = () => [...cache.values()].filter(inPool).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const hash = (s) => { let h = 5381; for (const ch of String(s)) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0; return h; };
// Name-based placement: finds the unused emoji whose NAME fits a button / option label (or its guessed key + aliases).
// No fit = null, so a button stays plain instead of getting a random picture.
const words = (s) => String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/white|wht/g, ' ').split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !/^\d+$/.test(w));
function matchFree(taken, label, keys = []) {
  const want = new Map();
  words(label).forEach((w) => want.set(w, 3));
  for (const k of keys) { words(k).forEach((w) => want.set(w, Math.max(want.get(w) || 0, 2.5))); (ALIASES[k] || []).forEach((a) => words(a).forEach((w) => { if (!want.has(w)) want.set(w, 1.5); })); }
  let best = null, bs = 0;
  for (const e of pool()) {
    if (taken.has(e.id)) continue;
    const ew = words(e.name); if (!ew.length) continue;
    let s = 0;
    for (const [w, wt] of want) for (const n of ew) {
      if (n === w) s = Math.max(s, wt);
      else if (n.length >= 4 && w.length >= 4 && (n.startsWith(w) || w.startsWith(n))) s = Math.max(s, wt * 0.7);
    }
    if (s > bs) { bs = s; best = e; }
  }
  return best ? { id: best.id, name: best.name, animated: !!best.animated } : null;
}
// the first pool emoji not in `taken`, starting at a spot picked from `seed` (same label -> same emoji every time). null = pool used up.
function pickFree(taken, seed) {
  const p = pool(); if (!p.length) return null;
  const start = hash(seed) % p.length;
  for (let n = 0; n < p.length; n++) { const e = p[(start + n) % p.length]; if (!taken.has(e.id)) return { id: e.id, name: e.name, animated: !!e.animated }; }
  return null;
}
// headings / text get an emoji too (EMOJI_IN_TEXT=false removes them). The de-duplicator in ui.js keeps them all different from the buttons.
const TEXT_ON = String(process.env.EMOJI_IN_TEXT || 'true').toLowerCase() !== 'false';

// ---- per-label slots: every different button label gets its own emoji (saved, so it stays the same after restarts) ----
const LOGO = /^(tsrp|logo|msu|michigan)/i;
const byId = (id) => [...cache.values()].find((e) => e.id === id) || null;
function slot(label) {
  const k = String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  if (!k || !cache.size) return null;
  const db = require('./db');
  const m = db.getSetting('emojiSlots') || {};
  let e = m[k] && byId(m[k]);
  if (!e) {
    const pool = [...cache.values()].filter((x) => !LOGO.test(x.name));
    if (!pool.length) return null;
    const use = new Map(pool.map((x) => [x.id, 0]));
    for (const id of Object.values(m)) if (use.has(id)) use.set(id, use.get(id) + 1);
    for (const x of assigned.values()) if (use.has(x.id)) use.set(x.id, use.get(x.id) + 1);
    pool.sort((a, b) => use.get(a.id) - use.get(b.id));
    e = pool[0]; db.setSetting('emojiSlots', { ...m, [k]: e.id });
  }
  return { id: e.id, name: e.name, animated: !!e.animated };
}
// true when a key has a REAL emoji in the server with that name (not just a pool pick)
const named = (key) => !!(process.env[`EMOJI_${key.toUpperCase()}`] || strict(key));
function resolve(key) { return lookup(key) || null; }
// must = true: if nothing matches the key, use any unused white / server emoji so the heading is never empty
function str(key, must = false) {
  if (!TEXT_ON) return '';
  let r = resolve(key);
  if (!r && must) r = pickFree(new Set(), key);
  if (!r) return '';
  return typeof r === 'string' ? r : `<${r.animated ? 'a' : ''}:${r.name}:${r.id}>`;
}
function btn(key) {
  const r = resolve(key);
  if (!r) return null;
  return typeof r === 'string' ? r : { id: r.id, name: r.name, animated: !!r.animated };
}
function describe() {   // used by /emojis, so it always shows the emoji even though text emojis are off
  return Object.keys(ALIASES).map((k) => { const r = resolve(k); return { key: k, shown: !r ? '' : typeof r === 'string' ? r : `<${r.animated ? 'a' : ''}:${r.name}:${r.id}>`, custom: !!r }; });
}
function all() { return [...cache.values()]; }

const isLogo = (e) => LOGO.test(e.name);
const keyList = () => Object.keys(ALIASES).map((k) => ({ key: k, hint: ALIASES[k].join(', ') }));
const hasOverride = (k) => !!process.env[`EMOJI_${k.toUpperCase()}`];
const hasMapped = (k) => { const id = (db_().getSetting('emojiMap') || {})[k]; return !!(id && byId(id)); };
const hasNamed = (k) => !!strict(k);
module.exports = { load, str, btn, describe, all, slot, named, byId, isLogo, keyList, hasOverride, hasMapped, hasNamed, pickFree, matchFree, pool, ALIASES };

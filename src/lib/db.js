const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', '..', 'data', 'db.json');
let data = { counters: {}, tickets: {}, warnings: {}, cases: 0, session: null, live: null, links: {}, queue: [], claims: {}, settings: {}, vote: null, panels: {}, history: {}, security: {}, jailed: {}, strikes: {}, tempbans: {}, giveaways: {} };

try {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  if (fs.existsSync(FILE)) data = { ...data, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
} catch (e) { console.error('[db] load failed', e); }

let timer = null;
function write() {
  try {
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, FILE);
  } catch (e) {
    console.error('[db] save failed', e);
    try { require('./alerts').error('Database save failed', e, { key: 'db-save', cooldown: 1800, body: 'Recent changes (links, queue, claims, moderation history) may not be saved. Check disk space and write permissions on the data folder.' }); } catch { /* ignore */ }
  }
}
function save() { clearTimeout(timer); timer = setTimeout(write, 150); }
function flush() { clearTimeout(timer); write(); }

module.exports = {
  path: FILE,
  flush,
  save,
  // ── security / prison (owner panel) ──
  sec() { return (data.security = data.security || {}); },
  jailed() { return (data.jailed = data.jailed || {}); },
  giveaways() { return (data.giveaways = data.giveaways || {}); },
  strikes() { return (data.strikes = data.strikes || {}); },
  tempbans() { return (data.tempbans = data.tempbans || {}); },
  nextNumber(type) { data.counters[type] = (data.counters[type] || 0) + 1; save(); return data.counters[type]; },
  addTicket(t) { data.tickets[t.channelId] = t; save(); },
  getTicket(channelId) { return data.tickets[channelId] || null; },
  updateTicket(channelId, patch) { if (data.tickets[channelId]) Object.assign(data.tickets[channelId], patch); save(); },
  openTickets(filter = () => true) { return Object.values(data.tickets).filter((t) => t.status === 'open' && filter(t)); },
  nextCase() { data.cases += 1; save(); return data.cases; },
  addWarning(userId, w) { (data.warnings[userId] ||= []).push(w); save(); },
  getWarnings(userId) { return data.warnings[userId] || []; },
  getSession() { return data.session; },
  setSession(s) { data.session = s; save(); },
  // ── Roblox links (one Discord <-> one Roblox) ──
  getLink(discordId) { return data.links[discordId] || null; },
  getLinkByRoblox(robloxId) {
    const hit = Object.entries(data.links).find(([, l]) => String(l.robloxId) === String(robloxId));
    return hit ? { discordId: hit[0], ...hit[1] } : null;
  },
  setLink(discordId, link) { data.links[discordId] = link; save(); },
  removeLink(discordId) { const had = !!data.links[discordId]; delete data.links[discordId]; save(); return had; },
  addHistory(userId, entry) { (data.history[userId] ||= []).push(entry); save(); },
  getHistory(userId) { return data.history[userId] || []; },
  ticketsBy(userId) { return Object.values(data.tickets).filter((t) => t.openerId === userId); },
  claimsOf(userId) { return Object.entries(data.claims).filter(([k]) => k.startsWith(`${userId}:`)).map(([k, v]) => ({ itemId: k.split(':')[1], ...v })); },
  allLinks() { return { ...data.links }; },
  // ── runtime settings (from /status), posted panels, session vote ──
  getSetting(key) { return data.settings[key]; },
  setSetting(key, value) { data.settings[key] = value; save(); },
  clearSetting(key) { delete data.settings[key]; save(); },
  getPanel(type) { return data.panels[type] || null; },
  setPanel(type, ref) { data.panels[type] = ref; save(); },
  getVote() { return data.vote; },
  setVote(v) { data.vote = v; save(); },
  // ── Market queue + claimed purchases ──
  addQueue(entry) { const number = (data.counters.queue = (data.counters.queue || 0) + 1); const e = { number, status: 'pending', createdAt: Math.floor(Date.now() / 1000), ...entry }; data.queue.push(e); save(); return e; },
  getQueueEntry(number) { return data.queue.find((q) => q.number === Number(number)) || null; },
  pendingQueue() { return data.queue.filter((q) => q.status === 'pending'); },
  updateQueue(number, patch) { const q = data.queue.find((x) => x.number === Number(number)); if (q) Object.assign(q, patch); save(); return q || null; },
  hasClaim(userId, itemId) { return !!data.claims[`${userId}:${itemId}`]; },
  addClaim(userId, itemId, info = {}) { data.claims[`${userId}:${itemId}`] = { at: Math.floor(Date.now() / 1000), ...info }; save(); },
  getLive() { return data.live; },
  setLive(l) { data.live = l; save(); },
};

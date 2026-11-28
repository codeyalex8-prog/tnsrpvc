// Staff alerts (CHANNEL_ALERTS). Crashes, command errors, Roblox / ER:LC outages, permission problems,
// failed log posts, Discord disconnects, failed backups and the startup report all end up here.
// Safe by design: an alert can never throw, the same alert is rate-limited (cooldown) and secrets are scrubbed.
const cfg = require('../config');
const ui = require('./ui');
const E = require('./emojis');
const ping = require('./ping');
const { getChannel } = require('./channels');

let client = null;
const seen = new Map();   // key -> { last, suppressed }
const sentAt = [];        // timestamps of the last minute (flood guard: max 10 / minute)
const svc = {};           // service health: name -> { fails, down, since, lastError }
const FAILS_BEFORE_DOWN = 3;

const COLORS = { error: 0xed4245, warn: 0xfee75c, info: undefined };
const ICON = { error: 'cross', warn: 'warn', info: 'check' };
const LABEL = { error: 'Error', warn: 'Warning', info: 'Notice' };
const SECRETS = ['DISCORD_TOKEN', 'ERLC_SERVER_KEY', 'ROVER_API_KEY', 'BLOXLINK_API_KEY'];

const clip = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
function scrub(text) {
  let t = String(text ?? '');
  for (const k of SECRETS) { const v = process.env[k]?.trim(); if (v) t = t.split(v).join('[hidden]'); }
  return t;
}
const dur = (ms) => { const s = Math.round(ms / 1000); return s < 90 ? `${s}s` : s < 5400 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`; };

function init(c) { client = c; }

// Returns true if an alert was actually posted.
async function send({ level = 'error', title, body = '', error = null, key = title, cooldown = 600, pingStaff = level === 'error', force = false }) {
  (level === 'error' ? console.error : console.warn)(`[alert:${level}] ${title}`, error?.stack || error || body || '');
  try {
    const now = Date.now();
    const s = seen.get(key) || { last: 0, suppressed: 0 };
    while (sentAt.length && now - sentAt[0] > 60000) sentAt.shift();
    if (!force && (now - s.last < cooldown * 1000 || sentAt.length >= 10)) { s.suppressed += 1; seen.set(key, s); return false; }
    const ch = client ? await getChannel(client, 'CHANNEL_ALERTS') : null;
    if (!ch) return false;
    const more = s.suppressed; s.last = now; s.suppressed = 0; seen.set(key, s); sentAt.push(now);
    const detail = error ? `\n\`\`\`\n${clip(scrub(error.stack || error.message || error), 900).replace(/```/g, "'''")}\n\`\`\`` : '';
    const t = Math.floor(now / 1000);
    const c = ui.card({ color: COLORS[level] })
      .text(`## ${E.str(ICON[level])} ${LABEL[level]}: ${title}\n${clip(scrub(body), 1200)}${detail}`)
      .sep()
      .text(`-# <t:${t}:F> · <t:${t}:R>${more ? ` · happened ${more} more time(s) since the last alert` : ''}`);
    await ch.send(ui.payload(c, { top: [pingStaff ? ping.parse(cfg.env('ALERT_PING')) : ''], mentions: ping.mentions }));
    return true;
  } catch (e) { console.error('[alerts] could not send alert:', e.message); return false; }
}

const error = (title, err, opts = {}) => send({ level: 'error', title, error: err instanceof Error ? err : new Error(String(err)), ...opts });
const warn = (title, body, opts = {}) => send({ level: 'warn', title, body, ...opts });
const info = (title, body, opts = {}) => send({ level: 'info', title, body, ...opts });

// Report the result of every call to an outside service. After 3 failures in a row it alerts "down",
// and when a call succeeds again it alerts "recovered" (with how long it was down).
function health(name, ok, detail = '') {
  const s = (svc[name] ||= { fails: 0, down: false, since: null, lastError: null });
  if (ok) {
    s.fails = 0;
    if (s.down) { const was = Date.now() - s.since; s.down = false; s.since = null; info(`${name} recovered`, `${name} is responding again. It was unreachable for about ${dur(was)}.`, { key: `up:${name}`, cooldown: 0 }); }
    return;
  }
  s.fails += 1; s.lastError = detail;
  if (!s.down && s.fails >= FAILS_BEFORE_DOWN) {
    s.down = true; s.since = Date.now();
    warn(`${name} appears to be down`, `${s.fails} requests in a row failed (${detail || 'no response'}). Verification, /whois, market claims and live session counts may not work until it recovers. I will post here when it is back.`, { key: `down:${name}`, cooldown: 0 });
  }
}
const services = () => JSON.parse(JSON.stringify(svc));

module.exports = { init, send, error, warn, info, health, services, scrub };

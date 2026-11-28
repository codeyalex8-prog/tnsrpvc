// Optional live counts from the ER:LC server API. Without ERLC_SERVER_KEY everything shows "N/A".
const cfg = require('../config');
const BASE = 'https://api.policeroleplay.community/v1';

const alerts = require('./alerts');

async function get(path) {
  let r;
  try { r = await fetch(BASE + path, { headers: { 'server-key': cfg.env('ERLC_SERVER_KEY') }, signal: AbortSignal.timeout(8000) }); }
  catch (e) { alerts.health('ER:LC API', false, e.message); throw e; }
  alerts.health('ER:LC API', r.ok, `HTTP ${r.status}`);
  if (r.status === 401 || r.status === 403) alerts.warn('ER:LC server key rejected', 'The ER:LC API refused ERLC_SERVER_KEY, so live player / queue / staff counts will show N/A. Check the key in .env.', { key: 'erlc-key', cooldown: 3600 });
  if (!r.ok) throw new Error(`ERLC ${path} ${r.status}`);
  return r.json();
}

async function stats() {
  if (!cfg.env('ERLC_SERVER_KEY')) return null;
  const [players, queue] = await Promise.all([get('/server/players'), get('/server/queue')]);
  return {
    players: Array.isArray(players) ? players.length : null,
    queue: Array.isArray(queue) ? queue.length : null,
    staff: Array.isArray(players) ? players.filter((p) => p.Permission && p.Permission !== 'Normal').length : null,
  };
}
module.exports = { stats };

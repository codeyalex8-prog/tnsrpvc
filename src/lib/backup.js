// Daily backup of data/db.json (Roblox links, queue, claims, moderation history, settings).
// Keeps the newest BACKUP_KEEP copies in data/backups/ and, if CHANNEL_BACKUPS is set, posts the file there too
// (use a private staff channel - it contains Discord IDs and linked Roblox accounts). Failures alert staff.
const fs = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');
const alerts = require('./alerts');
const { getChannel } = require('./channels');

const DIR = path.join(path.dirname(db.path), 'backups');
let last = null;

const newest = () => {
  try { return fs.readdirSync(DIR).filter((f) => f.startsWith('db-')).map((f) => ({ f, t: fs.statSync(path.join(DIR, f)).mtimeMs })).sort((a, b) => b.t - a.t)[0] || null; } catch { return null; }
};

async function run(client) {
  try {
    db.flush();
    fs.mkdirSync(DIR, { recursive: true });
    const name = `db-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}.json`;
    fs.copyFileSync(db.path, path.join(DIR, name));
    const keep = Math.max(1, Number(cfg.env('BACKUP_KEEP', 14)));
    const all = fs.readdirSync(DIR).filter((f) => f.startsWith('db-')).sort();
    for (const old of all.slice(0, Math.max(0, all.length - keep))) fs.unlinkSync(path.join(DIR, old));
    last = Date.now();
    const ch = await getChannel(client, 'CHANNEL_BACKUPS');
    if (ch) {
      const size = (fs.statSync(db.path).size / 1024).toFixed(1);
      const c = ui.card().text(`## ${E.str('check')} Database Backup\n**File:** \`${name}\` · ${size} KB · <t:${Math.floor(Date.now() / 1000)}:R>`).file(name);
      await ch.send(ui.payload(c, { files: [new AttachmentBuilder(db.path, { name })] }));
    }
    return { ok: true, name };
  } catch (e) {
    alerts.error('Database backup failed', e, { key: 'backup', cooldown: 3600 });
    return { ok: false };
  }
}

// checks every 3 hours; backs up when the newest copy is older than 24h (so restarts never skip or double up)
function start(client) {
  const due = () => { const n = newest(); return !n || Date.now() - n.t > 24 * 3600 * 1000; };
  const tick = () => { if (due()) run(client); };
  setTimeout(tick, 60 * 1000);
  setInterval(tick, 3 * 3600 * 1000);
}

const lastBackup = () => last || newest()?.t || null;

module.exports = { run, start, lastBackup };

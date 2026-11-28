// Bot visibility (online / idle / do not disturb / invisible), activity and profile. Controlled from the owner panel.
// Saved in data/db.json (settings.presence) so it survives restarts. Default = the original TSRP status.
const { ActivityType, PresenceUpdateStatus } = require('discord.js');
const cfg = require('../config');
const db = require('./db');

const STATUS = { online: PresenceUpdateStatus.Online, idle: PresenceUpdateStatus.Idle, dnd: PresenceUpdateStatus.DoNotDisturb, invisible: PresenceUpdateStatus.Invisible };
const TYPE = { playing: ActivityType.Playing, watching: ActivityType.Watching, listening: ActivityType.Listening, competing: ActivityType.Competing, custom: ActivityType.Custom };
const TYPE_LABEL = { playing: 'Playing', watching: 'Watching', listening: 'Listening to', competing: 'Competing in', custom: 'Custom status' };
const DEFAULT = () => ({ status: 'dnd', type: 'watching', text: `${cfg.short} | Stand Firm. Serve Proud.` });

const P = () => ({ ...DEFAULT(), ...(db.getSetting('presence') || {}) });
function fill(text, client) {
  const g = client.guilds.cache.get(cfg.guildId);
  return String(text).replace(/\{members\}/g, String(g?.memberCount ?? 0)).replace(/\{tickets\}/g, String(db.openTickets().length)).replace(/\{queue\}/g, String(db.pendingQueue().length));
}
function apply(client) {
  const p = P();
  const activity = p.text
    ? (p.type === 'custom' ? { name: 'custom', state: fill(p.text, client).slice(0, 128), type: ActivityType.Custom } : { name: fill(p.text, client).slice(0, 128), type: TYPE[p.type] ?? ActivityType.Watching })
    : null;
  client.user.setPresence({ status: STATUS[p.status] || PresenceUpdateStatus.DoNotDisturb, activities: activity ? [activity] : [] });
}
function set(client, patch) { db.setSetting('presence', { ...P(), ...patch }); apply(client); }
function reset(client) { db.clearSetting('presence'); apply(client); }
const describe = (client) => {
  const p = P();
  return `**Visibility:** ${p.status} · **Activity:** ${p.text ? `${TYPE_LABEL[p.type]} \`${fill(p.text, client).slice(0, 60)}\`` : 'none'}`;
};

// ---- profile ----
async function image(url) {
  if (!/^https:\/\/\S+$/i.test(url)) throw new Error('Use a direct https image link.');
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not download that image (${r.status}).`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 8 * 1024 * 1024) throw new Error('That image is over 8 MB.');
  return buf;
}
const setUsername = (client, v) => client.user.setUsername(v);
async function setAvatar(client, url) { await client.user.setAvatar(await image(url)); }
async function setNickname(client, v) { const g = await client.guilds.fetch(cfg.guildId); await g.members.me.setNickname(v || null); }
const setAbout = (client, v) => client.application.edit({ description: v });

module.exports = { P, apply, set, reset, describe, STATUS, TYPE_LABEL, setUsername, setAvatar, setNickname, setAbout, effectiveStatus: () => P().status };

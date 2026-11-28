// Moderation actions that are not tied to a slash command interaction (used by the owner panel).
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');
const perms = require('./perms');
const ML = require('./modlog');

const dmCard = (user, title, reason, extra = '') => user.send(ui.payload(ui.card().text(`## ${E.str('warn')} ${title}\n**Reason:** ${reason}${extra ? `\n${extra}` : ''}`))).catch(() => {});
const guildOf = (client) => client.guilds.fetch(cfg.guildId);
async function target(client, uid) {
  const g = await guildOf(client);
  const member = await g.members.fetch(uid).catch(() => null);
  const user = member?.user || await client.users.fetch(uid).catch(() => null);
  return { g, member, user };
}
const protectedTarget = (g, uid) => perms.isOwner(uid) || uid === g.ownerId || uid === g.client.user.id;
const done = (ok, text) => ({ ok, text });

async function ban(client, by, uid, reason, days = 0) {
  const { g, member, user } = await target(client, uid);
  if (!user) return done(false, 'No user with that ID.');
  if (protectedTarget(g, uid)) return done(false, 'That user is protected (owner / server owner / this bot).');
  if (member && !member.bannable) return done(false, 'I cannot ban that member (their role is above mine).');
  await dmCard(user, `You were banned from ${cfg.serverName}`, reason);
  await g.members.ban(uid, { reason: `Owner panel (${by}): ${reason}`, deleteMessageSeconds: Math.min(7, days) * 86400 });
  const r = await ML.record(client, { action: 'ban', modId: by, user, reason });
  return done(true, `Banned **${user.tag}**. Case #${r.id}`);
}
async function unban(client, by, uid, reason) {
  const g = await guildOf(client);
  try { await g.members.unban(uid, `Owner panel (${by}): ${reason}`); } catch { return done(false, 'That user is not banned (or the ID is invalid).'); }
  delete db.tempbans()[uid]; db.save();
  const r = await ML.record(client, { action: 'unban', modId: by, user: { id: uid }, reason });
  return done(true, `Unbanned <@${uid}>. Case #${r.id}`);
}
async function kick(client, by, uid, reason) {
  const { g, member, user } = await target(client, uid);
  if (!member) return done(false, 'That member is not in the server.');
  if (protectedTarget(g, uid)) return done(false, 'That user is protected.');
  if (!member.kickable) return done(false, 'I cannot kick that member (their role is above mine).');
  await dmCard(user, `You were kicked from ${cfg.serverName}`, reason);
  await member.kick(`Owner panel (${by}): ${reason}`);
  const r = await ML.record(client, { action: 'kick', modId: by, user, reason });
  return done(true, `Kicked **${user.tag}**. Case #${r.id}`);
}
function parseDuration(s) {
  const m = /^(\d+)\s*(s|m|h|d)$/i.exec(String(s).trim()); if (!m) return null;
  const ms = Number(m[1]) * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2].toLowerCase()];
  return ms > 0 && ms <= 28 * 864e5 ? ms : null;
}
async function timeout(client, by, uid, dur, reason) {
  const ms = parseDuration(dur); if (!ms) return done(false, 'Invalid duration. Use `30m`, `2h` or `7d` (max 28d).');
  const { g, member, user } = await target(client, uid);
  if (!member) return done(false, 'That member is not in the server.');
  if (protectedTarget(g, uid)) return done(false, 'That user is protected.');
  if (!member.moderatable) return done(false, 'I cannot timeout that member (their role is above mine).');
  await member.timeout(ms, `Owner panel (${by}): ${reason}`);
  const until = Math.floor((Date.now() + ms) / 1000);
  await dmCard(user, `You were timed out in ${cfg.serverName}`, reason, `**Until:** <t:${until}:f>`);
  const r = await ML.record(client, { action: 'timeout', modId: by, user, reason, extra: `**Until:** <t:${until}:f>` });
  return done(true, `Timed out **${user.tag}** until <t:${until}:f>. Case #${r.id}`);
}
async function untimeout(client, by, uid) {
  const { member, user } = await target(client, uid);
  if (!member || !member.moderatable) return done(false, 'I cannot modify that member.');
  await member.timeout(null, `Owner panel (${by}): timeout removed`);
  const r = await ML.record(client, { action: 'untimeout', modId: by, user, reason: 'Timeout removed' });
  return done(true, `Timeout removed for **${user.tag}**. Case #${r.id}`);
}
async function warn(client, by, uid, reason) {
  const { user } = await target(client, uid);
  if (!user) return done(false, 'No user with that ID.');
  const r = await ML.record(client, { action: 'warn', modId: by, user, reason });
  db.addWarning(uid, { caseId: r.id, modId: by, reason, at: Math.floor(Date.now() / 1000) });
  await dmCard(user, `You were warned in ${cfg.serverName}`, reason);
  return done(true, `Warned **${user.tag}**. Case #${r.id} · ${db.getWarnings(uid).length} warning(s) total.`);
}
async function purge(channel, n) {
  const d = await channel.bulkDelete(Math.min(100, Math.max(1, n)), true).catch(() => null);
  return d ? done(true, `Deleted ${d.size} message(s). (Messages older than 14 days cannot be bulk deleted.)`) : done(false, 'Could not delete messages here.');
}
async function lock(client, chId, on) {
  const g = await guildOf(client); const ch = await g.channels.fetch(chId).catch(() => null);
  if (!ch?.permissionOverwrites) return done(false, 'Channel not found.');
  await ch.permissionOverwrites.edit(g.roles.everyone, { SendMessages: on ? false : null }).catch((e) => { throw e; });
  return done(true, `${on ? 'Locked' : 'Unlocked'} <#${ch.id}>.`);
}
async function slowmode(client, chId, secs) {
  const g = await guildOf(client); const ch = await g.channels.fetch(chId).catch(() => null);
  if (!ch?.setRateLimitPerUser) return done(false, 'Channel not found.');
  await ch.setRateLimitPerUser(Math.min(21600, Math.max(0, secs)));
  return done(true, `Slowmode in <#${ch.id}> is now **${secs}s**.`);
}
async function role(client, by, uid, rid, add) {
  const { g, member } = await target(client, uid);
  const r = await g.roles.fetch(rid).catch(() => null);
  if (!member || !r) return done(false, !member ? 'That member is not in the server.' : 'Role not found.');
  if (r.position >= g.members.me.roles.highest.position) return done(false, 'That role is above my highest role.');
  await (add ? member.roles.add(r, `Owner panel (${by})`) : member.roles.remove(r, `Owner panel (${by})`));
  return done(true, `${add ? 'Gave' : 'Removed'} <@&${r.id}> ${add ? 'to' : 'from'} <@${uid}>.`);
}

module.exports = { ban, unban, kick, timeout, untimeout, warn, purge, lock, slowmode, role };

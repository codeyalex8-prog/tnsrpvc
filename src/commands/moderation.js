const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const cfg = require('../config');
const db = require('../lib/db');
const ui = require('../lib/ui');
const E = require('../lib/emojis');
const perms = require('../lib/perms');
const { getChannel } = require('../lib/channels');

const EPH = { flags: MessageFlags.Ephemeral };
const deny = (i, group) => i.reply(ui.notice('No permission', `You need the **${group}** role to use this command.`, { emoji: 'cross' }));
const done = (i, title, body, emoji = 'check') => i.editReply(ui.edit(ui.notice(title, body, { emoji, ephemeral: false })));
const fail = (i, body) => i.reply(ui.notice('Cannot do that', body, { emoji: 'cross' }));

// moderator must outrank the target (owners bypass)
function outranks(i, target) {
  if (perms.isOwner(i.user.id) || !target) return true;
  if (perms.isOwner(target.id) || target.id === i.guild.ownerId || target.id === i.user.id) return false;
  return i.member.roles.highest.position > target.roles.highest.position;
}

async function record(i, action, user, reason, extra = '') {
  const id = db.nextCase();
  db.addHistory(user.id, { caseId: id, action, reason, modId: i.user.id, at: Math.floor(Date.now() / 1000) });
  const ch = await getChannel(i.client, 'CHANNEL_MOD_LOGS');
  if (ch) {
    const c = ui.card().text(`## ${E.str(action === 'ban' ? 'ban' : 'mod')} Case #${id} — ${action}\n**User:** <@${user.id}> (\`${user.id}\`)\n**Moderator:** ${i.user} (\`${i.user.id}\`)\n**Reason:** ${reason}${extra ? `\n${extra}` : ''}`);
    await ch.send(ui.payload(c)).catch((e) => require('../lib/alerts').warn('Could not post a moderation log', `Posting to CHANNEL_MOD_LOGS failed (${e.message}). Case #${id} was still recorded.`, { key: 'log:mod', cooldown: 1800 }));
  }
  return id;
}

async function dm(user, title, reason, extra = '') {
  const c = ui.card().text(`## ${E.str('warn')} ${title}\n**Reason:** ${reason}${extra ? `\n${extra}` : ''}`);
  await user.send(ui.payload(c)).catch(() => {});
}

const reasonOpt = (o) => o.setName('reason').setDescription('Reason').setRequired(true).setMaxLength(400);
const userOpt = (o) => o.setName('user').setDescription('User').setRequired(true);
const base = (name, desc) => new SlashCommandBuilder().setName(name).setDescription(desc).setDMPermission(false);

function parseDuration(s) {
  const m = /^(\d+)\s*(s|m|h|d)$/i.exec(s.trim());
  if (!m) return null;
  const ms = Number(m[1]) * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2].toLowerCase()];
  return ms > 0 && ms <= 28 * 864e5 ? ms : null;
}

module.exports = [
  {
    data: base('ban', 'Ban a user').addUserOption(userOpt).addStringOption(reasonOpt)
      .addIntegerOption((o) => o.setName('delete_days').setDescription('Days of messages to delete (0-7)').setMinValue(0).setMaxValue(7)),
    async execute(i) {
      if (!perms.has(i.member, 'ban')) return deny(i, 'ban');
      const user = i.options.getUser('user', true); const reason = i.options.getString('reason', true);
      const m = await i.guild.members.fetch(user.id).catch(() => null);
      if (!outranks(i, m) || (m && !m.bannable)) return fail(i, 'You (or I) cannot ban that user.');
      await i.deferReply(EPH);
      await dm(user, `You were banned from ${cfg.serverName}`, reason);
      await i.guild.members.ban(user.id, { reason: `${i.user.tag}: ${reason}`, deleteMessageSeconds: (i.options.getInteger('delete_days') || 0) * 86400 });
      const id = await record(i, 'ban', user, reason);
      return done(i, 'User Banned', `<@${user.id}> was banned. Case #${id}`, 'ban');
    },
  },
  {
    data: base('unban', 'Unban a user').addStringOption((o) => o.setName('user_id').setDescription('User ID').setRequired(true)).addStringOption(reasonOpt),
    async execute(i) {
      if (!perms.has(i.member, 'ban')) return deny(i, 'ban');
      const id = i.options.getString('user_id', true).trim(); const reason = i.options.getString('reason', true);
      await i.deferReply(EPH);
      try { await i.guild.members.unban(id, `${i.user.tag}: ${reason}`); } catch { return done(i, 'Not banned', 'That user is not banned (or the ID is invalid).', 'cross'); }
      const c = await record(i, 'unban', { id }, reason);
      return done(i, 'User Unbanned', `<@${id}> was unbanned. Case #${c}`);
    },
  },
  {
    data: base('kick', 'Kick a user').addUserOption(userOpt).addStringOption(reasonOpt),
    async execute(i) {
      if (!perms.has(i.member, 'kick')) return deny(i, 'kick');
      const user = i.options.getUser('user', true); const reason = i.options.getString('reason', true);
      const m = await i.guild.members.fetch(user.id).catch(() => null);
      if (!m || !outranks(i, m) || !m.kickable) return fail(i, 'You (or I) cannot kick that user.');
      await i.deferReply(EPH);
      await dm(user, `You were kicked from ${cfg.serverName}`, reason);
      await m.kick(`${i.user.tag}: ${reason}`);
      const id = await record(i, 'kick', user, reason);
      return done(i, 'User Kicked', `<@${user.id}> was kicked. Case #${id}`);
    },
  },
  {
    data: base('timeout', 'Timeout a user').addUserOption(userOpt)
      .addStringOption((o) => o.setName('duration').setDescription('e.g. 30m, 2h, 7d (max 28d)').setRequired(true)).addStringOption(reasonOpt),
    async execute(i) {
      if (!perms.has(i.member, 'timeout')) return deny(i, 'timeout');
      const user = i.options.getUser('user', true); const reason = i.options.getString('reason', true);
      const ms = parseDuration(i.options.getString('duration', true));
      if (!ms) return fail(i, 'Invalid duration. Use something like `30m`, `2h` or `7d` (max 28d).');
      const m = await i.guild.members.fetch(user.id).catch(() => null);
      if (!m || !outranks(i, m) || !m.moderatable) return fail(i, 'You (or I) cannot timeout that user.');
      await i.deferReply(EPH);
      await m.timeout(ms, `${i.user.tag}: ${reason}`);
      const until = Math.floor((Date.now() + ms) / 1000);
      await dm(user, `You were timed out in ${cfg.serverName}`, reason, `**Until:** <t:${until}:f>`);
      const id = await record(i, 'timeout', user, reason, `**Until:** <t:${until}:f>`);
      return done(i, 'User Timed Out', `<@${user.id}> timed out until <t:${until}:f>. Case #${id}`);
    },
  },
  {
    data: base('untimeout', 'Remove a timeout').addUserOption(userOpt),
    async execute(i) {
      if (!perms.has(i.member, 'timeout')) return deny(i, 'timeout');
      const user = i.options.getUser('user', true);
      const m = await i.guild.members.fetch(user.id).catch(() => null);
      if (!m || !m.moderatable) return fail(i, 'I cannot modify that user.');
      await i.deferReply(EPH);
      await m.timeout(null, `${i.user.tag}: timeout removed`);
      const id = await record(i, 'untimeout', user, 'Timeout removed');
      return done(i, 'Timeout Removed', `<@${user.id}> can talk again. Case #${id}`);
    },
  },
  {
    data: base('warn', 'Warn a user').addUserOption(userOpt).addStringOption(reasonOpt),
    async execute(i) {
      if (!perms.has(i.member, 'warn')) return deny(i, 'warn');
      const user = i.options.getUser('user', true); const reason = i.options.getString('reason', true);
      await i.deferReply(EPH);
      const id = await record(i, 'warn', user, reason);
      db.addWarning(user.id, { caseId: id, modId: i.user.id, reason, at: Math.floor(Date.now() / 1000) });
      await dm(user, `You were warned in ${cfg.serverName}`, reason);
      return done(i, 'User Warned', `<@${user.id}> was warned. Case #${id} • ${db.getWarnings(user.id).length} total warning(s).`, 'warn');
    },
  },
  {
    data: base('warnings', 'View a user\'s warnings').addUserOption(userOpt),
    async execute(i) {
      if (!perms.has(i.member, 'warn')) return deny(i, 'warn');
      const user = i.options.getUser('user', true);
      const w = db.getWarnings(user.id);
      const body = w.length ? w.slice(-15).map((x) => `**#${x.caseId}** • <t:${x.at}:d> • <@${x.modId}>\n${x.reason}`).join('\n\n') : 'No warnings on record.';
      return i.reply(ui.payload(ui.card().text(`## ${E.str('mod')} Warnings — ${user.username} (${w.length})`).sep().text(body), { ephemeral: true }));
    },
  },
  {
    data: base('purge', 'Bulk delete messages').addIntegerOption((o) => o.setName('amount').setDescription('1-100').setRequired(true).setMinValue(1).setMaxValue(100)),
    async execute(i) {
      if (!perms.has(i.member, 'purge')) return deny(i, 'purge');
      await i.deferReply(EPH);
      const deleted = await i.channel.bulkDelete(i.options.getInteger('amount', true), true).catch(() => null);
      return done(i, 'Purged', deleted ? `Deleted ${deleted.size} message(s). (Messages older than 14 days can't be bulk deleted.)` : 'Could not delete messages here.', deleted ? 'check' : 'cross');
    },
  },
];

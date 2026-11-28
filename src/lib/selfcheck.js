// Startup / on-demand self check: finds the mistakes that otherwise only show up when a member hits them
// (wrong channel ID, bot can't send there, role above the bot, missing permissions, unfinished market items).
const { PermissionFlagsBits: P, ChannelType } = require('discord.js');
const cfg = require('../config');
const content = require('../content');

const SEND_CHANNELS = ['CHANNEL_TRANSCRIPTS', 'CHANNEL_MOD_LOGS', 'CHANNEL_SECURITY_LOGS', 'CHANNEL_MARKET_LOGS', 'CHANNEL_MARKET_QUEUE', 'CHANNEL_SESSIONS', 'CHANNEL_SESSION_ANNOUNCE', 'CHANNEL_SESSION_VOTE', 'CHANNEL_UPDATES', 'CHANNEL_WELCOME', 'CHANNEL_ALERTS', 'CHANNEL_BACKUPS'];
const LINK_CHANNELS = ['CHANNEL_REGULATIONS', 'CHANNEL_LINKS', 'CHANNEL_DEPARTMENTS', 'CHANNEL_ASSISTANCE', 'CHANNEL_MARKETPLACE', 'CHANNEL_INFORMATION'];
const CATEGORIES = ['TICKET_CATEGORY_GENERAL', 'TICKET_CATEGORY_MANAGEMENT', 'TICKET_CATEGORY_MARKET'];
const ROLE_KEYS = ['STAFF', 'MANAGEMENT', 'ADMIN', 'ANNOUNCE', 'SESSION', 'BAN', 'KICK', 'TIMEOUT', 'WARN', 'PURGE', 'JAIL'].map((k) => `ROLE_${k}_IDS`);
const NEEDED = [['ManageRoles', 'Manage Roles'], ['ManageNicknames', 'Manage Nicknames'], ['ManageChannels', 'Manage Channels'], ['ManageMessages', 'Manage Messages'],
  ['ModerateMembers', 'Timeout Members'], ['BanMembers', 'Ban Members'], ['KickMembers', 'Kick Members']];

async function run(client) {
  const problems = [];
  const guild = await client.guilds.fetch(cfg.guildId).catch(() => null);
  if (!guild) return ['The bot is not in the server that GUILD_ID points to.'];
  await guild.roles.fetch().catch(() => {});
  const me = await guild.members.fetchMe().catch(() => null);
  if (!me) return ['I could not read my own member in the server.'];

  const missing = NEEDED.filter(([f]) => !me.permissions.has(P[f])).map(([, n]) => n);
  if (missing.length) problems.push(`Server permissions missing for my role: ${missing.join(', ')}.`);

  for (const key of SEND_CHANNELS) {
    const id = cfg.env(key); if (!id) continue;
    const ch = await client.channels.fetch(id).catch(() => null);
    if (!ch) { problems.push(`${key}: channel not found or I have no access.`); continue; }
    const perms = ch.permissionsFor?.(me);
    const lack = perms ? [['ViewChannel', 'View'], ['SendMessages', 'Send Messages'], ['AttachFiles', 'Attach Files']].filter(([f]) => !perms.has(P[f])).map(([, n]) => n) : [];
    if (lack.length) problems.push(`${key} (#${ch.name}): I am missing ${lack.join(', ')}.`);
  }
  for (const key of LINK_CHANNELS) {
    const id = cfg.env(key);
    if (id && !(await client.channels.fetch(id).catch(() => null))) problems.push(`${key}: channel not found.`);
  }
  for (const key of CATEGORIES) {
    const id = cfg.env(key); if (!id) continue;
    const ch = await client.channels.fetch(id).catch(() => null);
    if (!ch || ch.type !== ChannelType.GuildCategory) problems.push(`${key}: not a valid category.`);
  }
  for (const key of ROLE_KEYS) {
    const gone = cfg.list(key).filter((id) => !guild.roles.cache.has(id));
    if (gone.length) problems.push(`${key}: role(s) not found: ${gone.join(', ')}.`);
  }
  if (!cfg.list('OWNER_IDS').length && !cfg.list('ROLE_ADMIN_IDS').length) problems.push('Neither OWNER_IDS nor ROLE_ADMIN_IDS is set, so nobody can use /panel, /status or /whois admin tools.');

  const vr = cfg.env('VERIFIED_ROLE_ID');
  if (!vr) problems.push('VERIFIED_ROLE_ID is not set, so verified members will not get a role.');
  else {
    const role = guild.roles.cache.get(vr);
    if (!role) problems.push('VERIFIED_ROLE_ID: role not found.');
    else if (me.roles.highest.position <= role.position) problems.push(`The verified role (${role.name}) is above my highest role, so I cannot give it. Move my role higher.`);
  }

  if (!cfg.flag('MARKET_MAINTENANCE', true)) {
    for (const it of content.market.items) {
      if (!it.gamepassId) problems.push(`Market item "${it.label}" has no gamepassId, so nobody can claim it.`);
      if (it.type === 'role' && !it.roleId) problems.push(`Market item "${it.label}" is a role item but has no roleId.`);
    }
  }
  return problems;
}

module.exports = { run };

// Welcome message (matches the Clearwater style): header, short welcome line, sessions / info links,
// a member-count button, a Guidelines button and your footer. Everything configurable lives in .env:
//   WELCOME_TAGLINE, WELCOME_SESSIONS_URL | CHANNEL_SESSIONS, WELCOME_INFO_URL | CHANNEL_INFORMATION,
//   WELCOME_INFO_LABEL, WELCOME_GUIDELINES_URL | CHANNEL_REGULATIONS
const cfg = require('../config');
const ui = require('./ui');
const E = require('./emojis');
const { getChannel } = require('./channels');

// full URL from .env wins, otherwise a link to the channel
const target = (urlKey, chanKey) => cfg.env(urlKey) || (cfg.env(chanKey) ? `https://discord.com/channels/${cfg.guildId}/${cfg.env(chanKey)}` : null);

function panel(guild, userId) {
  const tagline = cfg.env('WELCOME_TAGLINE', "Tennessee's premier roleplay experience");
  const sessions = target('WELCOME_SESSIONS_URL', 'CHANNEL_SESSIONS');
  const info = target('WELCOME_INFO_URL', 'CHANNEL_INFORMATION');
  const guide = target('WELCOME_GUIDELINES_URL', 'CHANNEL_REGULATIONS');
  const infoLabel = cfg.env('WELCOME_INFO_LABEL', 'information');

  let small = `Visit our ${sessions ? `[sessions hub](${sessions})` : 'sessions hub'} to jump right in with the community`;
  if (info) small += `, we encourage you to check out our [${infoLabel}](${info}) for additional insight on how our sessions operate`;
  small += '.';

  const c = ui.card()
    .text(`# ${E.str('wave')} Welcome to ${cfg.short}\n> Hello <@${userId}> — welcome to **${cfg.serverName}**, ${tagline}. We are ecstatic to have you in our community!`)
    .sep()
    .text(`-# ${small}`);
  const row = [ui.button({ id: 'noop:members', label: String(guild.memberCount), emoji: 'user', disabled: true })];
  if (guide) row.push(ui.button({ label: 'Guidelines', url: guide }));
  c.buttons(...row).footer();
  return ui.payload(c, { mentions: { users: [userId] } });
}

async function send(client, guild, userId, channel) {
  const ch = channel || (await getChannel(client, 'CHANNEL_WELCOME'));
  if (!ch) return null;
  return ch.send(panel(guild, userId));
}

// Auto-welcome when someone joins (needs CHANNEL_WELCOME; turn off with WELCOME_AUTO=false)
async function onJoin(member) {
  if (member.guild.id !== cfg.guildId || member.user.bot) return;
  if (!cfg.flag('WELCOME_AUTO', true) || !cfg.env('CHANNEL_WELCOME')) return;
  await send(member.client, member.guild, member.id);
}

module.exports = { panel, send, onJoin };

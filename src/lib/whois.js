// /whois - one card for staff: Roblox profile (avatar, age, friends...), Discord info,
// moderation history, warnings, tickets and market purchases.
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');
const rb = require('./roblox');

const clip = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const ts = (sec, f = 'D') => `<t:${sec}:${f}>`;
const NEW_ACCOUNT_DAYS = 30;

function historyEntries(userId) {
  const list = db.getHistory(userId).map((h) => ({ ...h }));
  // warnings saved before history tracking existed
  for (const w of db.getWarnings(userId)) if (!list.some((h) => h.caseId === w.caseId)) list.push({ caseId: w.caseId, action: 'warn', reason: w.reason, modId: w.modId, at: w.at });
  return list.sort((a, b) => b.at - a.at);
}

function historyText(entries) {
  if (!entries.length) return 'No moderation history on record.';
  const count = (a) => entries.filter((e) => e.action === a).length;
  const head = `Warns **${count('warn')}** · Timeouts **${count('timeout')}** · Kicks **${count('kick')}** · Bans **${count('ban')}**`;
  let body = ''; let shown = 0;
  for (const e of entries) {
    const line = `**#${e.caseId}** ${e.action} · ${ts(e.at, 'd')} · <@${e.modId}>\n${clip(e.reason || 'No reason', 100)}\n`;
    if (body.length + line.length > 1100) break;
    body += line; shown += 1;
  }
  return `${head}\n\n${body}${entries.length > shown ? `-# +${entries.length - shown} older case(s)` : ''}`;
}

async function build(guild, user) {
  const member = await guild.members.fetch(user.id).catch(() => null);
  const link = db.getLink(user.id);

  // Roblox account: linked one first, otherwise try RoVer/Bloxlink/nickname
  let rbx = null; let source = 'Not linked';
  if (link) { rbx = await rb.getDetails(link.robloxId).catch(() => null); source = `Linked ${ts(link.linkedAt, 'R')}`; }
  else if (member) {
    const guess = await rb.getRobloxInfo(member).catch(() => null);
    if (guess) { rbx = await rb.getDetails(guess.id).catch(() => null); source = 'Not verified here — matched from provider / nickname'; }
  }

  const c = ui.card();
  if (rbx) {
    const ageDays = (Date.now() / 1000 - rbx.created) / 86400;
    const lines = [
      `## ${E.str('roblox')} ${rbx.displayName || rbx.name} (@${rbx.name})${rbx.banned ? ' — BANNED' : ''}`,
      `**Roblox ID:** \`${rbx.id}\``,
      `**Profile:** [roblox.com/users/${rbx.id}](https://www.roblox.com/users/${rbx.id}/profile)`,
      `**Account created:** ${ts(rbx.created)} | ${ts(rbx.created, 'R')}${ageDays < NEW_ACCOUNT_DAYS ? ` — **new account (${Math.floor(ageDays)}d)**` : ''}`,
      `**Status:** ${source}`,
    ].join('\n');
    if (rbx.avatar) c.sectionThumb(lines, rbx.avatar); else c.text(lines);
    const stats = [
      rbx.friends != null && `**Friends:** ${rbx.friends}`, rbx.followers != null && `**Followers:** ${rbx.followers}`, rbx.following != null && `**Following:** ${rbx.following}`,
    ].filter(Boolean).join(' · ');
    const extra = [
      stats, rbx.pastNames.length ? `**Past usernames:** ${rbx.pastNames.slice(0, 5).join(', ')}` : '',
      rbx.description.trim() ? `**About:** ${clip(rbx.description.trim().replace(/\n+/g, ' '), 150)}` : '',
    ].filter(Boolean).join('\n');
    if (extra) c.text(extra);
  } else {
    c.text(`## ${E.str('roblox')} Roblox\n**Status:** ${link ? 'Linked, but Roblox could not be reached right now.' : source}`);
  }

  c.sep().text([
    `## ${E.str('profile')} Discord`,
    `**User:** <@${user.id}> (\`${user.id}\`)`,
    `**Account created:** ${ts(Math.floor(user.createdTimestamp / 1000))} | ${ts(Math.floor(user.createdTimestamp / 1000), 'R')}`,
    member ? `**Joined server:** ${ts(Math.floor(member.joinedTimestamp / 1000))} | ${ts(Math.floor(member.joinedTimestamp / 1000), 'R')}` : '**Joined server:** Not in this server',
    member?.nickname ? `**Nickname:** ${member.nickname}` : '',
    member && member.roles.highest.id !== guild.id ? `**Highest role:** ${member.roles.highest}` : '',
  ].filter(Boolean).join('\n'));

  const entries = historyEntries(user.id);
  c.sep().text(`## ${E.str('history')} Moderation History (${entries.length})\n${historyText(entries)}`);

  const tickets = db.ticketsBy(user.id);
  const open = tickets.filter((t) => t.status === 'open');
  const claims = db.claimsOf(user.id);
  c.sep().text(`## ${E.str('tickets')} Tickets & Market\n**Open tickets:** ${open.length ? open.map((t) => `<#${t.channelId}>`).join(', ') : 'None'} · **Total opened:** ${tickets.length}\n**Market purchases claimed:** ${claims.length}`);

  if (rbx) c.sep().buttons(ui.button({ label: 'Roblox Profile', url: `https://www.roblox.com/users/${rbx.id}/profile`, emoji: 'roblox' }));
  c.footer();
  return ui.payload(c, { ephemeral: true });
}

module.exports = { build };

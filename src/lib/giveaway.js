// Giveaways: /giveaway start | end | reroll. Panel layout: title + prize / winners / duration / (invite), Enter + Join (server link) + entries count.
const { ChannelType } = require('discord.js');
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');

const G = () => db.giveaways();
const gid = (n) => `GA-${String(n).padStart(3, '0')}`;
const URLRE = /^https?:\/\/\S+$/i;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function parseDuration(str) {
  let ms = 0; let any = false;
  for (const m of String(str).toLowerCase().matchAll(/(\d+)\s*(w|d|h|m)/g)) { any = true; ms += Number(m[1]) * { w: 6048e5, d: 864e5, h: 36e5, m: 6e4 }[m[2]]; }
  return any && ms >= 60e3 && ms <= 60 * 864e5 ? ms : null;
}

// the giveaway panel (live or ended)
function panel(g) {
  const ended = !!g.ended;
  const c = ui.card();
  const head = `## ${E.str('giveaway')} ${g.prize}\n> ${g.description}`;
  if (g.thumbnail) c.sectionThumb(head, g.thumbnail); else c.text(head);
  c.sep();
  const lines = [
    `${E.str('prize')} **Prize:** ${g.prize}`,
    `${E.str('winners')} **Winners:** ${ended && g.winners?.length ? g.winners.map((u) => `<@${u}>`).join(' ') : g.winnerCount}`,
    `${E.str('created')} **${ended ? 'Ended' : 'Duration'}:** ${ended ? `<t:${Math.floor((g.endedAt || g.endsAt) / 1000)}:R>` : `<t:${Math.floor(g.endsAt / 1000)}:R>`}`,
  ];
  if (g.invite) lines.push(`${E.str('resources')} **Invite:** [Click here](${g.invite})`);
  c.text(lines.join('\n'));
  c.sep();
  c.text(`${g.ping ? '`@everyone` · ' : ''}-# Giveaway ID: ${g.id} · Hosted by <@${g.hostId}>${ended && !g.winners?.length ? ' · nobody entered' : ''}`);
  const row = [ui.button({ id: `gw:enter:${g.id}`, label: ended ? 'Giveaway Ended' : 'Enter Giveaway', emoji: 'enter', disabled: ended })];
  if (g.invite) row.push(ui.button({ label: 'Join', url: g.invite, emoji: 'links' }));
  row.push(ui.button({ id: `gw:count:${g.id}`, label: String(g.entries.length), emoji: 'players', disabled: true }));
  c.buttons(...row);
  return c.footer();
}
const build = (g) => ui.payload(panel(g), { top: g.ping && !g.ended ? ['@everyone'] : [], mentions: g.ping && !g.ended ? { parse: ['everyone'] } : { parse: [] } });
const edit = (g) => ({ ...ui.edit(build(g)), allowedMentions: { parse: [] } });

async function start(i) {
  const o = i.options;
  const prize = o.getString('prize', true).slice(0, 120);
  const winnerCount = o.getInteger('winners', true);
  const ms = parseDuration(o.getString('duration', true));
  if (!ms) return i.reply(ui.notice('Invalid duration', 'Use something like `30m`, `12h`, `4d`, `1w` or `1d 12h` (1 minute to 60 days).', { emoji: 'cross' }));
  const invite = o.getString('server')?.trim() || null;
  if (invite && !URLRE.test(invite)) return i.reply(ui.notice('Invalid server link', 'The server link must start with `https://`, e.g. `https://discord.gg/yourcode`. Leave it empty if the giveaway is not for a server.', { emoji: 'cross' }));
  const thumb = o.getString('thumbnail')?.trim() || null;
  if (thumb && !URLRE.test(thumb)) return i.reply(ui.notice('Invalid thumbnail', 'The thumbnail must be a direct `https://` image link.', { emoji: 'cross' }));
  const target = o.getChannel('channel') || i.channel;
  if (![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(target.type)) return i.reply(ui.notice('Wrong channel', 'Pick a text channel.', { emoji: 'cross' }));
  await i.deferReply({ flags: 64 });
  const n = db.nextNumber('giveaway');
  const g = {
    id: gid(n), prize, winnerCount, endsAt: Date.now() + ms, hostId: i.user.id, ping: !!o.getBoolean('ping'), invite, thumbnail: thumb,
    description: (o.getString('description') || (invite ? 'You are **required** to join the listed server below **prior to the end of the giveaway** to remain eligible for the prize.' : 'Press **Enter Giveaway** below for a chance to win. Good luck!')).slice(0, 400),
    entries: [], ended: false, channelId: target.id, messageId: null, winners: [],
  };
  try {
    const m = await target.send(build(g));
    g.messageId = m.id; G()[g.id] = g; db.save();
  } catch (e) { return i.editReply(ui.edit(ui.notice('Could not post', `I could not post in ${target}: ${e.message}`, { emoji: 'cross', ephemeral: false }))); }
  return i.editReply(ui.edit(ui.notice('Giveaway started', `**${g.id}** is live in ${target}${g.ping ? ' with an @everyone ping' : ' (no ping)'}. Ends <t:${Math.floor(g.endsAt / 1000)}:R>.`, { ephemeral: false })));
}

const pick = (arr, n) => { const a = [...arr]; for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a.slice(0, n); };

async function liveEntries(client, g) {
  const guild = await client.guilds.fetch(cfg.guildId).catch(() => null);
  if (!guild) return g.entries;
  const ok = [];
  for (const id of g.entries) if (await guild.members.fetch(id).then(() => true).catch(() => false)) ok.push(id);   // winners must still be in the server
  return ok;
}

async function finish(client, g, { reroll = false } = {}) {
  const pool = await liveEntries(client, g);
  const winners = pick(reroll ? pool.filter((x) => !g.winners.includes(x)) : pool, g.winnerCount);
  g.winners = winners; g.ended = true; g.endedAt = g.endedAt || Date.now(); db.save();
  const ch = await client.channels.fetch(g.channelId).catch(() => null);
  if (!ch) return winners;
  await ch.messages.edit(g.messageId, edit(g)).catch(() => {});
  const text = winners.length
    ? `${E.str('winners')} ${reroll ? 'New winner(s)' : 'Congratulations'} ${winners.map((u) => `<@${u}>`).join(' ')}! You won **${g.prize}**. Open an assistance ticket to claim it.`
    : `${E.str('cross')} Nobody entered the **${g.prize}** giveaway, so there is no winner.`;
  await ch.send({ content: text, allowedMentions: { users: winners }, reply: { messageReference: g.messageId, failIfNotExists: false } }).catch(() => {});
  return winners;
}

async function tick(client) {
  const now = Date.now();
  for (const g of Object.values(G())) if (!g.ended && !g.cancelled && g.endsAt <= now) await finish(client, g).catch((e) => console.error('giveaway end', e.message));
}

async function end(i) {
  const g = G()[i.options.getString('id', true).toUpperCase()];
  if (!g) return i.reply(ui.notice('Not found', 'No giveaway with that ID.', { emoji: 'cross' }));
  if (g.ended) return i.reply(ui.notice('Already ended', `**${g.id}** already ended. Use \`/giveaway reroll\` to pick new winners.`, { emoji: 'cross' }));
  await i.deferReply({ flags: 64 });
  g.endsAt = Date.now(); const w = await finish(i.client, g);
  return i.editReply(ui.edit(ui.notice('Giveaway ended', `**${g.id}** ended with ${plural(w.length, 'winner')}.`, { ephemeral: false })));
}
async function reroll(i) {
  const g = G()[i.options.getString('id', true).toUpperCase()];
  if (!g?.ended) return i.reply(ui.notice('Cannot reroll', 'That giveaway does not exist or has not ended yet.', { emoji: 'cross' }));
  await i.deferReply({ flags: 64 });
  const prev = g.winners; const w = await finish(i.client, g, { reroll: true });
  if (!w.length) g.winners = prev;
  return i.editReply(ui.edit(ui.notice(w.length ? 'Rerolled' : 'No one left', w.length ? `New winner(s): ${w.map((u) => `<@${u}>`).join(' ')}` : 'There is nobody else to pick.', { emoji: w.length ? 'check' : 'cross', ephemeral: false })));
}

// button: gw:enter:<id> (press again to leave)
async function handler(i) {
  const [, action, id] = i.customId.split(':');
  const g = G()[id];
  if (action !== 'enter') return i.deferUpdate();
  if (!g || g.ended || g.endsAt <= Date.now()) return i.reply(ui.notice('Giveaway ended', 'This giveaway is over.', { emoji: 'cross' }));
  const has = g.entries.includes(i.user.id);
  g.entries = has ? g.entries.filter((x) => x !== i.user.id) : [...g.entries, i.user.id]; db.save();
  await i.update(edit(g));
  return i.followUp(ui.notice(has ? 'You left the giveaway' : 'You are in!', has ? 'Press **Enter Giveaway** again to re-enter.' : `Good luck! Press the button again if you want to leave.${g.invite ? ' Remember to join the listed server.' : ''}`, { emoji: has ? 'cross' : 'check' }));
}

module.exports = { start, end, reroll, tick, handler, build };

const { ChannelType } = require('discord.js');
const cfg = require('../config');
const db = require('../lib/db');
const ui = require('../lib/ui');
const E = require('../lib/emojis');
const panels = require('../panels');
const content = require('../content');

async function rules(i) {
  const [, kind, page] = i.customId.split(':');
  const p = panels.rulesPage(kind, Number(page));
  if (i.isButton() && i.message.flags.has(64)) return i.update(ui.edit(p)); // paging inside the ephemeral message
  return i.reply(p);
}

async function update(i) {
  const [, , pingFlag, chId] = i.customId.split(':');
  await i.deferReply({ flags: 64 });
  const title = i.fields.getTextInputValue('title');
  const changes = i.fields.getTextInputValue('changes');
  const extra = i.fields.getTextInputValue('extra');
  const lines = changes.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => (/^[+-]/.test(l) ? l : `+ ${l}`)).join('\n');
  const doPing = pingFlag === '1';
  const ts = Math.floor(Date.now() / 1000);
  const c = ui.card()
    .text(`# ${E.str('update')} ${title}\n${doPing ? '@everyone | ' : ''}<t:${ts}:D>`)
    .text(`## ${E.str('changes')} Updates & New Additions\n\`\`\`diff\n${lines.replace(/```/g, "'''")}\n\`\`\``);
  if (extra) c.text(extra);
  const target = await i.client.channels.fetch(chId !== '0' ? chId : (cfg.env('CHANNEL_UPDATES') || i.channelId)).catch(() => null);
  if (!target || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(target.type)) {
    return i.editReply(ui.edit(ui.notice('Channel not found', 'Set CHANNEL_UPDATES or pick a channel.', { emoji: 'cross', ephemeral: false })));
  }
  await target.send(ui.payload(c, { mentions: doPing ? { parse: ['everyone'] } : { parse: [] } }));
  return i.editReply(ui.edit(ui.notice('Update Posted', `Sent to ${target}${doPing ? ' with an @everyone ping' : ' (no ping)'}.`, { ephemeral: false })));
}

const handlers = {
  rules, update,
  market: require('./market'),
  verify: require('../lib/verify').handler,
  vote: (i) => require('../lib/vote').toggle(i),
  status: (i) => require('../lib/status').handler(i),
  noop: (i) => i.deferUpdate(),
  ticket: require('./tickets'),
  gw: (i) => require('../lib/giveaway').handler(i),
};
module.exports = handlers;

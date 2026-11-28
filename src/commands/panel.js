const { SlashCommandBuilder, ChannelType } = require('discord.js');
const ui = require('../lib/ui');
const perms = require('../lib/perms');
const panels = require('../panels');

const TYPES = ['dashboard', 'regulations', 'links', 'departments', 'assistance', 'market', 'verification', 'sessions'];

module.exports = [{
  data: new SlashCommandBuilder().setName('panel').setDescription('Send a server panel').setDMPermission(false)
    .addStringOption((o) => o.setName('type').setDescription('Which panel').setRequired(true)
      .addChoices(...TYPES.map((t) => ({ name: t[0].toUpperCase() + t.slice(1), value: t }))))
    .addChannelOption((o) => o.setName('channel').setDescription('Where to send it (default: this channel)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),

  async execute(i) {
    if (!perms.has(i.member, 'admin')) return i.reply(ui.notice('No permission', 'You need the admin role.', { emoji: 'cross' }));
    const type = i.options.getString('type', true);
    const channel = i.options.getChannel('channel') || i.channel;
    const db = require('../lib/db');
    if (type === 'sessions') {   // the live session panel: becomes THE live panel (updated automatically, no /session command needed)
      const session = require('../lib/session');
      const s = db.getSession();
      const msg = await channel.send(session.livePanel(s, null));
      db.setLive({ channelId: channel.id, messageId: msg.id });
      return i.reply(ui.notice('Panel Sent', `The live **sessions** panel was posted in ${channel}. It updates by itself.`));
    }
    const msg = await channel.send(panels[type]());
    db.setPanel(type, { channelId: channel.id, messageId: msg.id });
    return i.reply(ui.notice('Panel Sent', `The **${type}** panel was posted in ${channel}.`));
  },
}];

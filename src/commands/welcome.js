const { SlashCommandBuilder, ChannelType } = require('discord.js');
const ui = require('../lib/ui');
const perms = require('../lib/perms');
const welcome = require('../lib/welcome');

module.exports = [{
  data: new SlashCommandBuilder().setName('welcome').setDescription('Send the welcome message').setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('Who to welcome (default: you)'))
    .addChannelOption((o) => o.setName('channel').setDescription('Where to send it (default: CHANNEL_WELCOME, else this channel)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),
  async execute(i) {
    if (!perms.has(i.member, 'admin')) return i.reply(ui.notice('No permission', 'You need the admin role.', { emoji: 'cross' }));
    const user = i.options.getUser('user') || i.user;
    const channel = i.options.getChannel('channel') || null;
    const msg = await welcome.send(i.client, i.guild, user.id, channel || undefined).catch(() => null)
      || (channel ? null : await welcome.send(i.client, i.guild, user.id, i.channel).catch(() => null));
    return i.reply(msg ? ui.notice('Welcome Sent', `Welcome message for ${user} posted in ${msg.channel}.`) : ui.notice('Could not send', 'I could not post there. Check the channel and my permissions.', { emoji: 'cross' }));
  },
}];

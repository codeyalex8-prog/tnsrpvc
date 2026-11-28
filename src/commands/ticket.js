const { SlashCommandBuilder } = require('discord.js');
const db = require('../lib/db');
const ui = require('../lib/ui');
const perms = require('../lib/perms');

module.exports = [{
  data: new SlashCommandBuilder().setName('ticket').setDescription('Ticket tools (staff)').setDMPermission(false)
    .addSubcommand((s) => s.setName('add').setDescription('Add a user to this ticket').addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)))
    .addSubcommand((s) => s.setName('remove').setDescription('Remove a user from this ticket').addUserOption((o) => o.setName('user').setDescription('User').setRequired(true))),

  async execute(i) {
    const t = db.getTicket(i.channelId);
    if (!t || t.status !== 'open') return i.reply(ui.notice('Not a ticket', 'Use this inside an open ticket.', { emoji: 'cross' }));
    const ok = t.type === 'management' ? perms.isManagement(i.member) : perms.isStaff(i.member);
    if (!ok) return i.reply(ui.notice('No permission', 'Only staff can do that.', { emoji: 'cross' }));
    const user = i.options.getUser('user', true);
    if (i.options.getSubcommand() === 'add') {
      await i.channel.permissionOverwrites.edit(user.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true });
      return i.reply(ui.notice('User Added', `${user} was added to this ticket.`, { ephemeral: false }));
    }
    await i.channel.permissionOverwrites.delete(user.id);
    return i.reply(ui.notice('User Removed', `${user} was removed from this ticket.`, { ephemeral: false }));
  },
}];

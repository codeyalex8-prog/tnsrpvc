const { SlashCommandBuilder, PermissionFlagsBits: P } = require('discord.js');
const ui = require('../lib/ui');
const perms = require('../lib/perms');
const owner = require('../lib/owner');

module.exports = [{
  data: new SlashCommandBuilder().setName('ownerpanel').setDescription('Owner only: post the live control panel here').setDMPermission(false).setDefaultMemberPermissions(P.Administrator),
  async execute(i) {
    if (!perms.isOwner(i.user.id)) return i.reply(ui.notice('Owner only', 'Only the bot owner(s) can use this command.', { emoji: 'cross' }));
    return owner.post(i);
  },
}];

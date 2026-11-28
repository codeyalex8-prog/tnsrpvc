const { SlashCommandBuilder } = require('discord.js');
const ui = require('../lib/ui');
const perms = require('../lib/perms');
const status = require('../lib/status');

module.exports = [{
  data: new SlashCommandBuilder().setName('status').setDescription('Bot status + maintenance switches').setDMPermission(false),
  async execute(i) {
    if (!perms.has(i.member, 'admin')) return i.reply(ui.notice('No permission', 'You need the admin role.', { emoji: 'cross' }));
    return i.reply(status.view());
  },
}];

const { SlashCommandBuilder } = require('discord.js');
const ui = require('../lib/ui');
const perms = require('../lib/perms');
const verify = require('../lib/verify');

module.exports = [
  {
    data: new SlashCommandBuilder().setName('link').setDescription('Link your Roblox account (same as the Verify button)').setDMPermission(false),
    execute: (i) => verify.start(i),
  },
  {
    data: new SlashCommandBuilder().setName('unlink').setDescription('Unlink a member\'s Roblox account').setDMPermission(false)
      .addUserOption((o) => o.setName('user').setDescription('Member to unlink').setRequired(true)),
    async execute(i) {
      if (!perms.has(i.member, 'admin')) return i.reply(ui.notice('No permission', 'You need the admin role.', { emoji: 'cross' }));
      const user = i.options.getUser('user', true);
      const had = await verify.unlink(i.guild, user.id);
      return i.reply(ui.notice(had ? 'Unlinked' : 'Nothing to unlink', had ? `${user} is no longer linked and the verified role was removed.` : `${user} did not have a linked account.`, { emoji: had ? 'check' : 'cross' }));
    },
  },
];

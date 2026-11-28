const { SlashCommandBuilder } = require('discord.js');
const ui = require('../lib/ui');
const perms = require('../lib/perms');
const whois = require('../lib/whois');

module.exports = [{
  data: new SlashCommandBuilder().setName('whois').setDescription('Roblox profile, Discord info and moderation history for a member').setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('Member to look up').setRequired(true)),
  async execute(i) {
    if (!perms.isStaff(i.member) && !perms.has(i.member, 'admin')) return i.reply(ui.notice('No permission', 'Only staff can use /whois.', { emoji: 'cross' }));
    await i.deferReply({ flags: 64 });
    const card = await whois.build(i.guild, i.options.getUser('user', true));
    return i.editReply(ui.edit(card));
  },
}];

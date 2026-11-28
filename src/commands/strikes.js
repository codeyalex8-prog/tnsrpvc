const { SlashCommandBuilder } = require('discord.js');
const ui = require('../lib/ui');
const E = require('../lib/emojis');
const perms = require('../lib/perms');
const AIM = require('../lib/aimod');
const ML = require('../lib/modlog');

const u = (o) => o.setName('user').setDescription('User').setRequired(true);
module.exports = [{
  data: new SlashCommandBuilder().setName('strikes').setDescription('AI security strikes').setDMPermission(false)
    .addSubcommand((s) => s.setName('view').setDescription("See a member's strikes").addUserOption(u))
    .addSubcommand((s) => s.setName('add').setDescription('Give a manual strike').addUserOption(u).addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true).setMaxLength(300)))
    .addSubcommand((s) => s.setName('remove').setDescription('Remove one strike').addUserOption(u))
    .addSubcommand((s) => s.setName('clear').setDescription('Clear all strikes (management / owner)').addUserOption(u)),
  async execute(i) {
    const sub = i.options.getSubcommand(); const user = i.options.getUser('user', true);
    if (!perms.has(i.member, 'warn')) return i.reply(ui.notice('No permission', 'You need the **warn** role to use this command.', { emoji: 'cross' }));
    if (sub === 'view') {
      const { n, history } = AIM.view(user.id);
      const body = history.length ? history.slice(-10).reverse().map((h) => `<t:${Math.floor(h.at / 1000)}:R> · ${h.reason}${h.engine && h.engine !== 'rules' ? ` *(AI)*` : ''}`).join('\n') : 'No strikes.';
      return i.reply(ui.payload(ui.card().text(`## ${E.str('mod')} Strikes: ${user.username} (${n}/${AIM.MAX})`).sep().text(`${body}\n-# ${AIM.ladderText()}`), { ephemeral: true }));
    }
    if (perms.isOwner(user.id) && !perms.isOwner(i.user.id)) return i.reply(ui.notice('Not allowed', 'You cannot change an owner\'s strikes.', { emoji: 'cross' }));
    if (sub === 'add') {
      const m = await i.guild.members.fetch(user.id).catch(() => null);
      if (!m || m.user.bot || perms.isOwner(user.id)) return i.reply(ui.notice('Cannot strike', 'That member is not in the server, is a bot, or is an owner.', { emoji: 'cross' }));
      await i.deferReply({ flags: 64 });
      const r = await AIM.addManual(i.client, m, `Manual strike by ${i.user.tag}: ${i.options.getString('reason', true)}`, i.user.id);
      return i.editReply(ui.edit(ui.notice('Strike added', `**${user.tag}** now has **${Math.min(r.n, AIM.MAX)}/${AIM.MAX}**. ${r.outcome}`, { ephemeral: false })));
    }
    if (sub === 'remove') {
      const n = AIM.remove(user.id);
      if (n === null) return i.reply(ui.notice('No strikes', 'They have no strikes.', { emoji: 'cross' }));
      ML.line(i.client, `<@${i.user.id}> removed a strike from <@${user.id}> (now ${n}).`).catch(() => {});
      return i.reply(ui.notice('Strike removed', `**${user.tag}** now has **${n}/${AIM.MAX}**.`));
    }
    if (!perms.isManagement(i.member)) return i.reply(ui.notice('No permission', 'Only management or owners can clear all strikes.', { emoji: 'cross' }));
    AIM.clear(user.id);
    ML.line(i.client, `<@${i.user.id}> cleared all strikes for <@${user.id}>.`).catch(() => {});
    return i.reply(ui.notice('Strikes cleared', `Cleared strikes for **${user.tag}**.`));
  },
}];

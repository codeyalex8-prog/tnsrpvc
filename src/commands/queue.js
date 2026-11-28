const { SlashCommandBuilder } = require('discord.js');
const ui = require('../lib/ui');
const perms = require('../lib/perms');

module.exports = [{
  data: new SlashCommandBuilder().setName('queue').setDescription('Marketplace queue tools (staff)').setDMPermission(false)
    .addSubcommand((s) => s.setName('done').setDescription('Mark a queued order as completed')
      .addIntegerOption((o) => o.setName('number').setDescription('Order number, e.g. 12').setRequired(true).setMinValue(1))),
  async execute(i) {
    if (!perms.isStaff(i.member)) return i.reply(ui.notice('No permission', 'Only staff can do that.', { emoji: 'cross' }));
    const r = await require('../handlers/market').markDone(i, i.options.getInteger('number', true), i.user);
    return i.reply(r.ok ? ui.notice('Order Completed', `Order #${r.q.number} (${r.q.itemLabel}) is marked complete and the buyer was DMed.`) : ui.notice('Not pending', 'That order does not exist or is already completed.', { emoji: 'cross' }));
  },
}];

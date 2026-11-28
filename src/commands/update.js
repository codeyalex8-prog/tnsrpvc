const { SlashCommandBuilder, ChannelType, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require('discord.js');
const ui = require('../lib/ui');
const perms = require('../lib/perms');

const row = (id, label, style, opts = {}) => new ActionRowBuilder().addComponents(
  new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(opts.required ?? true).setMaxLength(opts.max || 100)
    .setPlaceholder(opts.placeholder || ''));

module.exports = [{
  data: new SlashCommandBuilder().setName('update').setDescription('Post a server update announcement').setDMPermission(false)
    .addBooleanOption((o) => o.setName('ping').setDescription('Ping @everyone? (default: no)'))
    .addChannelOption((o) => o.setName('channel').setDescription('Channel (default: updates channel)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),

  async execute(i) {
    if (!perms.has(i.member, 'announce')) return i.reply(ui.notice('No permission', 'You need the announcement role.', { emoji: 'cross' }));
    const ping = i.options.getBoolean('ping') ? 1 : 0;
    const ch = i.options.getChannel('channel')?.id || '0';
    return i.showModal(new ModalBuilder().setCustomId(`update:modal:${ping}:${ch}`).setTitle('Server Update')
      .addComponents(
        row('title', 'Title', TextInputStyle.Short, { placeholder: "Tis' The Season…" }),
        row('changes', 'Changes (+ added / - removed, one per line)', TextInputStyle.Paragraph, { max: 1500, placeholder: '+ New ticket system\n- Removed old bot' }),
        row('extra', 'Extra sections (markdown, optional)', TextInputStyle.Paragraph, { max: 2000, required: false, placeholder: '## CAD & Systems\nText here…' }),
      ));
  },
}];

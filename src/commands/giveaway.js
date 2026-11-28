const { SlashCommandBuilder, ChannelType } = require('discord.js');
const ui = require('../lib/ui');
const perms = require('../lib/perms');
const GW = require('../lib/giveaway');

const allowed = (m) => ['giveaway', 'announce', 'management', 'admin'].some((g) => perms.has(m, g));
module.exports = [{
  data: new SlashCommandBuilder().setName('giveaway').setDescription('Run giveaways').setDMPermission(false)
    .addSubcommand((s) => s.setName('start').setDescription('Start a giveaway')
      .addStringOption((o) => o.setName('prize').setDescription('What is being given away').setRequired(true).setMaxLength(120))
      .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners').setRequired(true).setMinValue(1).setMaxValue(20))
      .addStringOption((o) => o.setName('duration').setDescription('e.g. 30m, 12h, 4d, 1w, 1d 12h').setRequired(true))
      .addBooleanOption((o) => o.setName('ping').setDescription('Ping @everyone? (default: false)'))
      .addStringOption((o) => o.setName('server').setDescription('Server invite link. Only fill this in if members must join a server (adds the Join button)'))
      .addStringOption((o) => o.setName('description').setDescription('Custom text under the title').setMaxLength(400))
      .addStringOption((o) => o.setName('thumbnail').setDescription('Image link shown top right (optional)'))
      .addChannelOption((o) => o.setName('channel').setDescription('Where to post (default: here)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
    .addSubcommand((s) => s.setName('end').setDescription('End a giveaway now').addStringOption((o) => o.setName('id').setDescription('e.g. GA-001').setRequired(true)))
    .addSubcommand((s) => s.setName('reroll').setDescription('Pick new winner(s)').addStringOption((o) => o.setName('id').setDescription('e.g. GA-001').setRequired(true))),
  async execute(i) {
    if (!allowed(i.member)) return i.reply(ui.notice('No permission', 'You need the announcement (or giveaway) role to run giveaways.', { emoji: 'cross' }));
    const sub = i.options.getSubcommand();
    return sub === 'start' ? GW.start(i) : sub === 'end' ? GW.end(i) : GW.reroll(i);
  },
}];

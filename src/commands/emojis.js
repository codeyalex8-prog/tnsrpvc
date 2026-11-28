const { SlashCommandBuilder } = require('discord.js');
const ui = require('../lib/ui');
const perms = require('../lib/perms');
const E = require('../lib/emojis');

module.exports = [{
  data: new SlashCommandBuilder().setName('emojis').setDescription('Show which server emojis the bot is using').setDMPermission(false),
  async execute(i) {
    if (!perms.has(i.member, 'admin')) return i.reply(ui.notice('No permission', 'You need the admin role.', { emoji: 'cross' }));
    const map = E.describe().map((d) => `${d.custom ? d.shown : '–'} \`${d.key}\`${d.custom ? '' : ' *(no matching emoji found in the server)*'}`).join('\n');
    let list = ''; let shown = 0;
    const all = E.all();
    for (const e of all) {
      const line = `<${e.animated ? 'a' : ''}:${e.name}:${e.id}> \`${e.name}\`\n`;
      if (list.length + line.length > 1500) break;
      list += line; shown += 1;
    }
    const c = ui.card().text(`## ${E.str('check')} Emoji mapping\n${map}`).sep()
      .text(`### Emojis the bot can see (${all.length})\n${list || 'None found.'}${all.length > shown ? `\n-# +${all.length - shown} more` : ''}\n-# Override any key in .env with EMOJI_<KEY>=your_emoji_name`);
    return i.reply(ui.payload(c, { ephemeral: true }));
  },
}];

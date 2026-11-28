const { StringSelectMenuBuilder, ButtonStyle } = require('discord.js');
const cfg = require('./config');
const content = require('./content');
const ui = require('./lib/ui');
const E = require('./lib/emojis');

const H = (key, title, must = false) => `# ${E.str(key, must)} ${title}`;

function dashboard() {
  const c = ui.card().banner('dashboard').sep()
    .text(`${H('dashboard', `${cfg.serverName} Dashboard`)}\n> Welcome to **${cfg.serverName}**. Stand Firm. Serve Proud. Use the buttons below to jump to the main areas of the community. Make sure you are verified so you can get started right away.`);
  const targets = [
    ['CHANNEL_REGULATIONS', 'Regulations', 'rules'], ['CHANNEL_LINKS', 'Links', 'links'],
    ['CHANNEL_DEPARTMENTS', 'Departments', 'departments'], ['CHANNEL_ASSISTANCE', 'Assistance', 'assistance'],
    ['CHANNEL_MARKETPLACE', 'Marketplace', 'market'],
  ].filter(([k]) => cfg.env(k));
  if (targets.length) {
    c.sep();
    c.buttons(...targets.map(([k, label, emoji]) => ui.button({ label, emoji, url: `https://discord.com/channels/${cfg.guildId}/${cfg.env(k)}` })));
  }
  return ui.payload(c.sep().footer());
}

function regulations() {
  const c = ui.card().banner('regulations').sep()
    .text(`${H('rules', `${cfg.short} Guidelines`, true)}\n> By being a member of the community you agree to adhere to all regulations listed, as well as the common sense clause covering anything not listed. **Staff reserve the right to moderate you at their discretion at all times.** Please read both sets of guidelines carefully — not knowing a rule is never an excuse.`)
    .buttons(
      ui.button({ id: 'rules:discord:0', label: 'Discord Guidelines', emoji: 'discord', must: true }),
      ui.button({ id: 'rules:game:0', label: 'In-game Guidelines', emoji: 'game', must: true }),
    )
    .footer();
  return ui.payload(c);
}

// Splits rule blocks into pages that stay under Discord's 4000 character V2 limit.
function paginate(blocks, max = 3200) {
  const pages = []; let cur = '';
  for (const b of blocks) {
    if (cur && (cur.length + b.length + 2) > max) { pages.push(cur); cur = ''; }
    cur += (cur ? '\n\n' : '') + b;
  }
  if (cur) pages.push(cur);
  return pages;
}

function rulesPage(kind, page) {
  const pages = kind === 'discord' ? paginate(content.discordRules.split('\n\n')) : paginate(content.gameRules);
  const p = Math.max(0, Math.min(page, pages.length - 1));
  const title = kind === 'discord' ? 'Discord Guidelines' : 'In-game Guidelines';
  const c = ui.card().text(`## ${E.str(kind === 'discord' ? 'discord' : 'game', true)} ${title}${pages.length > 1 ? `\n-# Page ${p + 1} of ${pages.length}` : ''}`).sep().text(pages[p]);
  if (pages.length > 1) {
    c.sep().buttons(
      ui.button({ id: `rules:${kind}:${p - 1}`, label: 'Previous', disabled: p === 0 }),
      ui.button({ id: `rules:${kind}:${p + 1}`, label: p + 2 > pages.length ? 'End' : 'Next', style: ButtonStyle.Primary, disabled: p === pages.length - 1 }),
    );
  }
  return ui.payload(c, { ephemeral: true });
}

function links() {
  const c = ui.card().banner('links').sep()
    .text(`${H('links', 'Resources & Links')}\n> You can navigate the selection of important links and resources imperative for your place in the community here @ ${cfg.short}. Our team keeps this page up to date, so check back whenever you need something.`);
  for (const g of content.links) {
    c.sep().text(`## ${E.str(g.emoji)} ${g.title}`);
    for (const it of g.items) c.section(`**${it.label}**`, ui.button({ url: it.url, hint: `${it.label} ${g.title}` }));
  }
  return ui.payload(c.sep().footer());
}

function departments() {
  const c = ui.card().banner('departments').sep()
    .text(`${H('departments', 'Departments', true)}\n> Browse our departments and apply to the one that fits you best. Make sure you meet the requirements of a department before you apply.`);
  for (const d of content.departments) {
    c.sep().section(`### ${d.name}\n${d.desc}`, ui.button({ url: d.url, label: 'Apply', hint: d.name, must: true }));
  }
  return ui.payload(c.sep().footer());
}

function assistance() {
  const c = ui.card().banner('assistance').sep()
    .text(`${H('assistance', `Contact Us — ${cfg.serverName}`)}\n> Need to speak with someone? Open a ticket and our team will help you out. Select the category that best suits your inquiry. Please be patient once your ticket is open — a member of staff will be with you as soon as they can.`)
    .sep()
    .text('**Choose your category:**\n**General** for regular inquiries able to be handled by all staff.\n**Management** for imperative inquiries requiring a high rank.')
    .buttons(
      ui.button({ id: 'ticket:open:general', label: 'General', emoji: 'general' }),
      ui.button({ id: 'ticket:open:management', label: 'Management', style: ButtonStyle.Danger, color: true, emoji: 'management' }),
    )
    .footer();
  return ui.payload(c);
}

const marketMaintenance = () => cfg.flag('MARKET_MAINTENANCE', true);

function market() {
  const m = content.market;
  const mt = marketMaintenance();
  const menu = new StringSelectMenuBuilder().setCustomId('market:select').setPlaceholder(mt ? 'In Maintenance' : 'Browse our market!').setDisabled(mt)
    .addOptions(m.items.slice(0, 25).map((i) => ({ label: i.label.slice(0, 100), value: i.id, description: i.price.slice(0, 100) })));
  menu._must = true;   // every item in the dropdown gets an emoji
  const b = (id, label, emoji) => ui.button({ id: `market:${id}`, label: mt ? 'In Maintenance' : label, emoji: mt ? 'maintenance' : emoji, disabled: mt, must: true });
  const row = [b('claim', 'Claim Purchase', 'cart'), b('queue', 'View Queue', 'queue')];
  if (mt) row.push(b('merch', 'Server Merch', 'merch'));
  else if (cfg.env('MERCH_URL')) row.push(ui.button({ label: 'Server Merch', url: cfg.env('MERCH_URL'), emoji: 'merch', must: true }));
  row.push(b('tos', 'Marketplace TOS', 'tos'));
  const c = ui.card().banner('marketplace').sep()
    .text(`${H('market', `${cfg.short} Marketplace`, true)}\n> ${m.intro} Link your Roblox account first so we can confirm your purchase.\n> -# ${m.disclaimer}${mt ? '\n> -# The marketplace is currently in maintenance.' : ''}`)
    .text(`## ${E.str('sale', true)} On Sale Items`)
    .select(menu).buttons(...row).footer();
  return ui.payload(c);
}

function marketItem(item) {
  const c = ui.card().text(`## ${E.str('market')} ${item.label}\n**Price:** ${item.price}\n${item.desc}`);
  if (item.gamepassId) c.sep().buttons(ui.button({ label: 'View on Roblox', url: `https://www.roblox.com/game-pass/${item.gamepassId}`, emoji: 'links' }));
  return ui.payload(c, { ephemeral: true });
}

function marketTos() {
  return ui.payload(ui.card().text(`## ${E.str('tos')} Marketplace TOS`).sep().text(content.market.tos), { ephemeral: true });
}

function verification() {
  const c = ui.card().banner('verification').sep()
    .text(`${H('verify', `${cfg.short} Verification`)}\n> Welcome to **${cfg.serverName}**. Verify your Roblox account to unlock the rest of the community — your server nickname will be set to your Roblox username automatically. Each Roblox account can only be linked to one Discord account.`)
    .sep()
    .buttons(ui.button({ id: 'verify:start', label: 'Verify', plain: true }))
    .footer();
  return ui.payload(c);
}

module.exports = { dashboard, regulations, links, departments, assistance, market, marketItem, marketTos, verification, marketMaintenance, rulesPage, paginate };

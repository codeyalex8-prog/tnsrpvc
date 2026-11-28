// Marketplace: Claim Purchase -> checks the buyer is linked + owns the game pass in their Roblox inventory
// -> either gives a role straight away or asks for details and puts the order in the queue (ads etc.).
const { StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require('discord.js');
const cfg = require('../config');
const db = require('../lib/db');
const ui = require('../lib/ui');
const E = require('../lib/emojis');
const rb = require('../lib/roblox');
const perms = require('../lib/perms');
const { getChannel } = require('../lib/channels');
const panels = require('../panels');
const content = require('../content');

const item = (id) => content.market.items.find((x) => x.id === id);
const fieldsOf = (it) => (it.fields?.length ? it.fields : [{ id: 'details', label: 'Order details', long: true }]).slice(0, 5);
const err = (title, body) => ui.notice(title, body, { emoji: 'cross' });
const clip = (t, n = 300) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

// Returns null if OK, otherwise a notice payload explaining why the claim can't go ahead.
async function checkClaim(userId, it) {
  const link = db.getLink(userId);
  if (!link) return { link, problem: err('Link your Roblox account', 'You need to verify first. Use the **Verify** button on the verification panel (or `/link`), then come back.') };
  if (!it.gamepassId) return { link, problem: err('Item not available', 'This item has not been set up for claiming yet. Please open a ticket.') };
  if (db.hasClaim(userId, it.id)) return { link, problem: err('Already claimed', `You have already claimed **${it.label}** on this account.`) };
  let owns;
  try { owns = await rb.ownsItem(link.robloxId, 'GamePass', it.gamepassId); } catch { return { link, problem: err('Roblox unreachable', 'I could not check your inventory right now. Please try again in a moment.') }; }
  if (owns === 'private') return { link, problem: err('Inventory is private', `Set your Roblox inventory to public (Settings > Privacy) while you claim, then try again. Linked account: **${link.robloxName}**.`) };
  if (!owns) return { link, problem: err('Purchase not found', `I could not find **${it.label}** in the inventory of **${link.robloxName}**. Buy the game pass on Roblox first, then press Claim Purchase again.`) };
  return { link, problem: null };
}

// Staff purchase log (CHANNEL_MARKET_LOGS): every successful claim, so disputes can be checked later.
async function logClaim(client, { userId, link, it, how, queueNumber }) {
  const ch = await getChannel(client, 'CHANNEL_MARKET_LOGS');
  if (!ch) return;
  const ts = Math.floor(Date.now() / 1000);
  const c = ui.card().banner('marketplace').sep()
    .text(`## ${E.str('cart')} Purchase Claimed — ${it.label}\n**Discord:** <@${userId}> (\`${userId}\`)\n**Roblox:** [${link.robloxName}](https://www.roblox.com/users/${link.robloxId}/profile) (\`${link.robloxId}\`)\n**Item:** ${it.label} · ${it.price}\n**Game pass:** [${it.gamepassId}](https://www.roblox.com/game-pass/${it.gamepassId})\n**Result:** ${how}${queueNumber ? `\n**Queue order:** #${queueNumber}` : ''}\n**Claimed:** <t:${ts}:F> | <t:${ts}:R>`)
    .footer();
  await ch.send(ui.payload(c)).catch((e) => require('../lib/alerts').warn('Could not post a purchase log', `Posting to CHANNEL_MARKET_LOGS failed (${e.message}). Check the channel ID and my permissions there.`, { key: 'log:market', cooldown: 1800 }));
}

const maintenance = (i) => i.reply(err('In Maintenance', 'The marketplace is currently in maintenance. Please check back soon.'));

// ── claim ──
function claimMenu(i) {
  const menu = new StringSelectMenuBuilder().setCustomId('market:claimpick').setPlaceholder('Which purchase are you claiming?')
    .addOptions(content.market.items.slice(0, 25).map((x) => ({ label: x.label.slice(0, 100), value: x.id, description: x.price.slice(0, 100) })));
  menu._must = true;
  return i.reply(ui.payload(ui.card().text(`## ${E.str('cart', true)} Claim Purchase\nSelect the item you bought. I will check your linked Roblox inventory.`).sep().select(menu), { ephemeral: true }));
}

async function claimPick(i) {
  const it = item(i.values[0]);
  if (!it) return i.update(ui.edit(err('Item not found', null)));
  await i.deferUpdate();
  const { link, problem } = await checkClaim(i.user.id, it);
  if (problem) return i.editReply(ui.edit(problem));

  if (it.type === 'role') {
    if (!it.roleId) return i.editReply(ui.edit(err('Item not available', 'No role is configured for this item. Please open a ticket.')));
    try { await i.member.roles.add(it.roleId, `Market claim: ${it.label}`); } catch (e) { require('../lib/alerts').warn('Market role could not be given', `Giving role \`${it.roleId}\` for **${it.label}** to <@${i.user.id}> failed (${e.message}). Check the role ID and that my role is above it.`, { key: `perm:market:${it.id}`, cooldown: 900 }); return i.editReply(ui.edit(err('Could not give role', 'I could not give you the role. Please open a ticket.'))); }
    db.addClaim(i.user.id, it.id, { robloxId: link.robloxId });
    await logClaim(i.client, { userId: i.user.id, link, it, how: 'Role given instantly' });
    return i.editReply(ui.edit(ui.notice('Purchase Claimed', `**${it.label}** has been added to your account.`, { ephemeral: false })));
  }
  const c = ui.card().text(`## ${E.str('check')} Purchase Verified\nI found **${it.label}** in the inventory of **${link.robloxName}**. Press continue to fill in your order details and join the queue.`)
    .sep().buttons(ui.button({ id: `market:fill:${it.id}`, label: 'Continue', emoji: 'claim' }));
  return i.editReply(ui.edit(ui.payload(c, { ephemeral: true })));
}

function fillModal(i, itemId) {
  const it = item(itemId);
  if (!it) return i.reply(err('Item not found', null));
  if (db.hasClaim(i.user.id, it.id)) return i.reply(err('Already claimed', `You have already claimed **${it.label}**.`));
  const m = new ModalBuilder().setCustomId(`market:qmodal:${it.id}`).setTitle(it.label.slice(0, 45));
  for (const f of fieldsOf(it)) {
    m.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId(f.id).setLabel(f.label.slice(0, 45)).setStyle(f.long ? TextInputStyle.Paragraph : TextInputStyle.Short).setMaxLength(f.long ? 1000 : 100).setRequired(true)));
  }
  return i.showModal(m);
}

function queueCard(q, { done } = {}) {
  const lines = q.answers.map((a) => `**${a.label}:** ${a.value}`).join('\n');
  const c = ui.card().text(`## ${E.str(done ? 'check' : 'queue')} Queue #${q.number} — ${q.itemLabel}${done ? ' (Completed)' : ''}\n**Buyer:** <@${q.userId}>\n**Roblox:** [${q.robloxName}](https://www.roblox.com/users/${q.robloxId}/profile)`)
    .sep().text(lines);
  if (!done) c.sep().buttons(ui.button({ id: `market:done:${q.number}`, label: 'Mark Complete', emoji: 'done' }));
  return c;
}

async function submitQueue(i, itemId) {
  const it = item(itemId);
  await i.deferReply({ flags: 64 });
  if (!it) return i.editReply(ui.edit(err('Item not found', null)));
  const { link, problem } = await checkClaim(i.user.id, it); // re-check: stops double claims + refunds/transfers
  if (problem) return i.editReply(ui.edit(problem));
  const answers = fieldsOf(it).map((f) => ({ label: f.label, value: i.fields.getTextInputValue(f.id) }));
  const q = db.addQueue({ userId: i.user.id, robloxId: link.robloxId, robloxName: link.robloxName, itemId: it.id, itemLabel: it.label, answers });
  db.addClaim(i.user.id, it.id, { robloxId: link.robloxId, queue: q.number });
  await logClaim(i.client, { userId: i.user.id, link, it, how: 'Added to the queue', queueNumber: q.number });
  const ch = await getChannel(i.client, 'CHANNEL_MARKET_QUEUE');
  if (ch) await ch.send(ui.payload(queueCard(q))).catch((e) => require('../lib/alerts').warn('Could not post a queue order', `Posting to CHANNEL_MARKET_QUEUE failed (${e.message}). New orders are saved but staff will not see them there until this is fixed.`, { key: 'log:queue', cooldown: 1800 }));
  const pos = db.pendingQueue().findIndex((x) => x.number === q.number) + 1;
  return i.editReply(ui.edit(ui.notice('Added to the Queue', `**${it.label}** is now in the queue at position **#${pos}** (order #${q.number}). We will DM you when it is done.`, { ephemeral: false })));
}

async function markDone(i, number, byUser) {
  const q = db.getQueueEntry(number);
  if (!q || q.status !== 'pending') return { ok: false, q };
  db.updateQueue(q.number, { status: 'done', doneBy: byUser.id, doneAt: Math.floor(Date.now() / 1000) });
  const buyer = await i.client.users.fetch(q.userId).catch(() => null);
  if (buyer) await buyer.send(ui.payload(ui.card().text(`## ${E.str('check')} Order Complete\nYour **${q.itemLabel}** order (#${q.number}) has been completed. Thank you for supporting ${cfg.serverName}!`))).catch(() => {});
  return { ok: true, q };
}

async function done(i, number) {
  if (!perms.isStaff(i.member)) return i.reply(err('No permission', 'Only staff can complete orders.'));
  const r = await markDone(i, number, i.user);
  if (!r.ok) return i.reply(err('Already handled', 'That order is not pending any more.'));
  return i.update(ui.edit(ui.payload(queueCard(r.q, { done: true }))));
}

// ── view queue ──
function viewQueue(i) {
  const q = db.pendingQueue();
  let body = 'The queue is currently empty.';
  if (q.length) {
    body = ''; let shown = 0;
    for (const e of q) {
      const line = `**${shown + 1}.** ${e.itemLabel} — <@${e.userId}> · <t:${e.createdAt}:R>\n`;
      if (body.length + line.length > 3500) break;
      body += line; shown += 1;
    }
    if (q.length > shown) body += `-# +${q.length - shown} more`;
  }
  return i.reply(ui.payload(ui.card().text(`## ${E.str('queue')} Market Queue`).sep().text(body), { ephemeral: true }));
}

module.exports = async function market(i) {
  const [, action, arg] = i.customId.split(':');
  if (i.isStringSelectMenu() && action === 'select') {
    const it = item(i.values[0]);
    return i.reply(it ? panels.marketItem(it) : err('Item not found', null));
  }
  if (panels.marketMaintenance() && ['claim', 'claimpick', 'fill', 'qmodal', 'queue', 'tos'].includes(action)) return maintenance(i);
  if (action === 'tos') return i.reply(panels.marketTos());
  if (action === 'queue') return viewQueue(i);
  if (action === 'claim') return claimMenu(i);
  if (action === 'claimpick') return claimPick(i);
  if (action === 'fill') return fillModal(i, arg);
  if (action === 'qmodal') return submitQueue(i, arg);
  if (action === 'done') return done(i, arg);
};
module.exports.markDone = markDone;

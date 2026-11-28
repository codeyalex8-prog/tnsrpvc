const {
  ChannelType, PermissionFlagsBits: P, ModalBuilder, TextInputBuilder, TextInputStyle,
  ActionRowBuilder, ButtonStyle, AttachmentBuilder, MessageFlags,
} = require('discord.js');
const cfg = require('../config');
const db = require('../lib/db');
const perms = require('../lib/perms');
const ui = require('../lib/ui');
const E = require('../lib/emojis');
const ping = require('../lib/ping');
const { getRobloxInfo } = require('../lib/roblox');
const { buildTranscript } = require('../lib/transcript');
const { getChannel } = require('../lib/channels');

const TYPES = {
  general: { label: 'General', category: 'TICKET_CATEGORY_GENERAL', ping: 'TICKET_PING_GENERAL' },
  management: { label: 'Management', category: 'TICKET_CATEGORY_MANAGEMENT', ping: 'TICKET_PING_MANAGEMENT' },
  market: { label: 'Market', category: 'TICKET_CATEGORY_MARKET', ping: 'TICKET_PING_MARKET' },
};
const EPHEMERAL = { flags: MessageFlags.Ephemeral };

const row = (input) => new ActionRowBuilder().addComponents(input);
const input = (id, label, style, extra = {}) => {
  const t = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(extra.required ?? true).setMaxLength(extra.max || 1000);
  if (extra.placeholder) t.setPlaceholder(extra.placeholder);
  return t;
};

function canControl(member, t) {
  return t.type === 'management' ? perms.isManagement(member) : perms.isStaff(member);
}

// ───────── open ─────────
function openModal(i, type) {
  const T = TYPES[type];
  const open = db.openTickets((t) => t.openerId === i.user.id && t.type === type);
  if (open.length >= Number(cfg.env('MAX_OPEN_TICKETS', 1))) {
    return i.reply(ui.notice('Ticket limit reached', `You already have an open ${T.label} ticket: <#${open[0].channelId}>`, { emoji: 'cross' }));
  }
  const m = new ModalBuilder().setCustomId(`ticket:modal:${type}`).setTitle(`${T.label} Ticket`);
  if (type === 'market') {
    m.addComponents(
      row(input('item', 'What are you purchasing / claiming?', TextInputStyle.Short, { max: 100 })),
      row(input('details', 'Order details', TextInputStyle.Paragraph, { placeholder: 'Transaction / gamepass info, anything staff should know' })),
    );
  } else {
    m.addComponents(row(input('inquiry', 'Ticket Inquiry', TextInputStyle.Paragraph, { placeholder: 'Tell us how we can help you' })));
  }
  return i.showModal(m);
}

function ticketMessage(t, member, rb) {
  const T = TYPES[t.type];
  const pingStr = ping.parse(cfg.env(T.ping));
  const info = rb
    ? `**Roblox Profile:** [Click Here](https://www.roblox.com/users/${rb.id}/profile)\n**Username:** ${rb.name} ( \`${rb.id}\` )\n**Account Created:** <t:${rb.created}:D> | <t:${rb.created}:R>`
    : '**Roblox Profile:** Not found\n**Username:** Unknown';
  const c = ui.card({ color: t.type === 'management' ? 0xed4245 : undefined })
    .banner('assistance').sep()
    .text(`# ${E.str('wave')} Hello ${member.displayName} — ${T.label}${pingStr ? `\n${E.str('bell')} ${pingStr}` : ''}\n> We kindly ask that you refrain from pinging members of our team, we will be with you as soon as possible. Any left-out details, we encourage you to add it here.`)
    .sep()
    .text(`## ${E.str('user')} User Information\n${info}`)
    .text(`### Ticket Inquiry —\n\`\`\`\n${t.inquiry.replace(/```/g, "'''")}\n\`\`\``)
    .sep()
    .buttons(ui.button({ id: 'ticket:staff', label: 'Staff Controls', emoji: 'staff' }))
    .footer();
  return ui.payload(c, { mentions: ping.mentions });
}

async function createTicket(i, type) {
  await i.deferReply(EPHEMERAL);
  const T = TYPES[type];
  const guild = i.guild;
  const inquiry = type === 'market'
    ? `Item: ${i.fields.getTextInputValue('item')}\nDetails: ${i.fields.getTextInputValue('details')}`
    : i.fields.getTextInputValue('inquiry');

  const staffRoles = [...new Set([...cfg.list('ROLE_STAFF_IDS'), ...cfg.list('ROLE_MANAGEMENT_IDS')])];
  const allowRoles = (type === 'management' ? cfg.list('ROLE_MANAGEMENT_IDS') : staffRoles).filter((id) => guild.roles.cache.has(id));
  const num = String(db.nextNumber(type)).padStart(4, '0');
  const base = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];

  const channel = await guild.channels.create({
    name: `${type}-${num}`,
    type: ChannelType.GuildText,
    parent: cfg.env(T.category),
    topic: `${T.label} ticket #${num} • opened by ${i.user.tag} (${i.user.id})`,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [P.ViewChannel] },
      { id: i.user.id, allow: base },
      ...allowRoles.map((id) => ({ id, allow: [...base, P.ManageMessages] })),
      { id: guild.members.me.id, allow: [...base, P.ManageChannels, P.ManageMessages] },
    ],
  });

  const t = { channelId: channel.id, number: num, type, openerId: i.user.id, openerTag: i.user.tag, inquiry, createdAt: Date.now(), claimedBy: null, status: 'open' };
  db.addTicket(t);
  const rb = await getRobloxInfo(i.member).catch(() => null);
  await channel.send(ticketMessage(t, i.member, rb));
  return i.editReply(ui.edit(ui.notice('Ticket Created', `Your ticket has been opened: ${channel}`, { ephemeral: false })));
}

// ───────── staff controls ─────────
async function staffPanel(i) {
  const t = db.getTicket(i.channelId);
  if (!t || t.status !== 'open') return i.reply(ui.notice('Not a ticket', 'This channel is not an open ticket.', { emoji: 'cross' }));
  if (!canControl(i.member, t)) return i.reply(ui.notice('No permission', 'Only staff can use these controls.', { emoji: 'cross' }));
  const btns = [
    ui.button({ id: 'ticket:claim', label: 'Claim', style: ButtonStyle.Success, emoji: 'claim' }),
    ui.button({ id: 'ticket:close', label: 'Close', style: ButtonStyle.Danger, emoji: 'close' }),
    ui.button({ id: 'ticket:reqclose', label: 'Request Close', emoji: 'request' }),
  ];
  if (t.type === 'general') btns.push(ui.button({ id: 'ticket:escalate', label: 'Escalate to Management', style: ButtonStyle.Primary, emoji: 'escalate' }));
  const c = ui.card()
    .text(`## ${E.str('staff')} Staff Controls\n-# Ticket #${t.number} • ${t.claimedBy ? `Claimed by <@${t.claimedBy}>` : 'Unclaimed'}`)
    .sep().buttons(...btns);
  return i.reply(ui.payload(c, { ephemeral: true }));
}

async function claim(i) {
  const t = db.getTicket(i.channelId);
  if (!t || !canControl(i.member, t)) return i.reply(ui.notice('No permission', 'Only staff can do that.', { emoji: 'cross' }));
  if (t.claimedBy) return i.reply(ui.notice('Already claimed', `This ticket is already claimed by <@${t.claimedBy}>.`, { emoji: 'cross' }));
  db.updateTicket(t.channelId, { claimedBy: i.user.id });
  await i.update(ui.edit(ui.notice('Ticket Claimed', 'You have claimed this ticket.', { ephemeral: false })));
  return i.channel.send(ui.payload(ui.card().text(`## ${E.str('claim')} Ticket Claimed\nThis ticket has been claimed by ${i.user}. They will be assisting you.`)));
}

function closeModal(i) {
  const t = db.getTicket(i.channelId);
  if (!t || !canControl(i.member, t)) return i.reply(ui.notice('No permission', 'Only staff can do that.', { emoji: 'cross' }));
  return i.showModal(new ModalBuilder().setCustomId('ticket:closemodal').setTitle('Close Ticket')
    .addComponents(row(input('reason', 'Reason', TextInputStyle.Short, { max: 200 }))));
}

async function requestClose(i) {
  const t = db.getTicket(i.channelId);
  if (!t || !canControl(i.member, t)) return i.reply(ui.notice('No permission', 'Only staff can do that.', { emoji: 'cross' }));
  await i.update(ui.edit(ui.notice('Request Sent', 'Close request sent to the ticket owner.', { ephemeral: false })));
  const c = ui.card().text(`## ${E.str('request')} Close Requested\n${i.user} has requested to close this ticket. <@${t.openerId}>, is there anything else you need help with?`)
    .sep().buttons(
      ui.button({ id: 'ticket:accept', label: 'Close Ticket', style: ButtonStyle.Danger, emoji: 'close' }),
      ui.button({ id: 'ticket:deny', label: 'Keep Open', style: ButtonStyle.Secondary }),
    );
  return i.channel.send(ui.payload(c, { mentions: { users: [t.openerId] } }));
}

async function answerClose(i, accept) {
  const t = db.getTicket(i.channelId);
  if (!t) return;
  if (i.user.id !== t.openerId && !canControl(i.member, t)) return i.reply(ui.notice('Not for you', 'Only the ticket owner can answer this.', { emoji: 'cross' }));
  if (!accept) return i.update(ui.edit(ui.payload(ui.card().text(`## ${E.str('check')} Request Declined\n${i.user} wants to keep this ticket open.`))));
  await i.deferUpdate();
  return closeTicket(i.channel, i.user, 'Close requested by staff, accepted by ticket owner');
}

async function escalate(i) {
  const t = db.getTicket(i.channelId);
  if (!t || t.type !== 'general') return i.reply(ui.notice('Cannot escalate', 'Only general tickets can be escalated.', { emoji: 'cross' }));
  if (!canControl(i.member, t)) return i.reply(ui.notice('No permission', 'Only staff can do that.', { emoji: 'cross' }));
  await i.deferUpdate();
  const ch = i.channel;
  const mgmt = cfg.list('ROLE_MANAGEMENT_IDS').filter((id) => i.guild.roles.cache.has(id));
  const staffOnly = cfg.list('ROLE_STAFF_IDS').filter((id) => !mgmt.includes(id) && i.guild.roles.cache.has(id));
  const cat = cfg.env(TYPES.management.category);
  if (cat) await ch.setParent(cat, { lockPermissions: false }).catch(() => {});
  for (const id of staffOnly) await ch.permissionOverwrites.edit(id, { ViewChannel: false }).catch(() => {});
  for (const id of mgmt) await ch.permissionOverwrites.edit(id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, ManageMessages: true }).catch(() => {});
  await ch.setName(`escalated-${t.number}`).catch(() => {});
  db.updateTicket(t.channelId, { type: 'management', escalatedBy: i.user.id, claimedBy: null });
  const pingStr = ping.parse(cfg.env(TYPES.management.ping));
  const c = ui.card({ color: 0xed4245 }).text(`## ${E.str('escalate')} Ticket Escalated\nThis ticket was escalated to **Management** by ${i.user}.${pingStr ? `\n${E.str('bell')} ${pingStr}` : ''}`);
  return ch.send(ui.payload(c, { mentions: ping.mentions }));
}

// ───────── close + transcript ─────────
async function closeTicket(channel, closer, reason) {
  const t = db.getTicket(channel.id);
  if (!t || t.status === 'closed') return;
  db.updateTicket(channel.id, { status: 'closed', closedBy: closer.id, reason, closedAt: Date.now() });
  await channel.send(ui.payload(ui.card().text(`## ${E.str('close')} Ticket Closing\nThis ticket is being closed by ${closer}. This channel will be deleted in **5 seconds**.`))).catch(() => {});

  const { name, buffer } = await buildTranscript(channel, t, { closedBy: `${closer.tag} (${closer.id})`, reason });
  const T = TYPES[t.type] || TYPES.general;
  const file = () => new AttachmentBuilder(buffer, { name });

  const dm = ui.card().banner('assistance').sep()
    .text(`## Your ticket was closed\n> **Type:** ${T.label.toLowerCase()}\n> **Closed by:** ${closer}\n> **Reason:** ${reason}`)
    .text('Thank you for contacting us! A copy of the conversation is attached below.')
    .file(name).footer();
  const opener = await channel.client.users.fetch(t.openerId).catch(() => null);
  if (opener) await opener.send(ui.payload(dm, { files: [file()] })).catch(() => {});

  const logCh = await getChannel(channel.client, 'CHANNEL_TRANSCRIPTS');
  if (logCh) {
    const log = ui.card().banner('assistance').sep()
      .text(`## ${E.str('assistance')} Ticket Closed — ${T.label} #${t.number}\n**Opened by:** <@${t.openerId}>\n**Claimed by:** ${t.claimedBy ? `<@${t.claimedBy}>` : 'Nobody'}\n**Closed by:** ${closer}\n**Reason:** ${reason}`)
      .file(name).footer();
    await logCh.send(ui.payload(log, { files: [file()] })).catch((e) => require('../lib/alerts').warn('Could not post a ticket transcript', `Posting to CHANNEL_TRANSCRIPTS failed (${e.message}). The opener still got their DM copy.`, { key: 'log:transcript', cooldown: 1800 }));
  }
  setTimeout(() => channel.delete('Ticket closed').catch(() => {}), 5000);
}

async function closeFromModal(i) {
  const t = db.getTicket(i.channelId);
  if (!t || !canControl(i.member, t)) return i.reply(ui.notice('No permission', 'Only staff can do that.', { emoji: 'cross' }));
  await i.deferReply(EPHEMERAL);
  await i.editReply(ui.edit(ui.notice('Closing', 'Generating transcript and closing the ticket…', { ephemeral: false })));
  return closeTicket(i.channel, i.user, i.fields.getTextInputValue('reason'));
}

// ───────── router ─────────
module.exports = async function handle(i) {
  const [, action, arg] = i.customId.split(':');
  if (action === 'open') return openModal(i, arg);
  if (action === 'modal') return createTicket(i, arg);
  if (action === 'staff') return staffPanel(i);
  if (action === 'claim') return claim(i);
  if (action === 'close') return closeModal(i);
  if (action === 'closemodal') return closeFromModal(i);
  if (action === 'reqclose') return requestClose(i);
  if (action === 'accept') return answerClose(i, true);
  if (action === 'deny') return answerClose(i, false);
  if (action === 'escalate') return escalate(i);
};
module.exports.closeTicket = closeTicket;
module.exports.openModal = openModal;

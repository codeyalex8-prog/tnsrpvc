// Security system (prison). Ported from Codey's Customs and rebuilt for TSRP (Components V2, footer image only).
//  /setupsecurity        (owner) -> creates the "Prisoner" role and locks it out of every channel (also channels made later)
//  /channelpanelsetup    (owner) -> builds the prison category + appeal channel + panel
//  /jail  /unjail                -> manual prison. Roles are saved and ALWAYS given back on release.
//  antiraid.js                   -> automatic raid detection; it calls imprison() / release() from this file.
const { PermissionFlagsBits: P, ChannelType, AttachmentBuilder } = require('discord.js');
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');
const ML = require('./modlog');
const perms = require('./perms');
const { getChannel } = require('./channels');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROLE_NAME = 'Prisoner';
const ts = (ms) => Math.floor(ms / 1000);
const S = () => db.sec();
const jailedMap = () => db.jailed();

// everything a prisoner must not be able to do in a channel
const DENY = {
  ViewChannel: false, SendMessages: false, SendMessagesInThreads: false, CreatePublicThreads: false, CreatePrivateThreads: false,
  AddReactions: false, ReadMessageHistory: false, AttachFiles: false, EmbedLinks: false, UseApplicationCommands: false,
  Connect: false, Speak: false, Stream: false, RequestToSpeak: false,
};

const prisonerId = () => S().prisonerRoleId || '';
const getRole = (g) => g.roles.cache.get(prisonerId()) || null;
const validRoles = (g, ids) => ids.filter((id) => g.roles.cache.has(id));
const hasAny = (m, ids) => !!m && ids.some((id) => m.roles?.cache?.has(id));

// ---------------- who is who ----------------
//  IMMUNE: OWNER_IDS accounts, the server owner, this bot, and members the owner adds with /immune (or the owner panel).
//  RELEASE: only owners can release a prisoner (button, /unjail, or by taking the role off by hand).
//  PRISON_STAFF_ROLE_IDS (optional): these roles see + get pinged in appeal tickets and can close them. They cannot release.
const staffRoles = () => {
  const a = cfg.list('PRISON_STAFF_ROLE_IDS');
  if (a.length) return a;
  return [...cfg.list('ROLE_STAFF_IDS'), ...cfg.list('ROLE_MANAGEMENT_IDS')];
};
const immuneIds = () => Object.keys(S().immune || {});

function isImmune(guild, userId) {
  if (userId === guild.client.user.id) return true;
  if (perms.isOwner(userId) || guild.ownerId === userId) return true;
  return !!S().immune?.[userId];
}
const baseAllowed = (guild, userId) => perms.isOwner(userId) || guild.ownerId === userId || userId === guild.client.user.id;
const mayGiveAdmin = (guild, userId) => isImmune(guild, userId);
const mayRemovePrisoner = (guild, userId) => baseAllowed(guild, userId);
function isPrisonStaff(member) {
  if (!member) return false;
  if (perms.isOwner(member.id)) return true;
  const ids = staffRoles();
  return ids.length ? hasAny(member, ids) : member.permissions.has(P.ModerateMembers);
}

// ---------------- channel lock ----------------
function hasDeny(ch, roleId) {
  const o = ch.permissionOverwrites?.cache?.get(roleId);
  return !!o && o.deny.has(P.ViewChannel) && o.deny.has(P.SendMessages);
}
// the prison appeal space and appeal tickets must stay visible to prisoners, so they are never locked
function isPrisonSpace(ch, roleId) {
  if (ch.topic?.startsWith('prison')) return true;
  const s = S();
  if (ch.id === s.prisonChannelId || ch.id === s.prisonCategoryId || (s.prisonCategoryId && ch.parentId === s.prisonCategoryId)) return true;
  const o = ch.permissionOverwrites?.cache?.get(roleId);
  return !!o && o.allow.has(P.ViewChannel); // someone deliberately opened it for the Prisoner role
}
async function lockChannel(ch, role) {
  if (!ch.permissionOverwrites || ch.isThread?.() || hasDeny(ch, role.id) || isPrisonSpace(ch, role.id)) return false;
  await ch.permissionOverwrites.edit(role, DENY, { reason: 'Security: Prisoner role locked out' });
  return true;
}
async function lockAll(guild, role) {
  const chans = await guild.channels.fetch();
  let locked = 0, skipped = 0, failed = 0;
  for (const ch of chans.values()) {
    if (!ch) continue;
    try { (await lockChannel(ch, role)) ? (locked++, await sleep(300)) : skipped++; } catch { failed++; }
  }
  return { locked, skipped, failed };
}

async function ensureRole(g, who) {
  await g.roles.fetch();
  let role = getRole(g) || g.roles.cache.find((r) => r.name === ROLE_NAME);
  let created = false;
  if (!role) {
    role = await g.roles.create({ name: ROLE_NAME, color: 0x2b2b2b, permissions: [], hoist: false, mentionable: false, reason: `Security setup by ${who}` });
    created = true;
  }
  S().prisonerRoleId = role.id; db.save();
  return { role, created };
}

// ---------------- alerts ----------------
async function alertOwners(client, text) {
  const ch = await getChannel(client, 'CHANNEL_SECURITY_LOGS', 'CHANNEL_MOD_LOGS');
  const owners = perms.ownerIds();
  if (ch) {
    await ch.send(ui.payload(ui.card({ color: 0xed4245 }).text(`## ${E.str('warn')} Security alert\n${text}`.slice(0, 3800)).footer(),
      { top: [owners.map((o) => `<@${o}>`).join(' ')], mentions: { users: owners } })).catch(() => {});
  }
  if (cfg.flag('RAID_DM_OWNERS', true)) {
    for (const id of owners) {
      const u = await client.users.fetch(id).catch(() => null);
      await u?.send(ui.payload(ui.card().text(`## ${E.str('warn')} ${cfg.serverName} security\n${text}`.slice(0, 3800)).footer())).catch(() => {});
    }
  }
}

// ---------------- imprison / release (used by /jail, /unjail, the appeal ticket and the anti-raid system) ----------------
// opts: { by (userId|null), reason, details: [lines shown in the appeal ticket], source: 'manual'|'raid', drop: [roleIds NOT to give back], force }
async function imprison(client, guild, member, opts) {
  const { by = null, reason, details = [], source = 'manual', drop = [], force = false } = opts;
  if (!force && isImmune(guild, member.id)) return { ok: false, why: 'immune' };
  const { role, created } = await ensureRole(guild, 'security');
  const me = guild.members.me;
  if (created || !S().locked) { S().locked = true; db.save(); lockAll(guild, role).then(() => applyPrisonSpace(guild, role)).catch(() => {}); }
  if (role.position >= me.roles.highest.position) return { ok: false, why: 'role-position' };

  const jailed = jailedMap();
  const had = jailed[member.id];
  if (had) { // already in prison: just add the new evidence
    had.details = [...(had.details || []), ...details].slice(-40); db.save();
    if (!member.roles.cache.has(role.id)) await member.roles.add(role, 'Still jailed').catch(() => {});
    return { ok: true, already: true };
  }
  const keep = member.roles.cache.filter((r) => r.id !== guild.id && (r.managed || r.position >= me.roles.highest.position)); // can't be removed
  const saved = member.roles.cache.filter((r) => r.id !== guild.id && !keep.has(r.id) && !drop.includes(r.id) && r.id !== role.id).map((r) => r.id);
  jailed[member.id] = { roles: saved, by, reason, at: Date.now(), source, details: details.slice(-40) }; db.save();

  let stripped = true;
  try { await member.roles.set([...keep.keys(), role.id], `Prison: ${reason}`.slice(0, 400)); }
  catch {
    stripped = false;
    try { await member.roles.add(role, `Prison: ${reason}`.slice(0, 400)); } catch { /* can't touch this member at all */ }
  }
  const has = (await guild.members.fetch(member.id).catch(() => null))?.roles.cache.has(role.id);
  if (!has) { // could not jail them (they outrank the bot)
    delete jailed[member.id]; db.save();
    const fb = (cfg.env('RAID_UNJAILABLE_ACTION', 'none') || 'none').toLowerCase();
    let did = 'No fallback action is set (RAID_UNJAILABLE_ACTION).';
    if (source === 'raid' && fb === 'kick') did = await member.kick('Anti-raid: could not be jailed').then(() => 'They were **kicked** instead.').catch(() => 'Kick failed too.');
    if (source === 'raid' && fb === 'ban') did = await guild.members.ban(member.id, { reason: 'Anti-raid: could not be jailed' }).then(() => 'They were **banned** instead.').catch(() => 'Ban failed too.');
    await alertOwners(client, `I could **not** imprison <@${member.id}> (their top role is above mine). Move my bot role to the very top.\n${did}\n**Why I tried:** ${reason}`);
    return { ok: false, why: 'hierarchy' };
  }
  await member.voice?.disconnect('Jailed').catch(() => {});
  const panel = S().prisonChannelId;
  await member.send(ui.payload(ui.card().text(
    `## ${E.str('mod')} You were jailed in ${cfg.serverName}\n**Reason:** ${reason}${panel ? `\n\nYou can appeal in <#${panel}> by pressing **Open Appeal Ticket**.` : ''}`).footer())).catch(() => {});
  const k = await ML.record(client, {
    action: 'jail', modId: by, user: member.user, reason,
    extra: `**Source:** ${source === 'raid' ? 'Anti-raid (automatic)' : 'Staff'}${stripped ? '' : '\nCould not strip all roles'}${details.length ? `\n**Evidence:**\n${details.slice(0, 12).join('\n')}` : ''}`,
  });
  return { ok: true, kase: k };
}

async function release(client, guild, member, { by = null, reason = 'No reason given' } = {}) {
  const rec = jailedMap()[member.id];
  const role = getRole(guild);
  const me = guild.members.me;
  const back = (rec?.roles || []).filter((id) => { const r = guild.roles.cache.get(id); return r && !r.managed && r.position < me.roles.highest.position; });
  const now = member.roles.cache.filter((r) => r.id !== guild.id && r.id !== role?.id).map((r) => r.id);
  await member.roles.set([...new Set([...now, ...back])], `Released${by ? ` by ${by}` : ''}`); // roles come back automatically
  delete jailedMap()[member.id]; db.save();
  await closeTicket(client, guild, member.id, { by, reason: `Released: ${reason}`, announce: true });
  await member.send(ui.payload(ui.card().text(`## ${E.str('check')} You were released in ${cfg.serverName}\nYour roles have been given back.`).footer())).catch(() => {});
  return ML.record(client, { action: 'unjail', modId: by, user: member.user, reason, extra: `**Roles given back:** ${back.length}` });
}

// ---------------- appeal tickets ----------------
function evidenceText(rec) {
  const lines = rec?.details || [];
  const body = lines.length ? lines.join('\n') : '• No detailed log was saved for this jailing.';
  return (
    `**Imprisoned:** <t:${ts(rec?.at || Date.now())}:F> (<t:${ts(rec?.at || Date.now())}:R>)\n` +
    `**By:** ${rec?.source === 'raid' ? 'Anti-raid system (automatic)' : rec?.by ? `<@${rec.by}>` : 'Unknown'}\n` +
    `**Reason:** ${rec?.reason || 'Not recorded'}\n\n### Exactly what happened\n${body}`
  ).slice(0, 3400);
}

function ticketPanel(userId, rec, pings) {
  return ui.card()
    .text(`${pings.length ? `${pings.map((r) => `<@&${r}>`).join(' ')}\n` : ''}## ${E.str('mod')} Appeal ticket · <@${userId}>\n> You were placed in prison by **${cfg.serverName}** security. Explain your side here. The owner will read what happened below and decide if you get released.\n\n${evidenceText(rec)}`)
    .sep()
    .buttons(ui.button({ id: `prison_release:${userId}`, label: 'Release prisoner (owner)', emoji: 'check' }), ui.button({ id: 'prison_close', label: 'Close ticket', emoji: 'close' }))
    .footer();
}

async function openTicket(i) {
  const g = i.guild;
  const role = getRole(g);
  const rec = jailedMap()[i.user.id];
  if (!rec && !(role && i.member.roles.cache.has(role.id))) return i.reply(ui.notice('Nothing to appeal', 'You are not in prison.', { emoji: 'cross' }));
  const old = S().tickets?.[i.user.id];
  const oldCh = old && (g.channels.cache.get(old.channelId) || await g.channels.fetch(old.channelId).catch(() => null));
  if (oldCh) return i.reply(ui.notice('Appeal already open', `You already have an appeal open: ${oldCh}`, { emoji: 'cross' }));
  await i.deferReply({ flags: 64 });

  const me = g.members.me;
  const staff = validRoles(g, staffRoles());
  const base = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
  const overwrites = [
    { id: g.id, deny: [P.ViewChannel] },
    { id: i.user.id, allow: base },
    { id: me.id, allow: [...base, P.ManageChannels, P.ManageMessages] },
    ...staff.map((id) => ({ id, allow: [...base, P.ManageMessages] })),
  ];
  const catId = S().prisonCategoryId;
  const name = `appeal-${i.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || i.user.id}`;
  const ch = await g.channels.create({
    name, type: ChannelType.GuildText, parent: catId && g.channels.cache.has(catId) ? catId : undefined,
    topic: `prison:${i.user.id}`, permissionOverwrites: overwrites, reason: `Appeal ticket for ${i.user.tag}`,
  });
  S().tickets = S().tickets || {};
  S().tickets[i.user.id] = { channelId: ch.id, at: Date.now() }; db.save();
  await ch.send(ui.payload(ticketPanel(i.user.id, rec, staff), { mentions: { roles: staff, users: [i.user.id] } }));
  await i.editReply(ui.edit(ui.notice('Appeal opened', `Your appeal ticket is open: ${ch}`, { ephemeral: false })));
  ML.line(i.client, `Appeal ticket opened by <@${i.user.id}>: ${ch}`).catch(() => {});
}

async function transcriptText(ch, userId, reason, by) {
  const out = [];
  let before;
  for (let n = 0; n < 5; n++) { // up to 500 messages
    const batch = await ch.messages.fetch({ limit: 100, before }).catch(() => null);
    if (!batch?.size) break;
    out.push(...batch.values());
    before = batch.last().id;
    if (batch.size < 100) break;
  }
  out.reverse();
  const head = `Prison appeal transcript\nChannel: #${ch.name}\nPrisoner: ${userId}\nClosed by: ${by}\nReason: ${reason}\n${'='.repeat(50)}\n`;
  return head + out.map((m) => `[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content || ''}${m.attachments.size ? ` ${[...m.attachments.values()].map((a) => a.url).join(' ')}` : ''}`).join('\n');
}

async function closeTicket(client, guild, userId, { by = null, reason = 'Closed', announce = false } = {}) {
  const t = S().tickets?.[userId];
  if (!t) return;
  const ch = guild.channels.cache.get(t.channelId) || await guild.channels.fetch(t.channelId).catch(() => null);
  delete S().tickets[userId]; db.save();
  if (!ch) return;
  try { // keep a transcript in the security logs
    const text = await transcriptText(ch, userId, reason, by ? `<@${by}>` : 'system');
    const log = await getChannel(client, 'CHANNEL_SECURITY_LOGS', 'CHANNEL_MOD_LOGS');
    const fname = `appeal-${ch.name}.txt`;
    const c = ui.card()
      .text(`## ${E.str('close')} Prison appeal closed\n**Prisoner:** <@${userId}>\n**Closed by:** ${by ? `<@${by}>` : 'system'}\n**Reason:** ${reason}`)
      .file(fname).footer();
    await log?.send(ui.payload(c, { files: [new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: fname })] }));
  } catch (e) { console.error('appeal transcript', e.message); }
  if (announce) await ch.send(ui.payload(ui.card().text(`## ${E.str('check')} ${reason}\nThis ticket will be deleted in 8 seconds.`))).catch(() => {});
  setTimeout(() => ch.delete('Appeal closed').catch(() => {}), announce ? 8000 : 4000);
}

async function onButton(i) {
  if (!i.isButton()) return false;
  const [id, arg] = i.customId.split(':');
  if (id === 'prison_open') { await openTicket(i); return true; }
  if (id === 'prison_close') {
    if (!isPrisonStaff(i.member)) { await i.reply(ui.notice('No permission', 'Only prison staff can close appeal tickets.', { emoji: 'cross' })); return true; }
    const uid = (i.channel.topic || '').split(':')[1];
    await i.reply(ui.notice('Closing', 'Closing the appeal...'));
    await closeTicket(i.client, i.guild, uid, { by: i.user.id, reason: `Closed by ${i.user.tag}`, announce: true });
    return true;
  }
  if (id === 'prison_release') {
    if (!perms.isOwner(i.user.id)) { await i.reply(ui.notice('Owner only', 'Only the **owner** can release prisoners.', { emoji: 'cross' })); return true; }
    await i.deferReply({ flags: 64 });
    const m = await i.guild.members.fetch(arg).catch(() => null);
    if (!m || !jailedMap()[arg]) { await i.editReply(ui.edit(ui.notice('Not jailed', 'That member is not jailed (anymore).', { emoji: 'cross', ephemeral: false }))); return true; }
    const k = await release(i.client, i.guild, m, { by: i.user.id, reason: `Released from the appeal ticket by ${i.user.tag}` });
    await i.editReply(ui.edit(ui.notice('Released', `Released **${m.user.tag}**. Case **#${k.id}**.`, { ephemeral: false })));
    return true;
  }
  return false;
}

// ---------------- prison space (category + appeal channel + panel) ----------------
function spaceOverwrites(g, role, forPanel) {
  const me = g.members.me;
  const staff = validRoles(g, staffRoles());
  const view = [P.ViewChannel, P.ReadMessageHistory];
  return [
    { id: g.id, deny: [P.ViewChannel] },
    forPanel
      ? { id: role.id, allow: view, deny: [P.SendMessages, P.AddReactions, P.CreatePublicThreads, P.CreatePrivateThreads, P.SendMessagesInThreads] }
      : { id: role.id, allow: view, deny: [P.SendMessages] },
    { id: me.id, allow: [...view, P.SendMessages, P.EmbedLinks, P.AttachFiles, P.ManageChannels, P.ManageMessages, P.ManageRoles] },
    ...staff.map((id) => ({ id, allow: [...view, P.SendMessages, P.ManageMessages] })),
  ];
}
function prisonPanel() {
  return ui.card()
    .text(`## ${E.str('mod')} You are in prison\n> **${cfg.serverName}** security has placed you in prison, so you can't see any other channel. If you think this is a mistake, or you want to explain what happened, open an **appeal ticket** with the button below.\n> The owner will see exactly what happened and decides if you are released. Don't spam the button, one ticket is enough.`)
    .sep()
    .buttons(ui.button({ id: 'prison_open', label: 'Open Appeal Ticket', emoji: 'tickets' }))
    .footer();
}
async function applyPrisonSpace(g, role) { // (re)builds the permissions of the appeal category + channel
  const cat = S().prisonCategoryId && g.channels.cache.get(S().prisonCategoryId);
  const ch = S().prisonChannelId && g.channels.cache.get(S().prisonChannelId);
  if (cat) await cat.permissionOverwrites.set(spaceOverwrites(g, role, false), 'Prison space refreshed').catch(() => {});
  if (ch) await ch.permissionOverwrites.set(spaceOverwrites(g, role, true), 'Prison space refreshed').catch(() => {});
}

// returns { ch, cat, staff } or { error }
async function setupPrisonSpace(g, who, chosen = null) {
  const me = g.members.me;
  if (!me.permissions.has(P.ManageRoles) || !me.permissions.has(P.ManageChannels)) return { error: 'I need **Manage Roles** and **Manage Channels** (or Administrator) first.' };
  const { role } = await ensureRole(g, who);
  let cat = S().prisonCategoryId && (g.channels.cache.get(S().prisonCategoryId) || await g.channels.fetch(S().prisonCategoryId).catch(() => null));
  if (!cat) {
    cat = await g.channels.create({ name: 'Prison', type: ChannelType.GuildCategory, permissionOverwrites: spaceOverwrites(g, role, false), reason: 'Prison setup' });
    S().prisonCategoryId = cat.id; db.save();
  }
  let ch = chosen;
  if (!ch) {
    ch = S().prisonChannelId && (g.channels.cache.get(S().prisonChannelId) || await g.channels.fetch(S().prisonChannelId).catch(() => null));
    if (!ch) ch = await g.channels.create({ name: 'prison-appeal', type: ChannelType.GuildText, parent: cat.id, topic: 'prison-panel: only prisoners and prison staff can see this', permissionOverwrites: spaceOverwrites(g, role, true), reason: 'Prison setup' });
  }
  S().prisonChannelId = ch.id; db.save();
  await ch.permissionOverwrites.set(spaceOverwrites(g, role, true), 'Prison setup').catch(() => {});
  if (ch.parentId !== cat.id) await ch.setParent(cat.id, { lockPermissions: false }).catch(() => {});
  if (S().panelMessageId) await ch.messages.delete(S().panelMessageId).catch(() => {}); // replace the old panel
  const m = await ch.send(ui.payload(prisonPanel()));
  S().panelMessageId = m.id; db.save();
  return { ch, cat, role, staff: validRoles(g, staffRoles()) };
}

// new / reset channels get locked too
async function onChannel(ch) {
  const role = ch.guild && getRole(ch.guild);
  if (!role || ch.isThread?.()) return;
  await lockChannel(ch, role).catch(() => {});
}

// leaving and rejoining does not free a prisoner
async function onJoin(member) {
  if (!jailedMap()[member.id]) return;
  const role = getRole(member.guild);
  if (role) await member.roles.add(role, 'Still jailed').catch(() => {});
}

// ---------------- self-healing (runs every few minutes) ----------------
async function rebuildRole(client, guild, why) { // the Prisoner role was deleted: make a new one and put everyone back
  S().prisonerRoleId = '';
  const { role } = await ensureRole(guild, 'self-heal');
  await lockAll(guild, role);
  await applyPrisonSpace(guild, role);
  for (const id of Object.keys(jailedMap())) {
    const m = await guild.members.fetch(id).catch(() => null);
    await m?.roles.add(role, 'Prisoner role rebuilt').catch(() => {});
  }
  await alertOwners(client, `The **Prisoner** role was rebuilt (${why}). All jailed members were put back in it.`);
  return role;
}
async function tick(client) {
  const g = client.guilds.cache.get(cfg.guildId);
  if (!g || !prisonerId()) return;
  await g.roles.fetch().catch(() => {});
  let role = getRole(g);
  if (!role) role = await rebuildRole(client, g, 'it was missing');
  if (role.permissions.bitfield !== 0n) await role.setPermissions([], 'Prisoner role must have no permissions').catch(() => {});
  for (const id of Object.keys(jailedMap())) {
    const m = g.members.cache.get(id) || await g.members.fetch(id).catch(() => null);
    if (m && !m.roles.cache.has(role.id)) await m.roles.add(role, 'Still jailed (self-heal)').catch(() => {});
  }
  for (const ch of g.channels.cache.values()) await onChannel(ch);
}

// ---------------- immune list ----------------
function toggleImmune(userId, by) {
  const s = S(); s.immune = s.immune || {};
  let now;
  if (s.immune[userId]) { delete s.immune[userId]; now = false; } else { s.immune[userId] = { by, at: Date.now() }; now = true; }
  db.save();
  return now;
}

// ---------------- /setupsecurity (shared by the command and the owner panel) ----------------
async function setupSecurity(guild, who) {
  const me = guild.members.me;
  if (!me.permissions.has(P.ManageRoles) || !me.permissions.has(P.ManageChannels))
    return { error: 'I need **Manage Roles** and **Manage Channels** (or Administrator) to do this. Fix my permissions and run it again.' };
  const { role, created } = await ensureRole(guild, who);
  const { locked, skipped, failed } = await lockAll(guild, role);
  S().locked = true; db.save();
  const above = role.position >= me.roles.highest.position;
  return {
    role, created, locked, skipped, failed, above,
    text: `**Role:** <@&${role.id}> ${created ? '(created)' : '(already existed)'}\n` +
      `**Channels locked:** ${locked} · **already locked:** ${skipped}${failed ? ` · **failed:** ${failed}` : ''}\n\n` +
      `A prisoner can't view or message in any channel. Channels and categories created later are locked automatically.` +
      (above ? '\nMove **my bot role above Prisoner** so I can assign it.' : '') +
      (failed ? '\nSome channels failed: check I have permission in them (my role must be high enough).' : '') +
      '\n-# Next: `/channelpanelsetup` builds the prison appeal channel. Use `/jail` and `/unjail`.',
  };
}

// ---------------- /securitycheck ----------------
function checkText(client, guild) {
  const L = []; const ok = (c, good, bad) => L.push(`${c ? '**OK**' : '**FIX**'} ${c ? good : bad}`);
  const me = guild.members.me; const role = getRole(guild);
  const owners = perms.ownerIds();
  ok(owners.length > 0, `Owner(s): ${owners.map((o) => `<@${o}>`).join(' ')}`, '`OWNER_IDS` is empty in `.env`');
  for (const [n, f] of [['Manage Roles', P.ManageRoles], ['Manage Channels', P.ManageChannels], ['View Audit Log (anti-raid needs it)', P.ViewAuditLog], ['Ban Members', P.BanMembers], ['Kick Members', P.KickMembers], ['Moderate Members', P.ModerateMembers]])
    ok(me.permissions.has(f), `Bot has **${n}**`, `Bot is missing **${n}** (easiest fix: give the bot role Administrator)`);
  ok(!!role, `Prisoner role exists: <@&${role?.id}>`, 'No Prisoner role yet: run `/setupsecurity` (or just jail someone, it is created automatically)');
  if (role) {
    ok(role.position < me.roles.highest.position, 'Bot role is **above** Prisoner', 'Bot role is **below** Prisoner: drag my role above it in Server Settings > Roles');
    ok(role.permissions.bitfield === 0n, 'Prisoner role has no permissions', 'Prisoner role has permissions (the bot clears them within 5 minutes)');
    ok(!!S().locked, 'Channels locked for Prisoner', 'Channels not locked yet: run `/setupsecurity`');
  }
  const pc = S().prisonChannelId && guild.channels.cache.get(S().prisonChannelId);
  ok(!!pc, `Appeal channel: ${pc}`, 'No appeal channel: run `/channelpanelsetup`');
  const lgId = cfg.env('CHANNEL_SECURITY_LOGS') || cfg.env('CHANNEL_MOD_LOGS');
  const lg = lgId && guild.channels.cache.get(lgId);
  ok(!!lg, `Security logs: ${lg}`, 'No security logs channel: set `CHANNEL_SECURITY_LOGS` (or `CHANNEL_MOD_LOGS`)');
  if (lg) ok(lg.permissionsFor(me)?.has(P.SendMessages), 'Bot can write in the logs channel', 'Bot cannot write in the logs channel');
  const st = validRoles(guild, staffRoles());
  ok(st.length > 0, `Appeal ticket staff roles: ${st.map((r) => `<@&${r}>`).join(' ')} (they see + close appeals, only owners release)`, '`PRISON_STAFF_ROLE_IDS` / staff roles not found: only owners will see appeal tickets');
  ok(cfg.flag('RAID_ENABLED', true), `Anti-raid is ON (level **${S().level || 'medium'}**)`, 'Anti-raid is OFF (owner panel > Security)');
  L.push(`Jailed now: **${Object.keys(jailedMap()).length}** · Immune (via /immune): **${immuneIds().length}**`);
  return L.join('\n');
}

module.exports = {
  onChannel, onJoin, onButton, tick,
  imprison, release, ensureRole, getRole, prisonerId, rebuildRole, alertOwners,
  isImmune, mayGiveAdmin, mayRemovePrisoner, isPrisonStaff, immuneIds, toggleImmune, checkText,
  lockAll, applyPrisonSpace, setupPrisonSpace, setupSecurity, staffRoles, validRoles, hasAny,
};

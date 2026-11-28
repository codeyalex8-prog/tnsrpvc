// Roblox verification. Used by the Verify button on the verification panel AND the /link command (same flow).
// 1) member enters their Roblox username
// 2) (default) bot gives a code to put in their Roblox "About" so nobody can claim someone else's account
// 3) on success: link saved, server nickname = Roblox username, verified role given
// One Roblox account can only be linked to ONE Discord account.
const crypto = require('crypto');
const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, ButtonStyle } = require('discord.js');
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');
const rb = require('./roblox');

const pending = new Map(); // discordId -> { id, name, code, expires }
const TTL = 10 * 60 * 1000;
const codeRequired = () => cfg.flag('VERIFY_REQUIRE_CODE', true);
const err = (title, body) => ui.notice(title, body, { emoji: 'cross' });
const reply = (i, title, body, emoji = 'check') => i.editReply(ui.edit(ui.notice(title, body, { emoji, ephemeral: false })));

function start(i) {
  const link = db.getLink(i.user.id);
  if (link) return resync(i, link);
  const modal = new ModalBuilder().setCustomId('verify:modal').setTitle('Verify your Roblox account')
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('username').setLabel('Roblox username').setStyle(TextInputStyle.Short)
        .setMinLength(3).setMaxLength(20).setRequired(true),
    ));
  return i.showModal(modal);
}

async function apply(member, name) {
  const roleId = cfg.env('VERIFIED_ROLE_ID');
  const res = { nick: true, role: true, roleSet: !!roleId };
  try { if (member.nickname !== name) await member.setNickname(name, 'Roblox verification'); } catch { res.nick = false; }
  if (roleId && !member.roles.cache.has(roleId)) { try { await member.roles.add(roleId, 'Roblox verification'); } catch { res.role = false; } }
  const alerts = require('./alerts');
  if (!res.nick && member.id !== member.guild.ownerId) alerts.warn('Cannot change nicknames', `I could not rename <@${member.id}> to their Roblox username. My role needs **Manage Nicknames** and must sit above the member's highest role.`, { key: 'perm:nick', cooldown: 1800 });
  if (roleId && !res.role) alerts.warn('Cannot give the verified role', `I could not give <@${member.id}> the verified role (\`${roleId}\`). Check that the role exists, I have **Manage Roles**, and my role is above it.`, { key: 'perm:role', cooldown: 1800 });
  return res;
}

const problems = (r) => [
  !r.nick && 'I could not change your nickname (my role must be above yours, and server owners cannot be renamed).',
  !r.roleSet && 'No verified role is configured (`VERIFIED_ROLE_ID`).',
  r.roleSet && !r.role && 'I could not give the verified role (move my role above it).',
].filter(Boolean);

async function resync(i, link) {
  await i.deferReply({ flags: 64 });
  const r = await apply(i.member, link.robloxName);
  const p = problems(r);
  return reply(i, 'Already Verified', `You are linked to **${link.robloxName}**. Your nickname and role have been refreshed.${p.length ? `\n\n${p.join('\n')}` : ''}`);
}

// Who (if anyone still in the server) already owns this Roblox account?
async function takenBy(i, robloxId) {
  const hit = db.getLinkByRoblox(robloxId);
  if (!hit || hit.discordId === i.user.id) return null;
  const still = await i.guild.members.fetch(hit.discordId).catch(() => null);
  if (still) return hit.discordId;
  db.removeLink(hit.discordId); // old owner left the server - free the account
  return null;
}

function instructions(p, note) {
  const c = ui.card()
    .text(`## ${E.str('verify')} Confirm your account\nAlmost there, **${p.name}**.${note ? `\n> ${note}` : ''}`)
    .sep()
    .text(`**1.** Open your Roblox profile and edit your **About** section.\n**2.** Paste this code anywhere in it and save:\n\`\`\`\n${p.code}\n\`\`\`\n**3.** Press **Confirm** below. You can remove the code afterwards.\n-# This code expires in 10 minutes.`)
    .sep()
    .buttons(
      ui.button({ id: 'verify:confirm', label: 'Confirm', emoji: 'verify' }),
      ui.button({ label: 'Open Profile', url: `https://www.roblox.com/users/${p.id}/profile`, emoji: 'links' }),
    );
  return ui.edit(ui.payload(c, { ephemeral: true }));
}

async function submitName(i) {
  await i.deferReply({ flags: 64 });
  const username = i.fields.getTextInputValue('username').trim();
  let user;
  try { user = await rb.lookupUsername(username); } catch { return i.editReply(ui.edit(err('Roblox unreachable', 'Roblox did not respond. Please try again in a moment.'))); }
  if (!user) return i.editReply(ui.edit(err('User not found', `No Roblox account named **${username}** exists. Check the spelling and try again.`)));
  if (await takenBy(i, user.id)) return i.editReply(ui.edit(err('Account already linked', `**${user.name}** is already linked to another Discord account. If this is yours, open a ticket.`)));
  if (!codeRequired()) return finish(i, user);
  const p = { ...user, code: `TSRP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`, expires: Date.now() + TTL };
  pending.set(i.user.id, p);
  return i.editReply(instructions(p));
}

async function confirm(i) {
  await i.deferUpdate();
  const p = pending.get(i.user.id);
  if (!p || p.expires < Date.now()) { pending.delete(i.user.id); return i.editReply(ui.edit(err('Code expired', 'Press **Verify** on the verification panel to start again.'))); }
  const prof = await rb.getProfile(p.id);
  if (!prof) return i.editReply(instructions(p, 'Roblox did not respond, please press Confirm again.'));
  if (!prof.description.includes(p.code)) return i.editReply(instructions(p, 'I could not find the code in your About section yet. Save it, then press Confirm again.'));
  if (await takenBy(i, p.id)) return i.editReply(ui.edit(err('Account already linked', 'That Roblox account was linked to another Discord account in the meantime.')));
  return finish(i, { id: p.id, name: prof.name });
}

async function finish(i, user) {
  const existing = db.getLink(i.user.id);
  if (existing && String(existing.robloxId) !== String(user.id)) return i.editReply(ui.edit(err('Already linked', `You are already linked to **${existing.robloxName}**. Ask staff to unlink you first.`)));
  db.setLink(i.user.id, { robloxId: user.id, robloxName: user.name, linkedAt: Math.floor(Date.now() / 1000) });
  pending.delete(i.user.id);
  const r = await apply(i.member, user.name);
  const p = problems(r);
  const c = ui.card()
    .text(`## ${E.str('verify')} Verified\n> You are now linked to **[${user.name}](https://www.roblox.com/users/${user.id}/profile)**. Welcome to ${cfg.serverName}!${p.length ? `\n\n${p.join('\n')}` : ''}`);
  return i.editReply(ui.edit(ui.payload(c, { ephemeral: true })));
}

async function unlink(guild, userId) {
  const had = db.removeLink(userId);
  const roleId = cfg.env('VERIFIED_ROLE_ID');
  if (roleId) { const m = await guild.members.fetch(userId).catch(() => null); if (m) await m.roles.remove(roleId, 'Roblox unlinked').catch(() => {}); }
  return had;
}

const handler = (i) => {
  const action = i.customId.split(':')[1];
  if (action === 'start') return start(i);
  if (action === 'modal') return submitName(i);
  if (action === 'confirm') return confirm(i);
};

module.exports = { start, handler, unlink, apply };

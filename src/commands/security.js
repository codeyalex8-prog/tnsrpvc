// Security slash commands: /setupsecurity /channelpanelsetup /jail /unjail /immune /immunelist /securitycheck /security
const { SlashCommandBuilder, ChannelType, PermissionFlagsBits: P } = require('discord.js');
const cfg = require('../config');
const db = require('../lib/db');
const ui = require('../lib/ui');
const E = require('../lib/emojis');
const perms = require('../lib/perms');
const SEC = require('../lib/security');
const RAID = require('../lib/antiraid');
const ML = require('../lib/modlog');

const ts = (ms) => Math.floor(ms / 1000);
const ownerOnly = (i) => i.reply(ui.notice('Owner only', 'Only the bot owner(s) can use this command.', { emoji: 'cross' }));
const base = (name, desc) => new SlashCommandBuilder().setName(name).setDescription(desc).setDMPermission(false);
const adminOnly = (b) => b.setDefaultMemberPermissions(P.Administrator);
const done = (i, title, body, emoji = 'check') => i.editReply(ui.edit(ui.notice(title, body, { emoji, ephemeral: false })));

async function channelPanel(i) {
  if (!perms.isOwner(i.user.id)) return ownerOnly(i);
  await i.deferReply({ flags: 64 });
  const r = await SEC.setupPrisonSpace(i.guild, i.user.tag, i.options.getChannel('channel'));
  if (r.error) return done(i, 'Cannot set up', r.error, 'cross');
  return done(i, 'Prison panel ready',
    `**Channel:** ${r.ch}\n**Category:** ${r.cat}\n**Who sees it:** the <@&${r.role.id}> role (read only) and ${r.staff.length ? r.staff.map((x) => `<@&${x}>`).join(' ') : '**nobody yet**'}.\n` +
    (r.staff.length ? '' : 'Set `PRISON_STAFF_ROLE_IDS` in `.env` so staff can see and get pinged in appeal tickets, then run this again.\n') +
    'Appeal tickets open under the prison category and ping those roles.');
}
const panelCmd = (name, desc) => ({
  data: adminOnly(base(name, desc).addChannelOption((o) => o.setName('channel').setDescription('Use this text channel for the panel (default: create #prison-appeal)').addChannelTypes(ChannelType.GuildText))),
  execute: channelPanel,
});

module.exports = [
  {
    data: adminOnly(base('setupsecurity', 'Owner: create the Prisoner role and lock it out of every channel')),
    async execute(i) {
      if (!perms.isOwner(i.user.id)) return ownerOnly(i);
      await i.deferReply({ flags: 64 });
      const r = await SEC.setupSecurity(i.guild, i.user.tag);
      if (r.error) return done(i, 'Missing permissions', r.error, 'cross');
      await ML.line(i.client, `<@${i.user.id}> ran security setup (${r.locked} channels locked).`);
      return done(i, 'Security set up', r.text);
    },
  },
  panelCmd('channelpanelsetup', 'Owner: build the prison appeal channel + panel (only prisoners and prison staff can see it)'),
  panelCmd('channelpannelsetup', 'Same as /channelpanelsetup'),

  {
    data: base('jail', 'Put a member in the Prisoner role (they lose access to every channel)')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true).setMaxLength(300)),
    async execute(i) {
      if (!perms.has(i.member, 'jail') && !perms.has(i.member, 'admin')) return i.reply(ui.notice('No permission', 'You need the **jail** or **admin** role to use this command.', { emoji: 'cross' }));
      let role = SEC.getRole(i.guild);
      if (!role) { const r = await SEC.ensureRole(i.guild, 'auto-setup').catch(() => null); role = r?.role; db.sec().locked = true; db.save(); if (role) SEC.lockAll(i.guild, role).catch(() => {}); }
      if (!role) return i.reply(ui.notice('Cannot jail', "I couldn't create the Prisoner role. Give me **Manage Roles** (or Administrator), or run `/setupsecurity`.", { emoji: 'cross' }));
      const m = await i.guild.members.fetch(i.options.getUser('user', true).id).catch(() => null);
      if (!m) return i.reply(ui.notice('Not found', 'Member not found.', { emoji: 'cross' }));
      if (m.id === i.user.id || m.user.bot) return i.reply(ui.notice('Cannot jail', 'You cannot jail yourself or a bot.', { emoji: 'cross' }));
      if (!perms.isOwner(i.user.id) && (m.id === i.guild.ownerId || i.member.roles.highest.position <= m.roles.highest.position))
        return i.reply(ui.notice('Cannot jail', 'You cannot jail someone at or above your top role.', { emoji: 'cross' }));
      if (SEC.isImmune(i.guild, m.id)) return i.reply(ui.notice('Immune', 'That member is **immune** to prison.', { emoji: 'cross' }));
      if (m.roles.cache.has(role.id)) return i.reply(ui.notice('Already jailed', 'They are already jailed.', { emoji: 'cross' }));
      if (role.position >= i.guild.members.me.roles.highest.position) return i.reply(ui.notice('Cannot jail', 'Move my bot role above **Prisoner** first.', { emoji: 'cross' }));
      await i.deferReply({ flags: 64 });
      const reason = i.options.getString('reason', true);
      const res = await SEC.imprison(i.client, i.guild, m, {
        by: i.user.id, reason, source: 'manual',
        details: [`• <t:${ts(Date.now())}:T> Jailed by <@${i.user.id}> with /jail.`, `• Reason given: ${reason}`],
      });
      if (!res.ok) return done(i, 'Could not jail', `I couldn't jail them (${res.why}). Check my role is above theirs.`, 'cross');
      return done(i, 'Member jailed', `Jailed **${m.user.tag}**. Case **#${res.kase.id}**.`);
    },
  },
  {
    data: adminOnly(base('unjail', 'Owner: release a member from the Prisoner role and give their roles back')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason').setMaxLength(300))),
    async execute(i) {
      if (!perms.isOwner(i.user.id)) return ownerOnly(i);
      const role = SEC.getRole(i.guild);
      const m = await i.guild.members.fetch(i.options.getUser('user', true).id).catch(() => null);
      if (!m) return i.reply(ui.notice('Not found', 'Member not found.', { emoji: 'cross' }));
      if (!db.jailed()[m.id] && !(role && m.roles.cache.has(role.id))) return i.reply(ui.notice('Not jailed', 'That member is not jailed.', { emoji: 'cross' }));
      await i.deferReply({ flags: 64 });
      const k = await SEC.release(i.client, i.guild, m, { by: i.user.id, reason: i.options.getString('reason') || 'No reason given' });
      return done(i, 'Member released', `Released **${m.user.tag}** and gave their roles back. Case **#${k.id}**.`);
    },
  },

  {
    data: adminOnly(base('immune', 'Owner: make a member immune to prison + anti-raid (run again on them to remove it)')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))),
    async execute(i) {
      if (!perms.isOwner(i.user.id)) return ownerOnly(i);
      const u = i.options.getUser('user', true);
      if (u.bot) return i.reply(ui.notice('Bots', 'Bots are never jailed by me, nothing to set.', { emoji: 'cross' }));
      if (perms.isOwner(u.id)) return i.reply(ui.notice('Owner', 'Owners are always immune.', { emoji: 'cross' }));
      const now = SEC.toggleImmune(u.id, i.user.id);
      await ML.line(i.client, `<@${i.user.id}> ${now ? 'made' : 'removed'} <@${u.id}> ${now ? 'immune to' : 'from'} prison / anti-raid.`);
      return i.reply(ui.notice(now ? 'Now immune' : 'No longer immune', now ? `<@${u.id}> can't be jailed and anti-raid ignores them.` : `<@${u.id}> is **no longer immune**.`));
    },
  },
  {
    data: adminOnly(base('immunelist', 'Owner: who is immune')),
    async execute(i) {
      if (!perms.isOwner(i.user.id)) return ownerOnly(i);
      const l = SEC.immuneIds();
      return i.reply(ui.notice('Immune list', `**Always immune:** the owner(s) ${perms.ownerIds().map((o) => `<@${o}>`).join(' ')}, the server owner and this bot.\n**Immune by /immune (${l.length}):** ${l.length ? l.map((x) => `<@${x}>`).join(' ') : 'nobody'}`, { emoji: 'mod' }));
    },
  },
  {
    data: adminOnly(base('securitycheck', 'Owner: check that prison, anti-raid and permissions are set up right')),
    async execute(i) {
      if (!perms.isOwner(i.user.id)) return ownerOnly(i);
      await i.deferReply({ flags: 64 });
      await i.guild.channels.fetch().catch(() => {}); await i.guild.roles.fetch().catch(() => {});
      return i.editReply(ui.edit(ui.notice('Security check', SEC.checkText(i.client, i.guild).slice(0, 3800), { emoji: 'mod', ephemeral: false })));
    },
  },
  {
    data: adminOnly(base('security', 'Owner: anti-raid security level')
      .addSubcommand((s) => s.setName('level').setDescription('Set the security level').addStringOption((o) => o.setName('level').setDescription('How strict the anti-raid is').setRequired(true)
        .addChoices({ name: 'Low', value: 'low' }, { name: 'Medium', value: 'medium' }, { name: 'High', value: 'high' })))
      .addSubcommand((s) => s.setName('status').setDescription('Show the current level and what it does'))),
    async execute(i) {
      if (!perms.isOwner(i.user.id)) return ownerOnly(i);
      if (i.options.getSubcommand() === 'level') {
        const lv = i.options.getString('level', true);
        db.sec().level = lv; db.save();
        await ML.line(i.client, `<@${i.user.id}> set the security level to **${lv.toUpperCase()}**.`);
        return i.reply(ui.notice('Security level changed', `${RAID.describe(lv)}${lv === 'high' ? '\n\nOn **High**, handing out roles with Manage Roles / Ban / Kick etc. counts as dangerous. Make anyone who manages staff **immune** (`/immune`) so they do not get jailed.' : ''}`, { emoji: 'mod' }));
      }
      return i.reply(ui.notice('Current security level', `${RAID.describe(RAID.levelName())}\n\n-# Change it with \`/security level\`. Anti-raid is ${RAID.on() ? '**ON**' : '**OFF**'}.`, { emoji: 'mod' }));
    },
  },
];

// Owner-only control center: /ownerpanel
// One posted message with a page menu at the top (Discord allows 40 components per message, so it is split into pages):
//   Home · Bot · Security & prison · Protection · Setup check · System
// Only OWNER_IDS accounts can press anything. The posted panel refreshes itself every minute.
// Style: TSRP white emojis, grey buttons, the owner banner (assets/owner.png) at the top and the footer image at the bottom.
const {
  StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, AttachmentBuilder, MessageFlags,
} = require('discord.js');
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');
const perms = require('./perms');
const SEC = require('./security');
const RAID = require('./antiraid');
const SYS = require('./sysinfo');
const PRES = require('./presence');
const ML = require('./modlog');
const backup = require('./backup');
const status = require('./status');
const selfcheck = require('./selfcheck');
const AIM = require('./aimod');
const AI = require('./ai');
const MOD = require('./modactions');

const EPH = MessageFlags.Ephemeral;
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const onoff = (v) => (v ? 'ON' : 'OFF');
const B = (id, label, disabled = false) => ui.button({ id, label, disabled, must: true });   // every owner panel button gets an emoji

// runtime switches (stored in data/db.json via settings, they beat .env). [label, default]
const TOGGLES = {
  RAID_ENABLED: ['Anti-raid', true],
  RAID_DM_OWNERS: ['DM owners on raid', true],
  RAID_RESTORE_CHANNELS: ['Restore channels', true],
  RAID_UNDO_BANS: ['Undo mass bans', true],
  RAID_KICK_ROGUE_BOTS: ['Kick rogue bots', true],
  MARKET_MAINTENANCE: ['Market maintenance', true],
  SESSION_MAINTENANCE: ['Sessions maintenance', true],
  ...Object.fromEntries(Object.entries(AIM.FLAGS)),
};
const flag = (k) => cfg.flag(k, TOGGLES[k][1]);
const tog = (k) => B(`own_tog:${k}`, `${TOGGLES[k][0]}: ${onoff(flag(k))}`);

const PAGES = [
  { v: 'home', label: 'Home', e: 'dashboard', d: 'Overview and quick actions' },
  { v: 'bot', label: 'Bot', e: 'bell', d: 'Visibility, activity, profile' },
  { v: 'security', label: 'Security & prison', e: 'mod', d: 'Immune list, jailed, release, anti-raid, security check' },
  { v: 'ai', label: 'AI security & strikes', e: 'ai', d: 'AI moderation, strikes, API keys, engine' },
  { v: 'mod', label: 'Moderation', e: 'ban', d: 'Ban, kick, timeout, warn, purge, lock, roles' },
  { v: 'owners', label: 'Owners', e: 'owner', d: 'Add / remove owners, who controls the bot' },
  { v: 'protect', label: 'Protection & switches', e: 'staff', d: 'Raid options, maintenance, commands on/off' },
  { v: 'config', label: 'Setup check', e: 'check', d: 'Every channel and role: found or missing' },
  { v: 'system', label: 'System', e: 'maintenance', d: 'Diagnostics, backups, restart' },
];
const ref = () => db.getPanel('owner');
const page = () => (PAGES.some((p) => p.v === ref()?.page) ? ref().page : 'home');
const setPage = (v) => { const r = ref(); if (r) db.setPanel('owner', { ...r, page: v }); };

const isOwner = (i) => perms.isOwner(i.user.id);

// ---------------- pages ----------------
function header(c, cur) {
  const p = PAGES.find((x) => x.v === cur);
  c.banner('owner');
  c.text(`## ${E.str(p.e, true)} Owner Panel · ${p.label}\n-# Only the owners can use this · refreshed <t:${Math.floor(Date.now() / 1000)}:T>`);
  const menu = new StringSelectMenuBuilder().setCustomId('own_nav').setPlaceholder('Go to page...').addOptions(
    PAGES.map((x) => { const o = { label: x.label, value: x.v, description: x.d, default: x.v === cur }; const em = E.btn(x.e); if (em) o.emoji = em; return o; }));
  c.select(menu).sep();
}

function pageHome(c, client) {
  const sess = db.getSession(); const vote = db.getVote();
  const m = cfg.flagInfo('MARKET_MAINTENANCE', true).value; const s = cfg.flagInfo('SESSION_MAINTENANCE', true).value;
  c.text(
    `### At a glance\n**Anti-raid:** ${onoff(flag('RAID_ENABLED'))} (level **${RAID.levelName()}**) · **Jailed:** ${Object.keys(db.jailed()).length} · **Immune:** ${SEC.immuneIds().length}\n` +
    `**Maintenance mode:** ${isMaint() ? 'ON (only owners can use the bot)' : 'off'}\n` +
    `**Marketplace:** ${m ? 'In Maintenance' : 'Live'} · **Sessions panel:** ${s ? 'In Maintenance' : 'Live'}\n` +
    `**Session:** ${sess?.active ? `Online since <t:${sess.startedAt}:R>` : 'Offline'} · **Vote:** ${vote?.open ? `${vote.voters.length} votes` : 'none'}\n` +
    `**Open tickets:** ${db.openTickets().length} · **Pending market orders:** ${db.pendingQueue().length} · **Linked Roblox accounts:** ${Object.keys(db.allLinks()).length}\n` +
    `**Bot:** ${client.user.tag} · **Ping:** ${Math.round(client.ws.ping)}ms · **Uptime:** ${SYS.uptimeText(process.uptime())}`);
  c.sep();
  c.buttons(B('own_refresh', 'Refresh'), B('own_backup', 'Backup DB'), B('own_maint', `Maintenance: ${onoff(isMaint())}`), B('own_say', 'Say'), B('own_seccheck', 'Security check'));
}

function pageBot(c, client) {
  const cur = PRES.P();
  c.text(`**Bot:** ${client.user.tag} · **Ping:** ${Math.round(client.ws.ping)}ms · **Uptime:** ${SYS.uptimeText(process.uptime())}\n${PRES.describe(client)}\n-# Activity text can use {members} {tickets} {queue}.`);
  c.sep();
  const st = (v, label) => B(`own_ps:${v}`, cur.status === v ? `${label} (current)` : label);
  c.buttons(st('online', 'Online'), st('idle', 'Idle'), st('dnd', 'Do Not Disturb'), st('invisible', 'Invisible'));
  c.select(new StringSelectMenuBuilder().setCustomId('own_pres_type').setPlaceholder('Activity type').addOptions(
    Object.entries(PRES.TYPE_LABEL).map(([v, l]) => ({ label: l, value: v, default: cur.type === v }))));
  c.buttons(B('own_pres_text', 'Set activity text'), B('own_pres_clear', 'Clear activity'), B('own_pres_reset', 'Reset to default'));
  c.buttons(B('own_prof_name', 'Username'), B('own_prof_avatar', 'Avatar'), B('own_prof_nick', 'Server nickname'), B('own_prof_about', 'About me'), B('own_prof_nickreset', 'Reset nickname'));
}

function pageSecurity(c, client) {
  const g = client.guilds.cache.get(cfg.guildId);
  const jailed = Object.entries(db.jailed());
  const imm = SEC.immuneIds();
  const role = g && SEC.getRole(g);
  const s = db.sec();
  c.text(
    `### Status\n**Anti-raid:** ${onoff(flag('RAID_ENABLED'))} · **Level:** ${RAID.levelName()} · **Prisoner role:** ${role ? `<@&${role.id}>` : 'not created yet'} · **Appeal channel:** ${s.prisonChannelId ? `<#${s.prisonChannelId}>` : 'not set'}\n` +
    `### Immune (only owners control this)\n${perms.ownerIds().map((o) => `<@${o}>`).join(' ')} *(owner)*${imm.length ? ` · ${imm.map((x) => `<@${x}>`).join(' ')}` : ''}\n` +
    `### Jailed (${jailed.length})\n${jailed.length ? jailed.slice(0, 8).map(([id, r]) => `<@${id}> · ${clip(r.reason, 60)} · <t:${Math.floor((r.at || Date.now()) / 1000)}:R>`).join('\n') + (jailed.length > 8 ? `\n*...and ${jailed.length - 8} more*` : '') : '*Nobody is in prison.*'}\n` +
    '-# Only owners can release prisoners or change who is immune.');
  c.sep();
  c.buttons(tog('RAID_ENABLED'), tog('RAID_DM_OWNERS'), B('own_seccheck', 'Run security check'), B('own_secsetup', 'Create / lock Prisoner role'), B('own_secpanel', 'Build appeal panel'));
  c.select(new StringSelectMenuBuilder().setCustomId('own_sec_level').setPlaceholder('Anti-raid strictness').addOptions(
    ['low', 'medium', 'high'].map((v) => ({ label: `Security level: ${v}`, value: v, default: v === RAID.levelName() }))));
  c.buttons(B('own_imm', 'Add / remove immune'), B('own_immlist', 'Immune list'), B('own_jail', 'Jail user'), B('own_rel', 'Release user'), B('own_jailed', 'Jailed list'));
}


function pageAI(c, client) {
  const st = AI.status(); const sel = AIM.sens();
  c.text(
    `### AI security\n**Status:** ${onoff(flag('AIMOD_ENABLED'))} · **AI judging:** ${onoff(flag('AIMOD_USE_AI'))} (${st.ok}) · **Sensitivity:** ${sel} · **Owner DMs:** ${onoff(flag('AIMOD_DM_OWNERS'))}\n` +
    `**API keys:** ${st.keys}\n**Engine:** ${st.provider}${st.lastEngine ? ` (last used: ${st.lastEngine})` : ''} · **AI calls today:** ${st.calls}/${st.limit} · **Total:** ${st.total}${st.lastError ? `\n**Last AI error:** ${clip(st.lastError, 120)}` : ''}\n` +
    `### Strike ladder\n${AIM.ladderText()}\n**Members with strikes:** ${Object.values(db.strikes()).filter((x) => x.count > 0).length} · **Temp bans running:** ${Object.keys(db.tempbans()).length} · **Extra banned words:** ${AIM.extraWords().length}\n` +
    '-# Free local rules catch swearing, spam, scams and phishing first. The AI only reads suspicious messages (unless "AI reads every message" is on).');
  c.sep();
  c.buttons(tog('AIMOD_ENABLED'), tog('AIMOD_USE_AI'), tog('AIMOD_AI_ALL'), tog('AIMOD_SWEAR'), tog('AIMOD_SCAMS'));
  c.buttons(tog('AIMOD_SPAM'), tog('AIMOD_DM_OWNERS'), tog('AIMOD_SCAN_STAFF'));
  c.select(new StringSelectMenuBuilder().setCustomId('own_ai_sens').setPlaceholder('AI sensitivity').addOptions(['low', 'medium', 'high'].map((v) => ({ label: `Sensitivity: ${v}`, value: v, default: v === sel }))));
  c.select(new StringSelectMenuBuilder().setCustomId('own_ai_engine').setPlaceholder('AI engine').addOptions(['auto', 'groq', 'xai', 'gemini'].map((v) => ({ label: `Engine: ${v}`, value: v, default: v === st.provider }))));
  c.buttons(B('own_ai_test', 'Test a message with AI'), B('own_ai_strikes', 'Look up strikes'), B('own_ai_add', 'Add strike'), B('own_ai_rm', 'Remove strike'), B('own_ai_clear', 'Clear strikes'));
  c.buttons(B('own_ai_word_add', 'Add banned word'), B('own_ai_word_rm', 'Remove banned word'), B('own_ai_limit', 'Daily AI call limit'), B('own_ai_top', 'Top strikes'));
}

function pageMod() {
  return (c) => {
    c.text('### Moderation (owner panel)\nEvery action is logged as a case in the mod logs and the user is DM\'d where it makes sense. Owners, the server owner and this bot cannot be actioned.\n-# Purge deletes in the channel the panel is in. Lock / slowmode / roles take IDs.');
    c.sep();
    c.buttons(B('own_m_ban', 'Ban'), B('own_m_unban', 'Unban'), B('own_m_kick', 'Kick'), B('own_m_timeout', 'Timeout'), B('own_m_untimeout', 'Untimeout'));
    c.buttons(B('own_m_warn', 'Warn'), B('own_m_warnings', 'Warnings lookup'), B('own_m_history', 'Case history'), B('own_m_purge', 'Purge here'));
    c.buttons(B('own_m_lock', 'Lock channel'), B('own_m_unlock', 'Unlock channel'), B('own_m_slow', 'Slowmode'), B('own_m_roleadd', 'Give role'), B('own_m_rolerm', 'Remove role'));
  };
}

function pageOwners(c, client) {
  const primary = perms.primaryIds(); const extra = perms.ownerIds().filter((x) => !primary.includes(x));
  c.text(
    `### Owners\n**Primary owners (from \`.env\` OWNER_IDS):** ${primary.length ? primary.map((o) => `<@${o}>`).join(' ') : 'none'}\n` +
    `**Added owners (${extra.length}):** ${extra.length ? extra.map((o) => `<@${o}>`).join(' ') : 'none yet'}\n` +
    '-# Every owner has full control: this panel, every command, immunity from prison / anti-raid / AI strikes, and gets the security DMs. Only primary owners can add or remove owners.');
  c.sep();
  c.buttons(B('own_own_add', 'Add owner'), B('own_own_rm', 'Remove owner'), B('own_own_list', 'Owner list'));
}

function pageProtect(c) {
  const off = Object.keys(db.getSetting('disabledCmds') || {});
  c.text(
    `**Anti-raid:** ${onoff(flag('RAID_ENABLED'))} (level **${RAID.levelName()}**) · **Restore channels:** ${onoff(flag('RAID_RESTORE_CHANNELS'))} · **Undo mass bans:** ${onoff(flag('RAID_UNDO_BANS'))} · **Kick rogue bots:** ${onoff(flag('RAID_KICK_ROGUE_BOTS'))}\n` +
    `**Maintenance mode:** ${isMaint() ? 'ON, only owners can use the bot' : 'off'}\n` +
    `**Disabled commands:** ${off.length ? off.map((x) => `\`/${x}\``).join(' ') : 'none'}\n` +
    '-# Switches set here are saved and beat `.env` (same as /status). Security commands and /ownerpanel can never be disabled.');
  c.sep();
  c.buttons(tog('RAID_ENABLED'), tog('RAID_RESTORE_CHANNELS'), tog('RAID_UNDO_BANS'), tog('RAID_KICK_ROGUE_BOTS'), tog('RAID_DM_OWNERS'));
  c.buttons(tog('MARKET_MAINTENANCE'), tog('SESSION_MAINTENANCE'), B('own_maint', `Bot maintenance: ${onoff(isMaint())}`));
  c.buttons(B('own_cmd_off', 'Disable a command'), B('own_cmd_on', 'Enable a command'), B('own_sec_status', 'Show level details'));
}

function pageConfig(c, client) {
  const g = client.guilds.cache.get(cfg.guildId);
  const chk = (key, kind) => {
    const id = cfg.env(key);
    if (!id) return 'not set';
    const ok = kind === 'role' ? g?.roles.cache.has(id) : g?.channels.cache.has(id);
    return ok ? (kind === 'role' ? `<@&${id}>` : `<#${id}>`) : `\`${id}\` NOT FOUND`;
  };
  const chans = ['TRANSCRIPTS', 'MOD_LOGS', 'SECURITY_LOGS', 'ALERTS', 'BACKUPS', 'SESSIONS', 'SESSION_ANNOUNCE', 'UPDATES', 'WELCOME', 'MARKET_LOGS', 'MARKET_QUEUE'].map((k) => `**${k.toLowerCase()}:** ${chk(`CHANNEL_${k}`, 'ch')}`);
  const roles = ['STAFF', 'MANAGEMENT', 'ADMIN', 'ANNOUNCE', 'SESSION', 'BAN', 'KICK', 'TIMEOUT', 'WARN', 'PURGE', 'JAIL'].map((k) => {
    const ids = cfg.list(`ROLE_${k}_IDS`);
    return `**${k.toLowerCase()}:** ${ids.length ? ids.map((id) => (g?.roles.cache.has(id) ? `<@&${id}>` : `\`${id}\` NOT FOUND`)).join(' ') : 'not set'}`;
  });
  const pr = SEC.staffRoles();
  c.text(`### Channels\n${chans.join(' · ')}\n### Roles\n${roles.join(' · ')}\n### Prison staff roles\n${pr.length ? SEC.validRoles(g, pr).map((r) => `<@&${r}>`).join(' ') || 'none found' : 'not set'}\n-# Fix anything marked NOT FOUND in \`.env\` and restart.`);
  c.sep();
  c.buttons(B('own_refresh', 'Re-check'), B('own_check', 'Run full startup check'), B('own_seccheck', 'Run security check'), B('own_sys_cmds', 'Re-register commands'));
}

function pageSystem(c, client) {
  c.text(`${SYS.text(client)}\n**Last backup:** ${backup.lastBackup() ? `<t:${Math.floor(backup.lastBackup() / 1000)}:R>` : 'none yet'}`);
  c.sep();
  c.buttons(B('own_refresh', 'Refresh'), B('own_backup', 'Backup DB'), B('own_sys_cmds', 'Re-register commands'), B('own_sys_emoji', 'Reload emojis'), B('own_sys_save', 'Force save'));
  c.buttons(B('own_sys_dm', 'DM a user'), B('own_sys_errors', 'Recent errors'), B('own_sys_clearerr', 'Clear error list'), B('own_sys_restart', 'Restart bot'), B('own_sys_shutdown', 'Shut down'));
  c.buttons(B('own_sys_emojiai', 'Place emojis with AI'), B('own_sys_emojiall', 'Re-place ALL emojis'));
}

const isMaint = () => db.getSetting('maintenance') === true;

function panel(client) {
  const cur = page();
  const c = ui.card();
  header(c, cur);
  ({ home: pageHome, bot: pageBot, security: pageSecurity, ai: pageAI, mod: pageMod(), owners: pageOwners, protect: pageProtect, config: pageConfig, system: pageSystem })[cur](c, client);
  return c.footer();
}
const build = (client) => ui.payload(panel(client));
const redraw = (i) => i.update(ui.edit(build(i.client)));
const say = (i, title, body, emoji = 'check') => i.followUp(ui.notice(title, body, { emoji }));
const audit = (i, text) => ML.line(i.client, `(owner panel) <@${i.user.id}> ${text}`).catch(() => {});

// ---------------- posting + refreshing ----------------
async function post(i) {
  const old = ref();
  if (old) {
    const oc = await i.client.channels.fetch(old.channelId).catch(() => null);
    await oc?.messages.delete(old.messageId).catch(() => {});
  }
  const m = await i.channel.send(build(i.client));
  db.setPanel('owner', { channelId: i.channelId, messageId: m.id, page: 'home' });
  return i.reply(ui.notice('Owner panel posted', 'It refreshes every minute and has pages (use the menu at the top). Post it in a private channel.'));
}

// refresh the posted panel (used after a modal, where there is no message to update, and every minute)
async function refreshPosted(client) {
  const p = ref(); if (!p) return;
  try {
    const ch = await client.channels.fetch(p.channelId);
    const b = build(client);
    // files are left out on purpose: the footer image that was uploaded with the message stays attached
    await ch.messages.edit(p.messageId, { components: b.components, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
  } catch (e) { if (e.code === 10008 || e.code === 10003) db.setPanel('owner', null); }
}
const tick = (client) => refreshPosted(client);

// ---------------- modals ----------------
const PARA = TextInputStyle.Paragraph;
const ROW = (id, label, style, max, req = true, ph = '', value = '') => ({ id, label, style: style || TextInputStyle.Short, max: max || 300, req, ph, value });
function showModal(i, cid, title, fields) {
  const m = new ModalBuilder().setCustomId(cid).setTitle(title);
  for (const f of fields) {
    const t = new TextInputBuilder().setCustomId(f.id).setLabel(f.label).setStyle(f.style).setRequired(f.req).setMaxLength(f.max);
    if (f.ph) t.setPlaceholder(f.ph);
    if (f.value) t.setValue(String(f.value).slice(0, f.max));
    m.addComponents(new ActionRowBuilder().addComponents(t));
  }
  return i.showModal(m);
}
const uidIn = (v) => (String(v || '').match(/\d{15,22}/) || [])[0] || '';
// commands that can never be switched off (so the owner can never lock themselves out)
const PROTECTED = new Set(['ownerpanel', 'setupsecurity', 'channelpanelsetup', 'channelpannelsetup', 'securitycheck', 'security', 'immune', 'immunelist', 'unjail', 'status']);

// ---------------- selects ----------------
async function onSelect(i) {
  const v = i.values[0];
  switch (i.customId) {
    case 'own_nav': setPage(v); return redraw(i);
    case 'own_pres_type': PRES.set(i.client, { type: v }); return redraw(i);
    case 'own_ai_sens': db.setSetting('AIMOD_SENS', v); audit(i, `set AI security sensitivity to **${v}**.`); return redraw(i);
    case 'own_ai_engine': AI.setProvider(v); audit(i, `set the AI engine to **${v}**.`); return redraw(i);
    case 'own_sec_level': db.sec().level = v; db.save(); audit(i, `set the anti-raid level to **${v}**.`); return redraw(i);
  }
  return false;
}

// ---------------- buttons ----------------
async function onButton(i) {
  const [id, arg] = i.customId.split(':');
  const m = (cid, title, ...f) => showModal(i, cid, title, f);
  switch (id) {
    case 'own_refresh': return redraw(i);
    case 'own_backup': {
      await i.deferReply({ flags: EPH });
      db.flush();
      return i.editReply({ content: 'Database backup:', files: [new AttachmentBuilder(db.path, { name: 'db-backup.json' })] });
    }
    case 'own_say': return m('own_say_modal', 'Say something', ROW('text', 'Message', PARA, 1800));
    case 'own_maint': {
      const now = !isMaint(); db.setSetting('maintenance', now);
      audit(i, `turned maintenance mode ${onoff(now)}.`);
      return redraw(i);
    }
    case 'own_tog': {
      if (!TOGGLES[arg]) return false;
      db.setSetting(arg, !flag(arg));
      audit(i, `switched **${TOGGLES[arg][0]}** ${onoff(flag(arg))}.`);
      await redraw(i);
      if (arg === 'MARKET_MAINTENANCE' || arg === 'SESSION_MAINTENANCE') status.refreshPanels(i.client).catch(() => {});
      return true;
    }

    // ---- bot ----
    case 'own_ps': PRES.set(i.client, { status: arg }); audit(i, `set the bot status to **${arg}**.`); return redraw(i);
    case 'own_pres_text': return m('own_pres_text_modal', 'Activity text', ROW('text', 'Text ({members} {tickets} {queue} work)', 0, 128, true, 'e.g. over {members} members', PRES.P().text));
    case 'own_pres_clear': PRES.set(i.client, { text: '' }); return redraw(i);
    case 'own_pres_reset': PRES.reset(i.client); audit(i, 'reset the bot presence.'); return redraw(i);
    case 'own_prof_name': return m('own_prof_name_modal', 'Bot username', ROW('v', 'New username (2-32 chars)', 0, 32));
    case 'own_prof_avatar': return m('own_prof_avatar_modal', 'Bot avatar', ROW('v', 'Direct https image link', 0, 400));
    case 'own_prof_nick': return m('own_prof_nick_modal', 'Server nickname', ROW('v', 'Nickname in this server', 0, 32));
    case 'own_prof_about': return m('own_prof_about_modal', 'About me', ROW('v', 'Bot description (max 400)', PARA, 400));
    case 'own_prof_nickreset': await i.deferUpdate(); await PRES.setNickname(i.client, null).catch((e) => say(i, 'Failed', e.message, 'cross')); return refreshPosted(i.client);

    // ---- security ----
    case 'own_imm': return m('own_imm_modal', 'Add / remove immune', ROW('uid', 'User ID (adds them, or removes them if already immune)'));
    case 'own_immlist': {
      const l = SEC.immuneIds();
      return i.reply(ui.notice('Immune list', `**Always immune:** ${perms.ownerIds().map((o) => `<@${o}>`).join(' ')} (owner), the server owner and this bot.\n**Immune by you (${l.length}):** ${l.length ? l.map((x) => `<@${x}>`).join(' ') : 'nobody'}`, { emoji: 'mod' }));
    }
    case 'own_jail': return m('own_jail_modal', 'Jail a user', ROW('uid', 'User ID'), ROW('reason', 'Reason', 0, 300));
    case 'own_rel': return m('own_rel_modal', 'Release a user', ROW('uid', 'User ID'), ROW('reason', 'Reason', 0, 300, false));
    case 'own_jailed': {
      const l = Object.entries(db.jailed());
      return i.reply(ui.notice(`Jailed (${l.length})`, l.length ? l.slice(0, 25).map(([uid, r]) => `<@${uid}> · ${clip(r.reason, 80)} · by ${r.source === 'raid' ? 'anti-raid' : r.by ? `<@${r.by}>` : 'unknown'} · <t:${Math.floor((r.at || Date.now()) / 1000)}:R>`).join('\n') : 'Nobody is in prison.', { emoji: 'mod' }));
    }
    case 'own_seccheck': {
      await i.deferReply({ flags: EPH });
      const g = await i.client.guilds.fetch(cfg.guildId); await g.channels.fetch().catch(() => {}); await g.roles.fetch().catch(() => {});
      return i.editReply(ui.edit(ui.notice('Security check', SEC.checkText(i.client, g).slice(0, 3800), { emoji: 'mod', ephemeral: false })));
    }
    case 'own_secsetup': {
      await i.deferReply({ flags: EPH });
      const g = await i.client.guilds.fetch(cfg.guildId);
      const r = await SEC.setupSecurity(g, i.user.tag);
      await refreshPosted(i.client);
      return i.editReply(ui.edit(ui.notice(r.error ? 'Missing permissions' : 'Security set up', r.error || r.text, { emoji: r.error ? 'cross' : 'check', ephemeral: false })));
    }
    case 'own_secpanel': {
      await i.deferReply({ flags: EPH });
      const g = await i.client.guilds.fetch(cfg.guildId);
      const r = await SEC.setupPrisonSpace(g, i.user.tag);
      await refreshPosted(i.client);
      return i.editReply(ui.edit(ui.notice(r.error ? 'Cannot set up' : 'Prison panel ready', r.error || `**Channel:** ${r.ch}\n**Category:** ${r.cat}`, { emoji: r.error ? 'cross' : 'check', ephemeral: false })));
    }
    case 'own_sec_status': return i.reply(ui.notice('Current security level', RAID.describe(RAID.levelName()), { emoji: 'mod' }));


    // ---- AI security ----
    case 'own_ai_test': return m('own_ai_test_modal', 'Test a message', ROW('text', 'Message to check', PARA, 1000));
    case 'own_ai_strikes': return m('own_ai_strikes_modal', 'Look up strikes', ROW('uid', 'User ID'));
    case 'own_ai_add': return m('own_ai_add_modal', 'Add a strike', ROW('uid', 'User ID'), ROW('reason', 'Reason', 0, 300));
    case 'own_ai_rm': return m('own_ai_rm_modal', 'Remove one strike', ROW('uid', 'User ID'));
    case 'own_ai_clear': return m('own_ai_clear_modal', 'Clear all strikes', ROW('uid', 'User ID'));
    case 'own_ai_word_add': return m('own_ai_word_add_modal', 'Add banned word', ROW('v', 'Word', 0, 40));
    case 'own_ai_word_rm': return m('own_ai_word_rm_modal', 'Remove banned word', ROW('v', 'Word', 0, 40));
    case 'own_ai_limit': return m('own_ai_limit_modal', 'Daily AI call limit', ROW('v', 'Number of AI calls per day', 0, 6, true, '1500', AI.status().limit));
    case 'own_ai_top': {
      const l = Object.entries(db.strikes()).filter(([, x]) => x.count > 0).sort((a, b) => b[1].count - a[1].count).slice(0, 15);
      return i.reply(ui.notice('Top strikes', l.length ? l.map(([uid, x]) => `<@${uid}> · **${x.count}/${AIM.MAX}** · ${clip(x.history.at(-1)?.reason, 60)}`).join('\n') : 'Nobody has strikes.', { emoji: 'mod' }));
    }

    // ---- moderation ----
    case 'own_m_ban': return m('own_m_ban_modal', 'Ban a user', ROW('uid', 'User ID'), ROW('reason', 'Reason', 0, 300), ROW('days', 'Delete message days (0-7)', 0, 1, false, '0'));
    case 'own_m_unban': return m('own_m_unban_modal', 'Unban a user', ROW('uid', 'User ID'), ROW('reason', 'Reason', 0, 300));
    case 'own_m_kick': return m('own_m_kick_modal', 'Kick a user', ROW('uid', 'User ID'), ROW('reason', 'Reason', 0, 300));
    case 'own_m_timeout': return m('own_m_timeout_modal', 'Timeout a user', ROW('uid', 'User ID'), ROW('dur', 'Duration (30m, 2h, 7d)', 0, 5, true, '30m'), ROW('reason', 'Reason', 0, 300));
    case 'own_m_untimeout': return m('own_m_untimeout_modal', 'Remove a timeout', ROW('uid', 'User ID'));
    case 'own_m_warn': return m('own_m_warn_modal', 'Warn a user', ROW('uid', 'User ID'), ROW('reason', 'Reason', 0, 300));
    case 'own_m_warnings': return m('own_m_warnings_modal', 'Warnings lookup', ROW('uid', 'User ID'));
    case 'own_m_history': return m('own_m_history_modal', 'Case history', ROW('uid', 'User ID'));
    case 'own_m_purge': return m('own_m_purge_modal', 'Purge this channel', ROW('n', 'How many messages (1-100)', 0, 3, true, '10'));
    case 'own_m_lock': return m('own_m_lock_modal', 'Lock a channel', ROW('ch', 'Channel ID (empty = this channel)', 0, 30, false));
    case 'own_m_unlock': return m('own_m_unlock_modal', 'Unlock a channel', ROW('ch', 'Channel ID (empty = this channel)', 0, 30, false));
    case 'own_m_slow': return m('own_m_slow_modal', 'Slowmode', ROW('ch', 'Channel ID (empty = this channel)', 0, 30, false), ROW('n', 'Seconds (0 = off, max 21600)', 0, 5, true, '10'));
    case 'own_m_roleadd': return m('own_m_roleadd_modal', 'Give a role', ROW('uid', 'User ID'), ROW('rid', 'Role ID', 0, 30));
    case 'own_m_rolerm': return m('own_m_rolerm_modal', 'Remove a role', ROW('uid', 'User ID'), ROW('rid', 'Role ID', 0, 30));

    // ---- owners ----
    case 'own_own_add': return m('own_own_add_modal', 'Add an owner', ROW('uid', 'User ID of the new owner'));
    case 'own_own_rm': return m('own_own_rm_modal', 'Remove an owner', ROW('uid', 'User ID to remove'));
    case 'own_own_list': return i.reply(ui.notice('Owners', `**Primary (.env):** ${perms.primaryIds().map((o) => `<@${o}>`).join(' ') || 'none'}\n**Added:** ${perms.ownerIds().filter((x) => !perms.primaryIds().includes(x)).map((o) => `<@${o}>`).join(' ') || 'none'}`, { emoji: 'owner' }));

    // ---- protection ----
    case 'own_cmd_off': return m('own_cmd_off_modal', 'Disable a command', ROW('v', 'Command name (no slash)', 0, 32, true, 'e.g. purge'));
    case 'own_cmd_on': return m('own_cmd_on_modal', 'Enable a command', ROW('v', 'Command name, or "all"', 0, 32, true, 'e.g. purge'));

    // ---- system ----
    case 'own_sys_cmds': {
      await i.deferReply({ flags: EPH });
      const map = i.client.commandMap;
      if (!map) return i.editReply(ui.edit(ui.notice('Not available', 'The command list is not loaded.', { emoji: 'cross', ephemeral: false })));
      await i.client.application.commands.set([...map.values()].map((c) => c.data.toJSON()), cfg.guildId);
      return i.editReply(ui.edit(ui.notice('Commands re-registered', `${map.size} commands sent to Discord.`, { ephemeral: false })));
    }
    case 'own_check': {
      await i.deferReply({ flags: EPH });
      const problems = await selfcheck.run(i.client).catch((e) => [`The check crashed: ${e.message}`]);
      return i.editReply(ui.edit(ui.notice(problems.length ? `${problems.length} problem(s) found` : 'All checks passed', problems.length ? problems.map((p) => `- ${p}`).join('\n').slice(0, 3500) : 'Channels, roles, permissions and market items all look fine.', { emoji: problems.length ? 'warn' : 'check', ephemeral: false })));
    }
    case 'own_sys_emoji': { await i.deferReply({ flags: EPH }); await E.load(i.client); return i.editReply(ui.edit(ui.notice('Emojis reloaded', `${E.all().length} custom emojis found.`, { ephemeral: false }))); }
    case 'own_sys_emojiai': case 'own_sys_emojiall': {
      await i.deferReply({ flags: EPH });
      await E.load(i.client);
      const r = await require('./emojiai').place(i.client, { all: id === 'own_sys_emojiall' }).catch((e) => ({ error: e.message }));
      await refreshPosted(i.client);
      const body = r.error ? r.error : r.busy ? 'Already running, try again in a minute.' :
        `Looked at **${r.described}** emojis, placed **${r.placed}** slot(s) (${r.total} total).${r.aiOk ? '' : '\n**AI not available** (' + AI.why() + '). Add a GEMINI_API_KEY so I can see the pictures.'}\n${r.empty.length ? `**Left empty (nothing fits):** ${r.empty.slice(0, 40).join(', ')}` : 'Every slot has an emoji.'}`;
      return i.editReply(ui.edit(ui.notice(r.error ? 'Failed' : 'Emojis placed', body, { emoji: r.error ? 'cross' : 'check', ephemeral: false })));
    }
    case 'own_sys_save': db.flush(); return i.reply(ui.notice('Saved', 'Database saved to disk.'));
    case 'own_sys_dm': return m('own_sys_dm_modal', 'DM a user', ROW('uid', 'User ID'), ROW('text', 'Message', PARA, 1500));
    case 'own_sys_errors': {
      const l = SYS.errors.slice(-10).reverse();
      return i.reply(ui.notice('Recent errors', l.length ? l.map((e) => `<t:${Math.floor(e.at / 1000)}:R> ${clip(e.msg, 260)}`).join('\n').slice(0, 3800) : 'No errors since the bot started.', { emoji: l.length ? 'warn' : 'check' }));
    }
    case 'own_sys_clearerr': SYS.clearErrors(); return redraw(i);
    case 'own_sys_restart': case 'own_sys_shutdown': {
      const what = id === 'own_sys_restart' ? 'restart' : 'shutdown';
      const c = ui.card().text(`## ${E.str('warn')} Confirm ${what}\n${what === 'restart' ? 'The bot will exit and come back if it runs under pm2 or a host with auto-restart.' : 'The bot will go offline until you start it again.'}`)
        .buttons(B(`own_confirm:${what}`, `Yes, ${what}`), B('own_cancel', 'Cancel')).footer();
      return i.reply(ui.payload(c, { ephemeral: true }));
    }
    case 'own_confirm': {
      await i.update(ui.edit(ui.payload(ui.card().text(`## ${E.str('check')} ${arg === 'restart' ? 'Restarting' : 'Shutting down'}...`).footer())));
      audit(i, `${arg === 'restart' ? 'restarted' : 'shut down'} the bot.`);
      db.flush();
      setTimeout(() => process.exit(0), 1200);
      return true;
    }
    case 'own_cancel': return i.update(ui.edit(ui.payload(ui.card().text('Cancelled.').footer())));
  }
  return false;
}

// ---------------- modal submits ----------------
async function onModal(i) {
  const f = (k) => i.fields.getTextInputValue(k).trim();
  const reply = (title, body, emoji = 'check') => i.reply(ui.notice(title, body, { emoji }));
  const uid = uidIn(i.fields.fields.has('uid') ? f('uid') : '');
  switch (i.customId) {
    case 'own_say_modal': await i.channel.send(ui.payload(ui.card().text(f('text')).footer())); return reply('Sent', 'Message posted.');
    case 'own_pres_text_modal': PRES.set(i.client, { text: f('text') }); audit(i, `set the bot activity text to \`${clip(f('text'), 60)}\`.`); await refreshPosted(i.client); return reply('Activity updated', 'Done.');
    case 'own_prof_name_modal': try { await PRES.setUsername(i.client, f('v')); audit(i, `changed the bot username to **${clip(f('v'), 32)}**.`); await refreshPosted(i.client); return reply('Username changed', 'Discord limits username changes (about 2 per hour).'); } catch (e) { return reply('Failed', e.message, 'cross'); }
    case 'own_prof_avatar_modal': await i.deferReply({ flags: EPH }); try { await PRES.setAvatar(i.client, f('v')); return i.editReply(ui.edit(ui.notice('Avatar changed', 'Done.', { ephemeral: false }))); } catch (e) { return i.editReply(ui.edit(ui.notice('Failed', e.message, { emoji: 'cross', ephemeral: false }))); }
    case 'own_prof_nick_modal': try { await PRES.setNickname(i.client, f('v')); await refreshPosted(i.client); return reply('Nickname changed', 'Done.'); } catch (e) { return reply('Failed', e.message, 'cross'); }
    case 'own_prof_about_modal': try { await PRES.setAbout(i.client, f('v')); return reply('About me updated', 'Done.'); } catch (e) { return reply('Failed', e.message, 'cross'); }

    case 'own_imm_modal': {
      if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross');
      const u = await i.client.users.fetch(uid).catch(() => null);
      if (!u) return reply('Not found', 'No user with that ID.', 'cross');
      if (u.bot || perms.isOwner(uid)) return reply('Nothing to do', u.bot ? 'Bots are never jailed by me.' : 'Owners are always immune.', 'cross');
      const now = SEC.toggleImmune(uid, i.user.id);
      audit(i, `${now ? 'made' : 'removed'} <@${uid}> ${now ? 'immune to' : 'from'} prison / anti-raid.`);
      await refreshPosted(i.client);
      return reply(now ? 'Now immune' : 'No longer immune', `<@${uid}> ${now ? 'cannot be jailed and anti-raid ignores them' : 'is no longer immune'}.`);
    }
    case 'own_jail_modal': {
      if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross');
      await i.deferReply({ flags: EPH });
      const g = await i.client.guilds.fetch(cfg.guildId);
      const mem = await g.members.fetch(uid).catch(() => null);
      if (!mem) return i.editReply(ui.edit(ui.notice('Not found', 'That member is not in the server.', { emoji: 'cross', ephemeral: false })));
      if (mem.user.bot) return i.editReply(ui.edit(ui.notice('Cannot jail', 'Bots cannot be jailed.', { emoji: 'cross', ephemeral: false })));
      const reason = f('reason');
      const res = await SEC.imprison(i.client, g, mem, { by: i.user.id, reason, source: 'manual', details: [`• <t:${Math.floor(Date.now() / 1000)}:T> Jailed by <@${i.user.id}> from the owner panel.`, `• Reason given: ${reason}`] });
      await refreshPosted(i.client);
      return i.editReply(ui.edit(res.ok ? ui.notice('Member jailed', `Jailed **${mem.user.tag}**${res.kase ? `. Case **#${res.kase.id}**` : ' (already jailed)'}.`, { ephemeral: false }) : ui.notice('Could not jail', `Reason: ${res.why}. ${res.why === 'immune' ? 'Remove them from the immune list first.' : 'Check my role is above theirs.'}`, { emoji: 'cross', ephemeral: false })));
    }
    case 'own_rel_modal': {
      if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross');
      await i.deferReply({ flags: EPH });
      const g = await i.client.guilds.fetch(cfg.guildId);
      const mem = await g.members.fetch(uid).catch(() => null);
      if (!mem || !db.jailed()[uid]) return i.editReply(ui.edit(ui.notice('Not jailed', 'That member is not jailed.', { emoji: 'cross', ephemeral: false })));
      const k = await SEC.release(i.client, g, mem, { by: i.user.id, reason: f('reason') || 'Released from the owner panel' });
      await refreshPosted(i.client);
      return i.editReply(ui.edit(ui.notice('Member released', `Released **${mem.user.tag}**. Case **#${k.id}**.`, { ephemeral: false })));
    }


    // ---- AI security ----
    case 'own_ai_test_modal': {
      await i.deferReply({ flags: EPH });
      const CORE = require('./smartcore'); const F = require('./filter'); const t = f('text');
      const sw = CORE.profanityBypass(t, AIM.extraWords()); const sc = CORE.scoreText(t, { trusted: [] });
      const v = AI.available() ? await AI.judge(t, { server: cfg.serverName, sens: AIM.sens() }) : null;
      const body = `**Swear filter:** ${sw ? `HIT (\`${sw}\`)` : 'clean'}\n**Scam / phishing rules:** ${sc.kind ? `${sc.kind} (score ${sc.score}): ${clip(sc.hits[0], 80)}` : 'clean'}\n**AI:** ${v ? `${v.violation ? `VIOLATION · ${v.category} · severity ${v.severity} · ${v.reason}` : 'no violation'} (${v.engine})` : `not used (${AI.why()})`}`;
      return i.editReply(ui.edit(ui.notice('Test result', body, { emoji: 'ai', ephemeral: false })));
    }
    case 'own_ai_strikes_modal': {
      if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross');
      const { n, history } = AIM.view(uid);
      return reply(`Strikes: ${n}/${AIM.MAX}`, `<@${uid}>\n${history.length ? history.slice(-10).reverse().map((h) => `<t:${Math.floor(h.at / 1000)}:R> · ${clip(h.reason, 100)}${h.engine && h.engine !== 'rules' ? ' *(AI)*' : ''}`).join('\n') : 'No strikes.'}`, 'mod');
    }
    case 'own_ai_add_modal': {
      if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross');
      await i.deferReply({ flags: EPH });
      const g = await i.client.guilds.fetch(cfg.guildId); const mem = await g.members.fetch(uid).catch(() => null);
      if (!mem || mem.user.bot || perms.isOwner(uid)) return i.editReply(ui.edit(ui.notice('Cannot strike', 'Not in the server, a bot, or an owner.', { emoji: 'cross', ephemeral: false })));
      const r = await AIM.addManual(i.client, mem, `Manual strike by ${i.user.tag}: ${f('reason')}`, i.user.id);
      await refreshPosted(i.client);
      return i.editReply(ui.edit(ui.notice('Strike added', `**${mem.user.tag}** now has **${Math.min(r.n, AIM.MAX)}/${AIM.MAX}**. ${r.outcome}`, { ephemeral: false })));
    }
    case 'own_ai_rm_modal': { const n = uid ? AIM.remove(uid) : null; await refreshPosted(i.client); return n === null ? reply('No strikes', 'They have no strikes.', 'cross') : reply('Strike removed', `<@${uid}> now has **${n}/${AIM.MAX}**.`); }
    case 'own_ai_clear_modal': { if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross'); AIM.clear(uid); audit(i, `cleared all strikes for <@${uid}>.`); await refreshPosted(i.client); return reply('Strikes cleared', `<@${uid}> has 0 strikes.`); }
    case 'own_ai_word_add_modal': { const w = f('v').toLowerCase(); const l = [...new Set([...AIM.extraWords(), w])]; db.setSetting('aimodWords', l); await refreshPosted(i.client); return reply('Word added', `\`${w}\` is now filtered (${l.length} extra word(s)).`); }
    case 'own_ai_word_rm_modal': { const w = f('v').toLowerCase(); const l = AIM.extraWords().filter((x) => x !== w); db.setSetting('aimodWords', l); await refreshPosted(i.client); return reply('Word removed', `\`${w}\` removed (${l.length} extra word(s) left).`); }
    case 'own_ai_limit_modal': { const n = parseInt(f('v'), 10); if (!n || n < 1) return reply('Invalid number', 'Enter a number like 1500.', 'cross'); AI.setLimit(n); audit(i, `set the daily AI call limit to **${n}**.`); await refreshPosted(i.client); return reply('Limit set', `AI calls per day: **${n}**.`); }

    // ---- moderation ----
    case 'own_m_ban_modal': case 'own_m_unban_modal': case 'own_m_kick_modal': case 'own_m_timeout_modal': case 'own_m_untimeout_modal': case 'own_m_warn_modal': {
      if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross');
      await i.deferReply({ flags: EPH });
      const k = i.customId.replace('own_m_', '').replace('_modal', ''); const by = i.user.id; const rs = i.fields.fields.has('reason') ? f('reason') : '';
      let r;
      try {
        r = k === 'ban' ? await MOD.ban(i.client, by, uid, rs, parseInt(f('days'), 10) || 0)
          : k === 'unban' ? await MOD.unban(i.client, by, uid, rs)
            : k === 'kick' ? await MOD.kick(i.client, by, uid, rs)
              : k === 'timeout' ? await MOD.timeout(i.client, by, uid, f('dur'), rs)
                : k === 'untimeout' ? await MOD.untimeout(i.client, by, uid)
                  : await MOD.warn(i.client, by, uid, rs);
      } catch (e) { r = { ok: false, text: e.message }; }
      return i.editReply(ui.edit(ui.notice(r.ok ? 'Done' : 'Could not do that', r.text, { emoji: r.ok ? 'check' : 'cross', ephemeral: false })));
    }
    case 'own_m_warnings_modal': {
      if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross');
      const w = db.getWarnings(uid);
      return reply(`Warnings (${w.length})`, w.length ? w.slice(-10).map((x) => `**#${x.caseId}** · <t:${x.at}:d> · <@${x.modId}>\n${clip(x.reason, 150)}`).join('\n') : 'No warnings.', 'mod');
    }
    case 'own_m_history_modal': {
      if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross');
      const h = db.getHistory(uid);
      return reply(`Case history (${h.length})`, h.length ? h.slice(-12).reverse().map((x) => `**#${x.caseId}** ${x.action} · <t:${x.at}:d> · ${x.modId === 'system' ? 'system' : `<@${x.modId}>`}\n${clip(x.reason, 100)}`).join('\n') : 'No cases.', 'mod');
    }
    case 'own_m_purge_modal': { await i.deferReply({ flags: EPH }); const r = await MOD.purge(i.channel, parseInt(f('n'), 10) || 1); return i.editReply(ui.edit(ui.notice(r.ok ? 'Purged' : 'Failed', r.text, { emoji: r.ok ? 'check' : 'cross', ephemeral: false }))); }
    case 'own_m_lock_modal': case 'own_m_unlock_modal': {
      await i.deferReply({ flags: EPH }); const ch = uidIn(f('ch')) || i.channelId;
      try { const r = await MOD.lock(i.client, ch, i.customId === 'own_m_lock_modal'); audit(i, r.text); return i.editReply(ui.edit(ui.notice(r.ok ? 'Done' : 'Failed', r.text, { emoji: r.ok ? 'check' : 'cross', ephemeral: false }))); }
      catch (e) { return i.editReply(ui.edit(ui.notice('Failed', e.message, { emoji: 'cross', ephemeral: false }))); }
    }
    case 'own_m_slow_modal': {
      await i.deferReply({ flags: EPH }); const ch = uidIn(f('ch')) || i.channelId;
      try { const r = await MOD.slowmode(i.client, ch, parseInt(f('n'), 10) || 0); return i.editReply(ui.edit(ui.notice(r.ok ? 'Done' : 'Failed', r.text, { emoji: r.ok ? 'check' : 'cross', ephemeral: false }))); }
      catch (e) { return i.editReply(ui.edit(ui.notice('Failed', e.message, { emoji: 'cross', ephemeral: false }))); }
    }
    case 'own_m_roleadd_modal': case 'own_m_rolerm_modal': {
      if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross');
      await i.deferReply({ flags: EPH });
      try { const r = await MOD.role(i.client, i.user.id, uid, uidIn(f('rid')), i.customId === 'own_m_roleadd_modal'); audit(i, r.text); return i.editReply(ui.edit(ui.notice(r.ok ? 'Done' : 'Failed', r.text, { emoji: r.ok ? 'check' : 'cross', ephemeral: false }))); }
      catch (e) { return i.editReply(ui.edit(ui.notice('Failed', e.message, { emoji: 'cross', ephemeral: false }))); }
    }

    // ---- owners ----
    case 'own_own_add_modal': {
      if (!perms.isPrimary(i.user.id)) return reply('Primary owners only', 'Only the owners listed in `.env` OWNER_IDS can add or remove owners.', 'cross');
      if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross');
      const u = await i.client.users.fetch(uid).catch(() => null);
      if (!u || u.bot) return reply('Not found', 'No human user with that ID.', 'cross');
      if (perms.isOwner(uid)) return reply('Already an owner', `<@${uid}> is already an owner.`, 'cross');
      db.setSetting('owners', [...(db.getSetting('owners') || []), uid]);
      audit(i, `added <@${uid}> as an owner.`); await refreshPosted(i.client);
      u.send(ui.payload(ui.card().text(`## ${E.str('owner')} You are now an owner of the ${cfg.serverName} bot\nYou can use \`/ownerpanel\` and every owner command, and you will get security DMs.`))).catch(() => {});
      return reply('Owner added', `<@${uid}> is now an owner. They have full control and are immune to prison / anti-raid / strikes.`, 'owner');
    }
    case 'own_own_rm_modal': {
      if (!perms.isPrimary(i.user.id)) return reply('Primary owners only', 'Only the owners listed in `.env` OWNER_IDS can add or remove owners.', 'cross');
      if (perms.isPrimary(uid)) return reply('Cannot remove', 'Primary owners are set in `.env` and cannot be removed here.', 'cross');
      const l = db.getSetting('owners') || [];
      if (!uid || !l.includes(uid)) return reply('Not an added owner', 'That user is not in the added-owners list.', 'cross');
      db.setSetting('owners', l.filter((x) => x !== uid)); audit(i, `removed <@${uid}> as an owner.`); await refreshPosted(i.client);
      return reply('Owner removed', `<@${uid}> is no longer an owner.`, 'owner');
    }

    case 'own_cmd_off_modal': {
      const n = f('v').replace(/^\//, '').toLowerCase();
      if (PROTECTED.has(n)) return reply('Protected', 'That command can never be disabled.', 'cross');
      if (!i.client.commandMap?.has(n)) return reply('Not found', `There is no command called \`/${n}\`.`, 'cross');
      const o = { ...(db.getSetting('disabledCmds') || {}) }; o[n] = true; db.setSetting('disabledCmds', o);
      audit(i, `disabled \`/${n}\`.`); await refreshPosted(i.client);
      return reply('Command disabled', `\`/${n}\` is now off for everyone except owners.`);
    }
    case 'own_cmd_on_modal': {
      const n = f('v').replace(/^\//, '').toLowerCase();
      const o = { ...(db.getSetting('disabledCmds') || {}) };
      if (n === 'all') { db.setSetting('disabledCmds', {}); audit(i, 're-enabled all commands.'); await refreshPosted(i.client); return reply('Commands enabled', 'All commands are on again.'); }
      if (!o[n]) return reply('Not disabled', `\`/${n}\` is not disabled.`, 'cross');
      delete o[n]; db.setSetting('disabledCmds', o); audit(i, `enabled \`/${n}\`.`); await refreshPosted(i.client);
      return reply('Command enabled', `\`/${n}\` is on again.`);
    }
    case 'own_sys_dm_modal': {
      if (!uid) return reply('Invalid ID', 'That is not a valid user ID.', 'cross');
      const u = await i.client.users.fetch(uid).catch(() => null);
      if (!u) return reply('Not found', 'No user with that ID.', 'cross');
      const sent = await u.send(ui.payload(ui.card().text(`## ${E.str('mod')} Message from ${cfg.serverName}\n${f('text')}`).footer())).then(() => true).catch(() => false);
      audit(i, `sent a DM to <@${uid}>.`);
      return reply(sent ? 'DM sent' : 'Could not DM', sent ? `Sent to <@${uid}>.` : 'They have DMs closed.', sent ? 'check' : 'cross');
    }
  }
  return false;
}

// entry point used by index.js for every interaction whose customId starts with own_
async function handle(i) {
  if (!isOwner(i)) { await i.reply(ui.notice('Owner only', 'Only the bot owner(s) can use this panel.', { emoji: 'cross' })); return true; }
  if (i.isStringSelectMenu()) return (await onSelect(i)) !== false;
  if (i.isButton()) return (await onButton(i)) !== false;
  if (i.isModalSubmit()) return (await onModal(i)) !== false;
  return false;
}

module.exports = { post, handle, tick, isMaint, build };

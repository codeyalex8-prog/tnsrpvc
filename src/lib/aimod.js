// AI security / auto-moderation. Same design as Codey's Customs: free local rules first, the AI only looks at
// suspicious messages, and every hit becomes a STRIKE.
//   Ladder: 3 strikes 30m timeout · 6: 24h timeout · 9: kick · 12: temp ban (AIMOD_TEMPBAN_DAYS) · 15: permanent ban
// Owners are DM'd about every strike (switch in /ownerpanel > AI security). Owners + immune members are never touched.
// Staff are skipped unless AIMOD_SCAN_STAFF is on. Every switch below can be flipped live in the owner panel.
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');
const perms = require('./perms');
const SEC = require('./security');
const ML = require('./modlog');
const AI = require('./ai');
const F = require('./filter');
const CORE = require('./smartcore');

const HOUR = 3600e3;
const MAX = 15;
const LADDER = [
  { at: 3, label: '30 minute timeout' },
  { at: 6, label: '24 hour timeout' },
  { at: 9, label: 'kick' },
  { at: 12, label: 'temporary ban' },
  { at: 15, label: 'permanent ban' },
];
const nextStep = (n) => LADDER.find((l) => l.at > n);
const SAFE = ['discord.com', 'discord.gg', 'discordapp.com', 'discordapp.net', 'roblox.com', 'policeroleplay.community', 'youtube.com', 'youtu.be', 'imgur.com', 'tenor.com', 'giphy.com', 'github.com'];

// ---- switches (panel beats .env) ----
const FLAGS = {
  AIMOD_ENABLED: ['AI security', true],
  AIMOD_USE_AI: ['AI judging', true],
  AIMOD_AI_ALL: ['AI reads every message', false],
  AIMOD_SWEAR: ['Swear filter', true],
  AIMOD_SCAMS: ['Scam / phishing', true],
  AIMOD_SPAM: ['Anti-spam', true],
  AIMOD_DM_OWNERS: ['DM owners', true],
  AIMOD_SCAN_STAFF: ['Scan staff', false],
};
const flag = (k) => cfg.flag(k, FLAGS[k][1]);
const sens = () => { const v = db.getSetting('AIMOD_SENS') || cfg.env('AIMOD_SENSITIVITY', 'medium'); return ['low', 'medium', 'high'].includes(v) ? v : 'medium'; };
const extraWords = () => db.getSetting('aimodWords') || [];
const tempDays = () => Number(cfg.env('AIMOD_TEMPBAN_DAYS', '7')) || 7;

// ---- strikes ----
const rec = (id) => (db.strikes()[id] = db.strikes()[id] || { count: 0, history: [] });
const count = (id) => db.strikes()[id]?.count || 0;
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').slice(0, n);

async function dmOwners(client, title, body) {
  if (!flag('AIMOD_DM_OWNERS')) return;
  for (const id of perms.ownerIds()) {
    const u = await client.users.fetch(id).catch(() => null);
    await u?.send(ui.payload(ui.card().text(`## ${E.str('mod')} ${title}\n${body}`.slice(0, 3800)).footer())).catch(() => {});
  }
}

// weight: how many strikes this counts for (scams = 2, slurs / threats / phishing = 3, everything else = 1)
async function strike(client, member, { reason, kind, weight = 1, content = '', channel, engine = 'rules', by = null }) {
  const s = rec(member.id); const before = s.count;
  s.count = Math.min(MAX + 5, before + weight);
  s.history.push({ at: Date.now(), reason, kind, engine, by, content: clip(content, 200) });
  if (s.history.length > 25) s.history.shift();
  db.save();
  const n = s.count;
  const hit = [...LADDER].reverse().find((l) => l.at > before && l.at <= n) || (before >= MAX ? LADDER[4] : null);
  const nxt = nextStep(n);
  const guild = member.guild;
  let outcome = 'No punishment yet.';
  const dm = (title, body) => member.user.send(ui.payload(ui.card().text(`## ${E.str('warn')} ${title}\n${body}`))).catch(() => {});
  try {
    if (hit?.at === 3 || hit?.at === 6) {
      const ms = hit.at === 3 ? 30 * 60e3 : 24 * HOUR;
      if (member.moderatable) { await member.timeout(ms, `AI security: ${n} strikes`); outcome = `**${hit.label}** applied.`; }
      else outcome = `Wanted to apply a ${hit.label} but cannot moderate this member (role hierarchy).`;
    } else if (hit?.at === 9) {
      await dm(`Kicked from ${cfg.serverName}`, `You reached **${n} strikes** (${reason}).`);
      if (member.kickable) { await member.kick(`AI security: ${n} strikes`); outcome = '**Kicked.**'; } else outcome = 'Wanted to kick but cannot (role hierarchy).';
    } else if (hit?.at === 12) {
      const days = tempDays();
      await dm(`Temporarily banned from ${cfg.serverName}`, `You reached **${n} strikes** (${reason}). Ban length: **${days} day(s)**.`);
      if (member.bannable) { await guild.members.ban(member.id, { reason: `AI security: ${n} strikes (temp ban ${days}d)` }); db.tempbans()[member.id] = { until: Date.now() + days * 864e5 }; db.save(); outcome = `**Temp banned for ${days} day(s).**`; }
      else outcome = 'Wanted to temp ban but cannot (role hierarchy).';
    } else if (hit?.at === 15) {
      await dm(`Permanently banned from ${cfg.serverName}`, `You reached **${n} strikes** (${reason}).`);
      if (member.bannable) { await guild.members.ban(member.id, { reason: `AI security: ${n} strikes (permanent)` }); delete db.tempbans()[member.id]; db.save(); outcome = '**Permanently banned.**'; }
      else outcome = 'Wanted to ban but cannot (role hierarchy).';
    }
  } catch (e) { outcome = `Punishment failed: ${e.message}`; }

  if (!hit || hit.at === 3 || hit.at === 6) {
    await dm(`Strike ${Math.min(n, MAX)}/${MAX} in ${cfg.serverName}`,
      `**Reason:** ${reason}${hit ? `\n**Punishment:** ${hit.label}` : ''}\n${nxt ? `At **${nxt.at} strikes** you get a **${nxt.label}**.` : ''}\nPlease follow the server guidelines. Think this is a mistake? Open an assistance ticket.`);
  }
  const where = channel ? `<#${channel.id}>` : 'unknown';
  const shown = content ? `||${content.replace(/\|/g, '\\|').slice(0, 300)}||` : '*(none)*';
  await ML.record(client, { action: 'strike', modId: by, user: member.user, reason: `${reason} (strike ${Math.min(n, MAX)}/${MAX})`, extra: `**Where:** ${where}\n**Detected by:** ${engine === 'rules' ? 'built-in rules' : `AI (${engine})`}\n**Message:** ${shown}\n**Outcome:** ${outcome}` }).catch(() => {});
  if (!by) await dmOwners(client, `Strike ${Math.min(n, MAX)}/${MAX}: ${member.user.tag}`,
    `**User:** <@${member.id}> (\`${member.id}\`)\n**Reason:** ${reason}\n**Where:** ${where}\n**Detected by:** ${engine === 'rules' ? 'built-in rules' : `AI (${engine})`}\n**Message:** ${shown}\n**Outcome:** ${outcome}`);
  return { n, hit, outcome };
}

// ---- anti spam ----
const recent = new Map();
function spamCheck(m) {
  const now = Date.now();
  const arr = (recent.get(m.author.id) || []).filter((x) => now - x.t < 15000);
  arr.push({ t: now, c: m.content.toLowerCase() });
  recent.set(m.author.id, arr);
  if (arr.filter((x) => now - x.t < 6000).length >= 6) return 'sending messages too fast';
  if (m.content.length > 5 && arr.filter((x) => x.c === m.content.toLowerCase()).length >= 3) return 'repeating the same message';
  if (m.mentions.users.size >= 6) return 'mass mentioning';
  return null;
}
setInterval(() => { const n = Date.now(); for (const [k, v] of recent) if (!v.some((x) => n - x.t < 15000)) recent.delete(k); }, 60000).unref?.();

const flash = async (ch, text) => { const w = await ch.send({ content: text, allowedMentions: { parse: [] } }).catch(() => null); if (w) setTimeout(() => w.delete().catch(() => {}), 8000); };

// ---- main hook (returns true when it acted) ----
async function onMessage(client, m) {
  if (!flag('AIMOD_ENABLED')) return false;
  if (!m.guild || m.guild.id !== cfg.guildId || m.author.bot || m.webhookId || !m.member) return false;
  if (perms.isOwner(m.author.id) || SEC.isImmune(m.guild, m.author.id)) return false;
  if (perms.isStaff(m.member) && !flag('AIMOD_SCAN_STAFF')) return false;
  const text = m.content || '';
  if (text.trim().length < 3) return false;

  const act = async (reason, kind, weight, engine = 'rules', note) => {
    await m.delete().catch(() => {});
    const r = await strike(client, m.member, { reason, kind, weight, content: text, channel: m.channel, engine });
    flash(m.channel, `${E.str('warn')} <@${m.author.id}> ${note || 'your message was removed'}. **Strike ${Math.min(r.n, MAX)}/${MAX}.**`);
    return true;
  };

  if (flag('AIMOD_SPAM')) { const sp = spamCheck(m); if (sp) return act(`Spam: ${sp}`, 'spam', 1, 'rules', 'stop spamming'); }
  if (flag('AIMOD_SWEAR')) {
    const w = CORE.profanityBypass(text, extraWords());
    if (w) return act('Inappropriate language', 'swear', 1, 'rules', 'watch your language');
  }

  const local = flag('AIMOD_SCAMS') ? CORE.scoreText(text, { trusted: SAFE }) : { score: 0, links: [], hits: [], bait: false, kind: null };
  const need = { low: 6, medium: 5, high: 4 }[sens()];
  if (local.kind && local.score >= need) return act(`${local.kind === 'impersonation' ? 'Fake staff / support' : local.kind === 'malware' ? 'Malware attempt' : local.kind === 'phishing' ? 'Phishing' : 'Scam'}: ${local.hits[0] || ''}`.slice(0, 150), local.kind, local.kind === 'scam' ? 2 : 3, 'rules', 'scam / phishing messages are not allowed');

  if (flag('AIMOD_USE_AI') && AI.available()) {
    const age = Date.now() - (m.member.joinedTimestamp || 0);
    const newAccount = age < 3 * 864e5;
    const ask = flag('AIMOD_AI_ALL') ? text.length >= 6 : CORE.worthAsking(local, { text, newAccount, scope: 'suspicious' });
    if (ask) {
      const v = await AI.judge(text, { server: cfg.serverName, sens: sens(), channel: m.channel.name, newAccount });
      if (v?.violation) {
        const w = v.severity >= 3 ? 3 : v.severity === 2 ? 2 : 1;
        return act(`${v.category}: ${v.reason || 'flagged by AI'}`, v.category, w, v.engine, 'that message broke the server guidelines');
      }
    }
  }
  return false;
}

// every minute: lift expired temp bans
async function tick(client) {
  const tb = db.tempbans(); const now = Date.now();
  const due = Object.entries(tb).filter(([, v]) => v.until <= now);
  if (!due.length) return;
  const g = await client.guilds.fetch(cfg.guildId).catch(() => null); if (!g) return;
  for (const [id] of due) {
    await g.members.unban(id, 'AI security: temp ban expired').catch(() => {});
    delete tb[id]; db.save();
    ML.line(client, `Temporary ban expired for <@${id}>. They were unbanned.`).catch(() => {});
  }
}

// ---- manual strike tools (used by /strikes and the owner panel) ----
const view = (id) => { const s = db.strikes()[id]; return { n: s?.count || 0, history: s?.history || [] }; };
async function addManual(client, member, reason, by) {
  return strike(client, member, { reason, kind: 'manual', weight: 1, channel: null, engine: 'rules', by });
}
function remove(id) { const s = db.strikes()[id]; if (!s?.count) return null; s.count--; db.save(); return s.count; }
function clear(id) { const had = !!db.strikes()[id]; delete db.strikes()[id]; db.save(); return had; }

const ladderText = () => LADDER.map((l) => `**${l.at}** strikes: ${l.label}`).join(' · ');
module.exports = { onMessage, tick, strike, addManual, remove, clear, view, count, FLAGS, flag, sens, ladderText, LADDER, MAX, extraWords, dmOwners };

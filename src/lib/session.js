const { ButtonStyle } = require('discord.js');
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');
const ping = require('./ping');
const erlc = require('./erlc');
const { getChannel } = require('./channels');

function info() {
  const code = cfg.env('SESSION_JOIN_CODE', 'N/A');
  return {
    name: cfg.env('SESSION_SERVER_NAME', `${cfg.short} | VC Only`),
    code,
    owner: cfg.env('SESSION_SERVER_OWNER', 'Unknown'),
    url: cfg.env('QUICK_JOIN_URL') || `https://policeroleplay.community/join?code=${encodeURIComponent(code)}`,
  };
}

const sessionMaintenance = () => cfg.flag('SESSION_MAINTENANCE', true);
const MT = 'In Maintenance';

// The live panel (Sessions channel) - edited in place every minute while a session is active.
// SESSION_MAINTENANCE=true (default): server info + every button say "In Maintenance" and are greyed out,
// except the Status button which keeps showing Online / Offline.
function livePanel(s, stats) {
  const i = info();
  const active = !!s?.active;
  const mt = sessionMaintenance();
  const now = Math.floor(Date.now() / 1000);
  const v = (x) => (mt ? MT : x);
  const stat = (n, word) => (mt ? MT : n == null ? 'N/A' : `${n} ${word}`);
  const c = ui.card().banner('sessions').sep()
    .text(`# ${E.str('sessions')} ${cfg.serverName} Sessions\n> Welcome to ${cfg.serverName} sessions. We run on a session-based system — sessions are managed by our Management team, but please don't demand a session management action be taken. Check back here any time for live information while a session is running.`)
    .sep()
    .text(`## ${E.str('pin')} In-game Information\nServer Name: \`${v(i.name)}\`\nServer Join Code: \`${v(i.code)}\`\nServer Owner: \`${v(i.owner)}\``)
    .sep()
    .section(`**Player Count:**`, ui.button({ id: 'noop:players', emoji: 'players', label: stat(active ? stats?.players : null, 'Players'), disabled: true }))
    .section(`**In Queue:**`, ui.button({ id: 'noop:queue', emoji: 'queue', label: stat(active ? stats?.queue : null, 'In Queue'), disabled: true }))
    .section(`**Staff In-game:**`, ui.button({ id: 'noop:staff', emoji: 'staff', label: stat(active ? stats?.staff : null, 'Staff'), disabled: true }));
  const row = [ui.button({ id: 'noop:status', label: active ? 'Status: Online' : 'Status: Offline', style: ButtonStyle.Success, color: active, emoji: 'online', disabled: true })];
  if (mt) row.push(ui.button({ id: 'noop:join', label: MT, emoji: 'maintenance', disabled: true }));
  else if (active) row.push(ui.button({ label: 'Quick Join', url: i.url, emoji: 'links' }));
  c.buttons(...row)
    .text(active ? `-# Session active since <t:${s.startedAt}:R> · updated <t:${now}:R>` : `-# No session is currently running${s?.endedAt ? ` · last session ended <t:${s.endedAt}:R>` : ''}`)
    .sep().footer();
  return ui.payload(c);
}

// Start / End / Boost / Full announcements
function announcement({ title, body, pingKey, join = true }) {
  const i = info();
  const c = ui.card().banner('sessions').sep().text(`## ${title}\n> ${body}`).sep();
  const text = `### Server Information\nServer Name: \`${i.name}\`\nServer Join Code: \`${i.code}\``;
  if (join) c.section(text, ui.button({ label: 'Quick Join', url: i.url, emoji: 'links' })); else c.text(text);
  c.footer();
  return ui.payload(c, { top: [ping.parse(cfg.env(pingKey))], mentions: ping.mentions });
}

async function updateLive(client, s, stats) {
  const live = db.getLive();
  if (!live) return null;
  try {
    const ch = await client.channels.fetch(live.channelId);
    const msg = await ch.messages.fetch(live.messageId);
    await msg.edit(ui.edit(livePanel(s, stats)));
    return msg;
  } catch (e) {
    require('./alerts').warn('Live session panel could not be updated', `Editing the live panel failed (${e.message}). It may have been deleted - run /session start again, or check my permissions in CHANNEL_SESSIONS.`, { key: 'live-panel', cooldown: 3600 });
    return null;
  }
}

async function postLive(client, s, stats) {
  const existing = await updateLive(client, s, stats);
  if (existing) return existing;
  const ch = await getChannel(client, 'CHANNEL_SESSIONS');
  if (!ch) return null;
  const msg = await ch.send(livePanel(s, stats));
  db.setLive({ channelId: ch.id, messageId: msg.id });
  return msg;
}

// The live panel exists on its own: the bot posts it in CHANNEL_SESSIONS when it starts (if there is none yet, or it was deleted)
// and keeps it up to date. /session start / end only change what it says. No command needed.
async function ensureLive(client) {
  const s = db.getSession();
  const stats = s?.active ? await erlc.stats().catch(() => null) : null;
  const live = db.getLive();
  if (live) {
    try {
      const ch = await client.channels.fetch(live.channelId);
      const msg = await ch.messages.fetch(live.messageId);
      await msg.edit(ui.edit(livePanel(s, stats)));
      return msg;
    } catch { /* deleted or unreachable: post a fresh one below */ }
  }
  const ch = await getChannel(client, 'CHANNEL_SESSIONS');
  if (!ch) return null;
  const msg = await ch.send(livePanel(s, stats));
  db.setLive({ channelId: ch.id, messageId: msg.id });
  return msg;
}

async function refresh(client) {
  const s = db.getSession();
  if (!s?.active) return;
  const stats = await erlc.stats().catch((e) => { console.error('[erlc]', e.message); return null; });
  await updateLive(client, s, stats);
}

function startPolling(client) {
  const ms = Math.max(30, Number(cfg.env('SESSION_REFRESH_SECONDS', 60))) * 1000;
  setInterval(() => refresh(client).catch(console.error), ms);
}

module.exports = { info, livePanel, announcement, postLive, updateLive, ensureLive, refresh, startPolling };

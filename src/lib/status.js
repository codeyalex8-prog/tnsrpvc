// /status: see (and flip) the maintenance switches without touching .env or restarting.
// Values set here are saved in data/db.json and beat .env until you press "Reset to .env".
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');
const perms = require('./perms');
const session = require('./session');
const erlc = require('./erlc');
const panels = require('../panels');
const alerts = require('./alerts');
const backup = require('./backup');
const selfcheck = require('./selfcheck');

const FLAGS = {
  market: { key: 'MARKET_MAINTENANCE', name: 'Marketplace' },
  sessions: { key: 'SESSION_MAINTENANCE', name: 'Sessions panel' },
};
const info = (k) => cfg.flagInfo(FLAGS[k].key, true);
const where = (f) => (f.overridden ? 'set by /status' : '.env');

function view() {
  const m = info('market'); const s = info('sessions');
  const sess = db.getSession(); const vote = db.getVote(); const health = alerts.services();
  const lines = [
    `**Marketplace:** ${m.value ? 'In Maintenance' : 'Live'} *(${where(m)})*`,
    `**Sessions panel:** ${s.value ? 'In Maintenance' : 'Live'} *(${where(s)})*`,
  ].join('\n');
  const more = [
    `**Session:** ${sess?.active ? `Online since <t:${sess.startedAt}:R>` : 'Offline'}`,
    `**Session vote:** ${vote?.open ? `${vote.voters.length}${vote.target ? ` / ${vote.target}` : ''} votes` : 'None running'}`,
    `**Linked Roblox accounts:** ${Object.keys(db.allLinks()).length}`,
    `**Pending market orders:** ${db.pendingQueue().length}`,
    `**Verified role:** ${cfg.env('VERIFIED_ROLE_ID') ? 'Configured' : 'Not set'}`,
    `**Live player counts (ER:LC key):** ${cfg.env('ERLC_SERVER_KEY') ? 'Configured' : 'Not set'}`,
    `**Roblox API:** ${health['Roblox API']?.down ? `Down since <t:${Math.floor(health['Roblox API'].since / 1000)}:R>` : 'Up'}`,
    `**ER:LC API:** ${!cfg.env('ERLC_SERVER_KEY') ? 'Not used' : health['ER:LC API']?.down ? `Down since <t:${Math.floor(health['ER:LC API'].since / 1000)}:R>` : 'Up'}`,
    `**Alert channel:** ${cfg.env('CHANNEL_ALERTS') ? `<#${cfg.env('CHANNEL_ALERTS')}>` : 'Not set (CHANNEL_ALERTS)'}`,
    `**Last backup:** ${backup.lastBackup() ? `<t:${Math.floor(backup.lastBackup() / 1000)}:R>` : 'None yet'}`,
  ].join('\n');
  const anyOverride = m.overridden || s.overridden;
  const c = ui.card()
    .text(`## ${E.str('maintenance')} Bot Status`).sep()
    .text(lines).sep().text(more).sep()
    .buttons(
      ui.button({ id: 'status:toggle:market', label: m.value ? 'Take Market Live' : 'Market to Maintenance', emoji: 'market' }),
      ui.button({ id: 'status:toggle:sessions', label: s.value ? 'Take Sessions Live' : 'Sessions to Maintenance', emoji: 'sessions' }),
    )
    .buttons(
      ui.button({ id: 'status:refresh', label: 'Refresh' }),
      ui.button({ id: 'status:reset', label: 'Reset to .env', disabled: !anyOverride }),
      ui.button({ id: 'status:check', label: 'Run Checks' }),
      ui.button({ id: 'status:test', label: 'Test Alert' }),
    );
  return ui.payload(c, { ephemeral: true });
}

// Re-draw the panels that are already posted so the change shows straight away.
async function refreshPanels(client) {
  const ref = db.getPanel('market');
  if (ref) {
    try {
      const ch = await client.channels.fetch(ref.channelId);
      const msg = await ch.messages.fetch(ref.messageId);
      await msg.edit(ui.edit(panels.market()));
    } catch (e) { console.error('[status] market panel refresh failed:', e.message); }
  }
  const s = db.getSession();
  const stats = s?.active ? await erlc.stats().catch(() => null) : null;
  await session.updateLive(client, s, stats);
}

async function handler(i) {
  if (!perms.has(i.member, 'admin')) return i.reply(ui.notice('No permission', 'You need the admin role.', { emoji: 'cross' }));
  const [, action, arg] = i.customId.split(':');
  if (action === 'check') {
    await i.deferReply({ flags: 64 });
    const problems = await selfcheck.run(i.client).catch((e) => [`The check crashed: ${e.message}`]);
    return i.editReply(ui.edit(ui.notice(problems.length ? `${problems.length} problem(s) found` : 'All checks passed', problems.length ? problems.map((p) => `- ${p}`).join('\n').slice(0, 3500) : 'Channels, roles, permissions and market items all look fine.', { emoji: problems.length ? 'warn' : 'check', ephemeral: false })));
  }
  if (action === 'test') {
    const sent = await alerts.info('Test alert', `Triggered by ${i.user}. If you can read this, alerts are working.`, { key: 'test', force: true });
    return i.reply(ui.notice(sent ? 'Test alert sent' : 'Could not send', sent ? 'Check your alert channel.' : 'Set CHANNEL_ALERTS in .env and make sure I can send messages there.', { emoji: sent ? 'check' : 'cross' }));
  }
  if (action === 'toggle' && FLAGS[arg]) db.setSetting(FLAGS[arg].key, !info(arg).value);
  if (action === 'reset') Object.values(FLAGS).forEach((f) => db.clearSetting(f.key));
  await i.update(ui.edit(view()));
  if (action !== 'refresh') await refreshPanels(i.client);
}

module.exports = { view, handler, refreshPanels };

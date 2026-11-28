// Case log for the security system (jail / release / anti-raid). Uses the same case counter and
// history as /ban /kick /warn, and posts to CHANNEL_MOD_LOGS.
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');
const { getChannel } = require('./channels');

const TITLE = { jail: 'Jailed', unjail: 'Released' };

// info: { action, modId (null = bot / anti-raid), user ({ id, tag }), reason, extra (markdown) }
async function record(client, { action, modId = null, user, reason = 'No reason given', extra = '' }) {
  const id = db.nextCase();
  db.addHistory(user.id, { caseId: id, action, reason, modId: modId || 'system', at: Math.floor(Date.now() / 1000) });
  const ch = await getChannel(client, 'CHANNEL_MOD_LOGS');
  if (ch) {
    const c = ui.card()
      .text(`## ${E.str('mod')} Case #${id} — ${TITLE[action] || action}\n**User:** <@${user.id}> (\`${user.id}\`)\n**Moderator:** ${modId ? `<@${modId}>` : '**Security system (automatic)**'}\n**Reason:** ${reason}${extra ? `\n${extra}` : ''}`.slice(0, 3900))
      .footer();
    await ch.send(ui.payload(c)).catch((e) => console.error('[modlog] post failed:', e.message));
  }
  return { id };
}

// plain one-line staff log
async function line(client, text) {
  const ch = await getChannel(client, 'CHANNEL_SECURITY_LOGS', 'CHANNEL_MOD_LOGS');
  if (!ch) return;
  await ch.send(ui.payload(ui.card().text(`${E.str('mod')} ${text}`.slice(0, 3900)).footer())).catch(() => {});
}

module.exports = { record, line };

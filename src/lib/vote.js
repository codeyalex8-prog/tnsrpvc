// Session vote: /session vote posts a panel with a Vote button (click again to remove your vote) and a live count.
// Starting a session (/session start) closes the vote automatically.
const cfg = require('../config');
const db = require('./db');
const ui = require('./ui');
const E = require('./emojis');
const ping = require('./ping');
const { getChannel } = require('./channels');

const STATUS_TEXT = {
  started: 'Session started — voting is closed.',
  cancelled: 'This vote was cancelled.',
  closed: 'Voting is closed.',
};

function card(v) {
  const n = v.voters.length;
  const count = v.target ? `${n} / ${v.target} Votes` : `${n} Vote${n === 1 ? '' : 's'}`;
  const foot = v.open
    ? `-# Vote started by <@${v.startedBy}> · <t:${v.startedAt}:R>`
    : `-# ${STATUS_TEXT[v.status] || STATUS_TEXT.closed} Final count: ${n}`;
  const c = ui.card().banner('sessions').sep()
    .text(`# ${E.str('sessions')} ${cfg.short} Session Vote\n> Planning a session? Press **Vote** if you will be joining. Staff start a session once enough members have voted, but a vote does not guarantee one — please don't demand it be started. If you vote, you are expected to join when the session begins.`)
    .sep()
    .section(`**Current Votes:**`, ui.button({ id: 'noop:votes', emoji: 'players', label: count, disabled: true }))
    .buttons(ui.button({ id: 'vote:toggle', label: v.open ? 'Vote' : 'Voting Closed', emoji: v.open ? 'check' : 'close', disabled: !v.open }))
    .text(foot)
    .sep().footer();
  return c;
}
const panel = (v) => ui.payload(card(v));

async function post(client, { startedBy, target }) {
  if (db.getVote()?.open) await close(client, 'cancelled');
  const ch = (await getChannel(client, 'CHANNEL_SESSION_VOTE', 'CHANNEL_SESSION_ANNOUNCE')) || (await getChannel(client, 'CHANNEL_SESSIONS'));
  if (!ch) return null;
  const v = { channelId: ch.id, messageId: null, voters: [], open: true, status: null, startedBy, startedAt: Math.floor(Date.now() / 1000), target: target || null };
  const msg = await ch.send(ui.payload(card(v), { top: [ping.parse(cfg.env('SESSION_PING_VOTE'))], mentions: ping.mentions }));
  v.messageId = msg.id;
  db.setVote(v);
  return msg;
}

// Returns the final vote count (0 if there was no open vote).
async function close(client, status = 'closed') {
  const v = db.getVote();
  if (!v?.open) return 0;
  v.open = false; v.status = status; v.closedAt = Math.floor(Date.now() / 1000);
  db.setVote(v);
  try {
    const ch = await client.channels.fetch(v.channelId);
    const msg = await ch.messages.fetch(v.messageId);
    await msg.edit(ui.edit(panel(v)));
  } catch { /* message deleted */ }
  return v.voters.length;
}

async function toggle(i) {
  const v = db.getVote();
  if (!v?.open || i.message.id !== v.messageId) return i.reply(ui.notice('Voting closed', 'This vote is no longer open.', { emoji: 'cross' }));
  const at = v.voters.indexOf(i.user.id);
  const added = at === -1;
  if (added) v.voters.push(i.user.id); else v.voters.splice(at, 1);
  db.setVote(v);
  await i.update(ui.edit(panel(v)));
  return i.followUp(ui.notice(added ? 'Vote Added' : 'Vote Removed', added ? 'Your vote has been counted. Press the button again to remove it.' : 'Your vote has been removed.'));
}

module.exports = { post, close, toggle };

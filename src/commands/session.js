const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const db = require('../lib/db');
const ui = require('../lib/ui');
const perms = require('../lib/perms');
const session = require('../lib/session');
const erlc = require('../lib/erlc');
const vote = require('../lib/vote');
const { getChannel } = require('../lib/channels');

const deny = (i) => i.reply(ui.notice('No permission', 'You do not have the session management role.', { emoji: 'cross' }));
const done = (i, title, body, emoji = 'check') => i.editReply(ui.edit(ui.notice(title, body, { emoji, ephemeral: false })));

async function announce(i, opts) {
  const ch = await getChannel(i.client, 'CHANNEL_SESSION_ANNOUNCE', 'CHANNEL_SESSIONS');
  if (!ch) return null;
  return ch.send(session.announcement(opts));
}

module.exports = [{
  data: new SlashCommandBuilder().setName('session').setDescription('Manage roleplay sessions').setDMPermission(false)
    .addSubcommand((s) => s.setName('vote').setDescription('Post a session vote so staff can see turnout')
      .addIntegerOption((o) => o.setName('target').setDescription('Votes needed before you start (shown as 5 / 10)').setMinValue(1).setMaxValue(500)))
    .addSubcommand((s) => s.setName('start').setDescription('Start a session and ping the community'))
    .addSubcommand((s) => s.setName('end').setDescription('End the current session'))
    .addSubcommand((s) => s.setName('boost').setDescription('Ping for more players'))
    .addSubcommand((s) => s.setName('full').setDescription('Announce the session is full')),

  async execute(i) {
    if (!perms.has(i.member, 'session')) return deny(i);
    const sub = i.options.getSubcommand();
    const s = db.getSession();
    await i.deferReply({ flags: MessageFlags.Ephemeral });

    if (sub === 'vote') {
      if (s?.active) return done(i, 'Session already active', 'A session is running — end it before starting a vote.', 'cross');
      const had = db.getVote()?.open;
      const msg = await vote.post(i.client, { startedBy: i.user.id, target: i.options.getInteger('target') });
      if (!msg) return done(i, 'No channel', 'Set CHANNEL_SESSION_VOTE (or CHANNEL_SESSIONS) in .env first.', 'cross');
      return done(i, 'Vote Posted', `The vote panel is live in ${msg.channel}.${had ? ' The previous vote was cancelled.' : ''}`);
    }

    if (sub === 'start') {
      if (s?.active) return done(i, 'Session already active', 'End the current session first.', 'cross');
      const next = { active: true, startedAt: Math.floor(Date.now() / 1000), startedBy: i.user.id };
      db.setSession(next);
      const voted = await vote.close(i.client, 'started');
      const stats = await erlc.stats().catch(() => null);
      const live = await session.postLive(i.client, next, stats);
      const sent = await announce(i, {
        title: 'Session Start',
        body: 'Server Management have started the session. You are free to join and roleplay! Ensure to adhere to server guidelines while roleplaying. If you voted and refuse to join, you will face moderation against your account.',
        pingKey: 'SESSION_PING_START',
      });
      const warn = [!live && 'CHANNEL_SESSIONS is not set / not reachable (no live panel)', !sent && 'no announcement channel set'].filter(Boolean).join(', ');
      return done(i, 'Session Started', (warn ? `Started, but: ${warn}.` : 'Live panel updated and announcement sent.') + (voted ? ` ${voted} member${voted === 1 ? '' : 's'} had voted.` : ''));
    }

    if (!s?.active) return done(i, 'No active session', 'Start one with `/session start` first.', 'cross');

    if (sub === 'end') {
      const ended = { ...s, active: false, endedAt: Math.floor(Date.now() / 1000) };
      db.setSession(ended);
      await session.updateLive(i.client, ended, null);
      await announce(i, { title: 'Session Ended', body: 'The session has ended. Thank you to everyone who joined and roleplayed — we hope to see you in the next one!', pingKey: 'SESSION_PING_END', join: false });
      return done(i, 'Session Ended', 'Live panel set to offline and announcement sent.');
    }
    if (sub === 'boost') {
      await announce(i, { title: 'Session Boost', body: 'We are looking for more players! Join the session now and help bring the roleplay to life.', pingKey: 'SESSION_PING_BOOST' });
      return done(i, 'Boost Sent', 'Boost announcement posted.');
    }
    if (sub === 'full') {
      await announce(i, { title: 'Session Full', body: 'The session is currently full. Keep an eye out — spots may open up shortly.', pingKey: 'SESSION_PING_FULL', join: false });
      return done(i, 'Posted', 'Session full announcement posted.');
    }
  },
}];

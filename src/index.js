require('./lib/sysinfo');                       // keeps the last errors for the owner panel (must load first)
const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits, ActivityType, PresenceUpdateStatus } = require('discord.js');
const cfg = require('./config');
const ui = require('./lib/ui');
const E = require('./lib/emojis');
const session = require('./lib/session');
const handlers = require('./handlers/misc');
const resync = require('./lib/resync');
const welcome = require('./lib/welcome');
const alerts = require('./lib/alerts');
const backup = require('./lib/backup');
const selfcheck = require('./lib/selfcheck');
const db = require('./lib/db');
const perms = require('./lib/perms');
const SEC = require('./lib/security');
const RAID = require('./lib/antiraid');
const OWN = require('./lib/owner');
const PRES = require('./lib/presence');
const AIM = require('./lib/aimod');

if (!cfg.token || !cfg.clientId || !cfg.guildId) {
  console.error('Missing DISCORD_TOKEN / CLIENT_ID / GUILD_ID in .env');
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildModeration],
});

alerts.init(client);
client.commandMap = null; // filled below (the owner panel uses it to re-register / switch off commands)

// load every command file (each exports an array of { data, execute })
const commands = new Map();
for (const file of fs.readdirSync(path.join(__dirname, 'commands')).filter((f) => f.endsWith('.js'))) {
  for (const cmd of [].concat(require(`./commands/${file}`))) commands.set(cmd.data.name, cmd);
}

client.commandMap = commands;

client.once('clientReady', async () => {
  console.log(`[bot] logged in as ${client.user.tag}`);
  PRES.apply(client);   // saved status / activity (default: Do Not Disturb + the TSRP slogan), changeable from /ownerpanel
  await E.load(client);
  require('./lib/emojiai').auto(client).catch(() => {});   // background: AI puts emojis on the right buttons (replaces deleted ones)
  try {
    await client.application.commands.set([...commands.values()].map((c) => c.data.toJSON()), cfg.guildId);
    console.log(`[bot] registered ${commands.size} commands`);
  } catch (e) { alerts.error('Slash command registration failed', e, { key: 'cmd-reg', cooldown: 0 }); }
  session.ensureLive(client).catch((e) => alerts.warn('Live session panel could not be posted', `${e.message}. Check CHANNEL_SESSIONS and that I can send messages there.`, { key: 'live-ensure' }));   // the panel is always there, no command needed
  session.startPolling(client);
  resync.start(client);
  backup.start(client);
  RAID.warm(client).catch((e) => console.error('anti-raid warm', e));
  setInterval(() => SEC.tick(client).catch((e) => console.error('security tick', e)), 5 * 60 * 1000);
  setInterval(() => AIM.tick(client).catch((e) => console.error('ai security tick', e)), 60 * 1000);   // lifts expired temp bans
  setInterval(() => require('./lib/giveaway').tick(client).catch((e) => console.error('giveaway tick', e)), 20 * 1000);   // ends giveaways when time is up
  setInterval(() => PRES.apply(client), 10 * 60 * 1000);   // keeps {members}/{queue} placeholders fresh
  setInterval(() => OWN.tick(client).catch((e) => console.error('owner panel tick', e)), 60 * 1000);

  // startup report: one message that says the bot is up and lists anything misconfigured
  const problems = await selfcheck.run(client).catch((e) => [`The startup check crashed: ${e.message}`]);
  if (problems.length || cfg.flag('ALERT_STARTUP', true)) {
    const body = `Logged in as **${client.user.tag}** · ${commands.size} commands · ${E.all().length} emojis found.${problems.length ? `\n\n**${problems.length} problem(s) found:**\n${problems.map((p) => `- ${p}`).join('\n')}` : '\nAll startup checks passed.'}`;
    await (problems.length ? alerts.warn : alerts.info)('Bot started', body, { key: 'startup', cooldown: 0 });
  }
});

// Discord connection drops: nothing can be posted while it is down, so report once it is back
let droppedAt = null;
client.on('shardDisconnect', () => { droppedAt = droppedAt || Date.now(); });
client.on('shardResume', () => {
  if (!droppedAt) return;
  const secs = Math.round((Date.now() - droppedAt) / 1000); droppedAt = null;
  if (secs >= 30) alerts.warn('Reconnected to Discord', `The connection to Discord was down for about ${secs}s. Commands and buttons may have failed during that time.`, { key: 'reconnect', cooldown: 300 });
});
client.on('error', (e) => alerts.error('Discord client error', e, { key: 'client-error' }));

async function fail(i, err) {
  alerts.error(`Command failed: ${i.commandName ? `/${i.commandName}` : i.customId}`, err, { key: `cmd:${i.commandName || i.customId}`, body: `**User:** <@${i.user.id}> · **Channel:** ${i.channelId ? `<#${i.channelId}>` : 'DM'}` });
  const p = ui.notice('Something went wrong', 'An unexpected error occurred. Please try again or contact management.', { emoji: 'cross' });
  try { if (i.deferred || i.replied) await i.followUp(p); else await i.reply(p); } catch { /* ignore */ }
}

client.on('guildMemberAdd', (m) => resync.onJoin(m).catch((e) => alerts.error('Rejoin re-sync failed', e, { key: 'resync-join', pingStaff: false })));

client.on('guildMemberAdd', (m) => SEC.onJoin(m).catch(() => {}));   // leaving and rejoining does not free a prisoner

client.on('guildMemberAdd', (m) => welcome.onJoin(m).catch((e) => alerts.warn('Welcome message failed', `Could not post the welcome message (${e.message}). Check CHANNEL_WELCOME and my permissions there.`, { key: 'welcome', cooldown: 1800 })));

// security: new / changed channels are locked for the Prisoner role, and anti-raid watches Discord's audit log
client.on('channelCreate', (ch) => { RAID.snap(ch); SEC.onChannel(ch).catch(() => {}); });
client.on('channelUpdate', (_o, ch) => { RAID.snap(ch); SEC.onChannel(ch).catch(() => {}); });
client.on('guildAuditLogEntryCreate', (entry, guild) => RAID.onAudit(client, entry, guild).catch((e) => console.error('anti-raid', e)));

// AI security: scans messages (local rules first, AI only for suspicious ones), strikes, DMs the owners
client.on('messageCreate', (m) => { AIM.onMessage(client, m).catch((e) => console.error('ai security', e.message)); });

client.on('interactionCreate', async (i) => {
  try {
    // owner panel switches: maintenance mode and disabled commands (owners are never blocked)
    if ((i.isChatInputCommand() || i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) && !perms.isOwner(i.user.id)) {
      if (OWN.isMaint()) return await i.reply(ui.notice('Maintenance', `**${cfg.serverName}** bot is in maintenance mode. Please try again later.`, { emoji: 'maintenance' }));
      if (i.isChatInputCommand() && db.getSetting('disabledCmds')?.[i.commandName]) return await i.reply(ui.notice('Command disabled', 'This command is switched off right now.', { emoji: 'cross' }));
    }
    if (i.isChatInputCommand()) {
      const cmd = commands.get(i.commandName);
      return cmd && await cmd.execute(i);
    }
    if (i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) {
      if (i.customId.startsWith('own_')) return await OWN.handle(i);          // owner panel
      if (i.customId.startsWith('prison_') && await SEC.onButton(i)) return;  // appeal tickets + release
      const handler = handlers[i.customId.split(':')[0]];
      return handler && await handler(i);
    }
  } catch (err) { await fail(i, err); }
});

// Anything that slips through: report it. Rejections keep the bot running; a real crash alerts first, then exits
// (run the bot under pm2 / a host auto-restart so it comes straight back).
process.on('unhandledRejection', (e) => alerts.error('Unhandled promise rejection', e instanceof Error ? e : new Error(String(e)), { key: `unhandled:${e?.message || e}` }));
const flushThenExit = (p, code) => Promise.race([p, new Promise((r) => setTimeout(r, 4000))]).finally(() => process.exit(code));
process.on('uncaughtException', (e) => flushThenExit(alerts.error('Bot crashed (uncaught exception)', e, { key: 'crash', cooldown: 0 }), 1));
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => flushThenExit(alerts.info('Bot shutting down', `Received ${sig}.`, { key: 'shutdown', cooldown: 0, force: true }), 0));
client.login(cfg.token);

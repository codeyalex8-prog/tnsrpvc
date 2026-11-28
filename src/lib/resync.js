// Keeps verified members in sync with Roblox:
//  - guildMemberAdd: a verified member who leaves and rejoins gets their nickname + verified role back
//  - every RESYNC_MINUTES (default 30, 0 = off): if someone changed their Roblox username, their
//    nickname is updated (a callsign like "100 | OldName" becomes "100 | NewName").
// The sweep never re-gives the verified role, so staff can still remove it on purpose.
const cfg = require('../config');
const db = require('./db');
const rb = require('./roblox');
const verify = require('./verify');

async function onJoin(member) {
  if (member.guild.id !== cfg.guildId) return;
  const link = db.getLink(member.id);
  if (link) await verify.apply(member, link.robloxName);
}

async function renameNick(member, oldName, newName) {
  const nick = member.nickname;
  const next = (nick && nick.includes(oldName) ? nick.split(oldName).join(newName) : newName).slice(0, 32);
  if (next !== nick) await member.setNickname(next, 'Roblox username changed').catch(() => {});
}

async function sweep(client) {
  const guild = client.guilds.cache.get(cfg.guildId);
  if (!guild) return;
  const links = Object.entries(db.allLinks());
  if (!links.length) return;
  await guild.members.fetch().catch(() => {});
  let changed = 0;
  for (let n = 0; n < links.length; n += 100) {
    const chunk = links.slice(n, n + 100);
    let users;
    try { users = await rb.getUsersByIds(chunk.map(([, l]) => l.robloxId)); } catch (e) { console.error('[resync]', e.message); continue; }
    const names = new Map(users.map((u) => [String(u.id), u.name]));
    for (const [discordId, link] of chunk) {
      const current = names.get(String(link.robloxId));
      if (!current || current === link.robloxName) continue;
      const old = link.robloxName;
      db.setLink(discordId, { ...link, robloxName: current });
      const member = guild.members.cache.get(discordId);
      if (member) await renameNick(member, old, current);
      changed += 1;
    }
  }
  if (changed) console.log(`[resync] ${changed} Roblox username change(s) synced`);
}

function start(client) {
  const mins = Number(cfg.env('RESYNC_MINUTES', 30));
  if (!mins) return;
  const run = () => sweep(client).catch((e) => console.error('[resync]', e.message));
  setTimeout(run, 15000);
  setInterval(run, Math.max(5, mins) * 60 * 1000);
}

module.exports = { onJoin, sweep, start };

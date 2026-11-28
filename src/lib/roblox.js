// Finds the Roblox account for a Discord member:
// 1) RoVer / Bloxlink (if VERIFY_PROVIDER + key set)  2) nickname format "Callsign | Roblox Username"
const cfg = require('../config');

// Report every call to the alert system so staff hear about Roblox outages (5xx / rate limit / no response).
const health = (ok, detail) => { try { require('./alerts').health('Roblox API', ok, detail); } catch { /* ignore */ } };
const j = async (url, opts = {}) => {
  let r;
  try { r = await fetch(url, { signal: AbortSignal.timeout(8000), ...opts }); } catch (e) { health(false, e.message); throw e; }
  health(r.status < 500 && r.status !== 429, `HTTP ${r.status}`); if (!r.ok) throw new Error(`${r.status}`); return r.json(); };

async function getRobloxInfo(member) {
  let id = require('./db').getLink(member.id)?.robloxId || null; // linked through /link or the verification panel
  if (id) return profile(id);
  const provider = (cfg.env('VERIFY_PROVIDER', 'none') || 'none').toLowerCase();
  try {
    if (provider === 'rover' && cfg.env('ROVER_API_KEY')) {
      const r = await j(`https://registry.rover.link/api/guilds/${member.guild.id}/discord-to-roblox/${member.id}`, { headers: { Authorization: `Bearer ${cfg.env('ROVER_API_KEY')}` } });
      id = r.robloxId || null;
    } else if (provider === 'bloxlink' && cfg.env('BLOXLINK_API_KEY')) {
      const r = await j(`https://api.blox.link/v4/public/guilds/${member.guild.id}/discord-to-roblox/${member.id}`, { headers: { Authorization: cfg.env('BLOXLINK_API_KEY') } });
      id = r.robloxID || null;
    }
  } catch { /* fall through */ }

  if (!id) {
    try {
      const nick = member.displayName || '';
      const name = (nick.includes('|') ? nick.split('|').pop() : nick).trim();
      if (name) {
        const r = await j('https://users.roblox.com/v1/usernames/users', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usernames: [name], excludeBannedUsers: false }),
        });
        id = r.data?.[0]?.id || null;
      }
    } catch { /* ignore */ }
  }
  if (!id) return null;
  return profile(id);
}

async function profile(id) {
  try {
    const u = await j(`https://users.roblox.com/v1/users/${id}`);
    return { id: u.id, name: u.name, displayName: u.displayName, description: u.description || '', banned: !!u.isBanned, created: Math.floor(Date.parse(u.created) / 1000) };
  } catch { return null; }
}

// Username -> { id, name } | null (not found). Throws if Roblox can't be reached.
async function lookupUsername(name) {
  const r = await j('https://users.roblox.com/v1/usernames/users', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usernames: [name], excludeBannedUsers: true }),
  });
  const u = r.data?.[0];
  return u ? { id: u.id, name: u.name } : null;
}

// true / false / 'private' (inventory hidden). type: GamePass | Asset | Bundle | Badge
async function ownsItem(robloxId, type, targetId) {
  let r;
  try { r = await fetch(`https://inventory.roblox.com/v1/users/${robloxId}/items/${type}/${targetId}`, { signal: AbortSignal.timeout(8000) }); } catch (e) { health(false, e.message); throw e; }
  health(r.status < 500 && r.status !== 429, `HTTP ${r.status}`);
  if (r.status === 403) return 'private';
  if (!r.ok) throw new Error(`inventory ${r.status}`);
  const body = await r.json();
  return Array.isArray(body.data) && body.data.length > 0;
}

// Up to 100 ids at once -> [{ id, name, displayName }]
async function getUsersByIds(ids) {
  const r = await j('https://users.roblox.com/v1/users', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userIds: ids.map(Number), excludeBannedUsers: false }),
  });
  return r.data || [];
}

// Everything /whois shows about a Roblox account (every extra is optional - failures just leave it out)
async function getDetails(id) {
  const get = (u) => j(u).catch(() => null);
  const [prof, friends, followers, following, names, thumb] = await Promise.all([
    profile(id),
    get(`https://friends.roblox.com/v1/users/${id}/friends/count`),
    get(`https://friends.roblox.com/v1/users/${id}/followers/count`),
    get(`https://friends.roblox.com/v1/users/${id}/followings/count`),
    get(`https://users.roblox.com/v1/users/${id}/username-history?limit=10&sortOrder=Desc`),
    get(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${id}&size=150x150&format=Png`),
  ]);
  if (!prof) return null;
  return {
    ...prof,
    friends: friends?.count ?? null, followers: followers?.count ?? null, following: following?.count ?? null,
    pastNames: (names?.data || []).map((n) => n.name),
    avatar: thumb?.data?.[0]?.imageUrl || null,
  };
}

module.exports = { getDetails, getUsersByIds, getRobloxInfo, getProfile: profile, lookupUsername, ownsItem };

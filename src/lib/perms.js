const cfg = require('../config');

// Owners = OWNER_IDS in .env (primary owners) + owners added live from /ownerpanel > Owners (saved in data/db.json).
const primaryIds = () => cfg.list('OWNER_IDS');
const extraIds = () => { try { const o = require('./db').getSetting('owners'); return Array.isArray(o) ? o : []; } catch { return []; } };
const ownerIds = () => [...new Set([...primaryIds(), ...extraIds()])];
const isOwner = (userId) => ownerIds().includes(userId);
const isPrimary = (userId) => primaryIds().includes(userId);

// group -> ROLE_<GROUP>_IDS. Admin / management roles also pass the moderation groups below.
const MOD_GROUPS = new Set(['ban', 'kick', 'timeout', 'warn', 'purge', 'jail']);
function has(member, group) {
  if (!member) return false;
  if (isOwner(member.id)) return true;
  const test = (g) => cfg.list(`ROLE_${g.toUpperCase()}_IDS`).some((id) => member.roles.cache.has(id));
  if (test(group)) return true;
  return MOD_GROUPS.has(group) && (test('admin') || test('management'));
}

const isStaff = (m) => has(m, 'staff') || has(m, 'management');
const isManagement = (m) => has(m, 'management');

module.exports = { isOwner, isPrimary, ownerIds, primaryIds, has, isStaff, isManagement };

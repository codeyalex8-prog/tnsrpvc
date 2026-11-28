require('dotenv').config();

const env = (key, fallback = null) => {
  const v = process.env[key];
  return v === undefined || v.trim() === '' ? fallback : v.trim();
};
// flagInfo('X', true) -> { value, overridden }. A value set from /status (saved in data/db.json) beats .env.
const flagInfo = (key, fallback = false) => {
  try {
    const o = require('./lib/db').getSetting(key);
    if (typeof o === 'boolean') return { value: o, overridden: true };
  } catch { /* db not ready */ }
  const v = process.env[key];
  if (v === undefined || v.trim() === '') return { value: fallback, overridden: false };
  return { value: !['false', '0', 'off', 'no'].includes(v.trim().toLowerCase()), overridden: false };
};
const flag = (key, fallback = false) => flagInfo(key, fallback).value;
const list = (key) => (process.env[key] || '').split(',').map((s) => s.trim()).filter(Boolean);

module.exports = {
  env,
  flag,
  flagInfo,
  list,
  token: env('DISCORD_TOKEN'),
  clientId: env('CLIENT_ID'),
  guildId: env('GUILD_ID'),
  serverName: env('SERVER_NAME', 'Tennessee State Roleplay'),
  short: env('SERVER_SHORT', 'TSRP'),
};

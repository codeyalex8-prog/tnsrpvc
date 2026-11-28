const cfg = require('../config');

async function getChannel(client, envKey, fallbackKey) {
  const id = cfg.env(envKey) || (fallbackKey && cfg.env(fallbackKey));
  if (!id) return null;
  try { return await client.channels.fetch(id); } catch { return null; }
}
module.exports = { getChannel };

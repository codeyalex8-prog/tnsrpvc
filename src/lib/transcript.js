// Builds a plain-text transcript. Also reads text out of Components V2 messages (the bot's own panels).
function collectText(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { node.forEach((n) => collectText(n, out)); return out; }
  if (node.type === 10 && typeof node.content === 'string') out.push(node.content);
  if (node.components) collectText(node.components, out);
  if (node.accessory) collectText(node.accessory, out);
  return out;
}

async function fetchAll(channel, limit = 2000) {
  const all = [];
  let before;
  while (all.length < limit) {
    const batch = await channel.messages.fetch({ limit: 100, before });
    if (!batch.size) break;
    all.push(...batch.values());
    before = batch.last().id;
  }
  return all.reverse();
}

const stamp = (d) => new Date(d).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

async function buildTranscript(channel, ticket, meta = {}) {
  const msgs = await fetchAll(channel);
  const lines = [
    `TRANSCRIPT — ${ticket.type} #${ticket.number}`,
    `Channel: #${channel.name} (${channel.id})`,
    `Opened by: ${ticket.openerTag || ticket.openerId} (${ticket.openerId}) at ${stamp(ticket.createdAt)}`,
    `Claimed by: ${ticket.claimedBy || 'nobody'}`,
    `Closed by: ${meta.closedBy || 'unknown'}`,
    `Reason: ${meta.reason || 'none'}`,
    `Messages: ${msgs.length}`,
    '='.repeat(60), '',
  ];
  for (const m of msgs) {
    let body = m.content || '';
    try {
      const v2 = collectText(m.components.map((c) => (c.toJSON ? c.toJSON() : c)));
      if (v2.length) body += (body ? '\n' : '') + v2.join('\n');
    } catch { /* ignore */ }
    lines.push(`[${stamp(m.createdTimestamp)}] ${m.author.tag} (${m.author.id}):`);
    if (body) lines.push(body.split('\n').map((l) => '    ' + l).join('\n'));
    for (const a of m.attachments.values()) lines.push(`    [attachment] ${a.name} — ${a.url}`);
    lines.push('');
  }
  const name = `transcript-${ticket.type}-${ticket.number}.txt`;
  return { name, buffer: Buffer.from(lines.join('\n'), 'utf8') };
}

module.exports = { buildTranscript };

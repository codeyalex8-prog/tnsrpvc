// Puts the emojis in sensible places using the AI:
//  1. every emoji picture is looked at once (Gemini vision) and described in a few words, saved in data/db.json
//  2. a text model matches those descriptions to the panel slots by MEANING (gavel -> ban, shirt -> merch, ...)
//  3. if nothing fits a slot it stays empty: a wrong icon is worse than none
// Runs in the background on startup for anything missing (e.g. an emoji you deleted gets replaced), and from
// /ownerpanel > System > "Place emojis with AI" / "Re-place ALL emojis".
const db = require('./db');
const E = require('./emojis');
const AI = require('./ai');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const labels = () => db.getSetting('emojiLabels') || {};
const plain = (n) => n.replace(/[_\-]+/g, ' ').replace(/(white|wht)/gi, '').replace(/\d+$/, '').trim().toLowerCase();
const generic = (n) => /^extra\d+$/.test(n);
let running = false;

async function describeAll() {
  const L = { ...labels() };
  for (const e of E.all()) {
    if (E.isLogo(e)) continue;
    const have = L[e.id] && !L[e.id].startsWith('?');
    if (have) continue;
    const seen = AI.canSee() ? await AI.describeEmoji(e.id).catch(() => null) : null;
    if (seen) { L[e.id] = generic(e.name) ? seen : `${plain(e.name)} (${seen})`; await sleep(2500); }
    else if (!generic(e.name)) L[e.id] = plain(e.name);
    db.setSetting('emojiLabels', L);
  }
  return L;
}

function parse(text) { try { const m = /\{[\s\S]*\}/.exec(text); return JSON.parse(m ? m[0] : text); } catch { return null; } }

// all = true wipes the saved placement and does everything again
async function place(client, { all = false } = {}) {
  if (running) return { busy: true };
  running = true;
  try {
    const L = await describeAll();
    const live = E.all().filter((e) => !E.isLogo(e) && L[e.id]);
    const map = {};
    if (!all) for (const [k, id] of Object.entries(db.getSetting('emojiMap') || {})) if (E.byId(id)) map[k] = id;   // keep valid ones (deleted emojis drop out here)
    const keys = E.keyList().filter(({ key }) => !E.hasOverride(key) && (all ? true : !map[key] && !E.hasNamed(key)));
    const used = new Set(Object.values(map));
    let placed = 0;
    for (let n = 0; n < keys.length && AI.available(); n += 25) {
      const chunk = keys.slice(n, n + 25);
      const free = live.filter((e) => !used.has(e.id));
      if (!free.length) break;
      const system = 'You match icons to Discord panel buttons/titles for a roleplay server bot. You get EMOJIS (id: what the picture shows) and SLOTS (name: what it is for, with hints). For each slot choose the ONE emoji whose picture best fits the meaning. Use each emoji at most once. If nothing fits well use null: a wrong icon is worse than none (never put e.g. a shirt on a management/staff button or a gift on a ban button). Reply ONLY with a JSON object {"slot": "emojiId" or null}.';
      const user = `EMOJIS:\n${free.map((e) => `${e.id}: ${L[e.id]}`).join('\n')}\n\nSLOTS:\n${chunk.map((k) => `${k.key}: ${k.hint}`).join('\n')}`;
      const r = await AI.ask(system, user, 1500);
      const j = r && parse(r.text);
      if (!j) continue;
      for (const { key } of chunk) {
        const id = String(j[key] || '');
        if (id && free.some((e) => e.id === id) && !used.has(id)) { map[key] = id; used.add(id); placed++; }
      }
    }
    db.setSetting('emojiMap', map);
    const empty = E.keyList().map((k) => k.key).filter((k) => !E.hasOverride(k) && !map[k] && !E.hasNamed(k));
    return { placed, total: Object.keys(map).length, described: Object.keys(L).length, emojis: live.length, empty, aiOk: AI.available() };
  } finally { running = false; }
}

// on startup: only runs when something is missing (new / deleted emojis)
async function auto(client) {
  const missing = E.keyList().some(({ key }) => !E.hasOverride(key) && !E.hasMapped(key) && !E.hasNamed(key));
  const unlabeled = E.all().some((e) => !E.isLogo(e) && !labels()[e.id]);
  if (!(missing || unlabeled) || !AI.hasKey()) return null;
  const r = await place(client).catch((e) => { console.error('[emojiai]', e.message); return null; });
  if (r && !r.busy) console.log(`[emojiai] placed ${r.placed} slot(s), ${r.empty.length} left empty (no fitting emoji)`);
  return r;
}

module.exports = { place, auto };

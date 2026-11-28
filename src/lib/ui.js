// Components V2 helpers. Everything the bot sends goes through here.
const {
  ContainerBuilder, TextDisplayBuilder, SectionBuilder, SeparatorBuilder, SeparatorSpacingSize,
  MediaGalleryBuilder, MediaGalleryItemBuilder, FileBuilder, ThumbnailBuilder, ButtonBuilder, ButtonStyle,
  ActionRowBuilder, MessageFlags,
} = require('discord.js');
const { image } = require('./images');
const E = require('./emojis');

// With text emojis off, headings like "##  Title" / lines starting with a space are tidied up.
const tidy = (md) => String(md).replace(/^(#{1,3}) {2,}/gm, '$1 ').replace(/^ (?=\*\*)/gm, '').replace(/^ (?=<@)/gm, '');

function card({ color } = {}) {
  const c = new ContainerBuilder();
  if (color) c.setAccentColor(color);
  const files = new Map();
  const api = {
    c, files,
    banner(key) {
      const img = image(key);
      if (!img) return api;
      c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(img.url)));
      if (img.file) files.set(key, img.file);
      return api;
    },
    text(md) { c.addTextDisplayComponents(new TextDisplayBuilder().setContent(tidy(md))); return api; },
    sep(large = false) {
      c.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(large ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small));
      return api;
    },
    section(md, button) {
      c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(tidy(md))).setButtonAccessory(button));
      return api;
    },
    sectionThumb(md, url) {
      c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(md)).setThumbnailAccessory(new ThumbnailBuilder().setURL(url)));
      return api;
    },
    buttons(...btns) { c.addActionRowComponents(new ActionRowBuilder().addComponents(...btns)); return api; },
    select(menu) { menu._must = true; c.addActionRowComponents(new ActionRowBuilder().addComponents(menu)); return api; },
    file(name) { c.addFileComponents(new FileBuilder().setURL(`attachment://${name}`)); return api; },
    footer() { return api.banner('footer'); },
  };
  return api;
}

// Picks a white emoji from the button's label / id when the caller did not give one, so every panel looks the same.
const GUESS = [
  [/restart/i, 'restart'], [/shut ?down/i, 'shutdown'], [/re-?register|reload emoji/i, 'refresh'], [/refresh|re-?check|re-?sync/i, 'refresh'],
  [/backup|force save/i, 'backup'], [/maintenance/i, 'maintenance'], [/\bdm\b/i, 'dm'], [/\bsay\b|announce|post update/i, 'say'],
  [/add owner|remove owner|owner list|owners/i, 'owner'], [/top strikes|strike/i, 'strike'], [/test a message|test/i, 'test'],
  [/engine/i, 'engine'], [/\bai\b/i, 'ai'], [/limit/i, 'limit'], [/banned word|\bword\b/i, 'word'],
  [/unlock/i, 'unlock'], [/lock/i, 'lock'], [/unban|release|unjail/i, 'release'], [/untimeout/i, 'check'], [/\bban\b/i, 'ban'],
  [/kick/i, 'kick'], [/timeout/i, 'timeout'], [/purge/i, 'purge'], [/slowmode/i, 'slowmode'], [/\bwarn/i, 'warn'], [/role/i, 'role'],
  [/immune/i, 'immune'], [/jail|prison|prisoner/i, 'jail'], [/history|case/i, 'history'], [/look ?up/i, 'lookup'],
  [/security|protect|raid/i, 'mod'], [/errors/i, 'errors'], [/boost/i, 'boost'], [/vote/i, 'vote'], [/join/i, 'join'],
  [/username/i, 'user'], [/avatar/i, 'profile2'], [/nickname/i, 'nick'], [/about me/i, 'about'], [/activity|do not disturb|online|idle|invisible/i, 'status2'],
  [/remove|disable|delete|clear|reset/i, 'remove'], [/add|enable|create|build|set up|setup/i, 'add'],
  [/list|view|show|detail/i, 'list'], [/cancel/i, 'cross'], [/yes|confirm|done|complete|claim/i, 'check'],
  [/session/i, 'sessions'], [/market|buy|shop|purchase/i, 'market'], [/ticket|assist|support|escalate|request|close/i, 'tickets'],
  [/rules|guideline|regulation|discord|in-game/i, 'rules'], [/roblox|link|verify|account/i, 'verify'], [/status/i, 'online'],
];
const guessEmoji = (label = '', id = '') => { for (const [re, key] of GUESS) if (re.test(label) || re.test(String(id).replace(/[_:]/g, ' '))) return key; return null; };

// Every button is grey (Secondary) on purpose. Pass color: true to keep a real colour
// (only used for the Management ticket button and the green "Status: Online" button).
function button({ id, label, style = ButtonStyle.Secondary, emoji, url, disabled = false, color = false, hint, must = false, plain = false }) {
  const b = new ButtonBuilder();
  if (must) b._must = true;     // never leave this button without an emoji
  if (plain) b._plain = true;   // never give this button an emoji
  if (hint) b._hint = hint;   // extra words used to pick a fitting emoji by name (e.g. the department / link name)
  if (url) b.setStyle(ButtonStyle.Link).setURL(url); else b.setStyle(color ? style : ButtonStyle.Secondary).setCustomId(id);
  if (label) b.setLabel(label);
  let e = null;
  if (emoji) e = E.btn(emoji);
  else if (!plain && emoji !== false && label && !/^(previous|next|end|back|\d+)$/i.test(label)) {
    const key = guessEmoji(label, id);
    e = key ? E.btn(key) : null;   // only a matching emoji is shown; no match = no emoji (never a random one)
  }
  if (e) b.setEmoji(e);
  if (disabled) b.setDisabled(true);
  return b;
}

// ---- every emoji in one message is different: headings / text, buttons and dropdown options together ----
// Walks the message top to bottom and:
//  1. keeps the first use of each emoji; a repeat in text is dropped, a repeat on a button / option is cleared
//  2. every button / option left without one gets the unused emoji whose NAME fits its label (+ hint). Nothing fits = plain, never random.
//     (a button with NO label must keep an emoji or Discord rejects it, so those fall back to any unused one)
// Pager buttons (Previous / Next / End / Back / numbers) stay plain.
const PLAIN = /^(previous|next|end|back|\d+)$/i;
const EMO_RE = /<a?:\w+:(\d+)>/g;
function collect(node, out) {
  if (!node) return;
  if (Array.isArray(node.options)) {   // select menu
    node.options.forEach((o) => out.push({ node: o, label: o.data.label, id: o.data.value, hint: o.data.description || '', must: !!node._must }));
    return;
  }
  const d = node.data || {};
  if (typeof d.content === 'string') { out.push({ node, text: true }); return; }   // text display
  if (d.type === 2) { out.push({ node, label: d.label || '', id: d.custom_id || '', hint: node._hint || '', must: !!node._must, plain: !!node._plain || PLAIN.test(String(d.label || '')) }); return; }   // button
  if (Array.isArray(node.components)) node.components.forEach((n) => collect(n, out));
  if (node.accessory) collect(node.accessory, out);
}
function uniqueEmojis(containers) {
  const items = [];
  containers.forEach((c) => collect(c, items));
  const taken = new Set();
  for (const it of items) {
    if (it.text) { it.node.data.content = tidy(it.node.data.content.replace(EMO_RE, (m, id) => (taken.has(id) ? '' : (taken.add(id), m)))); continue; }
    const em = it.node.data.emoji; if (!em) continue;
    const key = em.id || em.name;
    if (taken.has(key)) { it.dup = true; if (it.label) delete it.node.data.emoji; } else taken.add(key);
  }
  for (const it of items) {
    if (it.text || it.plain) continue;
    if (it.node.data.emoji && !it.dup) continue;
    const want = `${it.label || ''} ${it.hint || ''}`;
    let e = E.matchFree(taken, want, [guessEmoji(it.label || it.hint, it.id)].filter(Boolean));
    if (!e && (!it.label || it.must)) e = E.pickFree(taken, want + it.id);   // label-less buttons must show something; `must` ones are never left plain
    if (!e) continue;
    it.node.setEmoji({ id: e.id, name: e.name, animated: e.animated });
    taken.add(e.id);
  }
}

// cards: one card or an array. top: plain text displays above the container(s) (used for pings).
function payload(cards, { ephemeral = false, top = [], files = [], mentions = null } = {}) {
  const list = [].concat(cards);
  try { uniqueEmojis(list.map((c) => c.c)); } catch (e) { console.error('[emojis] could not de-duplicate:', e.message); }
  const fileMap = new Map();
  for (const c of list) for (const [k, f] of c.files) fileMap.set(k, f);
  const components = [];
  for (const t of top.filter(Boolean)) components.push(new TextDisplayBuilder().setContent(t));
  for (const c of list) components.push(c.c);
  return {
    components,
    files: [...fileMap.values(), ...files],
    flags: MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0),
    allowedMentions: mentions || { parse: [] },
  };
}

// For editReply / message.edit / interaction.update (ephemeral flag cannot be sent on edits)
const edit = (p) => ({ ...p, flags: MessageFlags.IsComponentsV2 });

function notice(title, body, { emoji = 'check', ephemeral = true, color } = {}) {
  const c = card({ color }).text(`## ${E.str(emoji)} ${title}`);
  if (body) c.text(body);
  return payload(c, { ephemeral });
}

module.exports = { card, button, payload, edit, notice, ButtonStyle };

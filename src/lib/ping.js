// "here" | "everyone" | role IDs (comma separated) -> mention string
function parse(value) {
  if (!value) return '';
  return value.split(',').map((s) => s.trim()).filter(Boolean).map((p) => {
    const l = p.toLowerCase().replace('@', '');
    if (l === 'here') return '@here';
    if (l === 'everyone') return '@everyone';
    if (/^\d+$/.test(p)) return `<@&${p}>`;
    return '';
  }).filter(Boolean).join(' ');
}
module.exports = { parse, mentions: { parse: ['roles', 'everyone', 'users'] } };

const fs = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');

const DIR = path.join(__dirname, '..', '..', 'assets');
const EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif'];

// keys: dashboard regulations links departments assistance sessions marketplace footer
// IMG_<KEY> in .env (a URL) wins, otherwise assets/<key>.<ext> is attached.
function image(key) {
  const url = process.env[`IMG_${key.toUpperCase()}`]?.trim();
  if (url) return { url, file: null };
  for (const ext of EXTS) {
    const p = path.join(DIR, `${key}.${ext}`);
    if (fs.existsSync(p)) {
      const name = `${key}.${ext}`;
      return { url: `attachment://${name}`, file: new AttachmentBuilder(p, { name }) };
    }
  }
  return null;
}

module.exports = { image };

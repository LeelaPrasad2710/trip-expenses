import fs from 'node:fs/promises';
import crypto from 'node:crypto';
// Cache the complete local JS/CSS build, including imports of lazy-loaded
// trip detail components. No database responses or user content are cached.
const assets=(await fs.readdir('dist/assets')).filter(x=>/\.(js|css)$/.test(x)).sort().map(x=>'/assets/'+x);
const source=await fs.readFile('public/sw.js','utf8');
const html=await fs.readFile('dist/index.html','utf8');
const hash=crypto.createHash('sha256').update(assets.join('|')).update(source).update(html).digest('hex').slice(0,12);
const sw=source.replace('tripledger-shell-v2','tripledger-shell-'+hash).replace("['/','/manifest.webmanifest','/icon.svg']",JSON.stringify(['/','/manifest.webmanifest','/icon.svg','/icon-192.png','/icon-512.png',...assets]));
await fs.writeFile('dist/sw.js',sw);

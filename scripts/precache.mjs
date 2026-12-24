import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const assets=(await fs.readdir('dist/assets')).filter(x=>/\.(js|css)$/.test(x)).map(x=>'/assets/'+x);
const essential=assets.filter(x=>/\/assets\/(index-[^/]+|react-|icons-|TripDetail-|Analytics-|Settlement-)/.test(x));
const hash=crypto.createHash('sha256').update(assets.join('|')).digest('hex').slice(0,12);
const sw=(await fs.readFile('public/sw.js','utf8')).replace("tripledger-shell-v2","tripledger-shell-"+hash).replace("['/','/manifest.webmanifest','/icon.svg']",JSON.stringify(['/','/manifest.webmanifest','/icon.svg','/icon-192.png','/icon-512.png',...essential]));
await fs.writeFile('dist/sw.js',sw);

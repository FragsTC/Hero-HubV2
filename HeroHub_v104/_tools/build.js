// Writes a minified copy of the app to dist/ (Vercel serves dist/; see vercel.json).
// Every file keeps its path and name, so index.html, the service worker and js/lazy.js need no changes.
// Scripts and stylesheets are only shrunk (whitespace, comments, local names); nothing is bundled or
// transpiled, and top-level names that other files call stay as they are.
// Each minified file gets a .map next to it so browser tools and error reports can show the source lines.
'use strict';
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist');
const SKIP = new Set(['dist', 'node_modules', '_tools', 'package.json', 'package-lock.json', '.vercel', '.git']);

function walk(dir, rel, files) {
  for (const name of fs.readdirSync(dir)) {
    if (!rel && SKIP.has(name)) continue;
    if (name === '.DS_Store') continue;
    const abs = path.join(dir, name), r = rel ? rel + '/' + name : name;
    if (fs.statSync(abs).isDirectory()) walk(abs, r, files); else files.push(r);
  }
  return files;
}

function shrinkable(r) {
  if (/\.min\.(js|css)$/.test(r)) return null;          // already minified (js/vendor)
  if (r === 'service-worker.js') return null;           // small, never cached; keep readable
  if (/^js\/.+\.js$/.test(r)) return 'js';
  if (/^css\/.+\.css$/.test(r)) return 'css';
  return null;
}

async function main() {
  const t0 = Date.now();
  fs.rmSync(OUT, { recursive: true, force: true });
  let before = 0, after = 0, count = 0;
  for (const r of walk(ROOT, '', [])) {
    const src = path.join(ROOT, r), dst = path.join(OUT, r);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const kind = shrinkable(r);
    if (!kind) { fs.copyFileSync(src, dst); continue; }
    const code = fs.readFileSync(src, 'utf8');
    const res = await esbuild.transform(code, {
      loader: kind, minify: true, legalComments: 'none',
      sourcemap: 'external', sourcefile: '/' + r, charset: 'utf8'
    });
    const mapName = path.basename(r) + '.map';
    const tail = kind === 'js' ? '//# sourceMappingURL=' + mapName + '\n' : '/*# sourceMappingURL=' + mapName + ' */\n';
    fs.writeFileSync(dst, res.code + tail);
    fs.writeFileSync(dst + '.map', res.map);
    before += Buffer.byteLength(code); after += Buffer.byteLength(res.code); count++;
  }
  const kb = n => Math.round(n / 1024) + ' KB';
  console.log('Built dist/ in ' + (Date.now() - t0) + ' ms: ' + count + ' scripts and stylesheets, ' + kb(before) + ' -> ' + kb(after));
}

main().catch(e => { console.error(e); process.exit(1); });

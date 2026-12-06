// Publish step (Vercel runs this; see vercel.json): copies the site to dist/ and combines the 93 stylesheet and
// script tags in index.html into ~10 files, so a phone downloads a few files instead of ~100 after each release.
// Nothing is reordered: each run of neighbouring tags of the same kind (blocking CSS, async CSS, deferred scripts)
// becomes one file in the same place, so the cascade and script order are exactly as in the source. The original
// files are still copied, so pages loaded later by js/lazy.js work as before. Source files are never changed.
'use strict';
const fs = require('fs'), path = require('path');
const SRC = path.resolve(__dirname, '..'), OUT = path.join(SRC, 'dist');
fs.rmSync(OUT, { recursive: true, force: true });
for (const e of fs.readdirSync(SRC)) {
  if (e === 'dist' || e === '_tools' || e.startsWith('.')) continue;
  fs.cpSync(path.join(SRC, e), path.join(OUT, e), { recursive: true });
}

let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
const ver = (/window\.HERO_HUB_VERSION = '([^']+)'/.exec(html) || [])[1];
if (!ver) throw new Error('version not found in index.html');
// Leave <noscript> copies alone.
const hidden = [];
html = html.replace(/<noscript>[\s\S]*?<\/noscript>/g, (m) => { hidden.push(m); return '\u0000NS' + (hidden.length - 1) + '\u0000'; });

const TAG = /<link rel="stylesheet" href="(css\/[^"?]+\.css)\?v=[^"]+"( media="print" onload="this\.media='all'")?>|<script src="(js\/[^"?]+\.js)\?v=[^"]+" defer><\/script>/g;
const tags = [];
let m; while ((m = TAG.exec(html))) tags.push({ start: m.index, end: m.index + m[0].length, kind: m[1] ? (m[2] ? 'css-async' : 'css') : 'js', file: m[1] || m[3] });
// Group neighbours: only whitespace/comments, or (for CSS) other CSS of a different kind would break a run.
const runs = [];
for (const t of tags) {
  const last = runs[runs.length - 1], prev = last && last.tags[last.tags.length - 1];
  const gap = prev ? html.slice(prev.end, t.start) : null;
  const quiet = gap != null && /^(\s|<!--[\s\S]*?-->)*$/.test(gap);
  if (last && last.kind === t.kind && quiet) last.tags.push(t); else runs.push({ kind: t.kind, tags: [t] });
}
const bundled = new Set(); let n = { css: 0, js: 0 }, out = html, shift = 0, report = [];
for (const r of runs) {
  if (r.tags.length < 2) continue;
  const css = r.kind !== 'js', name = (css ? 'css/bundle-' : 'js/bundle-') + (++n[css ? 'css' : 'js']) + (css ? '.css' : '.js');
  const parts = r.tags.map((t) => {
    let src = fs.readFileSync(path.join(SRC, t.file), 'utf8');
    if (css) {
      // url(...) and @import paths are relative to the stylesheet; bundles sit in the same css/ folder, so they still resolve.
      if (/@import/.test(src)) throw new Error('@import in ' + t.file);
      if (/@charset/.test(src)) src = src.replace(/@charset[^;]*;/g, '');
      return '/* ' + t.file + ' */\n' + src;
    }
    if (/^\s*(['"])use strict\1/.test(src.replace(/^(\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, ''))) throw new Error('top-level "use strict" in ' + t.file + ' would apply to the whole bundle');
    return '/* ' + t.file + ' */\n' + src + '\n;';
  });
  const body = parts.join('\n');
  if (!css) { try { new (require('vm').Script)(body, { filename: name }); } catch (e) { throw new Error(name + ' does not compile: ' + e.message); } }
  fs.writeFileSync(path.join(OUT, name), body);
  r.tags.forEach((t) => bundled.add(t.file));
  const first = r.tags[0], last = r.tags[r.tags.length - 1];
  const tag = r.kind === 'js' ? '<script src="' + name + '?v=' + ver + '" defer></script>'
    : '<link rel="stylesheet" href="' + name + '?v=' + ver + '"' + (r.kind === 'css-async' ? ' media="print" onload="this.media=\'all\'"' : '') + '>';
  out = out.slice(0, first.start + shift) + tag + out.slice(last.end + shift); shift += tag.length - (last.end - first.start);
  report.push(name + ' <- ' + r.tags.length + ' files (' + Math.round(Buffer.byteLength(body) / 1024) + ' KB)');
}
out = out.replace(/\u0000NS(\d+)\u0000/g, (_, i) => hidden[+i]);
fs.writeFileSync(path.join(OUT, 'index.html'), out);

// Service worker: precache the bundles instead of the files they replace (the originals stay listed only if not bundled).
const swPath = path.join(OUT, 'service-worker.js');
let sw = fs.readFileSync(swPath, 'utf8'), added = false;
sw = sw.replace(/^\s*'\/((?:js|css)\/[^'?]+)\?v=[^']+',?[^\n]*\n/gm, (line, f) => {
  if (!bundled.has(f)) return line;
  if (added) return '';
  added = true;
  const names = []; for (let i = 1; i <= n.css; i++) names.push('css/bundle-' + i + '.css'); for (let i = 1; i <= n.js; i++) names.push('js/bundle-' + i + '.js');
  return names.map((x) => "  '/" + x + '?v=' + ver + "',\n").join('');
});
fs.writeFileSync(swPath, sw);
const left = (out.match(/<link rel="stylesheet"|<script src=/g) || []).length;
console.log('Built ' + ver + ': ' + tags.length + ' tags -> ' + (n.css + n.js) + ' bundles; tags left in index.html (incl. noscript): ' + left + '\n  ' + report.join('\n  '));

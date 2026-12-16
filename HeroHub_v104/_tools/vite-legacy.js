// Vite plugin for the Hero HQ files that are NOT modules yet (everything in js/, css/ and assets/).
//
// Those files must keep running exactly as they always have: plain deferred global scripts, in the order index.html
// lists them, at the same paths (js/lazy.js and the service worker load them by path). See "Step 0 constraint" in
// HOME_AUDIT.md for why. So this plugin:
//   1. tells Vite to leave their <script> and <link> tags in index.html and tv.html alone (the vite-ignore attribute),
//   2. writes a shrunk copy of each file to dist/ under its own name, with a .map beside it. Nothing is bundled or
//      renamed. This is the job _tools/build.js did before Vite.
//   3. adds the React shell's entry (src/main.jsx) to index.html. The source index.html has no tag for it, so the
//      source folder still runs as it is, without a build (the browser tests serve it that way).
// React code in src/ is the only part Vite bundles as modules.
import fs from 'node:fs';
import path from 'node:path';
import { transform } from 'esbuild';

const SKIP = new Set(['dist', 'node_modules', '_tools', 'src', 'package.json', 'package-lock.json', 'vite.config.js',
  '.vercel', '.git', 'index.html', 'tv.html', 'service-worker.js']);
const SHELL_ENTRY = '/src/main.jsx';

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
  if (/^js\/.+\.js$/.test(r)) return 'js';
  if (/^css\/.+\.css$/.test(r)) return 'css';
  return null;
}

// Every tag that points at one of our own files (not a module entry in src/) gets vite-ignore.
function ignoreLegacyTags(html) {
  return html.replace(/<(script|link|img)\b([^>]*?)\s(src|href)="(?!https?:|\/\/|data:|\/src\/)([^"]+)"([^>]*)>/g, (tag, el, before, attr, url, after) => {
    if (/\bvite-ignore\b/.test(tag)) return tag;
    return '<' + el + before + ' ' + attr + '="' + url + '" vite-ignore' + after + '>';
  });
}

export default function heroLegacy({ shell = true } = {}) {
  let root = process.cwd(), isBuild = false;
  return {
    name: 'hero-hq-legacy',
    configResolved(c) { root = c.root; isBuild = c.command === 'build'; },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const out = ignoreLegacyTags(html);
        const isApp = /(^|\/)index\.html$/.test(ctx.filename || ctx.path || '');
        if (!shell || !isApp) return out;
        // In the <head>, ahead of the deferred legacy scripts. The shell's bridges (window.hqShell, window.hqPrefs) are
        // then in place before any legacy script runs; the shell itself mounts later (see src/main.jsx).
        return { html: out, tags: [{ tag: 'script', attrs: { type: 'module', src: SHELL_ENTRY }, injectTo: 'head' }] };
      }
    },
    async generateBundle() {
      if (!isBuild) return;
      let before = 0, after = 0, count = 0;
      for (const r of walk(root, '', [])) {
        const src = path.join(root, r), kind = shrinkable(r);
        if (!kind) { this.emitFile({ type: 'asset', fileName: r, source: fs.readFileSync(src) }); continue; }
        const code = fs.readFileSync(src, 'utf8');
        const res = await transform(code, { loader: kind, minify: true, legalComments: 'none', sourcemap: 'external', sourcefile: '/' + r, charset: 'utf8' });
        const mapName = path.basename(r) + '.map';
        const tail = kind === 'js' ? '//# sourceMappingURL=' + mapName + '\n' : '/*# sourceMappingURL=' + mapName + ' */\n';
        this.emitFile({ type: 'asset', fileName: r, source: res.code + tail });
        this.emitFile({ type: 'asset', fileName: r + '.map', source: res.map });
        before += Buffer.byteLength(code); after += Buffer.byteLength(res.code); count++;
      }
      const kb = n => Math.round(n / 1024) + ' KB';
      this.info('legacy files: ' + count + ' scripts and stylesheets, ' + kb(before) + ' -> ' + kb(after));
    }
  };
}

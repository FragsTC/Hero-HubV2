// Shared helpers for the demo mode browser tests (tests/demo/*-test.js).
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');
const APP = path.join(__dirname, '..', '..', 'HeroHub_v104');
const ERR_RE = /Hero HQ: .* failed|Hero HQ demo: blocked/;

// Serves HeroHub_v104 on 127.0.0.1:port. Resolves { base, stop() } once it answers.
async function startServer(port) {
  const proc = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', APP], { stdio: 'ignore' });
  const base = 'http://127.0.0.1:' + port + '/';
  for (let i = 0; i < 50; i++) {
    const up = await new Promise(r => http.get(base, res => { res.resume(); r(true); }).on('error', () => r(false)));
    if (up) return { base, stop: () => proc.kill() };
    await new Promise(r => setTimeout(r, 100));
  }
  proc.kill();
  throw new Error('server did not start on ' + port);
}

// Opens base + path in a new page (or in `context` when given). Every request URL (all frames) goes into requests;
// page errors and console lines matching ERR_RE go into errors.
async function openDemo(browser, { base, path: p = '/?demo', viewport = { width: 1440, height: 900 }, context = null, wait = 1500 } = {}) {
  const page = context ? await context.newPage() : await browser.newPage({ viewport });
  const requests = [], errors = [];
  page.on('request', r => requests.push(r.url()));
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (ERR_RE.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  await page.goto(base.replace(/\/$/, '') + p);
  if (wait) await page.waitForTimeout(wait);
  return { page, requests, errors, close: () => page.close() };
}

function supabaseHits(requests) { return requests.filter(u => /supabase\.co/i.test(u)); }

module.exports = { startServer, openDemo, supabaseHits, ERR_RE, APP };

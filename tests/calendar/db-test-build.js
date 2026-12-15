// Builds tests/calendar/db-test.run.sql: db-test.sql with the migration's statements run inside its DO block.
// Run: node tests/calendar/db-test-build.js [--empty]   (--empty leaves the migration out, to watch the test fail)
const fs = require('fs');
const path = require('path');
const MIG = path.join(__dirname, '..', '..', 'docs', 'migrations', '20261215190000_calendar_color_names.sql');
const TEST = path.join(__dirname, 'db-test.sql');
const OUT = path.join(__dirname, 'db-test.run.sql');
function statements(sql) {
  const out = []; let cur = '', i = 0, tag = null;
  while (i < sql.length) {
    if (!tag && sql.startsWith('--', i)) { const e = sql.indexOf('\n', i); i = e < 0 ? sql.length : e + 1; cur += '\n'; continue; }
    if (!tag && sql[i] === "'") { const e = sql.indexOf("'", i + 1); cur += sql.slice(i, e + 1); i = e + 1; continue; }
    const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i));
    if (m) { if (!tag) tag = m[0]; else if (m[0] === tag) tag = null; cur += m[0]; i += m[0].length; continue; }
    if (!tag && sql[i] === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; i++; continue; }
    cur += sql[i++];
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const empty = process.argv.includes('--empty');
const stmts = empty ? [] : statements(fs.readFileSync(MIG, 'utf8'));
stmts.forEach(s => { if (s.includes('$mig$')) throw new Error('migration uses $mig$'); });
const body = stmts.map(s => '  execute $mig$' + s + '$mig$;').join('\n');
const test = fs.readFileSync(TEST, 'utf8');
if (!test.includes('-- @@MIGRATION@@')) throw new Error('marker missing');
fs.writeFileSync(OUT, test.replace('  -- @@MIGRATION@@', () => '  -- the migration, applied inside this block (rolled back with it)\n' + body));
console.log('wrote ' + OUT + ' (' + stmts.length + ' migration statements)');

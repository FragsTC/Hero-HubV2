// Builds tests/ontime/db-test.run.sql: db-test.sql with the migration's statements run inside its DO block (each
// as an EXECUTE), so a single execute_sql call applies the migration, tests it and rolls it all back.
// Run: node tests/ontime/db-test-build.js          (step 1: db-test.sql -> db-test.run.sql)
//      node tests/ontime/db-test-build.js step2    (step 2: db-test-step2.sql -> db-test-step2.run.sql, with the step 2
//                                                  migration; step 1 is already live, so only step 2 goes in the block)
const fs = require('fs');
const path = require('path');
//      node tests/ontime/db-test-build.js step3    (step 3: db-test-step3.sql -> db-test-step3.run.sql, step 3 only)
//      node tests/ontime/db-test-build.js step4    (step 4: db-test-step4.sql -> db-test-step4.run.sql, step 4 only)
const STEP = process.argv[2] || 'step1';
const MIGS = { step1: '20261214120000_ontime_step1.sql', step2: '20261215120000_ontime_step2.sql', step3: '20261216120000_ontime_step3.sql', step4: '20261217120000_ontime_step4.sql' };
if (!MIGS[STEP]) throw new Error('unknown step ' + STEP);
const MIG = path.join(__dirname, '..', '..', 'docs', 'migrations', MIGS[STEP]);
const TEST = path.join(__dirname, STEP === 'step1' ? 'db-test.sql' : 'db-test-' + STEP + '.sql');
const OUT = path.join(__dirname, STEP === 'step1' ? 'db-test.run.sql' : 'db-test-' + STEP + '.run.sql');

// Split on top-level semicolons (outside $tag$ bodies, quotes and -- comments).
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
const stmts = statements(fs.readFileSync(MIG, 'utf8'));
stmts.forEach(s => { if (s.includes('$mig$')) throw new Error('migration uses $mig$'); });
const body = stmts.map(s => '  execute $mig$' + s + '$mig$;').join('\n');
const test = fs.readFileSync(TEST, 'utf8');
if (!test.includes('-- @@MIGRATION@@')) throw new Error('marker missing');
fs.writeFileSync(OUT, test.replace('  -- @@MIGRATION@@', () => '  -- the migration, applied inside this block (rolled back with it)\n' + body));
console.log('wrote ' + OUT + ' (' + stmts.length + ' migration statements)');

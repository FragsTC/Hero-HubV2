// Builds tests/workspace/projects-db-test.run.sql: the test with the migration run inside its DO block.
// Run: node tests/workspace/projects-db-build.js, then send the .run.sql file to execute_sql (it always rolls back).
// Splits the migration on ; outside $tag$ bodies, so function bodies stay whole.
const fs = require('fs'), path = require('path');
const MIG = path.join(__dirname, '..', '..', 'docs', 'migrations', '20261215170000_workspace_projects.sql');
const TEST = path.join(__dirname, 'projects-db-test.sql'), OUT = path.join(__dirname, 'projects-db-test.run.sql');
function split(sql){
  sql = sql.split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
  const out = []; let cur = '', tag = null;
  for(let i = 0; i < sql.length; i++){
    const m = sql.slice(i).match(/^\$[A-Za-z_]*\$/);
    if(m){ if(tag === null) tag = m[0]; else if(m[0] === tag) tag = null; cur += m[0]; i += m[0].length - 1; continue; }
    if(sql[i] === ';' && tag === null){ if(cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += sql[i];
  }
  if(cur.trim()) out.push(cur.trim());
  return out;
}
const body = split(fs.readFileSync(MIG, 'utf8')).map((s, n) => '  execute $m' + n + '$' + s + '$m' + n + '$;').join('\n');
fs.writeFileSync(OUT, fs.readFileSync(TEST, 'utf8').replace('  -- @@MIGRATION@@', () => body));
console.log('wrote ' + OUT);

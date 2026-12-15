// Builds tests/workspace/seen-db-test.run.sql: the test with the migration run inside its DO block.
// Run: node tests/workspace/seen-db-build.js, then send the .run.sql file to execute_sql (it always rolls back).
const fs = require('fs'), path = require('path');
const MIG = path.join(__dirname, '..', '..', 'docs', 'migrations', '20261215160000_board_item_seen.sql');
const TEST = path.join(__dirname, 'seen-db-test.sql'), OUT = path.join(__dirname, 'seen-db-test.run.sql');
const body = fs.readFileSync(MIG, 'utf8').split('\n').filter(l => !/^\s*--/.test(l)).join('\n')
  .split(';').map(s => s.trim()).filter(Boolean).map(s => '  execute $mig$' + s + '$mig$;').join('\n');
fs.writeFileSync(OUT, fs.readFileSync(TEST, 'utf8').replace('  -- @@MIGRATION@@', () => body));
console.log('wrote ' + OUT);

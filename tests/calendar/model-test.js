// Node asserts for the calendar model. Run: node tests/calendar/model-test.js
const assert = require('assert');
const M = require('../../HeroHub_v104/js/cal-model.js');
let pass = 0, fail = 0;
function t(name, fn){ try { fn(); pass++; console.log('PASS', name); } catch(e){ fail++; console.log('FAIL', name, '-', e.message); } }

t('untimed event is all day', () => assert.strictEqual(M.evTimes({date:'2026-12-17', title:'Party'}).allDay, true));
t('allDay flag wins over start', () => assert.strictEqual(M.evTimes({start:'09:00', allDay:true}).allDay, true));
t('bad start is all day', () => assert.strictEqual(M.evTimes({start:'nope'}).allDay, true));
t('timed event minutes', () => { const r = M.evTimes({start:'07:30', end:'08:00'}); assert.deepStrictEqual([r.allDay, r.s, r.e], [false, 450, 480]); });
t('missing end is +60', () => assert.strictEqual(M.evTimes({start:'09:00'}).e, 600));
t('end before start is +30', () => assert.strictEqual(M.evTimes({start:'09:00', end:'08:00'}).e, 570));
t('range same half', () => assert.strictEqual(M.range(540, 600), '9 – 10 AM'));
t('range with minutes', () => assert.strictEqual(M.range(510, 555), '8:30 – 9:15 AM'));
t('range across noon', () => assert.strictEqual(M.range(660, 720), '11 AM – 12 PM'));
t('toMin', () => { assert.strictEqual(M.toMin('13:05'), 785); assert.strictEqual(M.toMin(''), null); assert.strictEqual(M.toMin('25:00'), null); });
t('monday of a Sunday', () => assert.strictEqual(M.monday('2026-12-20'), '2026-12-14'));
t('monday of a Monday', () => assert.strictEqual(M.monday('2026-12-14'), '2026-12-14'));
t('weekDays crosses year', () => assert.deepStrictEqual(M.weekDays('2026-12-28'), ['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01']));
t('addDays', () => assert.strictEqual(M.addDays('2026-12-31', 1), '2027-01-01'));
t('weekLabel one month', () => assert.strictEqual(M.weekLabel('2026-12-14'), 'December 2026'));
t('weekLabel across months', () => assert.strictEqual(M.weekLabel('2026-12-28'), 'Dec 2026 – Jan 2027'));
const O = { h0:420, h1:1080, hourPx:72 };
t('layout side by side', () => {
  const r = M.layoutDay([{id:'a', s:780, e:900}, {id:'b', s:840, e:900}], Object.assign({cascade:false}, O));
  assert.strictEqual(r.length, 2); assert.strictEqual(r[0].cols, 2);
  assert.strictEqual(r[0].width, 'calc(50% - 4px)'); assert.strictEqual(r[1].col, 1);
});
t('layout cascade', () => {
  const r = M.layoutDay([{id:'a', s:780, e:900}, {id:'b', s:840, e:900}], Object.assign({cascade:true}, O));
  const b = r.find(x => x.id === 'b'); assert.strictEqual(b.left, '20px');
});
t('layout top/height', () => { const r = M.layoutDay([{id:'a', s:450, e:480}], O)[0]; assert.strictEqual(r.top, 36); assert.strictEqual(r.height, 36); });
t('layout clamps early start', () => { const r = M.layoutDay([{id:'a', s:390, e:450}], O)[0]; assert.strictEqual(r.top, 0); assert.strictEqual(r.clampedStart, true); });
t('layout clamps late event', () => { const r = M.layoutDay([{id:'a', s:1140, e:1200}], O)[0]; assert.ok(r.top + r.height <= 792); assert.ok(r.height >= 18); assert.strictEqual(r.clampedEnd, true); });
t('three-way overlap', () => { const r = M.layoutDay([{id:'a', s:600, e:660}, {id:'b', s:600, e:660}, {id:'c', s:600, e:660}], O); assert.strictEqual(r[0].cols, 3); });
t('two after-hours events do not stack', () => {
  const r = M.layoutDay([{id:'p', s:1140, e:1260}, {id:'d', s:1260, e:1320}], O);
  const a = r.find(x => x.id === 'p'), b = r.find(x => x.id === 'd');
  assert.ok(a.col !== b.col, 'same column');
});
t('after-hours event does not cover last block', () => {
  const r = M.layoutDay([{id:'x', s:1020, e:1080}, {id:'p', s:1140, e:1260}], Object.assign({cascade:false}, O));
  assert.strictEqual(r[0].cols, 2);
});
t('pinned block stays inside grid', () => { const r = M.layoutDay([{id:'a', s:1140, e:1170}], O)[0]; assert.ok(r.top + r.height <= 792, 'ends at ' + (r.top + r.height)); });
t('same-start cascade steps titles down', () => {
  const r = M.layoutDay([{id:'a', s:600, e:660}, {id:'b', s:600, e:660}, {id:'c', s:600, e:660}], Object.assign({cascade:true}, O));
  const tops = ['a','b','c'].map(i => r.find(x => x.id === i)).sort((x, y) => x.col - y.col).map(x => x.top);
  assert.ok(tops[1] - tops[0] >= 18 && tops[2] - tops[1] >= 18, 'tops ' + tops.join(','));
});
t('different-start cascade keeps real top', () => {
  const r = M.layoutDay([{id:'a', s:780, e:900}, {id:'b', s:840, e:900}], Object.assign({cascade:true}, O));
  assert.strictEqual(r.find(x => x.id === 'b').top, 504);
});
t('colorOf type default', () => assert.strictEqual(M.colorOf({type:'training'}, false), '#0B7A65'));
t('colorOf picked dark', () => assert.strictEqual(M.colorOf({type:'event', color:'gold'}, true), '#c08a1a'));
t('colorOf unknown falls to blue', () => assert.strictEqual(M.colorOf({type:'zzz', color:'purple'}, false), '#0074BA'));
t('initials', () => { assert.strictEqual(M.initials('Tim Cook'), 'TC'); assert.strictEqual(M.initials('cher'), 'C'); assert.strictEqual(M.initials(''), '?'); });
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);

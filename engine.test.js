const test = require('node:test'), assert = require('node:assert');
const E = require('./engine.js');
const start = '2026-01-05'; // a Monday
const base = { results: [{ metres: 21097.5, secs: 7500 }], goalMetres: 21097.5, goalDate: '2026-05-03', goalSecs: 0, days: [1, 3, 5, 6], longDay: 6, weeklyKm: 25, longestKm: 12, gentle: false, startDate: start, pacesFrom: start };
const novice = { results: [], level: 0, goalMetres: 5000, goalDate: '2026-03-22', days: [0, 2, 5], longDay: 5, startDate: start, pacesFrom: start };
// mark every run up to a date as done, except where told otherwise
function lived(p, t, isDone = () => true, feel) {
  const x = E.buildPlan(p);
  x.weeks.flatMap(w => w.runs).forEach(r => { if (r.date <= t && isDone(r)) { r.status = 'done'; r.feel = feel && feel(r); } });
  return x;
}
const runs = x => x.weeks.flatMap(w => w.runs);

test('no suggestion when training goes to plan', () => {
  const t = '2026-02-10'; assert.equal(E.review(base, lived(base, t), {}, t), null);
});
test('no suggestion on day one, or after race day', () => {
  assert.equal(E.review(base, E.buildPlan(base), {}, start), null);
  assert.equal(E.review(base, E.buildPlan(base), {}, '2026-05-04'), null);
});
test('a longer break eases back further, and earlier days keep their runs', () => {
  const level = weeksOff => {
    const t = E.addDays('2026-02-16', weeksOff * 7), x = lived(base, '2026-02-15'), s = E.review(base, x, {}, t);
    assert.equal(s.kind, 'missed');
    const y = E.buildPlan(E.accept(base, s));
    assert.deepEqual(runs(y).filter(r => r.id < t).map(r => r.name), runs(x).filter(r => r.id < t).map(r => r.name));
    const at = p => p.weeks.find(w => w.start === E.addDays(E.monday(t), 7)).km;
    assert.ok(at(y) < at(x), `${at(y)} < ${at(x)}`);
    return s.adjust.level.vol;
  };
  const l = [1, 2, 3, 4].map(level); assert.deepEqual(l, [...l].sort((a, b) => b - a)); assert.ok(l[3] < l[0] * 0.7);
});
test('accepting again during the same break does not compound', () => {
  const x = lived(base, '2026-02-15'), a = E.accept(base, E.review(base, x, {}, '2026-02-23'));
  const t = '2026-03-09', direct = E.review(base, x, {}, t), again = E.review(a, lived(a, '2026-02-15'), {}, t);
  assert.ok(Math.abs(again.adjust.level.vol - direct.adjust.level.vol) < 1e-9);
});
test('keeping the plan silences the suggestion', () => {
  const t = '2026-02-23', x = lived(base, '2026-02-15'), s = E.review(base, x, {}, t);
  assert.equal(E.review(E.dismiss(base, s), x, {}, t), null);
});
test('pain removes hard sessions for a week', () => {
  const t = '2026-03-11', s = E.review(base, lived(base, t, () => true, r => r.date === '2026-03-10' && { how: 'ok', pain: true }), {}, t);
  assert.equal(s.kind, 'pain');
  const next = runs(E.buildPlan(E.accept(base, s))).filter(r => r.id >= s.adjust.from && r.id < E.addDays(s.adjust.from, 7));
  assert.ok(next.length && next.every(r => r.type === 'easy' || r.type === 'long'));
});
test('hard feedback slows every pace; the race result stays', () => {
  const t = '2026-02-12', s = E.review(base, lived(base, t, () => true, () => ({ how: 'hard' })), {}, t);
  assert.equal(s.kind, 'slower');
  const q = E.accept(base, s), a = E.paces(base), b = E.paces(q);
  for (const z in a) assert.ok(b[z][0] > a[z][0], z);
  assert.equal(q.results[0].secs, 7500);
});
test('beginner plans build from run/walk to 30 minutes and never skip a step', () => {
  const x = E.buildPlan(novice), long = x.weeks.slice(0, -1).map(w => w.runs.find(r => r.type === 'long').name);
  assert.match(long[0], /^8 × 1 min run/); assert.equal(long.at(-1), '30 minute run'); assert.equal(new Set(long).size, long.length);
  assert.ok(!/NaN|\/km/.test(runs(x).map(r => E.toIntervals(r.steps, x.paces)).join()));
});
test('beginner limits: too soon, too far, and step back when hard', () => {
  assert.throws(() => E.buildPlan({ ...novice, goalDate: '2026-02-08' }), /too soon/);
  assert.throws(() => E.buildPlan({ ...novice, goalMetres: 21097.5 }), /5K and 10K/);
  const t = '2026-01-28', s = E.review(novice, lived(novice, t, () => true, () => ({ how: 'hard' })), {}, t);
  assert.equal(s.kind, 'repeat'); assert.equal(s.adjust.level.at, 2);
});
test('every valid setup builds without bad numbers', () => {
  for (const goalMetres of Object.values(E.DIST)) for (const days of [[0, 1], [0, 2, 4], [0, 1, 2, 3, 4, 5, 6]]) for (let n = 1; n < 260; n += 13)
    for (const p of [{ ...base, goalMetres, days, longDay: days.at(-1), goalDate: E.addDays(start, n) }]) for (const r of runs(E.buildPlan(p))) assert.ok(r.metres > 0 && r.secs > 0);
  E.LEVELS.forEach((l, level) => { for (const g of [5000, 10000]) for (const extra of [0, 3, 40]) for (const r of runs(E.buildPlan({ ...novice, level, goalMetres: g, goalDate: E.addDays(start, l.days[g] + extra) }))) assert.ok(r.metres > 0 && r.secs > 0); });
});

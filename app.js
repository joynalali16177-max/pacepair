'use strict';
const E = Engine, $ = s => document.querySelector(s), STORE = 'running-plan-v1';
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONGDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ZONES = {
  easy: ['Easy and long', 'Chatty. Most of your running.'], race: ['Race pace', ''],
  threshold: ['Tempo', 'Comfortably hard. A few words at a time.'], interval: ['Intervals', 'Hard, in short bursts.'], jog: ['Recovery', 'Slow jog or walk between reps.']
};
const HEIGHT = { jog: 18, easy: 40, race: 68, threshold: 80, interval: 100 };
const TYPES = { easy: 'Easy', long: 'Long', threshold: 'Tempo', interval: 'Speed', race: 'Pace', raceday: 'Race' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const nice = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', o);
const km = m => (m / 1000).toFixed(1).replace(/\.0$/, '') + ' km';
const dur = s => { const m = Math.round(s / 60), h = Math.floor(m / 60); return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m} min`; };
const range = r => `${E.mmss(r[1])}–${E.mmss(r[0])}`;

// ---------- saved data (this browser only) ----------
const fresh = name => ({ name, plan: null, status: {}, moved: {}, actual: {}, feel: {}, key: '' });
let db; try { db = JSON.parse(localStorage.getItem(STORE)); } catch { }
db = db && db.people ? db : { who: 0, people: [fresh('You'), fresh('Partner')] };
db.people = db.people.map(p => ({ ...fresh(p.name), ...p })); // older saves have no feedback yet
let tab = 'today', editing = false, busy = false, starting = null, month = '';
const save = () => localStorage.setItem(STORE, JSON.stringify(db));
const me = () => db.people[db.who];
function plan() {
  const p = me(); if (!p.plan) return null;
  const x = E.buildPlan(p.plan);
  x.runs = [];
  for (const w of x.weeks) {
    w.runs.forEach(r => { r.date = p.moved[r.id] || r.date; r.status = p.status[r.id] === 'todo' ? '' : p.status[r.id] || (p.actual[r.date] ? 'done' : ''); r.actual = p.actual[r.date]; r.feel = p.feel[r.id]; r.week = w; });
    w.runs.sort((a, b) => a.date < b.date ? -1 : 1); x.runs.push(...w.runs);
  }
  return x;
}
function toast(t) { $('#toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').textContent = '', 5000); }

// ---------- pieces ----------
function shape(r, P) {
  const bars = E.flat(r.steps).map((s, i) => {
    const t = s.secs || s.metres / 1000 * (P[s.zone][0] + P[s.zone][1]) / 2;
    return `<i class="z-${s.zone}" style="flex:${Math.round(t)} 1 0;height:${HEIGHT[s.zone]}%;animation-delay:${i * 25}ms"></i>`;
  }).join('');
  return `<div class="shape t-${r.type}${E.flat(r.steps).length === 1 ? ' flat' : ''}" role="img" aria-label="Effort through the run">${bars}</div>`;
}
const EFFORT = { easy: 'Chatty', jog: 'Brisk walk', race: 'Steady' }, FEEL = { easy: 'Easier than expected', ok: 'About right', hard: 'Too hard' };
const howMuch = s => s.metres ? (s.metres < 1000 ? s.metres + ' m' : km(s.metres)) : s.secs % 60 ? E.mmss(s.secs) + ' min' : s.secs / 60 + ' min';
function stepList(r, P) {
  const li = s => `<li class="z-${s.zone}"><b class="amt">${howMuch(s)}</b><span>${s.label}</span><span class="pace">${P.feel ? `<small>${EFFORT[s.zone]}</small>` : `${range(P[s.zone])} <small>/km</small>`}</span></li>`;
  return `<ul class="steps t-${r.type}">${r.steps.map(s => s.reps ? `<li class="set"><p><b>${s.reps}×</b> Repeat ${s.reps} times</p><ul class="steps">${s.steps.map(li).join('')}</ul></li>` : li(s)).join('')}</ul>`;
}
function actualLine(r, P) {
  const a = r.actual, f = r.status === 'done' && r.feel;
  const felt = f && (f.how || f.pain) ? `<p>${[f.how && `It felt: <b>${FEEL[f.how].toLowerCase()}</b>.`, f.pain && 'You said something hurt.'].filter(Boolean).join(' ')}</p>` : '';
  if (!a) return felt;
  const plan = P.feel ? '' : ` The plan was ${km(r.metres)}, averaging about ${E.mmss(r.secs / (r.metres / 1000))}/km.`;
  return `<p>You ran <b>${km(a.metres)}</b> at <b>${E.mmss(a.secs / (a.metres / 1000))}/km</b>${a.hr ? `, average heart rate ${Math.round(a.hr)}` : ''}.${plan}</p>${felt}`;
}
/* The big card for one run: pastel top with the numbers, then the steps. */
function workout(r, P, when) {
  const pace = P.feel || r.type === 'raceday' ? '' : `<p><b>${E.mmss(r.secs / (r.metres / 1000))}</b><span class="small">Average /km</span></p>`;
  return `<article class="workout t-${r.type}"><div class="head"><div class="row between"><span class="tag">${TYPES[r.type]}</span><span class="small">${when}</span></div>
  <h2>${r.name}</h2><div class="figs"><p><b>${km(r.metres)}</b><span class="small">Distance</span></p><p><b>${dur(r.secs)}</b><span class="small">About</span></p>${pace}</div>${shape(r, P)}</div>
  <div class="body stack">${actualLine(r, P)}<p class="soft">${r.why}</p>${stepList(r, P)}${actions(r)}</div></article>`;
}
function actions(r) {
  const b = (act, label, alt) => `<button class="btn${alt ? ' alt' : ''}" data-do="${act}" data-id="${r.id}">${label}</button>`, more = [];
  let main = r.date > today() ? '' : b('done', 'Mark as done');
  if (r.status === 'done') { main = b('rate', r.feel ? 'Edit feedback' : 'How did it feel?'); more.push(b('done', 'Not done', true)); }
  else if (r.type !== 'raceday') more.push(b('move', 'Move', true), b('skip', r.status === 'skip' ? 'Unskip' : 'Skip', true));
  return `<div class="acts">${main}${more.length ? `<div class="pair">${more.join('')}</div>` : ''}</div>`;
}
const band = html => `<div class="band">${html}</div>`;
const shortKm = m => m < 10000 ? (m / 1000).toFixed(1).replace(/\.0$/, '') : Math.round(m / 1000);
/* One Monday-to-Sunday row. inMonth dims days that belong to the next or previous month. */
function weekRow(x, start, inMonth) {
  const t = today();
  return `<div class="cal-row">${DAYS.map((_, i) => {
    const d = E.addDays(start, i), r = x.runs.filter(q => q.date === d), dim = inMonth && d.slice(0, 7) !== inMonth;
    return `<div class="cell${d === t ? ' today' : ''}${dim ? ' dim' : ''}"><span class="num">${+d.slice(8)}</span>${r.map(q => {
      const late = !q.status && d < t, state = q.status === 'done' ? 'done' : q.status === 'skip' ? 'skipped' : late ? 'missed' : '';
      return `<button class="tile t-${q.type} ${state}" data-do="open" data-id="${q.id}" aria-label="${nice(d)}: ${q.name}, ${km(q.metres)}${state ? ', ' + state : ''}"><b>${TYPES[q.type]}</b><span>${shortKm(q.metres)} km</span>${state === 'done' ? '<i aria-hidden="true">✓</i>' : ''}</button>`;
    }).join('')}</div>`;
  }).join('')}</div>`;
}
const calHead = `<div class="cal-row cal-head" aria-hidden="true">${DAYS.map(d => `<span>${d}</span>`).join('')}</div>`;
const calKey = x => `<div class="key small">${Object.keys(TYPES).filter(k => x.runs.some(r => r.type === k)).map(k => `<span><i class="t-${k}"></i>${{ easy: 'Easy run', long: 'Long run', threshold: 'Tempo', interval: 'Speed intervals', race: 'Race pace', raceday: 'Race day' }[k]}</span>`).join('')}</div>`;

// ---------- suggestions ----------
const review = x => E.review(me().plan, x, me().actual, today());
function adviceNote(x) {
  const s = review(x); if (!s) return '';
  const box = (title, body, yes, more = '') => `<div class="note block stack"><p><b>${title}</b> ${body}</p><div class="row"><button class="btn" data-do="accept">${yes}</button>${more}<button class="btn alt" data-do="dismiss">Keep my plan</button></div></div>`;
  let effect = '';
  if (s.adjust) { // say what would change before it does
    const y = E.buildPlan(E.accept(me().plan, s)), t = today(), next = E.addDays(E.monday(t), 7), at = p => p.weeks.find(w => w.start === next);
    const a = at(x), b = at(y), longest = p => Math.max(0, ...p.weeks.flatMap(w => w.runs).filter(r => r.id > t && r.type === 'long').map(r => r.metres));
    if (me().plan.level != null) { const r = b && b.runs.find(q => q.type === 'long'); if (r) effect = ` Next week’s longest run becomes ${r.name.replace(/^\d+ minute run$/, m => 'a ' + m)}.`; }
    else {
      if (a && b && Math.round(a.km) !== Math.round(b.km)) effect += ` Next week goes from ${Math.round(a.km)} to ${Math.round(b.km)} km.`;
      if (longest(x) - longest(y) >= 500) effect += ` Your longest run before race day goes from ${km(longest(x))} to ${km(longest(y))}.`;
    }
  }
  if (s.kind === 'pain') return box('Something hurt on your last run.', `Rest until it settles. This makes the next 7 days easier, then builds back up.${effect} If it’s sharp, swollen or still there in a few days, see a physio or GP.`, 'Make it easier');
  if (s.kind === 'missed') return box(`You’ve missed ${s.missed} of your last ${s.due} runs.`, `Your plan can restart from a safer level instead of picking up where it would have been.${effect} If you did run, fetch your runs or tick them off first.`, 'Ease me back in');
  if (s.kind === 'long') return box('You’ve missed your last two long runs.', `Your plan can shorten the next one and build back up.${effect}`, 'Shorten my long runs');
  if (s.kind === 'repeat') return box('The last few runs felt too hard.', `Repeat an easier step before moving on.${effect}`, 'Take a step back');
  if (s.kind === 'slower') return box(s.why === 'feel' ? 'The last few runs felt too hard.' : 'Your last few faster runs were well off the planned pace.', 'Slightly slower paces should get you more from your training. Heat, hills and tiredness can cause this too.', 'Slow my paces');
  return box('Your faster runs feel easy.', 'Your paces can go up slightly.', 'Quicken my paces');
}
function askFeel(x) { // runs fetched from the watch are never ticked, so ask here
  const t = today(), r = x.runs.filter(q => q.status === 'done' && !q.feel && q.date < t && E.daysBetween(q.date, t) <= 3).pop();
  return r ? `<div class="note block stack"><p><b>How did ${nice(r.date, { weekday: 'long' })}’s run feel?</b> Your answers help adjust the plan.</p><button class="btn alt" data-do="rate" data-id="${r.id}">Add feedback</button></div>` : '';
}

// ---------- progress ----------
function weekTotals(x) { // planned against run, per plan week up to now
  const a = me().actual, t = today();
  return x.weeks.filter(w => w.start <= t).map(w => {
    const end = E.addDays(w.start, 7), dates = Object.keys(a).filter(d => d >= w.start && d < end && d <= t);
    const ticked = w.runs.filter(r => r.status === 'done' && !r.actual);
    return { n: w.n, start: w.start, now: t < end, planned: w.km, ran: (dates.reduce((m, d) => m + (a[d].day || a[d].metres), 0) + ticked.reduce((m, r) => m + r.metres, 0)) / 1000, guess: ticked.length > 0, done: w.runs.filter(r => r.status === 'done').length, runs: w.runs.length };
  });
}
function weekChart(all) {
  const ws = all.slice(-8), top = Math.max(...ws.flatMap(w => [w.planned, w.ran]), 1), unit = [2, 5, 10, 20, 25, 50].find(u => top / u <= 4) || 100, max = Math.ceil(top / unit) * unit;
  const ticks = Array.from({ length: max / unit + 1 }, (_, i) => i * unit), n = v => v.toFixed(1).replace(/\.0$/, '');
  return `<div class="legend small"><span><i class="k-plan"></i>Planned</span><span><i class="k-ran"></i>Run</span></div>
  <div class="chart"><div class="grid" aria-hidden="true">${ticks.map(v => `<span style="bottom:${v / max * 100}%">${v}</span>`).join('')}</div>
  <div class="cols">${ws.map(w => `<button class="col" data-do="week" data-tip="Week ${w.n}: ran ${n(w.ran)} of ${n(w.planned)} km" aria-label="Week ${w.n}: ran ${n(w.ran)} of ${n(w.planned)} kilometres"><i class="k-plan" style="height:${w.planned / max * 100}%"></i><i class="k-ran" style="height:${w.ran / max * 100}%"></i></button>`).join('')}</div></div>
  <div class="xs soft small" aria-hidden="true">${ws.map(w => `<span>${w.now ? 'Now' : w.n}</span>`).join('')}</div>
  <p class="soft small" id="tip" role="status">Kilometres by plan week. Tap a week for its numbers.</p>
  <details><summary class="link">Show as a table</summary><table><tr><th>Week</th><th>Runs</th><th>Planned</th><td><b>Run</b></td></tr>${all.map(w => `<tr><th>${w.n}</th><td>${w.done} of ${w.runs}</td><td>${n(w.planned)} km</td><td>${n(w.ran)} km</td></tr>`).join('')}</table></details>
  ${all.some(w => w.guess) ? '<p class="soft small">Runs you ticked without a distance count as the planned distance.</p>' : ''}`;
}

// ---------- screens ----------
const screens = {
  today() {
    const x = plan(), t = today(), p = me(), P = x.paces;
    const now = x.runs.find(r => r.date === t), next = x.runs.find(r => r.date > t && r.status !== 'skip');
    const wk = x.weeks.find(w => t >= w.start && t < E.addDays(w.start, 7)), left = E.daysBetween(t, p.plan.goalDate);
    const sug = E.suggestion(p.plan, Object.entries(p.actual).filter(([d]) => d > (p.plan.pacesFrom || '')).map(([date, a]) => ({ date, ...a })));
    const r = now || next, advice = adviceNote(x);
    const done = wk ? wk.runs.filter(q => q.status === 'done').length : 0;
    return `${band(`<p>${nice(t)}</p><h1>${left < 0 ? 'Plan complete' : now ? (now.type === 'raceday' ? 'Race day' : 'Today’s run') : 'Rest day'}</h1>
    ${left >= 0 && wk ? `<div class="row between count"><p>Week ${wk.n} of ${x.total}, ${wk.phase.toLowerCase()}</p><p><b>${left}</b> ${left === 1 ? 'day' : 'days'} to race</p></div>${calHead}${weekRow(x, wk.start)}
    <div class="meter" aria-hidden="true"><i style="width:${wk.runs.length ? done / wk.runs.length * 100 : 0}%"></i></div><p class="small">${done} of ${wk.runs.length} runs done this week</p>` : ''}`)}
    ${advice}${!advice && sug ? `<div class="note block stack"><p><b>You may be ready for quicker paces.</b> You ran ${km(sug.metres)} in ${E.hms(sug.secs)} on ${nice(sug.date, { day: 'numeric', month: 'long' })}, faster than your plan expects.</p><button class="btn" data-do="faster" data-date="${sug.date}">Update my paces</button></div>` : ''}${askFeel(x)}
    ${r ? `<section class="block">${workout(r, P, now ? 'Today' : 'Next: ' + nice(r.date, { weekday: 'long', day: 'numeric', month: 'short' }))}</section>` : ''}
    ${left >= 0 ? `<section class="panel stack block"><h2>Your watch</h2><p class="soft">Send the next 7 days to Garmin, or bring in runs you’ve finished.</p><div class="acts"><button class="btn" data-do="send" ${busy ? 'disabled' : ''}>${busy ? 'Working…' : 'Send to Garmin'}</button><button class="btn alt" data-do="sync" ${busy ? 'disabled' : ''}>Fetch my runs</button></div></section>`
      : '<button class="btn block" data-do="edit">Start a new plan</button>'}`;
  },
  plan() {
    const x = plan(), first = x.weeks[0].start.slice(0, 7), last = me().plan.goalDate.slice(0, 7), now = today().slice(0, 7);
    if (!month || month < first || month > last) month = now < first ? first : now > last ? last : now;
    const weeks = []; for (let d = E.monday(month + '-01'); d.slice(0, 7) <= month; d = E.addDays(d, 7)) weeks.push(d);
    return `${band(`<div class="row between"><h1>Your plan</h1><button class="link" data-do="edit">Change plan</button></div><p>${esc(goalName(me().plan.goalMetres))} on ${nice(me().plan.goalDate, { day: 'numeric', month: 'long', year: 'numeric' })}</p>`)}
    <section class="cal block"><div class="row between"><button class="arrow" data-do="month" data-by="-1" aria-label="Previous month" ${month <= first ? 'disabled' : ''}>‹</button><h2 aria-live="polite">${nice(month + '-01', { month: 'long', year: 'numeric' })}</h2><button class="arrow" data-do="month" data-by="1" aria-label="Next month" ${month >= last ? 'disabled' : ''}>›</button></div>
    ${calHead}${weeks.map(d => { const w = x.weeks.find(q => q.start === d); return `${w ? `<p class="wk small"><span>Week ${w.n}, ${w.phase.toLowerCase()}</span><span>${Math.round(w.km)} km</span></p>` : '<p class="wk"></p>'}${weekRow(x, d, month)}`; }).join('')}</section>
    ${calKey(x)}`;
  },
  progress() {
    const x = plan(), P = x.paces, t = today(), all = weekTotals(x), due = x.runs.filter(r => r.date < t || (r.date === t && r.status === 'done')), done = due.filter(r => r.status === 'done');
    const last = x.runs.filter(r => r.status === 'done' && r.date <= t).slice(-10).reverse();
    if (!all.length) return band('<h1>Progress</h1>') + '<p class="block">Your first week hasn’t started yet.</p>';
    return `${band(`<h1>Progress</h1><div class="figs"><p><b>${done.length} of ${due.length}</b><span class="small">Planned runs done</span></p><p><b>${Math.round(all.reduce((n, w) => n + w.ran, 0))} km</b><span class="small">Since the plan began</span></p></div>`)}
    <section class="panel stack block"><h2>Distance by week</h2>${weekChart(all)}</section>
    <section class="block"><h2>Recent runs</h2>${last.length ? `<div class="week">${last.map(r => `<button class="run" data-do="open" data-id="${r.id}"><span class="d t-${r.type}">${DAYS[E.dow(r.date)]}<b>${+r.date.slice(8)}</b></span><span><span class="n">${r.name}</span><br><span class="soft small">${r.actual ? `${km(r.actual.metres)} at ${E.mmss(r.actual.secs / (r.actual.metres / 1000))}/km` : 'Ticked off, no distance'}</span></span><span class="felt small">${r.feel ? [FEEL[r.feel.how], r.feel.pain && 'Something hurt'].filter(Boolean).join('<br>') : ''}</span></button>`).join('')}</div>` : '<p class="soft">Finished runs appear here. Tick one off, or fetch your runs from Today.</p>'}</section>`;
  },
  paces() {
    if (me().plan.level != null) return `${band('<h1>Your effort</h1>')}<section class="panel stack block"><p><b>Run slow enough to chat.</b> If you can’t say a full sentence, slow down or walk.</p><p>There are no target paces in a beginner plan. Finishing each run comfortably matters more than speed.</p></section>
    <section class="block stack"><h2>Have a race result now?</h2><p class="soft">A result unlocks pace-based plans, including half and full marathon. It starts a new plan from today.</p><button class="btn alt" data-do="edit">Change plan</button></section>`;
    const p = me().plan, x = plan(), P = x.paces, s = E.scores(p), rp = E.racePace(p);
    const note = p.goalSecs ? (p.goalSecs >= rp.now ? 'Your current fitness already points to your goal time.' : rp.usingGoal ? 'Your goal is within reach, so race-pace sessions use your goal pace.' : `Your goal needs ${E.mmss(p.goalSecs / (p.goalMetres / 1000))}/km. That’s a big step from today, so race-pace sessions use your current fitness and will quicken as you do.`) : '';
    return `${band('<h1>Your paces</h1>')}<section class="panel block"><table>${['easy', 'race', 'threshold', 'interval', 'jog'].map(z => `<tr class="z-${z}"><th class="swatch">${ZONES[z][0]}<br><span class="soft small" style="font-weight:400">${ZONES[z][1] || esc(goalName(p.goalMetres))}</span></th><td class="pace">${range(P[z])} <small>/km</small></td></tr>`).join('')}</table></section>
    ${note ? `<p class="block">${note}</p>` : ''}
    <section class="block stack"><h2>What you could race today</h2><div class="panel"><table>${Object.entries(E.DIST).map(([n, m]) => { const v = E.predict(m > 12000 ? s.endurance : s.speed, m); return `<tr><th>${n}</th><td class="pace">${E.hms(v)}</td></tr>`; }).join('')}</table></div>
    <p class="soft small">Estimates from ${p.results.map(r => `${E.hms(r.secs)} for ${km(r.metres)}`).join(' and ')}. Hills, heat and tiredness all change the result.</p>
    ${p.results.some(r => r.shift) ? `<p>Your paces are a little ${p.results.find(r => r.shift).shift < 0 ? 'slower' : 'quicker'} than your race results suggest, based on your recent runs.</p><button class="link" data-do="unshift">Go back to my race-result paces</button>` : ''}
    <button class="btn alt" data-do="edit">Update race results</button></section>`;
  },
  settings() {
    const p = me();
    return `${band('<h1>Settings</h1>')}<section class="panel stack block"><h2>Garmin connection</h2>
    <p>${p.key ? `Intervals.icu is connected for ${esc(p.name)}.` : 'Workouts reach the watch through a free Intervals.icu account.'}</p>
    <form data-form="key" class="stack"><div><label for="key">${p.key ? 'Replace the API key' : 'Intervals.icu API key'}</label><input id="key" type="password" autocomplete="off" spellcheck="false" required></div>
    <p class="soft small">Find it in Intervals.icu, Settings, developer section. It’s saved only in this browser and sent only to Intervals.icu.</p>
    <p class="err" id="keyerr" role="alert"></p><div class="row"><button class="btn">Connect</button>${p.key ? '<button type="button" class="btn alt" data-do="forget">Disconnect</button>' : ''}</div></form>
    <p class="soft small">In Intervals.icu, connect Garmin and turn on “Upload planned workouts” and activity sync. Runs that arrive there only through Strava can’t be fetched.</p></section>
    <section class="panel stack block"><h2>Names</h2><form data-form="names" class="stack"><div class="two"><div><label for="n0">First runner</label><input id="n0" maxlength="20" required value="${esc(db.people[0].name)}"></div><div><label for="n1">Second runner</label><input id="n1" maxlength="20" required value="${esc(db.people[1].name)}"></div></div><button class="btn alt">Save names</button></form></section>
    <section class="panel stack block"><h2>Backup</h2><p class="soft">Your plans live in this browser. Save a copy to move them to another device. API keys aren’t included.</p><div class="row"><button class="btn alt" data-do="export">Save a backup</button><button class="btn alt" data-do="import">Restore a backup</button></div><input type="file" id="file" accept="application/json" hidden></section>`;
  },
  setup() {
    const p = me(), q = p.plan || p.draft || {}, r = q.results && q.results.length ? q.results : [{}], t = today();
    const beginner = starting ?? (q.level != null);
    const opts = (sel, blank, max = 1e6) => `${blank ? '<option value="">None</option>' : ''}${Object.entries(E.DIST).filter(([, m]) => m <= max).map(([n, m]) => `<option value="${m}" ${+sel === m ? 'selected' : ''}>${n}</option>`).join('')}`;
    const days = q.days || [1, 3, 5, 6];
    return `${band(`<h1>${p.plan ? 'Change your plan' : `Set up ${esc(p.name === 'You' ? 'your' : p.name + '’s')} plan`}</h1><p>${beginner ? 'You’ll build up by effort, with no target paces.' : 'Your race results set your paces.'} ${p.plan ? 'Changing your race, days or distances restarts the plan from today and clears its ticks.' : 'You can change any of this later.'}</p>`)}
    <form data-form="setup" novalidate>
    <fieldset class="block"><legend>Where are you starting from?</legend><div class="two pick">${[['', 'I have a race result'], ['1', 'I don’t have one']].map(([v, l]) => `<label><input type="radio" name="start" value="${v}" ${!!v === beginner ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>
    ${beginner ? `<section class="block"><h2>Your running now</h2><div class="f"><label for="lv">Without stopping</label><select id="lv">${E.LEVELS.map((l, i) => `<option value="${i}" ${q.level === i ? 'selected' : ''}>${l.name}</option>`).join('')}</select></div></section>` : `<section class="block"><h2>Recent results</h2>
    <div class="two f"><div><label for="r1d">Longest recent race</label><select id="r1d">${opts(r[0].metres || 21097.5)}</select></div><div><label for="r1t">Time</label><input id="r1t" placeholder="1:55:00" inputmode="text" value="${r[0].secs ? E.hms(r[0].secs) : ''}"></div></div>
    <div class="two f"><div><label for="r2d">A shorter one (optional)</label><select id="r2d">${opts(r[1] && r[1].metres, true)}</select></div><div><label for="r2t">Time</label><input id="r2t" placeholder="52:30" value="${r[1] ? E.hms(r[1].secs) : ''}"></div></div></section>`}
    <section class="block"><h2>Your goal</h2>
    <div class="two f"><div><label for="gd">Race</label><select id="gd">${beginner ? opts(q.goalMetres || 5000, false, 10000) : opts(q.goalMetres || 21097.5)}</select></div><div><label for="gt">Date</label><input id="gt" type="date" min="${E.addDays(t, 1)}" value="${q.goalDate || ''}"></div></div>
    ${beginner ? '<p class="soft small f" id="need"></p>' : `<div class="f"><label for="gs">Goal time (optional)</label><input id="gs" placeholder="1:59:59" value="${q.goalSecs ? E.hms(q.goalSecs) : ''}"></div>`}</section>
    <section class="block"><h2>Your week</h2>
    <fieldset class="f"><legend>Days you can run</legend><div class="days">${DAYS.map((d, i) => `<label><input type="checkbox" name="day" value="${i}" ${days.includes(i) ? 'checked' : ''} aria-label="${LONGDAYS[i]}"><span>${d}</span></label>`).join('')}</div></fieldset>
    <div class="f"><label for="ld">Long run day</label><select id="ld">${LONGDAYS.map((d, i) => `<option value="${i}" ${(q.longDay ?? 5) === i ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
    ${beginner ? '<p class="soft small f">Beginner plans use up to three of these days, with rest between them where possible.</p>' : `<div class="two f"><div><label for="wk">Km per week now</label><input id="wk" type="number" min="5" max="120" inputmode="decimal" value="${q.weeklyKm || ''}"></div><div><label for="lk">Longest recent run, km</label><input id="lk" type="number" min="2" max="45" inputmode="decimal" value="${q.longestKm || ''}"></div></div>
    <label class="check f"><input type="checkbox" id="gentle" ${q.gentle ? 'checked' : ''}><span>Build gently. Good if you’re coming back from an injury.</span></label>`}</section>
    <p class="err block" id="formerr" role="alert"></p><div class="row block"><button class="btn">${p.plan ? 'Save changes' : 'Create my plan'}</button>${p.plan ? '<button type="button" class="btn alt" data-do="cancel">Cancel</button>' : ''}</div></form>`;
  }
};
const goalName = m => (Object.entries(E.DIST).find(([, v]) => v === m) || ['Race'])[0];

const ICONS = { // 24px line icons
  today: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  plan: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 2.8V6M16 2.8V6"/>',
  progress: '<path d="M5 20v-6M12 20V4M19 20v-10"/>',
  paces: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9M9.5 2.8h5M12 2.8V6"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>'
};
function render(focus) {
  const need = !me().plan && tab !== 'settings';
  const name = editing || need ? 'setup' : tab;
  $('#top').innerHTML = db.people.map((p, i) => `<button class="who" data-do="who" data-i="${i}" aria-pressed="${i === db.who}">${esc(p.name)}</button>`).join('');
  $('#tabs').innerHTML = [['today', 'Today'], ['plan', 'Plan'], ['progress', 'Progress'], ['paces', me().plan && me().plan.level != null ? 'Effort' : 'Paces'], ['settings', 'Settings']].map(([k, l]) => `<button data-do="tab" data-tab="${k}" ${k === tab ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>${l}</button>`).join('');
  $('#view').innerHTML = screens[name]();
  if (name === 'setup') showNeed();
  if (focus) { scrollTo(0, 0); $('#view').focus({ preventScroll: true }); }
}

function showNeed() { // how far away a beginner's race needs to be
  if (!$('#need')) return;
  const days = E.LEVELS[+$('#lv').value].days[+$('#gd').value], first = E.addDays(today(), days);
  $('#need').textContent = `Allow at least ${days / 7} weeks: ${nice(first, { day: 'numeric', month: 'long', year: 'numeric' })} or later. No race booked? Pick any date to aim for.`;
}

// ---------- sheets ----------
function sheet(html) { $('#sheet').innerHTML = `<div class="in stack">${html}</div>`; if (!$('#sheet').open) $('#sheet').showModal(); }
const closeSheet = () => $('#sheet').open && $('#sheet').close();
const find = id => { const x = plan(); return [x.runs.find(r => r.id === id), x]; };
function openRun(id) { const [r, x] = find(id); sheet(`<div class="grab"><button class="link" data-do="close">Close</button></div>${workout(r, x.paces, nice(r.date, { weekday: 'long', day: 'numeric', month: 'short' }))}`); }
function moveRun(id) {
  const [r, x] = find(id), t = today(), taken = new Set(x.runs.map(q => q.date));
  const free = Array.from({ length: 7 }, (_, i) => E.addDays(r.week.start, i)).filter(d => d >= t && !taken.has(d) && d < me().plan.goalDate);
  sheet(`<h2>Move ${esc(r.name.toLowerCase())}</h2>${free.length ? `<p class="soft">Pick a free day this week. Try to keep hard runs apart.</p><div class="row">${free.map(d => `<button class="btn alt" data-do="moveto" data-id="${id}" data-date="${d}">${nice(d, { weekday: 'long' })}</button>`).join('')}</div>` : '<p>There are no free days left in this week.</p>'}<button class="link" data-do="close">Close</button>`);
}
function rateRun(id) {
  const [r] = find(id), f = r.feel || {}, a = r.actual, typed = !a || a.manual;
  sheet(`<h2>How did it feel?</h2><p class="soft">${r.name}, ${nice(r.date)}</p><form data-form="feel" data-id="${id}" class="stack" novalidate>
  <fieldset><legend>Effort</legend><div class="pick">${Object.entries(FEEL).map(([k, l]) => `<label><input type="radio" name="how" value="${k}" ${f.how === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>
  <label class="check"><input type="checkbox" id="pain" ${f.pain ? 'checked' : ''}><span>Something hurt</span></label>
  ${typed ? `<div class="two"><div><label for="ad">Distance, km (optional)</label><input id="ad" type="number" step="any" min="0" inputmode="decimal" value="${a ? +(a.metres / 1000).toFixed(2) : ''}"></div><div><label for="at">Time (optional)</label><input id="at" placeholder="32:30" value="${a ? E.hms(a.secs) : ''}"></div></div>` : ''}
  <p class="err" id="feelerr" role="alert"></p><div class="row"><button class="btn">Save</button><button type="button" class="btn alt" data-do="close">Not now</button></div></form>`);
}
function ask(title, body, yes) {
  return new Promise(done => {
    sheet(`<h2>${title}</h2><p>${body}</p><div class="row"><button class="btn" id="yes">${yes}</button><button class="btn alt" id="no">Cancel</button></div>`);
    const end = v => { $('#sheet').onclose = null; closeSheet(); done(v); };
    $('#yes').onclick = () => end(true); $('#no').onclick = () => end(false); $('#sheet').onclose = () => done(false);
  });
}

// ---------- Intervals.icu ----------
async function api(key, method, path, body) {
  let r;
  try {
    r = await fetch('https://intervals.icu/api/v1/athlete/0' + path, { method, credentials: 'omit', headers: { Authorization: 'Basic ' + btoa('API_KEY:' + key), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  } catch { throw new Error('Couldn’t reach Intervals.icu. Check your internet connection.'); }
  if (r.status === 401 || r.status === 403) throw new Error('Intervals.icu didn’t accept the API key. Copy it again and reconnect.');
  if (!r.ok) throw new Error(`Intervals.icu returned an error (${r.status}). Try again in a few minutes.`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
async function work(fn) {
  const p = me();
  if (!p.key) { tab = 'settings'; render(true); toast('Connect Intervals.icu first.'); return; }
  if (busy) return; busy = true; render();
  try { await fn(p); } catch (e) { toast(e.message); } finally { busy = false; save(); render(); }
}
const TAG = 'our-running-plan-';
const send = () => work(async p => {
  const x = plan(), t = today(), end = E.addDays(t, 6);
  const runs = x.runs.filter(r => r.date >= t && r.date <= end && r.type !== 'raceday' && !r.status);
  if (!runs.length) return toast('There are no runs to send in the next 7 days.');
  const a = await api(p.key, 'GET', '');
  if (!a.icu_garmin_training || !a.icu_garmin_upload_workouts) throw new Error('In Intervals.icu Settings, connect Garmin and turn on “Upload planned workouts”. Then try again.');
  const s = (a.sportSettings || []).find(q => (q.types || []).includes('Run'));
  if (!s) throw new Error('Add Run to your sports in Intervals.icu Settings, then try again.');
  const byFeel = !!x.paces.feel, thr = byFeel ? 0 : (x.paces.threshold[0] + x.paces.threshold[1]) / 2, blank = !byFeel && !s.threshold_pace;
  const ok = await ask(`Send ${runs.length} ${runs.length === 1 ? 'run' : 'runs'} to Garmin?`, `${runs.map(r => `${nice(r.date, { weekday: 'long' })}: ${r.name}`).join('<br>')}<br><br>This replaces runs this app sent earlier for these days. Anything else in ${esc(p.name === 'You' ? 'your' : p.name + '’s')} calendar stays.${blank ? ` It also sets your blank Intervals.icu threshold pace to ${E.mmss(thr)}/km, which Garmin needs to show paces.` : ''}`, 'Send');
  if (!ok) return;
  if (blank) await api(p.key, 'PUT', '/sport-settings/' + s.id, { threshold_pace: +(1000 / thr).toFixed(4) });
  // Garmin only picks up new events, so replace rather than edit.
  const old = (await api(p.key, 'GET', `/events?oldest=${t}&newest=${end}`)).filter(e => String(e.external_id || '').startsWith(TAG));
  for (const e of old) await api(p.key, 'DELETE', '/events/' + e.id);
  await api(p.key, 'POST', '/events/bulk', runs.map(r => ({ category: 'WORKOUT', type: 'Run', name: r.name, start_date_local: r.date + 'T00:00:00', target: byFeel ? 'AUTO' : 'PACE', description: E.toIntervals(r.steps, x.paces), external_id: TAG + r.id })));
  const got = (await api(p.key, 'GET', `/events?oldest=${t}&newest=${end}`)).filter(e => String(e.external_id || '').startsWith(TAG));
  if (got.length !== runs.length) throw new Error(`Only ${got.length} of ${runs.length} runs were saved. Try sending again.`);
  toast(`${runs.length} runs sent. Sync your watch in Garmin Connect.`);
});
const sync = () => work(async p => {
  const list = await api(p.key, 'GET', `/activities?oldest=${E.addDays(today(), -42)}&newest=${today()}`);
  const runs = list.filter(a => /Run$/.test(a.type || '') && a.distance > 500 && a.moving_time > 0), best = {}, day = {};
  for (const a of runs) { const d = a.start_date_local.slice(0, 10); day[d] = (day[d] || 0) + a.distance; if (!best[d] || a.distance > best[d].metres) best[d] = { metres: a.distance, secs: a.moving_time, hr: a.average_heartrate || 0 }; }
  for (const d in best) best[d].day = day[d];
  Object.assign(p.actual, best);
  const hidden = list.filter(a => a.source === 'STRAVA' && !a.type).length;
  toast(runs.length ? `Found ${runs.length} ${runs.length === 1 ? 'run' : 'runs'}.` : hidden ? 'Your runs arrive through Strava, which blocks sharing. Turn on Garmin activity sync in Intervals.icu.' : 'No runs found in the last 6 weeks.');
});

// ---------- events ----------
const acts = {
  who: b => { month = ''; db.who = +b.dataset.i; editing = false; starting = null; save(); render(true); },
  tab: b => { month = ''; tab = b.dataset.tab; editing = false; starting = null; render(true); },
  open: b => openRun(b.dataset.id), close: closeSheet, move: b => moveRun(b.dataset.id),
  moveto: b => { me().moved[b.dataset.id] = b.dataset.date; save(); closeSheet(); render(); toast('Run moved. Send to Garmin again to update your watch.'); },
  done: b => {
    const p = me(), [r] = find(b.dataset.id), undo = r.status === 'done';
    p.status[r.id] = undo ? 'todo' : 'done';
    if (undo) { delete p.feel[r.id]; if (r.actual && r.actual.manual) delete p.actual[r.date]; }
    save(); closeSheet(); render(); if (!undo && r.type !== 'raceday') rateRun(r.id);
  },
  rate: b => rateRun(b.dataset.id),
  accept: () => {
    const p = me(), s = review(plan()); if (!s) return render();
    p.plan = E.accept(p.plan, s); save(); render(true); toast(s.shift ? 'Paces updated. Send to Garmin again to update your watch.' : 'Plan adjusted. Send to Garmin again to update your watch.');
  },
  dismiss: () => { const p = me(), s = review(plan()); if (s) p.plan = E.dismiss(p.plan, s); save(); render(); },
  unshift: () => { const p = me().plan; p.results.forEach(r => delete r.shift); p.pacesFrom = today(); save(); render(true); toast('Paces updated. Send to Garmin again to update your watch.'); },
  month: b => { const [y, m] = month.split('-').map(Number); month = new Date(Date.UTC(y, m - 1 + +b.dataset.by, 1)).toISOString().slice(0, 7); render(); const same = $(`.arrow[data-by="${b.dataset.by}"]:not(:disabled)`) || $('.arrow:not(:disabled)'); if (same) same.focus(); },
  week: b => { $('#tip').textContent = b.dataset.tip; },
  skip: b => { const [r] = find(b.dataset.id); if (r.status === 'skip') delete me().status[r.id]; else me().status[r.id] = 'skip'; save(); closeSheet(); render(); },
  edit: () => { editing = true; render(true); }, cancel: () => { editing = false; starting = null; render(true); },
  send, sync,
  faster: b => {
    const p = me().plan, a = me().actual[b.dataset.date], r = { metres: a.metres, secs: a.secs };
    const other = p.results.filter(q => (q.metres >= 15000) !== (r.metres >= 15000));
    p.results = [...other, r].sort((q, w) => w.metres - q.metres).slice(0, 2); p.pacesFrom = b.dataset.date;
    save(); render(true); toast('Paces updated. Send to Garmin again to update your watch.');
  },
  forget: () => { me().key = ''; save(); render(); toast('Disconnected.'); },
  export: () => {
    const copy = JSON.parse(JSON.stringify(db)); copy.people.forEach(p => p.key = '');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(copy)], { type: 'application/json' })); a.download = `pacepair-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  import: () => $('#file').click()
};
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && acts[b.dataset.do]) acts[b.dataset.do](b); else if (e.target === $('#sheet')) closeSheet(); });
document.addEventListener('mouseover', e => { const b = e.target.closest('.col'); if (b) $('#tip').textContent = b.dataset.tip; });
document.addEventListener('focusin', e => { if (e.target.matches('.col')) $('#tip').textContent = e.target.dataset.tip; });
document.addEventListener('change', async e => {
  if (e.target.name === 'start') { starting = !!e.target.value; render(); $('[name=start]:checked').focus(); return; }
  if (e.target.id === 'lv' || e.target.id === 'gd') return showNeed();
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  try {
    const d = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(d.people) || d.people.length !== 2) throw 0;
    const next = { who: 0, people: d.people.map((p, i) => ({ ...fresh('Runner'), name: String(p.name).slice(0, 20), plan: p.plan || null, status: p.status || {}, moved: p.moved || {}, actual: p.actual || {}, feel: p.feel || {}, key: db.people[i].key })) };
    next.people.forEach(p => p.plan && E.buildPlan(p.plan));
    if (await ask('Restore this backup?', 'It replaces the plans saved in this browser.', 'Restore')) { db = next; save(); render(true); }
  } catch { toast('That file isn’t a backup from this app.'); }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target.dataset.form, v = id => $('#' + id).value.trim();
  if (f === 'names') { [0, 1].forEach(i => db.people[i].name = v('n' + i) || db.people[i].name); save(); render(); toast('Names saved.'); }
  if (f === 'key') {
    const p = me(), key = v('key'), btn = e.target.querySelector('.btn'); btn.disabled = true; $('#keyerr').textContent = '';
    try { await api(key, 'GET', ''); p.key = key; save(); render(); toast('Connected.'); } catch (x) { btn.disabled = false; $('#keyerr').textContent = x.message; }
  }
  if (f === 'feel') {
    const p = me(), [r] = find(e.target.dataset.id), how = (e.target.querySelector('[name=how]:checked') || {}).value || '', pain = $('#pain').checked;
    if ($('#ad') && (v('ad') || v('at'))) {
      const metres = +v('ad') * 1000, secs = E.parseTime(v('at')), pace = secs / (metres / 1000);
      if (!(metres >= 100 && pace > 150 && pace < 1500)) { $('#feelerr').textContent = 'Enter both distance and time, like 5.2 and 32:30, or leave both empty.'; return; }
      p.actual[r.date] = { metres, secs, hr: 0, manual: true };
    } else if (r.actual && r.actual.manual) delete p.actual[r.date];
    if (how || pain) p.feel[r.id] = { how, pain }; else delete p.feel[r.id];
    save(); closeSheet(); render(); toast('Saved.');
  }
  if (f === 'setup') {
    const p = me(), old = p.plan, fail = (id, m) => { $('#formerr').textContent = m; $('#' + id).focus(); };
    const beginner = !!$('#lv');
    const a = beginner ? 0 : E.parseTime(v('r1t')), b = !beginner && v('r2d') ? E.parseTime(v('r2t')) : 0, g = !beginner && v('gs') ? E.parseTime(v('gs')) : 0;
    const okPace = (s, m) => s / (m / 1000) > 150 && s / (m / 1000) < 720, hint = 'Use hours:minutes:seconds, like 1:55:00, or minutes:seconds, like 52:30.';
    if (!beginner) {
    if (!okPace(a, +v('r1d'))) return fail('r1t', 'Check your longest race time. ' + hint);
    if (v('r2d') && !okPace(b, +v('r2d'))) return fail('r2t', 'Check your shorter race time. ' + hint);
    if (v('r2d') && +v('r2d') >= +v('r1d')) return fail('r2d', 'The second race needs to be shorter than the first.');
    }
    if (!v('gt')) return fail('gt', 'Choose your race date.');
    if (!beginner && v('gs') && !okPace(g, +v('gd'))) return fail('gs', 'Check your goal time. ' + hint);
    const days = [...document.querySelectorAll('[name=day]:checked')].map(q => +q.value), wk = beginner ? 0 : +v('wk'), lk = beginner ? 0 : +v('lk');
    if (days.length < 2) return fail('ld', 'Choose at least two running days.');
    if (!days.includes(+v('ld'))) return fail('ld', 'Your long run day needs to be one of your running days.');
    if (!beginner && !(wk >= 5 && wk <= 120)) return fail('wk', 'Enter your weekly distance, between 5 and 120 km.');
    if (!beginner && !(lk >= 2 && lk <= 45)) return fail('lk', 'Enter your longest recent run, between 2 and 45 km.');
    const kept = r => { const was = old && old.results.find(o => o.metres === r.metres && o.secs === r.secs); return was && was.shift ? { ...r, shift: was.shift } : r; };
    const q = { results: beginner ? [] : [{ metres: +v('r1d'), secs: a }, ...(b ? [{ metres: +v('r2d'), secs: b }] : [])].map(kept), goalMetres: +v('gd'), goalDate: v('gt'), goalSecs: g, days, longDay: +v('ld'), weeklyKm: wk, longestKm: lk, gentle: !beginner && $('#gentle').checked, ...(beginner && { level: +v('lv') }), startDate: today(), pacesFrom: today() };
    // Paces and goal-time edits keep the plan's start and ticks; anything structural starts it from today.
    const same = old && ['goalMetres', 'goalDate', 'longDay', 'weeklyKm', 'longestKm', 'gentle', 'level'].every(k => old[k] === q[k]) && String(old.days) === String(days);
    if (same) { q.startDate = old.startDate; if (old.adjust) q.adjust = old.adjust; if (old.handled) q.handled = old.handled; }
    try { E.buildPlan(q); } catch (x) { return fail('gt', x.message); }
    p.plan = q; if (!same) { p.status = {}; p.moved = {}; p.feel = {}; }
    save(); editing = false; starting = null; tab = old ? tab : 'plan'; render(true); if (old) toast('Plan updated. Send to Garmin again to update your watch.');
  }
});
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });

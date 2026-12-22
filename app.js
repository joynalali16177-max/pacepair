'use strict';
const E = Engine, $ = s => document.querySelector(s), STORE = 'running-plan-v1';
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONGDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ZONES = {
  easy: ['Easy and long', 'Chatty. Most of your running.'], race: ['Race pace', ''],
  threshold: ['Threshold', 'Comfortably hard. A few words at a time.'], interval: ['Intervals', 'Hard, in short bursts.'], jog: ['Recovery', 'Slow jog or walk between reps.']
};
const HEIGHT = { jog: 18, easy: 40, race: 68, threshold: 80, interval: 100 };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const nice = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', o);
const km = m => (m / 1000).toFixed(1).replace(/\.0$/, '') + ' km';
const dur = s => { const m = Math.round(s / 60), h = Math.floor(m / 60); return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m} min`; };
const range = r => `${E.mmss(r[1])}–${E.mmss(r[0])}`;

// ---------- saved data (this browser only) ----------
const fresh = name => ({ name, plan: null, status: {}, moved: {}, actual: {}, key: '' });
let db; try { db = JSON.parse(localStorage.getItem(STORE)); } catch { }
db = db && db.people ? db : { who: 0, people: [fresh('You'), fresh('Partner')] };
let tab = 'today', editing = false, busy = false;
const save = () => localStorage.setItem(STORE, JSON.stringify(db));
const me = () => db.people[db.who];
function plan() {
  const p = me(); if (!p.plan) return null;
  const x = E.buildPlan(p.plan);
  x.runs = [];
  for (const w of x.weeks) {
    w.runs.forEach(r => { r.date = p.moved[r.id] || r.date; r.status = p.status[r.id] === 'todo' ? '' : p.status[r.id] || (p.actual[r.date] ? 'done' : ''); r.actual = p.actual[r.date]; r.week = w; });
    w.runs.sort((a, b) => a.date < b.date ? -1 : 1); x.runs.push(...w.runs);
  }
  return x;
}
function toast(t) { $('#toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').textContent = '', 5000); }

// ---------- pieces ----------
function shape(r, P, mini) {
  const bars = E.flat(r.steps).map((s, i) => {
    const t = s.secs || s.metres / 1000 * (P[s.zone][0] + P[s.zone][1]) / 2;
    return `<i class="z-${s.zone}" style="flex:${Math.round(t)} 1 0;height:${HEIGHT[s.zone]}%;animation-delay:${i * 25}ms"></i>`;
  }).join('');
  return `<div class="shape${mini ? ' mini' : E.flat(r.steps).length === 1 ? ' flat' : ''}" ${mini ? 'aria-hidden="true"' : 'role="img" aria-label="Effort through the run"'}>${bars}</div>`;
}
const howMuch = s => s.metres ? (s.metres < 1000 ? s.metres + ' m' : km(s.metres)) : s.secs % 60 ? E.mmss(s.secs) + ' min' : s.secs / 60 + ' min';
function stepList(r, P) {
  const li = s => `<li class="z-${s.zone}"><span>${s.label}<br><span class="soft small">${howMuch(s)}</span></span><span class="pace">${range(P[s.zone])} <small>/km</small></span></li>`;
  return `<ul class="steps">${r.steps.map(s => s.reps ? `<li class="set">Repeat ${s.reps} times</li>${s.steps.map(li).join('')}` : li(s)).join('')}</ul>`;
}
function actualLine(r) {
  if (!r.actual) return '';
  const a = r.actual, pace = a.secs / (a.metres / 1000);
  return `<p>You ran <b>${km(a.metres)}</b> at <b>${E.mmss(pace)}/km</b>${a.hr ? `, average heart rate ${a.hr}` : ''}.</p>`;
}
function workout(r, P) {
  return `${shape(r, P)}<div class="figs"><p><b>${km(r.metres)}</b><span class="soft small">Distance</span></p><p><b>${dur(r.secs)}</b><span class="soft small">About</span></p></div>
  <p class="soft">${r.why}</p>${actualLine(r)}${stepList(r, P)}`;
}
const actions = r => `<div class="row"><button class="btn" data-do="done" data-id="${r.id}">${r.status === 'done' ? 'Mark as not done' : 'Mark as done'}</button>
  ${r.type === 'raceday' ? '' : `<button class="btn alt" data-do="move" data-id="${r.id}">Move</button><button class="btn alt" data-do="skip" data-id="${r.id}">${r.status === 'skip' ? 'Unskip' : 'Skip'}</button>`}</div>`;
function runRow(r, P) {
  return `<button class="run ${r.status} ${r.date === today() ? 'today' : ''}" data-do="open" data-id="${r.id}">
  <span class="d">${DAYS[E.dow(r.date)]}<b>${+r.date.slice(8)}</b></span><span><span class="n">${r.name}</span><br><span class="soft small">${km(r.metres)}, about ${dur(r.secs)}${r.status === 'skip' ? ', skipped' : ''}</span></span>${shape(r, P, true)}</button>`;
}

// ---------- screens ----------
const screens = {
  today() {
    const x = plan(), t = today(), p = me(), P = x.paces;
    const now = x.runs.find(r => r.date === t), next = x.runs.find(r => r.date > t && r.status !== 'skip');
    const wk = x.weeks.find(w => t >= w.start && t < E.addDays(w.start, 7)), left = E.daysBetween(t, p.plan.goalDate);
    const sug = E.suggestion(p.plan, Object.entries(p.actual).filter(([d]) => d > (p.plan.pacesFrom || '')).map(([date, a]) => ({ date, ...a })));
    const r = now || next;
    return `<p class="soft">${nice(t)}</p><h1>${left < 0 ? 'Plan complete' : now ? now.name : 'Rest day'}</h1>
    ${sug ? `<div class="note block stack"><p><b>You may be ready for quicker paces.</b> You ran ${km(sug.metres)} in ${E.hms(sug.secs)} on ${nice(sug.date, { day: 'numeric', month: 'long' })}, faster than your plan expects.</p><button class="btn" data-do="faster" data-date="${sug.date}">Update my paces</button></div>` : ''}
    ${r ? `<section class="panel stack block">${now ? '' : `<h2>Next: ${r.name}</h2><p class="soft">${nice(r.date)}</p>`}${workout(r, P)}${now ? actions(r) : ''}</section>` : ''}
    ${left >= 0 ? `<section class="block stack"><h2>${left ? `${left} days to race day` : 'It’s race day'}</h2>
    ${wk ? `<p class="soft">Week ${wk.n} of ${x.total}, ${wk.phase.toLowerCase()}. ${wk.runs.filter(q => q.status === 'done').length} of ${wk.runs.length} runs done.</p>` : ''}
    <div class="row"><button class="btn" data-do="send" ${busy ? 'disabled' : ''}>${busy ? 'Working…' : 'Send next 7 days to Garmin'}</button><button class="btn alt" data-do="sync" ${busy ? 'disabled' : ''}>Fetch my runs</button></div></section>`
      : '<button class="btn block" data-do="edit">Start a new plan</button>'}`;
  },
  plan() {
    const x = plan(), t = today(), cur = E.monday(t), P = x.paces, old = x.weeks.filter(w => w.start < cur), rest = x.weeks.filter(w => w.start >= cur);
    const week = w => `<section class="week"><div class="row between"><div><h3>Week ${w.n}: ${w.phase}</h3><p class="soft small">From ${nice(w.start, { day: 'numeric', month: 'long' })}</p></div><span class="pace">${Math.round(w.km)} <small>km</small></span></div>${w.runs.map(r => runRow(r, P)).join('')}</section>`;
    return `<div class="row between"><h1>Your plan</h1><button class="link" data-do="edit">Change plan</button></div><p class="soft">${esc(goalName(me().plan.goalMetres))} on ${nice(me().plan.goalDate, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
    ${old.length ? `<details class="block"><summary class="link">Earlier weeks</summary>${old.map(week).join('')}</details>` : ''}${rest.map(week).join('')}`;
  },
  paces() {
    const p = me().plan, x = plan(), P = x.paces, s = E.scores(p), rp = E.racePace(p);
    const note = p.goalSecs ? (p.goalSecs >= rp.now ? 'Your current fitness already points to your goal time.' : rp.usingGoal ? 'Your goal is within reach, so race-pace sessions use your goal pace.' : `Your goal needs ${E.mmss(p.goalSecs / (p.goalMetres / 1000))}/km. That’s a big step from today, so race-pace sessions use your current fitness and will quicken as you do.`) : '';
    return `<h1>Your paces</h1><section class="panel block"><table>${['easy', 'race', 'threshold', 'interval', 'jog'].map(z => `<tr><th>${ZONES[z][0]}<br><span class="soft small" style="font-weight:400">${ZONES[z][1] || esc(goalName(p.goalMetres))}</span></th><td class="pace">${range(P[z])} <small>/km</small></td></tr>`).join('')}</table></section>
    ${note ? `<p class="block">${note}</p>` : ''}
    <section class="block stack"><h2>What you could race today</h2><div class="panel"><table>${Object.entries(E.DIST).map(([n, m]) => { const v = E.predict(m > 12000 ? s.endurance : s.speed, m); return `<tr><th>${n}</th><td class="pace">${E.hms(v)}</td></tr>`; }).join('')}</table></div>
    <p class="soft small">Estimates from ${p.results.map(r => `${E.hms(r.secs)} for ${km(r.metres)}`).join(' and ')}. Hills, heat and tiredness all change the result.</p>
    <button class="btn alt" data-do="edit">Update race results</button></section>`;
  },
  settings() {
    const p = me();
    return `<h1>Settings</h1><section class="panel stack block"><h2>Garmin connection</h2>
    <p>${p.key ? `Intervals.icu is connected for ${esc(p.name)}.` : 'Workouts reach the watch through a free Intervals.icu account.'}</p>
    <form data-form="key" class="stack"><div><label for="key">${p.key ? 'Replace the API key' : 'Intervals.icu API key'}</label><input id="key" type="password" autocomplete="off" spellcheck="false" required></div>
    <p class="soft small">Find it in Intervals.icu, Settings, developer section. It’s saved only in this browser and sent only to Intervals.icu.</p>
    <p class="err" id="keyerr" role="alert"></p><div class="row"><button class="btn">Connect</button>${p.key ? '<button type="button" class="btn alt" data-do="forget">Disconnect</button>' : ''}</div></form>
    <p class="soft small">In Intervals.icu, connect Garmin and turn on “Upload planned workouts” and activity sync. Runs that arrive there only through Strava can’t be fetched.</p></section>
    <section class="panel stack block"><h2>Names</h2><form data-form="names" class="stack"><div class="two"><div><label for="n0">First runner</label><input id="n0" maxlength="20" required value="${esc(db.people[0].name)}"></div><div><label for="n1">Second runner</label><input id="n1" maxlength="20" required value="${esc(db.people[1].name)}"></div></div><button class="btn alt">Save names</button></form></section>
    <section class="panel stack block"><h2>Backup</h2><p class="soft">Your plans live in this browser. Save a copy to move them to another device. API keys aren’t included.</p><div class="row"><button class="btn alt" data-do="export">Save a backup</button><button class="btn alt" data-do="import">Restore a backup</button></div><input type="file" id="file" accept="application/json" hidden></section>`;
  },
  setup() {
    const p = me(), q = p.plan || p.draft || {}, r = q.results || [{}], t = today();
    const opts = (sel, blank) => `${blank ? '<option value="">None</option>' : ''}${Object.entries(E.DIST).map(([n, m]) => `<option value="${m}" ${+sel === m ? 'selected' : ''}>${n}</option>`).join('')}`;
    const days = q.days || [1, 3, 5, 6];
    return `<h1>${p.plan ? 'Change your plan' : `Set up ${esc(p.name === 'You' ? 'your' : p.name + '’s')} plan`}</h1><p class="soft">Your race results set your paces. ${p.plan ? 'Changing your race, days or distances restarts the plan from today and clears its ticks.' : 'You can change any of this later.'}</p>
    <form data-form="setup" novalidate>
    <section class="block"><h2>Recent results</h2>
    <div class="two f"><div><label for="r1d">Longest recent race</label><select id="r1d">${opts(r[0].metres || 21097.5)}</select></div><div><label for="r1t">Time</label><input id="r1t" placeholder="1:55:00" inputmode="text" value="${r[0].secs ? E.hms(r[0].secs) : ''}"></div></div>
    <div class="two f"><div><label for="r2d">A shorter one (optional)</label><select id="r2d">${opts(r[1] && r[1].metres, true)}</select></div><div><label for="r2t">Time</label><input id="r2t" placeholder="52:30" value="${r[1] ? E.hms(r[1].secs) : ''}"></div></div></section>
    <section class="block"><h2>Your goal</h2>
    <div class="two f"><div><label for="gd">Race</label><select id="gd">${opts(q.goalMetres || 21097.5)}</select></div><div><label for="gt">Date</label><input id="gt" type="date" min="${E.addDays(t, 1)}" value="${q.goalDate || ''}"></div></div>
    <div class="f"><label for="gs">Goal time (optional)</label><input id="gs" placeholder="1:59:59" value="${q.goalSecs ? E.hms(q.goalSecs) : ''}"></div></section>
    <section class="block"><h2>Your week</h2>
    <fieldset class="f"><legend>Days you can run</legend><div class="days">${DAYS.map((d, i) => `<label><input type="checkbox" name="day" value="${i}" ${days.includes(i) ? 'checked' : ''} aria-label="${LONGDAYS[i]}"><span>${d}</span></label>`).join('')}</div></fieldset>
    <div class="f"><label for="ld">Long run day</label><select id="ld">${LONGDAYS.map((d, i) => `<option value="${i}" ${(q.longDay ?? 5) === i ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
    <div class="two f"><div><label for="wk">Km per week now</label><input id="wk" type="number" min="5" max="120" inputmode="decimal" value="${q.weeklyKm || ''}"></div><div><label for="lk">Longest recent run, km</label><input id="lk" type="number" min="2" max="45" inputmode="decimal" value="${q.longestKm || ''}"></div></div>
    <label class="check f"><input type="checkbox" id="gentle" ${q.gentle ? 'checked' : ''}><span>Build gently. Good if you’re coming back from an injury.</span></label></section>
    <p class="err block" id="formerr" role="alert"></p><div class="row block"><button class="btn">${p.plan ? 'Save changes' : 'Create my plan'}</button>${p.plan ? '<button type="button" class="btn alt" data-do="cancel">Cancel</button>' : ''}</div></form>`;
  }
};
const goalName = m => (Object.entries(E.DIST).find(([, v]) => v === m) || ['Race'])[0];

function render(focus) {
  const need = !me().plan && tab !== 'settings';
  const name = editing || need ? 'setup' : tab;
  $('#top').innerHTML = db.people.map((p, i) => `<button class="who" data-do="who" data-i="${i}" aria-pressed="${i === db.who}">${esc(p.name)}</button>`).join('');
  $('#tabs').innerHTML = [['today', 'Today'], ['plan', 'Plan'], ['paces', 'Paces'], ['settings', 'Settings']].map(([k, l]) => `<button data-do="tab" data-tab="${k}" ${k === tab ? 'aria-current="page"' : ''}>${l}</button>`).join('');
  $('#view').innerHTML = screens[name]();
  if (focus) { scrollTo(0, 0); $('#view').focus({ preventScroll: true }); }
}

// ---------- sheets ----------
function sheet(html) { $('#sheet').innerHTML = `<div class="in stack">${html}</div>`; if (!$('#sheet').open) $('#sheet').showModal(); }
const closeSheet = () => $('#sheet').open && $('#sheet').close();
const find = id => { const x = plan(); return [x.runs.find(r => r.id === id), x]; };
function openRun(id) { const [r, x] = find(id); sheet(`<div class="row between"><div><p class="soft">${nice(r.date)}</p><h2>${r.name}</h2></div><button class="link" data-do="close">Close</button></div><div class="panel stack">${workout(r, x.paces)}</div>${actions(r)}`); }
function moveRun(id) {
  const [r, x] = find(id), t = today(), taken = new Set(x.runs.map(q => q.date));
  const free = Array.from({ length: 7 }, (_, i) => E.addDays(r.week.start, i)).filter(d => d >= t && !taken.has(d) && d < me().plan.goalDate);
  sheet(`<h2>Move ${esc(r.name.toLowerCase())}</h2>${free.length ? `<p class="soft">Pick a free day this week. Try to keep hard runs apart.</p><div class="row">${free.map(d => `<button class="btn alt" data-do="moveto" data-id="${id}" data-date="${d}">${nice(d, { weekday: 'long' })}</button>`).join('')}</div>` : '<p>There are no free days left in this week.</p>'}<button class="link" data-do="close">Close</button>`);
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
  const thr = (x.paces.threshold[0] + x.paces.threshold[1]) / 2, blank = !s.threshold_pace;
  const ok = await ask(`Send ${runs.length} ${runs.length === 1 ? 'run' : 'runs'} to Garmin?`, `${runs.map(r => `${nice(r.date, { weekday: 'long' })}: ${r.name}`).join('<br>')}<br><br>This replaces runs this app sent earlier for these days. Anything else in ${esc(p.name === 'You' ? 'your' : p.name + '’s')} calendar stays.${blank ? ` It also sets your blank Intervals.icu threshold pace to ${E.mmss(thr)}/km, which Garmin needs to show paces.` : ''}`, 'Send');
  if (!ok) return;
  if (blank) await api(p.key, 'PUT', '/sport-settings/' + s.id, { threshold_pace: +(1000 / thr).toFixed(4) });
  // Garmin only picks up new events, so replace rather than edit.
  const old = (await api(p.key, 'GET', `/events?oldest=${t}&newest=${end}`)).filter(e => String(e.external_id || '').startsWith(TAG));
  for (const e of old) await api(p.key, 'DELETE', '/events/' + e.id);
  await api(p.key, 'POST', '/events/bulk', runs.map(r => ({ category: 'WORKOUT', type: 'Run', name: r.name, start_date_local: r.date + 'T00:00:00', target: 'PACE', description: E.toIntervals(r.steps, x.paces), external_id: TAG + r.id })));
  const got = (await api(p.key, 'GET', `/events?oldest=${t}&newest=${end}`)).filter(e => String(e.external_id || '').startsWith(TAG));
  if (got.length !== runs.length) throw new Error(`Only ${got.length} of ${runs.length} runs were saved. Try sending again.`);
  toast(`${runs.length} runs sent. Sync your watch in Garmin Connect.`);
});
const sync = () => work(async p => {
  const list = await api(p.key, 'GET', `/activities?oldest=${E.addDays(today(), -42)}&newest=${today()}`);
  const runs = list.filter(a => /Run$/.test(a.type || '') && a.distance > 500 && a.moving_time > 0), best = {};
  for (const a of runs) { const d = a.start_date_local.slice(0, 10); if (!best[d] || a.distance > best[d].metres) best[d] = { metres: a.distance, secs: a.moving_time, hr: a.average_heartrate || 0 }; }
  Object.assign(p.actual, best);
  const hidden = list.filter(a => a.source === 'STRAVA' && !a.type).length;
  toast(runs.length ? `Found ${runs.length} ${runs.length === 1 ? 'run' : 'runs'}.` : hidden ? 'Your runs arrive through Strava, which blocks sharing. Turn on Garmin activity sync in Intervals.icu.' : 'No runs found in the last 6 weeks.');
});

// ---------- events ----------
const acts = {
  who: b => { db.who = +b.dataset.i; editing = false; save(); render(true); },
  tab: b => { tab = b.dataset.tab; editing = false; render(true); },
  open: b => openRun(b.dataset.id), close: closeSheet, move: b => moveRun(b.dataset.id),
  moveto: b => { me().moved[b.dataset.id] = b.dataset.date; save(); closeSheet(); render(); toast('Run moved. Send to Garmin again to update your watch.'); },
  done: b => { const [r] = find(b.dataset.id); me().status[r.id] = r.status === 'done' ? 'todo' : 'done'; save(); closeSheet(); render(); },
  skip: b => { const [r] = find(b.dataset.id); if (r.status === 'skip') delete me().status[r.id]; else me().status[r.id] = 'skip'; save(); closeSheet(); render(); },
  edit: () => { editing = true; render(true); }, cancel: () => { editing = false; render(true); },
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
document.addEventListener('change', async e => {
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  try {
    const d = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(d.people) || d.people.length !== 2) throw 0;
    const next = { who: 0, people: d.people.map((p, i) => ({ ...fresh('Runner'), name: String(p.name).slice(0, 20), plan: p.plan || null, status: p.status || {}, moved: p.moved || {}, actual: p.actual || {}, key: db.people[i].key })) };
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
  if (f === 'setup') {
    const p = me(), old = p.plan, fail = (id, m) => { $('#formerr').textContent = m; $('#' + id).focus(); };
    const a = E.parseTime(v('r1t')), b = v('r2d') ? E.parseTime(v('r2t')) : 0, g = v('gs') ? E.parseTime(v('gs')) : 0;
    const okPace = (s, m) => s / (m / 1000) > 150 && s / (m / 1000) < 720, hint = 'Use hours:minutes:seconds, like 1:55:00, or minutes:seconds, like 52:30.';
    if (!okPace(a, +v('r1d'))) return fail('r1t', 'Check your longest race time. ' + hint);
    if (v('r2d') && !okPace(b, +v('r2d'))) return fail('r2t', 'Check your shorter race time. ' + hint);
    if (v('r2d') && +v('r2d') >= +v('r1d')) return fail('r2d', 'The second race needs to be shorter than the first.');
    if (!v('gt')) return fail('gt', 'Choose your race date.');
    if (v('gs') && !okPace(g, +v('gd'))) return fail('gs', 'Check your goal time. ' + hint);
    const days = [...document.querySelectorAll('[name=day]:checked')].map(q => +q.value), wk = +v('wk'), lk = +v('lk');
    if (days.length < 2) return fail('ld', 'Choose at least two running days.');
    if (!days.includes(+v('ld'))) return fail('ld', 'Your long run day needs to be one of your running days.');
    if (!(wk >= 5 && wk <= 120)) return fail('wk', 'Enter your weekly distance, between 5 and 120 km.');
    if (!(lk >= 2 && lk <= 45)) return fail('lk', 'Enter your longest recent run, between 2 and 45 km.');
    const q = { results: [{ metres: +v('r1d'), secs: a }, ...(b ? [{ metres: +v('r2d'), secs: b }] : [])], goalMetres: +v('gd'), goalDate: v('gt'), goalSecs: g, days, longDay: +v('ld'), weeklyKm: wk, longestKm: lk, gentle: $('#gentle').checked, startDate: today(), pacesFrom: today() };
    // Paces and goal-time edits keep the plan's start and ticks; anything structural starts it from today.
    const same = old && ['goalMetres', 'goalDate', 'longDay', 'weeklyKm', 'longestKm', 'gentle'].every(k => old[k] === q[k]) && String(old.days) === String(days);
    if (same) q.startDate = old.startDate;
    try { E.buildPlan(q); } catch (x) { return fail('gt', x.message); }
    p.plan = q; if (!same) { p.status = {}; p.moved = {}; }
    save(); editing = false; tab = old ? tab : 'plan'; render(true); if (old) toast('Plan updated. Send to Garmin again to update your watch.');
  }
});
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });

/* Training engine: paces, plans and Intervals.icu workout text. No browser code here. */
(function (root) {
  'use strict';
  const DIST = { '5K': 5000, '10K': 10000, 'Half marathon': 21097.5, 'Marathon': 42195 };

  // ---------- dates (plain YYYY-MM-DD strings, Monday = 0) ----------
  const toUTC = d => { const [y, m, x] = d.split('-').map(Number); return Date.UTC(y, m - 1, x); };
  const addDays = (d, n) => new Date(toUTC(d) + n * 864e5).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
  const dow = d => (new Date(toUTC(d)).getUTCDay() + 6) % 7;
  const monday = d => addDays(d, -dow(d));

  // ---------- paces (Daniels-Gilbert formulas) ----------
  const vo2 = v => -4.6 + 0.182258 * v + 0.000104 * v * v;
  const frac = t => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
  const fitness = (metres, secs) => vo2(metres / (secs / 60)) / frac(secs / 60);
  function paceAt(vdot, share) {
    const a = 0.000104, b = 0.182258, c = -4.6 - vdot * share;
    return 60000 / ((-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a));
  }
  function predict(vdot, metres) { // seconds
    let lo = 60, hi = 60000;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; fitness(metres, m) > vdot ? lo = m : hi = m; }
    return hi;
  }

  /* The longer result sets endurance paces. If there is a second, shorter result,
     faster paces use the midpoint, so neither one race nor old speed dominates. */
  function scores(p) {
    const r = p.results.filter(x => x.metres > 0 && x.secs > 0).sort((a, b) => b.metres - a.metres);
    const fit = x => fitness(x.metres, x.secs) + (x.shift || 0); // shift: small correction from run feedback
    const endurance = fit(r[0]);
    const speed = r.length > 1 ? (endurance + fit(r[r.length - 1])) / 2 : endurance;
    return { endurance, speed };
  }
  function racePace(p) { // seconds per km used in race-pace sessions
    const s = scores(p), m = p.goalMetres;
    const now = predict(m > 12000 ? s.endurance : s.speed, m);
    const use = p.goalSecs && p.goalSecs < now && p.goalSecs >= now * 0.95 ? p.goalSecs : now;
    return { now, pace: use / (m / 1000), usingGoal: use !== now };
  }
  function paces(p) { // [slow, fast] seconds per km
    const s = scores(p), band = (x, w) => [x + w, x - w];
    return {
      easy: [paceAt(s.endurance, 0.62), paceAt(s.endurance, 0.72)],
      jog: [paceAt(s.endurance, 0.5), paceAt(s.endurance, 0.62)],
      race: band(racePace(p).pace, 5),
      threshold: band(paceAt(s.speed, 0.88), 7),
      interval: band(paceAt(s.speed, 0.975), 5)
    };
  }

  // ---------- workouts ----------
  const step = (zone, label, amount) => Object.assign({ zone, label }, amount);
  const km = n => ({ metres: Math.round(n * 1000) }), mins = n => ({ secs: Math.round(n * 60) });
  const half = n => Math.round(n * 2) / 2;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  function flat(steps) {
    return steps.flatMap(s => s.reps ? Array.from({ length: s.reps }, () => s.steps).flat() : [s]);
  }
  function totals(steps, P) {
    let m = 0, t = 0;
    for (const s of flat(steps)) {
      const pace = (P[s.zone][0] + P[s.zone][1]) / 2;
      m += s.metres || s.secs / pace * 1000; t += s.secs || s.metres / 1000 * pace;
    }
    return { metres: m, secs: t };
  }

  const easyRun = d => ({ type: 'easy', name: 'Easy run', why: 'Builds endurance without tiring you out. You should be able to chat.', steps: [step('easy', 'Easy', km(d))] });
  function longRun(d, finish) {
    if (!finish) return { type: 'long', name: 'Long run', why: 'The most important run of the week. Start slow and stay relaxed.', steps: [step('easy', 'Easy', km(d))] };
    return { type: 'long', name: 'Long run, race-pace finish', why: 'Teaches you to hold race pace on tired legs.', steps: [step('easy', 'Easy', km(d - finish)), step('race', 'Race pace', km(finish))] };
  }
  const wrap = main => [step('easy', 'Warm up', mins(10)), main, step('easy', 'Cool down', mins(8))];
  const set = (reps, a, b) => ({ reps, steps: [a, b] });
  function threshold(week, i) {
    const vol = clamp(week * 0.12, week < 18 ? 2 : 3, 8);
    const n = week < 18 || i % 3 === 0 ? 1 : i % 3 === 1 ? 1.5 : 2, reps = Math.max(2, Math.round(vol / n));
    return { type: 'threshold', name: `${reps} × ${n} km tempo`, why: 'Comfortably hard: a few words at a time. Raises the pace you can hold.', steps: wrap(set(reps, step('threshold', 'Tempo', km(n)), step('jog', 'Recover', mins(n >= 1.5 ? 2 : 1.5)))) };
  }
  function intervals(week, i) {
    const vol = clamp(week * 0.08, week < 18 ? 1.6 : 2.4, 6), n = [0.4, 0.8, 1][i % 3], reps = clamp(Math.round(vol / n), 3, 10);
    return { type: 'interval', name: `${reps} × ${n * 1000} m intervals`, why: 'Hard but controlled. Every rep should be the same pace.', steps: wrap(set(reps, step('interval', 'Fast', km(n)), step('jog', 'Recover', mins(n < 0.5 ? 1.25 : 2)))) };
  }
  function raceSession(week, i) {
    const vol = clamp(week * 0.16, week < 18 ? 2 : 3, 12), reps = 2 + i % 2, n = Math.max(1, half(vol / reps));
    return { type: 'race', name: `${reps} × ${n} km at race pace`, why: 'Makes race pace feel familiar.', steps: wrap(set(reps, step('race', 'Race pace', km(n)), step('jog', 'Recover', mins(2)))) };
  }

  function spread(days, longDay, count) { // hard days as far as possible from other hard days
    const gap = (a, b) => Math.min((a - b + 7) % 7, (b - a + 7) % 7), hard = [longDay], out = [];
    for (let n = 0; n < count; n++) {
      const best = days.filter(d => !hard.includes(d))
        .map(d => [Math.min(...hard.map(h => gap(d, h))), d]).sort((a, b) => b[0] - a[0] || a[1] - b[1])[0];
      if (!best || (n > 0 && best[0] < 2)) break;
      hard.push(best[1]); out.push(best[1]);
    }
    return out;
  }

  /* One straight run through the plan. Each adjustment resets the training level from the week it falls in. */
  function make(p, adjust) {
    const P = paces(p), first = monday(p.startDate), raceWeek = monday(p.goalDate);
    const N = daysBetween(first, raceWeek) / 7 + 1, big = p.goalMetres;
    const days = [...new Set(p.days)].sort(), longDay = days.includes(p.longDay) ? p.longDay : days[days.length - 1];

    const taper = Math.min(big > 40000 ? 2 : 1, Math.max(0, N - 2));
    const growth = p.gentle ? 1.04 : 1.07;
    const peak = Math.max(p.weeklyKm, Math.min(p.weeklyKm * 1.7, big > 40000 ? 65 : big > 20000 ? 50 : big > 9000 ? 42 : 35));
    const easyMid = (P.easy[0] + P.easy[1]) / 2;
    const longCap = Math.min(big > 40000 ? 32 : big > 20000 ? 19 : big > 9000 ? 16 : 12, 3.5 * 3600 / easyMid);
    const weeks = [];
    let vol = p.weeklyKm, lng = Math.min(Math.max(p.longestKm, 4), longCap), floor = p.longestKm, q = 0;

    for (let w = 0; w < N; w++) {
      const start = addDays(first, w * 7), left = N - 1 - w; // weeks after this one
      const adj = adjust.filter(a => monday(a.from) === start).pop();
      const tapering = left > 0 && left <= taper, cut = !adj && !tapering && left > 0 && w % 4 === 3;
      const phase = left === 0 ? 'Race week' : tapering ? 'Taper' : cut ? 'Easier week'
        : w < (N - taper) * 0.35 ? 'Base' : w < (N - taper) * 0.75 ? 'Build' : 'Peak';
      if (adj) { vol = adj.level.vol; lng = adj.level.lng; floor = adj.level.floor; }
      else if (w > 0 && !cut && !tapering && left > 0) {
        vol = Math.min(vol * growth, peak); lng = Math.min(lng + (p.gentle ? 1 : 1.5), longCap);
      }
      const scale = left === 0 ? 0.4 : tapering ? (left === 2 ? 0.8 : 0.65) : cut ? 0.8 : 1;
      const target = vol * scale, runs = [];
      const put = (d, x) => runs.push(Object.assign({ date: addDays(start, d) }, x));

      if (left === 0) {
        const rd = dow(p.goalDate);
        days.filter(d => d < rd - 1).slice(-3).forEach((d, i, a) =>
          put(d, easyRun(clamp(half(target / 3), 3, i === a.length - 1 ? 4 : 7))));
        put(rd, { type: 'raceday', name: 'Race day', why: 'Start steady. You have done the work.', steps: [step('race', 'Race', { metres: big })] });
      } else {
        const share = days.length <= 2 ? 0.65 : days.length === 3 ? 0.5 : 0.42;
        const ld = Math.max(4, half(Math.min(lng * (scale < 1 ? scale : 1), Math.max(target * share, floor * scale))));
        const count = days.length < 3 ? (phase === 'Base' ? 0 : 1)
          : days.length >= 4 && !p.gentle && (phase === 'Build' || phase === 'Peak') ? 2 : 1;
        const hard = spread(days, longDay, p.gentle && w < 2 ? 0 : count);
        const finish = big > 20000 && phase === 'Peak' && w % 2 === 0 ? half(ld * 0.25) : 0;
        put(longDay, longRun(ld, finish));
        let used = ld;
        hard.forEach((d, i) => {
          const speedy = big < 12000;
          const kind = i === 1 ? (phase === 'Peak' && !speedy ? raceSession : intervals)
            : phase === 'Base' ? threshold
            : count === 1 ? [threshold, speedy ? intervals : raceSession, intervals][q % 3] : threshold;
          const x = kind(target, Math.floor(q / (count === 1 && phase !== 'Base' ? 3 : 1))); if (i === hard.length - 1) q++;
          used += totals(x.steps, P).metres / 1000; put(d, x);
        });
        const easy = days.filter(d => d !== longDay && !hard.includes(d));
        const each = easy.length ? clamp(half((target - used) / easy.length), 3, Math.max(4, Math.min(9, ld * 0.8))) : 0;
        easy.forEach(d => put(d, easyRun(each)));
      }
      weeks.push(finishWeek(p, P, w, start, phase, runs, { vol, lng, floor }));
    }
    return { weeks, paces: P, total: N };
  }
  function finishWeek(p, P, w, start, phase, runs, level) {
    runs.sort((a, b) => a.date < b.date ? -1 : 1);
    return { n: w + 1, start, phase, level, runs: runs.filter(r => r.date >= p.startDate).map(r => Object.assign(r, { id: r.date }, totals(r.steps, P))) };
  }

  // ---------- beginner plans: no race result, run by effort ----------
  /* [run minutes, walk minutes, repeats]. From index CONT on, runs are continuous. */
  const LADDER = [[1, 1.5, 8], [1.5, 2, 6], [2, 2, 6], [3, 2, 5], [5, 2, 4], [8, 2, 3], [12, 2, 2], [20, 0, 1], [25, 0, 1], [30, 0, 1],
    [34, 0, 1], [38, 0, 1], [42, 0, 1], [47, 0, 1], [52, 0, 1], [57, 0, 1], [62, 0, 1]];
  const CONT = 7;
  const LEVELS = [ // where each starting point joins the ladder, and the fewest days it needs per goal
    { name: 'I’m new to running', from: 0, days: { 5000: 70, 10000: 126 } },
    { name: 'I can run for 10 minutes', from: 4, days: { 5000: 42, 10000: 98 } },
    { name: 'I can run for 20 minutes', from: 7, days: { 5000: 28, 10000: 84 } },
    { name: 'I can run for 30 minutes', from: 9, days: { 5000: 14, 10000: 63 } }
  ];
  const BPACE = { easy: [480, 420], jog: [720, 600], race: [480, 420], feel: true }; // only for rough distances and times

  function beginnerDays(days, longDay) { // the long day plus up to two more, spaced out
    const gap = (a, b) => Math.min((a - b + 7) % 7, (b - a + 7) % 7), rest = days.filter(d => d !== longDay);
    if (rest.length < 3) return days;
    let best = null;
    for (const a of rest) for (const b of rest) if (a < b) {
      const g = [gap(a, b), gap(a, longDay), gap(b, longDay)], score = Math.min(...g) * 10 + g[0] + g[1] + g[2];
      if (!best || score > best.score) best = { score, days: [a, b, longDay].sort() };
    }
    return best.days;
  }
  function beginnerRun(i, share, isLong) {
    const [run, walk, reps] = LADDER[i];
    if (!walk) {
      const n = Math.max(15, Math.round(run * share));
      return { type: isLong ? 'long' : 'easy', name: `${n} minute run`, why: 'Slow enough to chat. Walk for a moment whenever you need to.', steps: [step('jog', 'Warm up, walk', mins(5)), step('easy', 'Run', mins(n))] };
    }
    const n = Math.max(2, Math.round(reps * share));
    return { type: isLong ? 'long' : 'easy', name: `${n} × ${run} min run, ${walk} min walk`, why: 'Keep the running slow enough to chat. The walks are part of the plan.', steps: [step('jog', 'Warm up, walk', mins(5)), set(n, step('easy', 'Run', mins(run)), step('jog', 'Walk', mins(walk))), step('jog', 'Cool down, walk', mins(3))] };
  }
  function makeBeginner(p, adjust) {
    const L = LEVELS[p.level], first = monday(p.startDate), raceWeek = monday(p.goalDate);
    if (!L.days[p.goalMetres]) throw new Error('Beginner plans cover 5K and 10K. Build up to one of those first.');
    const last = p.goalMetres > 6000 ? LADDER.length - 1 : 10;
    const longDay = p.days.includes(p.longDay) ? p.longDay : Math.max(...p.days), days = beginnerDays(p.days.slice().sort(), longDay);
    const N = daysBetween(first, raceWeek) / 7 + 1, weeks = [];
    let at = L.from;
    for (let w = 0; w < N; w++) {
      const start = addDays(first, w * 7), left = N - 1 - w, adj = adjust.filter(a => monday(a.from) === start).pop();
      const cut = !adj && left > 0 && w % 4 === 3 && Math.floor(at) >= 9 && at < last;
      if (adj) at = adj.level.at; // spread the remaining steps over the weeks left, never more than one a week
      else if (w > 0 && !cut && left > 0) at += Math.min(1, (last - at) / left);
      const i = Math.floor(at + 1e-6), runs = [], phase = left === 0 ? 'Race week' : cut ? 'Easier week' : i < CONT ? 'Run and walk' : 'Running';
      const put = (d, x) => runs.push(Object.assign({ date: addDays(start, d) }, x));
      if (left === 0) {
        const rd = dow(p.goalDate);
        days.filter(d => d < rd - 1).slice(-2).forEach(d => put(d, beginnerRun(i, 0.5)));
        put(rd, { type: 'raceday', name: 'Race day', why: 'Start slower than feels right. Walking breaks are fine.', steps: [step('race', 'Race', { metres: p.goalMetres })] });
      } else days.forEach(d => put(d, beginnerRun(i, (cut ? 0.8 : 1) * (i >= CONT && d !== longDay ? 0.8 : 1), d === longDay)));
      weeks.push(finishWeek(p, BPACE, w, start, phase, runs, { at }));
    }
    return { weeks, paces: BPACE, total: N };
  }

  // ---------- the plan, with any adjustments ----------
  function buildPlan(p) {
    const N = daysBetween(monday(p.startDate), monday(p.goalDate)) / 7 + 1, beginner = p.level != null;
    if (p.goalDate <= p.startDate) throw new Error('Choose a race date in the future.');
    if (N > 40) throw new Error('Choose a race date within the next 40 weeks.');
    if (new Set(p.days).size < 2) throw new Error('Choose at least two running days.');
    if (beginner && LEVELS[p.level].days[p.goalMetres] > daysBetween(p.startDate, p.goalDate))
      throw new Error(`That’s too soon to build up safely. Choose a date at least ${LEVELS[p.level].days[p.goalMetres] / 7} weeks away.`);
    const run = beginner ? makeBeginner : make, adjust = p.adjust || [];
    let out = run(p, []);
    adjust.forEach((a, i) => { // days before an adjustment keep the runs that were planned then
      const next = run(p, adjust.slice(0, i + 1));
      next.weeks.forEach((w, k) => {
        const later = w.runs.filter(r => r.id >= a.from).map(r => {
          const calm = adjust.slice(0, i + 1).some(q => q.calm && r.id >= q.from && r.id < addDays(q.from, 7));
          if (!calm || beginner || r.type === 'raceday' || (r.type === 'easy') || (r.type === 'long' && r.steps.length === 1)) return r;
          const d = half(r.metres / 1000 * (r.type === 'long' ? 1 : 0.8)), x = r.type === 'long' ? longRun(d) : easyRun(Math.max(3, d));
          return Object.assign({ date: r.date, id: r.id }, x, totals(x.steps, next.paces));
        });
        w.runs = [...out.weeks[k].runs.filter(r => r.id < a.from), ...later];
      });
      out = next;
    });
    out.weeks.forEach(w => { w.km = w.runs.reduce((t, r) => t + r.metres, 0) / 1000; });
    return out;
  }

  // ---------- adapting to what really happened ----------
  /* Looks at finished runs and returns one suggestion, or null. Nothing changes until the runner accepts it.
     x: a built plan whose runs carry date, status, and feel ({ how: 'easy'|'ok'|'hard', pain }).
     actual: { date: { metres, secs } } from the watch or typed in. */
  function review(p, x, actual, t) {
    const seen = p.handled || {}, runs = x.weeks.flatMap(w => w.runs), left = daysBetween(t, p.goalDate);
    if (left <= 0) return null;
    const week = d => x.weeks.find(w => d >= w.start && d < addDays(w.start, 7)), now = week(t);
    if (!now) return null;
    const today = runs.find(r => r.date === t), from = today && today.status === 'done' ? addDays(t, 1) : t;
    const beginner = p.level != null, recent = runs.filter(r => r.date <= t && r.type !== 'raceday').sort((a, b) => a.date < b.date ? 1 : -1);
    const lower = (l, f, back) => beginner ? { at: Math.max(0, l.at - back) } : { vol: l.vol * f, lng: Math.max(4, l.lng * f), floor: l.floor * f };
    const entry = (level, calm) => ({ from, level, calm: !!calm });

    const hurt = recent.find(r => r.status === 'done' && r.feel && r.feel.pain && daysBetween(r.date, t) < 7 && r.date > (seen.pain || ''));
    if (hurt) return { kind: 'pain', run: hurt, mark: hurt.date, adjust: entry(lower(now.level, 0.8, 1), true) };

    const sinceMissed = [p.startDate, seen.missed || ''].sort().pop(), taper = p.goalMetres > 40000 ? 21 : 14;
    if (left > taper) {
      const start = [addDays(t, -7), sinceMissed].sort().pop(), due = recent.filter(r => r.date >= start && r.date < t);
      const planned = due.reduce((n, r) => n + r.metres, 0);
      const did = new Set(Object.keys(actual).filter(d => d >= start && d <= t)); let done = 0;
      did.forEach(d => { done += actual[d].metres; });
      recent.forEach(r => { if (r.date >= start && r.status === 'done' && !did.has(r.date)) done += r.metres; });
      if (due.length >= 2 && done < planned * 0.5) {
        const ran = [...Object.keys(actual), ...recent.filter(r => r.status === 'done').map(r => r.date)].filter(d => d <= t && d >= p.startDate).sort().pop();
        const gap = daysBetween(ran || p.startDate, t), was = week(ran || p.startDate) || now;
        const [f, back] = gap < 7 ? [0.9, 1] : gap < 14 ? [0.85, 1] : gap < 21 ? [0.7, 2] : gap < 28 ? [0.6, 3] : [0.5, 4];
        const a = lower(was.level, f, back), cur = now.level; // never higher than the plan already is
        for (const k in a) a[k] = Math.min(a[k], cur[k]);
        return { kind: 'missed', missed: due.filter(r => r.status !== 'done').length, due: due.length, gap, mark: t, adjust: entry(a, gap >= 14) };
      }
      const longs = recent.filter(r => r.type === 'long' && r.date >= sinceMissed && r.date < t).slice(0, 2);
      if (!beginner && longs.length === 2 && longs.every(r => r.status !== 'done')) {
        const l = now.level;
        return { kind: 'long', mark: t, adjust: entry({ vol: l.vol, lng: Math.max(4, l.lng * 0.85), floor: l.floor * 0.85 }) };
      }
    }

    const since = [seen.pace || '', p.pacesFrom || ''].sort().pop();
    const rated = recent.filter(r => r.status === 'done' && r.feel && r.feel.how && r.date > since && daysBetween(r.date, t) <= 28).slice(0, 4);
    const tooHard = rated.filter(r => r.feel.how === 'hard').length;
    if (beginner) return tooHard >= 2 ? { kind: 'repeat', mark: t, adjust: entry(lower(now.level, 1, 1)) } : null;
    const quick = recent.filter(r => r.status === 'done' && r.date > since && daysBetween(r.date, t) <= 28 && ['threshold', 'interval', 'race'].includes(r.type)).slice(0, 4);
    const slow = quick.slice(0, 3).filter(r => { // whole-run pace well off plan, over most of the distance
      const a = actual[r.date]; return a && a.metres >= r.metres * 0.8 && a.secs / a.metres > r.secs / r.metres * 1.08;
    }).length;
    const shift = p.results.length ? p.results[0].shift || 0 : 0;
    if ((tooHard >= 2 || slow >= 2) && shift > -6) return { kind: 'slower', why: tooHard >= 2 ? 'feel' : 'pace', mark: t, shift: -1.5 };
    if (!tooHard && !slow && shift < 3 && quick.filter(r => r.feel && r.feel.how === 'easy').length >= 3) return { kind: 'quicker', mark: t, shift: 1 };
    return null;
  }
  function accept(p, s) { // a new plan with the suggestion applied
    const q = JSON.parse(JSON.stringify(dismiss(p, s)));
    if (s.adjust) q.adjust = [...(q.adjust || []), s.adjust];
    if (s.shift) q.results.forEach(r => { r.shift = (r.shift || 0) + s.shift; });
    return q;
  }
  function dismiss(p, s) {
    const key = s.kind === 'pain' ? 'pain' : s.kind === 'missed' || s.kind === 'long' ? 'missed' : 'pace';
    return Object.assign({}, p, { handled: Object.assign({}, p.handled, { [key]: s.mark }) });
  }

  // ---------- text ----------
  const mmss = s => { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const hms = s => { s = Math.round(s); const h = Math.floor(s / 3600); return h ? `${h}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : mmss(s); };
  function parseTime(t) { // h:mm:ss, or mm:ss
    if (!/^\d{1,2}(:\d{1,2}){1,2}$/.test(String(t).trim())) return 0;
    const n = t.trim().split(':').map(Number);
    if (n.slice(1).some(x => x > 59)) return 0;
    return n.reduce((a, x) => a * 60 + x, 0);
  }
  const amount = s => s.metres ? (s.metres % 1000 && s.metres < 1000 ? `${s.metres}mtr` : `${s.metres / 1000}km`)
    : (s.secs % 60 ? (s.secs > 60 ? `${Math.floor(s.secs / 60)}m${s.secs % 60}s` : `${s.secs}s`) : `${s.secs / 60}m`);
  function toIntervals(steps, P) {
    if (P.feel) { const go = s => `- ${s.label} ${amount(s)}`; return steps.map(s => s.reps ? `\nMain set ${s.reps}x\n${s.steps.map(go).join('\n')}\n` : go(s)).join('\n') + '\n'; }
    const line = s => `- ${s.label} ${amount(s)} ${mmss(P[s.zone][0])}-${mmss(P[s.zone][1])}/km Pace`;
    return steps.map(s => s.reps ? `\nMain set ${s.reps}x\n${s.steps.map(line).join('\n')}\n` : line(s)).join('\n') + '\n';
  }

  /* A whole run that beats current fitness suggests quicker paces. */
  function suggestion(p, runs) {
    if (p.level != null) return null;
    const cur = scores(p); let best = null;
    for (const r of runs) {
      if (r.metres < 4900 || r.secs < 900) continue;
      const v = fitness(r.metres, r.secs), base = r.metres >= 15000 ? cur.endurance : cur.speed;
      if (v > base + 0.7 && v < base + 8 && (!best || v - base > best.gain)) best = Object.assign({ gain: v - base }, r);
    }
    return best;
  }

  const api = { DIST, addDays, daysBetween, dow, monday, fitness, paceAt, predict, scores, racePace, paces, totals, flat, buildPlan, mmss, hms, parseTime, amount, toIntervals, suggestion, review, accept, dismiss, LEVELS };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(typeof window === 'undefined' ? globalThis : window);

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
    const endurance = fitness(r[0].metres, r[0].secs);
    const speed = r.length > 1 ? (endurance + fitness(r[r.length - 1].metres, r[r.length - 1].secs)) / 2 : endurance;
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
    return { type: 'threshold', name: `${reps} × ${n} km threshold`, why: 'Comfortably hard: a few words at a time. Raises the pace you can hold.', steps: wrap(set(reps, step('threshold', 'Threshold', km(n)), step('jog', 'Recover', mins(n >= 1.5 ? 2 : 1.5)))) };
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

  function buildPlan(p) {
    const P = paces(p), first = monday(p.startDate), raceWeek = monday(p.goalDate);
    const N = daysBetween(first, raceWeek) / 7 + 1, big = p.goalMetres;
    if (p.goalDate <= p.startDate) throw new Error('Choose a race date in the future.');
    if (N > 40) throw new Error('Choose a race date within the next 40 weeks.');
    const days = [...new Set(p.days)].sort(), longDay = days.includes(p.longDay) ? p.longDay : days[days.length - 1];
    if (days.length < 2) throw new Error('Choose at least two running days.');

    const taper = Math.min(big > 40000 ? 2 : 1, Math.max(0, N - 2));
    const growth = p.gentle ? 1.04 : 1.07;
    const peak = Math.max(p.weeklyKm, Math.min(p.weeklyKm * 1.7, big > 40000 ? 65 : big > 20000 ? 50 : big > 9000 ? 42 : 35));
    const easyMid = (P.easy[0] + P.easy[1]) / 2;
    const longCap = Math.min(big > 40000 ? 32 : big > 20000 ? 19 : big > 9000 ? 16 : 12, 3.5 * 3600 / easyMid);
    const weeks = [];
    let vol = p.weeklyKm, lng = Math.min(Math.max(p.longestKm, 4), longCap), q = 0;

    for (let w = 0; w < N; w++) {
      const start = addDays(first, w * 7), left = N - 1 - w; // weeks after this one
      const tapering = left > 0 && left <= taper, cut = !tapering && left > 0 && w % 4 === 3;
      const phase = left === 0 ? 'Race week' : tapering ? 'Taper' : cut ? 'Easier week'
        : w < (N - taper) * 0.35 ? 'Base' : w < (N - taper) * 0.75 ? 'Build' : 'Peak';
      if (w > 0 && !cut && !tapering && left > 0) {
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
        const ld = Math.max(4, half(Math.min(lng * (scale < 1 ? scale : 1), Math.max(target * share, p.longestKm * scale))));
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
      runs.sort((a, b) => a.date < b.date ? -1 : 1);
      const keep = runs.filter(r => r.date >= p.startDate).map(r => Object.assign(r, { id: r.date }, totals(r.steps, P)));
      weeks.push({ n: w + 1, start, phase, runs: keep, km: keep.reduce((t, r) => t + r.metres, 0) / 1000 });
    }
    return { weeks, paces: P, total: N };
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
    const line = s => `- ${s.label} ${amount(s)} ${mmss(P[s.zone][0])}-${mmss(P[s.zone][1])}/km Pace`;
    return steps.map(s => s.reps ? `\nMain set ${s.reps}x\n${s.steps.map(line).join('\n')}\n` : line(s)).join('\n') + '\n';
  }

  /* A whole run that beats current fitness suggests quicker paces. */
  function suggestion(p, runs) {
    const cur = scores(p); let best = null;
    for (const r of runs) {
      if (r.metres < 4900 || r.secs < 900) continue;
      const v = fitness(r.metres, r.secs), base = r.metres >= 15000 ? cur.endurance : cur.speed;
      if (v > base + 0.7 && v < base + 8 && (!best || v - base > best.gain)) best = Object.assign({ gain: v - base }, r);
    }
    return best;
  }

  const api = { DIST, addDays, daysBetween, dow, monday, fitness, paceAt, predict, scores, racePace, paces, totals, flat, buildPlan, mmss, hms, parseTime, amount, toIntervals, suggestion };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(typeof window === 'undefined' ? globalThis : window);

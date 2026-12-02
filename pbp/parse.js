// Final play-by-play parser, validated 2026-12-01 on all 86 games 2024-25 through 2026-11-27 (box score totals and official lineup times).
// Player fouls only: team, bench, administrative and class B technicals are not counted (box scores are inconsistent on these).
// Runner sets o.ukLeft: final score on the sheet (left-right) equals box uk.pts-op.pts. Drop segments with 0 seconds and no stats.
// Input: o = EXTRACT output + o.box (Kentucky jersey -> short name from BOX).
// Output: {stints: [{p, gt, sec, uk, op}], checks}.
(o) => {
  // Kentucky's column is found by the runner from the final score vs. the box score (labels vary: UK, UKY, KEN, KENT, CATS...).
  const ukLeft = o.ukLeft; const ukLabel = o.cols[ukLeft ? 0 : 1]; o.plays = o.plays.map(p => [p[0], p[1], p[2].replace(/ \((\d+|\d+ - \d+)\)/g, ''), p[3], p[4].replace(/ \((\d+|\d+ - \d+)\)/g, '')]);
  const plen = (p) => (p <= 2 ? 1200 : 300);
  const secs = (c) => { const [m, s] = c.split(':').map(Number); return m * 60 + s; };
  const blank = () => ({pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, orb: 0, drb: 0, tov: 0, stl: 0, blk: 0, ast: 0, pf: 0});
  const ukName = (txt) => { const m = txt.match(/^(\d+) /); return m ? (o.box[m[1]] || ('#' + m[1])) : null; };
  const oppId = (txt) => { const m = txt.match(/^(\d+) /); return m ? m[1] : null; };
  const startersFor = (period, ukSide) => {
    const row = o.starters.find((s) => s[0] === period && ((s[1] === ukLabel) === ukSide));
    return row ? row[2].map((s) => (ukSide ? o.box[s.match(/^(\d+)/)[1]] || ('#' + s.match(/^(\d+)/)[1]) : s.match(/^(\d+)/)[1])) : [];
  };
  let ukOn = new Set(), opOn = new Set(), curP = 0, last = 0, ukScore = 0, opScore = 0;
  const seg = new Map();
  const segFor = () => {
    const rem = curP === 2 ? last : null;
    const m = Math.abs(ukScore - opScore);
    const gt = curP === 2 && ((m >= 20 && rem < 480) || (m >= 25 && rem < 720)) ? 1 : 0;
    const key = [...ukOn].sort().join(';') + '|' + gt;
    if (!seg.has(key)) seg.set(key, {p: [...ukOn].sort().join(';'), gt, sec: 0, uk: blank(), op: blank()});
    return seg.get(key);
  };
  const issues = [];
  const apply = (txt, isUk) => {
    const c = segFor()[isUk ? 'uk' : 'op'];
    let m;
    if ((m = txt.match(/(\d)pt FG .*\b(made|missed|blocked)$/))) {
      c.fga++; if (m[1] === '3') c.tpa++;
      if (m[2] === 'made') { c.fgm++; c.pts += +m[1]; if (m[1] === '3') c.tpm++; if (isUk) ukScore += +m[1]; else opScore += +m[1]; }
    } else if ((m = txt.match(/free throw .*\b(made|missed)$/))) {
      c.fta++; if (m[1] === 'made') { c.ftm++; c.pts++; if (isUk) ukScore++; else opScore++; }
    } else if (/dead ball rebound/.test(txt)) {
    } else if (/offensive rebound$/.test(txt)) c.orb++;
    else if (/defensive rebound$/.test(txt)) c.drb++;
    else if (/turnover/.test(txt)) c.tov++;
    else if (/ steal$/.test(txt)) c.stl++;
    else if (/ block$/.test(txt)) c.blk++;
    else if (/ assist$/.test(txt)) c.ast++;
    else if (/^\d+ .*\bfoul (?!drawn|received|class B)/.test(txt)) c.pf++;
    else if (/substitution|foul|jumpball|jump ball|Timeout|Challenge|^$/.test(txt)) { }
    else issues.push(txt);
  };
  for (const [period, clock, L, S, R] of o.plays) {
    // Fix (2026-12-01): credit the time left at the end of a period to the lineup on the floor before switching periods.
    if (period !== curP) { if (curP && last > 0) { segFor().sec += last; } curP = period; last = plen(period); ukOn = new Set(startersFor(period, true)); opOn = new Set(startersFor(period, false)); }
    const t = secs(clock); if (t < last && ukOn.size !== 5) issues.push('UK has ' + ukOn.size + ' on floor at p' + period + ' ' + clock + ' ' + [...ukOn].join(','));
    if (t < last) { segFor().sec += last - t; last = t; }
    const ukTxt = ukLeft ? L : R, opTxt = ukLeft ? R : L;
    for (const [txt, isUk] of [[ukTxt, true], [opTxt, false]]) {
      if (/substitution (in|out)$/.test(txt)) { const who = isUk ? ukName(txt) : oppId(txt), on = isUk ? ukOn : opOn; if (/in$/.test(txt)) on.add(who); else on.delete(who); }
    }
    if (!/substitution/.test(ukTxt)) apply(ukTxt, true);
    if (!/substitution/.test(opTxt)) apply(opTxt, false);
    const sm = (S || '').match(/^(\d+)-(\d+)/);
    if (sm) { const [a, b] = [+sm[1], +sm[2]]; const [k, op] = ukLeft ? [a, b] : [b, a];
      if (k !== ukScore || op !== opScore) issues.push('score ' + clock + ' p' + period + ': parsed ' + ukScore + '-' + opScore + ', sheet ' + k + '-' + op);
      ukScore = k; opScore = op; }
  }
  if (last > 0) segFor().sec += last;
  const stints = [...seg.values()];
  const sum = (side) => { const t = blank(); stints.forEach((s) => Object.keys(t).forEach((k) => { t[k] += s[side][k]; })); return t; };
  return {stints, checks: {seconds: stints.reduce((a, s) => a + s.sec, 0), periods: curP, score: [ukScore, opScore], tot: {uk: sum('uk'), op: sum('op')}, issues: issues.slice(0, 12), nIssues: issues.length}};
}

(async () => {
// Kentucky play-by-play parser for one game (run in the browser on the box score PDF). Output: a check line, then one line per lineup stretch.
const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs');
pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';
const doc = await pdfjs.getDocument({data: await fetch(location.href).then(r => r.arrayBuffer())}).promise;
const EXTRACT = async (doc) => {
  const out = {cols: null, starters: [], plays: [], rotations: []};
  let period = 0;
  for (let p = 1; p <= doc.numPages; p++) {
    const items = (await (await doc.getPage(p)).getTextContent()).items.filter(i => i.str.trim())
      .map(i => ({x: i.transform[4], y: i.transform[5], s: i.str.replace(/\s+/g, ' ').trim()}));
    const all = items.map(i => i.s).join(' ');
    const kind = (all.match(/Official Basketball (Play by Play|Rotations Summary)/) || [])[1];
    if (!kind) continue;
    if (kind === 'Rotations Summary') { out.rotations.push(items.map(i => [Math.round(i.x), Math.round(i.y), i.s])); continue; }
    const hdr = items.find(i => i.s === 'Game Time' && items.some(j => Math.abs(j.y - i.y) < 2 && j.s === 'Score'));
    if (!hdr) continue;
    const row = items.filter(i => Math.abs(i.y - hdr.y) < 2);
    const score = row.find(i => i.s === 'Score'), diff = row.find(i => i.s === 'Diff');
    out.cols = row.filter(i => !['Game Time', 'Score', 'Diff'].includes(i.s)).sort((a, b) => a.x - b.x).map(i => i.s);
    const leftMax = score.x - 4, rightMin = diff.x + 20;
    const pm = all.match(/Play by Play - (First Half|Second Half|(\d)(st|nd|rd|th) OT)/);
    period = pm ? (pm[1] === 'First Half' ? 1 : pm[1] === 'Second Half' ? 2 : 2 + +pm[2]) : period;
    if (all.includes('Period Starters') || all.includes('Quarter Starters')) {
      const st = items.filter(i => i.y > hdr.y + 2 && i.y < hdr.y + 45);
      const lines = {}; st.forEach(i => { const k = Math.round(i.y); (lines[k] = lines[k] || []).push(i); });
      Object.values(lines).forEach(l => { l.sort((a, b) => a.x - b.x); out.starters.push([period, l[0].s, l.slice(1).map(i => i.s)]); });
    }
    const body = items.filter(i => i.y < hdr.y - 2 && i.y > 18 && !/^Page \d|^Box Score|stats|\.com/i.test(i.s));
    const times = body.filter(i => i.x < 70 && /^\d{1,2}:\d{2}$/.test(i.s)).sort((a, b) => b.y - a.y);
    const groups = times.map(t => ({t, L: [], S: [], R: []}));
    body.filter(i => !times.includes(i)).forEach(i => {
      if (!groups.length) return;
      let g = groups[0], d = Infinity;
      groups.forEach(G => { const dd = Math.abs(G.t.y - i.y); if (dd < d) { d = dd; g = G; } });
      if (d > 9) return;
      (i.x < leftMax ? g.L : i.x < rightMin ? g.S : g.R).push(i);
    });
    const txt = (arr) => arr.sort((a, b) => b.y - a.y || a.x - b.x).map(i => i.s).join(' ').replace(/\s+/g, ' ').trim();
    groups.forEach(g => out.plays.push([period, g.t.s, txt(g.L), txt(g.S), txt(g.R)]));
  }
  return out;
};
const BOX = async (doc) => {
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent(); const L = {};
    tc.items.forEach(it => { const y = Math.round(it.transform[5]); (L[y] = L[y] || []).push([it.transform[4], it.str]); });
    const t = Object.keys(L).sort((a, b) => b - a).map(y => L[y].sort((a, b) => a[0] - b[0]).map(x => x[1]).join(' ').replace(/\s+/g, ' ').trim()).join('\n');
    if (!/Official Basketball Box Score - Final/.test(t)) continue;
    const lines = t.split('\n'); const box = {}; const totals = {}; let team = null;
    lines.forEach(s => {
      const h = s.match(/^(.+?) - (\d+) Record/); if (h) team = h[1].replace(/^#\d+ /, '');
      const p = s.match(/^(\d+) (.+?)(?: ([FGC]))? (\d\d:\d\d) /);
      if (p && team === 'Kentucky') { const full = p[2].trim(), last = full.split(' ').slice(-1)[0], first = full.split(' ')[0];
        box[p[1]] = /^(Hawthorne|Williams)$/.test(last) ? first[0] + '. ' + last : last === 'Ndiaye' ? "N'Diaye" : last; }
      const m = s.match(/^Totals (\d+)-(\d+) (\d+)-(\d+) (\d+)-(\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+)/);
      if (m && team) { const v = m.slice(1).map(Number); totals[team === 'Kentucky' ? 'uk' : 'op'] = {fgm: v[0], fga: v[1], tpm: v[2], tpa: v[3], ftm: v[4], fta: v[5], orb: v[6], drb: v[7], pf: v[9], pts: v[11], ast: v[12], tov: v[13], stl: v[14], blk: v[15]}; team = null; }
    });
    return {box, totals};
  }
};
const PARSE = (o) => {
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
};
const o = await EXTRACT(doc), b = await BOX(doc); o.box = b.box;
const fin = o.plays.map(p => (p[3] || '').match(/^(\d+)-(\d+)/)).filter(Boolean).pop();
const fails = [];
if (!fin || !b.totals.uk || !b.totals.op) fails.push('could not read the final score or box score totals');
else {
  o.ukLeft = +fin[1] === b.totals.uk.pts && +fin[2] === b.totals.op.pts;
  if (!o.ukLeft && !(+fin[2] === b.totals.uk.pts && +fin[1] === b.totals.op.pts)) fails.push('play-by-play final score ' + fin[0] + ' does not match the box score');
}
let lines = [];
if (!fails.length) {
  const r = PARSE(o), c = r.checks, K = ['pts','fgm','fga','tpm','tpa','ftm','fta','orb','drb','tov','stl','blk','ast','pf'];
  const segs = r.stints.filter(s => s.sec > 0 || K.some(k => s.uk[k] || s.op[k]));
  const tot = (side) => Object.fromEntries(K.map(k => [k, segs.reduce((a, s) => a + s[side][k], 0)]));
  const tu = tot('uk'), to = tot('op'), sec = segs.reduce((a, s) => a + s.sec, 0), want = 2400 + 300 * Math.max(0, c.periods - 2);
  K.filter(k => k !== 'pf').forEach(k => { if (tu[k] !== b.totals.uk[k]) fails.push('uk ' + k + ' ' + tu[k] + ' vs box ' + b.totals.uk[k]); if (to[k] !== b.totals.op[k]) fails.push('opp ' + k + ' ' + to[k] + ' vs box ' + b.totals.op[k]); });
  if (sec !== want) fails.push('seconds ' + sec + ' vs ' + want);
  if (c.nIssues) fails.push(c.nIssues + ' unread rows, e.g. ' + c.issues.slice(0, 3).join(' / '));
  segs.forEach(s => { if (s.p.split(';').filter(Boolean).length !== 5) fails.push('lineup without 5 players: ' + s.p); });
  lines = segs.map(s => [s.p, s.gt, s.sec, K.map(k => s.uk[k]).join(','), K.map(k => s.op[k]).join(',')].join('|'));
  lines.unshift('TOTAL seconds=' + sec + ' overtimes=' + Math.max(0, c.periods - 2) + ' segments=' + segs.length + ' uk_pts=' + tu.pts + ' opp_pts=' + to.pts);
}
window.__seg = (fails.length ? 'CHECK FAIL: ' + fails.slice(0, 6).join('; ') : 'CHECK OK') + '\n' + lines.join('\n');
return window.__seg.length + ' chars\n' + window.__seg;
})()
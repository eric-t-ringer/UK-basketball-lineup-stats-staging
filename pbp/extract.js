// Reads the play-by-play pages of the open box score PDF (run in a tab on the PDF URL).
async () => {
  const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({data: await fetch(location.href).then(r => r.arrayBuffer())}).promise;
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
}

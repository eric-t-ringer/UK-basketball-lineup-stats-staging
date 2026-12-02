// Reads the box score page: Kentucky jersey -> short name, and team totals for both sides.
async () => {
  const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({data: await fetch(location.href).then(r => r.arrayBuffer())}).promise;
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
}

// Tab 2 "Synthetic gap teeth" verification: analog VR CKP -> smooth analog lobes matched to the neighbouring real teeth;
// digital Hall CKP -> unchanged square pulses. Runs the exact engine blocks from index.html in Node.
import fs from 'fs';
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
for (const id of ['icp-engine', 'ckp-engine', 'ps-engine']) { const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>')); new Function(m[1])(); }
const { ICP, CKP, PS } = globalThis;
let fails = 0; const out = [];
const chk = (label, got, ref, ok) => { if (!ok) fails++; out.push(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(58)} got ${got}  |  expect ${ref}`); };
const ab = f => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
function analyse(cap, roles, types) { const cls = cap.channels.map(c => PS.classify(c.data)); const a = PS.analogToDigitalCap(cap, roles, types, cls); return { ac: a.cap, conv: a.conv, cls, r: CKP.analyze(a.cap, roles, {}) }; }
function vrStats(name, data, r, truth) {
  const P = r.wheel.pitch, gaps = CKP.analogGapTeeth(data, r.fill, { pitch: P, points: 32 }), cl = PS.classify(data), bias = cl.bias;
  chk(`${name}: overlays built (one per gap)`, gaps.length + ' gaps / ' + r.fill.syn.length + ' syn teeth', 'gaps ≈ syn/' + r.wheel.missing, gaps.length >= Math.floor(r.fill.syn.length / r.wheel.missing) - 2 && gaps.length > 3);
  let pinned = 0, midFrac = [], distinct = [], ppErr = [], baseErr = [], endErr = [], zcErr = [], corr = [], rmse = [], ptsPerTooth = [];
  for (const g of gaps) {
    const v = Array.from(g.v), lo = Math.min(...v), hi = Math.max(...v), pp = hi - lo, nb = (g.pre.pp + g.post.pp) / 2, nbMean = (g.pre.mean + g.post.mean) / 2;
    midFrac.push(v.filter(x => x > lo + 0.1 * pp && x < hi - 0.1 * pp).length / v.length);
    distinct.push(new Set(v.map(x => x.toFixed(3))).size);
    ppErr.push(Math.abs(pp - nb) / nb); baseErr.push(Math.abs((lo + hi) / 2 - nbMean) / nb);
    ptsPerTooth.push((v.length - 1) / (Math.round((g.ang[g.ang.length - 1] - g.ang[0]) / P)));
    // continuity at both real edges: synthetic endpoint = measured voltage at the real tooth edge
    const sL = CKP.interp(g.ang[0], r.fill.ang, r.fill.edges), sR = CKP.interp(g.ang[g.ang.length - 1], r.fill.ang, r.fill.edges);
    if (g.pinned[0]) endErr.push(Math.abs(v[0] - data[Math.round(sL)]) / nb); if (g.pinned[1]) endErr.push(Math.abs(v[v.length - 1] - data[Math.round(sR)]) / nb); pinned += g.pinned.filter(Boolean).length;
    // zero-crossing alignment: at every synthetic tooth edge (multiples of the pitch inside the gap) the lobe crosses the VR bias
    for (let k = 32; k < v.length - 1; k += 32) zcErr.push(Math.abs(v[k] - bias) / nb);
    // shape vs neighbouring real teeth (Pearson correlation of each synthetic tooth with the real tooth before the gap)
    const s0 = CKP.interp(g.ang[0] - P, r.fill.ang, r.fill.edges), s1 = CKP.interp(g.ang[0], r.fill.ang, r.fill.edges), ref = [];
    for (let q = 0; q <= 32; q++) ref.push(data[Math.round(s0 + q / 32 * (s1 - s0))]);
    for (let m = 0; m < (v.length - 1) / 32; m++) { const seg = v.slice(m * 32, m * 32 + 33); const ma = seg.reduce((a, b) => a + b) / 33, mb = ref.reduce((a, b) => a + b) / 33; let sab = 0, saa = 0, sbb = 0; for (let q = 0; q <= 32; q++) { sab += (seg[q] - ma) * (ref[q] - mb); saa += (seg[q] - ma) ** 2; sbb += (ref[q] - mb) ** 2; } corr.push(sab / Math.sqrt(saa * sbb)); }
    if (truth) { let se = 0; for (let q = 0; q < v.length; q++) { const s = CKP.interp(g.ang[q], r.fill.ang, r.fill.edges), i0 = Math.floor(s), f = s - i0, tv = truth[i0] + f * (truth[i0 + 1] - truth[i0]); se += (v[q] - tv) ** 2; } rmse.push(Math.sqrt(se / v.length) / nb); }
  }
  const mx = a => Math.max(...a), mn = a => Math.min(...a), md = a => a.slice().sort((x, y) => x - y)[a.length >> 1], p = x => (x * 100).toFixed(1) + ' %';
  chk(`${name}: points per synthetic tooth`, mn(ptsPerTooth) + '–' + mx(ptsPerTooth), '32 (smooth, not a 4-point rectangle)', mn(ptsPerTooth) >= 16);
  chk(`${name}: intermediate (non-rail) values`, 'min ' + p(mn(midFrac)) + ' of points between 10–90 % · ≥' + mn(distinct) + ' distinct levels', '> 30 %, > 20 levels (square = 0 %, 2 levels)', mn(midFrac) > 0.3 && mn(distinct) > 20);
  chk(`${name}: peak-to-peak vs neighbouring real teeth`, 'median ' + p(md(ppErr)) + ', max ' + p(mx(ppErr)), '< 10 % median, < 25 % max', md(ppErr) < 0.10 && mx(ppErr) < 0.25);
  chk(`${name}: DC baseline vs neighbouring real teeth`, 'max ' + p(mx(baseErr)) + ' of p-p', '< 10 %', mx(baseErr) < 0.10);
  chk(`${name}: continuity at real crossing edges`, pinned + '/' + 2 * gaps.length + ' edges are true crossings, max ' + p(mx(endErr)) + ' of p-p', '< 5 %', mx(endErr) < 0.05);
  chk(`${name}: zero crossing at each synthetic tooth edge`, 'median ' + p(md(zcErr)) + ', max ' + p(mx(zcErr)) + ' of p-p from bias', '< 10 % max', mx(zcErr) < 0.10);
  chk(`${name}: lobe shape/phase vs real tooth (correlation)`, 'min r = ' + mn(corr).toFixed(4) + ', median ' + md(corr).toFixed(4), '> 0.95 (same polarity & phase)', mn(corr) > 0.95);
  if (truth) chk(`${name}: vs ground-truth teeth (RMSE / p-p)`, 'median ' + p(md(rmse)) + ', max ' + p(mx(rmse)), '< 8 % max', mx(rmse) < 0.08);
  return gaps;
}
/* 1. Ground-truth analog VR: identical 60-2 VR waveform generated twice — with and without the 2 missing teeth */
{
  const fs_ = 500000, dur = 0.6, n = Math.round(fs_ * dur), rpm = 800, deg = t => rpm * 6 * t + 0.4 * Math.sin(2 * Math.PI * 13 * t), vr = new Float32Array(n), full = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = deg(i / fs_), w = ((a % 360) + 360) % 360, tooth = Math.floor(w / 6), ph = (w - tooth * 6) / 6, y = 2.5 + 2.2 * Math.sin(2 * Math.PI * ph) + 0.02 * Math.sin(i * 1.7); full[i] = y; vr[i] = tooth >= 58 ? 2.5 + 0.02 * Math.sin(i * 1.7) : y; }
  const cap = { dt: 1 / fs_, n, tStart: 0, fileName: 'gt.mat', channels: [{ name: 'A', data: vr }], meta: { notices: [] } };
  const { r, conv, cls } = analyse(cap, ['CKP'], ['analog']);
  chk('GT VR: classified / converted', cls[0].type + ' · ' + conv.join(''), 'analog → CKP-O', cls[0].type === 'analog' && /CKP-O/.test(conv.join('')) && !r.error);
  vrStats('GT VR', vr, r, full);
}
/* 2. Real-shape analog VR CKP (6.0L Power Stroke® style capture, sinusoid-derivative teeth + gap lobe) */
for (const f of ['ps60-running-cyl6-weak.mat', 'ps60-cranking-cyl3-weak.mat']) {
  const cap = await ICP.parseMat(ab('/workspace/scope-analyzer-test/' + f), f), roles = cap.channels.map((c, i) => i === 0 ? 'CKP' : 'Unused');
  const { r, cls } = analyse(cap, roles, cap.channels.map(() => 'auto'));
  chk(`${f}: Ch A auto type`, cls[0].type + (r.error ? ' ERR ' + r.error : ', ' + r.wheel.label + ', ' + r.fill.syn.length + ' syn'), 'analog, 60-2', cls[0].type === 'analog' && !r.error);
  vrStats(f.replace('.mat', ''), cap.channels[0].data, r, null);
}
/* 3. Digital Hall CKP: square pulses unchanged (only the two logic levels, sharp corners) */
{
  const cap = await ICP.parseMat(ab('/workspace/ckp-cmp-test/ckp-cmp-sync.mat'), 'ckp-cmp-sync.mat'), roles = ['CKP', 'Intake CMP', 'Exhaust CMP', 'Firing Sync'];
  const { r, ac, cls } = analyse(cap, roles, cap.channels.map(() => 'auto'));
  chk('Hall: Ch A auto type, not converted', cls[0].type + ', analogSrc ' + !!ac.channels[0].analogSrc, 'digital, false', cls[0].type === 'digital' && !ac.channels[0].analogSrc);
  // same construction as K.renderStack's digital branch (unchanged)
  const dg = r.digs[0], hiV = dg.lv.H, loV = dg.lv.L, ys = new Set(); let corners = 0;
  r.fill.syn.forEach(sy => { const act = r.wheel.polarity === 'falling' ? [hiV, loV] : [loV, hiV], xs = [sy.act - 0.5, sy.act, sy.act, sy.edge, sy.edge, sy.edge + 0.5], yy = [act[1], act[1], act[0], act[0], act[1], act[1]]; yy.forEach(v => ys.add(v)); if (xs[1] === xs[2] && xs[3] === xs[4]) corners++; });
  chk('Hall: synthetic teeth are 2-level square pulses', ys.size + ' levels (' + [...ys].map(v => v.toFixed(2)).join(' / ') + ' V), ' + corners + '/' + r.fill.syn.length + ' vertical edges', '2 levels, all vertical', ys.size === 2 && corners === r.fill.syn.length);
  const html2 = html.slice(html.indexOf('K.renderStack = function'), html.indexOf('K.tipStack = function'));
  chk('Hall: renderStack digital branch preserved verbatim', 'square branch ' + (html2.includes("xs.push(a1 - 0.5, a1, a1, a2, a2, a2 + 0.5); ys.push(act[1], act[1], act[0], act[0], act[1], act[1])") ? 'present' : 'MISSING') + ', VR branch gated on analogSrc ' + /analogSrc[\s\S]*analogGapTeeth/.test(html2), 'present / true', html2.includes("xs.push(a1 - 0.5, a1, a1, a2, a2, a2 + 0.5); ys.push(act[1], act[1], act[0], act[0], act[1], act[1])") && /analogSrc[\s\S]*analogGapTeeth/.test(html2));
}
/* 4. Strict CSP hygiene of the new code */
const fn = html.slice(html.indexOf('function analogGapTeeth'), html.indexOf('function toothRpm'));
chk('New code: no eval / new Function / external URLs', /eval\(|new Function|https?:\/\//.test(fn) ? 'found' : 'clean', 'clean', !/eval\(|new Function|https?:\/\//.test(fn));
console.log(out.join('\n')); console.log(`\n${out.length - fails}/${out.length} checks passed`); process.exit(fails ? 1 : 0);

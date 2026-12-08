// Tab 2 verification: runs the exact <script id="icp-engine"> + <script id="ckp-engine"> blocks from index.html in Node.
import fs from 'fs';
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
for (const id of ['icp-engine', 'ckp-engine', 'ps-engine']) { const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>')); new Function(m[1])(); }
const { ICP, CKP, PS } = globalThis, F = '/workspace/ckp-cmp-test/';
let fails = 0; const out = [];
function chk(label, got, ref, ok) { if (!ok) fails++; out.push(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(44)} got ${got}  |  ref ${ref}`); }
const near = (a, b, t) => Math.abs(a - b) <= t;
const buf = fs.readFileSync(F + 'ckp-cmp-sync.mat'); const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
let t = performance.now(); const cap = await ICP.parseMat(ab, 'ckp-cmp-sync.mat'); const parseMs = performance.now() - t;
const lens = cap.channels.map(c => c.data.length), views = cap.channels.every(c => c.data instanceof Float32Array && c.data.buffer === ab);
out.push(`File ${(buf.length / 1048576).toFixed(2)} MiB (${(buf.length / 1e6).toFixed(2)} MB) · parse ${parseMs.toFixed(0)} ms · zero-copy Float32Array views: ${views} · notices: ${JSON.stringify(cap.meta.notices)}`);
chk('Ch D truncated read', lens[3].toLocaleString() + ' samples, no throw', '4,999,907', lens[3] === 4999907 && lens[0] === 5000004 && cap.meta.notices.length > 0);
chk('Sample rate / duration', (1 / cap.dt / 1e6).toFixed(3) + ' MS/s / ' + (cap.n * cap.dt).toFixed(3) + ' s', '1 MHz / 5.0 s', near(cap.dt, 1e-6, 1e-12) && near(cap.n * cap.dt, 5, 0.01));
t = performance.now();
const feats = cap.channels.map(c => { const lv = CKP.levels(c.data); return CKP.features(CKP.digitize(c.data, { lo: lv.lo, hi: lv.hi, minw: 30 }), c.data.length, cap.dt, lv); });
const roles = CKP.guessRoles(feats);
const r = CKP.analyze(cap, roles, {}); const anaMs = performance.now() - t;
out.push(`Role auto-guess + analysis ${anaMs.toFixed(0)} ms`);
chk('Role auto-guess A/B/C/D', roles.join(' / '), 'CKP / CMP / CMP / Firing Sync', roles[0] === 'CKP' && /CMP/.test(roles[1]) && /CMP/.test(roles[2]) && roles[3] === 'Firing Sync');
const w = r.wheel, s = r.speed;
chk('Ch A wheel', w.label + ' (' + w.polarity + ' edges)', '60-2 Hall', w.label === '60-2' && w.polarity === 'falling');
chk('Ch A gaps', s.gaps, 71, s.gaps === 71);
chk('Ch A crank revs', s.revs.toFixed(2), 71.3, near(s.revs, 71.3, 0.05));
chk('Falling-edge gap ratio', w.fall.gapRatio.toFixed(3) + '× (1st tooth ' + w.fall.postRatio.toFixed(3) + '×)', '3.00×', near(w.fall.gapRatio, 3, 0.02));
chk('Rising-edge 1st tooth wide → warning', 'gap ' + w.rise.gapRatio.toFixed(2) + '×, 1st tooth ' + w.rise.postRatio.toFixed(2) + '× (' + (3 - w.rise.gapRatio).toFixed(2) + ' tooth early) warn=' + !!w.warning, '~0.3 tooth early, banner', !!w.warning && w.rise.postRatio > 1.1 && w.rise.gapRatio < 2.85);
chk('Cranking start-up RPM', 'per-tooth min ' + s.toothMin.toFixed(1) + ', first rev ' + s.firstRevRpm.toFixed(0), '75–220', near(s.toothMin, 75, 1.5) && near(s.firstRevRpm, 222, 5));
chk('Flare peak RPM', s.toothMax.toFixed(1) + ' @ ' + s.toothMaxT.toFixed(2) + ' s', '1,389', near(s.toothMax, 1389, 1));
chk('Median idle RPM (t > ' + r.idleT0.toFixed(2) + ' s)', s.idleMedian.toFixed(1), 802, near(s.idleMedian, 802, 1));
const ref = { 104: 0, 284: 0, 463: 0, 643: 0 };
for (const c of r.cams) {
  const fg = c.groups.filter(g => g.type === 'fall'), m = fg.map(g => g.med), sp = m.slice(1).map((v, i) => v - m[i]), stab = Math.max(...fg.map(g => g.stab));
  chk(`${c.name} falling edges / 720°`, fg.length + ' at ' + m.map(v => v.toFixed(1)).join(', ') + '°', '4 at ~104, 284, 463, 643', fg.length === 4 && [104, 284, 463, 643].every((v, i) => near(m[i], v, 1.5)));
  chk(`${c.name} spacing / stability`, 'spacing ' + sp.map(v => v.toFixed(1)).join('/') + '°, ±' + stab.toFixed(2) + '°', '180° apart, ±0.5° (phasers parked)', sp.every(v => near(v, 180, 1.5)) && stab <= 0.7);
}
const bfall = r.cams[0].groups.filter(g => g.type === 'fall').map(g => g.med), cfall = r.cams[1].groups.filter(g => g.type === 'fall').map(g => g.med);
chk('Ch B vs Ch C falling offset', 'median ' + r.camOffset.fall.median.toFixed(2) + '° (per-edge max |Δ| of medians ' + Math.max(...bfall.map((v, i) => Math.abs(v - cfall[i]))).toFixed(2) + '°)', 'within ~1°', Math.abs(r.camOffset.fall.median) <= 1.1 && bfall.every((v, i) => Math.abs(v - cfall[i]) <= 2));
const f = r.firingSummary;
chk('Ch D sync pulses', f.n + ' every ' + f.spacing.toFixed(1) + '°', '35 every 720°', f.n === 35 && near(f.spacing, 720, 2));
chk('Ch D spark at idle', f.sparkIdle.toFixed(1) + '° = ' + CKP.toothLabel(f.sparkIdle, 6), '~476° (tooth 80 + 2°)', near(f.sparkIdle, 476, 1) && Math.floor(f.sparkIdle / 6) + 1 === 80);
chk('Ch D dwell first → last', f.dwellFirst.toFixed(2) + ' → ' + f.dwellLast.toFixed(2) + ' ms', '5.7 → 2.96 ms', near(f.dwellFirst, 5.7, 0.02) && near(f.dwellLast, 2.96, 0.01));
chk('Estimated cylinders', r.cyl, 4, r.cyl === 4);
chk('Filled-CKP idle speed dips', r.dips.map(d => d.toFixed(0)).join(', ') + '°', '135, 315, 495, 675°', [135, 315, 495, 675].every((v, i) => near(r.dips[i], v, 3)));
chk('Ch D spark before 495° dip', f.toNextDip.toFixed(1) + '° before ' + f.nextDip.toFixed(0) + '°', '~19°', near(f.toNextDip, 19, 1.5) && near(f.nextDip, 495, 3));
// filled tooth table identical to proven Python table
const mine = CKP.toothTableCsv(r).trim().split('\n'), refT = fs.readFileSync(F + 'ckp-filled-tooth-table.csv', 'utf8').trim().split('\n');
let md = 0, mism = 0, rpmd = 0; for (let i = 1; i < Math.min(mine.length, refT.length); i++) { const a = mine[i].split(','), b = refT[i].split(','); md = Math.max(md, Math.abs(a[1] - b[1])); for (const k of [0, 2, 3, 4, 5, 6]) if (a[k] !== b[k]) mism++; if (a[7] !== 'nan') rpmd = Math.max(rpmd, Math.abs(a[7] - b[7])); }
chk('Filled tooth table vs proven CSV', `${mine.length - 1} rows, ${r.fill.syn.length} synthetic, max Δt ${(md * 1e6).toFixed(2)} µs, ${mism} field mismatches, max ΔRPM ${rpmd.toFixed(1)}`, `${refT.length - 1} rows (build.py)`, mine.length === refT.length && mism === 0 && md <= 1.5e-6);
// false gap dip removed
const rawMin = Math.min(...Array.from(r.profRaw).filter(isFinite)), filMin = Math.min(...r.prof);
chk('Gap artifact removed by fill', `raw-CKP min ${rawMin.toFixed(0)} RPM vs filled min ${filMin.toFixed(0)} RPM`, 'false dip gone', rawMin < filMin - 200);
// ---- NEW (generic / undocumented-engine tools on Tab 2) ----
out.push('\n--- new generic tools ---');
{
  const st = await ICP.parseMatFile(await fs.openAsBlob(F + 'ckp-cmp-sync.mat'), { name: 'ckp-cmp-sync.mat' });
  let same = st.n === cap.n && st.dt === cap.dt && st.channels.every((c, i) => { const a = cap.channels[i].data; if (a.length !== c.data.length) return false; for (let k = 0; k < a.length; k += 997) if (a[k] !== c.data[k]) return false; return a[a.length - 1] === c.data[a.length - 1]; });
  chk('[new] Blob.slice streaming loader == buffer parser', `identical ${same}, ${(st.meta.sampleBytes / 1048576).toFixed(1)} MB Float32 samples, ${st.loadMs.toFixed(0)} ms`, 'identical, no whole-file buffer', same && st.channels.every(c => c.data instanceof Float32Array));
  const lr = await ICP.parseMatFile(await fs.openAsBlob(F + 'ckp-cmp-sync.mat'), { name: 'x', mode: 'lowram' });
  const rl = CKP.analyze(lr, ['CKP', 'Intake CMP', 'Exhaust CMP', 'Firing Sync'], {});
  chk('[new] Low-RAM min/max decimation still analyzes', `${(lr.meta.lowRam.fsOut / 1e3).toFixed(0)} kS/s, saved ${(lr.meta.lowRam.savedBytes / 1048576).toFixed(0)} MB, wheel ${rl.wheel.label}, idle ${rl.speed.idleMedian.toFixed(0)} RPM, spark ${rl.firingSummary.sparkIdle.toFixed(1)}°`, '60-2, ≈802 RPM, ≈475.9°', rl.wheel.label === '60-2' && near(rl.speed.idleMedian, r.speed.idleMedian, 3) && near(rl.firingSummary.sparkIdle, r.firingSummary.sparkIdle, 0.5));
  const types = cap.channels.map(c => PS.classify(c.data).type).join(',');
  chk('[new] Analog/Digital auto-detect (4 Hall/digital ch)', types, 'digital ×4', types === 'digital,digital,digital,digital');
  const grp = r.cams[0].groups.find(g => g.type === 'fall'), d = PS.genericDrift(grp, r.wheel.pitch);
  chk('[new] Rotation overlay sync-drift (stable wheel)', `${d.n} cycles, range ${d.rangeDeg.toFixed(2)}°, shifting=${d.shifting}`, 'no drift flag', d.n >= 30 && !d.shifting);
  const sl = PS.sliceByAngle(cap.channels[0].data, r.fill.ang, r.fill.edges, r.cycles.map(c => c.a0 + grp.med), -30, 30, 0.25, 0);
  chk('[new] Rotation overlay slices', `${sl.slices.length} rotations × ${sl.slices[0].length} pts`, '≈ cycles × 241', sl.slices.length === r.cycles.length && sl.slices[0].length === 241);
  const pb = PS.genericBalance(r, { cyl: 4, order: [1, 3, 4, 2], theta1: r.firingSummary.nextDip, mode: 'running', window: [r.idleT0, 99] });
  chk('[new] Power balance (running, #1 = firing-sync dip)', pb.stats.perCyl.map(p => '#' + p.cyl + ' ' + p.pct.toFixed(0) + '%').join(' '), '4 cylinders, mean 100 %', pb.stats.perCyl.length === 4 && near(PS.mean(pb.stats.perCyl.map(p => p.pct)), 100, 0.01) && pb.guard.level === 'ok');
  const rc = PS.genericBalance(r, { cyl: 4, order: [1, 3, 4, 2], theta1: r.firingSummary.nextDip, mode: 'cranking', window: [r.idleT0, 99] });
  chk('[new] Relative compression guard on running capture', rc.guard.level + ': ' + rc.guard.text.slice(0, 66) + '…', 'running-engine warning', rc.guard.level === 'err' && /only works on a cranking engine, not running/.test(rc.guard.text));
  // generic tools on an undocumented-engine style analog capture (synthetic 60-2 VR, cylinder #3 weak while cranking)
  const ps = await ICP.parseMatFile(await fs.openAsBlob('/workspace/scope-analyzer-test/ps60-cranking-cyl3-weak.mat'), { name: 'ps' });
  const ad = PS.genericAtoD(ps, { ckp: 0, cmp: 1, digCkp: 2, digCmp: 3, teeth: 60, missing: 2 });
  chk('[new] Generic analog→digital vs real digital', `CKP-O Δ ${ad.ckpOCompare.deg.toFixed(4)}° (${ad.ckpOCompare.edge}), CMP-O Δ ${ad.cmpOCompare.deg.toFixed(4)}°`, '< 0.1°', ad.ckpOCompare.deg < 0.1 && ad.cmpOCompare.deg < 0.1);
  const roles2 = ['CKP', 'Intake CMP', 'Unused', 'Unused'], ac = PS.analogToDigitalCap(ps, roles2, ['auto', 'auto', 'auto', 'auto']), rr = CKP.analyze(ac.cap, roles2, {}), fg = rr.cams && rr.cams[0] && rr.cams[0].groups.find(g => g.type === 'fall');
  const sync = fg ? PS.genericBalance(rr, { cyl: 8, order: [1, 2, 7, 3, 4, 5, 6, 8], theta1: PS.mod(fg.med + 540, 720), mode: 'cranking' }) : null;
  chk('[new] Analog VR → Tab 2 engine: rel. compression (cam edge + offset)', sync ? ac.conv.join(' · ') + ' · ' + sync.stats.perCyl.map(p => '#' + p.cyl + ' ' + p.pct.toFixed(0)).join(' ') + ' → weak ' + sync.stats.weak : rr.error, 'weak #3', !!sync && sync.stats.weak.length === 1 && sync.stats.weak[0] === 3);
}
console.log(out.join('\n')); console.log(`\n${fails ? fails + ' FAILURE(S)' : 'ALL TAB 2 CHECKS PASSED'} (${out.filter(l => /^(PASS|FAIL)/.test(l)).length} checks)`); process.exit(fails ? 1 : 0);

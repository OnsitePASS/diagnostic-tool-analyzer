// Tab 4 (Ford Power Stroke®) verification: runs the exact engine blocks from index.html in Node against synthetic
// Vol. 1-rule captures in /workspace/scope-analyzer-test/ (test files only, never deployed).
import fs from 'fs';
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
for (const id of ['icp-engine', 'ckp-engine', 'ws-engine', 'ps-engine']) { const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>')); new Function(m[1])(); }
const { ICP, PS } = globalThis, D = '/workspace/scope-analyzer-test/';
let fails = 0, n = 0; const out = [];
function chk(g, label, got, ref, ok) { n++; if (!ok) fails++; out.push(`${ok ? 'PASS' : 'FAIL'}  [${g}] ${label.padEnd(50)} got ${got}  |  expect ${ref}`); }
const near = (a, b, t) => Math.abs(a - b) <= t;
const load = async f => ICP.parseMatFile(await fs.openAsBlob(D + f), { name: f });
const run = (cap, eng, extra) => PS.analyze(cap, Object.assign({ engine: eng, roles: PS.autoRoles(cap).roles }, extra || {}));

// engine list
chk('engines', 'selector names (exact)', PS.ENGINES.map(e => e.name).join(' | '), '7 Power Stroke® names', PS.ENGINES.map(e => e.name).join('|') === '7.3L Power Stroke®|6.0L Power Stroke®|6.4L Power Stroke®|6.7L Power Stroke®|4.5L Power Stroke®|3.0L Power Stroke®|3.3L Power Stroke®');
chk('engines', 'active logic only 6.0 / 6.4 / 4.5', PS.ENGINES.filter(e => e.active).map(e => e.id).join(','), '6.0,6.4,4.5', PS.ENGINES.filter(e => e.active).map(e => e.id).join(',') === '6.0,6.4,4.5');
const pend = PS.analyze({ channels: [], dt: 1e-5, tStart: 0, n: 0 }, { engine: '6.7' }); chk('engines', 'pending engine returns documentation-pending', String(pend.pending), 'true', pend.pending === true);

// 1. known-good 6.0L cranking (analog + digital)
const kg = await load('ps60-cranking-cyl3-weak.mat'), ar = PS.autoRoles(kg), r = run(kg, '6.0');
chk('roles', 'auto roles / signal types', ar.roles.join(',') + ' · ' + ar.types.join(','), 'CKP,CMP,CKP-O,CMP-O · analog,analog,digital,digital', ar.roles.join(',') === 'CKP,CMP,CKP-O,CMP-O' && ar.types.join(',') === 'analog,analog,digital,digital');
chk('6.0 KG', 'CMP falling crossing reads', r.reading.R.toFixed(2) + ' → ' + (r.reading.pass ? 'PASS' : 'FAULT'), 'tooth 11.0, PASS (±1)', near(r.reading.R, 11, 0.05) && r.reading.pass);
chk('6.0 KG', 'every cycle reads 11.0', r.readings.map(x => x.R.toFixed(2)).join(' '), 'all 11.00', r.readings.length >= 5 && r.readings.every(x => near(x.R, 11, 0.05)));
chk('6.0 KG', '60-2 gap ratio / CKP polarity', r.ck.gapRatio.toFixed(2) + ' / ' + (r.ck.pol > 0 ? 'normal' : 'reversed'), '≈3.0 / normal', near(r.ck.gapRatio, 3, 0.2) && r.ck.pol === 1);
chk('6.0 KG', 'mode auto (cranking) / RPM', r.mode + ' · ' + r.rpm.toFixed(0) + ' RPM', 'cranking < 450', r.mode === 'cranking' && r.rpm < 450);
// TDC map: CMP crossing = TDC #7, then 3 4 5 6 8 1 2 every 90°
const seq = r.tdc.slice(0, 16).map(e => e.cyl).join('');
const k7 = r.tdc.findIndex(e => e.cyl === 7 && Math.abs(e.t - r.readings[0].t) < 0.01);
chk('6.0 KG', 'TDC #7 at the CMP crossing; dip sequence', 'Δt ' + (k7 >= 0 ? ((r.tdc[k7].t - r.readings[0].t) * 1e3).toFixed(2) + ' ms' : 'n/a') + ', seq ' + r.tdc.slice(k7, k7 + 8).map(e => e.cyl).join('-'), '≈0 ms, 7-3-4-5-6-8-1-2', k7 >= 0 && r.tdc.slice(k7, k7 + 8).map(e => e.cyl).join('-') === '7-3-4-5-6-8-1-2');
const c1 = r.tdc.filter(e => e.cyl === 1), sp = c1.slice(1).map((e, i) => PS.gAt(r.model, PS.sAt(r.model, e.g)) - c1[i].g);
chk('6.0 KG', 'Cylinder #1 TDC every 720° (120 teeth)', sp.map(v => v.toFixed(1)).join(' '), '120.0', sp.length >= 3 && sp.every(v => near(v, 120, 1e-6)));
// relative compression (weak #3)
chk('rel comp', 'weakest cylinder detected', r.stats.perCyl.map(p => '#' + p.cyl + ' ' + p.pct.toFixed(0) + '%').join(' '), '#3 ≈ 50 %, others 100 %', r.stats.weak.length === 1 && r.stats.weak[0] === 3 && near(r.stats.perCyl.find(p => p.cyl === 3).pct, 50, 4));
// A -> D
chk('A→D', 'CKP-O synth vs real (gap polarity auto)', `${r.ckpOCompare.n}/${r.ckpOCompare.of} teeth, median ${r.ckpOCompare.deg.toFixed(4)}° (${r.ckpOCompare.us.toFixed(2)} µs), max ${r.ckpOCompare.maxDeg.toFixed(4)}°, gap ${r.ckpO.gapLevel}`, '< 0.1°, gap LOW (real capture style)', r.ckpOCompare.deg < 0.1 && r.ckpOCompare.maxDeg < 0.1 && r.ckpO.gapLevel === 'low' && r.ckpOCompare.n >= r.ckpOCompare.of - 2);
chk('A→D', 'CMP-O HIGH→LOW at the analog falling crossing', `${r.cmpOCompare.n} events, median ${r.cmpOCompare.deg.toFixed(4)}° (${r.cmpOCompare.us.toFixed(1)} µs), max ${r.cmpOCompare.maxDeg.toFixed(4)}°, ${r.cmpOCompare.edge}`, '< 0.1°, falling', r.cmpOCompare.deg < 0.1 && r.cmpOCompare.maxDeg < 0.1 && !r.cmpOCompare.inverted);
// CKP-O long-LOW gap rule & CMP-O shape on the synthesized arrays
{ const s = r.ckpO.data, C = r.ck.centers, g = r.ck.gaps[1], mid = Math.round((C[g] + C[g + 1]) / 2); let lowRun = 0; for (let i = Math.ceil(r.ck.negEnd[g]) + 1; i < C[g + 1] - 1; i++) if (s[i] < 2.5) lowRun++;
  chk('A→D', 'synth CKP-O holds one long state across the gap', `level ${s[mid] > 2.5 ? 'HIGH' : 'LOW'} for ${(lowRun / r.ck.pitchS[g - 3] * 6).toFixed(1)}° of gap`, 'LOW (matches capture), ≈ 2.5 teeth', s[mid] < 2.5 && lowRun / r.ck.pitchS[g - 3] > 2);
  const hi = PS.synthCkpO(r.ck, kg.n, { gapLevel: 'high' }).data; chk('A→D', 'CKP-O Vol. 1 convention toggle (long HIGH gap)', hi[mid] > 2.5 ? 'HIGH' : 'LOW', 'HIGH', hi[mid] > 2.5);
  const e0 = r.cm.events[1], c = r.cmpO.data; chk('A→D', 'synth CMP-O: HIGH over + lobe, LOW right after crossing', `before ${c[Math.floor(e0.s) - 5]} / after ${c[Math.ceil(e0.s) + 5]}`, '5 / 0', c[Math.floor(e0.s) - 5] === 5 && c[Math.ceil(e0.s) + 5] === 0); }
// inverted real digital CKP-O (gap HIGH) is auto-detected
{ const c2 = Object.assign({}, kg, { channels: kg.channels.map((ch, i) => i === 2 ? Object.assign({}, ch, { data: Float32Array.from(ch.data, v => 5 - v) }) : ch) }), r2 = run(c2, '6.0', { roles: ar.roles });
  chk('A→D', 'inverted real CKP-O auto-detected', `gap ${r2.ckpO.gapLevel}, edge ${r2.ckpOCompare.edge}, ${r2.ckpOCompare.deg.toFixed(4)}°`, 'gap HIGH, falling, < 0.1°', r2.ckpO.gapLevel === 'high' && r2.ckpOCompare.edge === 'falling' && r2.ckpOCompare.deg < 0.1);
  const c3 = Object.assign({}, kg, { channels: kg.channels.map((ch, i) => i === 3 ? Object.assign({}, ch, { data: Float32Array.from(ch.data, v => 5 - v) }) : ch) }), r3 = run(c3, '6.0', { roles: ar.roles });
  chk('A→D', 'inverted real CMP-O auto-detected', `${r3.cmpOCompare.edge}, ${r3.cmpOCompare.deg.toFixed(4)}°`, 'rising (inverted), < 0.1°', r3.cmpOCompare.inverted && r3.cmpOCompare.deg < 0.1); }
// digital-only analysis (CKP-O + CMP-O as timing source) agrees
{ const r4 = PS.analyze(kg, { engine: '6.0', roles: ['Unused', 'Unused', 'CKP-O', 'CMP-O'] }); chk('digital', 'CKP-O + CMP-O only (no analog)', r4.error || r4.reading.R.toFixed(2) + ' ' + (r4.reading.pass ? 'PASS' : 'FAULT'), 'tooth 11.0 PASS', !r4.error && near(r4.reading.R, 11, 0.1) && r4.reading.pass); }
// reference waveform
{ const ref = PS.reference(PS.engine('6.0')); chk('reference', '6.0L KG reference: crossing in green window', `crossing ${ref.cross}° · window ${ref.win.join('…')}° · ${ref.marks.length} numbered teeth · "${ref.label}"`, '−60° within −66…−54°', ref.cross >= ref.win[0] && ref.cross <= ref.win[1] && ref.label === 'Reference (Vol. 1 Guide)');
  let zc = NaN; for (let i = 1; i < ref.xs.length; i++) if (ref.cmp[i - 1] > 0 && ref.cmp[i] <= 0) { zc = ref.xs[i]; break; } chk('reference', 'synthesised CMP falls through 0 at tooth 11', zc.toFixed(2) + '°', '−60.00°', near(zc, -60, 0.15));
  const r45 = PS.reference(PS.engine('4.5')); chk('reference', '4.5L reference crossing at tooth 21', r45.cross + '°', '−120°', r45.cross === -120); }

// 2. 4.5L with PCM bias
const r45 = run(await load('ps45-cranking-bias.mat'), '4.5');
chk('4.5 KG', 'CMP crossing reads', r45.reading.R.toFixed(2) + ' → ' + (r45.reading.pass ? 'PASS' : 'FAULT'), 'tooth 21.0, PASS', near(r45.reading.R, 21, 0.05) && r45.reading.pass);
chk('4.5 KG', 'PCM bias removed (≈3.0 V CMP / ≈1.5 V CKP)', `CMP ${r45.bias.cmp.toFixed(2)} V, CKP ${r45.bias.ckp.toFixed(2)} V, notice ${r45.notices.some(x => x.code === 'bias')}`, '3.0 / 1.5, flagged', near(r45.bias.cmp, 3, 0.05) && near(r45.bias.ckp, 1.5, 0.05) && r45.notices.some(x => x.code === 'bias'));
chk('4.5 KG', 'V6 TDC every 120°, sequence 1-2-5-6-3-4', (() => { const k = r45.tdc.findIndex(e => e.cyl === 1 && Math.abs(e.t - r45.readings[0].t) < 0.01); return r45.tdc.slice(k, k + 6).map(e => e.cyl).join('-'); })(), '1-2-5-6-3-4', (() => { const k = r45.tdc.findIndex(e => e.cyl === 1 && Math.abs(e.t - r45.readings[0].t) < 0.01); return k >= 0 && r45.tdc.slice(k, k + 6).map(e => e.cyl).join('-') === '1-2-5-6-3-4' && near(r45.tdc[k + 1].g - r45.tdc[k].g, 20, 1e-9); })());
chk('4.5 KG', 'relative compression weak cylinder', r45.stats.perCyl.map(p => '#' + p.cyl + ' ' + p.pct.toFixed(0) + '%').join(' '), '#5 ≈ 50 %', r45.stats.weak.join() === '5');

// 3. timing faults ±2 teeth
const rr = run(await load('ps60-retarded-t13.mat'), '6.0'), ra = run(await load('ps60-advanced-t9.mat'), '6.0');
chk('fault', 'retarded (+2 teeth) → tooth 13 fault alert', rr.reading.R.toFixed(2) + ' · ' + rr.reading.verdict.slice(0, 64) + '…', '13.0 FAULT, CKP retarded', near(rr.reading.R, 13, 0.05) && !rr.reading.pass && /RETARDED/.test(rr.reading.verdict) && rr.notices[0].code === 'timing');
chk('fault', 'advanced (−2 teeth) → tooth 9 fault alert', ra.reading.R.toFixed(2) + ' · ' + ra.reading.verdict.slice(0, 64) + '…', '9.0 FAULT, CKP advanced', near(ra.reading.R, 9, 0.05) && !ra.reading.pass && /ADVANCED/.test(ra.reading.verdict));
chk('fault', 'deviation in crank degrees', rr.reading.devDeg.toFixed(1) + '° / ' + ra.reading.devDeg.toFixed(1) + '°', '+12° / −12°', near(rr.reading.devDeg, 12, 0.5) && near(ra.reading.devDeg, -12, 0.5));
// boundary: ±1 tooth passes (shift the KG reading by exactly 1 tooth of nominal)
{ const e = Object.assign({}, PS.engine('6.0')); chk('fault', '±1 tooth window edges', `12.0 → ${Math.abs(12 - e.nominal) <= e.tol ? 'PASS' : 'FAULT'}, 12.6 → ${Math.abs(12.6 - e.nominal) <= e.tol ? 'PASS' : 'FAULT'}`, 'PASS / FAULT', Math.abs(12 - e.nominal) <= e.tol && Math.abs(12.6 - e.nominal) > e.tol); }

// 4. inverted CMP polarity
const ri = run(await load('ps60-inverted-cmp.mat'), '6.0');
chk('polarity', 'inverted CMP still reads tooth 11.0', ri.reading.R.toFixed(2) + ' ' + (ri.reading.pass ? 'PASS' : 'FAULT'), '11.0 PASS', near(ri.reading.R, 11, 0.05) && ri.reading.pass);
chk('polarity', 'inverted CMP flagged', ri.notices.filter(x => x.code === 'cmpPol').length ? 'cmpPol: ' + ri.notices.find(x => x.code === 'cmpPol').text.slice(0, 50) + '…' : 'none', 'reversed polarity notice', ri.cm.pol === -1 && ri.notices.some(x => x.code === 'cmpPol'));
{ const c5 = Object.assign({}, kg, { channels: kg.channels.map((ch, i) => i === 0 ? Object.assign({}, ch, { data: Float32Array.from(ch.data, v => -v) }) : ch) }), r5 = run(c5, '6.0', { roles: ar.roles });
  chk('polarity', 'inverted CKP detected, timing unchanged', `${r5.ck.pol < 0 ? 'reversed' : 'normal'} · ${r5.reading.R.toFixed(2)}`, 'reversed · 11.0', r5.ck.pol === -1 && near(r5.reading.R, 11, 0.05) && r5.notices.some(x => x.code === 'ckpPol')); }

// 5. shifting reluctor wheel
const rs = run(await load('ps60-shifting-wheel.mat'), '6.0');
chk('drift', 'rotation-by-rotation readings oscillate', rs.readings.map(x => x.R.toFixed(1)).join(' '), 'wandering ≈ 10–12', rs.drift.range > 1.5);
chk('drift', 'shifting wheel flagged', `${rs.drift.shifting} · range ${rs.drift.rangeDeg.toFixed(1)}° · ${rs.drift.signChanges} reversals`, 'flag, ≈ ±6°, back-and-forth', rs.drift.shifting && near(rs.drift.rangeDeg, 12, 2) && rs.drift.signChanges >= 3 && rs.notices.some(x => x.code === 'drift'));
chk('drift', 'stable KG not flagged', `${r.drift.shifting} · range ${r.drift.rangeDeg.toFixed(3)}°`, 'false', !r.drift.shifting);
{ const ov = PS.overlaySlices(rs.ck, rs.nc, rs.model, rs.cm ? (await load('ps60-shifting-wheel.mat')).channels[1].data : null, rs.bias.cmp, rs.readings, -150, 40, 0.25, 'gap');
  const zc = ov.slices.map(s => { for (let i = 1; i < s.y.length; i++) if (s.y[i - 1] > 0 && s.y[i] <= 0 && i * 0.25 - 150 > -100 && i * 0.25 - 150 < -20) return -150 + i * 0.25; return NaN; });
  chk('drift', 'rotation overlay: CMP crossing moves vs gap', zc.map(v => v.toFixed(0)).join(' '), 'spread ≈ 12°', ov.slices.length === rs.readings.length && Math.max(...zc) - Math.min(...zc) > 9); }

// 6. running power balance + guardrail
const rp = run(await load('ps60-running-cyl6-weak.mat'), '6.0');
chk('balance', 'running power balance (weak #6)', rp.stats.perCyl.map(p => '#' + p.cyl + ' ' + p.pct.toFixed(0) + '%').join(' '), '#6 low (≈40 %), flagged', rp.mode === 'running' && rp.stats.weak.join() === '6');
const rg = run(await load('ps60-running-cyl6-weak.mat'), '6.0', { mode: 'cranking' });
chk('balance', 'Relative Compression on running capture → warning', rg.guard.level + ': ' + rg.guard.text.slice(0, 70) + '…', '"only works on a cranking engine, not running"', rg.guard.level === 'err' && rg.rpm > 450 && /Relative Compression only works on a cranking engine, not running/.test(rg.guard.text));
chk('balance', 'Power Balance on cranking capture → note', run(kg, '6.0', { mode: 'running' }).guard.level, 'warn', run(kg, '6.0', { mode: 'running' }).guard.level === 'warn');
chk('balance', 'gap-filled CKP: synthetic teeth & accel', `${rp.model.filled.reduce((a, b) => a + b, 0)} filled, accel ${(Math.max(...Array.from(rp.model.acc).filter(isFinite)) / 1000).toFixed(1)} kRPM/s`, '2 per rev, finite', rp.model.filled.reduce((a, b) => a + b, 0) >= 2 * 15 && isFinite(Math.max(...Array.from(rp.model.acc).filter(isFinite))));
chk('traps', 'damaged tooth (amplitude) flagged', rp.notices.filter(x => x.code === 'tooth').map(x => x.text.slice(0, 60)).join() || 'none', 'tooth 28 (wheel idx 30)', rp.health.bad.length === 1 && rp.health.bad[0].tooth === 28);
// 7. AC-coupled CMP
const rac = run(await load('ps60-cmp-ac-coupled.mat'), '6.0');
chk('traps', 'AC-coupled / high-pass CMP warning', rac.notices.filter(x => x.code === 'ac').map(x => x.text.slice(0, 60)).join() || 'none', 'DC coupling mandatory warning', rac.notices.some(x => x.code === 'ac') && !r.notices.some(x => x.code === 'ac'));
// 8. low gap amplitude (simulated CKP- ground fault: attenuate the gap lobes)
{ const d = Float32Array.from(kg.channels[0].data), C = r.ck.centers; r.ck.gaps.forEach(g => { if (g + 1 >= C.length) return; for (let i = Math.ceil(C[g] + 0.1 * r.ck.pitchS[g]); i < C[g + 1] - 0.1 * r.ck.pitchS[g]; i++) d[i] *= 0.3; });
  const c6 = Object.assign({}, kg, { channels: kg.channels.map((ch, i) => i === 0 ? Object.assign({}, ch, { data: d }) : ch) }), r6 = run(c6, '6.0', { roles: ar.roles });
  chk('traps', 'low gap amplitude (ground fault) flagged', `${(r6.health.gapRatio * 100).toFixed(0)} % of teeth · ${r6.notices.some(x => x.code === 'gapamp')}`, '< 70 % (normal ≈ 110 %), flagged', r6.notices.some(x => x.code === 'gapamp') && !r.notices.some(x => x.code === 'gapamp')); }
// 9. 6.4L uses same architecture
{ const r64 = run(kg, '6.4'); chk('6.4', '6.4L on 60-2 single-peg: tooth 11 window', r64.reading.R.toFixed(2) + ' ' + (r64.reading.pass ? 'PASS' : 'FAULT') + ', order ' + r64.engine.firing.join('-'), '11 ± 1, 1-2-7-3-4-5-6-8', r64.reading.pass && r64.engine.firing.join('-') === '1-2-7-3-4-5-6-8' && PS.engine('6.4').kgTooth > 11); }

// 10. CMP source preference + spike-resistant analog CMP threshold (cluster-based)
{ const iA = ar.roles.indexOf('CMP'), iD = ar.roles.indexOf('CMP-O'), aRoles = ar.roles.map(x => x === 'CMP-O' ? 'Unused' : x);
  const clean = PS.analyze(kg, { engine: '6.0', roles: aRoles }), base = r; // analog-only clean / both mapped
  // deterministic spike injector: bipolar 2-sample spikes of mult x the peg amplitude, kept >= 5 ms away from every real peg crossing
  const spiky = (mult, count, seed) => { const d = Float32Array.from(kg.channels[iA].data), amp = clean.cm.amp, bias = clean.cm.bias, keep = Math.round(0.005 / kg.dt), ev = clean.cm.events.map(e => e.s); let st = seed || 12345, placed = 0;
    const rnd = () => (st = (st * 1103515245 + 12345) % 2147483648) / 2147483648;
    while (placed < count) { const i = 2 + Math.floor(rnd() * (d.length - 6)); if (ev.some(s => Math.abs(s - i) < keep)) continue; d[i] = bias + mult * amp; d[i + 1] = bias + mult * amp * 0.8; d[i + 2] = bias - mult * amp; d[i + 3] = bias - mult * amp * 0.7; placed++; }
    return Object.assign({}, kg, { channels: kg.channels.map((ch, k) => k === iA ? Object.assign({}, ch, { data: d }) : ch) }); };
  const sameReadings = (a, b) => a.readings.length === b.readings.length && a.readings.every((x, k) => near(x.R, b.readings[k].R, 1e-6));
  // (1) both mapped -> digital CMP-O preferred, even when the analog CMP is spiky
  const sp10 = spiky(10, 150), rBoth = PS.analyze(sp10, { engine: '6.0', roles: ar.roles });
  chk('CMP src', 'both mapped → digital CMP-O preferred (clean)', `src ch ${base.src.cmp} (${base.cm.digital ? 'digital' : 'analog'}) · notice ${base.notices.some(x => x.code === 'cmpSrc')}`, `ch ${iD} digital + info notice`, base.src.cmp === iD && base.cm.digital && base.notices.some(x => x.code === 'cmpSrc' && x.level === 'info') && base.cmA && base.cmA.events.length === clean.cm.events.length);
  chk('CMP src', 'both mapped + 10× spiky analog → still digital', `src ch ${rBoth.src.cmp} · ${rBoth.reading.R.toFixed(2)} ${rBoth.reading.pass ? 'PASS' : 'FAULT'} · ${rBoth.readings.length} events`, `ch ${iD}, tooth 11.0 PASS`, rBoth.src.cmp === iD && rBoth.cm.digital && near(rBoth.reading.R, 11, 0.1) && rBoth.reading.pass && rBoth.readings.length === base.readings.length);
  chk('CMP src', 'cmpSource:"analog" override / analog-only fallback', `${PS.analyze(kg, { engine: '6.0', roles: ar.roles, cmpSource: 'analog' }).src.cmp} / ${clean.src.cmp}`, `${iA} / ${iA}`, PS.analyze(kg, { engine: '6.0', roles: ar.roles, cmpSource: 'analog' }).src.cmp === iA && clean.src.cmp === iA && !clean.cm.digital);
  // (2) analog only + 10x / 20x spikes (bipolar, 150 x 4 samples = far more than the 0.05 % tail the old range-based threshold tolerated)
  [10, 20].forEach(mult => { const rs2 = PS.analyze(spiky(mult, 150, 777 + mult), { engine: '6.0', roles: aRoles });
    chk('CMP spike', `analog only + ${mult}× spikes → all real pegs, no false`, rs2.error || `${rs2.cm.events.length}/${clean.cm.events.length} events · R ${rs2.readings.map(x => x.R.toFixed(2)).join(' ')} · thr ${rs2.cm.thr.toFixed(2)} V (raw max ${rs2.cm.rawMax.toFixed(1)} V)`, 'same events as clean, all 11.00', !rs2.error && rs2.cm.events.length === clean.cm.events.length && sameReadings(rs2, clean) && near(rs2.cm.amp, clean.cm.amp, 0.05 * clean.cm.amp));
    chk('CMP spike', `${mult}× spikes → suspicious-threshold notice`, rs2.notices.filter(x => x.code === 'cmpSpike').map(x => x.level + ': ' + x.text.slice(0, 60) + '…').join() || 'none', 'warn cmpSpike', rs2.notices.some(x => x.code === 'cmpSpike' && x.level === 'warn') && rs2.cm.rawMax > 2.2 * rs2.cm.amp); });
  // (2b) weak analog CMP (15 % amplitude + noise) still reads and is flagged
  { let st = 99; const g = () => { st = (st * 1103515245 + 12345) % 2147483648; return st / 2147483648 - 0.5; }, bias = clean.cm.bias, d = Float32Array.from(kg.channels[iA].data, v => bias + (v - bias) * 0.15 + 0.036 * (g() + g() + g()));
    const rw = PS.analyze(Object.assign({}, kg, { channels: kg.channels.map((ch, k) => k === iA ? Object.assign({}, ch, { data: d }) : ch) }), { engine: '6.0', roles: aRoles });
    chk('CMP weak', 'weak noisy analog CMP still reads tooth 11', rw.error || `${rw.cm.events.length} events · ${rw.reading.R.toFixed(2)} · amp ${rw.cm.amp.toFixed(3)} V / noise ${rw.cm.noise.toFixed(3)} V`, 'same events, 11 ± 0.25 (PASS)', !rw.error && rw.cm.events.length === clean.cm.events.length && near(rw.reading.R, 11, 0.25) && rw.reading.pass);
    chk('CMP weak', 'weak analog CMP → warn notice', rw.notices.filter(x => x.code === 'cmpWeak').map(x => x.text.slice(0, 60) + '…').join() || 'none', 'warn cmpWeak', rw.notices.some(x => x.code === 'cmpWeak' && x.level === 'warn')); }
  // (3) analog only, clean -> identical reading to the previous behaviour, no spike / weak notices
  chk('CMP clean', 'analog-only clean: tooth reading unchanged', `${clean.reading.R.toFixed(3)} · ${clean.readings.length} events · amp ${clean.cm.amp.toFixed(3)} V (range-based ${clean.cm.rawAmp.toFixed(3)} V)`, 'tooth 11.000, cluster ≈ range amp', near(clean.reading.R, 11, 0.05) && clean.readings.every(x => near(x.R, 11, 0.05)) && near(clean.cm.amp, clean.cm.rawAmp, 0.03 * clean.cm.rawAmp));
  chk('CMP clean', 'clean analog: no spike / weak notice', clean.notices.map(x => x.code).join(',') || 'none', 'no cmpSpike / cmpWeak', !clean.notices.some(x => x.code === 'cmpSpike' || x.code === 'cmpWeak') && !base.notices.some(x => x.code === 'cmpSpike' || x.code === 'cmpWeak'));
  chk('CMP clean', 'digital vs analog timing agree (both mapped)', `${base.reading.R.toFixed(3)} vs ${clean.reading.R.toFixed(3)}`, 'Δ < 0.1 tooth', near(base.reading.R, clean.reading.R, 0.1)); }

console.log(out.join('\n')); console.log(`\n${fails ? fails + ' FAILURE(S)' : 'ALL TAB 4 CHECKS PASSED'} (${n} checks)`); process.exit(fails ? 1 : 0);

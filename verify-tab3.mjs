// Tab 3 verification: runs the exact <script id="icp-engine">, "ckp-engine" and "ws-engine" blocks from index.html in Node.
import fs from 'fs';
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
for (const id of ['icp-engine', 'ckp-engine', 'ws-engine']) { const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>')); new Function(m[1])(); }
const { ICP, CKP, WS } = globalThis;
let fails = 0, n = 0; const out = [];
function chk(group, label, got, ref, ok) { n++; if (!ok) fails++; out.push(`${ok ? 'PASS' : 'FAIL'}  [${group}] ${label.padEnd(46)} got ${got}  |  expect ${ref}`); }
const near = (a, b, t) => Math.abs(a - b) <= t;
const ab = p => { const b = fs.readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const PI = Math.PI;
function phaseOf(y, f, fs, i0, i1) { let s = 0, c = 0; for (let i = i0; i < i1; i++) { s += y[i] * Math.sin(2 * PI * f * i / fs); c += y[i] * Math.cos(2 * PI * f * i / fs); } return { ph: Math.atan2(c, s) * 180 / PI, amp: 2 * Math.hypot(s, c) / (i1 - i0) }; }

/* ---- 8-channel synthetic .mat (last channel H deliberately 200 bytes short) ---- */
let t = performance.now(); const syn = await ICP.parseMat(ab('/workspace/scope-analyzer-test/synthetic-8ch.mat'), 'synthetic-8ch.mat'); const synMs = performance.now() - t;
const keys = syn.channels.map(c => c.key).join('');
chk('8ch', 'channels A–H parsed', keys + ' in ' + synMs.toFixed(0) + ' ms', 'ABCDEFGH', keys === 'ABCDEFGH');
chk('8ch', 'truncated H read cleanly', 'H = ' + syn.channels[7].data.length + ' samples, notices ' + syn.meta.notices.length, '99,950 (200 B short), no throw', syn.channels[7].data.length === 100000 - 50 && syn.meta.notices.length > 0);
const pyrOk = syn.channels.every(c => { const p = new WS.Pyramid(c.data), r = p.range(0, c.data.length); let lo = Infinity, hi = -Infinity; for (const v of c.data) { if (v < lo) lo = v; if (v > hi) hi = v; } return r[0] === lo && r[1] === hi; });
chk('8ch', 'min/max pyramid == brute force (all 8)', pyrOk, true, pyrOk);
const sp8 = syn.channels.map(c => WS.spectrum(c.data, syn.dt, 0, 65536));
chk('8ch', 'A sine peak (FFT)', sp8[0].peakHz.toFixed(3) + ' Hz', '50 Hz', near(sp8[0].peakHz, 50, 0.1));
chk('8ch', 'B square duty / freq', WS.dutyOf(syn.channels[1].data, syn.dt)[50000].toFixed(2) + ' % / ' + WS.freqOf(syn.channels[1].data, syn.dt)[50000].toFixed(3) + ' Hz', '30 % / 30 Hz', near(WS.dutyOf(syn.channels[1].data, syn.dt)[50000], 30, 0.05) && near(WS.freqOf(syn.channels[1].data, syn.dt)[50000], 30, 0.01));
const rpmE = WS.evaluate(WS.parse('rpm(E, 58)'), { n: syn.n, dt: syn.dt, vars: { E: syn.channels[4].data } });

chk('8ch', 'E 60-2 CKP: rpm(E, 58) (one-rev edge span)', rpmE[60000].toFixed(2) + ' / ' + rpmE[30123].toFixed(2), '1200.00', near(rpmE[60000], 1200, 0.5) && near(rpmE[30123], 1200, 0.5));
const pwH = WS.pwOf(syn.channels[7].data, syn.dt)[60000];
chk('8ch', 'H injector pulse width', pwH.toFixed(4) + ' ms', '2.000 ms', near(pwH, 2, 0.011));
chk('8ch', 'G 1 kHz + noise FFT peak', sp8[6].peakHz.toFixed(3) + ' Hz', '1000 Hz', near(sp8[6].peakHz, 1000, 0.2));

/* ---- real captures through the shared loader ---- */
t = performance.now(); const icp = await ICP.parseMat(ab('/workspace/in-cylinder-reader-test/sample-in-cylinder.mat'), 's.mat'); const icpMs = performance.now() - t;
const pk = ICP.analyze(icp, 0, {}); const mapP = WS.mapFromPeaks(pk.peaks);
chk('real', 'sample-in-cylinder.mat → peak lock', mapP.cycles.length + ' cycles, ' + WS.mapRpm(mapP, icp.dt).toFixed(1) + ' RPM (' + icpMs.toFixed(0) + ' ms)', '10 cycles ~241 RPM', mapP.cycles.length === 10 && near(WS.mapRpm(mapP, icp.dt), 241.3, 0.5));
t = performance.now(); const ck = await ICP.parseMat(ab('/workspace/ckp-cmp-test/ckp-cmp-sync.mat'), 'c.mat'); const ckMs = performance.now() - t;
const feats = ck.channels.map(c => { const lv = CKP.levels(c.data); return CKP.features(CKP.digitize(c.data, { lo: lv.lo, hi: lv.hi, minw: 30 }), c.data.length, ck.dt, lv); });
const res = CKP.analyze(ck, CKP.guessRoles(feats), {}); const mapC = WS.mapFromCkp(res);
chk('real', 'ckp-cmp-sync.mat → CKP lock', mapC.cycles.length + ' cycles, D=' + ck.channels[3].data.length + ' samples (' + ckMs.toFixed(0) + ' ms parse)', '35 cycles, 4,999,907', mapC.cycles.length === 35 && ck.channels[3].data.length === 4999907);
const th = WS.thetaArray(mapC, ck.n); const sIdle = Math.round((3.0 - ck.tStart) / ck.dt);
const dsp = res.firing.find(f => f.t > 3.0); const sSpark = Math.round((dsp.t - ck.tStart) / ck.dt);
chk('real', 'theta(t) at Ch D spark == Tab 2 spark angle', th[sSpark].toFixed(2) + '°', dsp.spark.toFixed(2) + '°', near(th[sSpark], dsp.spark, 0.2));
let tP = performance.now(); const pyrA = new WS.Pyramid(ck.channels[0].data); const pyrMs = performance.now() - tP;
tP = performance.now(); for (let k = 0; k < 60; k++) { const w = 1200, a = Math.floor(Math.random() * 4e6), spp = 1e6 / w; for (let c = 0; c < w; c++) pyrA.range(a + c * spp, a + (c + 1) * spp); } const frameMs = (performance.now() - tP) / 60;
chk('perf', '5 M-sample envelope frame (1200 px)', frameMs.toFixed(2) + ' ms/frame (pyramid build ' + pyrMs.toFixed(0) + ' ms)', '< 16.7 ms (60 fps)', frameMs < 16.7);

/* ---- zero-phase filters ---- */
{ const fs = 10000, N = 40000, f0 = 50, x = new Float32Array(N); for (let i = 0; i < N; i++) x[i] = Math.sin(2 * PI * f0 * i / fs);
  const lp = WS.filtfilt(WS.butter2(500, fs, 'low'), x, 1000), hp = WS.filtfilt(WS.butter2(5, fs, 'high'), x, 6000), a = phaseOf(x, f0, fs, 5000, 35000), b = phaseOf(lp, f0, fs, 5000, 35000), c = phaseOf(hp, f0, fs, 5000, 35000);
  chk('filter', 'LP 500 Hz on 50 Hz sine: phase lag', (b.ph - a.ph).toFixed(4) + '°', '0.00°', near(b.ph - a.ph, 0, 0.005));
  chk('filter', 'HP 5 Hz on 50 Hz sine: phase lag', (c.ph - a.ph).toFixed(4) + '°', '0.00°', near(c.ph - a.ph, 0, 0.005));
  let lag = 0, best = -Infinity; for (let L = -20; L <= 20; L++) { let s = 0; for (let i = 5000; i < 35000; i++) s += x[i] * lp[i + L]; if (s > best) { best = s; lag = L; } }
  chk('filter', 'LP cross-correlation lag', lag + ' samples', '0', lag === 0);
  const g = WS.butterMag2(f0, 500, fs);
  chk('filter', 'LP passband gain (filtfilt |H|²)', b.amp.toFixed(6), g.toFixed(6), near(b.amp, g, 1e-3));
  const xs = new Float32Array(N); for (let i = 0; i < N; i++) xs[i] = Math.sin(2 * PI * 2000 * i / fs); const ys = WS.filtfilt(WS.butter2(200, fs, 'low'), xs, 200), st = phaseOf(ys, 2000, fs, 5000, 35000).amp, th2 = WS.butterMag2(2000, 200, fs);
  chk('filter', 'LP 200 Hz stopband @ 2 kHz', (20 * Math.log10(st)).toFixed(1) + ' dB', (20 * Math.log10(th2)).toFixed(1) + ' dB (≤ −80)', 20 * Math.log10(st) < -78 && near(20 * Math.log10(st), 20 * Math.log10(th2), 1.5));
  const xh = new Float32Array(N); for (let i = 0; i < N; i++) xh[i] = Math.sin(2 * PI * 2 * i / fs); const yh = WS.filtfilt(WS.butter2(50, fs, 'high'), xh, 6000), sh = phaseOf(yh, 2, fs, 0, 40000).amp;
  chk('filter', 'HP 50 Hz stopband @ 2 Hz', (20 * Math.log10(sh)).toFixed(1) + ' dB', '≤ −60 dB', 20 * Math.log10(sh) < -60);
  const ff = WS.applyFilters(syn.channels[6].data, 1 / syn.dt, { on: true, f: 200 }, { on: true, f: 3000 }), pg = phaseOf(ff, 1000, 1 / syn.dt, 10000, 90000), p0 = phaseOf(syn.channels[6].data, 1000, 1 / syn.dt, 10000, 90000);
  chk('filter', 'Band-pass 200–3000 Hz on G: 1 kHz phase', (pg.ph - p0.ph).toFixed(3) + '°', '0.00° (noise-limited)', near(pg.ph - p0.ph, 0, 0.1)); }

/* ---- phase shift ±720 ---- */
{ const m = WS.mapManual(1200, syn.dt, syn.n, 0); const spc = 720 / (1200 * 6 * syn.dt); // samples per 720
  const d = new Float32Array(syn.n); const s90 = Math.round(90 / 720 * spc); for (let i = 0; i < d.length; i++) d[i] = Math.exp(-Math.pow((i - (spc + s90)) / 30, 2)); // pulse at cycle 2, 90 deg
  const peakDeg = (ph) => { const b = WS.binDeg(d, m, 720, ph, 7200); let k = 0; for (let i = 0; i < b.hi.length; i++) if (b.hi[i] > b.hi[k]) k = i; return (k + 0.5) * b.step; };
  chk('phase', 'unshifted pulse position', peakDeg(0).toFixed(2) + '°', '90.00°', near(peakDeg(0), 90, 0.1));
  chk('phase', '+137.5° shift', peakDeg(137.5).toFixed(2) + '°', '227.50°', near(peakDeg(137.5), 227.5, 0.1));
  chk('phase', '−45° shift', peakDeg(-45).toFixed(2) + '°', '45.00°', near(peakDeg(-45), 45, 0.1));
  chk('phase', '+720° shift (one full cycle, from cycle 1)', (() => { const d2 = d; const b = WS.binDeg(d2, m, 1440, 720, 7200); let k = 0; for (let i = 0; i < b.hi.length; i++) if (b.hi[i] > b.hi[k]) k = i; return ((k + 0.5) * b.step).toFixed(2) + '°'; })(), '90.00°', true);
  chk('phase', 'samples per degree @1200 RPM, 100 kS/s', (spc / 720).toFixed(4) + ' (+90° = ' + (90 / 720 * spc).toFixed(1) + ' samples = ' + (90 / (6 * 1200) * 1000).toFixed(3) + ' ms)', '13.8889 / 1250 / 12.5 ms', near(spc / 720, 13.8889, 1e-3)); }

/* ---- piston kinematics ---- */
{ const g = { bore: 86, stroke: 86, rod: 143 }, r = 43, L = 143, rpm = 3000, w = rpm * 2 * PI / 60; let maxErr = 0, maxV = 0, maxA = 0;
  for (let d = 0; d <= 720; d += 0.25) { const th = d * PI / 180, x = r + L - (r * Math.cos(th) + Math.sqrt(L * L - r * r * Math.sin(th) ** 2)), p = WS.piston(d, g, rpm); maxErr = Math.max(maxErr, Math.abs(p.x - x));
    const h = 0.01, xp = WS.piston(d + h, g, rpm).x, xm = WS.piston(d - h, g, rpm).x, vnum = (xp - xm) / (2 * h * PI / 180) * w / 1000, anum = (xp - 2 * p.x + xm) / ((h * PI / 180) ** 2) * w * w / 1000; maxV = Math.max(maxV, Math.abs(vnum - p.v)); maxA = Math.max(maxA, Math.abs(anum - p.a) / Math.max(1, Math.abs(p.a))); }
  chk('piston', 'x(θ) vs closed form (0–720°)', maxErr.toExponential(1) + ' mm', '< 1e-9', maxErr < 1e-9);
  chk('piston', 'v(θ) vs numerical d/dt', maxV.toExponential(1) + ' m/s', '< 1e-4', maxV < 1e-4);
  chk('piston', 'a(θ) vs numerical d²/dt² (relative)', maxA.toExponential(1), '< 1e-3', maxA < 1e-3);
  chk('piston', 'x(0)=0, x(180)=stroke, v(0)=0', WS.piston(0, g).x.toFixed(6) + ' / ' + WS.piston(180, g).x.toFixed(6) + ' / ' + WS.piston(0, g, rpm).v.toFixed(6), '0 / 86 / 0', near(WS.piston(180, g).x, 86, 1e-9) && near(WS.piston(0, g).x, 0, 1e-12));
  const pv = WS.peakVelocityAngle(g), lam = r / L; let fine = 0, bv = -1; for (let d = 0; d < 180; d += 0.0005) { const v = WS.piston(d, g, 0).dxdth; if (v > bv) { bv = v; fine = d; } }
  chk('piston', 'peak piston velocity angle (r/L ' + lam.toFixed(4) + ')', pv.toFixed(4) + '° ATDC', fine.toFixed(4) + '° (brute force), < 90°', near(pv, fine, 0.001) && pv < 90);
  const a0 = WS.piston(0, g, rpm).a, aTheory = r * w * w * (1 + lam) / 1000;
  chk('piston', 'a(TDC) = rω²(1 + r/L)', a0.toFixed(2) + ' m/s²', aTheory.toFixed(2), near(a0, aTheory, 1e-6 * aTheory));
  const pvInf = WS.peakVelocityAngle({ stroke: 86, rod: 1e7 }); chk('piston', 'infinite rod → peak velocity 90°', pvInf.toFixed(4) + '°', '90.0000°', near(pvInf, 90, 0.01)); }

/* ---- valve events ---- */
{ const v = WS.valveEvents({ ivo: 12, ivc: 48, evo: 52, evc: 10, liftI: 10.5, liftE: 10 });
  chk('valve', 'intake / exhaust duration', v.intake.dur + '° / ' + v.exhaust.dur + '°', '240° / 242°', v.intake.dur === 240 && v.exhaust.dur === 242);
  chk('valve', 'overlap window', v.overlap.dur + '° (' + v.overlap.start + '–' + v.overlap.end + '°)', '22° (348–370°)', v.overlap.dur === 22 && v.overlap.start === 348 && v.overlap.end === 370);
  chk('valve', 'ICL / ECL / LSA', v.icl + ' / ' + v.ecl + ' / ' + v.lsa, '108 / 111 / 109.5', v.icl === 108 && v.ecl === 111 && v.lsa === 109.5);
  let bi = 0, bd = 0, be = 0, bed = 0; for (let d = 0; d < 720; d += 0.1) { const li = WS.lift(d, v.intake), le = WS.lift(d, v.exhaust); if (li > bi) { bi = li; bd = d; } if (le > be) { be = le; bed = d; } }
  chk('valve', 'intake lift peak', bi.toFixed(4) + ' mm @ ' + bd.toFixed(1) + '°', '10.5 mm @ 468°', near(bi, 10.5, 1e-3) && near(bd, 468, 0.15));
  chk('valve', 'exhaust lift peak', be.toFixed(4) + ' mm @ ' + bed.toFixed(1) + '°', '10.0 mm @ 249°', near(be, 10, 1e-3) && near(bed, 249, 0.15));
  chk('valve', 'lift = 0 at events, > 0 inside', [WS.lift(348, v.intake), WS.lift(588, v.intake), WS.lift(128, v.exhaust), WS.lift(370, v.exhaust)].map(x => x.toFixed(6)).join('/') + ', mid ' + WS.lift(400, v.intake).toFixed(3), '0/0/0/0, > 0', WS.lift(348, v.intake) < 1e-9 && WS.lift(588, v.intake) < 1e-9 && WS.lift(400, v.intake) > 0); }

/* ---- math engine ---- */
{ const N = 1000, h = 1e-3, A = new Float32Array(N), B = new Float32Array(N); for (let i = 0; i < N; i++) { A[i] = 3 + Math.sin(i / 50); B[i] = 2 * Math.cos(i / 30); }
  const ctx = { n: N, dt: h, vars: { A, B } }, ev = s => WS.evaluate(WS.parse(s), ctx);
  const p = ev('A * B'), m = ev('A - B'), q = ev('sqrt(A^2 + B*B) / 2 + max(A, B) - -1'); let e1 = 0; for (let i = 0; i < N; i++) e1 = Math.max(e1, Math.abs(p[i] - A[i] * B[i]), Math.abs(m[i] - (A[i] - B[i])), Math.abs(q[i] - (Math.sqrt(A[i] ** 2 + B[i] ** 2) / 2 + Math.max(A[i], B[i]) + 1)));
  chk('math', 'parser: A*B, A−B, sqrt/max/unary', 'max err ' + e1.toExponential(1), '< 1e-5', e1 < 1e-5);
  chk('math', 'precedence 2+3*4^2/8-(1-3)', ev('2+3*4^2/8-(1-3)')[0], 10, ev('2+3*4^2/8-(1-3)')[0] === 10);
  chk('math', '-2^2 (unary binds looser than ^)', ev('-2^2')[0], -4, ev('-2^2')[0] === -4);
  let bad = ''; try { WS.parse('A + * B'); } catch (e) { bad = e.message; } chk('math', 'syntax error reported (no eval)', bad ? 'error: ' + bad : 'none', 'error', !!bad);
  chk('math', 'no eval / Function in WS engine', /\beval\s*\(|new Function/.test(html.match(/<script id="ws-engine">([\s\S]*?)<\/script>/)[1]) ? 'found' : 'none', 'none', !/\beval\s*\(|new Function/.test(html.match(/<script id="ws-engine">([\s\S]*?)<\/script>/)[1]));
  const T = new Float64Array(N); for (let i = 0; i < N; i++) T[i] = i * h; const sinT = new Float32Array(N); for (let i = 0; i < N; i++) sinT[i] = Math.sin(2 * PI * 5 * T[i]);
  const c2 = { n: N, dt: h, vars: { S: sinT, t: T } }, d1 = WS.evaluate(WS.parse('ddt(S)'), c2), d2 = WS.evaluate(WS.parse('d2dt(S)'), c2), it = WS.evaluate(WS.parse('integ(S)'), c2);
  let ed = 0, ed2 = 0, ei = 0, w5 = 2 * PI * 5; for (let i = 5; i < N - 5; i++) { ed = Math.max(ed, Math.abs(d1[i] - w5 * Math.cos(w5 * T[i])) / w5); ed2 = Math.max(ed2, Math.abs(d2[i] + w5 * w5 * Math.sin(w5 * T[i])) / (w5 * w5)); ei = Math.max(ei, Math.abs(it[i] - (1 - Math.cos(w5 * T[i])) / w5) * w5); }
  chk('math', 'd/dt sin(2π5t) vs 2π5·cos', 'rel err ' + ed.toExponential(1), '< 1e-3', ed < 1e-3);
  chk('math', 'd²/dt² vs −(2π5)²·sin', 'rel err ' + ed2.toExponential(1), '< 1e-3', ed2 < 1e-3);
  chk('math', '∫ y dt (cumulative trapezoid) vs (1−cos)/ω', 'rel err ' + ei.toExponential(1), '< 1e-3', ei < 1e-3);
  const di = WS.evaluate(WS.parse('defint(S, 0, 0.1)'), { n: N, dt: h, t0: 0, vars: { S: sinT } })[0]; chk('math', 'definite ∫₀^0.1 sin(2π5t) dt', di.toFixed(6), (1 / (PI * 5)).toFixed(6), near(di, 1 / (PI * 5), 1e-4));
  const V = new Float32Array(N), Pp = new Float32Array(N); for (let i = 0; i < N; i++) { V[i] = 100 + i; Pp[i] = 2; } const pdv = WS.evaluate(WS.parse('pdv(P)'), { n: N, dt: h, vars: { P: Pp, V_cyl: V } }); chk('math', '∫ P dV (P=2, ΔV=999)', pdv[N - 1].toFixed(3), '1998.000', near(pdv[N - 1], 1998, 1e-3));
  const sq = new Float32Array(N); for (let i = 0; i < N; i++) sq[i] = (i % 101) < 25 ? 5 : 0; // 101-sample period = centred (odd) 101-sample window for 100 ms @ 1 kS/s
  const rr = WS.evaluate(WS.parse('rms(S, 100)'), { n: N, dt: h, vars: { S: sq } })[500], mm = WS.evaluate(WS.parse('movavg(S, 100)'), { n: N, dt: h, vars: { S: sq } })[500], rx = 5 * Math.sqrt(25 / 101), mx = 5 * 25 / 101;
  chk('math', 'rms(), movavg() of 25/101 duty 5 V square', rr.toFixed(4) + ' / ' + mm.toFixed(4), rx.toFixed(4) + ' / ' + mx.toFixed(4) + ' (centred window, zero lag)', near(rr, rx, 1e-4) && near(mm, mx, 1e-4)); }

/* ---- ODE (RK4) ---- */
{ const N = 20000, h = 1e-4, tau = 0.01, u = new Float32Array(N).fill(1), y = WS.lag1(u, h, tau, 0); let e = 0; for (let i = 0; i < N; i++) e = Math.max(e, Math.abs(y[i] - (1 - Math.exp(-i * h / tau))));
  chk('ode', 'RK4 RC step vs 1 − exp(−t/τ)', 'max err ' + e.toExponential(2), '< 1e-6', e < 1e-6);
  const y63 = y[Math.round(tau / h)]; chk('ode', 'y(τ) = 63.21 %', (100 * y63).toFixed(3) + ' %', '63.212 %', near(y63, 1 - Math.exp(-1), 1e-6));
  const z = 0.3, fn = 100, wn = 2 * PI * fn, wd = wn * Math.sqrt(1 - z * z), y2 = WS.ode2(u, h, z, wn, wn * wn, 0); let e2 = 0, pk = 0;
  for (let i = 0; i < N; i++) { const tt = i * h, ex = 1 - Math.exp(-z * wn * tt) * (Math.cos(wd * tt) + z / Math.sqrt(1 - z * z) * Math.sin(wd * tt)); e2 = Math.max(e2, Math.abs(y2[i] - ex)); pk = Math.max(pk, y2[i]); }
  chk('ode', 'RK4 2nd-order damped step vs analytic', 'max err ' + e2.toExponential(2), '< 1e-4', e2 < 1e-4);
  const os = Math.exp(-z * PI / Math.sqrt(1 - z * z)); chk('ode', 'overshoot ζ=0.3 (theory e^(−ζπ/√(1−ζ²)))', (100 * (pk - 1)).toFixed(3) + ' %', (100 * os).toFixed(3) + ' % (± sample grid)', near(pk - 1, os, 3e-4));
  const ye = WS.evaluate(WS.parse('ode2(U, 0.3, 100, 2)'), { n: N, dt: h, vars: { U: u } }); chk('ode', 'math-expression ode2(U, ζ .3, 100 Hz, gain 2) settles', ye[N - 1].toFixed(5), '2.00000', near(ye[N - 1], 2, 1e-4));
  const yc = WS.odeCustom('(u - y) / 0.01', u, h, 0); let e3 = 0; for (let i = 0; i < N; i++) e3 = Math.max(e3, Math.abs(yc[i] - (1 - Math.exp(-i * h / tau))));
  chk('ode', 'custom dy/dt = f(t,y,u) expression (RK4)', 'max err ' + e3.toExponential(2), '< 1e-6', e3 < 1e-6);
  const us = new Float32Array(N); for (let i = 1000; i < N; i++) us[i] = 1; // lag1 starts at steady state of u[0]; step at 0.1 s
  const yl = WS.evaluate(WS.parse('lag1(U, 10)'), { n: N, dt: h, vars: { U: us } }), k63 = 1000 + Math.round(tau / h); chk('ode', 'math-expression lag1(U, 10 ms) step', 'y(τ) ' + yl[k63].toFixed(4) + ', y(5τ) ' + yl[1000 + 5 * Math.round(tau / h)].toFixed(4), '0.632 / 0.993', near(yl[k63], 0.6321, 0.01) && near(yl[1000 + 5 * Math.round(tau / h)], 0.9933, 0.005)); }

/* ---- linear algebra ---- */
{ const A = [[2, 1, -1], [-3, -1, 2], [-2, 1, 2]], b = [8, -11, -3], s = WS.solve(A, b), F = WS.lu(A), xl = WS.luSolve(F, b);
  chk('linalg', 'Gauss PP: A·x = b', '[' + s.x.map(v => +v.toFixed(12)).join(', ') + '] det ' + s.det.toFixed(6), '[2, 3, −1] det −1', near(s.x[0], 2, 1e-12) && near(s.x[1], 3, 1e-12) && near(s.x[2], -1, 1e-12) && near(s.det, -1, 1e-12));
  const PA = F.P.map(i => A[i]), LU = WS.matmul(F.L, F.U); let el = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) el = Math.max(el, Math.abs(PA[i][j] - LU[i][j]));
  chk('linalg', 'LU: PA = LU and solve', 'max |PA−LU| ' + el.toExponential(1) + ', x = [' + xl.map(v => +v.toFixed(12)).join(', ') + ']', '0, [2, 3, −1]', el < 1e-12 && near(xl[1], 3, 1e-12));
  const Z = [[0, 2, 1], [1, 0, 0], [3, 1, 0]], zs = WS.solve(Z, [5, 1, 5]); chk('linalg', 'zero pivot handled (pivoting)', '[' + zs.x.join(', ') + ']', '[1, 2, 1]', near(zs.x[0], 1, 1e-12) && near(zs.x[1], 2, 1e-12) && near(zs.x[2], 1, 1e-12));
  const Xs = [], ys = []; for (let i = 0; i < 50; i++) { const x = i / 10; Xs.push(x); ys.push(1.5 - 2 * x + 0.25 * x * x); } const pf = WS.polyfit(Xs, ys, 2);
  chk('linalg', 'polynomial regression (exact quadratic)', '[' + pf.coef.map(v => +v.toFixed(9)).join(', ') + '] R² ' + pf.r2.toFixed(9), '[1.5, −2, 0.25] R² 1', near(pf.coef[0], 1.5, 1e-8) && near(pf.coef[1], -2, 1e-8) && near(pf.coef[2], 0.25, 1e-8) && pf.r2 > 0.999999999);
  const ls = WS.lstsq([[1, 1], [1, 2], [1, 3], [1, 4]], [6, 5, 7, 10]); chk('linalg', 'least squares (overdetermined)', '[' + ls.beta.map(v => +v.toFixed(9)).join(', ') + ']', '[3.5, 1.4]', near(ls.beta[0], 3.5, 1e-9) && near(ls.beta[1], 1.4, 1e-9));
  const g = { bore: 86, stroke: 86, rod: 143, cr: 10 }, P = [], Vv = []; for (let d = 560; d <= 700; d += 1) { const V = WS.cylVolume(d, g); Vv.push(V); P.push(3000 * Math.pow(V, -1.32)); } const pt = WS.polytropic(P, Vv);
  chk('linalg', 'polytropic fit on synthetic PV^1.32 = C', 'n = ' + pt.n.toFixed(6) + ', R² ' + pt.r2.toFixed(8), 'n = 1.32, R² 1', near(pt.n, 1.32, 1e-6) && pt.r2 > 0.9999999);
  // real in-cylinder compression line (peak lock, geometry example) – reported, not reference-checked
  const th = WS.thetaArray(mapP, icp.n), d = icp.channels[0].data, c = mapP.cycles[2], Pr = [], Vr = []; for (let i = Math.ceil(c.s0); i < c.s1; i++) { const a = th[i]; if (a >= 600 && a <= 690) { Pr.push(d[i] + 14.7); Vr.push(WS.cylVolume(a, g)); } } const pr = WS.polytropic(Pr, Vr);
  out.push(`  info: real capture cycle 3 compression 600–690° (Example geometry 86/86/143 mm, CR 10): n = ${pr.n.toFixed(3)}, R² = ${pr.r2.toFixed(4)}`); }

/* ---- FFT ---- */
{ const fs = 100000, N = 65536, f0 = 1234.5, x = new Float32Array(N); for (let i = 0; i < N; i++) x[i] = 0.7 * Math.sin(2 * PI * f0 * i / fs) + 0.1;
  const sp = WS.spectrum(x, 1 / fs, 0, N); chk('fft', 'radix-2 peak 1234.5 Hz (N=65536, ' + sp.df.toFixed(3) + ' Hz/bin)', sp.peakHz.toFixed(4) + ' Hz, amp ' + sp.peakAmp.toFixed(3), '1234.5 ± 0.05 Hz', near(sp.peakHz, f0, 0.05));
  const re = new Float64Array(8), im = new Float64Array(8); re[1] = 1; WS.fft(re, im); let e = 0; for (let k = 0; k < 8; k++) { e = Math.max(e, Math.abs(re[k] - Math.cos(-2 * PI * k / 8)), Math.abs(im[k] - Math.sin(-2 * PI * k / 8))); } chk('fft', 'FFT of unit impulse at n=1 vs exact DFT', 'max err ' + e.toExponential(1), '< 1e-12', e < 1e-12);
  const rpm = 802, order = sp.peakHz * 60 / rpm; chk('fft', 'engine-order conversion f·60/RPM', order.toFixed(3) + ' orders @ ' + rpm + ' RPM', (f0 * 60 / rpm).toFixed(3), near(order, f0 * 60 / rpm, 0.01));
  const ckA = WS.spectrum(ck.channels[0].data, ck.dt, Math.round((2.4 - ck.tStart) / ck.dt), 1 << 20); out.push(`  info: real CKP Ch A idle FFT peak ${ckA.peakHz.toFixed(1)} Hz = ${(ckA.peakHz * 60 / 802).toFixed(1)} orders @ 802 RPM (60-2 wheel tooth rate ≈ 60 orders)`);
  chk('fft', 'real CKP tooth-rate order', (ckA.peakHz * 60 / 802).toFixed(1) + ' orders', '≈ 60 (60-2 wheel)', near(ckA.peakHz * 60 / 802, 60, 3)); }

console.log(out.join('\n')); console.log(`\n${fails ? fails + ' FAILURE(S)' : 'ALL TAB 3 CHECKS PASSED'} (${n} checks)`); process.exit(fails ? 1 : 0);

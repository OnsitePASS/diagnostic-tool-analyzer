// Tab 5 (Ford IDS) verification: runs the exact <script id="ids-engine"> and <script id="ws-engine"> blocks from index.html in a Node vm sandbox
// (no eval / new Function) against the real IDS recordings in /workspace/ids-inspect/extracted (read-only; never shipped).
import fs from 'fs'; import vm from 'vm';
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const block = id => { const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)<\\/script>')); if (!m) throw new Error(id + ' block not found'); return m[1]; };
const ctx = { console, DecompressionStream, Date, Math }; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(block('ws-engine'), ctx); vm.runInContext(block('ids-engine'), ctx);
const IDS = ctx.IDS, WS = ctx.WS;
const DIR = '/workspace/ids-inspect/extracted/', ZIP = '/workspace/ids-inspect/12_F150_5.0L_Normal_Values.zip';
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
let pass = 0, fails = 0; const out = [];
function ok(label, cond, got) { if (cond) pass++; else fails++; out.push(`${cond ? 'PASS' : 'FAIL'}  ${label}${got !== undefined ? '  | ' + got : ''}`); }
function near(label, got, ref, tol) { ok(label, Math.abs(got - ref) <= tol, `got ${+(+got).toPrecision(8)} ref ${ref} ±${tol}`); }
function inR(label, v, lo, hi) { ok(label, v >= lo && v <= hi, `${+(+v).toPrecision(6)} in [${lo}, ${hi}]`); }
const files = fs.readdirSync(DIR).filter(f => f.endsWith('.ddl')).sort();
const pick = k => files.find(f => f.includes(k));
const S = {}; for (const k of ['DATALOGGER~0', 'DATALOGGER~1', 'GENERIC~0', 'GENERIC~1']) S[k] = IDS.parseDDL(ab(fs.readFileSync(DIR + pick(k))), pick(k));
const P = (s, id) => s.pids.find(p => p.id === id);
const pct = (a, q) => { const s = Array.from(a).filter(Number.isFinite).sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

out.push('=== 1. Binary .ddl parse (4 real recordings) ===');
const EXP = { 'DATALOGGER~0': { pids: 55, samples: 127014, mod: 'Engine' }, 'DATALOGGER~1': { pids: 55, samples: 127046, mod: 'Engine' }, 'GENERIC~0': { pids: 21, samples: 1461, mod: 'OBD2' }, 'GENERIC~1': { pids: 21, samples: 1454, mod: 'OBD2' } };
for (const [k, s] of Object.entries(S)) {
  const tot = s.pids.reduce((a, p) => a + p.n, 0);
  ok(`${k}: module "${EXP[k].mod}", index ${k.slice(-1)}`, s.module === EXP[k].mod && s.index === +k.slice(-1), s.module + ' #' + s.index);
  ok(`${k}: PID count = ${EXP[k].pids}`, s.pidCount === EXP[k].pids && s.pids.length === EXP[k].pids, s.pidCount);
  ok(`${k}: every byte consumed (no trailing/garbage)`, s.parsedBytes === s.bytes && s.fmtFallback === 0 && !s.warnings.length, `${s.parsedBytes}/${s.bytes} B, fallback ${s.fmtFallback}`);
  ok(`${k}: exact total samples = ${EXP[k].samples}`, tot === EXP[k].samples, tot);
  ok(`${k}: 2 series per PID (values + status), identical tick arrays`, s.pids.every(p => p.seriesCount === 2 && p.status && p.status.length === p.n), '');
  ok(`${k}: timestamps monotonic non-decreasing for all PIDs`, s.pids.every(p => p.monotonic), '');
  ok(`${k}: header pre/post trigger 12 s / 108 s`, s.preMs === 12000 && s.postMs === 108000, `${s.preMs}/${s.postMs}`);
  inR(`${k}: span (s)`, s.tLast - s.tFirst, 115, 130);
  ok(`${k}: every conversion formula agrees with the descriptor snapshot (raw → IDS value) or has none to check`, s.pids.every(p => p.conv.verified !== false), s.pids.filter(p => p.conv.verified).length + ' verified, ' + s.pids.filter(p => p.conv.verified === null).length + ' n/a, ' + s.pids.filter(p => p.conv.verified === false).map(p => p.id).join(',') + ' failed');
  ok(`${k}: no PID left as raw/unknown conversion`, s.pids.every(p => p.conv.source !== 'raw'), s.pids.filter(p => p.conv.source === 'raw').map(p => p.id).join(','));
}
const per = s => s.pids.map(p => p.n); 
ok('DATALOGGER~0 per-PID sample counts 2308…2311', Math.min(...per(S['DATALOGGER~0'])) === 2308 && Math.max(...per(S['DATALOGGER~0'])) === 2311, Math.min(...per(S['DATALOGGER~0'])) + '…' + Math.max(...per(S['DATALOGGER~0'])));
ok('GENERIC~0 per-PID sample counts 69…70', Math.min(...per(S['GENERIC~0'])) === 69 && Math.max(...per(S['GENERIC~0'])) === 70, Math.min(...per(S['GENERIC~0'])) + '…' + Math.max(...per(S['GENERIC~0'])));
ok('enhanced PID list includes VCT ×15, CYL ×8, fuel/O2/lambda', ['VCTSYS', 'VCT_INTK_DSD', 'VCT_EXH_DSD', 'VCT_INT_ACT1', 'VCT_INT_ACT2', 'VCT_EXH_ACT1', 'VCT_EXH_ACT2', 'VCT_INT_DC1', 'VCT_INT_DC2', 'VCT_EXH_DC1', 'VCT_EXH_DC2', 'VCT_INT_DIF1', 'VCT_INT_DIF2', 'VCT_EXH_DIF1', 'VCT_EXH_DIF2', 'CYL_1_ACCL', 'CYL_8_ACCL', 'LONGFT1', 'SHRTFT2', 'EQ_RAT11', 'EQRAT11_DSD', 'O2S11_CUR', 'RO2FT2'].every(id => P(S['DATALOGGER~0'], id)));
ok('generic PID list = 21 OBD-II Mode 1 PIDs incl. VPWR, LFT1, SFT2, O2S22', ['ALV', 'APP_E', 'EQ_RAT', 'EQ_RAT11', 'EQ_RAT21', 'FUELSYS1', 'LFT1', 'LFT2', 'LOAD', 'MAF', 'O2S11', 'O2S12', 'O2S21', 'O2S22', 'RPM', 'SFT1', 'SFT2', 'SPARKADV', 'TAC_PCT', 'VPWR', 'VS'].every(id => P(S['GENERIC~0'], id)));
ok('"#"-flagged IDS PIDs keep clean ids (RPM, SPARKADV, VCT_*_DSD)', P(S['DATALOGGER~0'], 'RPM').flagged && P(S['DATALOGGER~0'], 'SPARKADV').flagged && P(S['DATALOGGER~0'], 'VCT_INTK_DSD').flagged);
ok('ETC [TAC_PCT] mnemonic -> id ETC_TAC_PCT', !!P(S['DATALOGGER~0'], 'ETC_TAC_PCT'));
ok('negative raw values decode (int64 sign extension): VCT_INT_ACT1 min < 0', IDS.stats(P(S['DATALOGGER~0'], 'VCT_INT_ACT1').eng).min < 0);
const tick = P(S['DATALOGGER~0'], 'APP').tick; ok('first APP sample tick = 0x0A188663 (offset 0x517 in the file)', tick[0] === 0x0a188663, '0x' + tick[0].toString(16));
near('first APP sample t (s, rel. trigger 0x0A18B57E)', P(S['DATALOGGER~0'], 'APP').t[0], (0x0a188663 - 0x0a18b57e) / 1000, 1e-9);

out.push('\n=== 2. Physical sanity (decoded engineering values) ===');
const table = [];
function phys(k, id, lo, hi, unit, qlo = 0, qhi = 1) { const p = P(S[k], id), st = IDS.stats(p.eng); const a = qlo ? pct(p.eng, qlo) : st.min, b = qhi < 1 ? pct(p.eng, qhi) : st.max; ok(`${k} ${id} ${qlo ? 'p' + qlo * 100 + '…p' + qhi * 100 : 'min…max'} in [${lo}, ${hi}] ${unit}`, a >= lo && b <= hi, `${a.toFixed(3)} … ${b.toFixed(3)} (avg ${st.avg.toFixed(3)})`); }
function clLam(k, id, fs) { const s = S[k], g = IDS.makeGrid(s.tFirst, s.tLast, IDS.autoDt(s.pids)), lam = IDS.toGrid(P(s, id), g, 'zoh', 0, 0, null), st = IDS.toGrid(P(s, fs), g, 'zoh', 0, 0, null), v = []; for (let i = 0; i < g.n; i++) if (st[i] === 2 && isFinite(lam[i])) v.push(lam[i]); const md = IDS.median(v), q1 = pct(v, 0.25), q3 = pct(v, 0.75); ok(`${k} ${id} closed-loop (${fs} = CL) λ p25…p75 in [0.95, 1.05]`, q1 >= 0.95 && q3 <= 1.05, `median ${md.toFixed(3)}, p25 ${q1.toFixed(3)}, p75 ${q3.toFixed(3)}, ${v.length} pts; λ 2.0 = DFSO/fuel-cut ceiling`); }
for (const k of ['DATALOGGER~0', 'DATALOGGER~1']) {
  phys(k, 'RPM', 550, 6500, 'rpm'); phys(k, 'BARO', 90, 105, 'kPa'); phys(k, 'CHT', 70, 115, '°C');
  clLam(k, 'EQ_RAT11', 'FUELSYS'); clLam(k, 'EQ_RAT21', 'FUELSYS'); phys(k, 'EQRAT11_DSD', 0.8, 1.06, 'λ');
  phys(k, 'LONGFT1', -25, 25, '%'); phys(k, 'LONGFT2', -25, 25, '%'); phys(k, 'SHRTFT1', -25, 25, '%'); phys(k, 'SHRTFT2', -25, 25, '%');
  phys(k, 'VCT_INT_ACT1', -60, 10, '°'); phys(k, 'VCT_INT_ACT2', -60, 10, '°'); phys(k, 'VCT_EXH_ACT1', -5, 60, '°'); phys(k, 'VCT_EXH_ACT2', -5, 60, '°');
  phys(k, 'MAF', 2, 320, 'g/s'); phys(k, 'SPARKADV', -15, 60, '°'); phys(k, 'ETC_ACT', 0, 90, '°'); phys(k, 'TP1', 5, 100, '%'); phys(k, 'O2S12', -0.2, 1.1, 'V'); phys(k, 'VSS', 0, 200, 'km/h');
  const r = P(S[k], 'RPM'), m = P(S[k], 'MAF'); const idle = []; for (let i = 0; i < Math.min(r.n, m.n); i++) if (r.eng[i] < 750) idle.push(m.eng[i]); inR(`${k} idle MAF (RPM < 750) median g/s`, IDS.median(idle), 3, 9);
}
for (const k of ['GENERIC~0', 'GENERIC~1']) { phys(k, 'RPM', 550, 6500, 'rpm'); phys(k, 'VPWR', 12, 14.8, 'V'); clLam(k, 'EQ_RAT11', 'FUELSYS1'); phys(k, 'SFT1', -25, 25, '%'); phys(k, 'LFT1', -25, 25, '%'); phys(k, 'MAF', 2, 320, 'g/s'); phys(k, 'O2S12', 0, 1.3, 'V'); phys(k, 'SPARKADV', -15, 60, '°'); }
// internal consistency: PCM's own "desired − actual" PID vs our math
{ const s = S['DATALOGGER~0'], g = IDS.makeGrid(s.tFirst, s.tLast, 0.05), G = id => IDS.toGrid(P(s, id), g, 'linear', 10, 0, null);
  const err = IDS.evalMath({ type: 'bin', op: '-', a: 'VCT_INTK_DSD', b: 'VCT_INT_ACT1' }, { VCT_INTK_DSD: G('VCT_INTK_DSD'), VCT_INT_ACT1: G('VCT_INT_ACT1') }, g), dif = G('VCT_INT_DIF1');
  const r = IDS.pearson(err, dif); ok('math VCT_INTK_DSD − VCT_INT_ACT1 tracks the PCM\'s own VCT_INT_DIF1 (r > 0.9)', r > 0.9, 'r = ' + r.toFixed(3));
  const ds = IDS.deltaStats(err, dif); ok('… median |difference| < 1.5° (async polling skew only)', IDS.median(Array.from(err).map((v, i) => Math.abs(v - dif[i])).filter(Number.isFinite)) < 1.5, 'mean Δ ' + ds.mean.toFixed(2) + '°, rms ' + ds.rms.toFixed(2) + '°'); }

out.push('\n=== 3. Resampling event-driven samples onto a common time base ===');
{ const t = Float64Array.from([0, 0.013, 0.05, 0.051, 0.12, 0.2, 0.31, 0.33, 0.47, 0.5]), f = x => 3 * x - 1, v = t.map(f), g = IDS.makeGrid(0, 0.5, 0.01);
  const L = IDS.resample(t, v, g, 'linear'); let e = 0; for (let i = 0; i < g.n; i++) e = Math.max(e, Math.abs(L[i] - f(g.t0 + i * g.dt))); near('linear: exact on a linear signal, non-uniform t (max err)', e, 0, 1e-12);
  const Z = IDS.resample(t, v, g, 'zoh'); let zok = true; for (let i = 0; i < g.n; i++) { const tg = g.t0 + i * g.dt; let j = 0; while (j + 1 < t.length && t[j + 1] <= tg + 1e-12) j++; if (Math.abs(Z[i] - v[j]) > 1e-12) zok = false; } ok('ZOH: every grid point = last sample at or before it', zok);
  ok('grid n = 51 for 0…0.5 s @ 10 ms', g.n === 51, g.n);
  const g2 = IDS.makeGrid(-0.1, 0.6, 0.05), L2 = IDS.resample(t, v, g2, 'linear'); ok('NaN outside the sampled span (before first / after last)', isNaN(L2[0]) && isNaN(L2[1]) && isNaN(L2[g2.n - 1]) && isFinite(L2[2]));
  const tg = Float64Array.from([0, 0.1, 0.2, 2.0, 2.1]), vg = Float64Array.from([1, 2, 3, 4, 5]), gg = IDS.makeGrid(0, 2.1, 0.1), Lg = IDS.resample(tg, vg, gg, 'linear', 0.5); ok('gap > maxGap breaks the line (NaN) instead of bridging', isNaN(Lg[10]) && Lg[1] === 2 && Lg[21] === 5);
  const d1 = IDS.dedupe(Float64Array.from([0, 0, 1, 1, 1, 2]), Float64Array.from([1, 3, 5, 6, 10, 7]), 'mean'), d2 = IDS.dedupe(Float64Array.from([0, 0, 1, 1, 1, 2]), Float64Array.from([1, 3, 5, 6, 10, 7]), 'last');
  ok('dedupe same-tick samples: mean (linear) / last (ZOH)', d1.t.length === 3 && d1.v[0] === 2 && d1.v[1] === 7 && d2.v[0] === 3 && d2.v[1] === 10, Array.from(d1.v) + ' / ' + Array.from(d2.v));
  const sin = x => Math.sin(2 * Math.PI * 0.5 * x), ts = []; let x = 0; while (x < 10) { ts.push(x); x += 0.03 + 0.04 * ((ts.length * 7919) % 13) / 13; } const T = Float64Array.from(ts), gs = IDS.makeGrid(0, T[T.length - 1], 0.05), Ls = IDS.resample(T, T.map(sin), gs, 'linear'); let es = 0; for (let i = 0; i < gs.n; i++) es = Math.max(es, Math.abs(Ls[i] - sin(gs.t0 + i * gs.dt))); ok('linear: 0.5 Hz sine polled at jittered 30–70 ms → max err < 0.02', es < 0.02, es.toFixed(4)); }
{ const s = S['DATALOGGER~0']; near('auto time base (median poll) for enhanced = 50 ms (20 Hz)', IDS.autoDt(s.pids), 0.05, 1e-12); near('auto time base for generic = 2 s', IDS.autoDt(S['GENERIC~0'].pids), 2, 1e-12);
  const g = IDS.makeGrid(s.tFirst, s.tLast, 0.05), p = P(s, 'RPM'), y = IDS.toGrid(p, g, 'linear', 10, 0, null), st = IDS.stats(y); ok('real RPM on 20 Hz grid: n=' + g.n + ', range preserved', g.n === 2404 && st.min >= 650 && st.max <= 5800, `${st.min.toFixed(1)}…${st.max.toFixed(1)}, ${st.n} finite`);
  const yz = IDS.toGrid(p, g, 'zoh', 10, 0, null), raw = new Set(Array.from(p.eng)); ok('real RPM ZOH: every grid value is an actual raw sample value', Array.from(yz).filter(Number.isFinite).every(v => raw.has(v))); }

out.push('\n=== 4. Filters, phase shift ===');
{ const n = 400, dt = 0.05, c = new Float64Array(n).fill(7.5);
  ok('moving average / Savitzky-Golay / Butterworth LP keep a constant', ['movavg', 'savgol', 'butterlp'].every(t => IDS.stats(IDS.applyFilter(c, dt, { type: t, win: 0.5, order: 2, fc: 1 })).max - 7.5 < 1e-9));
  const q = new Float64Array(n).map((_, i) => 0.3 * i * i - 2 * i + 1), sg = IDS.savgol(q, 11, 2); let e = 0; for (let i = 0; i < n; i++) e = Math.max(e, Math.abs(sg[i] - q[i]) / Math.max(1, Math.abs(q[i]))); near('Savitzky-Golay (order 2) reproduces a quadratic exactly, edges included', e, 0, 1e-8);
  const fs = 1 / dt, fc = 1, sn = new Float64Array(4000).map((_, i) => Math.sin(2 * Math.PI * fc * i * dt)), lp = IDS.applyFilter(sn, dt, { type: 'butterlp', fc: fc }); let a = 0; for (let i = 1000; i < 3000; i++) a = Math.max(a, Math.abs(lp[i])); near('Butterworth LP zero-phase gain at fc = |H|² = 0.5', a, IDS.butterMag2(fc, fc, fs), 0.01);
  const hp = IDS.applyFilter(new Float64Array(2000).map((_, i) => 5 + Math.sin(2 * Math.PI * 3 * i * dt)), dt, { type: 'butterhp', fc: 0.5 }); near('Butterworth HP removes DC (mean)', IDS.stats(hp, 200, 1800).avg, 0, 0.02);
  const step = new Float64Array(200).map((_, i) => i >= 20 ? 1 : 0), em = IDS.applyFilter(step, dt, { type: 'ema', tau: 0.5 }); near('1st-order lag: 63.2 % at t = τ', em[29], 1 - Math.exp(-1), 0.005);
  const ma = IDS.movavg(Float64Array.from([0, 0, 3, 0, 0]), 3); ok('moving average window 3 (centered)', ma[1] === 1 && ma[2] === 1 && ma[3] === 1);
  const withNaN = Float64Array.from([1, 2, 3, NaN, NaN, 10, 11, 12]), fn = IDS.applyFilter(withNaN, 0.1, { type: 'movavg', win: 0.3 }); ok('filters run per finite segment (NaN gaps never smear)', isNaN(fn[3]) && fn[1] === 2 && fn[6] === 11);
  const f = i => Math.sin(2 * Math.PI * 0.2 * i * dt), xs = new Float64Array(n).map((_, i) => f(i)), sh = IDS.shift(xs, dt, 0.5); near('shift +0.5 s (integer samples): y(t) = x(t − 0.5)', sh[100], f(100 - 10), 1e-12);
  const sh2 = IDS.shift(xs, dt, 0.125); near('shift +125 ms (fractional 2.5 samples, linear)', sh2[100], (f(97) + f(98)) / 2, 1e-12); ok('shift leaves NaN where no source data', isNaN(sh[0]) && isNaN(sh[9]) && isFinite(sh[10]));
  near('shift −0.5 s', IDS.shift(xs, dt, -0.5)[100], f(110), 1e-12);
  const go = IDS.gainOffset(Float64Array.from([1, 2]), 2, 0.5); ok('gain/offset y = 2x + 0.5', go[0] === 2.5 && go[1] === 4.5); }
{ const s = S['DATALOGGER~0'], g = IDS.makeGrid(s.tFirst, s.tLast, 0.05), a = IDS.toGrid(P(s, 'RPM'), g, 'linear', 10, 0, null), b = IDS.shift(a, g.dt, 0.6), xc = IDS.crossCorr(a, b, 40); ok('cross-correlation recovers a 0.6 s transport delay on real RPM (lag +12 samples)', xc.lag === 12 && xc.r > 0.999, `lag ${xc.lag}, r ${xc.r.toFixed(4)}`); }

out.push('\n=== 5. Math channels (CSP-safe: binary ops + Scope Analyzer expression parser) ===');
{ const g = IDS.makeGrid(0, 1, 0.1), A = new Float64Array(g.n).map((_, i) => i), B = new Float64Array(g.n).fill(2), V = { A, B };
  ok('A − B, A + B, A × B, A ÷ B, |A − B|', IDS.evalMath({ type: 'bin', op: '-', a: 'A', b: 'B' }, V, g)[5] === 3 && IDS.evalMath({ type: 'bin', op: '+', a: 'A', b: 'B' }, V, g)[5] === 7 && IDS.evalMath({ type: 'bin', op: '*', a: 'A', b: 'B' }, V, g)[5] === 10 && IDS.evalMath({ type: 'bin', op: '/', a: 'A', b: 'B' }, V, g)[5] === 2.5 && IDS.evalMath({ type: 'bin', op: 'absdiff', a: 'A', b: 'B' }, V, g)[0] === 2);
  ok('A ÷ 0 → NaN (no Infinity spikes)', isNaN(IDS.binary(Float64Array.from([1]), Float64Array.from([0]), '/')[0]));
  const q = new Float64Array(g.n).map((_, i) => (i * 0.1) ** 2), d = IDS.evalMath({ type: 'deriv', a: 'Q' }, { Q: q }, g); near('dA/dt of t² = 2t (central diff, t = 0.5)', d[5], 1.0, 1e-9);
  const ex = IDS.evalMath({ type: 'expr', expr: '(A + B) * 2 - abs(A - 7)' }, V, g, WS); near('expression engine (WS parser, no eval): (A+B)*2 − abs(A−7) at i=3', ex[3], (3 + 2) * 2 - 4, 1e-6);
  let threw = false; try { IDS.evalMath({ type: 'expr', expr: 'constructor.constructor("x")()' }, V, g, WS); } catch (e) { threw = true; } ok('expression engine rejects code-injection attempts', threw);
  const rc = IDS.rollingCorr(A, A.map(v => -3 * v + 1), 5); ok('rolling correlation of anti-correlated signals = −1', Math.abs(rc[5] + 1) < 1e-9);
  const z = IDS.zscore(Float64Array.from([1, 2, 3])); ok('z-score', Math.abs(z[0] + 1) < 1e-12 && Math.abs(z[2] - 1) < 1e-12); }
{ const ids0 = S['DATALOGGER~0'].pids.map(p => p.id), idsG = S['GENERIC~0'].pids.map(p => p.id);
  const rE = IDS.MATH_PRESETS.filter(p => IDS.resolvePreset(p, ids0)), rG = IDS.MATH_PRESETS.filter(p => IDS.resolvePreset(p, idsG));
  ok('math presets resolvable on enhanced recording', rE.length === IDS.MATH_PRESETS.length, rE.length + '/' + IDS.MATH_PRESETS.length);
  ok('math presets resolvable on generic recording (STFT/LTFT/λ/MAF/RPM aliases)', ['TFT1', 'TFT2', 'FT_B1_B2', 'LAM_ERR1', 'LAM_ERR2', 'MAF_PER_KRPM', 'DRPM'].every(n => rG.some(p => p.name === n)), rG.map(p => p.name).join(','));
  const s = S['DATALOGGER~0'], g = IDS.makeGrid(s.tFirst, s.tLast, 0.05), vars = {}; s.pids.forEach(p => Object.defineProperty(vars, p.id, { enumerable: true, get: () => IDS.toGrid(p, g, 'linear', 10, 0, null) }));
  const tft = IDS.evalMath(IDS.resolvePreset(IDS.MATH_PRESETS.find(p => p.name === 'TFT1'), ids0), vars, g, WS), st = vars.SHRTFT1, lt = vars.LONGFT1; let e = 0; for (let i = 0; i < g.n; i++) if (isFinite(tft[i])) e = Math.max(e, Math.abs(tft[i] - st[i] - lt[i])); near('preset Total Fuel Trim B1 = STFT1 + LTFT1 (real data)', e, 0, 1e-9);
  const fbd = IDS.evalMath(IDS.resolvePreset(IDS.MATH_PRESETS.find(p => p.name === 'FT_B1_B2'), ids0), vars, g, WS), fbs = IDS.stats(fbd); inR('preset Bank1 vs Bank2 fuel trim diff (avg %) small on a healthy truck', fbs.avg, -3, 3);
  const cyl = IDS.evalMath(IDS.resolvePreset(IDS.MATH_PRESETS.find(p => p.name === 'CYL_SPREAD'), ids0), vars, g, WS); ok('preset cylinder accel spread ≥ 0 everywhere', Array.from(cyl).filter(Number.isFinite).every(v => v >= 0), IDS.stats(cyl).max.toFixed(3));
  const corr = IDS.evalMath(IDS.resolvePreset(IDS.MATH_PRESETS.find(p => p.name === 'VCT_FT1_CORR'), ids0), vars, g, WS), cs = IDS.stats(corr); ok('preset VCT vs fuel trim rolling r within [−1, 1]', cs.min >= -1 - 1e-9 && cs.max <= 1 + 1e-9, cs.min.toFixed(2) + '…' + cs.max.toFixed(2));
  const lam = IDS.evalMath(IDS.resolvePreset(IDS.MATH_PRESETS.find(p => p.name === 'LAM_ERR1'), ids0), vars, g, WS); inR('preset Lambda error B1 median', IDS.median(Array.from(lam).filter(Number.isFinite)), -0.05, 0.05);
  const csv = IDS.toCSV(g, [{ name: 'RPM', unit: 'rpm', data: vars.RPM }, { name: 'TFT1', unit: '%', data: tft }], ['test']); const lines = csv.trim().split('\n'); ok('CSV export: header + one row per grid point', lines[1] === 't_s,RPM [rpm],TFT1 [%]' && lines.length === g.n + 2, lines.length + ' lines'); }

out.push('\n=== 6. Live vs Normal Values reference overlay ===');
for (const [lk, rk, n] of [['DATALOGGER~0', 'DATALOGGER~1', 55], ['GENERIC~0', 'GENERIC~1', 21]]) {
  const L = S[lk], R = S[rk], m = IDS.matchSessions(L, R); ok(`${lk} vs ${rk}: ${n}/${n} PIDs matched by mnemonic`, m.matched.length === n && !m.liveOnly.length && !m.refOnly.length, m.matched.length);
  const dt = IDS.autoDt(L.pids), g = IDS.makeGrid(L.tFirst, L.tLast, dt), rp = P(R, 'RPM'), lp = P(L, 'RPM');
  const r0 = IDS.toGrid(rp, g, 'linear', 10, 0, null), k = 3, rk3 = IDS.toGrid(rp, g, 'linear', 10, k * dt, null); let e = 0, c = 0; for (let i = k; i < g.n; i++) if (isFinite(rk3[i]) && isFinite(r0[i - k])) { e = Math.max(e, Math.abs(rk3[i] - r0[i - k])); c++; }
  ok(`${lk}: reference offset +${(k * dt).toFixed(2)} s = ref trace moved right by ${k} grid steps`, e < 1e-9 && c > g.n / 2, `max err ${e}, ${c} pts`);
  const self = IDS.deltaStats(IDS.toGrid(lp, g, 'linear', 10, 0, null), IDS.toGrid(lp, g, 'linear', 10, 0, null)); ok(`${lk}: live vs itself → Δ = 0`, self.rms === 0 && self.n > 0);
  const l0 = IDS.toGrid(lp, g, 'linear', 10, 0, null), ds = IDS.deltaStats(l0, r0); ok(`${lk} vs ${rk}: RPM Δ stats finite over the overlap`, ds.n > (lk.startsWith('G') ? 40 : 1500) && isFinite(ds.rms), `n ${ds.n}, mean Δ ${ds.mean.toFixed(0)} rpm, rms ${ds.rms.toFixed(0)} rpm`);
  const cov = Array.from(r0).filter(Number.isFinite).length; ok(`${lk}: reference resampled onto the live grid (${g.n} pts @ ${1 / dt} Hz)`, r0.length === g.n && cov > g.n * 0.9, cov + ' finite');
  const idl = p => { const v = IDS.toGrid(p, g, 'linear', 10, 0, null); return IDS.median(Array.from(v).filter(x => isFinite(x) && x < 800)); }; ok(`${lk} vs ${rk}: idle RPM in both sessions 550…900 rpm`, idl(lp) >= 550 && idl(lp) <= 900 && idl(rp) >= 550 && idl(rp) <= 900, `live ${idl(lp).toFixed(0)} rpm, ref ${idl(rp).toFixed(0)} rpm`);
}

out.push('\n=== 7. ZIP loading (zero-dependency, DecompressionStream) ===');
{ const zb = ab(fs.readFileSync(ZIP)), ents = IDS.readZipEntries(zb); ok('zip central directory read', ents.length >= 10, ents.length + ' entries');
  const dd = await IDS.unzipDDL(zb); ok('4 .ddl entries inflated', dd.length === 4, dd.map(d => d.name.slice(-16)).join(' '));
  const same = dd.every(d => { const k = ['DATALOGGER~0', 'DATALOGGER~1', 'GENERIC~0', 'GENERIC~1'].find(k => d.name.includes(k)); return Buffer.compare(Buffer.from(d.buffer), fs.readFileSync(DIR + pick(k))) === 0; }); ok('inflated bytes identical to the extracted files', same); }

out.push('\n=== 8. Static checks on the shipped index.html ===');
const ids = block('ids-engine'), t5 = html.slice(html.indexOf('TAB 5: FORD IDS'), html.indexOf('/* Tab 1 channel strip */'));
ok('CSP meta present; connect-src allows only the NHTSA VIN Decode host (v2.3.0)', /http-equiv="Content-Security-Policy"[^>]*connect-src https:\/\/vpic\.nhtsa\.dot\.gov(?!\s*[^;"])/.test(html));
ok('robots noindex, nofollow', /<meta name="robots" content="noindex, nofollow">/.test(html));
ok('no external <script src> / stylesheet / CDN references', !/<script[^>]+src=/i.test(html) && !/<link[^>]+stylesheet/i.test(html) && !/(cdn|unpkg|jsdelivr|googleapis|cloudflare)\./i.test(html));
ok('no eval( / new Function in Ford IDS engine + UI', !/\beval\s*\(|new\s+Function\b/.test(ids + t5));
ok('no eval( / new Function anywhere in index.html', !/\beval\s*\(|new\s+Function\b/.test(html));
ok('no fetch / XMLHttpRequest / WebSocket in Ford IDS code', !/\bfetch\s*\(|XMLHttpRequest|WebSocket/.test(ids + t5));
ok('no VIN / file id / real capture baked in', !/CFC68981|1FTFW1CF7|FILE_138770|1FT[A-Z0-9]{14}/.test(html) && !/DATALOGGER~|GENERIC~/.test(html), '');
ok('Ford IDS tab button + tab5 container + loaders present', html.includes('<button data-tab="5">Ford IDS</button>') && html.includes('<main id="tab5"') && html.includes('Load Normal Values Reference .ddl') && html.includes('id="f_refOff"'));
ok('existing pages untouched (4 original nav buttons present, v2.3.0 names)', ['In-Cylinder Pressure', 'CKP CMP Firing', '8 Channel Scope', 'Power Stroke Diesel'].every(t => html.includes('>' + t + '</button>')));

console.log(out.join('\n'));
const fmt = (v, d = 2) => Number.isFinite(v) ? v.toFixed(d) : '–';
console.log('\n=== Decoded PID summary: DATALOGGER~0 and GENERIC~0 ===');
for (const k of ['DATALOGGER~0', 'GENERIC~0']) { console.log(`\n${k} (${S[k].module}, ${S[k].pidCount} PIDs, span ${fmt(S[k].tFirst)} … ${fmt(S[k].tLast)} s rel. trigger)`); console.log('id'.padEnd(14) + 'conversion'.padEnd(25) + 'unit'.padEnd(6) + 'n'.padStart(6) + 'Hz'.padStart(7) + 'min'.padStart(10) + 'avg'.padStart(10) + 'max'.padStart(10) + '  check'); for (const p of S[k].pids) { const s = IDS.stats(p.eng); console.log(p.id.padEnd(14) + p.conversion.padEnd(25) + (p.unit || '-').padEnd(6) + String(p.n).padStart(6) + fmt(p.pollHz, 2).padStart(7) + fmt(s.min, 3).padStart(10) + fmt(s.avg, 3).padStart(10) + fmt(s.max, 3).padStart(10) + '  ' + (p.conv.verified ? 'ok' : p.conv.verified === null ? 'n/a' : 'FAIL')); } }
console.log(fails ? `\n${fails} TAB 5 CHECK(S) FAILED (${pass} passed)` : `\nALL TAB 5 CHECKS PASSED (${pass} checks)`);
process.exit(fails ? 1 : 0);

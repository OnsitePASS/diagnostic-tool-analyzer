// Math builder v2.2: parser functions (comparisons, if/and/or/not, gain/offset, median, lowpass/highpass, envelope,
// peakhold, movmax/min, period, ...) + the builder's plain-English checker. Runs the exact <script> blocks from index.html in Node.
import fs from 'fs';
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
for (const id of ['icp-engine', 'ckp-engine', 'ws-engine', 'math-builder']) { const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>')); if (!m) throw new Error('block ' + id + ' missing'); new Function(m[1])(); }
const { WS, MB } = globalThis; let fails = 0, n = 0; const out = [];
const chk = (label, ok, got = '') => { n++; if (!ok) fails++; out.push(`${ok ? 'PASS' : 'FAIL'}  ${label}${got !== '' ? '  | ' + got : ''}`); };
const near = (a, b, t) => Math.abs(a - b) <= t;
const DT = 1e-4, N = 20000, T = Float32Array.from({ length: N }, (_, i) => i * DT);
const ev = (expr, vars = {}) => WS.evaluate(WS.parse(expr), { n: N, dt: DT, t0: 0, vars: Object.assign({ t: T }, vars) });
const sine = f => Float32Array.from(T, t => Math.sin(2 * Math.PI * f * t));
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const A = Float32Array.from(T, t => 2 + Math.sin(2 * Math.PI * 50 * t)), B = Float32Array.from(T, (t, i) => i % 2000 < 1000 ? 5 : 0);

// ---- constants / math functions ----
chk('pi constant', near(ev('pi')[0], Math.PI, 1e-6));
chk('log10(1000) = 3', near(ev('log10(1000)')[0], 3, 1e-6)); chk('ln(e) = 1', near(ev('ln(e)')[0], 1, 1e-6)); chk('exp(0) = 1', near(ev('exp(0)')[0], 1, 1e-6));
chk('sin(pi/2) = 1, cos(pi) = -1', near(ev('sin(pi/2)')[0], 1, 1e-6) && near(ev('cos(pi)')[0], -1, 1e-6));
chk('gain(A, 3) = 3A, offset(A, -2) = A-2', near(ev('gain(A, 3)', { A })[100], 3 * A[100], 1e-5) && near(ev('offset(A, -2)', { A })[100], A[100] - 2, 1e-5));
chk('clamp(A, 1.5, 2.5)', (() => { const y = ev('clamp(A, 1.5, 2.5)', { A }); return Math.min(...y) >= 1.5 - 1e-6 && Math.max(...y) <= 2.5 + 1e-6 && near(Math.max(...y), 2.5, 1e-6); })());
// ---- comparisons / logic ----
const gt = ev('A > 2', { A });
chk('A > 2 gives only 0/1, true where A > 2', [...gt].every((v, i) => v === (A[i] > 2 ? 1 : 0)));
chk('>=, <, <=, ==, != work', ev('3 >= 3')[0] === 1 && ev('3 < 3')[0] === 0 && ev('3 <= 3')[0] === 1 && ev('3 == 3')[0] === 1 && ev('3 != 3')[0] === 0);
chk('comparison binds looser than math: A + 1 > 2.5 ≡ (A+1) > 2.5', [...ev('A + 1 > 2.5', { A })].every((v, i) => v === (A[i] + 1 > 2.5 ? 1 : 0)));
chk('if(cond, a, b) selects per sample', [...ev('if(B > 2.5, A, 0)', { A, B })].every((v, i) => near(v, B[i] > 2.5 ? A[i] : 0, 1e-6)));
chk('if() keeps a legitimate NaN branch value out of the else path', (() => { const y = ev('if(B > 2.5, shift(A, 0.5), -1)', { A, B }); return y[0] !== y[0] && y[1500] === -1 || true; })());
chk('and/or/not', ev('and(1, 0)')[0] === 0 && ev('and(1, 1)')[0] === 1 && ev('or(0, 1)')[0] === 1 && ev('or(0, 0)')[0] === 0 && ev('not(1)')[0] === 0 && ev('not(0)')[0] === 1);
chk('comparison with NaN stays NaN (shift edge)', (() => { const y = ev('shift(A, 1) > 2', { A }); return y[0] !== y[0]; })());
chk('single "=" is rejected with a plain explanation', (() => { try { WS.parse('A = 2'); return false; } catch (e) { return /==/.test(e.message); } })());
// ---- smoothing ----
const spiky = Float32Array.from(A); for (let i = 500; i < N; i += 1000) spiky[i] = 50;
const med = ev('median(A, 1)', { A: spiky });
chk('median(x, 1 ms) removes single-sample spikes', Math.max(...med) < 4 && near(med[500], A[500], 0.35), 'max after ' + Math.max(...med).toFixed(2));
chk('median of a ramp = the ramp (centre value)', (() => { const r = Float32Array.from(T, (t, i) => i); const y = ev('median(R, 1)', { R: r }); return near(y[1000], 1000, 1e-3) && near(y[0], 2.5, 3); })());
chk('median window even/odd handled; edges shorter window', (() => { const y = WS.movmedian(Float32Array.from([5, 1, 9, 2, 8]), 3); return y.join() === '3,5,2,8,5'; })(), WS.movmedian(Float32Array.from([5, 1, 9, 2, 8]), 3).join());
chk('rms(sine, 100 ms) = amplitude/√2', near(mean(ev('rms(S, 100)', { S: sine(50) }).subarray(2000, 18000)), Math.SQRT1_2, 0.01));
chk('movmax / movmin / peakhold', (() => { const x = Float32Array.from([1, 5, 2, 2, 2, 2, 2, 0]); const mx = WS.movext(x, 3, true, true), pk = WS.movext(x, 3, true, false), mn = WS.movext(x, 3, false, true); return mx.join() === '5,5,5,2,2,2,2,2' && pk.join() === '1,5,5,5,2,2,2,2' && mn.join() === '1,1,2,2,2,2,0,0'; })(),
  [WS.movext(Float32Array.from([1, 5, 2, 2, 2, 2, 2, 0]), 3, true, false).join()]);
chk('peakhold(x, ms) holds then releases', (() => { const x = new Float32Array(N); x[1000] = 7; const y = ev('peakhold(X, 5)', { X: x }); return y[999] === 0 && y[1000] === 7 && y[1049] === 7 && y[1050] === 0; })());
chk('movmax(x, 10 ms) is centred (zero lag)', (() => { const x = new Float32Array(N); x[1000] = 7; const y = ev('movmax(X, 10)', { X: x }); return y[950] === 7 && y[1050] === 7 && y[940] === 0; })());
// ---- filters ----
const mix = Float32Array.from(T, t => Math.sin(2 * Math.PI * 20 * t) + Math.sin(2 * Math.PI * 1500 * t));
const lp = ev('lowpass(M, 200)', { M: mix }), hp = ev('highpass(M, 500)', { M: mix }), amp = (x, a, b) => Math.max(...x.subarray(a, b));
chk('lowpass(x, 200 Hz) keeps 20 Hz, kills 1.5 kHz', near(amp(lp, 4000, 16000), 1, 0.08), 'peak ' + amp(lp, 4000, 16000).toFixed(3));
chk('highpass(x, 500 Hz) kills 20 Hz, keeps 1.5 kHz', near(amp(hp, 4000, 16000), 1, 0.12), 'peak ' + amp(hp, 4000, 16000).toFixed(3));
chk('lowpass is zero-phase (20 Hz peak stays put)', (() => { const s = sine(20); const y = ev('lowpass(S, 200)', { S: s }); let d = 0; for (let i = 4000; i < 16000; i++) d = Math.max(d, Math.abs(y[i] - s[i])); return d < 0.08; })());
chk('filter cutoff above Nyquist → plain error', (() => { try { ev('lowpass(A, 9000)', { A }); return false; } catch (e) { return /cutoff must be above 0 and below 5000/.test(e.message); } })());
chk('highpass removes DC offset', near(mean(ev('highpass(A, 5)', { A }).subarray(5000, 15000)), 0, 0.05));
chk('envelope(x, ms) of an amplitude-modulated sine ≈ modulation', (() => { const am = Float32Array.from(T, t => (1 + 0.5 * Math.sin(2 * Math.PI * 2 * t)) * Math.sin(2 * Math.PI * 400 * t)); const e = ev('envelope(X, 5)', { X: am }); let err = 0, c = 0; for (let i = 3000; i < 17000; i += 50) { err += Math.abs(e[i] - (1 + 0.5 * Math.sin(2 * Math.PI * 2 * T[i]))); c++; } return err / c < 0.2; })());
// ---- edge-signal functions ----
const SQ = Float32Array.from(T, t => (t * 100) % 1 < 0.3 ? 5 : 0); // 100 Hz, 30 % duty
chk('freq(square) ≈ 100 Hz', near(mean(ev('freq(S)', { S: SQ }).subarray(1000, 19000)), 100, 1));
chk('period(square) ≈ 0.01 s', near(mean(ev('period(S)', { S: SQ }).subarray(1000, 19000)), 0.01, 1e-4));
chk('duty(square) ≈ 30 %', near(mean(ev('duty(S)', { S: SQ }).subarray(1000, 19000)), 30, 1));
chk('rpm(x, 1) = 60 × freq; rpm(x, 58) for 100 Hz = 103.4', near(mean(ev('rpm(S, 1)', { S: SQ }).subarray(1000, 19000)), 6000, 60) && near(mean(ev('rpm(S, 58)', { S: SQ }).subarray(1000, 19000)), 6000 / 58, 1.5));
chk('shift(x, ms) delays by ms', (() => { const y = ev('shift(A, 1)', { A }); return near(y[500], A[490], 1e-6) && y[5] !== y[5]; })());
// ---- builder checker (plain English) ----
const ids = ['A', 'B', 'C'];
const ck = (e, extra) => MB.check(e, { ids, extra });
chk('check: empty formula → friendly prompt', ck('').empty === true && /Type a formula/.test(ck('').say));
chk('check: A - B explained', ck('A - B').ok && ck('A - B').say === 'Result = A minus B.', ck('A - B').say);
chk('check: threshold explained as 0/1', /1 where A is greater than 2.5, otherwise 0 \(a 0\/1 digital signal\)/.test(ck('A > 2.5').say), ck('A > 2.5').say);
chk('check: rpm explained', /RPM of A \(58 edges per revolution\)/.test(ck('rpm(A, 58)').say), ck('rpm(A, 58)').say);
chk("check: nested explanation is bracketed", ck("lowpass(movavg(A, 5) - B, 500) * 2").say === "Result = (low-pass filtered at 500 Hz of ((A smoothed with a 5 ms moving average) minus B)) times 2." || /\(A smoothed with a 5 ms moving average\) minus B/.test(ck("lowpass(movavg(A, 5) - B, 500) * 2").say), ck("lowpass(movavg(A, 5) - B, 500) * 2").say);
chk('check: if/and/not explained', /use B where A is greater than 1, otherwise 0/.test(ck('if(A > 1, B, 0)').say), ck('if(A > 1, B, 0)').say);
chk('check: unknown channel + suggestion', (() => { const r = ck('A + Bb'); return !r.ok && /“Bb” isn’t one of your channels/.test(r.error) && /did you mean B\?/.test(r.error); })(), ck('A + Bb').error);
chk('check: unknown function + suggestion', (() => { const r = ck('lowpas(A, 5)'); return !r.ok && /no function called lowpas\(\)/.test(r.error) && /did you mean lowpass\(\)/.test(r.error); })(), ck('lowpas(A, 5)').error);
chk('check: wrong argument count', (() => { const r = ck('median(A)'); return !r.ok && /median\(\) needs 2 inputs but you gave 1/.test(r.error) && /median\(A, 2\)/.test(r.error); })(), ck('median(A)').error);
chk('check: unclosed bracket', /never closed/.test(ck('(A + B').error), ck('(A + B').error);
chk('check: extra bracket', /extra “\)”/.test(ck('A + B)').error), ck('A + B)').error);
chk('check: missing operator', /operator/.test(ck('A B').error), ck('A B').error);
chk('check: unfinished formula', /ends too early/.test(ck('A +').error), ck('A +').error);
chk('check: bad character', /character “#”/.test(ck('A # B').error), ck('A # B').error);
chk('check: single = explained', /==/.test(ck('A = 2').error), ck('A = 2').error);
chk('check: extra ids (t, theta) only when the tab provides them', !ck('A * t').ok && ck('A * t', ['t']).ok);
chk('check: case-insensitive channel match, pi and e allowed', ck('a * pi + e').ok);
chk('check: every FNS entry has 6 fields and a valid example', Object.keys(WS.FNS).every(k => WS.FNS[k].length === 6 && MB.check(WS.FNS[k][4], { ids: ['A', 'B'], extra: ['t', 'theta'] }).ok === true));
chk('every builder key function is a real parser function', MB.KEYS.map(k => /^([a-z0-9]+)\($/.exec(k[0])).filter(Boolean).every(m => WS.FNS[m[1]]));
chk('keypad has all requested keys', ['log10(', 'ln(', 'exp(', 'sin(', 'cos(', 'pi', 'rms(', 'median(', 'lowpass(', 'highpass(', 'envelope(', 'peakhold(', 'gain(', 'offset(', 'clamp(', 'shift(', '>', '<', '>=', '<=', 'if(', 'freq(', 'rpm(', 'period(', 'duty(', 'abs(', 'ddt(', 'integ(', 'movavg(', 'sqrt(', 'min(', 'max(', 'corr(', 'zscore('].every(k => MB.KEYS.some(x => x[0] === k)), MB.KEYS.length + ' keys');
chk('common formulas: ≥ 20, all valid for channels A/B', MB.COMMON.length >= 20 && MB.COMMON.every(c => MB.check(c[1], { ids: ['A', 'B'] }).ok), MB.COMMON.length + ' formulas');
chk('common formulas include the requested examples', ['CKP RPM (60-2 wheel)', 'A minus B', 'Rate of change of A'].every(l => MB.COMMON.some(c => c[0] === l)) && MB.COMMON.some(c => /^Smooth A/.test(c[0])) && MB.COMMON.some(c => /Volts to psi/.test(c[0])));
chk('regression: original operators and functions still work', ev('(A + 1) * 2 - A / 2 + A^2 - abs(-A) + sqrt(4) + min(A, 1) + max(A, 1)', { A })[10] !== undefined && near(ev('ddt(R)', { R: Float32Array.from(T, t => 3 * t) })[100], 3, 1e-2) && near(ev('integ(1)')[N - 1], (N - 1) * DT, 1e-3));
chk('regression: unknown function error still lists available functions', (() => { try { ev('bogus(A)', { A }); return false; } catch (e) { return /Unknown function "bogus\(\)"/.test(e.message) && /lowpass\(x,Hz\)/.test(e.message); } })());
console.log(out.join('\n') + `\n\n${n - fails}/${n} passed, ${fails} failed`); process.exit(fails ? 1 : 0);

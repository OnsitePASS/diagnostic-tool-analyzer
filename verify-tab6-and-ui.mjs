// Tab 6 (CAN Analysis) + unified Math builder + new WS functions — runs the exact <script> blocks from index.html in a Node vm
// sandbox (no eval / new Function). Uses SYNTHETIC CAN logs generated here (no vehicle captures). Also writes the same synthetic
// logs to /workspace/ids-inspect/review/can-samples/ for the browser test (never shipped).
import fs from 'fs'; import vm from 'vm';
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const block = id => { const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)<\\/script>')); if (!m) throw new Error(id + ' block not found'); return m[1]; };
const ctx = { console, Date, Math }; ctx.globalThis = ctx; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(block('ws-engine'), ctx); vm.runInContext(block('can-engine'), ctx); vm.runInContext(block('math-builder'), ctx);
const { WS, CAN, MB } = ctx;
let pass = 0, fails = 0; const out = [];
function ok(label, cond, got) { if (cond) pass++; else fails++; out.push(`${cond ? 'PASS' : 'FAIL'}  ${label}${got !== undefined ? '  | ' + got : ''}`); }
const near = (l, g, r, t) => ok(l, Math.abs(g - r) <= t, `got ${+(+g).toPrecision(8)} ref ${r} ±${t}`);
const hx = b => b.toString(16).toUpperCase().padStart(2, '0');

// ---- synthetic bus: 0x7E8 @ 100 Hz (RPM word in B3..B4 = (A*256+B)/4 ramp), 0x123 @ 50 Hz constant, 0x18DAF110 ext @ 10 Hz, one FD frame
const frames = []; const T = 2.0;
for (let i = 0; i < T * 100; i++) { const t = i * 0.01, rpm = 800 + 1000 * t, raw = Math.round(rpm * 4); frames.push({ t, id: 0x7E8, ext: false, d: [0x04, 0x41, 0x0C, raw >> 8, raw & 255, 0, 0, i & 255] }); }
for (let i = 0; i < T * 50; i++) frames.push({ t: i * 0.02 + 0.001, id: 0x123, ext: false, d: [0x11, 0x22, 0x33, 0x44] });
for (let i = 0; i < T * 10; i++) frames.push({ t: i * 0.1 + 0.005, id: 0x18DAF110, ext: true, d: [0x02, 0x10, 0x03, i, 0, 0, 0, 0] });
frames.push({ t: 1.5003, id: 0x456, ext: false, fd: true, d: Array.from({ length: 12 }, (_, k) => k) });
frames.sort((a, b) => a.t - b.t);
const N = frames.length, T0 = 1000.25;
const savvy = ['Time Stamp,ID,Extended,Dir,Bus,LEN,D1,D2,D3,D4,D5,D6,D7,D8,D9,D10,D11,D12'].concat(frames.map(f => [Math.round((T0 + f.t) * 1e6), f.id.toString(16).toUpperCase().padStart(f.ext ? 8 : 3, '0'), f.ext, 'Rx', 0, f.d.length].concat(f.d.map(hx)).join(','))).join('\n');
const asc = ['date Tue Dec 1 10:00:00.000 am 2026', 'base hex  timestamps absolute', 'internal events logged', 'Begin Triggerblock Tue Dec 1 10:00:00.000 am 2026', '   0.000000 Start of measurement']
  .concat(frames.map(f => f.fd ? `   ${(T0 + f.t).toFixed(6)} CANFD   1 Rx        ${f.id.toString(16)}                                   1 0 9 ${f.d.length} ${f.d.map(hx).join(' ')}   0    0      303000 0 0 0 0 0` : `   ${(T0 + f.t).toFixed(6)} 1  ${f.id.toString(16).toUpperCase()}${f.ext ? 'x' : ''}             Rx   d ${f.d.length} ${f.d.map(hx).join(' ')}`)).concat(['End TriggerBlock']).join('\n');
const trc = [';$FILEVERSION=1.1', ';$STARTTIME=46357.4166666667', ';   Start time: 12/1/2026 10:00:00.000.0', ';   Message Number', ';   |         Time Offset (ms)', ';   |         |        Type', ';   |         |        |        ID (hex)', ';   |         |        |        |     Data Length', ';---+--   ----+----  --+--  ----+---  +  -+ -- -- -- -- -- -- --']
  .concat(frames.filter(f => !f.fd).map((f, i) => `${String(i + 1).padStart(6)})${(f.t * 1000 + 3).toFixed(1).padStart(12)}  Rx      ${f.id.toString(16).toUpperCase().padStart(f.ext ? 8 : 4, '0')}  ${f.d.length}  ${f.d.map(hx).join(' ')}`)).join('\n');
const generic = ['Time (ms),Arbitration ID,DLC,Data'].concat(frames.filter(f => !f.fd && !f.ext).map(f => `${(f.t * 1000).toFixed(3)},0x${f.id.toString(16).toUpperCase()},${f.d.length},${f.d.map(hx).join(' ')}`)).join('\n');
const SD = '/workspace/ids-inspect/review/can-samples/';
fs.writeFileSync(SD + 'synthetic-savvycan.csv', savvy); fs.writeFileSync(SD + 'synthetic-vector.asc', asc); fs.writeFileSync(SD + 'synthetic-peak.trc', trc); fs.writeFileSync(SD + 'synthetic-generic.csv', generic);

out.push('=== 1. Format detection ===');
ok('SavvyCAN CSV detected', CAN.detect(savvy, 'x.csv') === 'savvy', CAN.detect(savvy, 'x.csv'));
ok('Vector ASC detected', CAN.detect(asc, 'x.asc') === 'asc' && CAN.detect(asc, 'x.txt') === 'asc', CAN.detect(asc, 'x.txt'));
ok('PEAK TRC detected', CAN.detect(trc, 'x.trc') === 'trc' && CAN.detect(trc, 'x.txt') === 'trc', CAN.detect(trc, 'x.txt'));
ok('Generic CSV detected', CAN.detect(generic, 'x.csv') === 'csv', CAN.detect(generic, 'x.csv'));

out.push('=== 2. Parsing (synthetic logs, ' + N + ' frames) ===');
const L = {}; for (const [k, txt, nm] of [['savvy', savvy, 'a.csv'], ['asc', asc, 'a.asc'], ['trc', trc, 'a.trc'], ['csv', generic, 'a.csv']]) { try { L[k] = CAN.parse(txt, nm, 'auto'); } catch (e) { L[k] = null; ok(k + ' parse threw', false, e.message); } }
ok('SavvyCAN: all frames, integer µs timestamps scaled', L.savvy && L.savvy.frames.n === N && L.savvy.timeUnit === 'µs' && Math.abs(L.savvy.frames.t[0] - (T0 + frames[0].t)) < 1e-6, L.savvy && `${L.savvy.frames.n} frames, t0 ${L.savvy.frames.t[0]}`);
ok('ASC: all frames incl. CANFD line + ext "x" IDs', L.asc && L.asc.frames.n === N, L.asc && L.asc.frames.n);
ok('TRC: all classic frames, ms→s', L.trc && L.trc.frames.n === N - 1 && Math.abs(L.trc.frames.t[1] - L.trc.frames.t[0] - (frames[1].t - frames[0].t)) < 2e-4, L.trc && L.trc.frames.n);
ok('Generic CSV: std frames, "Time (ms)" unit', L.csv && L.csv.frames.n === frames.filter(f => !f.fd && !f.ext).length && Math.abs(L.csv.frames.t[1] - frames.filter(f => !f.fd && !f.ext)[1].t) < 1e-6, L.csv && L.csv.frames.n);
for (const k of ['savvy', 'asc', 'trc']) { const s = L[k] && CAN.summarize(L[k], { bitrate: 500000 }); if (!s) continue; const e = s.map[Object.keys(s.map).find(q => /:7E8$/.test(q))], x = s.map[Object.keys(s.map).find(q => /18DAF110/.test(q))];
  ok(`${k}: unique IDs ${k === 'trc' ? 3 : 4}`, s.ids.length === (k === 'trc' ? 3 : 4), s.ids.map(i => i.label).join(' '));
  ok(`${k}: 0x7E8 period 10 ms / 100 Hz`, e && Math.abs(e.period - 0.01) < 2e-4 && Math.abs(e.rate - 100) < 2, e && `${e.period} s, ${e.rate} Hz`);
  ok(`${k}: extended 29-bit ID 0x18DAF110 flagged`, x && x.ext && x.count === 20, x && x.label);
  ok(`${k}: changing bytes on 0x7E8 = B3,B4,B7`, e && e.changing[3] && e.changing[4] && e.changing[7] && !e.changing[0] && !e.changing[1], e && e.changing.map(Number).join(''));
  ok(`${k}: bus load estimate plausible (0.5–20 %)`, s.load[Object.keys(s.load)[0]] > 0.5 && s.load[Object.keys(s.load)[0]] < 20, JSON.stringify(s.load));
  if (k !== 'trc') ok(`${k}: CAN FD frame (12 B) counted`, s.fd === 1 && s.map[Object.keys(s.map).find(q => /456/.test(q))].maxLen === 12, s.fd);
}

out.push('=== 3. Signal decode ===');
const S6 = CAN.summarize(L.savvy, {}), rpmSig = CAN.signal(L.savvy, '0:7E8', { start: 24, len: 16, order: 'motorola', scale: 0.25, offset: 0 }, S6.t0);
// motorola start bit = MSB of B3 → start 3*8+7 = 31 in DBC convention; accept either convention by checking via byteSpec
const bs = CAN.byteSpec(3, 2, 'motorola'), rpm2 = CAN.signal(L.savvy, '0:7E8', Object.assign({}, bs, { scale: 0.25 }), S6.t0);
near('Motorola 16-bit (B3..B4) × 0.25 = RPM at t≈1 s', rpm2.v[100], 800 + 1000 * 1.0, 0.5);
near('Intel byte B7 = frame counter', CAN.signal(L.savvy, '0:7E8', CAN.byteSpec(7, 1, 'intel'), S6.t0).v[57], 57, 0);
ok('extract(): signed 8-bit 0xFF = −1', CAN.extract([0xFF], { start: 0, len: 8, order: 'intel', signed: true }) === -1, CAN.extract([0xFF], { start: 0, len: 8, order: 'intel', signed: true }));
ok('extract(): intel 12-bit at bit 4', CAN.extract([0xAB, 0xCD], { start: 4, len: 12, order: 'intel' }) === 0xCDA, CAN.extract([0xAB, 0xCD], { start: 4, len: 12, order: 'intel' }).toString(16));
const z = CAN.zoh(Float64Array.from([0, 1, 2]), Float64Array.from([5, 6, 7]), -0.5, 0.5, 6);
ok('zoh(): NaN before first sample, holds between frames', isNaN(z[0]) && z[1] === 5 && z[2] === 5 && z[3] === 6 && z[5] === 7, Array.from(z).join(','));
ok('toCSV(): header + one row per frame', CAN.toCSV(L.savvy, '', S6.t0).split('\r\n').length === N + 2, '');
let threw = ''; try { CAN.parse('hello\nworld', 'x.csv', 'auto'); } catch (e) { threw = e.message; } ok('garbage file → clear error, no crash', !!threw, threw);

out.push('=== 4. WS corr / zscore + MB.exprOf ===');
const n = 2000, a = new Float32Array(n), b = new Float32Array(n), c = new Float32Array(n); for (let i = 0; i < n; i++) { a[i] = Math.sin(i / 30); b[i] = 3 * a[i] + 1; c[i] = -a[i]; }
const vars = { A: a, B: b, C: c }, ev = x => WS.evaluate(WS.parse(x), { n, dt: 0.001, t0: 0, vars });
near('corr(A, 3A+1, 1000 ms) = +1', ev('corr(A, B, 1000)')[1000], 1, 1e-4);
near('corr(A, −A) = −1', ev('corr(A, C, 1000)')[1000], -1, 1e-4);
const zs = ev('zscore(B)'); let m = 0, v = 0; for (const q of zs) m += q; m /= n; for (const q of zs) v += (q - m) ** 2; near('zscore(): mean 0', m, 0, 1e-4); near('zscore(): std 1', Math.sqrt(v / n), 1, 1e-3);
near('zscore(A) − zscore(B) ≈ 0 (z−z op)', Math.max(...ev(MB.exprOf({ a: 'A', op: 'zdiff', b: 'B', terms: [], smooth: 0 })).map(Math.abs)), 0, 1e-3);
ok('MB.exprOf corr default window 1 s', MB.exprOf({ a: 'A', op: 'corr', b: 'B', terms: [], win: 1, smooth: 0 }) === 'corr(A, B, 1000)', MB.exprOf({ a: 'A', op: 'corr', b: 'B', terms: [], win: 1, smooth: 0 }));
const ex = MB.exprOf({ a: 'A', op: 'corr', b: 'B', terms: [{ op: '*', v: 'C' }], win: 1, smooth: 10 }); ok('MB.exprOf chained term + smoothing', ex === 'movavg((corr(A, B, 1000)) * C, 10)', ex);
ok('MB.exprOf d/dt / |−| / ÷', MB.exprOf({ a: 'A', op: 'deriv', b: 'B', terms: [], smooth: 0 }) === 'ddt(A)' && MB.exprOf({ a: 'A', op: 'absdiff', b: 'B', terms: [], smooth: 0 }) === 'abs(A - B)' && /A \/ B/.test(MB.exprOf({ a: 'A', op: '/', b: 'B', terms: [], smooth: 0 })), '');
ok('MB expressions evaluate through the CSP-safe parser', ['-', '+', '*', '/', 'absdiff', 'deriv', 'corr', 'zdiff'].every(op => { try { const r = ev(MB.exprOf({ a: 'A', op, b: 'B', terms: [{ op: '+', v: 'C' }], win: 1, smooth: 5 })); return r.length === n; } catch (e) { return false; } }), '');
out.push('=== 5. Shipped HTML guards ===');
ok('Tab 6 + Phase 2 stubs present & disabled', /id="tab6"/.test(html) && /<button id="c_btnLive" disabled[^>]*>[^<]*Live USB Streaming \(SavvyCAN-FD-X2 — Phase 2\)/.test(html) && /<button id="c_btnGrok" disabled[^>]*>[^<]*Grok API Analysis \(Phase 2\)/.test(html), '');
ok('#largeMode removed (v2.4 change 3: always full resolution)', !/id="largeMode"/.test(html), '');
ok('CSP connect-src only NHTSA VIN Decode host (v2.3.0), noindex', /connect-src https:\/\/vpic\.nhtsa\.dot\.gov[;"]/.test(html) && /noindex, ?nofollow/.test(html), '');
ok('no external <script src> / <link href=http>', !/<script[^>]+src=/i.test(html) && !/<link[^>]+href="https?:/i.test(html), '');
ok('no eval / new Function in shipped JS', !/\beval\s*\(|new Function\s*\(/.test(html.replace(/no eval[^\n]*|without eval[^\n]*/gi, '')), '');
console.log(out.join('\n')); console.log(`\n${pass} passed, ${fails} failed`); process.exit(fails ? 1 : 0);

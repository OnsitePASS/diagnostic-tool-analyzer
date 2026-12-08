// Verification: extracts the exact <script id="icp-engine"> block from index.html and runs it in Node.
import fs from 'fs';
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const m = html.match(/<script id="icp-engine">([\s\S]*?)<\/script>/); if (!m) throw new Error('engine block not found');
new Function(m[1])(); const ICP = globalThis.ICP;
const T = '/workspace/in-cylinder-reader-test/';
const ab = p => { const b = fs.readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
let fails = 0; const out = [];
function chk(label, got, ref, tol) { const ok = Math.abs(got - ref) <= tol; if (!ok) fails++; out.push(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(34)} got ${typeof got === 'number' ? +got.toFixed(4) : got}  ref ${ref}  (±${tol})`); }
function report(name, cap) {
  const res = ICP.analyze(cap, 0, {}); const s = res.summary;
  out.push(`\n=== ${name} ===  parse ${cap.loadMs.toFixed(0)} ms, channel "${cap.channels[0].name}", unit ${cap.channels[0].unit || '(none stored → psi assumed)'}`);
  chk('samples', s.n, 727522, 0); chk('sample interval (µs)', cap.dt * 1e6, 20, 1e-3); chk('sample rate (kHz)', s.rate / 1000, 50, 1e-3); chk('duration (s)', s.duration, 14.55, 0.005);
  chk('peaks > 80 psi', s.peakCount, 11, 0); chk('peak min (psi)', s.peakMin, 142.84, 0.006); chk('peak max (psi)', s.peakMax, 148.72, 0.006); chk('peak median (psi)', s.peakMedian, 143.82, 0.006);
  chk('median period (ms)', s.periodMedian * 1000, 497.2, 0.2); chk('crank RPM from median period', s.rpmFromMedianPeriod, 241, 0.5);
  const c = res.cycles.find(c => Math.abs(c.tS - 6.594) < 0.005);
  out.push(`  cycle ${c.i + 1}: ${c.tS.toFixed(4)}–${c.tE.toFixed(4)} s`);
  chk('cycle period (ms)', c.T * 1000, 493, 1); chk('cycle crank RPM', c.rpm, 243.4, 0.5);
  chk('expansion pocket min (psi)', c.expMin, -4.93, 0.006); chk('expansion pocket min (inHg)', ICP.convert(c.expMin, 'psi', 'inHg'), -10.0, 0.05);
  chk('exhaust plateau median (psi)', c.exhMed, -0.34, 0.006); chk('intake pocket min (psi)', c.intakeMin, -2.95, 0.006); chk('intake pocket min (inHg)', ICP.convert(c.intakeMin, 'psi', 'inHg'), -6.0, 0.05);
  const r = ICP.resampleCycle(cap.channels[0].data, c.s, c.e, 0.5), ev = ICP.valveEvents(r, ICP.derivative(r, 0.5, 5), 0.5);
  out.push(`  extra (no reference): threshold ${res.threshold.toFixed(2)} psi, intake median ${c.intakeMed.toFixed(3)}, exh mean ${c.exhMean.toFixed(3)}, exh slope ${(c.exhSlope*100).toFixed(4)} psi/100°, symmetry ${c.sym.score.toFixed(1)} %, area ratio ${(c.sym.areaRatio*100).toFixed(1)} %, events EVO ${ev.EVO}° EVC ${ev.EVC}° IVO ${ev.IVO}° IVC ${ev.IVC}°, RPM CV ${s.rpmCV.toFixed(2)} %`);
  return res;
}
let t = performance.now(); const mat = await ICP.parseMat(ab(T + 'sample-in-cylinder.mat'), 'sample.mat'); mat.loadMs = performance.now() - t;
const rm = report('MAT parser (sample-in-cylinder.mat)', mat);
out.push('  mat meta: ' + JSON.stringify(mat.meta));
{ // Cycle View window: starts at end of exhaust (330°) and spans 720°, so the compression peak is centred
  const c = rm.cycles.find(c => Math.abs(c.tS - 6.594) < 0.005), S = ICP.CYCLE_VIEW_START, st = 0.5, w = ICP.resampleWindow(mat.channels[0].data, c.s, c.e, S, st), r = ICP.resampleCycle(mat.channels[0].data, c.s, c.e, st);
  let im = 0; for (let i = 1; i < w.length; i++) if (w[i] > w[im]) im = i; const xPk = S + (im + 0.5) * st;
  chk('exhaust-start view: window start (°)', S, 330, 0);
  chk('exhaust-start view: peak at (°)', xPk, 720, 2);
  chk('exhaust-start view: peak position (% of span)', (xPk - S) / 720 * 100, 54.2, 0.5);
  chk('exhaust-start view: 330° bin = cycle bin', w[0] - r[Math.round(S / st)], 0, 1e-6);
  t = performance.now(); const st2 = await ICP.parseMatFile(await fs.openAsBlob(T + 'sample-in-cylinder.mat'), { name: 'sample.mat' }); let d = 0; for (let i = 0; i < mat.n; i++) d = Math.max(d, Math.abs(st2.channels[0].data[i] - mat.channels[0].data[i]));
  chk('streamed (Blob.slice) loader max |Δ| vs parser', d + (st2.n === mat.n && st2.dt === mat.dt ? 0 : 1), 0, 0);
}
t = performance.now(); const csv = ICP.parseCsv(fs.readFileSync(T + 'sample-in-cylinder.csv', 'utf8'), 'sample.csv'); csv.loadMs = performance.now() - t;
const rc = report('CSV parser (sample-in-cylinder.csv)', csv);
let maxd = 0; for (let i = 0; i < mat.n; i++) maxd = Math.max(maxd, Math.abs(mat.channels[0].data[i] - csv.channels[0].data[i]));
out.push(`\nMAT vs CSV max sample difference: ${maxd.toExponential(2)} psi`); if (maxd > 1e-5) fails++;
for (const f of ['compressed.mat', 'f64_i32.mat']) {
  const p = '/tmp/icptest/' + f; if (!fs.existsSync(p)) continue; const cap = await ICP.parseMat(ab(p), f); const r = ICP.analyze(cap, 0, {});
  const ok = cap.n === 727522 && r.summary.peakCount === 11 && Math.abs(r.summary.peakMedian - 143.816) < 0.01; if (!ok) fails++;
  out.push(`${ok ? 'PASS' : 'FAIL'}  ${f}: compressedElements=${cap.meta.compressedElements}, channels=${cap.channels.map(c => c.key + ':' + c.data.length).join(' ')}, peaks=${r.summary.peakCount}, median ${r.summary.peakMedian.toFixed(2)}`);
}
console.log(out.join('\n')); console.log(`\n${fails ? fails + ' FAILURE(S)' : 'ALL CHECKS PASSED'}`); process.exit(fails ? 1 : 0);

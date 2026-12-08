// 2.5.1 item 16: CAN electrical checks on the 15-buffer Fusion HS-CAN2 set, against the reference analysis (/workspace/fusion-hscan2/analysis/per_buffer_summary.csv)
import fs from 'fs';
import { ELEC, loadCap, FUS } from './can_lib.mjs';
let pass = 0, fail = 0; const ok = (c, m) => { if (!c) console.log('FAIL ' + m); c ? pass++ : fail++; };
const csv = fs.readFileSync('/workspace/fusion-hscan2/analysis/per_buffer_summary.csv', 'utf8').trim().split('\n'), hd = csv[0].split(','), ref = csv.slice(1).map(l => { const v = l.split(','), o = {}; hd.forEach((h, i) => o[h] = +v[i]); return o; });
const rows = [];
for (let n = 1; n <= 15; n++) {
  const cap = await loadCap(FUS(n)); let nan = 0; for (let i = cap.channels[0].data.length - 1; i >= 0 && cap.channels[0].data[i] !== cap.channels[0].data[i]; i--) nan++;
  const r = ELEC.analyze(cap, { mode: 'can', roles: { canH: 'A', canL: 'B' } }); if (r.error) { ok(false, 'buffer ' + n + ': ' + r.error); continue; }
  const S = {}; r.summary.forEach(m => S[m.key] = m.value); const R = ref[n - 1], crc = +String(S.crcOk).split(' ')[0];
  rows.push([n, nan, (S.bitrate / 1e3).toFixed(1), S.frames, crc, R.frames_crc_ok, S.busLoad.toFixed(1), R.bus_load_pct, S.domPct.toFixed(1), R.dominant_time_pct, S.domH.toFixed(2), S.domL.toFixed(2), S.domDiff.toFixed(2), S.recH.toFixed(3), S.recL.toFixed(3), S.ringMin.toFixed(2), S.ringMax.toFixed(2), r.extras.canEdges.ringMaxWorst.toFixed(2), S.ringReb.toFixed(1), S.riseOv.toFixed(2), S.risePk.toFixed(2)]);
  ok(nan === 35, 'buffer ' + n + ': 35 NaN samples at the end (' + nan + ')');
  ok(Math.abs(S.bitrate - 500e3) / 500e3 < 0.01, 'buffer ' + n + ': bit rate 500 kbit/s (' + S.bitrate.toFixed(0) + ')');
  ok(S.frames >= 80 && S.frames <= 100, 'buffer ' + n + ': 80-100 frames (' + S.frames + ')');
  ok(Math.abs(crc - R.frames_crc_ok) <= 2, 'buffer ' + n + ': good-CRC frames ' + crc + ' vs reference ' + R.frames_crc_ok);
  ok(Math.abs(S.busLoad - R.bus_load_pct) <= 1.5, 'buffer ' + n + ': bus load ' + S.busLoad.toFixed(1) + ' vs reference ' + R.bus_load_pct);
  ok(Math.abs(S.domPct - R.dominant_time_pct) <= 1, 'buffer ' + n + ': dominant time ' + S.domPct.toFixed(1) + ' vs ' + R.dominant_time_pct);
  ok(Math.abs(S.domH - 3.59) <= 0.06 && Math.abs(S.domL - 1.42) <= 0.06 && Math.abs(S.domDiff - 2.17) <= 0.08, 'buffer ' + n + ': dominant H/L/diff ≈ 3.59/1.42/2.17 V (' + [S.domH, S.domL, S.domDiff].map(x => x.toFixed(2)).join('/') + ')');
  ok(Math.abs(S.recH - 2.48) <= 0.03 && Math.abs(S.recL - 2.49) <= 0.03, 'buffer ' + n + ': recessive H/L ≈ 2.48/2.49 V');
  ok(S.recCM > 2.45 && S.recCM < 2.55, 'buffer ' + n + ': recessive common mode ≈ 2.49 V');
  ok(r.extras.canEdges.ringMaxWorst > 0.9 && S.ringReb > 0 && S.ringMin < -0.2, 'buffer ' + n + ': ringing dip below recessive and rebound past 0.9 V detected');
  ok(r.flags.some(f => /rebound past the 0\.9 V/.test(f.text)), 'buffer ' + n + ': ringing flag shown');
  ok(S.riseOv > 0.7 && S.riseOv < 1.1 && S.risePk > 2.9 && S.risePk < 3.3, 'buffer ' + n + ': rising overshoot ≈ 1 V to ≈ 3.1 V (' + S.riseOv.toFixed(2) + ' / ' + S.risePk.toFixed(2) + ')');
  ok(!r.flags.some(f => /outside/.test(f.text) && /Dominant|Recessive/.test(f.text)), 'buffer ' + n + ': no level out-of-spec flag on in-spec levels');
}
console.log(['buf', 'NaN', 'kbps', 'frames', 'crcOK', 'refCRC', 'load%', 'refLoad', 'dom%', 'refDom', 'domH', 'domL', 'domD', 'recH', 'recL', 'ringDip', 'ringReb', 'worst', 'reb>0.9%', 'riseOv', 'risePk'].join('\t'));
rows.forEach(r => console.log(r.join('\t')));
// out-of-spec level check fires when levels are shifted (same capture with CAN-L offset by +0.9 V)
const c1 = await loadCap(FUS(1)); const L = c1.channels[1].data; for (let i = 0; i < L.length; i++) L[i] += 0.9;
const r2 = ELEC.analyze(c1, { mode: 'can', roles: { canH: 'A', canL: 'B' } });
ok(r2.flags.some(f => /Dominant CAN-L .* outside 0\.5–2\.25 V/.test(f.text)) && r2.flags.some(f => /Recessive CAN-L .* outside 2\.0–3\.0 V/.test(f.text)), 'shifted CAN-L (+0.9 V) is flagged out of spec (dominant and recessive)');
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);

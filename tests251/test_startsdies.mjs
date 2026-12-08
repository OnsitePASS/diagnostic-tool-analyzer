// 2.5.1 item 17: cranking vs running CKP reading on "CKP CMP_Starts Dies.mat" (channel C analog CKP, A = CKP-O digital)
import { PS, loadCap } from './sd_lib.mjs';
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); c ? pass++ : fail++; };
const cap = await loadCap(), dt = cap.dt, A = cap.channels[0].data, C = cap.channels[2].data;
function teeth(mode) { const ck = PS.ckpTeeth(C, dt, { teeth: 60, missing: 2, crankMode: mode }); const c = ck.centers; let n = 0, dbl = 0; for (let i = 1; i < c.length; i++) { const t = c[i] * dt; if (t > 8 && t < 16.5) { n++; if ((c[i] - c[i - 1]) * dt < 0.3e-3) dbl++; } } return { n, dbl, ck }; }
const run = teeth('running'), cr = teeth('cranking');
console.log('analog C teeth 8-16.5 s running:', run.n, 'doubles', run.dbl, '| cranking:', cr.n, 'doubles', cr.dbl);
ok(run.dbl > 250, 'running reading reproduces the double-counted crossings (' + run.dbl + ')');
ok(cr.dbl === 0, 'cranking reading has no double-counted crossings 8-16.5 s (' + cr.dbl + ')');
function perRev(ck) { const c = ck.centers, g = []; for (let i = 2; i < c.length - 1; i++) { const x = c[i] - c[i - 1]; if (x > 2.2 * (c[i - 1] - c[i - 2]) && x > 2.2 * (c[i + 1] - c[i])) g.push(i); } const per = []; for (let j = 1; j < g.length; j++) { const t = c[g[j]] * dt; if (t > 8 && t < 16.5) per.push(g[j] - g[j - 1]); } return per; }
const pr = perRev(cr.ck), pr58 = pr.filter(x => x === 58).length, prRun = perRev(run.ck), prRun58 = prRun.filter(x => x === 58).length;
console.log('revolutions 8-16.5 s with exactly 58 teeth (60-2 wheel): cranking', pr58, 'of', pr.length, '| running', prRun58, 'of', prRun.length);
ok(pr.length >= 40 && pr58 >= 0.95 * pr.length, 'cranking reading: at least 95 % of revolutions count exactly 58 teeth (' + pr58 + ' of ' + pr.length + ')');
ok(prRun58 < 0.5 * prRun.length, 'running reading on this capture miscounts most revolutions (' + prRun58 + ' of ' + prRun.length + ' correct), which is the problem being fixed');
const auto = PS.analyze(cap, { engine: '6.0' });
ok(auto.crank && auto.crank.how === 'auto' && auto.crank.mode === 'cranking', 'Auto picks CRANKING');
ok(/RPM/.test(auto.crank.reason) && /swing/.test(auto.crank.reason), 'Auto reason shows RPM and CKP swing: ' + auto.crank.reason);
ok(!/weak/i.test(auto.crank.reason), 'reason does not claim a weak signal as the cause');
const rd = (auto.readings || []); ok(rd.length >= 2 && rd[1].pass, 'CMP reading #2 passes in Auto (' + (rd[1] && rd[1].R.toFixed(2)) + ')');
const forced = PS.analyze(cap, { engine: '6.0', mode: 'running' });
ok(forced.crank.how === 'forced' && forced.crank.mode === 'running' && forced.notices.some(n => n.code === 'crankModeWarn'), 'forced RUNNING overrides Auto and warns');
const fc = PS.analyze(cap, { engine: '6.0', mode: 'cranking' }); ok(fc.crank.mode === 'cranking' && !fc.notices.some(n => n.code === 'crankModeWarn'), 'forced CRANKING agrees with Auto: no warning');
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);

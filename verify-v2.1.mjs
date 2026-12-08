// v2.1 Update Queue (Items 22–31) engine verification: runs the exact engine blocks from the built index.html in Node.
// Inputs: synthetic test captures in /workspace/scope-analyzer-test/ and synthetic CAN logs in review/can-samples/ (never shipped),
// plus — when present on this box — the two real PicoScope CAN CSVs the user attached (local verification only, never copied).
import fs from 'fs';
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
for (const id of ['icp-engine', 'ckp-engine', 'ws-engine', 'ps-engine', 'can-engine', 'math-builder']) { const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>')); new Function(m[1])(); }
const { ICP, PS, WS, CAN, MB } = globalThis, D = '/workspace/scope-analyzer-test/', CS = '/workspace/ids-inspect/review/can-samples/';
const ATT = '/home/box/agent-data/agents/4f3da069-3a8f-45ed-a466-8ef996bc452e/attachments/';
const REAL_HEX = ATT + 'b4ad98747dfcc958b0a193c86403b4d2d8b03671b51b6f41725641d842739978.csv', REAL_ASCII = ATT + 'e7724060f0eb18b668dbf8b4c666d87dc94c291fe6f37c9489925e30be004335.csv';
let fails = 0, n = 0; const out = [];
function chk(g, label, got, ref, ok) { n++; if (!ok) fails++; out.push(`${ok ? 'PASS' : 'FAIL'}  [${g}] ${label.padEnd(58)} got ${got}  |  expect ${ref}`); }
const near = (a, b, t) => Math.abs(a - b) <= t;
const load = async f => ICP.parseMatFile(await fs.openAsBlob(D + f), { name: f });
const withCh = (cap, i, data) => Object.assign({}, cap, { channels: cap.channels.map((c, k) => k === i ? Object.assign({}, c, { data }) : c) });
const addCh = (cap, name, data) => Object.assign({}, cap, { channels: cap.channels.concat([{ name, data }]) });
const kg = await load('ps60-cranking-cyl3-weak.mat'), ar = PS.autoRoles(kg), cfg0 = { engine: '6.0', roles: ar.roles, types: ar.types };
const base = PS.analyze(kg, cfg0), pitch = PS.median(Array.from(base.ck.pitchS));

// ---------- Item 22: startup / stopped-crank CMP outlier filter ----------
chk('22', 'clean known-good capture: nothing skipped', `${base.readings.length} events · skipped ${base.skippedStartup}`, 'skipped 0', base.skippedStartup === 0 && base.readings.length >= 5);
{ // dead / stopped CKP around an extra CMP-O pulse placed mid-revolution (tooth ≈ 30): CKP analog collapses to 8 %
  const C = Array.from(base.ck.centers), j = base.ck.gaps[2] - 30, s0 = Math.round(C[j]), p = Math.round(pitch);
  const ckp = Float32Array.from(kg.channels[0].data), cmpo = Float32Array.from(kg.channels[3].data);
  for (let i = s0 - 4 * p; i <= s0 + 4 * p; i++) ckp[i] *= 0.08;
  for (let i = s0 - 2 * p; i < s0; i++) cmpo[i] = 5; // HIGH pulse, falls at s0 -> a CMP-O event with a valid tooth reading
  let cap = withCh(withCh(kg, 0, ckp), 3, cmpo); const r = PS.analyze(cap, cfg0), nt = r.notices.find(x => x.code === 'startup');
  chk('22', 'dead-CKP outlier CMP pulse is ignored (amplitude < 15 % of ref)', `skipped ${r.skippedStartup} · ${r.readings.length} events · median ${r.reading.R.toFixed(2)}`, 'skipped ≥1, median 11.00', r.skippedStartup >= 1 && near(r.reading.R, 11, 0.05) && r.readings.every(x => near(x.R, 11, 0.1)));
  chk('22', 'info notice text', nt ? nt.level + ': ' + nt.text : 'none', "info: 'Ignored N startup/stopped-crank CMP pulse(s) before CKP rotation stabilized.'", !!nt && nt.level === 'info' && /^Ignored \d+ startup\/stopped-crank CMP pulse\(s\) before CKP rotation stabilized\.$/.test(nt.text));
}
{ // pre-spin-up first gap: capture starts 25 teeth before the first gap and a CMP-O pulse lands at tooth 11 of that partial revolution
  const C = Array.from(base.ck.centers), g0 = base.ck.gaps[0], a = Math.round(C[g0 + 1 + 33]) - 5, s1 = Math.round(C[g0 + 1 + 58 + 0]);
  const sl = c => ({ name: c.name, data: c.data.slice(a) });
  const cap = Object.assign({}, kg, { channels: kg.channels.map(sl), n: kg.n - a });
  const cmpo = Float32Array.from(cap.channels[3].data), firstGap = (() => { const r0 = PS.analyze(cap, cfg0); return r0.ck.gaps[0]; })();
  const ck2 = PS.analyze(cap, cfg0).ck, tgt = Math.round((ck2.centers[firstGap - 10] + ck2.negEnd[firstGap - 10]) / 2);
  for (let i = tgt - 3 * Math.round(pitch); i < tgt; i++) cmpo[i] = 5;
  const r = PS.analyze(withCh(cap, 3, cmpo), cfg0);
  chk('22', 'pre-spin-up first-gap pulse (gapIdx < teeth−missing−5) ignored', `first gap idx ${firstGap} · skipped ${r.skippedStartup} · ${r.readings.length} events · R ${r.readings.map(x => x.R.toFixed(1)).join(' ')}`, 'skipped ≥1, all remaining ≈11', firstGap < 53 && r.skippedStartup >= 1 && r.readings.every(x => near(x.R, 11, 0.1)));
}
{ // stopped crank: CMP-O event where the bracketing teeth are far apart (< 60 RPM) — stretch time in a window by holding the signal
  const C = Array.from(base.ck.centers), j = base.ck.gaps[3] - 11, s0 = Math.round((C[j] + base.ck.negEnd[j]) / 2), hold = Math.round(0.6 / kg.dt);
  const ins = (d, v) => { const o = new Float32Array(d.length + hold); o.set(d.subarray(0, s0)); o.fill(v === undefined ? d[s0] : v, s0, s0 + hold); o.set(d.subarray(s0), s0 + hold); return o; };
  const ch = kg.channels.map((c, i) => ({ name: c.name, data: ins(c.data, i === 0 ? 0 : undefined) }));
  const cm = ch[3].data; for (let i = s0 + hold - Math.round(0.2 / kg.dt); i < s0 + hold - Math.round(0.1 / kg.dt); i++) cm[i] = 5; // extra CMP-O pulse inside the stopped window
  const cap = Object.assign({}, kg, { channels: ch, n: kg.n + hold }), r = PS.analyze(cap, cfg0);
  chk('22', 'stopped-crank window (0.6 s hold): extra CMP pulse never read', r.error || `skipped ${r.skippedStartup} · ${r.readings.length} events · median ${r.reading.R.toFixed(2)} · ${r.rpm.toFixed(0)} RPM`, 'no stopped-window reading, median 11', !r.error && near(r.reading.R, 11, 0.05) && r.readings.every(x => near(x.R, 11, 0.15)));
}
{ // safety fallback: ultra-short capture (≈1 revolution) never ends up empty
  const nS = Math.round(0.42 / kg.dt), a0 = Math.round(base.readings[0].s) - Math.round(0.30 / kg.dt), cap = Object.assign({}, kg, { channels: kg.channels.map(c => ({ name: c.name, data: c.data.slice(Math.max(0, a0), Math.max(0, a0) + nS) })), n: nS }), r = PS.analyze(cap, cfg0);
  chk('22', 'short capture: readings kept (fallback, never empty)', r.error || `${r.readings.length} event(s) · gaps ${r.ck.gaps.length}`, '≥1 reading', !r.error && r.readings.length >= 1);
}
{ const cr = await load('ps60-running-cyl6-weak.mat'), a2 = PS.autoRoles(cr), r = PS.analyze(cr, { engine: '6.0', roles: a2.roles, types: a2.types });
  chk('22', 'running 700 RPM analog-only: no events lost', `${r.readings.length} events · skipped ${r.skippedStartup}`, 'skipped 0', r.skippedStartup === 0 && r.readings.length >= 8); }

// ---------- Item 24: reference covers the full 720° window ----------
{ const ref = PS.reference(PS.engine('6.0'), -360, 360, 0.1), nz = x0 => { let mx = 0; for (let i = 0; i < ref.xs.length; i++) if (ref.xs[i] >= x0 - 3 && ref.xs[i] <= x0 + 3) mx = Math.max(mx, Math.abs(ref.ckp[i])); return mx; };
  chk('24', 'PS.reference(-360…+360): CKP teeth at −330°, −120°, +60°, +330°', [-330, -120, 60, 330].map(x => nz(x).toFixed(2)).join(' '), 'all > 0.3', [-330, -120, 60, 330].every(x => nz(x) > 0.3));
  chk('24', 'tooth marks cover both revolutions (prev/next rev flagged)', `${ref.marks.length} marks · ${ref.marks.filter(m => m.next).length} next · ${ref.marks.filter(m => m.prev).length} prev`, '≥100 marks', ref.marks.length >= 100 && ref.marks.some(m => m.next) && ref.marks.some(m => m.prev));
  const sl = PS.overlaySlices(base.ck, base.nc, base.model, kg.channels[0].data, base.bias.ckp, [base.readings[2]], -360, 360, 0.1, 'gap').slices[0].y, fin = Array.from(sl).filter(isFinite).length;
  chk('24', 'mid-capture event: CKP slice finite across the 720° window', `${fin}/${sl.length} samples`, '≥ 99 %', fin >= 0.99 * sl.length); }

// ---------- Item 27: injector / pulse sync ----------
{ // synthetic HEUI-style injector channel: open + close pulses 1.2 ms apart (one event), once per 720° at cylinder #1 TDC − 8°
  const cyl1 = base.tdc.filter(e => e.cyl === 1), inj = new Float32Array(kg.n), m = base.model, put = (t, w) => { const s = Math.round((t - kg.tStart) / kg.dt); for (let i = s; i < s + Math.round(w / kg.dt) && i < kg.n; i++) inj[i] = 12; };
  cyl1.forEach(e => { const g = m.g0 + 0, s = Math.round((e.t - kg.tStart) / kg.dt); const tt = e.t - (8 / 6) * (pitch * kg.dt); put(tt, 0.0006); put(tt + 0.0018, 0.0005); });
  const cap = addCh(kg, 'Injector #1', inj), roles = ar.roles.concat(['Unused']), types = ar.types.concat(['digital']);
  const r = PS.analyze(cap, { engine: '6.0', roles, types, injSyncCh: 4 }), ps = r.injSync;
  chk('27', 'pulseSync runs only when injSyncCh ≥ 0', `none: ${PS.analyze(cap, { engine: '6.0', roles, types }).injSync} · −1: ${PS.analyze(cap, { engine: '6.0', roles, types, injSyncCh: -1 }).injSync}`, 'undefined both', PS.analyze(cap, { engine: '6.0', roles, types }).injSync === undefined && PS.analyze(cap, { engine: '6.0', roles, types, injSyncCh: -1 }).injSync === undefined);
  const inModel = cyl1.filter(e => isFinite(e.t)).length;
  chk('27', '180° lockout groups open/close pairs into one firing event', ps ? `${ps.n} events from ${ps.rawCount} raw pulses (${ps.grouped} grouped)` : 'null', `≈${inModel} events, raw ≈ 2×`, !!ps && !ps.empty && Math.abs(ps.n - inModel) <= 1 && ps.grouped >= ps.n - 1 && ps.rawCount >= 2 * ps.n - 2);
  const offs = ps.pulses.map(p => p.cmpOffset).filter(isFinite), sd = PS.std(offs);
  chk('27', 'CMP-to-injector offset is stable (720° phase lock)', `median ${ps.cmpOffset.toFixed(1)}° · σ ${sd.toFixed(2)}° · width ${ps.medWidthMs.toFixed(2)} ms`, 'σ < 1°, width ≈ 0.6 ms', sd < 1 && near(ps.medWidthMs, 0.6, 0.1) && isFinite(ps.medAngle));
  chk('27', 'CMP-to-CKP timing untouched by the sync window', `${r.reading.R.toFixed(4)} vs ${base.reading.R.toFixed(4)} · ${r.readings.length}/${base.readings.length} events`, 'identical', r.reading.R === base.reading.R && r.readings.length === base.readings.length);
  const invd = Float32Array.from(inj, v => 12 - v), ri = PS.analyze(addCh(kg, 'Inj (active-low)', invd), { engine: '6.0', roles, types, injSyncCh: 4 }).injSync;
  chk('27', 'auto polarity: active-low injector driver gives the same events', ri ? `${ri.n} events · invert ${ri.invert}` : 'null', `${ps.n} events · invert true`, !!ri && ri.invert === true && ri.n === ps.n);
  const rf = PS.analyze(addCh(kg, 'flat', new Float32Array(kg.n)), { engine: '6.0', roles, types, injSyncCh: 4 }).injSync;
  chk('27', 'flat sync channel reports a clean empty state', rf ? `${rf.empty} · ${rf.reason}` : 'null', 'empty + reason', !!rf && rf.empty === true && /flat/i.test(rf.reason));
  const sa = PS.sliceAround(base.model, kg.channels[0].data, base.bias.ckp, ps.pulses[1].s0, -360, 360, 0.5);
  chk('27', 'sliceAround: 720° window around a pulse', `${sa.y.length} pts · finite ${Array.from(sa.y).filter(isFinite).length}`, '1441 pts, mostly finite', sa.y.length === 1441 && Array.from(sa.y).filter(isFinite).length > 1300);
}

// ---------- Item 28: CKP-O synth edge matching + CMP-O synth with startup spikes ----------
chk('28', 'known-good: CKP-O synth matches every real edge', `${base.ckpOCompare.n}/${base.ckpOCompare.of} · ${base.ckpOCompare.edge} · ${base.ckpOCompare.deg.toFixed(3)}° · gap ${base.ckpO.gapLevel}`, '≥ 99 % · < 0.1° · gap LOW', base.ckpOCompare.n >= 0.99 * base.ckpOCompare.of && base.ckpOCompare.deg < 0.1 && base.ckpO.gapLevel === 'low');
{ const sh = Math.round(0.4 * pitch), d = kg.channels[2].data, s2 = new Float32Array(d.length); for (let i = 0; i < d.length; i++) s2[i] = d[Math.max(0, i - sh)];
  const r = PS.analyze(withCh(kg, 2, s2), cfg0), c = r.ckpOCompare, old = PS.compareEdges(Array.from(r.ck.centers), PS.digitalEdges(s2).rise, 0.4 * pitch);
  chk('28', 'PCM CKP-O switching ≈2.4° late: old 0.4-pitch rule vs v2.1', `old ${old.n}/${old.of} · new ${c.n}/${c.of} · median ${c.deg.toFixed(2)}° · ${c.edge}`, 'new ≥ 99 %, ≈2.40°', old.n < 0.5 * old.of && c.n >= 0.99 * c.of && near(c.deg, 2.4, 0.15));
  chk('28', 'synth keeps the real gap state (long LOW gap)', r.ckpO.gapLevel, 'low', r.ckpO.gapLevel === 'low');
  const inv = Float32Array.from(d, v => 5 - v), ri = PS.analyze(withCh(kg, 2, inv), cfg0);
  chk('28', 'inverted real CKP-O: auto edge / gap state follow it', `${ri.ckpOCompare.n}/${ri.ckpOCompare.of} · ${ri.ckpOCompare.edge} · gap ${ri.ckpO.gapLevel}`, '≥ 99 % · gap HIGH', ri.ckpOCompare.n >= 0.99 * ri.ckpOCompare.of && ri.ckpO.gapLevel === 'high'); }
{ // big, wide startup spikes on the analog CMP (cranking engagement) drown the gentle running peg lobes
  const x = Float32Array.from(kg.channels[1].data), w = Math.round(0.0015 / kg.dt);
  for (let k = 0; k < 6; k++) { const s = Math.round((0.05 + k * 0.012) / kg.dt); for (let i = 0; i < w; i++) { x[s + i] += 9; x[s + w + i] -= 9; } }
  const cap = withCh(kg, 1, x), r = PS.analyze(cap, cfg0);
  const before = PS.cmpEvents(x, kg.dt, { cl: Object.assign(PS.classify(x), { type: 'analog' }) }).events.filter(e => e.s > 0.2 / kg.dt).length;
  const cc = r.cmpOCompare, nt = r.notices.find(n => n.code === 'cmpLocal');
  chk('28', 'startup spikes: global cluster misses running lobes (repro)', `${before} running lobes found by the global threshold`, '< half of ' + base.readings.length, before < 0.5 * r.cm.events.length);
  chk('28', 'v2.1: local running-window threshold restores CMP-O synth', `${r.cmA.events.length} analog lobes · synth HIGH samples ${r.cmpO.data.reduce((a, v) => a + (v > 2.5), 0)} · matched ${cc ? cc.n + '/' + cc.of : 'n/a'} · ${cc && isFinite(cc.deg) ? cc.deg.toFixed(3) + '°' : ''}`, 'matched ≥ all digital events', !!cc && cc.n >= r.cm.events.length - 1 && r.cmA.localThr === true);
  chk('28', 'notice explains the re-derived A → D threshold', nt ? nt.text.slice(0, 110) + '…' : 'none', 'info cmpLocal', !!nt && nt.level === 'info');
  chk('28', 'timing still read from digital CMP-O', `src ${r.src.cmp} · ${r.reading.R.toFixed(2)}`, `src ${ar.roles.indexOf('CMP-O')} · 11.00`, r.src.cmp === ar.roles.indexOf('CMP-O') && near(r.reading.R, 11, 0.05)); }
{ const g = PS.genericAtoD(kg, { ckp: 0, cmp: 1, digCkp: 2, digCmp: 3, teeth: 60, missing: 2 });
  chk('28', 'Tab 2 generic A → D uses the same CKP-O edge rule', `${g.ckpOCompare.n}/${g.ckpOCompare.of} · ${g.ckpOCompare.edge}`, '≥ 99 %', g.ckpOCompare.n >= 0.99 * g.ckpOCompare.of); }

// ---------- Item 23: ∫ dt / integ( in the unified Math Channels ----------
{ const ops = MB.OPS.map(o => o[0]), di = ops.indexOf('deriv');
  chk('23', "OPS has ['integ','∫ dt','∫A dt (First only)'] right after deriv", JSON.stringify(MB.OPS[di + 1]), '["integ","∫ dt","∫A dt (First only)"]', JSON.stringify(MB.OPS[di + 1]) === JSON.stringify(['integ', '∫ dt', '∫A dt (First only)']));
  const sp = { op: 'integ', a: 'A', b: 'B', terms: [], smooth: 0 };
  chk('23', 'exprOf / labelOf', `${MB.exprOf(sp)} · ${MB.labelOf(sp)}`, 'integ(A) · ∫A dt', MB.exprOf(sp) === 'integ(A)' && MB.labelOf(sp) === '∫A dt');
  const N = 1001, dt = 1e-3, A = Float32Array.from({ length: N }, (_, i) => 2), y = WS.evaluate(WS.parse(MB.exprOf(sp)), { n: N, dt, vars: { A } });
  chk('23', 'WS.evaluate(integ(A)) = cumulative trapezoid (2 V for 1 s → 2 V·s)', y[N - 1].toFixed(6), '2.000000', near(y[N - 1], 2, 1e-4) && y[0] === 0);
  chk('23', 'smoothed / chained integ still builds valid expression text', MB.exprOf({ op: 'integ', a: 'A', terms: [{ op: '*', v: 'B' }], smooth: 5 }), 'movavg((integ(A)) * B, 5)', MB.exprOf({ op: 'integ', a: 'A', terms: [{ op: '*', v: 'B' }], smooth: 5 }) === 'movavg((integ(A)) * B, 5)');
  chk('23', 'Advanced… keypad has integ( after ddt(', /\['ddt\(', 'ddt\('\], \['integ\(', 'integ\('\]/.test(html) ? 'yes' : 'no', 'yes', /\['ddt\(', 'ddt\('\], \['integ\(', 'integ\('\]/.test(html)); }

// ---------- Item 31: CAN CSV — HEX only, PicoScope J1939 split ID, clear ASCII rejection ----------
const ASCII_RX = /PicoScope ASCII export detected \(binary CAN bytes were lost by ASCII formatting\)\. Please re-export from PicoScope in Hex format/;
function tryParse(f) { try { return CAN.parse(fs.readFileSync(f, 'utf8'), f.split('/').pop()); } catch (e) { return { err: e.message }; } }
{ const a = tryParse(CS + 'picoscope_j1939_split_hex.csv'), s = a.err ? null : CAN.summarize(a), ids = s ? s.ids.map(e => CAN.fmtId(e.id, e.ext)) : [];
  chk('31', 'PicoScope J1939 split-column HEX → 29-bit IDs', a.err || `${a.frames.n} frames · ${a.format} · ${ids.join(' ')}`, '20305 frames · 0x18F23200 0x18F23800 0x18FFE000 0x0CF00400', !a.err && a.frames.n === 20305 && ['0x18F23200', '0x18F23800', '0x18FFE000', '0x0CF00400', '0x18FEEE03'].every(x => ids.includes(x)) && (a.frames.fl[0] & CAN.FL.EXT));
  const b = tryParse(CS + 'picoscope_single_id_hex.csv'); chk('31', 'PicoScope single-ID HEX export unchanged', b.err || `${b.frames.n} frames · ${b.format}`, '20305 frames', !b.err && b.frames.n === 20305);
  const c = tryParse(CS + 'picoscope_j1939_split_ascii.csv'); chk('31', 'PicoScope ASCII export rejected with the clear Hex message', c.err || 'parsed?!', 'PicoScope ASCII export detected … Hex format', !!c.err && ASCII_RX.test(c.err) && /Export as Hex, not ASCII/.test(c.err));
  for (const f of ['synthetic-generic.csv', 'synthetic-savvycan.csv', 'synthetic-vector.asc', 'synthetic-peak.trc']) { const r = tryParse(CS + f); chk('31', 'existing sample still parses: ' + f, r.err || `${r.frames.n} frames · ${r.format}`, 'no error', !r.err && r.frames.n > 0); }
  for (const f of fs.readdirSync('/workspace/can-analyzer/samples/').filter(f => /\.(csv|tsv|asc)$/.test(f))) { const r = tryParse('/workspace/can-analyzer/samples/' + f); chk('31', 'other CAN samples parse, no false ASCII flag: ' + f, r.err || `${r.frames.n} frames`, 'parses', !r.err && r.frames.n > 0); }
  if (!process.env.SKIP_PRIVATE_ATTACHMENTS && fs.existsSync(REAL_HEX) && fs.existsSync(REAL_ASCII)) {
    const h = tryParse(REAL_HEX); chk('31', 'REAL FICM HEX export parses cleanly', h.err || `${h.frames.n} frames`, '20305 frames', !h.err && h.frames.n === 20305);
    const x = tryParse(REAL_ASCII); chk('31', 'REAL FICM ASCII export rejected (Export as Hex)', x.err || 'parsed?!', 'ASCII message', !!x.err && ASCII_RX.test(x.err));
  } else out.push('NOTE  [31] real FICM CAN CSV attachments are not on this box — verified against byte-faithful synthetic PicoScope HEX / ASCII exports instead');
}

// ---------- v2.1.1: open-collector / finite-slew PCM CKP-O classified digital; autoRoles by rate ----------
{ // 0–10.9 V pull-up CKP-O with slow RC rise + finite fall (railFrac ≈ 0.68, midFrac ≈ 0.17, median on the 0 V rail) — mirrors the
  // real 6.0L capture that v2.1 misread as analog (railFrac 0.658 < 0.88) and mapped to CMP -> "No CMP peg events found."
  const ocCkpO = (src, dt, duty, tau, ff) => { const e = PS.digitalEdges(src), r = e.rise, f = e.fall, sq = new Uint8Array(src.length); let k = 0;
    for (const s0 of r) { while (k < f.length && f[k] <= s0) k++; if (k >= f.length) break; const end = Math.round(s0 + duty * (f[k] - s0)); for (let i = Math.ceil(s0); i < end; i++) sq[i] = 1; }
    const y = new Float32Array(src.length), H = 10.89, a = 1 - Math.exp(-dt / tau); let v = 0;
    for (let i = 0; i < src.length; i++) { v = sq[i] ? v + (H - v) * a : v + (0 - v) * Math.min(1, ff * a); y[i] = v - 0.026 + 0.012 * Math.sin(i * 0.7); } return y; };
  const ocK = ocCkpO(kg.channels[2].data, kg.dt, 0.4, 1.2e-3, 2), ocC = PS.classify(ocK);
  const cmpo11 = Float32Array.from(kg.channels[3].data, v => v * 10.9 / 5 - 0.04), cmC = PS.classify(cmpo11);
  chk('v2.1.1', 'open-collector slew CKP-O → digital', `${ocC.type} · rail ${ocC.railFrac.toFixed(3)} · mid ${ocC.midFrac.toFixed(3)} · med ${ocC.medPos.toFixed(3)}`, 'digital, rail 0.55–0.88, mid ≤ 0.35, med < 0.08', ocC.type === 'digital' && ocC.railFrac >= 0.55 && ocC.railFrac < 0.88 && ocC.midFrac <= 0.35 && ocC.medPos < 0.08);
  chk('v2.1.1', 'open-collector CKP-O edge rate ≈ clean CKP-O', `${PS.edgeRate(ocK, kg.dt, ocC).toFixed(1)} Hz vs ${PS.edgeRate(kg.channels[2].data, kg.dt).toFixed(1)} Hz`, '> 0, within 2 %', near(PS.edgeRate(ocK, kg.dt, ocC), PS.edgeRate(kg.channels[2].data, kg.dt), 0.02 * PS.edgeRate(kg.channels[2].data, kg.dt)));
  chk('v2.1.1', '0–10.9 V CMP-O → digital', `${cmC.type} · rail ${cmC.railFrac.toFixed(3)}`, 'digital', cmC.type === 'digital');
  const ch = (name, data) => ({ name, data });
  const real4 = Object.assign({}, kg, { channels: [ch('Channel A', kg.channels[0].data), ch('Channel B', kg.channels[1].data), ch('Channel C', cmpo11), ch('Channel D', ocK)] });
  const ar4 = PS.autoRoles(real4);
  chk('v2.1.1', 'real-6.0L layout autoRoles A,B,C,D', ar4.roles.join(', ') + ' · ' + ar4.types.join('/'), 'CKP, CMP, CMP-O, CKP-O · analog/analog/digital/digital', ar4.roles.join() === 'CKP,CMP,CMP-O,CKP-O' && ar4.types.join() === 'analog,analog,digital,digital');
  const r4 = PS.analyze(real4, { engine: '6.0', roles: ar4.roles, types: ar4.types });
  chk('v2.1.1', 'real-6.0L layout analyses (CMP events found, tooth ≈ 11)', r4.error || `${r4.readings.length} events · median ${r4.reading.R.toFixed(2)} (base ${base.reading.R.toFixed(2)})`, '≥5 events, median ≈ base', !r4.error && r4.readings.length >= 5 && near(r4.reading.R, base.reading.R, 0.1));
  const only = idx => Object.assign({}, real4, { channels: idx.map(i => real4.channels[i]) });
  const a3 = PS.autoRoles(only([0, 1, 2])); chk('v2.1.1', 'lone slow digital (2.5–3 Hz) + analog CKP → CMP-O', a3.roles.join(', '), 'CKP, CMP, CMP-O', a3.roles.join() === 'CKP,CMP,CMP-O');
  const a3b = PS.autoRoles(only([0, 1, 3])); chk('v2.1.1', 'lone fast digital + analog CKP → CKP-O', a3b.roles.join(', '), 'CKP, CMP, CKP-O', a3b.roles.join() === 'CKP,CMP,CKP-O');
  const a2 = PS.autoRoles(only([2, 3])); chk('v2.1.1', 'digital-only pair: fastest CKP-O, slowest CMP-O', a2.roles.join(', '), 'CMP-O, CKP-O', a2.roles.join() === 'CMP-O,CKP-O');
  // no analog VR channel in any synthetic capture flips to digital; roles unchanged vs the pre-v2.1.1 engine
  const BK = new URL('../ids-inspect/review/pre-v2.1.1-backup/ps-engine.js', import.meta.url);
  let OLD = null; if (fs.existsSync(BK)) { const w = { CKP: globalThis.CKP }; new Function('window', fs.readFileSync(BK, 'utf8'))(w); OLD = w.PS; }
  if (OLD) { const o4 = OLD.autoRoles(real4); chk('v2.1.1', 'regression proof: pre-v2.1.1 engine mis-maps this layout', o4.roles.join(', ') + ' · ' + o4.types.join('/'), 'not CKP,CMP,CMP-O,CKP-O', o4.roles.join() !== 'CKP,CMP,CMP-O,CKP-O'); }
  for (const f of fs.readdirSync(D).filter(f => /\.mat$/.test(f))) {
    const cap = await load(f), nw = PS.autoRoles(cap), od = OLD ? OLD.autoRoles(cap) : null;
    const flips = cap.channels.map((c, i) => od && od.types[i] === 'analog' && nw.types[i] === 'digital' ? c.name : null).filter(Boolean);
    chk('v2.1.1', 'analog VR stays analog, roles unchanged: ' + f, `${nw.roles.join(',')}${flips.length ? ' · FLIPPED ' + flips.join(',') : ''}`, od ? od.roles.join(',') : '(no backup — types only)', !flips.length && (!od || od.roles.join() === nw.roles.join()));
  }
}

console.log(out.join('\n'));
console.log(fails ? `\n${fails} of ${n} v2.1 CHECKS FAILED` : `\nALL v2.1 ENGINE CHECKS PASSED (${n} checks)`);
process.exit(fails ? 1 : 0);

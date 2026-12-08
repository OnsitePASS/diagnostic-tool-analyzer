/* ===== elec-ui.js — Electronics Analysis page UI (DTA 2.5) =====
 * Needs: ELEC (elec-engine.js), DSPX (elec-dsp-extra.js), optional ICP (engine.js reader), optional ELEC_SYNTH (demo).
 * Markup: tab-electronics.html (ids prefixed e_).  Call ElecUI.init({ getCapture, readFile }) once the markup is in the page.
 * Storage: localStorage keys dta.elec.setup.<vehicle>|<component>|<mode>, dta.elec.kg.…, dta.elec.last
 */
(function (root) {
  'use strict';
  var E = root.ELEC, $ = function (id) { return document.getElementById(id); };
  var st = { cap: null, mode: 'inductor', res: null, ev: 0, kg: null, derived: null, anim: null };
  var COLORS = ['#0b5cad', '#b42318', '#0f7b3f', '#a15c00', '#6b3fa0', '#0d8a8a'];
  var KEYCOLS = { inductor: ['Lfit', 'Rfit', 'iPeak', 'clampV', 'ringF'], relay: ['Lstraight', 'pullIn', 'bounces', 'contactR', 'dropOut'], injector: ['openTime', 'closeTime', 'Lfit', 'iPeak', 'peakA'],
    dcmotor: ['inrush', 'Ifirst', 'Rwind', 'rpm', 'segBalance'], threephase: ['rmsA', 'rmsB', 'rmsC', 'unbal', 'nsr'], capacitor: ['Cq', 'esr', 'tauRC', 'leakI', 'leakR'],
    resistor: ['Rreg', 'Pres', 'vdrop', 'onTime', 'vCharge'], can: ['id', 'domDiff', 'domCM', 'rise', 'fall'] };
  var MODE_FIELDS = {
    relay: [['loadA', 'Load current (if no channel)', 'number', 'A']],
    injector: [['injCount', 'Injectors in this capture (for labels)', 'number', '']],
    dcmotor: [['motorType', 'Motor type', ['fuel pump', 'blower', 'fan', 'window', 'wiper', 'starter', 'other']], ['segments', 'Commutator segments (0 = unknown, estimate)', 'number', '']],
    threephase: [['motorType', 'Motor type', [['bldc_fan', '12 V brushless fan/pump (suggested first use)'], ['ac_comp', 'Electric A/C compressor'], ['ev', 'EV / hybrid drive motor (high voltage)'], ['other', 'Other']]], ['poles', 'Pole count (for RPM)', 'number', '']],
    capacitor: [['Rseries', 'Series resistor (optional)', 'number', 'Ω'], ['Cnominal', 'Rated capacitance (optional)', 'number', 'µF']],
    resistor: [['use', 'Use', [['component', 'Resistor / component (R, drift, hidden L or C)'], ['circuit', 'Wiring / connector / ground voltage drop (wiggle test)'], ['battery', 'Battery cranking and charging']]], ['loadA', 'Load current (if no channel)', 'number', 'A']],
    can: [['samplePoint', 'Sample point', 'number', '%']]
  };
  var SETUP_HELP = 'Tell the tool what you connected. Voltage across: one differential probe across the part, or two channels (feed side and ground side) that are subtracted automatically. Current: a clamp around one wire of the part. Control/trigger (optional): the driver signal, used to time the on/off edges. Setup is saved per vehicle and component on this computer (Save setup), with your adapter note.';
  var KG_HELP = 'Save a result from a part you know is good (or upload its capture) and every later analysis of the same vehicle and component shows the difference in %. Known good beats any generic number.';

  function fmt(v, u) { return E.fmt(v, u); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function mval(m) { if (m.value == null || (typeof m.value === 'number' && !isFinite(m.value))) return '—'; if (typeof m.value !== 'number') return esc(m.value); if (m.unit === 'count') return String(Math.round(m.value)); return fmt(m.value, m.unit); }
  function tag(c) { return '<span class="e-tag e-' + c + '" title="confidence">' + c + '</span>'; }

  /* ---------- setup card ---------- */
  function buildModes() { $('e_mode').innerHTML = E.MODES.map(function (m) { return '<option value="' + m.id + '">' + esc(m.label) + '</option>'; }).join(''); $('e_mode').value = st.mode; }
  function chanOpts(sel) { var o = '<option value="">(none)</option>'; (st.cap ? st.cap.channels : []).forEach(function (c) { o += '<option value="' + esc(c.key) + '"' + (c.key === sel ? ' selected' : '') + '>' + esc(c.key) + (c.unitRaw || c.unit ? ' (' + esc(c.unitRaw || c.unit) + ')' : '') + '</option>'; }); return o; }
  function buildRoles(roles) {
    roles = roles || {}; var probe = $('e_probe').value, html = '';
    E.ROLES[st.mode].forEach(function (r) {
      if (r === 'vGnd' && probe !== 'two') return;
      var lab = E.ROLE_LABEL[r]; if (r === 'vFeed') lab = probe === 'two' ? 'Feed side voltage' : probe === 'feed' ? 'Feed side voltage (to chassis)' : 'Voltage across';
      html += '<div class="row"><label for="e_r_' + r + '">' + esc(lab) + '</label><select id="e_r_' + r + '" data-role="' + r + '">' + chanOpts(roles[r]) + '</select></div>';
    });
    $('e_roles').innerHTML = html;
    var coil = ['threephase', 'can'].indexOf(st.mode) < 0; $('e_probeRow').style.display = coil ? '' : 'none';
  }
  function buildFields(vals) {
    vals = vals || {}; var html = '';
    (MODE_FIELDS[st.mode] || []).forEach(function (f) {
      var id = 'e_f_' + f[0], v = vals[f[0]] != null ? vals[f[0]] : '';
      if (Array.isArray(f[2])) html += '<div class="row"><label for="' + id + '">' + esc(f[1]) + '</label><select id="' + id + '" data-field="' + f[0] + '">' + f[2].map(function (o) { var val = Array.isArray(o) ? o[0] : o, lab = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(val) + '"' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(lab) + '</option>'; }).join('') + '</select></div>';
      else html += '<div class="row"><label for="' + id + '">' + esc(f[1]) + '</label><input id="' + id + '" data-field="' + f[0] + '" type="number" step="any" value="' + esc(v) + '" style="width:90px"> ' + esc(f[3]) + '</div>';
    });
    $('e_modeFields').innerHTML = html;
    Array.prototype.forEach.call($('e_modeFields').querySelectorAll('[data-field]'), function (el) { el.addEventListener('change', hvCheck); });
    hvCheck();
  }
  function hvCheck() { var m = $('e_f_motorType'); $('e_hv').classList.toggle('hide', !(st.mode === 'threephase' && m && m.value === 'ev')); }
  function collect() {
    var s = { mode: st.mode, vehicle: $('e_vehicle').value, component: $('e_component').value, supplyV: +$('e_supply').value || 12, probe: $('e_probe').value, note: $('e_note').value, roles: {} };
    Array.prototype.forEach.call($('e_roles').querySelectorAll('[data-role]'), function (el) { if (el.value) s.roles[el.getAttribute('data-role')] = el.value; });
    Array.prototype.forEach.call($('e_modeFields').querySelectorAll('[data-field]'), function (el) { var k = el.getAttribute('data-field'); s[k] = el.type === 'number' ? (el.value === '' ? '' : +el.value) : el.value; });
    if (s.Cnominal) s.Cnominal = s.Cnominal * 1e-6;
    return s;
  }
  function apply(s) {
    if (!s) return; st.mode = s.mode || st.mode; $('e_mode').value = st.mode;
    if (s.vehicle != null) $('e_vehicle').value = s.vehicle; if (s.component != null) $('e_component').value = s.component;
    if (s.supplyV) $('e_supply').value = s.supplyV; if (s.probe) $('e_probe').value = s.roles && s.roles.vGnd ? 'two' : s.probe; if (s.note != null) $('e_note').value = s.note;
    var f = {}; for (var k in s) f[k] = s[k]; if (f.Cnominal) f.Cnominal = f.Cnominal * 1e6;
    buildRoles(s.roles); buildFields(f);
  }
  function saveSetup() { var s = collect(); s.savedAt = new Date().toISOString(); try { localStorage.setItem(E.setupKey(s.vehicle, s.component, s.mode), JSON.stringify(s)); localStorage.setItem('dta.elec.last', JSON.stringify(s)); $('e_setupMsg').textContent = 'saved for ' + (s.vehicle || 'default') + ' / ' + (s.component || 'default'); } catch (e) { $('e_setupMsg').textContent = 'could not save: ' + e.message; } }
  function loadSetup() { var s = collect(), raw = null; try { raw = localStorage.getItem(E.setupKey(s.vehicle, s.component, s.mode)); } catch (e) { } if (!raw) { $('e_setupMsg').textContent = 'nothing saved for this vehicle/component/mode'; return; } apply(JSON.parse(raw)); $('e_setupMsg').textContent = 'loaded'; loadKG(); }

  /* ---------- known good ---------- */
  function loadKG() { var s = collect(), raw = null; try { raw = localStorage.getItem(E.kgKey(s.vehicle, s.component, s.mode)); } catch (e) { } st.kg = raw ? JSON.parse(raw) : null; $('e_kgInfo').textContent = st.kg ? 'saved ' + st.kg.savedAt.slice(0, 10) + ' from ' + (st.kg.fileName || '?') + (st.kg.synthetic ? ' (synthetic)' : '') : 'none saved for this vehicle/component'; }
  function saveKG(res) { var s = collect(); if (!res || res.error) return; var snap = E.kgSnapshot(res); try { localStorage.setItem(E.kgKey(s.vehicle, s.component, s.mode), JSON.stringify(snap)); } catch (e) { } loadKG(); if (st.res) render(); }

  /* ---------- run + render ---------- */
  function run() {
    if (!st.cap) { showErr('Open a capture (or load the synthetic demo) first.'); return; }
    var s = collect(); showErr('');
    st.res = E.analyze(st.cap, s); st.ev = 0; st.setup = s;
    var va = E.voltageAcross(st.cap, s); st.derived = { v: va.v };
    if (st.res.error) { showErr(st.res.error); $('e_work').classList.add('hide'); $('e_empty').classList.remove('hide'); return; }
    loadKG(); render();
  }
  function showErr(t) { $('e_err').textContent = t || ''; $('e_err').classList.toggle('hide', !t); }
  function render() {
    var r = st.res; $('e_empty').classList.add('hide'); $('e_work').classList.remove('hide');
    $('e_warn').innerHTML = (r.warnings || []).map(function (w) { return '⚠ ' + esc(w); }).join('<br>'); $('e_warn').classList.toggle('hide', !(r.warnings || []).length);
    $('e_vsrc').textContent = 'Voltage source: ' + (r.voltage ? r.voltage.source : '—');
    var kgc = st.kg ? E.compareKG(r, st.kg) : { rows: [], flags: [] }, kgBy = {}; kgc.rows.forEach(function (x) { kgBy[x.key] = x; });
    var fl = kgc.flags.concat(r.flags), seen = {}; fl.forEach(function (f) { seen[f.text] = 1; });
    // surface event-level problems in the top card too (deduplicated, tagged with the event)
    var evf = []; (r.events || []).forEach(function (e) { (e.flags || []).forEach(function (f) { if ((f.level === 'warn' || f.level === 'bad') && !seen[f.text]) { seen[f.text] = 1; evf.push({ level: f.level, text: (r.events.length > 1 ? e.label + ': ' : '') + f.text }); } }); });
    if (evf.length > 6) evf = evf.slice(0, 6).concat([{ level: 'info', text: 'More event flags: open the events below.' }]);
    fl = fl.concat(evf);
    $('e_flags').innerHTML = fl.map(function (f) { return '<li class="e-f-' + f.level + '">' + ({ ok: '✔', info: 'ℹ', warn: '⚠', bad: '✖' }[f.level] || '') + ' ' + esc(f.text) + '</li>'; }).join('');
    $('e_resInfo').textContent = r.modeLabel + ' · ' + (r.events.length) + ' event' + (r.events.length === 1 ? '' : 's') + ' · ' + fmt(r.fs, 'S/s') + ' · ' + r.dsp;
    var head = '<tr><th>Measurement</th><th>Value</th><th>Confidence</th><th></th>' + (st.kg ? '<th>Known good</th><th>Δ</th>' : '') + '<th>Note</th></tr>';
    $('e_resTab').innerHTML = head + r.summary.map(function (m) { var k = kgBy[m.key2 || m.key]; return '<tr><td>' + esc(m.label) + '</td><td class="num"><b>' + mval(m) + '</b></td><td>' + tag(m.conf) + '</td><td><button type="button" class="e-q" data-help="' + esc(m.key) + '">?</button></td>' + (st.kg ? '<td class="num">' + (k ? fmt(k.kg, k.unit) : '') + '</td><td class="num' + (k && Math.abs(k.diffPct) > 15 ? ' e-bad' : '') + '">' + (k ? (k.diffPct > 0 ? '+' : '') + k.diffPct.toFixed(1) + '%' : '') + '</td>' : '') + '<td class="hint">' + esc(m.note || '') + '</td></tr>'; }).join('');
    renderEvents(); renderDetail(); renderExtras();
  }
  function evVal(e, k) { var m = e.meas.filter(function (x) { return (x.key2 || x.key) === k; })[0]; return m ? mval(m) : ''; }
  function renderEvents() {
    var r = st.res, cols = (KEYCOLS[r.mode] || []).filter(function (k) { return r.events.some(function (e) { return e.meas.some(function (m) { return m.key === k; }); }); });
    $('e_evInfo').textContent = r.events.length + ' event' + (r.events.length === 1 ? '' : 's') + ' · click a row (or the strip) to open it';
    var lab = function (k) { var h = E.HELP[k]; return h ? h[0] : k; };
    var html = '<tr><th>#</th><th>Event</th><th class="num">Start</th>' + cols.map(function (k) { return '<th class="num">' + esc(lab(k)) + '</th>'; }).join('') + '<th>Flags</th></tr>';
    r.events.forEach(function (e, k) { html += '<tr data-ev="' + k + '"' + (k === st.ev ? ' class="sel"' : '') + '><td>' + (k + 1) + '</td><td>' + esc(e.label) + '</td><td class="num">' + fmt(e.t0, 's') + '</td>' + cols.map(function (c) { return '<td class="num">' + evVal(e, c) + '</td>'; }).join('') + '<td>' + (e.flags.some(function (f) { return f.level === 'bad'; }) ? '✖' : e.flags.some(function (f) { return f.level === 'warn'; }) ? '⚠' : '') + '</td></tr>'; });
    if (r.events.length > 1) {
      var ru = {}; r.rollup.forEach(function (x) { ru[x.key] = x; });
      html += '<tr class="e-roll"><td></td><td>Average</td><td></td>' + cols.map(function (c) { var x = ru[c]; return '<td class="num">' + (x ? fmt(x.mean, x.unit) : '') + '</td>'; }).join('') + '<td></td></tr>';
      html += '<tr class="e-roll"><td></td><td>Spread (±1σ)</td><td></td>' + cols.map(function (c) { var x = ru[c]; return '<td class="num">' + (x ? '±' + x.spreadPct.toFixed(1) + '%' : '') + '</td>'; }).join('') + '<td></td></tr>';
    }
    $('e_evTab').innerHTML = html;
    drawOverview();
  }
  function tracesFor() {
    var c = st.cap, r = st.res, s = st.setup || {}, roles = s.roles || {}, T = [], get = function (k) { for (var j = 0; j < c.channels.length; j++) if (c.channels[j].key === k) return c.channels[j].data; return null; };
    if (r.mode === 'threephase') { ['ia', 'ib', 'ic'].forEach(function (k, j) { var d = get(roles[k]); if (d) T.push({ name: 'Phase ' + 'ABC'[j] + ' (' + roles[k] + ')', unit: 'A', data: d, ch: 'i', lane: 0, color: COLORS[j], alpha: 0.35 }); });
      var x = r.extras.filtered; if (x) { T.push({ name: 'A fundamental', unit: 'A', data: x.a, lane: 0, color: COLORS[0] }, { name: 'B fundamental', unit: 'A', data: x.b, lane: 0, color: COLORS[1] }, { name: 'C fundamental', unit: 'A', data: x.c, lane: 0, color: COLORS[2] }); }
      ['va', 'vb', 'vc'].forEach(function (k, j) { var d = get(roles[k]); if (d) T.push({ name: 'Phase ' + 'ABC'[j] + ' voltage', unit: 'V', data: d, lane: 1, color: COLORS[j] }); }); return T; }
    if (r.mode === 'can') { var H = get(roles.canH), L = get(roles.canL); if (H) T.push({ name: 'CAN-H', unit: 'V', data: H, lane: 0, color: '#b42318' }); if (L) T.push({ name: 'CAN-L', unit: 'V', data: L, lane: 0, color: '#0b5cad' });
      if (H && L) { if (!st.derived.diff) { var dd = new Float32Array(Math.min(H.length, L.length)); for (var q = 0; q < dd.length; q++) dd[q] = H[q] - L[q]; st.derived.diff = dd; } T.push({ name: 'V_diff', unit: 'V', data: st.derived.diff, lane: 1, color: '#0f7b3f', thresholds: [0.5, 0.9] }); } return T; }
    if (st.derived.v) T.push({ name: 'Voltage across', unit: 'V', data: st.derived.v, ch: 'v', lane: T.length, color: COLORS[0] });
    if (roles.i) T.push({ name: 'Current (' + roles.i + ')', unit: 'A', data: get(roles.i), ch: 'i', lane: T.length, color: COLORS[1] });
    if (roles.contact) T.push({ name: 'Contact voltage (' + roles.contact + ')', unit: 'V', data: get(roles.contact), lane: T.length, color: COLORS[2] });
    if (roles.ctrl) T.push({ name: 'Control (' + roles.ctrl + ')', unit: 'V', data: get(roles.ctrl), lane: T.length, color: COLORS[3] });
    return T;
  }
  function sizeCanvas(cv) { var dpr = root.devicePixelRatio || 1, w = cv.clientWidth || 800, h = +cv.getAttribute('height'); cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + 'px'; var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g: g, w: w, h: h }; }
  function plot(cv, traces, a, b, opts) {
    opts = opts || {}; var S = sizeCanvas(cv), g = S.g, W = S.w, Hh = S.h, dt = st.cap.dt, L = 64, R = 10, top = 16, nl = 0;
    traces.forEach(function (t) { nl = Math.max(nl, (t.lane || 0) + 1); });
    var lh = (Hh - top - 18) / Math.max(1, nl), X = function (k) { return L + (k - a) / Math.max(1, b - a) * (W - L - R); };
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, Hh); g.font = '11px system-ui, sans-serif';
    var ranges = [];
    traces.forEach(function (t) { var ln = t.lane || 0, d = t.data, lo = Infinity, hi = -Infinity, step = Math.max(1, Math.floor((b - a) / 4000)); for (var k = a; k < b; k += step) { var y = d[k]; if (y < lo) lo = y; if (y > hi) hi = y; } if (t.thresholds) t.thresholds.forEach(function (x) { lo = Math.min(lo, x); hi = Math.max(hi, x); }); var rr = ranges[ln] || [Infinity, -Infinity]; ranges[ln] = [Math.min(rr[0], lo), Math.max(rr[1], hi)]; });
    ranges = ranges.map(function (rr) { var p = (rr[1] - rr[0]) * 0.08 || 1; return [rr[0] - p, rr[1] + p]; });
    var Y = function (ln, y) { var rr = ranges[ln]; return top + ln * lh + (1 - (y - rr[0]) / (rr[1] - rr[0])) * (lh - 6) + 3; };
    (opts.shade || []).forEach(function (s, si) { var x0 = X(s.t0 / dt), x1 = X(s.t1 / dt); if (x1 < L || x0 > W) return; g.fillStyle = s.color || 'rgba(0,0,0,.06)'; g.fillRect(Math.max(L, x0), top, Math.min(W - R, x1) - Math.max(L, x0), Hh - top - 18); g.fillStyle = '#5d6b78'; g.fillText(s.text || '', Math.max(L, x0) + 2, Hh - 22 - (si % 2) * 12); });
    for (var ln = 0; ln < nl; ln++) { g.strokeStyle = '#d6dde4'; g.strokeRect(L, top + ln * lh, W - L - R, lh - 2); var rr = ranges[ln]; if (!rr) continue; g.fillStyle = '#5d6b78'; var lu = (traces.filter(function (t) { return (t.lane || 0) === ln; })[0] || {}).unit || ''; g.fillText(fmt(rr[1], lu), 2, top + ln * lh + 12); g.fillText(fmt(rr[0], lu), 2, top + (ln + 1) * lh - 6); if (rr[0] < 0 && rr[1] > 0) { g.strokeStyle = '#eef1f4'; g.beginPath(); g.moveTo(L, Y(ln, 0)); g.lineTo(W - R, Y(ln, 0)); g.stroke(); } }
    traces.forEach(function (t, j) {
      var ln = t.lane || 0, d = t.data, px = W - L - R, per = (b - a) / px; g.strokeStyle = t.color || COLORS[j % 6]; g.globalAlpha = t.alpha || 1; g.lineWidth = 1.2; g.beginPath();
      if (per <= 1.5) { for (var k = a; k < b; k++) { var x = X(k), y = Y(ln, d[k]); k === a ? g.moveTo(x, y) : g.lineTo(x, y); } }
      else for (var p = 0; p < px; p++) { var k0 = Math.floor(a + p * per), k1 = Math.min(b, Math.floor(a + (p + 1) * per)), lo = Infinity, hi = -Infinity; for (var q = k0; q < k1; q++) { if (d[q] < lo) lo = d[q]; if (d[q] > hi) hi = d[q]; } g.moveTo(L + p + 0.5, Y(ln, lo)); g.lineTo(L + p + 0.5, Y(ln, hi) - 0.5); }
      g.stroke(); g.globalAlpha = 1;
      if (t.thresholds) { g.setLineDash([3, 3]); g.strokeStyle = '#a15c00'; t.thresholds.forEach(function (th) { g.beginPath(); g.moveTo(L, Y(ln, th)); g.lineTo(W - R, Y(ln, th)); g.stroke(); }); g.setLineDash([]); }
      if (!t.alpha) { g.fillStyle = t.color || COLORS[j % 6]; g.fillText(t.name + (t.unit ? ' [' + t.unit + ']' : ''), L + 4 + (j % 3) * 0, top + ln * lh + 12 + (traces.filter(function (u, i2) { return (u.lane || 0) === ln && i2 < j && !u.alpha; }).length) * 12); }
    });
    (opts.fits || []).forEach(function (f) { var tr = traces.filter(function (t) { return t.ch === f.ch; })[0]; if (!tr) return; var ln = tr.lane || 0; g.strokeStyle = '#111'; g.setLineDash([5, 3]); g.lineWidth = 1.4; g.beginPath(); f.t.forEach(function (tt, k) { var x = X(tt / dt), y = Y(ln, f.y[k]); k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); g.setLineDash([]); g.fillStyle = '#111'; var nf = f.t.length, mi = Math.floor(nf / 2), xl = nf === 2 ? (X(f.t[0] / dt) + X(f.t[1] / dt)) / 2 : X(f.t[mi] / dt), yl = nf === 2 ? (f.y[0] + f.y[1]) / 2 : f.y[mi]; g.fillText(f.label, xl + 3, Y(ln, yl) - 4); });
    var labY = 0;
    (opts.ann || []).forEach(function (an) { var x = X(an.t / dt); if (x < L || x > W - R) return; g.strokeStyle = an.kind === 'edge' ? '#17202a' : an.kind === 'warn' ? '#b42318' : '#6b3fa0'; g.setLineDash(an.kind === 'edge' ? [] : [4, 3]); g.beginPath(); g.moveTo(x, top); g.lineTo(x, Hh - 18); g.stroke(); g.setLineDash([]); g.fillStyle = g.strokeStyle; var tw = g.measureText(an.text).width, lx = x + 3 + tw > W - R ? x - 3 - tw : x + 3; g.fillText(an.text, lx, top + 6 + (labY++ % 3) * 11); });
    g.fillStyle = '#5d6b78'; g.fillText(fmt(a * dt, 's'), L, Hh - 4); var tx = fmt(b * dt, 's'); g.fillText(tx, W - R - g.measureText(tx).width, Hh - 4);
    if (opts.cursor != null) { var xc = X(opts.cursor / dt); g.strokeStyle = '#2f8fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(xc, top); g.lineTo(xc, Hh - 18); g.stroke(); g.lineWidth = 1; }
    return { X: X, a: a, b: b, L: L, W: W, R: R };
  }
  function drawOverview() {
    var T = tracesFor(), main = T.filter(function (t) { return t.ch === 'i'; })[0] || T[T.length - 1]; if (!main) return;
    var N = main.data.length, cv = $('e_overview'), ev = st.res.events[st.ev];
    st.ovMap = plot(cv, [{ name: main.name, unit: main.unit, data: main.data, lane: 0, color: '#5d6b78' }], 0, N, { shade: st.res.events.map(function (e, k) { return { t0: e.t0, t1: Math.max(e.t1, e.t0 + N * st.cap.dt / 400), text: k === st.ev ? '▲' : '', color: k === st.ev ? 'rgba(47,143,255,.35)' : 'rgba(11,92,173,.12)' }; }) });
  }
  function renderDetail() {
    var r = st.res, e = r.events[st.ev]; if (!e) return;
    $('e_detTitle').textContent = e.label + ' (' + (st.ev + 1) + ' of ' + r.events.length + ')'; $('e_detInfo').textContent = fmt(e.t0, 's') + ' → ' + fmt(e.t1, 's') + (e.edgeSrc ? ' · edges from ' + e.edgeSrc : '');
    var a = Math.max(0, e.view[0]), b = Math.min(st.cap.n || st.cap.channels[0].data.length, e.view[1]);
    plot($('e_plot'), tracesFor(), a, Math.max(a + 10, b), { ann: e.ann, shade: e.shade, fits: e.fits });
    $('e_detTab').innerHTML = '<tr><th>Measurement</th><th>Value</th><th>Conf.</th><th></th><th>Note</th></tr>' + e.meas.map(function (m) { return '<tr><td>' + esc(m.label) + '</td><td class="num"><b>' + mval(m) + '</b></td><td>' + tag(m.conf) + '</td><td><button type="button" class="e-q" data-help="' + esc(m.key) + '">?</button></td><td class="hint">' + esc(m.note || '') + '</td></tr>'; }).join('');
    $('e_detFlags').innerHTML = e.flags.length ? e.flags.map(function (f) { return '<li class="e-f-' + f.level + '">' + esc(f.text) + '</li>'; }).join('') : '<li class="e-f-ok">No flags on this event.</li>';
    Array.prototype.forEach.call($('e_evTab').querySelectorAll('tr[data-ev]'), function (tr) { tr.classList.toggle('sel', +tr.getAttribute('data-ev') === st.ev); });
    drawOverview();
  }
  function go(k) { var n = st.res.events.length; st.ev = (k + n) % n; renderDetail(); }

  /* ---------- extras: spectrum, eye, phasors, armature, tables ---------- */
  function renderExtras() {
    var x = st.res.extras || {}, html = '', r = st.res;
    if (st.anim) { cancelAnimationFrame(st.anim); st.anim = null; }
    if (x.armature) html += '<div class="e-x"><h3>Armature (commutator) <button type="button" id="e_play">▶ Play</button></h3><div class="grid2"><canvas id="e_arm" class="e-plot" height="220"></canvas><canvas id="e_armTrace" class="e-plot" height="220"></canvas></div><div class="hint">Each time a commutator segment passes the brush it makes one hump in the current. The lit segment is the hump under the blue cursor. A segment that stays small every turn is a worn/open segment or winding.</div></div>';
    if (x.segBalance) html += '<div class="e-x"><h3>Segment balance</h3><canvas id="e_seg" class="e-plot" height="150"></canvas></div>';
    if (x.phasors) html += '<div class="e-x"><h3>Phasors (fundamental)</h3><div class="grid2"><canvas id="e_ph" class="e-plot" height="240"></canvas><div class="hint">Arrows show each phase current’s size and angle. Healthy: three equal arrows 120° apart. ' + (x.computedC ? 'Phase C is computed as −(A+B) from two clamps.' : '') + '<br><br><b>Suggested first use:</b> a 12 V brushless fan or pump (same math, safe voltage).</div></div></div>';
    if (x.eye) html += '<div class="e-x"><h3>Eye diagram (receiver-synced, ' + x.eye.bits + ' bits)</h3><canvas id="e_eye" class="e-plot" height="260"></canvas><div class="hint">Bits are aligned like a real receiver (hard sync on SOF, resync on every recessive→dominant edge) [CAN.md §1.6]. Dashed lines: 0.5 V and 0.9 V receiver thresholds; blue line: sample point.</div></div>';
    if (x.nodes) html += '<div class="e-x"><h3>Nodes (per-ID fingerprint, M12)</h3><table class="e-tab"><tr><th>ID</th><th>Frames</th><th>Dominant V_diff</th><th>vs other nodes</th><th>Common mode</th><th>Rise time</th><th></th></tr>' + x.nodes.map(function (n) { return '<tr' + (n.weak ? ' class="e-badrow"' : '') + '><td>' + esc(n.name) + '</td><td class="num">' + n.frames + '</td><td class="num">' + n.dom.toFixed(2) + ' V</td><td class="num">' + (n.vsPeers != null ? (n.vsPeers > 0 ? '+' : '') + n.vsPeers.toFixed(0) + '%' : '') + '</td><td class="num">' + n.cm.toFixed(2) + ' V</td><td class="num">' + fmt(n.rise, 's') + '</td><td>' + (n.weak ? '⚠ weak' : '') + '</td></tr>'; }).join('') + '</table><div class="banner info" style="margin-top:8px">ℹ ' + esc(x.ohmHint) + '</div></div>';
    if (x.injCompare) html += '<div class="e-x"><h3>Injector comparison</h3><table class="e-tab"><tr><th>Injector</th><th>Opening time (median)</th><th>vs others</th></tr>' + x.injCompare.map(function (c) { return '<tr' + (Math.abs(c.diffPct) > 15 ? ' class="e-badrow"' : '') + '><td>' + c.injector + '</td><td class="num">' + fmt(c.openTime, 's') + '</td><td class="num">' + (c.diffPct > 0 ? '+' : '') + c.diffPct.toFixed(0) + '%</td></tr>'; }).join('') + '</table></div>';
    if (x.spectrum) html += '<div class="e-x"><h3>Spectrum (automatic FFT) — ' + esc(x.spectrum.title || '') + '</h3><canvas id="e_spec" class="e-plot" height="200"></canvas></div>';
    $('e_extras').innerHTML = html; $('e_xCard').classList.toggle('hide', !html);
    if (x.spectrum) drawSpectrum($('e_spec'), x.spectrum);
    if (x.eye) drawEye($('e_eye'), x.eye);
    if (x.phasors) drawPhasors($('e_ph'), x.phasors);
    if (x.segBalance) drawSeg($('e_seg'), x.segBalance);
    if (x.armature) { st.armK = Math.min(x.armature.humps.length - 1, (x.armature.segments || 8) * 2 + 3); drawArm(); $('e_play').onclick = playArm; }
  }
  function drawSpectrum(cv, sp) {
    var S = sizeCanvas(cv), g = S.g, W = S.w, H = S.h, L = 50, R = 10, T = 10, B = 22, f = sp.f, db = sp.db, fmin = Math.max(f[1], 1), fmax = f[f.length - 1];
    var lo = Infinity, hi = -Infinity; for (var k = 1; k < db.length; k++) { if (db[k] > hi) hi = db[k]; } lo = hi - 90;
    var X = function (x) { return L + Math.log(x / fmin) / Math.log(fmax / fmin) * (W - L - R); }, Y = function (y) { return T + (1 - (Math.max(lo, y) - lo) / (hi - lo)) * (H - T - B); };
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.strokeStyle = '#d6dde4'; g.strokeRect(L, T, W - L - R, H - T - B); g.font = '11px system-ui'; g.fillStyle = '#5d6b78';
    for (var d = Math.pow(10, Math.ceil(Math.log10(fmin))); d < fmax; d *= 10) { g.fillText(fmt(d, 'Hz'), X(d) - 10, H - 6); g.strokeStyle = '#eef1f4'; g.beginPath(); g.moveTo(X(d), T); g.lineTo(X(d), H - B); g.stroke(); }
    g.fillText(hi.toFixed(0) + ' dB', 2, T + 10); g.fillText(lo.toFixed(0) + ' dB', 2, H - B);
    g.strokeStyle = '#0b5cad'; g.beginPath(); var step = Math.max(1, Math.floor(f.length / 3000)); for (k = 1; k < f.length; k += step) { var x = X(f[k]), y = Y(db[k]); k === 1 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke();
    (sp.peaks || []).slice(0, 4).forEach(function (p) { g.fillStyle = '#b42318'; g.beginPath(); g.arc(X(p.f), Y(p.db), 3, 0, 7); g.fill(); g.fillText(fmt(p.f, 'Hz'), X(p.f) + 4, Y(p.db) - 4); });
  }
  function drawEye(cv, e) {
    var S = sizeCanvas(cv), g = S.g, W = S.w, H = S.h, L = 44, R = 10, T = 8, B = 20, max = 0, k; for (k = 0; k < e.hist.length; k++) if (e.hist[k] > max) max = e.hist[k];
    g.fillStyle = '#0d1520'; g.fillRect(L, T, W - L - R, H - T - B); var cw = (W - L - R) / e.PB, ch = (H - T - B) / e.VB;
    for (var vb = 0; vb < e.VB; vb++) for (var p = 0; p < e.PB; p++) { var c = e.hist[vb * e.PB + p]; if (!c) continue; var a = Math.min(1, 0.15 + Math.log(1 + c) / Math.log(1 + max)); g.fillStyle = 'rgba(80,220,140,' + a.toFixed(3) + ')'; g.fillRect(L + p * cw, T + (e.VB - 1 - vb) * ch, cw + 0.5, ch + 0.5); }
    var Y = function (v) { return T + (1 - (v - e.vmin) / (e.vmax - e.vmin)) * (H - T - B); }, X = function (ph) { return L + (ph + 0.25) / 1.5 * (W - L - R); };
    g.setLineDash([4, 3]); g.strokeStyle = '#f0b000';[0.5, 0.9].forEach(function (v) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke(); }); g.setLineDash([]);
    g.strokeStyle = '#2f8fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(e.sp), T); g.lineTo(X(e.sp), H - B); g.stroke(); g.lineWidth = 1;
    g.fillStyle = '#5d6b78'; g.font = '11px system-ui'; g.fillText(e.vmax.toFixed(1) + ' V', 2, T + 10); g.fillText(e.vmin.toFixed(1) + ' V', 2, H - B); g.fillText('0 UI', X(0) - 8, H - 5); g.fillText('1 UI', X(1) - 8, H - 5); g.fillText('sample point ' + Math.round(e.sp * 100) + '%', X(e.sp) + 4, T + 12);
  }
  function drawPhasors(cv, P) {
    var S = sizeCanvas(cv), g = S.g, W = S.w, H = S.h, cx = Math.min(W, 320) / 2, cy = H / 2, rad = Math.min(cx, cy) - 26, mx = Math.max.apply(null, P.map(function (p) { return p.A; }));
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.strokeStyle = '#d6dde4'; g.beginPath(); g.arc(cx, cy, rad, 0, 7); g.stroke();
    P.forEach(function (p, k) { var a = p.phi * Math.PI / 180, l = rad * p.A / mx, x = cx + l * Math.cos(a), y = cy - l * Math.sin(a); g.strokeStyle = g.fillStyle = COLORS[k]; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.font = 'bold 12px system-ui'; g.fillText(p.name + ' ' + fmt(p.A / Math.SQRT2, 'A'), x + 6 * Math.cos(a) - 10, y - 8 * Math.sin(a) + 4); });
    g.lineWidth = 1;
  }
  function drawSeg(cv, sb) {
    var S = sizeCanvas(cv), g = S.g, W = S.w, H = S.h, n = sb.rel.length, bw = Math.min(50, (W - 60) / n), mx = Math.max(1.3, Math.max.apply(null, sb.rel));
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.font = '11px system-ui';
    sb.rel.forEach(function (v, k) { var h = v / mx * (H - 34), x = 40 + k * bw; g.fillStyle = v < 0.75 ? '#b42318' : v > 1.3 ? '#a15c00' : '#0b5cad'; g.fillRect(x + 4, H - 18 - h, bw - 8, h); g.fillStyle = '#17202a'; g.fillText(String(k + 1), x + bw / 2 - 3, H - 5); g.fillText(Math.round(v * 100) + '%', x + bw / 2 - 12, H - 22 - h); });
    var y1 = H - 18 - 1 / mx * (H - 34); g.setLineDash([4, 3]); g.strokeStyle = '#5d6b78'; g.beginPath(); g.moveTo(36, y1); g.lineTo(40 + n * bw, y1); g.stroke(); g.setLineDash([]); g.fillStyle = '#5d6b78'; g.fillText('avg', 4, y1 + 4);
  }
  function drawArm() {
    var A = st.res.extras.armature, h = A.humps[st.armK]; if (!h) return; var nSeg = A.segments, seg = h.seg != null ? h.seg : st.armK % nSeg;
    var S = sizeCanvas($('e_arm')), g = S.g, W = S.w, H = S.h, cx = W / 2, cy = H / 2, r0 = Math.min(cx, cy) - 30, rot = -2 * Math.PI * (st.armK % nSeg) / nSeg;
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    for (var k = 0; k < nSeg; k++) { var a0 = rot + 2 * Math.PI * k / nSeg + 0.04, a1 = rot + 2 * Math.PI * (k + 1) / nSeg - 0.04, rel = A.rel ? A.rel[k] : 1; g.fillStyle = k === seg ? '#2f8fff' : (rel < 0.75 ? '#f3c7c3' : '#c9a227'); g.beginPath(); g.arc(cx, cy, r0, a0, a1); g.arc(cx, cy, r0 * 0.55, a1, a0, true); g.closePath(); g.fill(); g.fillStyle = '#17202a'; g.font = '11px system-ui'; var am = (a0 + a1) / 2; g.fillText(String(k + 1), cx + r0 * 0.78 * Math.cos(am) - 3, cy + r0 * 0.78 * Math.sin(am) + 4); }
    g.fillStyle = '#333'; g.fillRect(cx - 10, cy - r0 - 22, 20, 18); g.fillText('brush', cx + 14, cy - r0 - 10); g.fillStyle = '#5d6b78'; g.fillText('segment ' + (seg + 1) + ' of ' + nSeg + ' at the brush', 6, H - 6);
    // trace strip: ±1.5 revolutions around the current hump, lit hump highlighted
    var dt = st.cap.dt, i0 = Math.max(0, st.armK - Math.round(nSeg * 1.5)), i1 = Math.min(A.humps.length - 1, st.armK + Math.round(nSeg * 1.5)), a = Math.round(A.humps[i0].t / dt), b = Math.round(A.humps[i1].t / dt);
    var T = tracesFor().filter(function (t) { return t.ch === 'i'; }); if (!T.length) return;
    var ann = []; for (var q = i0; q <= i1; q++) ann.push({ t: A.humps[q].t, text: q === st.armK ? 'seg ' + (seg + 1) : '', kind: q === st.armK ? 'edge' : 'mark' });
    plot($('e_armTrace'), [{ name: 'Current ripple', unit: 'A', data: T[0].data, ch: 'i', lane: 0, color: COLORS[1] }], a, b, { cursor: h.t / dt, ann: ann.filter(function (z) { return z.text; }) });
  }
  function playArm() { var A = st.res.extras.armature, last = 0; if (st.anim) { cancelAnimationFrame(st.anim); st.anim = null; return; } (function step(ts) { if (ts - last > 160) { last = ts; st.armK = (st.armK + 1) % A.humps.length; drawArm(); } st.anim = requestAnimationFrame(step); })(0); }

  /* ---------- help popup ---------- */
  function help(key, el) { var h = key === 'setup' ? ['Setup', SETUP_HELP] : key === 'kg' ? ['Known good', KG_HELP] : (E.HELP[key] || [key, 'No description yet.']); $('e_helpT').textContent = h[0]; $('e_helpB').textContent = h[1]; var p = $('e_help'); p.classList.remove('hide'); var rc = el.getBoundingClientRect(); p.style.left = Math.max(8, Math.min(window.innerWidth - 340, rc.left - 150)) + 'px'; p.style.top = (rc.bottom + window.scrollY + 6) + 'px'; }

  /* ---------- files ---------- */
  function setCapture(cap) {
    st.cap = cap; st.res = null; var g = E.guessRoles(cap, st.mode); $('e_fileInfo').textContent = (cap.fileName || '') + ' · ' + cap.channels.length + ' ch · ' + fmt(1 / cap.dt, 'S/s');
    var last = null; try { last = JSON.parse(localStorage.getItem('dta.elec.last') || 'null'); } catch (e) { }
    buildRoles(g); buildFields(last && last.mode === st.mode ? last : {});
  }
  async function readFile(f) { var rd = st.opts.readFile || (root.ICP && root.ICP.readCaptureFile); if (!rd) throw new Error('No capture reader loaded'); return await rd(f, { mode: 'full' }); }
  function download(name, text, type) { var b = new Blob([text], { type: type || 'text/plain' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  function loadDemo(mode, opts) {
    var S = root.ELEC_SYNTH; if (!S) return; st.mode = mode || st.mode; var gen = S[st.mode] || S.inductor, g = gen(opts || {}); st.cap = g.cap; st.demoTruth = g.truth;
    $('e_fileInfo').textContent = g.cap.fileName; apply(g.setup); $('e_mode').value = st.mode; run();
  }

  function init(opts) {
    st.opts = opts || {}; buildModes(); buildRoles({}); buildFields({}); loadKG();
    $('e_mode').addEventListener('change', function () { st.mode = this.value; var g = st.cap ? E.guessRoles(st.cap, st.mode) : {}; buildRoles(g); buildFields({}); loadKG(); if (st.res) { st.res = null; $('e_work').classList.add('hide'); $('e_empty').classList.remove('hide'); } });
    $('e_probe').addEventListener('change', function () { var s = collect(); buildRoles(s.roles); });
    $('e_run').addEventListener('click', run); $('e_saveSetup').addEventListener('click', saveSetup); $('e_loadSetup').addEventListener('click', loadSetup);
    $('e_vehicle').addEventListener('change', loadKG); $('e_component').addEventListener('change', loadKG);
    $('e_demo').addEventListener('click', function () { loadDemo(st.mode); });
    $('e_file').addEventListener('change', async function () { var f = this.files[0]; if (!f) return; try { showErr(''); setCapture(await readFile(f)); } catch (e) { showErr('Could not read ' + f.name + ': ' + e.message); } });
    $('e_kgSave').addEventListener('click', function () { if (st.res && !st.res.error) saveKG(st.res); });
    $('e_kgClear').addEventListener('click', function () { var s = collect(); try { localStorage.removeItem(E.kgKey(s.vehicle, s.component, s.mode)); } catch (e) { } loadKG(); if (st.res) render(); });
    $('e_kgFile').addEventListener('change', async function () { var f = this.files[0]; if (!f) return; try { var c = await readFile(f), r = E.analyze(c, collect()); if (r.error) throw new Error(r.error); saveKG(r); } catch (e) { showErr('Known-good capture: ' + e.message); } });
    $('e_csv').addEventListener('click', function () { if (st.res && !st.res.error) download('electronics-' + st.res.mode + '.csv', E.toCSV(st.res), 'text/csv'); });
    $('e_json').addEventListener('click', function () { if (!st.res || st.res.error) return; var o = { kind: 'dta-electronics-result', version: 1, setup: st.setup, summary: st.res.summary, rollup: st.res.rollup, flags: st.res.flags, warnings: st.res.warnings, events: st.res.events.map(function (e) { return { label: e.label, t0: e.t0, t1: e.t1, meas: e.meas, flags: e.flags }; }), fileName: st.res.fileName, synthetic: st.res.synthetic }; download('electronics-' + st.res.mode + '.json', JSON.stringify(o, null, 1), 'application/json'); });
    $('e_prev').addEventListener('click', function () { go(st.ev - 1); }); $('e_next').addEventListener('click', function () { go(st.ev + 1); });
    $('e_evTab').addEventListener('click', function (ev) { var tr = ev.target.closest('tr[data-ev]'); if (tr) go(+tr.getAttribute('data-ev')); });
    $('e_overview').addEventListener('click', function (ev) { if (!st.res || !st.ovMap) return; var rc = this.getBoundingClientRect(), m = st.ovMap, k = m.a + (ev.clientX - rc.left - m.L) / (m.W - m.L - m.R) * (m.b - m.a), t = k * st.cap.dt, best = 0, bd = Infinity; st.res.events.forEach(function (e, j) { var d = t < e.t0 ? e.t0 - t : t > e.t1 ? t - e.t1 : 0; if (d < bd) { bd = d; best = j; } }); go(best); });
    document.addEventListener('click', function (ev) { var q = ev.target.closest && ev.target.closest('.e-q'); if (q) { help(q.getAttribute('data-help'), q); ev.stopPropagation(); return; } if (!ev.target.closest('#e_help')) $('e_help').classList.add('hide'); });
    $('e_helpX').addEventListener('click', function () { $('e_help').classList.add('hide'); });
    window.addEventListener('keydown', function (ev) { if (!st.res || !$('tabElec').offsetParent || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return; if (ev.key === 'ArrowRight') go(st.ev + 1); if (ev.key === 'ArrowLeft') go(st.ev - 1); });
    window.addEventListener('resize', function () { if (st.res) render(); });
  }
  root.ElecUI = { init: init, setCapture: setCapture, run: run, loadDemo: loadDemo, go: go, state: st, help: help, collect: collect, apply: apply };
})(typeof window !== 'undefined' ? window : globalThis);

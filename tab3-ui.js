  /* ======================= TAB 3: 8-CHANNEL SCOPE & MATH WORKSTATION ======================= */
  var WS = window.WS;
  var PAL = ['#1f4e9c', '#c0392b', '#2a8c3a', '#7a3db8', '#d0621b', '#0891b2', '#be185d', '#6b7280', '#0f766e', '#9a3412', '#4338ca', '#65a30d'];
  var W = { caps: [], traces: [], maths: [], order: [], view: 'stacked', xmode: 'time', norm: 'indep', map: null, mapKey: '', lock: 'none', cycle: 0, plots: [], focus: null, mseq: 1, cache: {} };
  window.__W = W;
  function ref() { return W.caps[0]; }
  function refGrid() { var c = ref(); return { t0: c.tStart, dt: c.dt, n: c.n }; }
  function all() { return W.traces.concat(W.maths); }
  function byId(id) { return all().find(function (x) { return x.id === id; }); }
  function ffix(v, d) { return isFinite(v) ? (+v).toFixed(d === undefined ? 2 : d) : '–'; }
  function wbusy(on) { $('k_busy').textContent = on ? 'Working…' : 'Analyzing capture…'; $('k_busy').style.display = on ? 'flex' : 'none'; }

  /* ---------- sources ---------- */
  $('w_drop').onclick = function () { $('w_fileIn').click(); };
  $('w_btnOpen').onclick = function () { $('w_fileIn').click(); };
  $('w_fileIn').onchange = function () { W.loadFiles(Array.from(this.files)); this.value = ''; };
  $('w_fromT1').onclick = function () { var e = cur(); if (!e) return wBanner('In-Cylinder Pressure has no capture loaded.', 'err'); W.addCap(e.cap, 'In-Cylinder Pressure · ' + e.name); if (W.caps.length) W.caps[W.caps.length - 1].file = e.file; };
  $('w_fromT2').onclick = function () { if (!K.cap) return wBanner('CKP CMP Firing has no capture loaded.', 'err'); W.addCap(K.cap, 'CKP CMP Firing · ' + K.cap.fileName); var ke = K.files[K.activeIdx]; if (W.caps.length && ke) W.caps[W.caps.length - 1].file = ke.file; };
  function wBanner(msg, cls) { $('w_banners').innerHTML = msg ? banner(msg, cls) : ''; }
  W.loadFiles = async function (files) {
    wbusy(true); await tick();
    for (var i = 0; i < files.length; i++) { try { var cap = await readCapture(files[i]); W.addCap(cap, files[i].name, true); if (W.caps.length && W.caps[W.caps.length - 1].cap === cap) W.caps[W.caps.length - 1].file = files[i]; } catch (err) { console.warn(err); wBanner('<b>' + esc(files[i].name) + '</b>: ' + esc(err.message || err), 'err'); } }
    wbusy(false); W.rebuild();
  };
  W.addCap = function (cap, name, noRender) {
    if (W.caps.some(function (c) { return c.cap === cap; })) { wBanner(esc(name) + ' is already loaded.', 'info'); return; }
    W.solo = -1; var ci = W.caps.length, sfx = ci ? '_' + (ci + 1) : '';
    W.caps.push({ cap: cap, name: name, n: cap.n, dt: cap.dt, tStart: cap.tStart });
    cap.channels.slice(0, 8).forEach(function (ch) {
      var key = String(ch.key || ch.name).replace(/[^A-Za-z0-9_]/g, '').slice(0, 12) || 'C', id = key + sfx;
      W.traces.push({ id: id, label: ch.name + (ci ? ' · ' + name : ''), cap: ci, raw: ch.data, dt: cap.dt, t0: cap.tStart, unit: ch.unit || '', color: PAL[W.traces.length % PAL.length], on: true, hp: { on: false, f: 10 }, lp: { on: false, f: Math.min(5000, 0.2 / cap.dt) }, phase: 0, off: 0, scl: 1 });
      W.order.push(id);
    });
    if (cap.channels.length > 8) wBanner('Only the first 8 channels (A–H) are used.', 'info');
    if (!W.focus) W.focus = W.order[0];
    (cap.meta.notices || []).forEach(function (m) { wBanner('<b>File note:</b> ' + esc(m) + ' Read cleanly.', 'info'); });
    if (W.maths.length) W.recomputeMaths(true); // new reference/overlay → re-evaluate math channels on the reference grid
    if (!noRender) W.rebuild();
  };
  W.removeCap = function (ci) {
    W.caps.splice(ci, 1); var keep = W.traces.filter(function (t) { return t.cap !== ci; }); keep.forEach(function (t) { if (t.cap > ci) t.cap--; });
    W.traces = keep; W.order = W.order.filter(function (id) { return !!byId(id) || id === 'kin' || id === 'valve'; }); W.map = null; W.lock = 'none'; $('w_lock').value = 'none'; $('w_lockInfo').textContent = ''; W.cache = {};
    if (!W.caps.length) { W.maths = []; W.order = []; W.focus = null; W.lastFft = null; $('w_banners').innerHTML = ''; ['w_pOut', 'w_rOut', 'w_fftKv'].forEach(function (id) { $(id).innerHTML = ''; }); W.lastPoly = null; W.fftPlot.set({ series: [], markers: [] }); } // fresh session
    else { if (!byId(W.focus)) W.focus = W.traces[0] && W.traces[0].id; if (W.maths.length) W.recomputeMaths(true); }
    W.renderMathList(); W.rebuild();
  };
  /* v2.3 shared selector: click a capture to show only that capture's channels, or "Show all overlaid" for the original overlay view */
  W.solo = -1;
  W.setSolo = function (i) { W.solo = i; W.traces.forEach(function (t) { t.on = i < 0 || t.cap === i; }); W.rebuild(); };
  CapBar.register(3, { noun: 'capture',
    items: function () { return W.caps.map(function (c, i) { return { ref: c, name: c.name, sub: i ? 'overlay ' + (i + 1) : 'reference timebase' }; }); },
    active: function () { return W.solo; }, add: function () { $('w_fileIn').click(); },
    select: function (i) { W.setSolo(i); },
    remove: function (i) { if (W.solo === i) W.solo = -1; else if (W.solo > i) W.solo--; W.removeCap(i); },
    all: { label: 'Show all overlaid', title: 'Plot every loaded capture together on the first capture’s time base', on: function () { return W.solo < 0; }, set: function () { W.setSolo(-1); } } });
  $('w_caps').addEventListener('click', function (ev) { var x = ev.target.getAttribute('data-x'); if (x !== null) W.removeCap(+x); });

  /* ---------- processed data (filters cached) ---------- */
  function fkey(t) { return (t.hp.on ? 'h' + t.hp.f : '') + (t.lp.on ? 'l' + t.lp.f : ''); }
  function proc(t) {
    if (t.isMath) { var km = fkey(t); if (!km || !t.data) return t.data; if (t._k === km && t._src === t.data && t._d) return t._d; t._d = WS.applyFilters(t.data, 1 / t.dt, t.hp, t.lp); t._k = km; t._src = t.data; t._pyr = null; return t._d; }
    var k = fkey(t); if (t._k === k && t._d) return t._d;
    t._d = k ? WS.applyFilters(t.raw, 1 / t.dt, t.hp, t.lp) : t.raw; t._k = k; t._pyr = null; return t._d;
  }
  function pyr(t) { var d = proc(t); if (!t._pyr || t._pyrD !== d) { t._pyr = new WS.Pyramid(d); t._pyrD = d; } return t._pyr; }
  function onRef(t) { // data resampled onto the reference grid (for math)
    var d = proc(t), g = refGrid(); if (t.isMath || (t.cap === 0)) return d.length === g.n ? d : padTo(d, g.n);
    var k = 'rs' + fkey(t); if (t._rsK === k && t._rs) return t._rs; t._rs = WS.resample(d, { t0: t.t0, dt: t.dt }, g); t._rsK = k; return t._rs;
  }
  function padTo(d, n) { var o = new Float32Array(n).fill(NaN); o.set(d.subarray(0, Math.min(n, d.length))); return o; }
  function extent(t) { var p = pyr(t), r = p.range(0, p.d.length); if (!isFinite(r[0])) r = [0, 1]; if (r[1] - r[0] < 1e-12) r = [r[0] - 1, r[1] + 1]; return r; }

  /* ---------- crank lock ---------- */
  function rpmNow() { if (W.map) { var cy = W.map.cycles[W.cycle], r = cy ? 120 / ((cy.s1 - cy.s0) * ref().dt) : WS.mapRpm(W.map, ref().dt); if (isFinite(r) && r > 0) return r; } /* current locked cycle */ return +$('w_rpm').value || 800; }
  W.thetaArr = function () { if (!W.map) return undefined; var k = W.mapKey; if (W.cache.thK === k) return W.cache.th; W.cache.th = WS.thetaArray(W.map, ref().n); W.cache.thK = k; return W.cache.th; };
  $('w_lockGo').onclick = function () { W.doLock(); };
  $('w_lock').onchange = function () { W.lockChOptions(); if (this.value === 'none') { W.map = null; W.mapKey = ''; $('w_lockInfo').textContent = ''; W.render(); } };
  W.lockChOptions = function () {
    var v = $('w_lock').value, opts = W.traces.filter(function (t) { return t.cap === 0; });
    $('w_lockCh').innerHTML = opts.map(function (t) { return '<option value="' + t.id + '">' + esc(t.id) + '</option>'; }).join('');
    $('w_lockCh').classList.toggle('hide', v !== 'peak' && v !== 'ckp');
    if (v === 'ckp' && W.ckpGuess) $('w_lockCh').value = W.ckpGuess;
  };
  W.doLock = async function () {
    var v = $('w_lock').value, c = ref(); if (!c) return; wbusy(true); await tick();
    try {
      if (v === 'manual') { var rpm = +$('w_rpm').value; if (!(rpm > 0)) throw new Error('Enter RPM'); W.map = WS.mapManual(rpm, c.dt, c.n, (+$('w_t0deg').value - c.tStart) / c.dt); }
      else if (v === 'peak') {
        var tr = byId($('w_lockCh').value), cap1 = { dt: c.dt, tStart: c.tStart, channels: [{ name: tr.id, data: onRef(tr) }] }, res = ICP.analyze(cap1, 0, {});
        if (res.peaks.length < 2) throw new Error('Need at least 2 compression peaks on ' + tr.id); W.map = WS.mapFromPeaks(res.peaks);
      } else if (v === 'ckp') {
        var res2 = null;
        if (K.res && !K.res.error && K.cap === c.cap) res2 = K.res;
        else { var roles = c.cap.channels.map(function () { return 'Unused'; }), ci = c.cap.channels.findIndex(function (ch, i) { return W.traces[i] && W.traces[i].id === $('w_lockCh').value; }); var g = guess(c.cap); roles = g.roles; if (ci >= 0 && roles[ci] !== 'CKP') { roles = roles.map(function (r) { return r === 'CKP' ? 'Unused' : r; }); roles[ci] = 'CKP'; } res2 = CKP.analyze(c.cap, roles, {}); if (res2.error) throw new Error(res2.error); }
        W.map = WS.mapFromCkp(res2); W.ckpRes = res2;
      } else { W.map = null; }
      W.mapKey = v + ':' + Date.now(); W.lock = v;
      if (v === 'peak') { $('w_tdc').value = 0; } // compression peak defines 0°/720° firing TDC
      else if (v === 'ckp' && res2 === K.res && $('k_tdc').value !== '' && isFinite(+$('k_tdc').value)) { $('w_tdc').value = +$('k_tdc').value; } // reuse Tab 2 TDC entry
      if (W.map) { if (!W.map.cycles.length) throw new Error('Lock found no complete 720° cycle'); W.cycle = Math.min(W.map.cycles.length - 1, Math.floor(W.map.cycles.length * 0.75)); $('w_lockInfo').textContent = W.map.label + ' · ' + W.map.cycles.length + ' cycles · median ' + ffix(WS.mapRpm(W.map, c.dt), 0) + ' RPM (Calculated)' + (v === 'peak' ? ' · firing TDC = compression peak (0°)' : ''); if (W.xmode === 'time') { W.xmode = 'deg'; $('w_xmode').value = 'deg'; } }
      W.recomputeMaths(); W.renderCyc(); W.cache.kinK = null; W.renderGeoKv(); W.render();
    } catch (err) { console.warn(err); $('w_lockInfo').innerHTML = '<span class="flag">' + esc(err.message || err) + '</span>'; }
    wbusy(false);
  };
  W.renderCyc = function () { var cs = W.map ? W.map.cycles : []; $('w_cyc').innerHTML = cs.length ? cs.map(function (c, i) { return '<option value="' + i + '"' + (i === W.cycle ? ' selected' : '') + '>Cycle ' + (i + 1) + '/' + cs.length + ' · ' + ffix(ref().tStart + c.s0 * ref().dt, 3) + ' s</option>'; }).join('') : '<option>no lock</option>'; };
  $('w_cyc').onchange = function () { W.cycle = +this.value; W.render(); };
  $('w_cPrev').onclick = function () { if (W.cycle > 0) { W.cycle--; W.renderCyc(); W.render(); } };
  $('w_cNext').onclick = function () { if (W.map && W.cycle < W.map.cycles.length - 1) { W.cycle++; W.renderCyc(); W.render(); } };

  /* ---------- geometry & cam ---------- */
  function geo() { var k = $('w_gU').value === 'in' ? 25.4 : 1; return { bore: +$('w_gBore').value * k, stroke: +$('w_gStroke').value * k, rod: +$('w_gRod').value * k, cr: +$('w_gCr').value }; }
  function geoOk(g) { return g.bore > 0 && g.stroke > 0 && g.rod > g.stroke / 2 && g.cr > 1; }
  $('w_gU').onchange = function () { var k = this.value === 'in' ? 1 / 25.4 : 25.4, d = this.value === 'in' ? 3 : 1; ['w_gBore', 'w_gStroke', 'w_gRod'].forEach(function (id) { $(id).value = +(+$(id).value * k).toFixed(d); }); W.geoChanged(); };
  ['w_gBore', 'w_gStroke', 'w_gRod', 'w_gCr', 'w_tdc'].forEach(function (id) { $(id).oninput = function () { W.geoChanged(); }; });
  ['w_kinOn', 'w_kX', 'w_kV', 'w_kA', 'w_camOn', 'w_liftOn'].forEach(function (id) { $(id).onchange = function () { if (id === 'w_kinOn' || id === 'w_camOn') W.ensureSpecialLanes(); W.render(); }; });
  W.geoChanged = function () { W.cache.kinK = null; W.renderGeoKv(); W.recomputeMaths(true); W.render(); };
  W.renderGeoKv = function () {
    var g = geo(); if (!geoOk(g)) { $('w_geoKv').innerHTML = kv('Check inputs', 'rod > stroke/2, CR > 1'); return; }
    var pv = WS.peakVelocityAngle(g), rpm = rpmNow(), vmax = WS.piston(pv, g, rpm).v, Ap = Math.PI / 4 * g.bore * g.bore, Vd = Ap * g.stroke / 1000;
    $('w_geoKv').innerHTML = kv('Rod ratio L/r (r/L)', ffix(g.rod / (g.stroke / 2), 3) + ' (' + ffix(g.stroke / 2 / g.rod, 4) + ')') + kv('Peak piston velocity at', '<b>' + ffix(pv, 2) + '° ATDC</b> / ' + ffix(360 - pv, 2) + '°') + kv('Peak / mean piston speed @ ' + ffix(rpm, 0) + ' RPM', ffix(vmax, 2) + ' / ' + ffix(2 * g.stroke / 1000 * rpm / 60, 2) + ' m/s') + kv('Swept / clearance volume', ffix(Vd, 1) + ' / ' + ffix(Vd / (g.cr - 1), 1) + ' cm³');
  };
  function camSpec() { return { ivo: +$('w_ivo').value, ivc: +$('w_ivc').value, evo: +$('w_evo').value, evc: +$('w_evc').value, liftI: +$('w_liftI').value, liftE: +$('w_liftE').value }; }
  W.camSync = function (src) {
    var s = camSpec();
    if (src === 'w_idur') s.ivc = +$('w_idur').value - 180 - s.ivo;
    if (src === 'w_edur') s.evc = +$('w_edur').value - 180 - s.evo;
    if (src === 'w_icl') { var di = s.ivo + 180 + s.ivc, icl = +$('w_icl').value; s.ivo = di / 2 - icl; s.ivc = di - 180 - s.ivo; }
    if (src === 'w_ecl') { var de = s.evo + 180 + s.evc, ecl = +$('w_ecl').value; s.evc = de / 2 - ecl; s.evo = de - 180 - s.evc; }
    ['ivo', 'ivc', 'evo', 'evc'].forEach(function (k) { if ('w_' + k !== src) $('w_' + k).value = +s[k].toFixed(2); });
    var v = WS.valveEvents(s);
    if (src !== 'w_idur') $('w_idur').value = +v.intake.dur.toFixed(2); if (src !== 'w_edur') $('w_edur').value = +v.exhaust.dur.toFixed(2);
    if (src !== 'w_icl') $('w_icl').value = +v.icl.toFixed(2); if (src !== 'w_ecl') $('w_ecl').value = +v.ecl.toFixed(2);
    $('w_camKv').innerHTML = kv('Intake open → close', ffix(v.intake.open, 1) + '° → ' + ffix(v.intake.close, 1) + '° (' + ffix(v.intake.dur, 1) + '°)') + kv('Exhaust open → close', ffix(v.exhaust.open, 1) + '° → ' + ffix(v.exhaust.close, 1) + '° (' + ffix(v.exhaust.dur, 1) + '°)') + kv('Overlap', ffix(v.overlap.dur, 1) + '° (' + ffix(v.overlap.start, 1) + '–' + ffix(v.overlap.end, 1) + '°)') + kv('LSA / advance', ffix(v.lsa, 2) + '° / ' + ffix(v.advance, 2) + '°') + kv('Peak lift int. / exh.', ffix(v.intake.lift, 2) + ' mm @ ' + ffix(v.intake.peakAt, 1) + '° · ' + ffix(v.exhaust.lift, 2) + ' mm @ ' + ffix(v.exhaust.peakAt, 1) + '°');
    W.valve = v; return v;
  };
  ['w_ivo', 'w_ivc', 'w_evo', 'w_evc', 'w_idur', 'w_edur', 'w_icl', 'w_ecl', 'w_liftI', 'w_liftE'].forEach(function (id) { $(id).oninput = function () { W.camSync(id); W.render(); }; });
  W.ensureSpecialLanes = function () { ['kin', 'valve'].forEach(function (id) { if (W.order.indexOf(id) < 0) W.order.push(id); }); };

  /* ---------- math channels (unified builder: simple labelled row + Add term + r window + smoothing + Advanced formula builder) ---------- */
  W.mb = MB.create($('w_mb'), { what: 'Ch', ids: { preset: 'w_preset', name: 'w_mName', a: 'w_mA', op: 'w_mOp', b: 'w_mB', win: 'w_mWin', add: 'w_mAddS', adv: 'w_mAdv', expr: 'w_mExpr', addX: 'w_mAdd', err: 'w_mErr' }, exprPlaceholder: 'expression e.g. A - B',
    getVars: function () { return W.traces.map(function (t) { return { id: t.id, label: t.label }; }).concat(W.maths.map(function (m) { return { id: m.id, label: m.label }; })); },
    extraIds: ['t', 'theta', 'x_piston', 'v_piston', 'a_piston', 'V_cyl'],
    preview: function (x) { var g = refGrid(); return { y: WS.evaluate(WS.parse(x), { n: g.n, dt: g.dt, t0: g.t0, vars: vars() }), t0: g.t0, dt: g.dt }; },
    onSimple: function (sp) { if (!W.caps.length) return; W.addMath({ type: 'expr', expr: MB.exprOf(sp) }, sp.name || (sp.op === 'deriv' ? 'd' + sp.a : sp.op === 'integ' ? 'INT_' + sp.a : sp.a + '_' + sp.b)); } });
  var PRESETS = [['', '— preset —'], ['A - B', 'A − B (difference)'], ['A * B', 'A × B (product)'], ['sqrt(A^2 + B^2)', 'sqrt(A² + B²)'], ['rms(A, 10)', 'RMS (10 ms window)'], ['movavg(A, 1)', 'Moving average (1 ms)'], ['freq(A)', 'Frequency (Hz)'], ['rpm(A, 58)', 'RPM (rising edges per rev, 60-2 = 58)'], ['duty(A)', 'Duty cycle (%)'], ['pw(A)', 'Pulse width (ms)'], ['ddt(A, 0.2)', 'd/dt (0.2 ms smoothing)'], ['d2dt(A, 0.5)', '2nd derivative d²/dt²'], ['ddtheta(A, 2)', 'd/dθ (needs Degree Axis lock)'], ['integ(A)', '∫ y dt (cumulative)'], ['pdv(A)', '∫ P dV (needs lock + geometry)'], ['lag1(A, 5)', 'ODE: 1st-order lag τ = 5 ms'], ['ode2(A, 0.3, 100, 1)', 'ODE: 2nd-order ζ=0.3, fn=100 Hz, unity gain'], ['x_piston', 'Piston position x(θ) (mm)'], ['v_piston', 'Piston speed v(θ) (m/s)'], ['a_piston', 'Piston acceleration a(θ) (m/s²)']];
  $('w_preset').innerHTML = PRESETS.map(function (p) { return '<option value="' + esc(p[0]) + '">' + esc(p[1]) + '</option>'; }).join('');
  $('w_preset').onchange = function () { if (this.value) { var a = W.traces[0] ? W.traces[0].id : 'A', b = W.traces[1] ? W.traces[1].id : 'B'; $('w_mExpr').value = this.value.replace(/\bA\b/g, a).replace(/\bB\b/g, b); W.mb.openAdv(true); } };
  $('w_fnHelp').textContent = 'Operators + − * / ^ ( ). Variables: channel ids (A…H, A_2…), earlier math names, t, theta, x_piston, v_piston, a_piston, V_cyl, pi. Functions: ' + WS.FN_HELP;
  $('w_mAdd').onclick = function () { var e = $('w_mExpr').value.trim(); if (!e) return; W.addMath({ type: 'expr', expr: e }, $('w_mName').value.trim()); };
  $('w_odeType').onchange = function () { var v = this.value; $('w_odeP1').classList.toggle('hide', v !== 'lag1'); $('w_odeP2').classList.toggle('hide', v !== 'ode2'); $('w_odeP3').classList.toggle('hide', v !== 'custom'); };
  $('w_odeAdd').onclick = function () {
    var ty = $('w_odeType').value, u = $('w_odeU').value.trim() || '0';
    if (ty === 'lag1') W.addMath({ type: 'expr', expr: 'lag1(' + u + ', ' + (+$('w_odeTau').value) + ')' }, 'RC');
    else if (ty === 'ode2') W.addMath({ type: 'expr', expr: 'ode2(' + u + ', ' + (+$('w_odeZeta').value) + ', ' + (+$('w_odeFn').value) + ', ' + (+$('w_odeK').value) + ')' }, 'ODE2');
    else W.addMath({ type: 'odecustom', f: $('w_odeF').value, u: u, y0: +$('w_odeY0').value }, 'ODE');
  };
  function safeName(n) { n = String(n || '').replace(/[^A-Za-z0-9_]/g, ''); if (!n || /^\d/.test(n)) n = 'M' + W.mseq; while (byId(n)) n = n + '_'; return n; }
  W.addMath = function (def, name) {
    var m = { id: safeName(name), label: '', isMath: true, def: def, color: PAL[(W.traces.length + W.maths.length + 3) % PAL.length], on: true, phase: 0, off: 0, scl: 1, hp: { on: false, f: 10 }, lp: { on: false, f: Math.min(5000, 0.2 / ref().dt) }, dt: ref().dt, t0: ref().tStart, cap: 0, unit: '' };
    W.mseq++; m.label = m.id + ' = ' + W.defText(def);
    if (!W.computeMath(m)) { $('w_mErr').classList.remove('hide'); $('w_mErr').textContent = m.err; return null; }
    $('w_mErr').classList.add('hide'); W.maths.push(m); W.order.push(m.id); W.rebuild(); return m;
  };
  W.defText = function (d) { if (d.type === 'expr') return d.expr; if (d.type === 'odecustom') return 'RK4 dy/dt = ' + d.f + ' (u = ' + d.u + ')'; if (d.type === 'fit') return (d.out === 'res' ? 'residual ' : 'fit ') + d.y + ' ~ poly' + d.deg + '(' + d.x + ')'; if (d.type === 'polyt') return 'polytropic fit of ' + d.p + ' (n = ' + ffix(d.n, 3) + ')'; return '?'; };
  function vars(upto) {
    var v = {}; W.traces.forEach(function (t) { v[t.id] = function () { return onRef(t); }; });
    for (var i = 0; i < W.maths.length && W.maths[i] !== upto; i++) (function (m) { if (m.data) v[m.id] = m.data; })(W.maths[i]);
    var g = refGrid();
    v.t = function () { if (W.cache.tArr && W.cache.tArr.length === g.n) return W.cache.tArr; var a = new Float32Array(g.n); for (var j = 0; j < g.n; j++) a[j] = g.t0 + j * g.dt; return (W.cache.tArr = a); };
    v.theta = function () { return W.thetaArr(); };
    function kin(which) { var th = W.thetaArr(); if (!th) throw new Error(which + ' needs a crank-angle lock'); var G = geo(), tdc = +$('w_tdc').value || 0, rpm = rpmNow(), k = W.mapKey + JSON.stringify(G) + tdc + rpm + which; if (W.cache.kinK2 === k) return W.cache.kinD; var o = new Float32Array(th.length); for (var j = 0; j < th.length; j++) { if (!isFinite(th[j])) { o[j] = NaN; continue; } var p = WS.piston(th[j] - tdc, G, rpm); o[j] = which === 'x' ? p.x : which === 'v' ? p.v : which === 'a' ? p.a : WS.cylVolume(th[j] - tdc, G); } W.cache.kinK2 = k; W.cache.kinD = o; return o; }
    v.x_piston = function () { return kin('x'); }; v.v_piston = function () { return kin('v'); }; v.a_piston = function () { return kin('a'); }; v.V_cyl = function () { return kin('V'); };
    return v;
  }
  W.computeMath = function (m) {
    var g = refGrid(); m.err = null;
    try {
      var d = m.def, out;
      if (d.type === 'expr') out = WS.evaluate(WS.parse(d.expr), { n: g.n, dt: g.dt, t0: g.t0, vars: vars(m) });
      else if (d.type === 'odecustom') { var u = WS.evaluate(WS.parse(d.u), { n: g.n, dt: g.dt, t0: g.t0, vars: vars(m) }); out = WS.odeCustom(d.f, u, g.dt, d.y0); }
      else if (d.type === 'fit') { var V = vars(m), y = val(V[d.y]), x = val(V[d.x]), pf = WS.polyfit(x, y, d.deg); out = new Float32Array(g.n); for (var i = 0; i < g.n; i++) { var f = pf.evalAt(x[i]); out[i] = d.out === 'res' ? y[i] - f : f; } m.fit = pf; }
      else if (d.type === 'polyt') { var V2 = vars(m), Vc = val(V2.V_cyl); out = new Float32Array(g.n); for (var j = 0; j < g.n; j++) out[j] = Vc[j] > 0 ? d.C * Math.pow(Vc[j], -d.n) - d.atm : NaN; }
      if (!out || out.length !== g.n) throw new Error('No output');
      m.data = out; m._pyr = null; return true;
    } catch (err) { m.err = (m.id ? m.id + ': ' : '') + (err.message || err); m.data = null; return false; }
  };
  function val(v) { return typeof v === 'function' ? v() : v; }
  W.recomputeMaths = function (quiet) { var errs = []; W.maths.forEach(function (m) { if (!W.computeMath(m)) errs.push(m.err); }); if (errs.length && !quiet) wBanner(esc(errs.join(' · ')), 'err'); W.renderMathList(); };
  var mathTimer = 0; function mathsSoon() { clearTimeout(mathTimer); mathTimer = setTimeout(function () { if (W.maths.length) { W.recomputeMaths(true); W.render(); } }, 250); }
  W.renderMathList = function () {
    $('w_mList').innerHTML = W.maths.map(function (m, i) { return '<div class="file" data-m="' + i + '" style="cursor:default"><input type="checkbox" data-mon="' + i + '"' + (m.on ? ' checked' : '') + '><input type="color" data-mc="' + i + '" value="' + m.color + '" style="width:26px;height:20px;padding:0;border:0"><span class="nm mono" title="' + esc(m.label) + '"><b>' + esc(m.id) + '</b> = ' + esc(W.defText(m.def)) + (m.err ? ' <span class="flag">⚠ ' + esc(m.err) + '</span>' : '') + '</span>' + (m.def.type === 'expr' ? '<button data-me="' + i + '" title="Edit">✎</button>' : '') + '<button data-mx="' + i + '" title="Remove">×</button></div>'; }).join('');
  };
  $('w_mList').addEventListener('change', function (ev) { var t = ev.target, i; if ((i = t.getAttribute('data-mon')) !== null) { W.maths[+i].on = t.checked; W.render(); } if ((i = t.getAttribute('data-mc')) !== null) { W.maths[+i].color = t.value; W.rebuild(); } });
  $('w_mList').addEventListener('click', function (ev) {
    var t = ev.target, i;
    if ((i = t.getAttribute('data-mx')) !== null) { var id = W.maths[+i].id; W.maths.splice(+i, 1); W.order = W.order.filter(function (x) { return x !== id; }); W.recomputeMaths(true); W.rebuild(); }
    if ((i = t.getAttribute('data-me')) !== null) { var m = W.maths[+i], e = window.prompt('Expression for ' + m.id, m.def.expr); if (e !== null && e.trim()) { var old = m.def.expr; m.def.expr = e.trim(); if (!W.computeMath(m)) { alertErr(m.err); m.def.expr = old; W.computeMath(m); } W.recomputeMaths(true); W.rebuild(); } }
  });
  function alertErr(msg) { $('w_mErr').classList.remove('hide'); $('w_mErr').textContent = msg; }

  /* ---------- channel list UI ---------- */
  var HPMIN = 0.1;
  function fmax(t) { return 0.45 / t.dt; }
  function f2s(f, t) { return Math.round(1000 * Math.log(f / HPMIN) / Math.log(fmax(t) / HPMIN)); }
  function s2f(s, t) { return +(HPMIN * Math.pow(fmax(t) / HPMIN, s / 1000)).toPrecision(3); }
  W.renderChList = function () {
    var items = W.order.map(byId).filter(function (x) { return !!x; });
    $('w_chList').innerHTML = items.map(function (t) {
      var id = esc(t.id);
      return '<div class="file wch" data-id="' + id + '" style="display:block;cursor:default">' +
        '<div style="display:flex;gap:5px;align-items:center"><span class="drag-handle" draggable="true" title="Drag to reorder">⋮⋮</span><button data-up="' + id + '">▲</button><button data-dn="' + id + '">▼</button><input type="checkbox" data-on="' + id + '"' + (t.on ? ' checked' : '') + '><input type="color" data-col="' + id + '" value="' + t.color + '" style="width:26px;height:20px;padding:0;border:0"><span class="nm" title="' + esc(t.label) + '"><b>' + id + '</b> ' + esc(t.label.replace(/^Channel [A-H]\s*·?\s*/, '')) + '</span><label class="chk" title="Y axis in overlay"><input type="radio" name="w_focus" data-focus="' + id + '"' + (W.focus === t.id ? ' checked' : '') + '>axis</label><button data-wx="' + id + '" title="Close this waveform (re-enable with its checkbox)" style="padding:0 6px">×</button></div>' +
        '<details' + (t._open ? ' open' : '') + ' data-det="' + id + '"><summary class="hint">phase ' + ffix(t.phase, 1) + '° · HP ' + (t.hp.on ? t.hp.f + ' Hz' : 'off') + ' · LP ' + (t.lp.on ? t.lp.f + ' Hz' : 'off') + '</summary>' +
        '<div class="row"><label>Phase</label><input type="range" min="-720" max="720" step="0.5" value="' + t.phase + '" data-ph="' + id + '"><input type="number" step="0.1" value="' + t.phase + '" data-phn="' + id + '" style="width:70px"><span class="hint">°</span></div>' +
        '<div class="row"><label class="chk"><input type="checkbox" data-hpon="' + id + '"' + (t.hp.on ? ' checked' : '') + '>HP</label><input type="range" min="0" max="1000" value="' + f2s(t.hp.f, t) + '" data-hp="' + id + '"><input type="number" value="' + t.hp.f + '" data-hpn="' + id + '" style="width:72px"><span class="hint">Hz</span></div>' +
        '<div class="row"><label class="chk"><input type="checkbox" data-lpon="' + id + '"' + (t.lp.on ? ' checked' : '') + '>LP</label><input type="range" min="0" max="1000" value="' + f2s(t.lp.f, t) + '" data-lp="' + id + '"><input type="number" value="' + t.lp.f + '" data-lpn="' + id + '" style="width:72px"><span class="hint">Hz</span></div>' +
        '<div class="row"><label>Lane offset</label><input type="number" step="0.1" value="' + t.off + '" data-off="' + id + '" style="width:64px"><label>scale ×</label><input type="number" step="0.1" min="0.05" value="' + t.scl + '" data-scl="' + id + '" style="width:56px"></div>' +
        '<div class="hint">Filters: zero-phase 2nd-order Butterworth, forward-backward (filtfilt) with reflected padding. f<sub>s</sub> = ' + ffix(1 / t.dt / 1000, 1) + ' kS/s.</div></details></div>';
    }).join('');
  };
  function tr(id) { return byId(id); }
  var filtTimer = 0;
  function filtSoon(t) { clearTimeout(filtTimer); filtTimer = setTimeout(function () { var t0 = performance.now(); proc(t); pyr(t); W.cache = Object.assign(W.cache, { bins: {} }); $('w_perf').textContent = 'filter ' + ffix(performance.now() - t0, 0) + ' ms'; W.render(); mathsSoon(); updSummary(t); }, 120); }
  function updSummary(t) { var d = document.querySelector('[data-det="' + CSS.escape(t.id) + '"] summary'); if (d) d.textContent = 'phase ' + ffix(t.phase, 1) + '° · HP ' + (t.hp.on ? t.hp.f + ' Hz' : 'off') + ' · LP ' + (t.lp.on ? t.lp.f + ' Hz' : 'off'); }
  var rafPending = 0; function renderSoon() { if (rafPending) return; rafPending = requestAnimationFrame(function () { rafPending = 0; W.render(); }); }
  $('w_chList').addEventListener('input', function (ev) {
    var e = ev.target, id, t;
    if ((id = e.getAttribute('data-ph')) !== null) { t = tr(id); t.phase = +e.value; var n = e.parentNode.querySelector('[data-phn]'); n.value = t.phase; updSummary(t); renderSoon(); }
    else if ((id = e.getAttribute('data-phn')) !== null) { t = tr(id); t.phase = Math.max(-720, Math.min(720, +e.value || 0)); e.parentNode.querySelector('[data-ph]').value = t.phase; updSummary(t); renderSoon(); }
    else if ((id = e.getAttribute('data-hp')) !== null) { t = tr(id); t.hp.f = s2f(+e.value, t); e.parentNode.querySelector('[data-hpn]').value = t.hp.f; if (t.hp.on) filtSoon(t); else updSummary(t); }
    else if ((id = e.getAttribute('data-lp')) !== null) { t = tr(id); t.lp.f = s2f(+e.value, t); e.parentNode.querySelector('[data-lpn]').value = t.lp.f; if (t.lp.on) filtSoon(t); else updSummary(t); }
    else if ((id = e.getAttribute('data-off')) !== null) { tr(id).off = +e.value || 0; renderSoon(); }
    else if ((id = e.getAttribute('data-scl')) !== null) { tr(id).scl = Math.max(0.05, +e.value || 1); renderSoon(); }
  });
  $('w_chList').addEventListener('change', function (ev) {
    var e = ev.target, id, t;
    if ((id = e.getAttribute('data-on')) !== null) { tr(id).on = e.checked; W.rebuild(); }
    else if ((id = e.getAttribute('data-col')) !== null) { tr(id).color = e.value; W.render(); }
    else if ((id = e.getAttribute('data-focus')) !== null) { W.focus = id; W.render(); }
    else if ((id = e.getAttribute('data-hpon')) !== null) { t = tr(id); t.hp.on = e.checked; filtSoon(t); }
    else if ((id = e.getAttribute('data-lpon')) !== null) { t = tr(id); t.lp.on = e.checked; filtSoon(t); }
    else if ((id = e.getAttribute('data-hpn')) !== null) { t = tr(id); t.hp.f = Math.max(0.01, +e.value || t.hp.f); e.parentNode.querySelector('[data-hp]').value = f2s(t.hp.f, t); if (t.hp.on) filtSoon(t); }
    else if ((id = e.getAttribute('data-lpn')) !== null) { t = tr(id); t.lp.f = Math.max(0.01, +e.value || t.lp.f); e.parentNode.querySelector('[data-lp]').value = f2s(t.lp.f, t); if (t.lp.on) filtSoon(t); }
  });
  $('w_chList').addEventListener('toggle', function (ev) { var id = ev.target.getAttribute && ev.target.getAttribute('data-det'); if (id) tr(id)._open = ev.target.open; }, true);
  function move(id, dir) { var i = W.order.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= W.order.length) return; W.order.splice(i, 1); W.order.splice(j, 0, id); W.rebuild(); }
  W.move = move;
  W.closeLane = function (id) { if (id === 'kin') $('w_kinOn').checked = false; else if (id === 'valve') $('w_liftOn').checked = false; else { var t = byId(id); if (!t) return; t.on = false; } W.rebuild(); };
  function clickMove(ev) { var e = ev.target, id; if ((id = e.getAttribute('data-up')) !== null) move(id, -1); else if ((id = e.getAttribute('data-dn')) !== null) move(id, 1); else if ((id = e.getAttribute('data-wx')) !== null) W.closeLane(id); }
  $('w_chList').addEventListener('click', clickMove); $('w_plots').addEventListener('click', clickMove);
  var dragId = null;
  function dragStart(ev) { if (!(ev.target.classList && ev.target.classList.contains('drag-handle'))) { dragId = null; return; } var el = ev.target.closest && ev.target.closest('[data-id]'); if (!el) return; dragId = el.getAttribute('data-id'); ev.dataTransfer.effectAllowed = 'move'; try { ev.dataTransfer.setData('text/plain', dragId); } catch (e) { } }
  function dragOver(ev) { if (dragId) { ev.preventDefault(); ev.stopPropagation(); } }
  function dropLane(ev) { if (!dragId) return; ev.preventDefault(); ev.stopPropagation(); var el = ev.target.closest && ev.target.closest('[data-id]'); if (el) { var to = el.getAttribute('data-id'), i = W.order.indexOf(dragId); W.order.splice(i, 1); W.order.splice(W.order.indexOf(to) + (i <= W.order.indexOf(to) ? 1 : 0), 0, dragId); } dragId = null; W.rebuild(); }
  function stopCtl(ev) { var t = ev.target; if (t.closest && t.closest('input,select,button,textarea,summary')) ev.stopPropagation(); }
  ['w_chList', 'w_plots'].forEach(function (h) { ['mousedown', 'pointerdown', 'touchstart'].forEach(function (ty) { $(h).addEventListener(ty, stopCtl, false); }); $(h).addEventListener('dragstart', dragStart); $(h).addEventListener('dragover', dragOver); $(h).addEventListener('drop', dropLane); $(h).addEventListener('dragend', function () { dragId = null; }); });

  /* ---------- view controls ---------- */
  $('w_view').onchange = function () { W.view = this.value; W.rebuild(); };
  $('w_xmode').onchange = function () { if (this.value === 'deg' && !W.map) { this.value = 'time'; $('w_lockInfo').innerHTML = '<span class="flag">Lock to CKP / peaks / manual RPM first.</span>'; return; } W.xmode = this.value; W.rebuild(); };
  $('w_norm').onchange = function () { W.norm = this.value; W.render(); };

  /* ---------- rendering ---------- */
  W.rebuild = function () {
    var has = W.caps.length > 0; if (has) W.ensureSpecialLanes();
    $('w_empty').classList.toggle('hide', has); $('w_results').classList.toggle('hide', !has);
    ['w_chCard', 'w_mathCard', 'w_geoCard', 'w_camCard'].forEach(function (id) { $(id).classList.toggle('hide', !has); });
    $('w_btnPrint').disabled = !has;
    $('w_caps').innerHTML = W.caps.map(function (c, i) { return '<div class="file' + (i ? '' : ' on') + '"><span class="nm" title="' + esc(c.name) + '">' + (i ? 'Overlay ' + (i + 1) : 'Reference') + ' · ' + esc(c.name) + '</span><span class="hint">' + c.cap.channels.length + ' ch · ' + ffix(1 / c.dt / 1000, 0) + ' kS/s</span><button data-x="' + i + '">×</button></div>'; }).join('');
    CapBar.refresh(3);
    if (!has) return;
    W.renderChList(); W.renderMathList(); W.mb.refresh(); W.lockChOptions(); W.renderCyc(); W.renderGeoKv(); if (!W.valve) W.camSync();
    var opts = all().map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.id) + '</option>'; }).join('');
    ['w_fSrc', 'w_rY', 'w_pP'].forEach(function (id) { var v = $(id).value; $(id).innerHTML = opts; if (v && byId(v)) $(id).value = v; });
    var xv = $('w_rX').value; $('w_rX').innerHTML = '<option value="t">t</option><option value="theta">theta</option>' + opts; if (xv) $('w_rX').value = xv;
    W.buildLanes(); W.render();
  };
  function laneItems() {
    var deg = W.xmode === 'deg' && W.map, ids = W.order.filter(function (id) { if (id === 'kin') return deg && $('w_kinOn').checked; if (id === 'valve') return deg && $('w_camOn').checked && $('w_liftOn').checked; var t = byId(id); return t && t.on && (!t.isMath || t.data); });
    return ids;
  }
  W.buildLanes = function () {
    var host = $('w_plots'); host.innerHTML = ''; W.plots = [];
    var ids = laneItems(), linkSet = [];
    if (W.view === 'overlay') {
      var d = document.createElement('div'); d.className = 'plot'; host.appendChild(d);
      var p = new Plot(d, { height: 460, tip: function (x) { return W.tip(x, null); }, onView: function (v) { W.lastView = v; } }); p.lane = '__overlay'; W.plots.push(p);
      return;
    }
    ids.forEach(function (id, k) {
      var lane = document.createElement('div'); lane.setAttribute('data-id', id); lane.className = 'wlane';
      var t = byId(id), name = id === 'kin' ? 'Piston kinematics (Calculated)' : id === 'valve' ? 'Valve lift (Example cam)' : esc(id) + ' · ' + esc(t.isMath ? W.defText(t.def) : t.label);
      lane.innerHTML = '<div style="display:flex;gap:6px;align-items:center;font-size:12px;color:var(--mut);margin-top:4px"><span class="drag-handle" draggable="true" title="Drag lane">⋮⋮</span><button class="small" data-up="' + esc(id) + '">▲</button><button class="small" data-dn="' + esc(id) + '">▼</button><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:' + (t ? t.color : '#14212e') + '"></span><b style="color:var(--ink);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + name + '</b><button class="small" data-wx="' + esc(id) + '" title="Close this waveform (re-enable it with its checkbox in the Channels card)">×</button></div>';
      var d2 = document.createElement('div'); d2.className = 'plot'; lane.appendChild(d2); host.appendChild(lane);
      var pl = new Plot(d2, { height: id === 'kin' || id === 'valve' ? 120 : 112, tip: function (x) { return W.tip(x, id); }, onView: function (v) { W.lastView = v; } }); pl.lane = id; W.plots.push(pl); linkSet.push(pl);
    });
    linkSet.forEach(function (p) { p.links = linkSet.filter(function (q) { return q !== p; }); });
  };
  W.bins = function (t) { // 720 envelope of the current cycle (cached)
    if (!W.map.cycles[W.cycle]) W.cycle = Math.max(0, Math.min(W.map.cycles.length - 1, W.cycle | 0));
    var c = W.map.cycles[W.cycle], key = t.id + '|' + (t.isMath ? (t.data && t.data.length) + W.defText(t.def) + (t._ver || 0) + fkey(t) : fkey(t)) + '|' + W.mapKey + '|' + W.cycle + '|' + t.phase, cache = W.cache.bins || (W.cache.bins = {});
    if (cache[key]) return cache[key];
    var xf = null, R = ref(); if (!t.isMath && t.cap !== 0) xf = { a: R.dt / t.dt, b: (R.tStart - t.t0) / t.dt };
    var r = WS.binDeg(proc(t), W.map, c.a0, t.phase, 3600, xf); cache[key] = r; return r;
  };
  function kinCurves() {
    var G = geo(); if (!geoOk(G)) return null; var tdc = +$('w_tdc').value || 0, rpm = rpmNow(), k = JSON.stringify(G) + tdc + rpm; if (W.cache.kinK === k) return W.cache.kin;
    var xs = [], X = [], V = [], A = []; for (var d = 0; d <= 720; d += 0.5) { var p = WS.piston(d - tdc, G, rpm); xs.push(d); X.push(p.x); V.push(p.v); A.push(p.a); }
    var pv = WS.peakVelocityAngle(G); W.cache.kin = { xs: xs, X: X, V: V, A: A, pv: pv, tdc: tdc }; W.cache.kinK = k; return W.cache.kin;
  }
  function liftCurves() { var v = W.valve || W.camSync(), xs = [], I = [], E = []; for (var d = 0; d <= 720; d += 1) { xs.push(d); I.push(WS.lift(d, v.intake)); E.push(WS.lift(d, v.exhaust)); } return { xs: xs, I: I, E: E, v: v }; }
  function normK(arr) { var lo = Infinity, hi = -Infinity; arr.forEach(function (v) { if (v < lo) lo = v; if (v > hi) hi = v; }); var k = 100 / ((hi - lo) || 1); return { k: k, b: -lo * k }; }
  function degDecor() {
    var regions = [], markers = [];
    if ($('w_kinOn').checked) { var kc = kinCurves(); if (kc) { var t0 = kc.tdc; [0, 360, 720].forEach(function (a) { markers.push({ x: W_mod(a + t0), color: '#14212e', label: 'TDC', dash: [6, 3] }); }); [180, 540].forEach(function (a) { markers.push({ x: W_mod(a + t0), color: '#475569', label: 'BDC', dash: [6, 3] }); }); [kc.pv, 360 - kc.pv, 360 + kc.pv, 720 - kc.pv].forEach(function (a) { markers.push({ x: W_mod(a + t0), color: '#0891b2', label: 'Vmax ' + ffix(a > 360 ? a - 360 : a, 1) + '°', row: 1, dash: [2, 3] }); }); } }
    if ($('w_camOn').checked) { var v = W.valve || W.camSync(), t1 = +$('w_tdc').value || 0; function band(ev, col) { var a = W_mod(ev.open + t1), b = W_mod(ev.close + t1); if (a < b) regions.push({ x0: a, x1: b, color: col }); else { regions.push({ x0: a, x1: 720, color: col }); regions.push({ x0: 0, x1: b, color: col }); } }
      band(v.exhaust, 'rgba(220,60,40,.10)'); band(v.intake, 'rgba(30,120,220,.10)'); if (v.overlap.dur > 0) regions.push({ x0: W_mod(v.overlap.start + t1), x1: W_mod(v.overlap.start + t1) + v.overlap.dur, color: 'rgba(124,58,237,.18)', label: 'overlap ' + ffix(v.overlap.dur, 0) + '°' });
      [['EVO', v.exhaust.open, '#b42318'], ['EVC', v.exhaust.close, '#b42318'], ['IVO', v.intake.open, '#1d4ed8'], ['IVC', v.intake.close, '#1d4ed8']].forEach(function (e, i) { markers.push({ x: W_mod(e[1] + t1), color: e[2], label: e[0] + ' ' + ffix(W_mod(e[1] + t1), 0) + '°', row: i % 2 + 2, dash: [1, 2] }); }); }
    return { regions: regions, markers: markers };
  }
  function W_mod(a) { return WS.mod(a, 720) === 0 && a >= 720 ? 720 : WS.mod(a, 720); }
  W.render = function () {
    if (!W.caps.length || !W.plots.length && W.view === 'stacked' && laneItems().length) { if (W.caps.length && !W.plots.length) W.buildLanes(); }
    if (!W.caps.length) return;
    var t0p = performance.now(), R = ref(), deg = W.xmode === 'deg' && W.map, rpm = rpmNow(), dec = deg ? degDecor() : { regions: [], markers: [] };
    var xBase = deg ? { xMin: 0, xMax: 720, xTicks: degTicks(30), xFmt: function (t) { return t + '°'; } } : { xMin: R.tStart, xMax: R.tStart + R.n * R.dt, xFmt: function (t) { return Math.abs(t) < 10 ? (+t.toPrecision(4)).toString() : t.toFixed(1); } };
    function seriesFor(t) {
      if (deg) { var b = W.bins(t); return { lo: b.lo, hi: b.hi, x0: 0, dx: b.step, color: t.color, width: 1.1 }; }
      var sh = t.phase ? t.phase / (6 * rpm) : 0; return { pyr: pyr(t), x0: t.t0 + sh, dx: t.dt, color: t.color, width: 1.1 };
    }
    var ids = laneItems();
    if (W.view === 'overlay') {
      var p = W.plots[0]; if (!p) return; var series = [], focus = byId(W.focus) || byId(ids.find(function (i) { return byId(i); })), fr = null;
      ids.forEach(function (id) {
        if (id === 'kin' || id === 'valve') return; var t = byId(id), s = seriesFor(t), e = deg ? envExt(s) : extent(t), k = 100 / (e[1] - e[0]); s.k = k; s.b = -e[0] * k; series.push(s); if (t === focus) fr = e;
      });
      if (deg && $('w_kinOn').checked) { var kc = kinCurves(); if (kc) [['X', '#0f766e', 'w_kX'], ['V', '#0891b2', 'w_kV'], ['A', '#9333ea', 'w_kA']].forEach(function (q) { if (!$(q[2]).checked) return; var nk = normK(kc[q[0]]); series.push({ xs: kc.xs, ys: kc[q[0]], k: nk.k, b: nk.b, color: q[1], width: 1.6, dash: [5, 3] }); }); }
      if (deg && $('w_camOn').checked && $('w_liftOn').checked) { var lc = liftCurves(), mx = Math.max(lc.v.intake.lift, lc.v.exhaust.lift) || 1, t1 = +$('w_tdc').value || 0; [['I', '#1d4ed8'], ['E', '#b42318']].forEach(function (q) { series.push({ xs: lc.xs.map(function (x) { return x + t1; }), ys: lc[q[0]], k: 100 / mx, b: 0, color: q[1], width: 1.4 }); }); }
      var indep = W.norm === 'indep' && fr;
      p.set(Object.assign({}, xBase, { series: series, regions: dec.regions, markers: dec.markers, yFix: [-5, 105], keepView: p._sig === W.sig(), yFmt: indep ? function (v) { return (+(fr[0] + v / 100 * (fr[1] - fr[0])).toPrecision(4)).toString(); } : function (v) { return v + '%'; }, yLabel: indep ? 'Focus axis: ' + focus.id + (focus.unit ? ' (' + focus.unit + ')' : '') : 'Normalized (0–100 %)', xLabel: deg ? 'Crank degrees (cycle ' + (W.cycle + 1) + ', ' + W.map.label + ')' : 'Time (s)' }));
      p._sig = W.sig();
    } else {
      W.plots.forEach(function (pl, k) {
        var id = pl.lane, last = k === W.plots.length - 1, base = Object.assign({}, xBase, { regions: dec.regions, markers: dec.markers, noX: !last, keepView: pl._sig === W.sig(), xLabel: last ? (deg ? 'Crank degrees (cycle ' + (W.cycle + 1) + ' · ' + W.map.label + ')' : 'Time (s)') : '' });
        if (id === 'kin') { var kc = kinCurves(); if (!kc) return pl.set(Object.assign(base, { series: [] })); var ss = []; [['X', '#0f766e', 'w_kX'], ['V', '#0891b2', 'w_kV'], ['A', '#9333ea', 'w_kA']].forEach(function (q) { if (!$(q[2]).checked) return; var nk = normK(kc[q[0]]); ss.push({ xs: kc.xs, ys: kc[q[0]], k: nk.k, b: nk.b, color: q[1], width: 1.6 }); }); pl.set(Object.assign(base, { series: ss, yFix: [-5, 105], yFmt: function (v) { return v + '%'; }, yLabel: 'x / v / a (norm.)' })); }
        else if (id === 'valve') { var lc = liftCurves(), t1 = +$('w_tdc').value || 0; pl.set(Object.assign(base, { series: [{ xs: lc.xs.map(function (x) { return x + t1; }), ys: lc.I, color: '#1d4ed8', width: 1.6 }, { xs: lc.xs.map(function (x) { return x + t1; }), ys: lc.E, color: '#b42318', width: 1.6 }], yMin: 0, yLabel: 'Lift (mm)' })); }
        else {
          var t = byId(id); if (!t) return; var s = seriesFor(t), e = deg ? envExt(s) : extent(t), span = (e[1] - e[0]) * 1.08 / (t.scl || 1), mid = (e[0] + e[1]) / 2 - (t.off || 0);
          pl.set(Object.assign(base, { series: [s], yFix: [mid - span / 2, mid + span / 2], yLabel: id + (t.unit ? ' (' + t.unit + ')' : '') }));
        }
        pl._sig = W.sig();
      });
    }
    $('w_perf').textContent = (deg ? '720° view' : 'time view') + ' · render ' + ffix(performance.now() - t0p, 0) + ' ms';
  };
  W.sig = function () { return W.view + W.xmode + W.mapKey + W.cycle + W.caps.length; };
  function envExt(s) { var lo = Infinity, hi = -Infinity; for (var i = 0; i < s.lo.length; i++) { if (s.lo[i] < lo) lo = s.lo[i]; if (s.hi[i] > hi) hi = s.hi[i]; } if (!isFinite(lo)) return [0, 1]; if (hi - lo < 1e-12) { lo -= 1; hi += 1; } return [lo, hi]; }
  W.tip = function (x, id) {
    var deg = W.xmode === 'deg' && W.map, rpm = rpmNow(), lines = [deg ? ffix(x, 1) + '°' : 't = ' + (+x).toFixed(5) + ' s'];
    var ids = id && id !== 'kin' && id !== 'valve' ? [id] : laneItems().filter(function (i) { return byId(i); });
    ids.forEach(function (i) { var t = byId(i); if (!t) return; var v; if (deg) { var b = W.bins(t), k = Math.floor(x / b.step); v = k >= 0 && k < b.lo.length ? (b.lo[k] + b.hi[k]) / 2 : NaN; } else { var d = proc(t), sh = t.phase ? t.phase / (6 * rpm) : 0, j = Math.round((x - t.t0 - sh) / t.dt); v = j >= 0 && j < d.length ? d[j] : NaN; } lines.push(t.id + ': ' + ffix(v, 3) + (t.unit ? ' ' + t.unit : '')); });
    if (deg && (id === 'kin' || !id) && $('w_kinOn').checked) { var G = geo(); if (geoOk(G)) { var p = WS.piston(x - (+$('w_tdc').value || 0), G, rpm); lines.push('x ' + ffix(p.x, 2) + ' mm · v ' + ffix(p.v, 2) + ' m/s · a ' + ffix(p.a, 0) + ' m/s²'); } }
    if (deg && (id === 'valve' || !id) && $('w_camOn').checked) { var v2 = W.valve, t1 = +$('w_tdc').value || 0; lines.push('lift I ' + ffix(WS.lift(x - t1, v2.intake), 2) + ' / E ' + ffix(WS.lift(x - t1, v2.exhaust), 2) + ' mm'); }
    return lines.join('\n');
  };

  /* ---------- FFT ---------- */
  W.fftPlot = new Plot($('w_pFft'), { height: 220, tip: function (x) { return W.fftTip(x); } });
  $('w_fGo').onclick = function () { W.doFft(); };
  ['w_fX', 'w_fDb'].forEach(function (id) { $(id).onchange = function () { if (W.lastFft) W.drawFft(); }; });
  W.doFft = function () {
    try {
      var t = byId($('w_fSrc').value); if (!t) throw new Error('Pick a channel'); var d = proc(t), start = 0;
      if ($('w_fSeg').value === 'view' && W.xmode === 'time' && W.plots[0] && W.plots[0].view) start = Math.max(0, Math.floor((W.plots[0].view[0] - t.t0) / t.dt));
      if ($('w_fSeg').value === 'cycle') { if (!W.map) throw new Error('Current-cycle segment needs a Degree Axis (Lock to Channel)'); var cy = W.map.cycles[W.cycle], Rr = ref(); start = Math.max(0, Math.floor((Rr.tStart + cy.s0 * Rr.dt - t.t0) / t.dt)); }
      var clean = d; if (t.isMath) { clean = new Float32Array(d.length); for (var i = 0; i < d.length; i++) clean[i] = isFinite(d[i]) ? d[i] : 0; }
      var t0 = performance.now(), sp = WS.spectrum(clean, t.dt, start, +$('w_fN').value); sp.ms = performance.now() - t0; sp.id = t.id; sp.start = start; sp.dt = t.dt; W.lastFft = sp; W.drawFft();
    } catch (err) { $('w_fftKv').innerHTML = kv('<span class="flag">' + esc(err.message || err) + '</span>', ''); }
  };
  W.drawFft = function () {
    var sp = W.lastFft, rpm = rpmNow(), ord = $('w_fX').value === 'ord', db = $('w_fDb').checked, y = sp.mag;
    if (db) { y = new Float32Array(sp.mag.length); for (var i = 0; i < y.length; i++) y[i] = 20 * Math.log10(sp.mag[i] + 1e-12); }
    var dx = ord ? sp.df * 60 / rpm : sp.df, xMax = Math.min(y.length * dx, ord ? Math.max(24, Math.ceil(sp.peakHz * 60 / rpm * 1.5 / 12) * 12) : y.length * dx);
    W.fftPlot.set({ xMin: 0, xMax: xMax, series: [{ y: y, x0: 0, dx: dx, color: '#0b5cad', width: 1.2 }], markers: [{ x: ord ? sp.peakHz * 60 / rpm : sp.peakHz, color: '#c0392b', label: 'peak ' + ffix(sp.peakHz, 3) + ' Hz' }], xLabel: ord ? 'Engine order (per crank rev @ ' + ffix(rpm, 0) + ' RPM)' : 'Frequency (Hz)', yLabel: db ? 'Magnitude (dB)' : 'Amplitude' });
    $('w_fftKv').innerHTML = kv('Channel / segment', esc(sp.id) + ' · ' + sp.n.toLocaleString() + ' samples from ' + ffix(ref().tStart + sp.start * sp.dt, 4) + ' s') + kv('Resolution', ffix(sp.df, 4) + ' Hz/bin · ' + ffix(sp.ms, 0) + ' ms') + kv('Peak (interpolated)', '<b>' + ffix(sp.peakHz, 3) + ' Hz</b> = ' + ffix(sp.peakHz * 60, 1) + ' events/min · order ' + ffix(sp.peakHz * 60 / rpm, 2) + ' @ ' + ffix(rpm, 0) + ' RPM') + kv('Peak amplitude', ffix(sp.peakAmp, 4));
  };
  W.fftTip = function (x) { var sp = W.lastFft; if (!sp) return ''; var ord = $('w_fX').value === 'ord', dx = ord ? sp.df * 60 / rpmNow() : sp.df, k = Math.round(x / dx); return k >= 0 && k < sp.mag.length ? (ord ? 'order ' + ffix(x, 2) + '\n' : '') + ffix(k * sp.df, 2) + ' Hz\n' + ffix(sp.mag[k], 4) : ''; };

  /* ---------- linear algebra / regression / polytropic ---------- */
  function parseMat(txt) { return txt.trim().split(/\n+/).map(function (l) { return l.trim().split(/[\s,;]+/).filter(Boolean).map(Number); }).filter(function (r) { return r.length; }); }
  function fv(arr) { return '[' + arr.map(function (v) { return (+v.toPrecision(8)).toString(); }).join(', ') + ']'; }
  $('w_laGo').onclick = function () {
    try {
      var A = parseMat($('w_laA').value), b = parseMat($('w_laB').value).map(function (r) { return r[0]; }), m = $('w_laM').value, x, extra = '';
      if (A.some(function (r) { return r.length !== A[0].length; }) || A.some(function (r) { return r.some(isNaN); })) throw new Error('A must be a rectangular numeric matrix');
      if (b.length !== A.length) throw new Error('b needs ' + A.length + ' rows');
      if (m === 'lsq' || A.length !== A[0].length) { var f = WS.lstsq(A, b); x = f.beta; extra = kv('Least-squares R² / RMS', ffix(f.r2, 6) + ' / ' + (+f.rms.toPrecision(4))); }
      else if (m === 'lu') { var F = WS.lu(A); x = WS.luSolve(F, b); extra = kv('U diagonal', fv(F.U.map(function (r, i) { return r[i]; }))) + kv('Pivot order P', fv(F.P.map(function (p) { return p + 1; }))); }
      else { var s = WS.solve(A, b); x = s.x; extra = kv('det(A)', (+s.det.toPrecision(8)).toString()); }
      var r = WS.matvec(A, x).map(function (v, i) { return v - b[i]; }), rn = Math.sqrt(r.reduce(function (a, v) { return a + v * v; }, 0));
      $('w_laOut').innerHTML = kv('x', '<b class="mono">' + fv(x) + '</b>') + kv('‖A·x − b‖₂', (+rn.toPrecision(3)).toString()) + extra;
    } catch (err) { $('w_laOut').innerHTML = kv('<span class="flag">' + esc(err.message || err) + '</span>', ''); }
  };
  function regData() { var V = vars(null), y = val(V[$('w_rY').value]), xk = $('w_rX').value, x = val(V[xk]); if (!y || !x) throw new Error('x / y not available' + (xk === 'theta' ? ' (theta needs the Degree Axis locked to a channel)' : '')); return { x: x, y: y, xk: xk }; }
  $('w_rGo').onclick = function () { try { var r = regData(), pf = WS.polyfit(r.x, r.y, +$('w_rDeg').value); $('w_rOut').innerHTML = kv('Coefficients c₀…c' + (+$('w_rDeg').value), '<span class="mono">' + fv(pf.coef) + '</span>') + kv('R² / RMS residual', ffix(pf.r2, 5) + ' / ' + (+pf.rms.toPrecision(4))) + kv('Points used', pf.n.toLocaleString()); } catch (err) { $('w_rOut').innerHTML = kv('<span class="flag">' + esc(err.message || err) + '</span>', ''); } };
  function addFit(out) { W.addMath({ type: 'fit', y: $('w_rY').value, x: $('w_rX').value, deg: +$('w_rDeg').value, out: out }, (out === 'res' ? 'res_' : 'fit_') + $('w_rY').value); }
  $('w_rAddF').onclick = function () { addFit('fit'); }; $('w_rAddR').onclick = function () { addFit('res'); };
  W.polyFit = function () {
    var th = W.thetaArr(); if (!th) throw new Error('Lock the crank angle first (peaks / CKP / manual)'); var G = geo(); if (!geoOk(G)) throw new Error('Check geometry');
    var P = val(vars(null)[$('w_pP').value]), atm = +$('w_pAtm').value || 0, a = +$('w_pA').value, b = +$('w_pB').value, tdc = +$('w_tdc').value || 0, c = W.map.cycles[W.cycle], Ps = [], Vs = [];
    var s0 = Math.max(0, Math.floor(c.s0)), s1 = Math.min(P.length - 1, Math.ceil(c.s1));
    for (var i = s0; i <= s1; i++) { var d = WS.mod(th[i] - tdc, 720); if (d >= a && d <= b) { Ps.push(P[i] + atm); Vs.push(WS.cylVolume(d, G)); } }
    var f = WS.polytropic(Ps, Vs); f.atm = atm; return f;
  };
  $('w_pGo').onclick = function () { try { var f = W.polyFit(); W.lastPoly = f; $('w_pOut').innerHTML = kv('Polytropic index n', '<b>' + ffix(f.n, 4) + '</b>') + kv('ln C (a) / R²', ffix(f.a, 4) + ' / ' + ffix(f.r2, 5)) + kv('Points (cycle ' + (W.cycle + 1) + ')', f.points.toLocaleString()); } catch (err) { $('w_pOut').innerHTML = kv('<span class="flag">' + esc(err.message || err) + '</span>', ''); } };
  $('w_pAdd').onclick = function () { try { var f = W.lastPoly || W.polyFit(); W.addMath({ type: 'polyt', p: $('w_pP').value, n: f.n, C: f.C, atm: f.atm }, 'Pfit'); } catch (err) { $('w_pOut').innerHTML = kv('<span class="flag">' + esc(err.message || err) + '</span>', ''); } };
  $('w_btnPrint').onclick = function () { window.print(); };
  window.addEventListener('beforeprint', function () { if (state.tab === 3) { W.plots.forEach(function (p) { p.draw(); }); W.fftPlot.draw(); } });

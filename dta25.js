  /* ======================= DTA 2.5.0-pre · page wiring =======================
     Page 8 Ignition Analysis (IgnUI) and page 9 Electronics Analysis (ElecUI): capture bar, header buttons, packages, Known Good,
     Math Channels, Settings, shared vehicle record. Spectrum card on every page; Order Spectrum card on CKP CMP Firing.
     Runs inside the main page script (after dta-compare), so state, K, setTab, $ and CapBar are in scope. */
  (function () {
    if (!window.IgnUI || !window.ElecUI) return;
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var D25 = window.DTA25 = { pages: {}, specs: {}, mem: {} };
    function readCap(file) { return ICP.readCaptureFile(file, { mode: 'full' }).then(function (cap) { cap.fileName = cap.fileName || file.name; return cap; }); }
    D25.readCap = readCap; // 2.5.1 item 15: used by the buffer browser
    function vehAdapter(p) { return { key: function () { return window.DTAVeh ? DTAVeh.key(p) : ''; }, get: function () { return window.DTAVeh ? DTAVeh.get(p) : {}; }, set: function (x) { return window.DTAVeh ? DTAVeh.set(x, p) : x; } }; }
    function vehLabel(p) { var k = window.DTAVeh ? DTAVeh.pageOf(p) : p, v = CapBar.vinOf(k || p) || {}, vh = v.vehicle || {}; var car = [vh.year, vh.make, vh.model, vh.engine].filter(Boolean).join(' '); return { vin: v.vin || '', label: car || '' }; }

    /* ---------- Math Channels on pages 8 / 9: expressions over the capture's channels (same parser as every other page) ---------- */
    function evalMaths(base, cap, maths) {
      var vars = {}, out = [], errs = []; base.forEach(function (c) { vars[c.key] = c.data; });
      (maths || []).forEach(function (m, i) {
        try { var y = WS.evaluate(WS.parse(m.expr), { n: cap.n, dt: cap.dt, t0: cap.tStart || 0, vars: vars }); if (!y || y.length !== cap.n) throw new Error('needs channels of the same length'); var d = y instanceof Float32Array ? y : Float32Array.from(y); var key = 'M' + (i + 1); out.push({ key: key, name: m.name || ('Math ' + (i + 1)), unit: m.unit || '', data: d, math: true, expr: m.expr }); vars[key] = d; m.err = null; }
        catch (e) { m.err = e.message || String(e); errs.push((m.name || m.expr) + ': ' + m.err); }
      });
      return { chans: out, errs: errs };
    }
    function mathCard(p, host, PG) {
      var c = document.createElement('div'); c.className = 'card noprint'; c.id = 'm25_' + p;
      c.innerHTML = '<h2>Math Channels <span class="sp"></span><span class="tag">' + (p === 8 ? 'Ignition' : 'Electronics') + '</span></h2>' +
        '<div class="row"><label>Name</label><input id="m25n_' + p + '" placeholder="e.g. Coil V (A − B)" style="flex:1;min-width:0"></div>' +
        '<div class="row"><label>Formula</label><input id="m25e_' + p + '" placeholder="e.g. A - B" style="flex:1;min-width:0"><button type="button" id="m25a_' + p + '">Add</button></div>' +
        '<div class="hint">Uses the capture\u2019s channel letters (A, B, C, D…) with the same formula rules as the other pages (+ − × ÷, abs(), ddt(), movavg(), lowpass()…). Each math channel becomes a channel you can pick in Setup (M1, M2…).</div><div id="m25l_' + p + '" class="ig-list" style="margin-top:6px"></div>';
      host.appendChild(c);
      $('m25a_' + p).onclick = function () { var e = $('m25e_' + p).value.trim(); if (!e) return; PG.maths.push({ name: $('m25n_' + p).value.trim(), expr: e }); $('m25e_' + p).value = ''; $('m25n_' + p).value = ''; PG.applyMaths(); };
      $('m25l_' + p).onclick = function (ev) { var b = ev.target.closest('[data-m25x]'); if (b) { PG.maths.splice(+b.getAttribute('data-m25x'), 1); PG.applyMaths(); } };
    }
    function renderMaths(p, PG) { var l = $('m25l_' + p); if (!l) return; l.innerHTML = PG.maths.length ? PG.maths.map(function (m, i) { return '<div class="' + (m.err ? 'err' : 'ok') + '"><b>M' + (i + 1) + '</b> ' + esc(m.name || '') + ' = <code>' + esc(m.expr) + '</code>' + (m.err ? ' \u2014 ' + esc(m.err) : '') + ' <button type="button" data-m25x="' + i + '" title="Remove">\u00d7</button></div>'; }).join('') : '<div class="hint" style="padding-left:0">No math channels yet.</div>'; }

    /* ======================= page 8: Ignition Analysis ======================= */
    var IG = D25.pages[8] = { items: [], active: -1, maths: [], quiet: false };
    IgnUI.vehicle = vehAdapter(8);
    IgnUI.mount($('ig_root'), { readCaptureFile: ICP.readCaptureFile });
    function igSync() { var r = IgnUI.state.res; ['g_btnCsv', 'g_btnPrint'].forEach(function (id) { $(id).disabled = !r; }); CapBar.refresh(8); }
    IG.activate = function (i, opt) {
      var it = IG.items[i]; if (!it) return Promise.resolve(null); IG.active = i; var cap = it.cap, mm = evalMaths(it.base, cap, IG.maths);
      cap.channels = it.base.concat(mm.chans); renderMaths(8, IG);
      var pr = Promise.resolve(IG.pending).catch(function () { }).then(function () { return IgnUI.loadCapture(cap, { openSetup: !(opt && opt.quiet) && !IG.quiet }); }).then(function (r) { igSync(); return r; });
      IG.pending = pr; return pr;
    };
    IgnUI.loadFile = IG.addFile = function (file) {
      $('ig_capinfo').textContent = 'Reading ' + file.name + '\u2026';
      return readCap(file).then(function (cap) { IG.items.push({ file: file, cap: cap, base: cap.channels.slice(), name: file.name }); return IG.activate(IG.items.length - 1); })
        .catch(function (e) { $('ig_capinfo').innerHTML = '<span style="color:var(--err)">Could not read the file: ' + esc(e.message || e) + '</span>'; });
    };
    IG.clearView = function () { Promise.resolve(IG.pending).catch(function () { }).then(function () { if (!IG.items.length) IG.clearNow(); }); }; // wait for a switch still in progress
    IG.clearNow = function () { var S = IgnUI.state; S.cap = null; S.res = null; $('ig_body').classList.add('hide'); $('ig_empty').classList.remove('hide'); $('ig_files').innerHTML = ''; $('ig_capinfo').textContent = ''; $('ig_setupSum').textContent = 'Load a capture to start.'; $('ig_status').innerHTML = ''; ['ig_check', 'ig_batt', 'ig_ctype'].forEach(function (id) { if ($(id)) $(id).innerHTML = ''; }); igSync(); };
    IG.remove = function (i) { IG.items.splice(i, 1); if (!IG.items.length) { IG.active = -1; IG.clearView(); return; } if (IG.active >= IG.items.length || IG.active === i) IG.activate(Math.max(0, Math.min(i, IG.items.length - 1)), { quiet: true }); else if (IG.active > i) IG.active--; CapBar.refresh(8); };
    IG.applyMaths = function () { if (IG.active >= 0) IG.activate(IG.active, { quiet: true }); else renderMaths(8, IG); };
    CapBar.register(8, { noun: 'capture', items: function () { return IG.items.map(function (it) { return { ref: it, name: it.name, sub: it.cap.channels.length + ' ch' }; }); }, active: function () { return IG.active; },
      add: function () { $('ig_file').click(); }, select: function (i) { return IG.activate(i, { quiet: true }); }, remove: function (i) { IG.remove(i); } });
    // package hooks
    IG.load = async function (fs) { IG.quiet = true; try { for (var i = 0; i < fs.length; i++) await IG.addFile(fs[i]); } finally { IG.quiet = false; } };
    IG.select = function (i) { return IG.activate(i, { quiet: true }); };
    IG.math = function () { return IG.maths.map(function (m) { return { name: m.name, expr: m.expr }; }); };
    IG.setMath = function (l) { IG.maths = (l || []).map(function (m) { return { name: m.name, expr: m.expr }; }); IG.applyMaths(); };
    IG.extra = function () { var s = IgnUI.state.setup; if (!s) return null; var keep = {}; ['cylinders', 'firingOrder', 'battery', 'batteryV', 'clamp', 'ignType', 'distProbe', 'driverDrop', 'voltRef', 'syncCyl', 'probeCyl', 'roles', 'roleCoil', 'groupNames', 'groupOverride', 'clean'].forEach(function (k) { if (s[k] !== undefined) keep[k] = JSON.parse(JSON.stringify(s[k])); }); return { setup: keep, view: { fStat: $('ig_fStat').value, fCoil: $('ig_fCoil').value, evMode: IgnUI.state.evView && IgnUI.state.evView.mode } }; }; // 2.5.1: Events filters + event view saved with the page
    IG.setExtra = function (x) { var S = IgnUI.state; if (!x || !x.setup || !S.cap) return; Object.assign(S.setup, x.setup); if (x.view) { if (x.view.fStat != null) $('ig_fStat').value = x.view.fStat; if (x.view.evMode && S.evView) S.evView.mode = x.view.evMode; } IgnUI.reanalyze(); if (x.view && x.view.fCoil != null) { $('ig_fCoil').value = x.view.fCoil; } if (S.res && $('ig_fCoil').onchange) $('ig_fCoil').onchange(); igSync(); };
    $('g_btnOpen').onclick = function () { $('ig_file').click(); }; $('g_btnSetup').onclick = function () { $('ig_openSetup').click(); };
    $('g_btnCsv').onclick = function () { $('ig_csvEv').click(); }; $('g_btnPrint').onclick = function () { window.print(); };
    mathCard(8, document.querySelector('#ig_root aside'), IG); renderMaths(8, IG);
    // Settings → Ignition Analysis: the suggested limits (editable, saved on this computer)
    (function () {
      var SK = 'dta.ignSuggest.v1', DEF = JSON.parse(JSON.stringify(IGN.SUGGEST)), saved = {}; try { saved = JSON.parse(localStorage.getItem(SK) || '{}') || {}; } catch (e) { }
      Object.keys(saved).forEach(function (k) { if (k in IGN.SUGGEST && isFinite(+saved[k])) IGN.SUGGEST[k] = +saved[k]; });
      var LBL = [['dwellPct', 'Dwell differs from the other coils by more than', '%'], ['peakPct', 'Peak current differs by more than', '%'], ['ttpPct', 'Time to 90 % differs by more than', '%'], ['Lpct', 'Inductance lower than the other coils by more than', '%'], ['Rpct', 'Resistance differs by more than', '%'], ['energyPct', 'Stored energy differs by more than', '%'], ['burnPct', 'Burn time differs by more than', '%'], ['kvPct', 'Firing kV differs by more than', '%'],
        ['fallUs', 'Switch-off 90 \u2192 10 % slower than', '\u00b5s'], ['burnShort', 'Burn time shorter than', 'ms'], ['burnLong', 'Burn time longer than', 'ms'], ['dwellLo', 'Dwell shorter than', 'ms'], ['dwellHi', 'Dwell longer than', 'ms'], ['peakHi', 'Peak current above (\u201cWatch\u201d)', 'A'], ['energyLo', 'Energy sanity range: low', 'mJ'], ['energyHi', 'Energy sanity range: high', 'mJ']];
      var b = $('ig_advBody'); b.className = '';
      b.innerHTML = '<div class="adv-sec"><h3>Suggested limits for flags and health</h3><div class="hint" style="margin-bottom:6px"><b>Suggested starting values, not OEM specs.</b> They were set from a small number of captures; tune them on known-good captures of the same coil. Changes re-run the analysis and are saved on this computer.</div>' +
        LBL.map(function (l) { return '<div class="row"><label style="flex:1">' + esc(l[1]) + '</label><input type="number" step="any" id="ig_th_' + l[0] + '" value="' + IGN.SUGGEST[l[0]] + '" style="width:80px"> <span style="width:28px">' + l[2] + '</span><span class="hint" style="width:110px">suggested ' + DEF[l[0]] + '</span></div>'; }).join('') +
        '<div class="row"><button type="button" id="ig_thReset">Reset to suggested</button></div></div>' +
        '<div class="adv-sec"><h3>Preset</h3><div class="row adv-preset"><button type="button" data-preset="save">Save Preset\u2026</button><button type="button" data-preset="load">Load Preset\u2026</button></div></div>';
      function save() { var o = {}; Object.keys(DEF).forEach(function (k) { if (IGN.SUGGEST[k] !== DEF[k]) o[k] = IGN.SUGGEST[k]; }); try { localStorage.setItem(SK, JSON.stringify(o)); } catch (e) { } if (IgnUI.state.res) IgnUI.reanalyze(); }
      b.addEventListener('change', function (ev) { var m = ev.target.id && ev.target.id.match(/^ig_th_(.+)$/); if (!m) return; var v = parseFloat(ev.target.value); if (isFinite(v)) { IGN.SUGGEST[m[1]] = v; save(); } });
      $('ig_thReset').onclick = function () { Object.keys(DEF).forEach(function (k) { IGN.SUGGEST[k] = DEF[k]; var el = $('ig_th_' + k); if (el) el.value = DEF[k]; }); save(); };
    })();

    /* ======================= page 9: Electronics Analysis ======================= */
    var EL = D25.pages[9] = { items: [], active: -1, maths: [] };
    ElecUI.init({ readFile: ICP.readCaptureFile });
    var ef = $('e_file'), ef2 = ef.cloneNode(true); ef.parentNode.replaceChild(ef2, ef); // our own handler (keeps the capture bar in step)
    ef2.addEventListener('change', function () { var f = this.files[0]; this.value = ''; if (f) EL.addFile(f); });
    function elSync() { var r = ElecUI.state.res; ['e_btnCsv', 'e_btnPrint'].forEach(function (id) { $(id).disabled = !(r && !r.error); }); CapBar.refresh(9); }
    EL.activate = function (i) { var it = EL.items[i]; if (!it) return; EL.active = i; var cap = it.cap, mm = evalMaths(it.base, cap, EL.maths); cap.channels = it.base.concat(mm.chans); renderMaths(9, EL); ElecUI.setCapture(cap); elSync(); };
    EL.addFile = function (file) { return readCap(file).then(function (cap) { EL.items.push({ file: file, cap: cap, base: cap.channels.slice(), name: file.name }); EL.activate(EL.items.length - 1); }).catch(function (e) { var er = $('e_err'); if (er) { er.textContent = 'Could not read ' + file.name + ': ' + (e.message || e); er.classList.remove('hide'); } }); };
    EL.remove = function (i) { EL.items.splice(i, 1); if (!EL.items.length) { EL.active = -1; var st = ElecUI.state; st.cap = null; st.res = null; $('e_work').classList.add('hide'); $('e_empty').classList.remove('hide'); $('e_fileInfo').textContent = ''; elSync(); return; } EL.activate(Math.max(0, Math.min(i, EL.items.length - 1))); };
    EL.applyMaths = function () { if (EL.active >= 0) { EL.activate(EL.active); if (ElecUI.state.cap) ElecUI.run(); } else renderMaths(9, EL); };
    CapBar.register(9, { noun: 'capture', items: function () { return EL.items.map(function (it) { return { ref: it, name: it.name, sub: it.cap.channels.length + ' ch' }; }); }, active: function () { return EL.active; },
      add: function () { $('e_file').click(); }, select: function (i) { EL.activate(i); }, remove: function (i) { EL.remove(i); } });
    EL.load = async function (fs) { for (var i = 0; i < fs.length; i++) await EL.addFile(fs[i]); };
    EL.select = function (i) { EL.activate(i); };
    EL.math = function () { return EL.maths.map(function (m) { return { name: m.name, expr: m.expr }; }); };
    EL.setMath = function (l) { EL.maths = (l || []).map(function (m) { return { name: m.name, expr: m.expr }; }); EL.applyMaths(); };
    EL.extra = function () { return { mode: ElecUI.state.mode, setup: ElecUI.collect() }; };
    EL.setExtra = function (x) { if (!x) return; if (x.mode && x.mode !== ElecUI.state.mode) { $('e_mode').value = x.mode; $('e_mode').dispatchEvent(new Event('change')); } if (x.setup) ElecUI.apply(x.setup); if (ElecUI.state.cap) ElecUI.run(); elSync(); };
    $('e_btnOpen').onclick = function () { $('e_file').click(); }; $('e_btnDemo').onclick = function () { $('e_demo').click(); };
    $('e_btnCsv').onclick = function () { $('e_csv').click(); }; $('e_btnPrint').onclick = function () { window.print(); };
    document.addEventListener('click', function (ev) { if (ev.target.closest && ev.target.closest('#e_run,#e_demo')) setTimeout(elSync, 50); });
    mathCard(9, document.querySelector('#tabElec > aside'), EL); renderMaths(9, EL);
    // shared vehicle: fill the Vehicle box from the banner VIN, and keep the Electronics setup in the vehicle record
    function elVeh() { var v = vehLabel(9), box = $('e_vehicle'); if (box && !box.value && (v.label || v.vin)) { box.value = v.label || v.vin; box.dispatchEvent(new Event('change')); } }
    document.addEventListener('capbar-vin', function () { if (state.tab === 9) elVeh(); });
    $('e_saveSetup').addEventListener('click', function () { var s = ElecUI.collect(), rec = {}; rec[(s.component || 'component') + '|' + s.mode] = s; var cur = (window.DTAVeh ? DTAVeh.get(9).electronics : null) || {}; if (window.DTAVeh && DTAVeh.key(9)) DTAVeh.set({ electronics: Object.assign({}, cur, rec) }, 9); });
    // Settings → Electronics Analysis (read-only list of the built-in suggested limits)
    (function () {
      var rows = [['3-phase current unbalance', 'warn above 5 %, bad above 10 %'], ['3-phase dead-time distortion', 'above 8 %'], ['DC motor commutator segment hump', 'below 75 % weak, above 130 % high (needs fold score above 0.35)'], ['Injector opening vs the others', '\u00b115 %'], ['Inductance event to event', '\u00b115 %'], ['Relay contact resistance', 'above 50 m\u03a9'], ['Relay contact bounces', 'more than 5'], ['Battery cranking dip', 'below 9.6 V'], ['Charging voltage', '13.2\u201315.0 V (rule of thumb, not OEM)'], ['CAN fall/rise ratio', 'above 3 suspect, above 6 both terminators missing'], ['CAN weak node', 'below 1.5 V, below 1.2 V, or more than 15 % below the other nodes']];
      var b = $('e_advBody'); b.className = '';
      b.innerHTML = '<div class="adv-sec"><h3>Suggested limits (built in)</h3><div class="hint" style="margin-bottom:6px"><b>Suggested generic values, not OEM specs.</b> Pass / fail for motors, coils and relays comes from a known-good capture of the same part (Upload Known Good). These limits are fixed in this version.</div><table><tbody>' + rows.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<div class="adv-sec"><h3>Preset</h3><div class="row adv-preset"><button type="button" data-preset="save">Save Preset\u2026</button><button type="button" data-preset="load">Load Preset\u2026</button></div></div>';
    })();

    /* ======================= Upload Known Good (banner) for pages 8 / 9 ======================= */
    if (window.DTAKG) {
      var has0 = DTAKG.has, open0 = DTAKG.open, clear0 = DTAKG.clear;
      DTAKG.has = function (p) { if (p === 8) return !!IgnUI.knownGood.load(); if (p === 9) return !!ElecUI.state.kg; return has0.apply(DTAKG, arguments); };
      // Ignition known-goods are saved per vehicle. Close (page empty) must not delete them; the banner's clear with a capture loaded does.
      DTAKG.clear = function (p) { if (p === 8) { if (IG.items.length) IgnUI.knownGood.clear(); return; } if (p === 9) { $('e_kgClear').click(); return; } return clear0.apply(DTAKG, arguments); };
      DTAKG.open = async function (p) {
        if (p === 9) { $('e_kgFile').click(); return; }
        if (p !== 8) return open0.apply(DTAKG, arguments);
        var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.mat,.csv'; inp.style.display = 'none'; document.body.appendChild(inp);
        inp.onchange = async function () { var f = inp.files[0]; inp.remove(); if (f) await D25.igKgFile(f); }; inp.click();
      };
    }
    D25.igKgFile = async function (f) {
      try { var cap = await readCap(f), S = IgnUI.state, setup = S.setup ? JSON.parse(JSON.stringify(S.setup)) : {}; if (S.setup && S.cap) { var names = {}; S.cap.channels.forEach(function (c) { names[c.key] = c.name; }); setup.roles = {}; cap.channels.forEach(function (c) { var k = Object.keys(names).filter(function (q) { return names[q] === c.name; })[0]; setup.roles[c.key] = k ? S.setup.roles[k] : undefined; }); if (Object.keys(setup.roles).some(function (k) { return !setup.roles[k]; })) delete setup.roles; }
        var r = IGN.analyze(cap, setup); if (!r.coils || !r.coils.length) throw new Error('no coil events found in that capture'); IgnUI.knownGood.saveFrom(r, f.name); return true; }
      catch (e) { if (window.DTAModal) await DTAModal('Known good not loaded', '<p>' + esc(e.message || e) + '</p>', [['OK', true]]); return false; }
    };

    /* ======================= Spectrum card on every page ======================= */
    function capChans(cap, names) { return cap ? cap.channels.filter(function (c) { return c && c.data && c.data.length > 64; }).map(function (c, i) { return { key: c.key || String(i), name: (c.key || '') + (names && names[i] ? ' \u00b7 ' + names[i] : c.name && c.name !== c.key ? ' \u00b7 ' + c.name : ''), data: c.data, fs: 1 / cap.dt, t0: cap.tStart || 0 }; }) : []; }
    function uniformFromXY(t, y) { // resample an unevenly sampled series (scan-tool PIDs, CSV logs) onto an even grid for the FFT
      var n = Math.min(t.length, y.length); if (n < 16) return null; var T = t[n - 1] - t[0]; if (!(T > 0)) return null; var dts = []; for (var i = 1; i < n; i += Math.max(1, Math.floor(n / 2000))) { var d = t[i] - t[i - 1]; if (d > 0) dts.push(d); } dts.sort(function (a, b) { return a - b; }); var dt = dts[dts.length >> 1]; if (!(dt > 0)) return null;
      var m = Math.min(1 << 22, Math.floor(T / dt) + 1), out = new Float32Array(m), k = 0; for (var j = 0; j < m; j++) { var tt = t[0] + j * dt; while (k < n - 2 && t[k + 1] < tt) k++; var a = t[k], b = t[k + 1], ya = +y[k], yb = +y[k + 1]; out[j] = b > a ? ya + (yb - ya) * (tt - a) / (b - a) : ya; if (!isFinite(out[j])) out[j] = j ? out[j - 1] : 0; }
      return { data: out, fs: 1 / dt, t0: t[0] };
    }
    var GET = {
      1: function () { var e = state.files[state.active]; return e ? capChans(e.cap) : []; },
      2: function () { return capChans(K.cap, K.roles); },
      3: function () { var W = window.__W, out = []; (W && W.caps || []).forEach(function (c, ci) { var cap = c.cap || c; capChans(cap).forEach(function (x) { x.key = (ci + 1) + ':' + x.key; x.name = (c.name || cap.fileName || 'capture ' + (ci + 1)) + ' \u00b7 ' + x.name; out.push(x); }); }); return out; },
      4: function () { var T4 = window.__T4; return T4 && T4.cap ? capChans(T4.cap, (T4.roles || []).map(function (r) { return r && r.label || r; })) : []; },
      5: function () { return D25.xyChans(5); }, 6: function () { return D25.xyChans(6); }, 7: function () { return D25.xyChans(7); },
      8: function () { var S = IgnUI.state; return S.cap ? capChans(S.cap, S.cap.channels.map(function (c) { return S.res && S.res.roles[c.key] || ''; })) : []; },
      9: function () { var st = ElecUI.state; return st.cap ? capChans(st.cap) : []; }
    };
    var xyCache = {};
    D25.xyChans = function (p) { // scan-tool PIDs (5), decoded CAN signals + maths (6), CSV columns (7): resampled to an even grid, cached
      var list = [];
      if (p === 5) { var F = window.__F, se = F && F.sessions[F.active]; (se && se.pids || []).forEach(function (q, i) { if (q.t && q.eng && q.t.length >= 32 && typeof q.eng[0] === 'number') list.push({ key: 'P' + i, name: (q.name || q.mnemonic || 'PID ' + i) + (q.unit ? ' [' + q.unit + ']' : ''), t: q.t, y: q.eng, tag: se.fileName }); }); }
      if (p === 6) { var C = window.__C6; (C ? C.signals.concat(C.maths) : []).forEach(function (q) { if (q.t && q.v && q.t.length >= 32) list.push({ key: q.sid, name: q.sid + (q.label ? ' · ' + q.label : ''), t: q.t, y: q.v, tag: q.v.length }); }); }
      if (p === 7) { var V = window.__V, e = V && V.files[V.active]; if (e && e.parsed && e.parsed.t) e.chans.forEach(function (c) { if (c.raw && c.raw.length >= 32 && !c.bool) list.push({ key: 'V' + c.id, name: c.name + (c.unit ? ' [' + c.unit + ']' : ''), t: e.parsed.t, y: c.raw, tag: e.name }); }); }
      return list.map(function (q) { var ck = p + '|' + q.key + '|' + q.tag + '|' + q.y.length, hit = xyCache[ck]; if (!hit) { hit = xyCache[ck] = uniformFromXY(q.t, q.y); } return hit ? { key: q.key, name: q.name, data: hit.data, fs: hit.fs, t0: hit.t0 } : null; }).filter(Boolean);
    };
    var WIN = {
      1: function () { var e = state.files[state.active], c = e && e.res && e.res.cycles && e.res.cycles[state.cycle]; return c ? [c.tS, c.tE] : null; },
      2: function () { return K.res && isFinite(K.res.idleT0) ? [K.res.idleT0, K.res.idleT1] : null; },
      9: function () { var st = ElecUI.state, e = st.res && st.res.events && st.res.events[st.ev]; return e && st.cap ? [e.t0 * (e.t0 > st.cap.n ? st.cap.dt : 1), e.t1 * (e.t1 > st.cap.n ? st.cap.dt : 1)] : null; }
    };
    var WLAB = { 1: 'Selected cycle', 2: 'Steady window (same as Power Balance)', 3: 'Selected window', 4: 'Selected window', 5: 'Selected window', 6: 'Selected window', 7: 'Selected window', 9: 'Selected event' };
    function rpmOf(p) { if (p === 2 && K.res && K.res.speed) return K.res.speed.idleMedian; if (p === 1) { var e = state.files[state.active], c = e && e.res && e.res.cycles && e.res.cycles[state.cycle]; return c ? c.rpm / 1 : null; } return null; }
    function specCard(p, sec, before) {
      var c = document.createElement('div'); c.className = 'card noprint dta-spec'; c.id = 'spec25_' + p; c.innerHTML = '<h2>Spectrum (FFT) <span class="sp"></span><span class="tag">new in 2.5</span></h2><div id="spec25b_' + p + '"></div>';
      if (before) sec.insertBefore(c, before); else sec.appendChild(c);
      D25.specs[p] = SpectrumCard.mount($('spec25b_' + p), { getChannels: GET[p], getWindow: WIN[p] || function () { return null; }, windowLabel: WLAB[p] || 'Selected window', rpm: function () { return rpmOf(p); },
        bands: p === 9 ? null : null });
      return c;
    }
    [1, 2, 3, 4, 5, 6, 7].forEach(function (p) { var sec = document.querySelector('#tab' + p + ' > section'); if (sec) specCard(p, sec, sec.querySelector(':scope > .printonly')); });
    (function () { var sec = document.querySelector('#tabElec > section'); if (sec) specCard(9, sec); })();
    D25.specs[8] = IgnUI.spec;
    var sig = {};
    function capSig(p) { var ch = GET[p] ? GET[p]() : []; return ch.length + ':' + ch.map(function (c) { return c.key + c.data.length; }).join(','); }
    setInterval(function () { var p = state.tab, s = D25.specs[p]; if (!s || !s.refresh) return; var g = capSig(p); if (g !== sig[p]) { sig[p] = g; s.refresh(); } }, 1000);

    /* ======================= Order Spectrum card on CKP CMP Firing ======================= */
    (function () {
      var sec = document.querySelector('#tab2 > section'); if (!sec || !window.OrderSpectrumCard) return;
      var anchor = $('k_pbCard');
      var c = document.createElement('div'); c.className = 'card noprint'; c.id = 'k_ordCard'; c.innerHTML = '<h2>Order Spectrum <span class="sp"></span><span class="tag">new in 2.5</span></h2><div id="k_ordBody"></div>';
      if (anchor) anchor.parentNode.insertBefore(c, anchor.nextSibling); else sec.insertBefore(c, $('spec25_2'));
      var oc = D25.order = OrderSpectrumCard.mount($('k_ordBody'), { getCkpResult: function () { return K.res; }, getCylinders: function () { var r = window.DTAVeh ? DTAVeh.get(2) : {}; return (r && r.cyl) || (K.res && K.res.cyl) || 0; } });
      var last = null; setInterval(function () { if (state.tab !== 2) return; if (K.res !== last) { last = K.res; if (K.res && !K.res.error) { try { oc.refresh(); } catch (e) { console.warn(e); } } } }, 800);
    })();

    // Close page (DTA shell) clears math on every page; on 8 / 9 that is our Math Channels list, and page 9 also drops a demo
    if (window.DTAMath) { var mclr0 = DTAMath.clear; DTAMath.clear = function (p) { if (p === 8) { IG.maths = []; renderMaths(8, IG); } else if (p === 9) { EL.maths = []; renderMaths(9, EL); if (!EL.items.length) { var st = ElecUI.state; st.cap = null; st.res = null; $('e_work').classList.add('hide'); $('e_empty').classList.remove('hide'); $('e_fileInfo').textContent = ''; elSync(); } } return mclr0.apply(this, arguments); }; }

    /* ---------- page shown ---------- */
    D25.shown = function (t) {
      setTimeout(function () { try { window.dispatchEvent(new Event('resize')); } catch (e) { } if (t === 8) igSync(); if (t === 9) { elVeh(); elSync(); } }, 30);
    };
    D25.mem = { ig: IG, el: EL, xy: xyCache };
    D25.clearXY = function (p) { Object.keys(xyCache).forEach(function (k) { if (p == null || k.indexOf(p + '|') === 0) delete xyCache[k]; }); }; // 2.5.1 item 14
  })();

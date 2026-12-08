  /* ======================= TAB 6: CAN ANALYSIS (Controller Area Network) — Phase 1: captured-log import =======================
     SavvyCAN CSV / generic CSV / Vector ASC / PEAK TRC → per-ID stacked cards (left pane, no sideways scrolling), byte / bit-field
     signal plots with × close, decoded packet table, single-line Bus checks bar, unified Math Channels, Advanced Settings.
     Live USB streaming (SavvyCAN-FD-X2, gs_usb) and Grok API analysis are clearly-labelled, disabled Phase 2 stubs. */
  var C6 = window.__C6 = { logs: [], active: -1, sum: null, closed: {}, open: {}, signals: [], maths: [], plots: [], laneSig: '', tblKey: '', seq: 1, range: null };
  (function () {
    var PAL6 = ['#1f4e9c', '#c0392b', '#2a8c3a', '#7a3db8', '#d0621b', '#0891b2', '#be185d', '#6b7280', '#0f766e', '#9a3412', '#4338ca', '#65a30d'];
    function cur() { return C6.logs[C6.active] || null; }
    function err(msg) { var e = $('c_err'); e.classList.toggle('hide', !msg); e.textContent = msg || ''; }
    function f3(v) { if (!isFinite(v)) return '–'; var a = Math.abs(v); return a >= 1000 ? v.toFixed(0) : a >= 100 ? v.toFixed(1) : a >= 1 ? v.toFixed(2) : v.toFixed(3); }
    function readText(f) { if (f && typeof f.text === 'function') return f.text(); return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = function () { rej(r.error || new Error('read failed')); }; r.readAsText(f); }); }
    function multiBus() { return C6.sum && Object.keys(C6.sum.buses).length > 1; }
    function idInfo(key) { return C6.sum && C6.sum.map[key]; }
    function varName(e, suffix) { return 'ID' + e.id.toString(16).toUpperCase() + (multiBus() ? '_BUS' + e.bus : '') + '_' + suffix; }

    /* ---------- loading ---------- */
    C6.parseText = function (text, name) { var log = CAN.parse(text, name, $('c_fmt').value); C6.logs.push(log); C6.activate(C6.logs.length - 1); return log; };
    C6.loadFiles = function (files) {
      files = Array.prototype.slice.call(files || []); if (!files.length) return Promise.resolve([]);
      err(''); var errs = [], ok = [];
      return files.reduce(function (p, f) { return p.then(function () { return readText(f).then(function (txt) { try { var lg = C6.parseText(txt, f.name); lg._src = f; ok.push(lg); } catch (e) { errs.push(f.name + ': ' + (e.message || e)); } }); }); }, Promise.resolve())
        .then(function () { if (errs.length) err(errs.join(' · ')); C6.renderAll(); return ok; })
        .catch(function (e) { err(e.message || String(e)); C6.renderAll(); return ok; });
    };
    C6.activate = function (i) { C6.active = i; C6.signals = []; C6.maths = []; C6.closed = {}; C6.open = {}; C6.tblKey = ''; C6.laneSig = ''; C6.range = null; C6.summarize(); };
    C6.summarize = function () { var l = cur(); C6.sum = l ? CAN.summarize(l, { bitrate: +$('c_baud').value }) : null; };
    C6.close = function () { C6.logs = []; C6.active = -1; C6.sum = null; C6.signals = []; C6.maths = []; C6.closed = {}; C6.open = {}; C6.plots = []; C6.laneSig = ''; C6.tblKey = ''; $('c_plots').innerHTML = ''; $('c_msgTable').innerHTML = ''; $('c_search').value = ''; err(''); C6.renderAll(); };
    $('c_btnOpen').onclick = function () { $('c_fileIn').click(); };
    $('c_fileIn').onchange = function () { C6.loadFiles(this.files); this.value = ''; };
    $('c_btnClose').onclick = function () { C6.close(); };
    $('c_btnPrint').onclick = function () { window.print(); };
    $('c_btnCsv').onclick = function () { var l = cur(); if (!l) return; var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([CAN.toCSV(l, C6.tblKey, C6.sum.t0)], { type: 'text/csv' })); a.download = 'can-analysis_' + String(l.name).replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]+/g, '_') + (C6.tblKey ? '_' + C6.tblKey.replace(/\W+/g, '') : '') + '.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
    $('c_baud').onchange = function () { if (cur()) { C6.summarize(); C6.renderChecks(); C6.renderIds(); } };
    $('c_fmt').onchange = function () { /* applies to the next import */ };
    $('c_tblMax').onchange = function () { C6.renderTable(); };
    $('c_mathDt').onchange = function () { C6.recomputeMaths(); C6.renderMathList(); C6.renderPlots(); };
    $('c_search').oninput = function () { C6.renderIds(); };
    $('c_onlyChg').onchange = function () { C6.renderIds(); };
    $('c_tblId').onchange = function () { C6.tblKey = this.value; C6.renderTable(); };
    CapBar.register(6, { noun: 'log',
      items: function () { return C6.logs.map(function (l) { return { ref: l, name: l.name, sub: (C6.sum && l === cur() ? C6.sum.frames + ' frames' : '') }; }); },
      active: function () { return C6.active; }, add: function () { $('c_fileIn').click(); },
      select: function (i) { C6.activate(i); C6.renderAll(); },
      remove: function (i) { var wasActive = i === C6.active; C6.logs.splice(i, 1); if (!C6.logs.length) { C6.active = -1; C6.sum = null; C6.signals = []; C6.maths = []; C6.plots = []; C6.laneSig = ''; $('c_plots').innerHTML = ''; $('c_msgTable').innerHTML = ''; } else if (wasActive) C6.activate(Math.min(i, C6.logs.length - 1)); else if (i < C6.active) C6.active--; C6.renderAll(); } });
    $('c_files').addEventListener('click', function (ev) { var t = ev.target, i; if ((i = t.getAttribute('data-cfx')) !== null) { CapBar.models[6].remove(+i); return; } var row = t.closest('[data-cfi]'); if (row) { C6.activate(+row.getAttribute('data-cfi')); C6.renderAll(); } });

    /* ---------- bus checks (single-line bar) ---------- */
    C6.renderChecks = function () {
      var s = C6.sum, l = cur(); if (!s) return;
      var loads = Object.keys(s.load).map(function (b) { return (multiBus() ? 'bus ' + b + ' ' : '') + f3(s.load[b]) + '%'; }).join(' / '), warn = l.warnings.length;
      $('c_checksSum').textContent = 'Bus checks — ' + (warn ? '⚠ ' + warn + ' · ' : '✔ ') + s.frames.toLocaleString() + ' frames · ' + s.ids.length + ' IDs · ' + f3(s.duration) + ' s · ' + f3(s.fps) + ' fps · load ≈ ' + loads + ' @ ' + (s.bitrate / 1000) + ' kbps · FD ' + s.fd + ' · ext ' + s.ext + ' · ' + l.format;
      $('c_checksCard').className = 'card chkbar' + (warn ? ' chk-warn' : ' chk-ok');
      function kv(a, b) { return '<div>' + a + '</div><div>' + b + '</div>'; }
      $('c_checks').innerHTML = '<div class="kv">' + kv('File', esc(l.name)) + kv('Format detected', esc(l.format) + ' (time unit ' + esc(l.timeUnit) + ')') + kv('Frames', s.frames.toLocaleString() + ' (' + (s.frames - s.fd).toLocaleString() + ' classic · ' + s.fd.toLocaleString() + ' CAN FD · ' + s.rtr + ' remote)') + kv('Unique IDs', s.ids.length + ' (' + s.ids.filter(function (e) { return e.ext; }).length + ' extended 29-bit)') +
        kv('Duration', f3(s.duration) + ' s (' + f3(s.t0) + ' → ' + f3(s.t1) + ' s in the file)') + kv('Average frame rate', f3(s.fps) + ' frames/s') + Object.keys(s.buses).map(function (b) { return kv('Bus ' + b, s.buses[b].toLocaleString() + ' frames · load ≈ ' + f3(s.load[b]) + ' % @ ' + (s.bitrate / 1000) + ' kbps (estimate, ~15 % stuffing)'); }).join('') +
        kv('Error frames', l.errorFrames || 0) + kv('Parse', l.parseMs + ' ms · ' + (l.bytes / 1e6).toFixed(2) + ' MB text') + '</div>' + l.warnings.map(function (w) { return '<div class="banner" style="margin:6px 0 0">⚠ ' + esc(w) + '</div>'; }).join('');
    };

    /* ---------- ID cards (left pane) ---------- */
    function byteChips(e) {
      var h = '';
      for (var b = 0; b < e.maxLen; b++) { var sid = varName(e, 'B' + b), on = C6.signals.some(function (s) { return s.sid === sid && s.on; }); h += '<label class="c-b' + (e.changing[b] ? ' chg' : '') + '" title="' + (e.changing[b] ? 'changes: ' + e.changes[b] + '× · range ' + e.bmin[b] + '…' + e.bmax[b] : 'constant 0x' + CAN.hex2(e.bmin[b])) + '"><input type="checkbox" data-bk="' + esc(e.key) + '" data-b="' + b + '"' + (on ? ' checked' : '') + '>B' + b + '</label>'; }
      return h || '<span class="hint">no data bytes (remote / empty frames)</span>';
    }
    function card(e) {
      var k = esc(e.key), nChg = e.changing.filter(Boolean).length, ord = $('c_order').value;
      return '<details class="cs-ch c-id" data-key="' + k + '"' + (C6.open[e.key] ? ' open' : '') + '><summary class="cs-sum"><b>' + e.label + '</b><span class="hint cs-lbl">' + (e.ext ? '<span class="cs-tag">EXT</span> ' : '') + (e.fd ? '<span class="cs-tag">FD</span> ' : '') + (multiBus() ? 'bus ' + e.bus + ' · ' : '') + e.count.toLocaleString() + '× · ' + f3(e.rate) + ' Hz · DLC ' + (e.minLen === e.maxLen ? e.maxLen : e.minLen + '–' + e.maxLen) + (nChg ? ' · ' + nChg + ' chg' : '') + '</span><button type="button" class="cs-x" data-idx="' + k + '" title="Close this ID (restore from the ↺ bar above)">×</button></summary>' +
        '<div class="kv" style="margin:4px 0">' + '<div>Frames</div><div>' + e.count.toLocaleString() + '</div><div>Period (median)</div><div>' + f3(e.period * 1000) + ' ms</div><div>Rate</div><div>' + f3(e.rate) + ' Hz</div><div>First → last</div><div>' + f3(e.first - C6.sum.t0) + ' → ' + f3(e.last - C6.sum.t0) + ' s</div></div>' +
        '<div class="hint">Last payload</div><div class="c-hex">' + (e.sample.map(function (b) { return CAN.hex2(b); }).join(' ') || '—') + '</div>' +
        '<div class="hint" style="margin-top:4px">Bytes — tick to plot (orange = changing)</div><div class="c-bytes">' + byteChips(e) + '</div>' +
        '<div class="c-dec"><div class="hint" style="margin-top:6px"><b>Decode a bit-field signal</b></div>' +
        '<div class="row"><label>Start bit</label><input type="number" data-sf="start" value="0" min="0" max="511"><label>Length</label><input type="number" data-sf="len" value="16" min="1" max="52"></div>' +
        '<div class="row"><label>Order</label><select data-sf="order"><option value="intel"' + (ord === 'intel' ? ' selected' : '') + '>Intel (LE)</option><option value="motorola"' + (ord === 'motorola' ? ' selected' : '') + '>Motorola (BE)</option></select><label class="chk"><input type="checkbox" data-sf="signed">signed</label></div>' +
        '<div class="row"><label>Scale</label><input type="number" data-sf="scale" value="1" step="any"><label>Offset</label><input type="number" data-sf="offset" value="0" step="any"></div>' +
        '<div class="row"><input data-sf="name" placeholder="name (optional)" style="flex:1;min-width:0;padding:3px 6px;border:1px solid var(--line);border-radius:6px"><button type="button" data-plot="' + k + '" class="mb-pri">Plot signal</button></div></div>' +
        '<div class="row"><button type="button" data-tbl="' + k + '">Show packets in table</button></div></details>';
    }
    C6.renderIds = function () {
      var s = C6.sum; if (!s) { $('c_chList').innerHTML = ''; return; }
      var q = $('c_search').value.trim().toLowerCase().replace(/^0x/, ''), only = $('c_onlyChg').checked;
      var list = s.ids.filter(function (e) { if (C6.closed[e.key]) return false; if (only && !e.changing.some(Boolean)) return false; return !q || (e.label + ' ' + e.key + ' bus ' + e.bus).toLowerCase().indexOf(q) >= 0; });
      $('c_idCount').textContent = list.length + ' of ' + s.ids.length + ' IDs';
      $('c_chList').innerHTML = list.map(card).join('') || '<div class="hint">No IDs match the filter.</div>';
      var cl = Object.keys(C6.closed).filter(function (k) { return C6.closed[k] && idInfo(k); });
      $('c_closed').innerHTML = cl.length ? '<span class="hint">Closed:</span> ' + cl.map(function (k) { return '<button type="button" data-idr="' + esc(k) + '">↺ ' + idInfo(k).label + '</button>'; }).join('') : ''; $('c_closed').classList.toggle('hide', !cl.length);
      $('c_tblId').innerHTML = '<option value="">All IDs</option>' + s.ids.map(function (e) { return '<option value="' + esc(e.key) + '"' + (e.key === C6.tblKey ? ' selected' : '') + '>' + e.label + (multiBus() ? ' (bus ' + e.bus + ')' : '') + '</option>'; }).join('');
    };
    $('c_chList').addEventListener('toggle', function (ev) { var k = ev.target.getAttribute && ev.target.getAttribute('data-key'); if (k) C6.open[k] = ev.target.open; }, true);
    $('c_chList').addEventListener('change', function (ev) { var t = ev.target, k = t.getAttribute('data-bk'); if (k !== null) C6.toggleByte(k, +t.getAttribute('data-b'), t.checked); });
    $('c_chList').addEventListener('click', function (ev) {
      var t = ev.target, k;
      if ((k = t.getAttribute('data-idx')) !== null) { ev.preventDefault(); C6.closeId(k); return; }
      if ((k = t.getAttribute('data-tbl')) !== null) { C6.tblKey = k; $('c_tblId').value = k; C6.renderTable(); $('c_msgTable').scrollIntoView({ block: 'nearest' }); return; }
      if ((k = t.getAttribute('data-plot')) !== null) { var c = t.closest('[data-key]'), g = function (f) { return c.querySelector('[data-sf="' + f + '"]'); }; C6.addSignal(k, { start: +g('start').value || 0, len: +g('len').value || 8, order: g('order').value, signed: g('signed').checked, scale: g('scale').value === '' ? 1 : +g('scale').value, offset: +g('offset').value || 0 }, g('name').value); }
    });
    $('c_closed').addEventListener('click', function (ev) { var k = ev.target.getAttribute('data-idr'); if (k !== null) { delete C6.closed[k]; C6.renderIds(); } });
    C6.closeId = function (key) { C6.closed[key] = true; C6.signals = C6.signals.filter(function (s) { return s.key !== key; }); C6.recomputeMaths(); C6.renderIds(); C6.renderMathList(); C6.renderPlots(); };

    /* ---------- signals ---------- */
    function sanitize(n) { n = String(n || '').trim().replace(/[^A-Za-z0-9_]/g, '_'); if (!n || /^\d/.test(n)) return ''; return n; }
    function uniq(n) { var taken = {}; C6.signals.concat(C6.maths).forEach(function (s) { taken[s.sid] = 1; }); var b = n, k = 2; while (taken[n]) n = b + '_' + (k++); return n; }
    C6.addSignal = function (key, spec, name, sidForce) {
      var l = cur(), e = idInfo(key); if (!l || !e) return null;
      var sid = sidForce || uniq(sanitize(name) || varName(e, 'S' + spec.start + '_' + spec.len)), r = CAN.signal(l, key, spec, C6.sum.t0);
      var s = { sid: sid, key: key, label: e.label + ' · bits ' + spec.start + '+' + spec.len + ' ' + (spec.order === 'motorola' ? 'BE' : 'LE') + (spec.signed ? ' signed' : '') + (spec.scale !== 1 || spec.offset ? ' ×' + spec.scale + (spec.offset ? ' ' + (spec.offset > 0 ? '+' : '') + spec.offset : '') : ''), spec: spec, t: r.t, v: r.v, color: PAL6[(C6.signals.length + C6.maths.length) % PAL6.length], on: true };
      C6.signals.push(s); C6.afterSignals(); return s;
    };
    C6.toggleByte = function (key, b, on) {
      var e = idInfo(key); if (!e) return null; var sid = varName(e, 'B' + b), ex = C6.signals.filter(function (s) { return s.sid === sid; })[0];
      if (!on) { if (ex) { C6.signals.splice(C6.signals.indexOf(ex), 1); C6.afterSignals(); } return null; }
      if (ex) { ex.on = true; C6.afterSignals(); return ex; }
      var s = C6.addSignal(key, CAN.byteSpec(b, 1, 'intel'), '', sid); if (s) s.label = e.label + ' · byte B' + b + ' (raw 0–255)'; C6.renderPlots(); return s;
    };
    C6.afterSignals = function () { C6.recomputeMaths(); C6.mb.refresh(); C6.renderMathList(); C6.renderPlots(); };
    C6.closeLane = function (sid) { var s = C6.signals.filter(function (x) { return x.sid === sid; })[0]; if (s) { C6.signals.splice(C6.signals.indexOf(s), 1); C6.recomputeMaths(); C6.renderIds(); C6.mb.refresh(); C6.renderMathList(); C6.renderPlots(); return; } var m = C6.maths.filter(function (x) { return x.sid === sid; })[0]; if (m) { m.on = false; C6.renderMathList(); C6.renderPlots(); } };

    /* ---------- math channels (unified builder; signals resampled with zero-order hold onto a common grid) ---------- */
    function gridFor(ids) {
      var src = C6.signals.filter(function (s) { return ids[s.sid]; }).concat(C6.maths.filter(function (m) { return ids[m.sid] && m.v; }));
      var t0 = Infinity, t1 = -Infinity, per = Infinity;
      src.forEach(function (s) { var t = s.t || s.xs; if (!t.length) return; t0 = Math.min(t0, t[0]); t1 = Math.max(t1, t[t.length - 1]); if (s.t && s.t.length > 2) per = Math.min(per, (s.t[s.t.length - 1] - s.t[0]) / (s.t.length - 1)); });
      if (!isFinite(t0)) { t0 = 0; t1 = C6.sum ? C6.sum.duration : 1; per = 0.01; }
      var sel = $('c_mathDt').value, dt = sel === 'auto' ? (isFinite(per) && per > 0 ? per : 0.01) : +sel; dt = Math.max(1e-4, dt);
      var n = Math.max(2, Math.floor((t1 - t0) / dt) + 1); if (n > 2e6) { dt = (t1 - t0) / 2e6; n = 2e6 + 1; }
      return { t0: t0, dt: dt, n: n };
    }
    function computeMath(m, upto) {
      var ast = WS.parse(m.expr), used = WS.idents(ast), g = gridFor(used), vars = {};
      C6.signals.forEach(function (s) { if (used[s.sid]) vars[s.sid] = CAN.zoh(s.t, s.v, g.t0, g.dt, g.n); });
      for (var i = 0; i < upto; i++) { var p = C6.maths[i]; if (used[p.sid] && p.v) vars[p.sid] = CAN.zoh(p.xs, p.v, g.t0, g.dt, g.n); }
      var out = WS.evaluate(ast, { n: g.n, dt: g.dt, t0: g.t0, vars: vars }); if (!out || out.length === undefined) out = new Float32Array(g.n).fill(+out);
      var xs = new Float64Array(g.n); for (i = 0; i < g.n; i++) xs[i] = g.t0 + i * g.dt; m.xs = xs; m.v = out instanceof Float32Array || out instanceof Float64Array ? out : Float32Array.from(out); m.grid = g; m.err = '';
    }
    C6.recomputeMaths = function () { C6.maths.forEach(function (m, i) { try { computeMath(m, i); } catch (e) { m.err = e.message || String(e); m.v = null; } }); };
    C6.addMath = function (name, expr, label) {
      if (!cur()) return null; var m = { sid: uniq(sanitize(name) || 'M' + C6.seq), expr: String(expr).trim(), label: label || String(expr).trim(), color: PAL6[(C6.signals.length + C6.maths.length + 3) % PAL6.length], on: true };
      try { computeMath(m, C6.maths.length); } catch (e) { C6.mb.setErr((e.message || String(e))); return null; }
      C6.seq++; C6.maths.push(m); C6.mb.setErr(''); C6.mb.el('name').value = ''; C6.mb.refresh(); C6.renderMathList(); C6.renderPlots(); return m;
    };
    C6.mb = MB.create($('mBuilder6'), { what: 'Signal', prefix: 'c_m', exprPlaceholder: 'e.g. ID7E8_B3 * 256 + ID7E8_B4',
      getVars: function () { return C6.signals.map(function (s) { return { id: s.sid, label: s.label }; }).concat(C6.maths.map(function (m) { return { id: m.sid, label: m.label }; })); },
      preview: function (x) { var m = { sid: '__preview', expr: x }; computeMath(m, C6.maths.length); return { y: m.v, t0: m.grid.t0, dt: m.grid.dt }; },
      onSimple: function (sp) { C6.addMath(sp.name, MB.exprOf(sp), MB.labelOf(sp)); },
      onExpr: function (name, x) { C6.addMath(name, x, x); } });
    $('c_m_preset').innerHTML = [['', '— preset —'], ['A * 256 + B', '16-bit word (A·256 + B)'], ['(A * 256 + B) / 4', 'OBD-II RPM ((A·256 + B) / 4)'], ['A - 40', 'Temperature (A − 40 °C)'], ['A * 100 / 255', 'Percent (A · 100 / 255)'], ['ddt(A)', 'd/dt'], ['movavg(A, 100)', 'Moving average (100 ms)']].map(function (p) { return '<option value="' + esc(p[0]) + '">' + esc(p[1]) + '</option>'; }).join('');
    $('c_m_preset').onchange = function () { var v = this.value; this.value = ''; if (!v) return; var ids = C6.signals.map(function (s) { return s.sid; }), a = ids[0] || 'A', b = ids[1] || a; $('c_m_expr').value = v.replace(/\bA\b/g, a).replace(/\bB\b/g, b); C6.mb.openAdv(true); };
    C6.renderMathList = function () {
      $('c_mList').innerHTML = C6.maths.map(function (m, i) { return '<div class="cs-ch" style="border-left:3px solid ' + m.color + '"><div class="row" style="margin:2px 0"><input type="checkbox" data-cmon="' + i + '"' + (m.on ? ' checked' : '') + '><b>' + esc(m.sid) + '</b><span class="hint cs-lbl" title="' + esc(m.expr) + '">' + esc(m.label) + '</span><button type="button" class="cs-x" data-cmx="' + i + '" title="Remove">×</button></div>' + (m.err ? '<div class="hint flag">' + esc(m.err) + '</div>' : '<div class="hint">' + (m.grid ? m.grid.n.toLocaleString() + ' pts @ ' + f3(m.grid.dt * 1000) + ' ms (ZOH)' : '') + '</div>') + '</div>'; }).join('');
    };
    $('c_mList').addEventListener('change', function (ev) { var i = ev.target.getAttribute('data-cmon'); if (i !== null) { C6.maths[+i].on = ev.target.checked; C6.renderPlots(); } });
    $('c_mList').addEventListener('click', function (ev) { var i = ev.target.getAttribute('data-cmx'); if (i !== null) { C6.maths.splice(+i, 1); C6.recomputeMaths(); C6.mb.refresh(); C6.renderMathList(); C6.renderPlots(); } });

    /* ---------- plots ---------- */
    function lanes() { return C6.signals.filter(function (s) { return s.on; }).map(function (s) { return { sid: s.sid, xs: s.t, ys: s.v, color: s.color, label: s.label, math: false }; }).concat(C6.maths.filter(function (m) { return m.on && m.v; }).map(function (m) { return { sid: m.sid, xs: m.xs, ys: m.v, color: m.color, label: 'math: ' + m.label, math: true }; })); }
    function valAt(xs, ys, x) { var lo = 0, hi = xs.length - 1; if (hi < 0 || x < xs[0]) return NaN; while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid - 1; } return ys[lo]; }
    C6.tip = function (x) { return ['t = ' + x.toFixed(4) + ' s'].concat(lanes().map(function (l) { return l.sid + ': ' + f3(valAt(l.xs, l.ys, x)); })).join('\n'); };
    C6.renderPlots = function () {
      var L = lanes(), s = C6.sum, sig = L.map(function (l) { return l.sid + l.color; }).join(','), view = C6.plots.length && C6.plots[0].view ? C6.plots[0].view.slice() : null;
      $('c_plotEmpty').classList.toggle('hide', !!L.length); $('c_plotInfo').textContent = L.length ? L.length + ' lane' + (L.length > 1 ? 's' : '') + ' · linked zoom' : '';
      if (!s) { $('c_plots').innerHTML = ''; C6.plots = []; C6.laneSig = ''; return; }
      if (sig !== C6.laneSig) {
        $('c_plots').innerHTML = ''; C6.plots = [];
        L.forEach(function (l, i) {
          var wrap = document.createElement('div'); wrap.className = 'c-lane'; wrap.setAttribute('data-lane', l.sid);
          wrap.innerHTML = '<div class="hint" style="margin:4px 0 -22px 66px;position:relative;z-index:2;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><button class="f-lx" data-sx="' + esc(l.sid) + '" title="Close this waveform">×</button><b style="color:' + l.color + '">' + esc(l.sid) + '</b> ' + esc(l.label) + '</div>';
          $('c_plots').appendChild(wrap);
          C6.plots.push(new Plot(wrap, { height: 130 + (i === L.length - 1 ? 18 : 0), tip: function (x) { return C6.tip(x); }, onView: function (v) { C6.range = v; } }));
        });
        C6.plots.forEach(function (p) { p.links = C6.plots.filter(function (q) { return q !== p; }); }); C6.laneSig = sig;
      }
      L.forEach(function (l, i) { var p = C6.plots[i]; p.data = { xMin: 0, xMax: Math.max(1e-6, s.duration), series: [{ xs: l.xs, ys: l.ys, color: l.color, width: 1.3 }], noX: i !== L.length - 1, xLabel: i === L.length - 1 ? 'time from first frame (s)' : '', keepView: true }; if (view) p.view = view.slice(); p.draw(); });
    };
    $('c_plots').addEventListener('click', function (ev) { var k = ev.target.getAttribute('data-sx'); if (k) C6.closeLane(k); });

    /* ---------- decoded packet table ---------- */
    C6.renderTable = function () {
      var l = cur(), s = C6.sum; if (!l) { $('c_msgTable').innerHTML = ''; $('c_tblInfo').textContent = ''; return; }
      var fr = l.frames, max = +$('c_tblMax').value || 500, rows = [], tot = 0, FL = CAN.FL;
      for (var i = 0; i < fr.n; i++) { if (C6.tblKey && CAN.keyOf(fr, i) !== C6.tblKey) continue; tot++; if (rows.length < max) rows.push(i); }
      var h = '<table><thead><tr><th>#</th><th>Time (s)</th>' + (multiBus() ? '<th>Bus</th>' : '') + '<th>ID</th><th>Type</th><th>Dir</th><th>DLC</th><th style="text-align:left">Data (hex)</th></tr></thead><tbody>';
      h += rows.map(function (i) { var f = fr.fl[i]; return '<tr><td>' + (i + 1) + '</td><td>' + (fr.t[i] - s.t0).toFixed(6) + '</td>' + (multiBus() ? '<td>' + fr.bus[i] + '</td>' : '') + '<td><b>' + CAN.fmtId(fr.id[i], f & FL.EXT) + '</b></td><td>' + (f & FL.FD ? 'FD' + (f & FL.BRS ? '+BRS' : '') : 'CAN') + (f & FL.EXT ? ' ext' : '') + (f & FL.RTR ? ' RTR' : '') + '</td><td>' + (f & FL.TX ? 'Tx' : 'Rx') + '</td><td>' + fr.len[i] + '</td><td class="c-hex" style="text-align:left;white-space:normal">' + CAN.dataHex(fr, i) + '</td></tr>'; }).join('');
      $('c_msgTable').innerHTML = h + '</tbody></table>';
      $('c_tblInfo').textContent = 'Showing ' + rows.length.toLocaleString() + ' of ' + tot.toLocaleString() + ' frames' + (C6.tblKey ? ' for ' + (idInfo(C6.tblKey) ? idInfo(C6.tblKey).label : C6.tblKey) : '') + ' · Export CSV saves all of them.';
    };

    /* ---------- render ---------- */
    C6.renderFiles = function () { CapBar.refresh(6); $('c_files').innerHTML = C6.logs.map(function (l, i) { return '<div class="file' + (i === C6.active ? ' on' : '') + '" data-cfi="' + i + '"><span class="nm" title="' + esc(l.name) + '">' + esc(l.name) + '</span><span class="hint">' + esc(l.format) + ' · ' + l.frames.n.toLocaleString() + '</span><button data-cfx="' + i + '" title="Remove">×</button></div>'; }).join(''); var l = cur(); $('c_logInfo').textContent = l ? l.parseMs + ' ms parse' : ''; };
    C6.renderAll = function () {
      var has = !!cur(); ['c_logCard', 'c_idCard', 'c_mathCard', 'c_checksCard'].forEach(function (id) { $(id).classList.toggle('hide', !has); });
      $('c_empty').classList.toggle('hide', has); $('c_workspace').classList.toggle('hide', !has);
      ['c_btnClose', 'c_btnCsv', 'c_btnPrint'].forEach(function (id) { $(id).disabled = !has && id !== 'c_btnClose' || (id === 'c_btnClose' && !C6.logs.length); });
      C6.renderFiles(); C6.mb.refresh();
      if (!has) { $('c_chList').innerHTML = ''; $('c_mList').innerHTML = ''; C6.renderPlots(); C6.renderTable(); return; }
      C6.renderChecks(); C6.renderIds(); C6.renderMathList(); C6.renderPlots(); C6.renderTable();
    };
    C6.render = function () { if (cur()) C6.renderPlots(); };
    C6.renderAll();
  })();

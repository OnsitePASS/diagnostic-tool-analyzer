  /* ======================= CSV VIEWER (page 7): scan-tool / data-log CSV files ======================= */
  (function () {
    var PAL7 = ['#1f4e9c', '#c0392b', '#2a8c3a', '#7a3db8', '#d0621b', '#0891b2', '#be185d', '#6b7280', '#0f766e', '#9a3412', '#4338ca', '#65a30d'];
    var V = window.__V = { files: [], active: -1, plots: [], sig: '', editing: null, seq: 1 };
    var FNS_LOW = {}; Object.keys(WS.FNS || {}).forEach(function (k) { FNS_LOW[k.toLowerCase()] = 1; }); ['if', 'and', 'or', 'not', 'min', 'max'].forEach(function (k) { FNS_LOW[k] = 1; });
    function cur() { return V.files[V.active] || null; }
    function f3(v) { if (v !== v || !isFinite(v)) return '–'; var a = Math.abs(v); return a >= 1000 ? v.toFixed(0) : a >= 100 ? v.toFixed(1) : a >= 1 ? v.toFixed(2) : v.toFixed(3); }
    function err(msg) { var e = $('v_err'); e.classList.toggle('hide', !msg); e.innerHTML = msg || ''; }
    function readText(f) { if (f && typeof f.text === 'function') return f.text(); return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = function () { rej(r.error || new Error('read failed')); }; r.readAsText(f); }); }
    function opts() { var d = $('v_delim').value, tc = $('v_timeCol').value; return { delim: d === 'auto' ? undefined : d, timeCol: tc === 'auto' ? undefined : +tc, reservedFns: FNS_LOW }; }

    /* ---------- loading ---------- */
    function build(file, text, name) {
      var p = CSVV.parse(text, name, opts()), e = { file: file, name: name, text: null, parsed: p, chans: [], derived: [], view: null, seq: 1 };
      p.cols.forEach(function (c, i) { e.chans.push({ id: c.id, name: c.name, unit: c.unit, raw: c.data, on: i < 6 || p.cols.length <= 8, color: PAL7[i % PAL7.length], gain: 1, off: 0, bool: c.bool, cache: null }); });
      return e;
    }
    V.addFiles = async function (list) {
      err(''); var errs = [], added = false; busy(true); await tick();
      for (var i = 0; i < list.length; i++) {
        var f = list[i];
        try { var txt = await readText(f), e = build(f, txt, f.name); V.files.push(e); V.active = V.files.length - 1; added = true; }
        catch (ex) { console.warn(ex); errs.push('<b>' + esc(f.name) + '</b>: ' + esc(ex.message || ex)); }
      }
      if (errs.length) err(errs.join('<br>')); busy(false); V.renderAll(); return added;
    };
    V.select = function (i) { if (!V.files[i]) return; V.saveView(); V.active = i; V.editing = null; V.renderAll(); };
    V.remove = function (i) { if (!V.files[i]) return; var wasActive = i === V.active; V.files.splice(i, 1); if (!V.files.length) V.active = -1; else if (wasActive) V.active = Math.min(i, V.files.length - 1); else if (i < V.active) V.active--; V.editing = null; V.renderAll(); };
    V.saveView = function () { var e = cur(); if (e && V.plots.length && V.plots[0].view) e.view = V.plots[0].view.slice(); };
    CapBar.register(7, { noun: 'CSV file',
      items: function () { return V.files.map(function (e) { return { ref: e, name: e.name, sub: e.parsed.n.toLocaleString() + ' rows · ' + e.parsed.cols.length + ' channels' }; }); },
      active: function () { return V.active; }, add: function () { $('v_fileIn').click(); },
      select: function (i) { V.select(i); }, remove: function (i) { V.remove(i); } });
    $('v_btnOpen').onclick = $('v_drop').onclick = function () { $('v_fileIn').click(); };
    $('v_fileIn').onchange = function () { if (this.files.length) V.addFiles(Array.from(this.files)); this.value = ''; };
    ['v_delim', 'v_timeCol'].forEach(function (id) { $(id).onchange = function () { V.reparse(); }; });
    V.reparse = async function () { var e = cur(); if (!e) return; try { var txt = await readText(e.file), n = build(e.file, txt, e.name); n.derived = []; V.files[V.active] = n; err(''); } catch (ex) { err(esc(ex.message || ex)); } V.renderAll(); };

    /* ---------- effective data (scale / offset), even grid for math ---------- */
    function eff(c) { var key = c.gain + '|' + c.off; if (c.cache && c.cache.key === key) return c.cache.v; var v; if (c.gain === 1 && c.off === 0) v = c.raw; else { v = new Float64Array(c.raw.length); for (var i = 0; i < v.length; i++) v[i] = c.raw[i] * c.gain + c.off; } c.cache = { key: key, v: v }; return v; }
    function grid(e) {
      var p = e.parsed, t = p.t, n0 = t.length, dt = p.time.dt > 0 ? p.time.dt : 1, t0 = t[0], t1 = t[n0 - 1];
      if (!(t1 > t0)) { t0 = 0; dt = 1; t1 = n0 - 1; }
      var n = Math.max(2, Math.floor((t1 - t0) / dt + 1e-9) + 1); if (n > 2e6) { dt = (t1 - t0) / 2e6; n = 2e6 + 1; }
      var aligned = !p.time.uneven && n === n0; if (aligned) { for (var i = 0; i < n0; i += Math.max(1, n0 >> 8)) if (Math.abs(t[i] - (t0 + i * dt)) > dt * 1e-3) { aligned = false; break; } }
      var g = e._grid; if (g && g.n === n && g.dt === dt && g.t0 === t0) return g;
      var xs = new Float64Array(n); for (var k = 0; k < n; k++) xs[k] = t0 + k * dt; return (e._grid = { t0: t0, dt: dt, n: n, xs: xs, aligned: aligned });
    }
    function gridVar(e, c) { var g = grid(e); return g.aligned ? eff(c) : CSVV.resample(eff(c), e.parsed.t, g.dt, g.t0, g.n); }
    function allVars(e) { return e.chans.map(function (c) { return { id: c.id, label: c.name + (c.unit ? ' [' + c.unit + ']' : '') }; }).concat(e.derived.map(function (d) { return { id: d.id, label: 'ƒ ' + d.label }; })); }
    function takenIds(e, except) { var t = {}; e.chans.forEach(function (c) { t[c.id.toLowerCase()] = 1; }); e.derived.forEach(function (d) { if (d.id !== except) t[d.id.toLowerCase()] = 1; }); return t; }
    function compute(e, d, upto) {
      var ast = WS.parse(d.expr), used = WS.idents(ast), g = grid(e), vars = {};
      e.chans.forEach(function (c) { if (used[c.id]) vars[c.id] = gridVar(e, c); });
      for (var i = 0; i < upto; i++) { var q = e.derived[i]; if (used[q.id] && q.ys) vars[q.id] = q.ys; }
      var out = WS.evaluate(ast, { n: g.n, dt: g.dt, t0: g.t0, vars: vars }); if (!out || out.length === undefined) out = new Float64Array(g.n).fill(+out);
      d.ys = out instanceof Float64Array ? out : Float64Array.from(out); d.xs = g.xs; d.err = '';
    }
    V.recompute = function () { var e = cur(); if (!e) return; e.derived.forEach(function (d, i) { try { compute(e, d, i); } catch (ex) { d.err = ex.message || String(ex); d.ys = null; } }); };
    V.addDerived = function (name, expr, label, opt) {
      var e = cur(); if (!e) return null; opt = opt || {}; expr = String(expr).trim(); var ed = V.editing && e.derived.filter(function (x) { return x.id === V.editing; })[0];
      var taken = takenIds(e, ed && ed.id), id = ed && !name ? ed.id : CSVV.alias(name || 'M' + (e.seq), taken, FNS_LOW);
      var d = { id: id, expr: expr, label: label || expr, on: true, color: ed ? ed.color : PAL7[(e.chans.length + e.derived.length) % PAL7.length], ys: null, xs: null, err: '' };
      var idx = ed ? e.derived.indexOf(ed) : e.derived.length;
      try { compute(e, d, idx); } catch (ex) { V.mb.setErr(ex.message || String(ex)); return null; }
      if (ed) e.derived[idx] = d; else { e.derived.push(d); e.seq++; }
      V.editing = null; V.mb.setErr(''); V.mb.el('name').value = ''; V.recompute(); V.mb.refresh(); V.renderAll(true); return d;
    };
    V.removeDerived = function (id) { var e = cur(); if (!e) return; e.derived = e.derived.filter(function (d) { return d.id !== id; }); if (V.editing === id) V.editing = null; V.recompute(); V.mb.refresh(); V.renderAll(true); };
    V.editDerived = function (id) { var e = cur(), d = e && e.derived.filter(function (x) { return x.id === id; })[0]; if (!d) return; V.editing = id; V.mb.el('expr').value = d.expr; V.mb.el('name').value = d.id; V.mb.openAdv(true); V.mb.liveCheck(); V.renderAll(true); };

    var COMMON7 = [
      ['MAP: kPa to psi', 'A * 0.145038', 'A = MAP in kPa (pick your MAP channel as the first channel). Result is psi.'],
      ['MAP: kPa to inHg', 'A * 0.2953', 'A = MAP in kPa. Result is inches of mercury.'],
      ['Boost: MAP kPa minus 101.3 (kPa gauge)', 'A - 101.3', 'A = absolute MAP in kPa. Positive = boost, negative = vacuum.'],
      ['Lambda to AFR (gasoline, 14.7)', 'A * 14.7', 'A = lambda. For E85 use 9.76, diesel 14.5.'],
      ['AFR to lambda (gasoline, 14.7)', 'A / 14.7', 'A = air-fuel ratio.'],
      ['Smooth RPM (200 ms average)', 'movavg(A, 200)', 'A = RPM. Raise the milliseconds for more smoothing.'],
      ['RPM acceleration (rpm per second)', 'ddt(movavg(A, 100), 100)', 'How fast RPM is climbing or falling, after a 100 ms smooth.'],
      ['°F to °C', '(A - 32) / 1.8', 'A = temperature in °F.'],
      ['°C to °F', 'A * 1.8 + 32', 'A = temperature in °C.'],
      ['Total fuel trim (short + long term)', 'A + B', 'A = STFT, B = LTFT (percent).'],
      ['Throttle opening change per second', 'ddt(movavg(A, 100), 100)', 'A = TPS (%). Large positive = throttle stabbed.'],
      ['Spark advance, smoothed', 'movavg(A, 100)', 'A = spark advance in degrees.'],
      ['Moving RMS of A (50 ms)', 'rms(A, 50)', 'Effective value over a sliding window.'],
      ['Low-pass A at 5 Hz (noise out)', 'lowpass(A, 5)', 'Needs an even sample rate — uneven logs are re-sampled first.'],
      ['High-pass A at 0.5 Hz (drift out)', 'highpass(A, 0.5)', 'Keeps only the fast changes.'],
      ['Percent of A against B', 'A / B * 100', 'For example load as a percent of a limit.']
    ];
    V.mb = MB.create($('mBuilder7'), { what: 'Channel', prefix: 'v_m', exprPlaceholder: 'e.g. Engine_RPM * 0.5 + MAP', extraCommon: COMMON7,
      getVars: function () { var e = cur(); return e ? allVars(e) : []; },
      preview: function (x) { var e = cur(), d = { id: '__preview', expr: x }; compute(e, d, e.derived.length); var g = grid(e); return { y: d.ys, t0: g.t0, dt: g.dt }; },
      onSimple: function (sp) { V.addDerived(sp.name, MB.exprOf(sp), MB.labelOf(sp)); },
      onExpr: function (name, x) { V.addDerived(name, x, x); } });
    V.mb.el('preset').innerHTML = [['', '— preset —'], ['A * 0.145038', 'kPa to psi'], ['A * 1.8 + 32', '°C to °F'], ['(A - 32) / 1.8', '°F to °C'], ['A * 14.7', 'Lambda to AFR'], ['movavg(A, 200)', 'Smooth (200 ms)'], ['ddt(A)', 'Rate of change']].map(function (p) { return '<option value="' + esc(p[0]) + '">' + esc(p[1]) + '</option>'; }).join('');
    V.mb.el('preset').onchange = function () { var v = this.value; this.value = ''; if (!v) return; var vs = cur() ? allVars(cur()) : [], a = vs[0] ? vs[0].id : 'A'; V.mb.el('expr').value = v.replace(/\bA\b/g, a); V.mb.openAdv(true); V.mb.liveCheck(); };

    /* ---------- channel list ---------- */
    function stats(a) { var lo = Infinity, hi = -Infinity, n = a.length, st = Math.max(1, Math.floor(n / 50000)); for (var i = 0; i < n; i += st) { var v = a[i]; if (v === v && isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } } return [lo, hi]; }
    V.renderChList = function () {
      var e = cur(), q = ($('v_filter').value || '').toLowerCase(), h = '';
      e.chans.forEach(function (c) {
        if (q && (c.id + ' ' + c.name).toLowerCase().indexOf(q) < 0) return; var s = c._st || (c._st = stats(c.raw));
        h += '<div class="cs-ch v-ch" style="border-left:3px solid ' + c.color + '" data-vid="' + esc(c.id) + '"><div class="row" style="margin:2px 0"><input type="checkbox" data-von="' + esc(c.id) + '"' + (c.on ? ' checked' : '') + ' title="Plot this channel"><b>' + esc(c.id) + '</b><span class="hint cs-lbl" title="' + esc(c.name + (c.unit ? ' [' + c.unit + ']' : '')) + '">' + esc(c.name) + (c.unit ? ' [' + esc(c.unit) + ']' : '') + '</span></div>' +
          '<div class="row" style="margin:2px 0;gap:4px"><span class="hint">' + f3(s[0]) + ' … ' + f3(s[1]) + '</span><span class="sp"></span><label class="hint" title="Multiply this channel (scale / gain)">Scale <input type="number" step="any" value="' + c.gain + '" data-vg="' + esc(c.id) + '" style="width:62px"></label><label class="hint" title="Add this to the channel (offset)">Offset <input type="number" step="any" value="' + c.off + '" data-vo="' + esc(c.id) + '" style="width:62px"></label></div></div>';
      });
      e.derived.forEach(function (d) {
        if (q && (d.id + ' ' + d.label).toLowerCase().indexOf(q) < 0) return;
        h += '<div class="cs-ch v-ch" style="border-left:3px solid ' + d.color + '" data-vid="' + esc(d.id) + '"><div class="row" style="margin:2px 0"><input type="checkbox" data-von="' + esc(d.id) + '"' + (d.on ? ' checked' : '') + ' title="Plot this channel"><b>ƒ ' + esc(d.id) + '</b><span class="hint cs-lbl" title="' + esc(d.expr) + '">' + esc(d.label) + '</span><button type="button" class="cs-x" data-ved="' + esc(d.id) + '" title="Edit this math channel (opens it in the Advanced formula box)">✎</button><button type="button" class="cs-x" data-vdel="' + esc(d.id) + '" title="Remove this math channel">×</button></div>' + (d.err ? '<div class="hint flag">' + esc(d.err) + '</div>' : '<div class="hint">' + esc(d.expr) + '</div>') + '</div>';
      });
      $('v_chList').innerHTML = h; var onN = e.chans.filter(function (c) { return c.on; }).length + e.derived.filter(function (d) { return d.on; }).length;
      $('v_chCount').textContent = onN + ' of ' + (e.chans.length + e.derived.length) + ' shown';
      $('v_mNote').textContent = V.editing ? 'Editing ƒ ' + V.editing + ' — press “Add formula” to replace it.' : '';
    };
    $('v_chList').addEventListener('change', function (ev) {
      var t = ev.target, e = cur(), id;
      if ((id = t.getAttribute('data-von')) !== null) { var o = e.chans.concat(e.derived).filter(function (x) { return x.id === id; })[0]; if (o) o.on = t.checked; V.renderPlots(); $('v_chCount').textContent = (e.chans.filter(function (c) { return c.on; }).length + e.derived.filter(function (d) { return d.on; }).length) + ' of ' + (e.chans.length + e.derived.length) + ' shown'; return; }
      var gid = t.getAttribute('data-vg'), oid = t.getAttribute('data-vo'); if (gid === null && oid === null) return;
      var c = e.chans.filter(function (x) { return x.id === (gid || oid); })[0]; if (!c) return; var v = parseFloat(t.value); if (!isFinite(v)) v = gid !== null ? 1 : 0; if (gid !== null) c.gain = v; else c.off = v; c._st = null; V.recompute(); V.renderAll(true);
    });
    $('v_chList').addEventListener('click', function (ev) { var t = ev.target, id; if ((id = t.getAttribute('data-vdel')) !== null) V.removeDerived(id); else if ((id = t.getAttribute('data-ved')) !== null) V.editDerived(id); });
    $('v_selAll').onclick = function () { var e = cur(); if (!e) return; e.chans.concat(e.derived).forEach(function (c) { c.on = true; }); V.renderAll(true); };
    $('v_selNone').onclick = function () { var e = cur(); if (!e) return; e.chans.concat(e.derived).forEach(function (c) { c.on = false; }); V.renderAll(true); };
    $('v_filter').oninput = function () { if (cur()) V.renderChList(); };
    $('v_view').onchange = function () { V.renderPlots(); };

    /* ---------- plots ---------- */
    function lanes(e) {
      var L = []; e.chans.forEach(function (c) { if (c.on) L.push({ id: c.id, label: c.name + (c.unit ? ' [' + c.unit + ']' : ''), unit: c.unit, color: c.color, xs: e.parsed.t, ys: eff(c) }); });
      e.derived.forEach(function (d) { if (d.on && d.ys) L.push({ id: 'ƒ ' + d.id, label: d.label, unit: '', color: d.color, xs: d.xs, ys: d.ys, math: true }); }); return L;
    }
    function valAt(xs, ys, x) { var lo = 0, hi = xs.length - 1; if (hi < 0 || x < xs[0]) return NaN; while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid - 1; } return ys[lo]; }
    V.renderPlots = function () {
      var e = cur(); if (!e) return; var L = lanes(e), host = $('v_plots'), mode = $('v_view').value, p = e.parsed, xl = p.time.col >= 0 ? 'time (s)' : 'sample index';
      var view = V.plots.length && V.plots[0].view ? V.plots[0].view.slice() : (e.view ? e.view.slice() : null), sig = mode + '|' + L.map(function (l) { return l.id + l.color; }).join(',') + '|' + V.active;
      $('v_plotEmpty').classList.toggle('hide', !!L.length); $('v_plotInfo').textContent = L.length ? L.length + ' channel' + (L.length > 1 ? 's' : '') + (mode === 'stack' ? ' · linked zoom' : ' · overlay, each scaled 0–1') : '';
      var tAll = p.t, xMin = tAll[0], xMax = tAll[tAll.length - 1]; e.derived.forEach(function (d) { if (d.xs && d.on) { xMin = Math.min(xMin, d.xs[0]); xMax = Math.max(xMax, d.xs[d.xs.length - 1]); } }); if (!(xMax > xMin)) xMax = xMin + 1;
      function tip(x) { return [(p.time.col >= 0 ? 't' : 'sample') + ' = ' + x.toFixed(4)].concat(L.map(function (l) { return l.id + ': ' + f3(valAt(l.xs, l.ys, x)) + (l.unit ? ' ' + l.unit : ''); })).join('\n'); }
      if (sig !== V.sig) {
        host.innerHTML = ''; V.plots = [];
        if (mode === 'overlay') { var w = document.createElement('div'); host.appendChild(w); V.plots.push(new Plot(w, { height: 380, tip: tip })); }
        else L.forEach(function (l, i) {
          var wrap = document.createElement('div'); wrap.className = 'c-lane'; wrap.setAttribute('data-lane', l.id);
          wrap.innerHTML = '<div class="hint" style="margin:4px 0 -22px 66px;position:relative;z-index:2;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><b style="color:' + l.color + '">' + esc(l.id) + '</b> ' + esc(l.label) + '</div>';
          host.appendChild(wrap); V.plots.push(new Plot(wrap, { height: 120 + (i === L.length - 1 ? 18 : 0), tip: tip }));
        });
        V.plots.forEach(function (q) { q.links = V.plots.filter(function (o) { return o !== q; }); }); V.sig = sig;
      }
      if (mode === 'overlay') {
        var ser = L.map(function (l) { var s = stats(l.ys), lo = s[0], sp = (s[1] - s[0]) || 1, ny = new Float64Array(l.ys.length); for (var i = 0; i < ny.length; i++) ny[i] = (l.ys[i] - lo) / sp; return { xs: l.xs, ys: ny, color: l.color, width: 1.3 }; });
        if (V.plots[0]) { V.plots[0].data = { xMin: xMin, xMax: xMax, series: ser, yFix: [-0.05, 1.05], xLabel: xl, yLabel: 'each channel scaled 0–1', keepView: true }; if (view) V.plots[0].view = view.slice(); V.plots[0].draw(); }
      } else L.forEach(function (l, i) { var q = V.plots[i]; if (!q) return; q.data = { xMin: xMin, xMax: xMax, series: [{ xs: l.xs, ys: l.ys, color: l.color, width: 1.3 }], noX: i !== L.length - 1, xLabel: i === L.length - 1 ? xl : '', yLabel: l.unit || '', keepView: true }; if (view) q.view = view.slice(); q.draw(); });
    };
    V.redraw = function () { V.plots.forEach(function (q) { q.draw(); }); };
    window.addEventListener('beforeprint', function () { if (state.tab === 7) V.redraw(); });

    /* ---------- render ---------- */
    V.renderDetails = function () {
      var e = cur(), p = e.parsed, kv = function (a, b) { return '<div>' + a + '</div><div>' + b + '</div>'; };
      var dn = { ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe' }[p.delim] || p.delim;
      $('v_details').innerHTML = kv('File', esc(e.name)) + kv('Rows × channels', p.n.toLocaleString() + ' × ' + p.cols.length) + kv('Delimiter', dn) +
        kv('Header row', p.headerLine >= 0 ? 'line ' + (p.headerLine + 1) : 'none (columns numbered)') + kv('Units row', p.unitsLine >= 0 ? 'line ' + (p.unitsLine + 1) : (p.units.some(Boolean) ? 'from column names' : 'none')) + kv('First data line', p.dataStart + 1) +
        kv('Time axis', p.time.col >= 0 ? esc(p.time.name) + (p.time.unit === 's' ? ' (seconds)' : ' (read as ' + p.time.unit + ', shown in seconds)') : 'sample index (no time column)') + kv('Sample spacing', p.time.dt > 0 ? f3(p.time.dt * 1000) + ' ms (' + f3(p.time.fs) + ' Hz)' + (p.time.uneven ? ' · uneven — re-sampled for math' : ' · even') : '–') + kv('Time span', f3(p.t[p.t.length - 1] - p.t[0]) + (p.time.col >= 0 ? ' s' : ' samples'));
      var n = p.notices.slice(); if (p.skipped.length) n.push('Skipped text columns: ' + p.skipped.map(function (s) { return s.name + ' (' + s.why + ')'; }).join(', ') + '.'); if (p.meta.length) n.push('Metadata lines before the header: ' + p.meta.length + ' (' + p.meta.slice(0, 3).join(' | ') + (p.meta.length > 3 ? ' …' : '') + ')');
      $('v_notices').innerHTML = n.map(function (m) { return '<div class="hint">' + esc(m) + '</div>'; }).join('');
      $('v_info').textContent = e.name + ': ' + p.n.toLocaleString() + ' rows, ' + p.cols.length + ' channels, ' + dn + '-separated' + (p.time.col >= 0 ? ', time = ' + p.time.name : ', no time column');
      var sel = $('v_timeCol'), tv = sel.value; sel.innerHTML = '<option value="auto">Auto-detect</option><option value="-1">None (sample index)</option>' + p.names.map(function (nm, i) { return '<option value="' + i + '">' + esc(nm) + '</option>'; }).join(''); sel.value = Array.prototype.some.call(sel.options, function (o) { return o.value === tv; }) ? tv : 'auto';
    };
    V.renderAll = function (keepPlots) {
      var e = cur(), has = !!e;
      $('v_empty').classList.toggle('hide', has); $('v_results').classList.toggle('hide', !has); ['v_chCard', 'v_mathCard'].forEach(function (id) { $(id).classList.toggle('hide', !has); });
      $('v_btnCsv').disabled = $('v_btnPrint').disabled = !has; CapBar.refresh(7);
      if (!has) { V.plots = []; V.sig = ''; $('v_plots').innerHTML = ''; $('v_info').textContent = ''; V.mb.refresh(); return; }
      if (!keepPlots) { V.recompute(); }
      V.renderChList(); V.renderDetails(); V.mb.refresh(); V.renderPlots();
    };
    $('v_btnPrint').onclick = function () { window.print(); };
    $('v_btnCsv').onclick = function () {
      var e = cur(); if (!e) return; V.recompute(); var g = grid(e), names = [], ser = [];
      e.chans.forEach(function (c) { names.push(c.id + (c.unit ? ' [' + c.unit + ']' : '')); ser.push(gridVar(e, c)); }); e.derived.forEach(function (d) { if (d.ys) { names.push(d.id); ser.push(d.ys); } });
      download(CSVV.toCsv(names, g.xs, ser, e.parsed.time.col >= 0 ? 'time_s' : 'sample'), e.name.replace(/\.[^.]+$/, '') + '_csv-viewer.csv');
    };
    /* state for Export Package / Load Package */
    V.getState = function () { return { files: V.files.map(function (e) { return { name: e.name, chans: e.chans.map(function (c) { return { id: c.id, on: c.on, gain: c.gain, off: c.off }; }), derived: e.derived.map(function (d) { return { id: d.id, expr: d.expr, label: d.label, on: d.on, color: d.color }; }), view: e.view }; }), active: V.active, mode: $('v_view').value }; };
    V.setState = function (st) {
      if (!st) return; $('v_view').value = st.mode || 'stack';
      (st.files || []).forEach(function (s, i) { var e = V.files[i]; if (!e) return; (s.chans || []).forEach(function (c) { var o = e.chans.filter(function (x) { return x.id === c.id; })[0]; if (o) { o.on = c.on; o.gain = c.gain; o.off = c.off; o.cache = null; o._st = null; } }); e.derived = []; V.active = i; (s.derived || []).forEach(function (d) { var x = { id: d.id, expr: d.expr, label: d.label, on: d.on, color: d.color, ys: null, xs: null, err: '' }; e.derived.push(x); }); V.recompute(); e.view = s.view || null; });
      if (st.active >= 0 && V.files[st.active]) V.active = st.active; V.sig = ''; V.renderAll();
    };
    V.renderAll();
  })();

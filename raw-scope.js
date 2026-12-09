  /* ======================= v2.1: RAW SCOPE (plain oscilloscope view) + shared trace drag =======================
     Toggles a tab's main pane between its analysis cards and a clean oscilloscope view of the ALREADY-LOADED capture
     (no re-import): raw analog + digital waveforms vs time (s), per-channel show/hide, Stacked / Overlaid, vertical
     drag-to-reposition, + / − / Box Zoom / Reset, hover time + voltage readout. No timing windows, sync markers or
     diagnostic banners. CSP-safe: plain DOM + canvas, no dynamic code evaluation, no network. */
  var RawScope = window.RawScope = (function () {
    var PAL = ['#0b5cad', '#c2410c', '#2a8c3a', '#7c3aed', '#b42318', '#0e7490', '#a16207', '#be185d'];
    // value of a plotted series at plot-x (data units, before k/b)
    function valAt(s, x) { var arr = s.y || (s.pyr && s.pyr.d); if (!arr) return NaN; var i = Math.round((x - s.x0) / s.dx); return i >= 0 && i < arr.length ? arr[i] : NaN; }
    /* Vertical drag of the nearest trace. o: { active() -> bool, traces() -> [{key, s (series object in plot.data)}], move(key, newB), done() } */
    function enableDrag(plot, o) {
      var dr = null;
      plot.opt.onDown = function (ev, me) {
        if (!o.active()) return false; var tr = o.traces(); if (!tr.length || !me.yr) return false;
        var r = me.c.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top, x = me.px2x(px), h = me.H - me.M.t - me.M.b;
        var y = me.yr[0] + (1 - (py - me.M.t) / h) * (me.yr[1] - me.yr[0]), best = null, bd = Infinity;
        tr.forEach(function (t) { var s = t.s, v = valAt(s, x), k = s.k === undefined ? 1 : s.k, yy = isFinite(v) ? v * k + (s.b || 0) : (s.b || 0) + (s.mid || 0), d = Math.abs(yy - y); if (d < bd) { bd = d; best = t; } });
        if (!best) return false; ev.preventDefault();
        me.data.yFix = me.yr.slice(); dr = { me: me, t: best, y0: y, b0: best.s.b || 0, py0: ev.clientY, scale: (me.yr[1] - me.yr[0]) / h };
        return true;
      };
      window.addEventListener('mousemove', function (ev) { if (!dr) return; var nb = dr.b0 - (ev.clientY - dr.py0) * dr.scale; dr.t.s.b = nb; if (o.move) o.move(dr.t.key, nb); dr.me.schedule(); });
      window.addEventListener('mouseup', function () { if (!dr) return; var me = dr.me; dr = null; delete me.data.yFix; if (o.done) o.done(); me.draw(); });
      return { dragging: function () { return !!dr; } };
    }
    function range(d) { var st = Math.max(1, Math.floor(d.length / 200000)), lo = Infinity, hi = -Infinity; for (var i = 0; i < d.length; i += st) { var v = d[i]; if (v < lo) lo = v; if (v > hi) hi = v; } if (!isFinite(lo)) { lo = 0; hi = 1; } if (hi - lo < 1e-9) { hi += 0.5; lo -= 0.5; } return [lo, hi]; }
    function attach(o) {
      var btn = $(o.btn), sec = typeof o.section === 'string' ? document.querySelector(o.section) : o.section, P = o.id || ('rs' + Math.random().toString(36).slice(2, 6));
      var st = { on: false, cap: null, vis: [], off: [], mode: 'stacked', move: false, pyr: [], rng: [] };
      var host = document.createElement('div'); host.className = 'card rawscope'; host.id = P;
      host.innerHTML = '<h2>Raw Scope <span class="sp"></span><span class="tag">Raw capture · no analysis</span></h2>' +
        '<div class="rs-bar noprint"><label>View <select id="' + P + '_mode"><option value="stacked">Stacked (one lane per channel)</option><option value="overlay">Overlaid (volts)</option></select></label>' +
        '<button type="button" id="' + P + '_move" class="rs-tg" title="Drag any trace up / down to reposition it (Box Zoom is paused while on)">Move traces</button>' +
        '<button type="button" id="' + P + '_reset" title="Reset trace positions">Reset positions</button>' +
        '<button type="button" id="' + P + '_all">All on</button><span class="sp"></span><button type="button" id="' + P + '_close" title="Back to the analysis view">Back to analysis</button></div>' +
        '<div class="rs-ch noprint" id="' + P + '_ch"></div><div class="plot" id="' + P + '_plot"></div><div class="hint rs-read" id="' + P + '_read"></div>';
      sec.insertBefore(host, sec.firstChild);
      var plot = new Plot($(P + '_plot'), { height: 460, tip: function (x) { return tip(x); }, onView: function () { readout(); } });
      enableDrag(plot, { active: function () { return st.move; }, traces: function () { return (plot.data && plot.data.series || []).map(function (s) { return { key: s.ci, s: s }; }); },
        move: function (ci, nb) { st.off[ci] = nb - base(ci); var tl = (plot.data.traceLabels || []).filter(function (l) { return l.ci === ci; })[0]; if (tl) tl.y = nb + labelDy(ci); } });
      function base(ci) { var vis = visList(), k = vis.indexOf(ci); if (st.mode === 'overlay') return 0; return (vis.length - 1 - k) * 1.15; }
      function labelDy(ci) { return st.mode === 'overlay' ? st.rng[ci][1] : 0.95; }
      function visList() { var c = st.cap, a = []; if (!c) return a; for (var i = 0; i < c.channels.length; i++) if (st.vis[i] !== false) a.push(i); return a; }
      function sync() {
        var c = o.getCap ? o.getCap() : null;
        if (c !== st.cap) { st.cap = c; st.vis = []; st.off = []; st.pyr = []; st.rng = []; if (c) c.channels.forEach(function (ch, i) { st.vis[i] = true; st.off[i] = 0; st.rng[i] = range(ch.data); }); }
        return c;
      }
      function chips() {
        var c = st.cap; $(P + '_ch').innerHTML = c ? c.channels.map(function (ch, i) { return '<label title="Show / hide ' + esc(ch.name) + '"><input type="checkbox" data-rsch="' + i + '"' + (st.vis[i] !== false ? ' checked' : '') + '><span class="rs-sw" style="background:' + PAL[i % PAL.length] + '"></span>' + esc(ch.name) + (ch.unit ? ' (' + esc(ch.unit) + ')' : '') + '</label>'; }).join('') : '';
      }
      function render(keepView) {
        var c = sync(); chips();
        if (!c) { plot.set({ xMin: 0, xMax: 1, series: [], xLabel: 'Load a capture first — Raw Scope shows the file exactly as captured', yLabel: '' }); $(P + '_read').textContent = ''; return; }
        var vis = visList(), ser = [], tls = [], ov = st.mode === 'overlay', t0 = c.tStart || 0, x1 = t0 + (c.n || c.channels[0].data.length) * c.dt;
        vis.forEach(function (ci) {
          var ch = c.channels[ci], R = st.rng[ci], k = ov ? 1 : 1 / (R[1] - R[0]), b0 = ov ? 0 : base(ci) - R[0] * k, b = b0 + (st.off[ci] || 0);
          if (!st.pyr[ci] || st.pyr[ci].d !== ch.data) st.pyr[ci] = new WS.Pyramid(ch.data);
          ser.push({ pyr: st.pyr[ci], x0: t0, dx: c.dt, color: PAL[ci % PAL.length], width: 1.1, k: k, b: b, ci: ci, mid: (R[0] + R[1]) / 2 * k });
          tls.push({ y: ov ? R[1] + b : base(ci) + (st.off[ci] || 0) + 0.95, label: ch.name, color: PAL[ci % PAL.length], ci: ci });
        });
        plot.set({ xMin: t0, xMax: x1, series: ser, traceLabels: tls, keepView: !!keepView, xLabel: 'Time (s) · raw capture' + (ov ? ' · volts' : ' · stacked lanes, each channel scaled to its own range (hover for volts)'), yLabel: ov ? 'V' : '', yFmt: ov ? undefined : function () { return ''; } });
        readout();
      }
      function readout() { if (!st.cap || !plot.data) return; var v = plot.range(), span = v[1] - v[0], f = function (s) { return s >= 1 ? s.toFixed(3) + ' s' : s >= 1e-3 ? (s * 1e3).toFixed(3) + ' ms' : (s * 1e6).toFixed(1) + ' µs'; }; $(P + '_read').textContent = st.cap.fileName + ' · ' + (1 / st.cap.dt / 1e3).toFixed(1) + ' kS/s · window ' + f(span) + ' (' + f(span / 10) + '/div) · ' + visList().length + ' of ' + st.cap.channels.length + ' channels'; }
      function tip(x) { var c = st.cap; if (!c) return ''; var i = Math.round((x - (c.tStart || 0)) / c.dt), L = ['t = ' + x.toFixed(6) + ' s']; visList().forEach(function (ci) { var d = c.channels[ci].data, v = i >= 0 && i < d.length ? d[i] : NaN; L.push(c.channels[ci].name + ': ' + (isFinite(v) ? (+v.toPrecision(5)) + ' ' + (c.channels[ci].unit || 'V') : '—')); }); return L.join('\n'); }
      function set(on) {
        st.on = on; sec.classList.toggle('rs-on', on); btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) { render(false); } else if (o.onClose) o.onClose();
      }
      btn.addEventListener('click', function () { set(!st.on); });
      $(P + '_close').onclick = function () { set(false); };
      $(P + '_mode').onchange = function () { st.mode = this.value; st.off = st.off.map(function () { return 0; }); render(true); };
      $(P + '_move').onclick = function () { st.move = !st.move; this.classList.toggle('on', st.move); plot.c.style.cursor = st.move ? 'ns-resize' : ''; };
      $(P + '_reset').onclick = function () { st.off = st.off.map(function () { return 0; }); render(true); };
      $(P + '_all').onclick = function () { st.vis = st.vis.map(function () { return true; }); render(true); };
      $(P + '_ch').addEventListener('change', function (ev) { var i = ev.target.getAttribute('data-rsch'); if (i === null) return; st.vis[+i] = ev.target.checked; render(true); });
      var api = { host: host, plot: plot, state: st, drop: function () { /* 2.5.2: page cleared: let go of the capture, pyramids and the plot data */ st.cap = null; st.vis = []; st.off = []; st.pyr = []; st.rng = []; plot.data = null; if ('_f' in plot) plot._f = null; if (st.on) { try { render(false); } catch (e) { } } }, isOn: function () { return st.on; }, set: set, render: render, refresh: function () { if (st.on && (o.getCap ? o.getCap() : null) !== st.cap) render(false); } };
      return api;
    }
    return { attach: attach, enableDrag: enableDrag, valAt: valAt };
  })();

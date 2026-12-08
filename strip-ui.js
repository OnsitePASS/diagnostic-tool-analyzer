  /* ======================= CHANNEL CONTROLS & MATH strip (Tabs 1, 2, 4; Tab 3 has it built in) =======================
     Display/math only: zero-phase HP/LP (filtfilt Butterworth), bypass, ±720° phase (shown as a time shift at the
     capture's RPM) and math channels (same safe parser as Tab 3, no eval). Tab analyses always use the raw signals. */
  var CS = window.CS = { all: [] };
  /* v2: the channel cards + unified Math builder live in the LEFT PANE (host = <details> in the <aside>), stacked one per
     channel (expandable, zero horizontal scroll, × close / ↺ restore); the processed-signal plot lives in its own collapsible
     card in the main section (o.plotHost). Tab 4 adds its Role / Signal-type selects into each card (o.cardExtra / o.cardTag). */
  CS.create = function (hostId, o) {
    var host = $(hostId), ph = o.plotHost ? $(o.plotHost) : null, S = { o: o, ch: [], maths: [], capRef: null, plot: null, seq: 1 }, HPMIN = 0.1;
    var LET = function (i) { return String.fromCharCode(65 + i); };
    host.classList.add('cstrip', 'cs-pane');
    host.innerHTML = '<summary>' + (o.title || 'Channels &amp; Math') + ' <span class="hint" style="font-weight:400">— filters · phase · × close</span></summary><div class="cs-body">' +
      (o.warn ? '<details class="cs-warnd"><summary class="hint">ⓘ Display / math only — why?</summary><div class="cs-warn">' + o.warn + '</div></details>' : '') +
      '<div class="cs-closed hide" data-cs="closed"></div><div class="ch-stack" data-cs="grid"><div class="hint">Open a capture first.</div></div>' +
      '<h3 class="cs-h3">Math Channels</h3><div data-cs="mb"></div>' +
      '<div class="ch-stack" data-cs="mlist"></div></div>';
    if (ph) { ph.classList.add('cs-plot'); ph.innerHTML = '<summary>Math Channels <span class="hint" style="font-weight:400">— filtered channels and math traces from the Channels card (display only)</span></summary><div class="plot" data-cs="plot" style="margin-top:8px"></div><div class="hint" data-cs="note"></div>'; }
    var q = function (k) { return host.querySelector('[data-cs="' + k + '"]') || (ph && ph.querySelector('[data-cs="' + k + '"]')); };
    var PRESETS = [['', '— preset —'], ['A - B', 'A − B'], ['A + B', 'A + B'], ['A * B', 'A × B'], ['movavg(A, 1)', 'Moving average (1 ms)'], ['rms(A, 10)', 'RMS (10 ms)'], ['ddt(A)', 'd/dt'], ['abs(A)', '|A|']];
    var mb = MB.create(q('mb'), { what: 'Ch', prefix: hostId + 'mb', data: { name: 'mname', expr: 'mexpr', addX: 'madd', preset: 'mpre', err: 'merr' }, exprPlaceholder: 'e.g. A - B, movavg(A, 1), A * 2',
      getVars: function () { return S.ch.map(function (t) { return { id: t.id, label: t.label }; }).concat(S.maths.map(function (m) { return { id: m.id, label: m.label }; })); },
      preview: function (x) { var out = WS.evaluate(WS.parse(x), { n: S.n, dt: S.dt, t0: S.t0, vars: vars() }); return { y: out, t0: S.t0, dt: S.dt }; },
      onSimple: function (sp) { addMath(MB.exprOf(sp), sp.name); } });
    q('mpre').innerHTML = PRESETS.map(function (p) { return '<option value="' + esc(p[0]) + '">' + esc(p[1]) + '</option>'; }).join('');
    function fmax(dt) { return 0.45 / dt; }
    function f2s(f, dt) { return Math.round(1000 * Math.log(f / HPMIN) / Math.log(fmax(dt) / HPMIN)); }
    function s2f(s, dt) { return +(HPMIN * Math.pow(fmax(dt) / HPMIN, s / 1000)).toPrecision(3); }
    function fkey(t) { return t.bypass ? '' : (t.hp.on ? 'h' + t.hp.f : '') + (t.lp.on ? 'l' + t.lp.f : ''); }
    function proc(t) { var src = t.isMath ? t.data : t.raw; if (!src) return null; var k = fkey(t); if (!k) return src; if (t._k === k && t._src === src && t._d) return t._d; t._d = WS.applyFilters(src, 1 / S.dt, t.hp, t.lp); t._k = k; t._src = src; t._pyr = null; return t._d; }
    function pyr(t) { var d = proc(t); if (!t._pyr || t._pyrD !== d) { t._pyr = new WS.Pyramid(d); t._pyrD = d; } return t._pyr; }
    function rawPyr(t) { var d = t.isMath ? t.data : t.raw; if (!t._rp || t._rpD !== d) { t._rp = new WS.Pyramid(d); t._rpD = d; } return t._rp; }
    function summ(t) { return (t.bypass ? 'bypass' : 'HP ' + (t.hp.on ? t.hp.f + ' Hz' : 'off') + ' · LP ' + (t.lp.on ? t.lp.f + ' Hz' : 'off')) + ' · phase ' + t.phase + '°'; }
    function card(t, idx, isM) {
      var id = (isM ? 'm' : 'c') + idx, dt = S.dt, tag = !isM && o.cardTag ? o.cardTag(idx) : '';
      return '<details class="cs-ch" data-k="' + id + '"' + (t._open ? ' open' : '') + ' style="border-left:3px solid ' + t.color + '"><summary class="cs-sum"><input type="checkbox" data-a="on"' + (t.on ? ' checked' : '') + ' title="Show in the processed plot"><b class="sw" style="background:' + t.color + '"></b><b>' + esc(t.id) + '</b><span class="hint cs-lbl" title="' + esc(t.label) + '">' + (tag ? '<span class="cs-tag">' + esc(tag) + '</span> ' : '') + esc(t.label) + '</span>' +
        (isM ? '<button type="button" data-a="del" class="cs-x" title="Remove this math channel">×</button>' : '<button type="button" data-a="close" class="cs-x" title="Close this waveform (restore from the ↺ bar above)">×</button>') + '</summary>' +
        (!isM && o.cardExtra ? o.cardExtra(idx) : '') +
        '<div class="row"><label class="chk" title="Bypass all filters and phase for this channel"><input type="checkbox" data-a="byp"' + (t.bypass ? ' checked' : '') + '>bypass</label><span class="hint" data-a="sum">' + summ(t) + '</span></div>' +
        '<div class="row"><label class="chk"><input type="checkbox" data-a="hpon"' + (t.hp.on ? ' checked' : '') + '>HP</label><input type="range" min="0" max="1000" value="' + f2s(t.hp.f, dt) + '" data-a="hp"><input type="number" value="' + t.hp.f + '" data-a="hpn"><span class="hint">Hz</span></div>' +
        '<div class="row"><label class="chk"><input type="checkbox" data-a="lpon"' + (t.lp.on ? ' checked' : '') + '>LP</label><input type="range" min="0" max="1000" value="' + f2s(t.lp.f, dt) + '" data-a="lp"><input type="number" value="' + t.lp.f + '" data-a="lpn"><span class="hint">Hz</span></div>' +
        '<div class="row"><label>Phase</label><input type="range" min="-720" max="720" step="0.5" value="' + t.phase + '" data-a="ph"><input type="number" step="0.1" min="-720" max="720" value="' + t.phase + '" data-a="phn"><button type="button" data-a="ph0" title="Set this channel\u2019s phase back to 0°">Reset to zero</button><span class="hint">°</span></div></details>';
    }
    function tr(k) { return k[0] === 'm' ? S.maths[+k.slice(1)] : S.ch[+k.slice(1)]; }
    function renderList() {
      if (!S.ch.length) { q('grid').innerHTML = '<div class="hint">Open a capture first.</div>'; q('mlist').innerHTML = ''; q('closed').classList.add('hide'); mb.refresh(); return; }
      q('grid').innerHTML = S.ch.map(function (t, i) { return t.closed ? '' : card(t, i, false); }).join('') || '<div class="hint">All channels closed — restore one above.</div>';
      var cl = S.ch.map(function (t, i) { return t.closed ? '<button type="button" data-a="restore" data-ri="' + i + '" title="Restore ' + esc(t.id) + '">↺ ' + esc(t.id) + '</button>' : ''; }).join('');
      q('closed').innerHTML = cl ? '<span class="hint">Closed:</span> ' + cl : ''; q('closed').classList.toggle('hide', !cl);
      q('mlist').innerHTML = S.maths.map(function (t, i) { return card(t, i, true); }).join('');
      mb.refresh();
    }
    var timer = 0; function soon(ms) { clearTimeout(timer); timer = setTimeout(function () { recomputeMaths(); draw(); }, ms || 120); }
    function vars(upto) { var v = {}; S.ch.forEach(function (t) { v[t.id] = function () { return proc(t); }; }); for (var i = 0; i < S.maths.length && S.maths[i] !== upto; i++) if (S.maths[i].data) v[S.maths[i].id] = proc(S.maths[i]); return v; }
    function compute(m) { try { var out = WS.evaluate(WS.parse(m.expr), { n: S.n, dt: S.dt, t0: S.t0, vars: vars(m) }); if (!out || out.length !== S.n) throw new Error('No output'); m.data = out instanceof Float32Array ? out : Float32Array.from(out); m.err = null; return true; } catch (e) { m.err = m.id + ': ' + (e.message || e); m.data = null; return false; } }
    function recomputeMaths() { var errs = []; S.maths.forEach(function (m) { if (!compute(m)) errs.push(m.err); }); var e = q('merr'); e.classList.toggle('hide', !errs.length); e.textContent = errs.join(' · '); }
    var PALS = ['#1f4e9c', '#2a8c3a', '#c0392b', '#d08a00', '#7a3db8', '#0891b2', '#b5487c', '#5d6b78'];
    function draw() {
      var showPlot = !!(S.plot && ph && ph.open); if (!host.open && !showPlot) return;
      if (!S.ch.length) { if (showPlot) S.plot.set({ xMin: 0, xMax: 1, series: [] }); return; }
      var rpm = o.getRpm ? o.getRpm() : NaN, okR = isFinite(rpm) && rpm > 0, series = [], note = [];
      S.ch.concat(S.maths).forEach(function (t) {
        if (!t.on || t.closed || (t.isMath && !t.data)) return; var ph0 = t.bypass ? 0 : t.phase, sh = ph0 && okR ? ph0 / (6 * rpm) : 0;
        if (ph0 && !okR) note.push(t.id + ' phase needs an RPM');
        if (!showPlot) { if (!t.bypass) proc(t); return; }
        series.push({ pyr: t.bypass ? rawPyr(t) : pyr(t), x0: S.t0 + sh, dx: S.dt, color: t.color, width: 1.1 });
      });
      if (!showPlot) return;
      S.plot.set({ xMin: S.t0, xMax: S.t0 + S.n * S.dt, series: series, xLabel: 'Time (s)' + (okR ? ' · phase → time at ' + rpm.toFixed(0) + ' RPM (1° = ' + (1e3 / (6 * rpm)).toFixed(3) + ' ms)' : ''), yLabel: 'Processed (display only)', keepView: true });
      q('note').textContent = (note.length ? note.join(' · ') + '. ' : '') + 'Filters: zero-phase 2nd-order Butterworth (filtfilt). Variables: ' + S.ch.map(function (t) { return t.id; }).join(', ') + (S.maths.length ? ', ' + S.maths.map(function (m) { return m.id; }).join(', ') : '') + ', t. Functions: ' + WS.FN_HELP;
    }
    function ensurePlot() { if (ph && ph.open && !S.plot) S.plot = new Plot(q('plot'), { height: 220, tip: function (x) { return tip(x); } }); }
    host.addEventListener('toggle', function (ev) { if (ev.target !== host) return; if (host.open) { refreshIfNeeded(); draw(); } });
    if (ph) ph.addEventListener('toggle', function () { if (ph.open) { ensurePlot(); refreshIfNeeded(); draw(); } });
    host.addEventListener('toggle', function (ev) { var k = ev.target.getAttribute && ev.target.getAttribute('data-k'); if (k) { var t = tr(k); if (t) t._open = ev.target.open; } }, true);
    function tip(x) { var L = ['t = ' + x.toFixed(5) + ' s']; S.ch.concat(S.maths).forEach(function (t) { if (!t.on || t.closed) return; var d = t.bypass ? (t.isMath ? t.data : t.raw) : proc(t); if (!d) return; var rpm = o.getRpm ? o.getRpm() : NaN, sh = !t.bypass && t.phase && rpm > 0 ? t.phase / (6 * rpm) : 0, j = Math.round((x - S.t0 - sh) / S.dt); if (j >= 0 && j < d.length) L.push(t.id + ': ' + (+d[j]).toFixed(3)); }); return L.join('\n'); }
    function refreshIfNeeded() {
      var cap = o.getCap(); if (cap === S.capRef) return; S.capRef = cap; S.ch = []; host.classList.toggle('hide', !cap); if (ph) ph.classList.toggle('hide', !cap); S.maths.forEach(function (m) { m.data = null; m._d = null; m._pyr = null; });
      if (!cap) { renderList(); return; }
      S.dt = cap.dt; S.t0 = cap.tStart || 0; S.n = cap.n || cap.channels[0].data.length; var roles = o.getRoles ? o.getRoles() : [];
      S.ch = cap.channels.map(function (c, i) { var m = /([A-H])\s*$/.exec(c.name || ''), id = m ? m[1] : LET(i); return { id: id, label: (c.name || id) + (!o.cardTag && roles[i] && roles[i] !== 'Unused' ? ' · ' + roles[i] : '') + (c.unit ? ' (' + c.unit + ')' : ''), raw: c.data, color: PALS[i % PALS.length], on: !roles.length || (roles[i] && roles[i] !== 'Unused'), bypass: false, hp: { on: false, f: 10 }, lp: { on: false, f: +Math.min(5000, 0.2 / cap.dt).toPrecision(3) }, phase: 0 }; });
      recomputeMaths(); renderList();
    }
    function upSum(c, t) { var e = c.querySelector('[data-a="sum"]'); if (e) e.textContent = summ(t); }
    host.addEventListener('input', function (ev) {
      var e = ev.target, c = e.closest('[data-k]'); if (!c) return; var t = tr(c.getAttribute('data-k')), a = e.getAttribute('data-a'), dt = S.dt; if (!t) return;
      if (a === 'ph') { t.phase = +e.value; c.querySelector('[data-a="phn"]').value = t.phase; soon(30); }
      else if (a === 'phn') { t.phase = Math.max(-720, Math.min(720, +e.value || 0)); c.querySelector('[data-a="ph"]').value = t.phase; soon(30); }
      else if (a === 'hp') { t.hp.f = s2f(+e.value, dt); c.querySelector('[data-a="hpn"]').value = t.hp.f; if (t.hp.on) soon(); }
      else if (a === 'lp') { t.lp.f = s2f(+e.value, dt); c.querySelector('[data-a="lpn"]').value = t.lp.f; if (t.lp.on) soon(); }
      else return;
      upSum(c, t);
    });
    host.addEventListener('change', function (ev) {
      var e = ev.target, c = e.closest('[data-k]'); if (!c) return; var t = tr(c.getAttribute('data-k')), a = e.getAttribute('data-a'), dt = S.dt; if (!t) return;
      if (a === 'on') t.on = e.checked; else if (a === 'byp') t.bypass = e.checked; else if (a === 'hpon') t.hp.on = e.checked; else if (a === 'lpon') t.lp.on = e.checked;
      else if (a === 'hpn') { t.hp.f = Math.max(0.01, +e.value || t.hp.f); c.querySelector('[data-a="hp"]').value = f2s(t.hp.f, dt); }
      else if (a === 'lpn') { t.lp.f = Math.max(0.01, +e.value || t.lp.f); c.querySelector('[data-a="lp"]').value = f2s(t.lp.f, dt); }
      upSum(c, t); soon(10);
    });
    function addMath(ex, nm) {
      if (!S.ch.length) return null; ex = String(ex || '').trim(); if (!ex) return null; nm = String(nm || '').trim().replace(/[^A-Za-z0-9_]/g, ''); if (!nm || /^\d/.test(nm)) nm = 'M' + S.seq;
      while (S.ch.concat(S.maths).some(function (t) { return t.id === nm; })) nm += '_';
      var m = { id: nm, label: nm + ' = ' + ex, expr: ex, isMath: true, color: PALS[(S.ch.length + S.maths.length + 2) % PALS.length], on: true, bypass: false, hp: { on: false, f: 10 }, lp: { on: false, f: +Math.min(5000, 0.2 / S.dt).toPrecision(3) }, phase: 0 };
      if (!compute(m)) { q('merr').classList.remove('hide'); q('merr').textContent = m.err; return null; }
      S.seq++; q('merr').classList.add('hide'); S.maths.push(m); renderList(); if (ph && !ph.open) ph.open = true; draw(); return m;
    }
    host.addEventListener('click', function (ev) {
      var e = ev.target, a = e.getAttribute('data-a'), c = e.closest('[data-k]');
      if (a === 'del' && c) { ev.preventDefault(); S.maths.splice(+c.getAttribute('data-k').slice(1), 1); recomputeMaths(); renderList(); draw(); return; }
      if (a === 'close' && c) { ev.preventDefault(); var t = tr(c.getAttribute('data-k')); if (t) { t.closed = true; renderList(); draw(); } return; }
      if (a === 'restore') { var r = S.ch[+e.getAttribute('data-ri')]; if (r) { r.closed = false; r.on = true; renderList(); draw(); } return; }
      if (e.getAttribute('data-cs') === 'madd') { addMath(q('mexpr').value, q('mname').value); }
    });
    q('mpre').onchange = function () { if (this.value) { var a = S.ch[0] ? S.ch[0].id : 'A', b = S.ch[1] ? S.ch[1].id : 'B'; q('mexpr').value = this.value.replace(/\bA\b/g, a).replace(/\bB\b/g, b); mb.openAdv(true); } };
    ['mousedown', 'pointerdown', 'touchstart', 'dragstart'].forEach(function (ty) { host.addEventListener(ty, function (ev) { if (ev.target.closest && ev.target.closest('input,select,button')) ev.stopPropagation(); }); });
    var api = { S: S, mb: mb, host: host, plotHost: ph, refresh: function () { refreshIfNeeded(); draw(); }, rerender: function () { renderList(); }, draw: draw, proc: proc, add: function (expr, name) { return addMath(expr, name); } };
    CS.all.push(api); return api;
  };
  /* "?" help icons: hover shows, click / tap toggles (stays open), click elsewhere closes */
  document.addEventListener('click', function (ev) { var h = ev.target.closest && ev.target.closest('.help'); document.querySelectorAll('.help.open').forEach(function (x) { if (x !== h) x.classList.remove('open'); }); if (h) { h.classList.toggle('open'); ev.preventDefault(); } });

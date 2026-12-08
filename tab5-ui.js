  /* ======================= TAB 5: FORD IDS SESSION ANALYZER (.ddl datalogger) ======================= */
  var F = window.__F = { sessions: [], active: -1, refs: [], refIdx: -1, ch: {}, maths: [], grid: null, mode: 'linear', gapF: 10, rate: 'auto', units: 'metric', refOff: 0, refOn: true, refDelta: true, cache: {}, plots: [], laneIds: '', hoverX: null, rawDots: false, laneH: 120, cols: 1, overlays: [], ovPlots: [], ovSig: '' };
  (function () {
    var PAL5 = ['#1f4e9c', '#c0392b', '#2a8c3a', '#7a3db8', '#d0621b', '#0891b2', '#be185d', '#6b7280', '#0f766e', '#9a3412', '#4338ca', '#65a30d'];
    var FILT = [['none', 'off'], ['movavg', 'Moving avg'], ['savgol', 'Savitzky-Golay'], ['butterlp', 'Butterworth LP'], ['butterhp', 'Butterworth HP'], ['ema', '1st-order lag (EMA)']];
    function cur() { return F.sessions[F.active] || null; }
    function ref() { return F.refs[F.refIdx] || null; }
    function pidOf(s, id) { if (!s) return null; for (var i = 0; i < s.pids.length; i++) if (s.pids[i].id === id) return s.pids[i]; return null; }
    function hexA(h, a) { var m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return h; var n = parseInt(m[1], 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
    function f3(v) { if (!isFinite(v)) return '–'; var a = Math.abs(v); return a >= 1000 ? v.toFixed(0) : a >= 100 ? v.toFixed(1) : a >= 1 ? v.toFixed(2) : v.toFixed(3); }
    function err(msg) { var e = $('f_err'); if (!msg) { e.classList.add('hide'); return; } e.textContent = msg; e.classList.remove('hide'); }
    /* unified Math Channels builder (same component as every other tab; keeps the f_m* ids) */
    F.mb = MB.create($('f_mb'), { what: 'PID', ids: { preset: 'f_preset', name: 'f_mName', a: 'f_mA', op: 'f_mOp', b: 'f_mB', win: 'f_mWin', add: 'f_mAdd', adv: 'f_mAdv', expr: 'f_mExpr', addX: 'f_mAddX', err: 'f_mErr' }, exprPlaceholder: 'expression e.g. (SHRTFT1 + LONGFT1) - (SHRTFT2 + LONGFT2)',
      getVars: function () { var s = cur(); return (s ? s.pids.map(function (p) { return { id: p.id, label: p.longName }; }) : []).concat(F.maths.map(function (m) { return { id: m.id, label: m.label }; })); },
      preview: function (x) { var g = F.grid; if (!g) throw new Error('Load a session first'); return { y: IDS.evalMath({ type: 'expr', expr: x }, varsFor(false, F.maths.length), g, window.WS), t0: g.t0, dt: g.dt }; },
      onSimple: function (sp) {
        var op = sp.op, a = sp.a, b = sp.b, d, plain = !sp.terms.length && !sp.smooth;
        if (!plain || op === 'integ') d = { type: 'expr', expr: MB.exprOf(sp) }; else if (op === 'deriv') d = { type: 'deriv', a: a }; else if (op === 'corr') d = { type: 'corr', a: a, b: b, win: sp.win || 1 }; else if (op === 'zdiff') d = { type: 'zdiff', a: a, b: b }; else d = { type: 'bin', op: op, a: a, b: b };
        F.addMath(sp.name || (op === 'deriv' ? 'D_' + a : op === 'integ' ? 'INT_' + a : a + '_' + b), d, MB.labelOf(sp));
      },
      onExpr: function (name, x) { F.addMath(name || 'EXPR', { type: 'expr', expr: x }, x); } });
    $('f_fnHelp').textContent = (window.WS ? window.WS.FN_HELP : '') + ' · Variables: PID mnemonics (e.g. RPM, SHRTFT1, VCT_INT_ACT1) and math channel names.';

    /* ---------- loading ---------- */
    function readBuf(file) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = function () { rej(r.error || new Error('read failed')); }; r.readAsArrayBuffer(file); }); }
    F.parseBuffers = function (items, asRef) { // items: [{name, buffer}]
      var out = [], errs = [];
      items.forEach(function (it) { try { var ps = IDS.parseDDL(it.buffer, it.name); ps._src = it.src; out.push(ps); } catch (e) { errs.push(it.name + ': ' + e.message); } });
      out.forEach(function (s) { (asRef ? F.refs : F.sessions).push(s); });
      if (out.length) {
        if (asRef) { var live = cur(), pick = F.refs.length - out.length; if (live) for (var i = F.refs.length - out.length; i < F.refs.length; i++) if (F.refs[i].kind === live.kind) { pick = i; break; } F.refIdx = pick; }
        else F.activate(F.sessions.length - out.length);
      }
      err(errs.length ? errs.join(' · ') : '');
      F.renderFiles(); F.rebuild(true);
      return out;
    };
    F.loadFiles = function (files, asRef) {
      files = Array.prototype.slice.call(files || []); if (!files.length) return Promise.resolve([]);
      return Promise.all(files.map(function (f) {
        return readBuf(f).then(function (buf) { var tag = function (l) { return Promise.resolve(l).then(function (a) { return a.map(function (x) { x.src = f; return x; }); }); }; if (/\.zip$/i.test(f.name)) return tag(IDS.unzipDDL(buf)); if (/\.ddl$/i.test(f.name) || !/\.(cfg|xml|fbk_xml|trs|val|sav)$/i.test(f.name)) return [{ name: f.name, buffer: buf, src: f }]; return []; });
      })).then(function (lists) { var items = [].concat.apply([], lists); if (!items.length) { err('No .ddl datalogger files found in the selection (IDS .cfg/.xml/.trs/.val side files are not needed).'); return []; } return F.parseBuffers(items, asRef); })
        .catch(function (e) { err(e.message); return []; });
    };
    F.activate = function (i) {
      F.active = i; var s = cur(); if (!s) return;
      var ids = s.pids.map(function (p) { return p.id; }), def = IDS.groupIds(IDS.GROUPS[0], ids), k = 0;
      var created = {}; s.pids.forEach(function (p) { if (!F.ch[p.id]) created[p.id] = 1; if (!F.ch[p.id]) F.ch[p.id] = { on: false, color: PAL5[(k++) % PAL5.length], pin: false, filt: { type: 'none', win: 0.5, order: 2, fc: 2, tau: 0.3 }, shift: 0, gain: 1, off: 0, yMode: 'auto', yMin: 0, yMax: 100, open: false }; });
      if (!s._init) { s._init = true; var none = !ids.some(function (id) { return F.ch[id].on; }); def.forEach(function (id) { if (none || created[id]) F.ch[id].on = true; }); } // key PIDs on for a new recording type
      F.maths = F.maths.filter(function (m) { if (m.def.type === 'formula') return IDSF.pidsUsed(m.def).every(function (id) { return pidOf(s, id); }); return m.def.type === 'expr' || (pidOf(s, m.def.a) && (!m.def.b || pidOf(s, m.def.b))); });
      if (F.refs.length) { var best = -1; F.refs.forEach(function (r, j) { if (best < 0 && r.kind === s.kind) best = j; }); if (best >= 0) F.refIdx = best; }
    };
    $('f_btnOpen').onclick = function () { $('f_fileIn').click(); };
    $('f_fileIn').onchange = function () { F.loadFiles(this.files, false); this.value = ''; };
    /* 2.5.1: the Normal Values reference card and its loader were removed (Robby, Dec 7 2026). F.refs stays empty. */
    $('f_btnPrint').onclick = function () { window.print(); };
    $('f_units').onchange = function () { F.units = this.value; F.rebuild(true); };

    F.renderFiles = function () {
      CapBar.refresh(5);
      var RN = IDS.recordingNames(F.sessions);
      $('f_files').innerHTML = F.sessions.map(function (s, i) { return '<div class="file' + (i === F.active ? ' on' : '') + '" data-fi="' + i + '"><span class="nm" title="' + esc(s.fileName) + '">' + esc(RN[i]) + '</span><span class="hint">' + esc(s.module) + ' · ' + s.pidCount + '</span><button data-fx="' + i + '" title="Remove">×</button></div>'; }).join('');
      $('f_recSel').innerHTML = F.sessions.map(function (s, i) { return '<option value="' + i + '"' + (i === F.active ? ' selected' : '') + '>' + (i + 1) + '. ' + esc(s.module) + ' #' + s.index + ' · ' + s.pidCount + ' PIDs · ' + esc(RN[i]) + '</option>'; }).join('');
      $('f_recSel').classList.toggle('hide', !F.sessions.length);
    };
    CapBar.register(5, { noun: 'recording',
      items: function () { var RN = IDS.recordingNames(F.sessions); return F.sessions.map(function (s, i) { return { ref: s, name: RN[i], full: s.fileName || '', sub: s.module + ' #' + s.index + ' · ' + s.pidCount + ' PIDs' }; }); },
      active: function () { return F.active; }, add: function () { $('f_fileIn').click(); },
      select: function (i) { if (F.sessions[i]) { F.activate(i); F.renderFiles(); F.rebuild(true); } },
      remove: function (i) { F.sessions.splice(i, 1); if (i < F.active) F.active--; F.active = Math.min(F.active, F.sessions.length - 1); if (F.active >= 0) F.activate(F.active); F.renderFiles(); F.rebuild(true); } });
    $('f_recSel').onchange = function () { var i = +this.value; if (F.sessions[i]) { F.activate(i); F.renderFiles(); F.rebuild(true); } };
    /* "?" session-details drawer (file, module, PIDs, span, poll rate, common time base, parse time) */
    F.toggleInfo = function (on) { var e = $('f_info'); if (on === undefined) on = e.classList.contains('hide'); e.classList.toggle('hide', !on || !cur()); $('f_btnInfo').setAttribute('aria-expanded', on ? 'true' : 'false'); $('f_btnInfo').classList.toggle('on', !!on); };
    $('f_btnInfo').onclick = function () { F.toggleInfo(); };
    $('f_infoX').onclick = function () { F.toggleInfo(false); };
    /* Close Session: drop every recording, reference, math channel, overlay and per-PID setting → clean empty import state (no reload) */
    F.closeSession = function () {
      F.sessions = []; F.active = -1; F.refs = []; F.refIdx = -1; F.ch = {}; F.maths = []; F.overlays = []; F.grid = null; F.cache = {}; F.plots = []; F.ovPlots = []; F.laneIds = ''; F.ovSig = ''; F.range = null; F.hoverX = null; F.refOff = 0;
      $('f_plots').innerHTML = ''; $('f_ovPlots').innerHTML = ''; $('f_mList').innerHTML = ''; $('f_readTab').innerHTML = ''; $('f_pidTab').innerHTML = ''; $('f_sum').innerHTML = ''; $('f_ovPick').classList.add('hide'); $('f_search').value = '';
      err(''); F.toggleInfo(false); F.renderFiles(); F.rebuild(true); F.mb.refresh();
    };
    $('f_btnClose').onclick = function () { F.closeSession(); };
    $('f_files').addEventListener('click', function (ev) { var t = ev.target, i; if ((i = t.getAttribute('data-fx')) !== null) { CapBar.models[5].remove(+i); return; } var row = t.closest('[data-fi]'); if (row) { F.activate(+row.getAttribute('data-fi')); F.renderFiles(); F.rebuild(true); } });
    
    F.setRefOffset = function (v) { F.refOff = Math.max(-600, Math.min(600, +v || 0)); F.cache = {}; F.computeMaths(); F.renderMath(); F.render(); }; // kept for older callers; no UI since 2.5.1

    /* ---------- time base ---------- */
    $('f_rate').onchange = function () { F.rate = this.value; F.rebuild(true); };
    $('f_interp').onchange = function () { F.mode = this.value; F.rebuild(true); };
    $('f_gap').onchange = function () { F.gapF = Math.max(0, +this.value || 0); F.rebuild(true); };
    F.buildGrid = function () { var s = cur(); if (!s) { F.grid = null; return; } var dt = F.rate === 'auto' ? IDS.autoDt(s.pids) : +F.rate; F.grid = IDS.makeGrid(s.tFirst, s.tLast, dt); };

    /* ---------- processing: dedupe -> resample -> filter -> shift -> gain/offset ---------- */
    function uf(p) { return IDS.unitFor(p.unit, F.units); }
    function fkey(c) { return [c.filt.type, c.filt.win, c.filt.order, c.filt.fc, c.filt.tau, c.shift, c.gain, c.off].join('|'); }
    function post(base, c) { var g = F.grid, y = IDS.applyFilter(base, g.dt, c.filt); y = IDS.shift(y, g.dt, c.shift); return IDS.gainOffset(y, c.gain, c.off); }
    F.proc = function (id, isRef) {
      var s = isRef ? ref() : cur(), p = pidOf(s, id); if (!p || !F.grid || !F.ch[id]) return null;
      var c = F.ch[id], key = (isRef ? 'R|' + F.refOff + '|' : 'L|') + id + '|' + fkey(c);
      if (F.cache[key]) return F.cache[key];
      var bkey = (isRef ? 'RB|' + F.refOff + '|' : 'LB|') + id;
      var base = F.cache[bkey] || (F.cache[bkey] = IDS.toGrid(p, F.grid, F.mode, F.gapF, isRef ? F.refOff : 0, uf(p).f));
      return (F.cache[key] = post(base, c));
    };
    F.base = function (id, isRef) { F.proc(id, isRef); return F.cache[(isRef ? 'RB|' + F.refOff + '|' : 'LB|') + id] || null; };
    function varsFor(isRef, upto) {
      var s = isRef ? ref() : cur(), v = {}; if (!s) return v;
      s.pids.forEach(function (p) { if (F.ch[p.id]) Object.defineProperty(v, p.id, { enumerable: true, get: function () { return F.proc(p.id, isRef); } }); });
      for (var i = 0; i < upto; i++) { var m = F.maths[i], d = isRef ? m.refData : m.data; if (d && !v.hasOwnProperty(m.id)) Object.defineProperty(v, m.id, { value: d, enumerable: true }); }
      return v;
    }
    function needs(def) { if (def.type === 'formula') return IDSF.pidsUsed(def); if (def.type === 'expr') return Object.keys(window.WS.idents(window.WS.parse(def.expr))); return [def.a, def.b].filter(Boolean); }
    F.computeMaths = function () {
      var g = F.grid; if (!g) return;
      F.maths.forEach(function (m, idx) {
        m.err = ''; m.data = null; m.refData = null;
        try { m.data = m.def.type === 'formula' ? IDSF.evaluate(m.def, F.pidSeries, g.n) : IDS.evalMath(m.def, varsFor(false, idx), g, window.WS); } catch (e) { m.err = e.message; }
        if (ref() && m.data && m.def.type !== 'formula') { try { var rv = varsFor(true, idx), ok = needs(m.def).every(function (id) { return rv.hasOwnProperty(id) || rv.hasOwnProperty(String(id).toUpperCase()); }); if (ok) m.refData = IDS.evalMath(m.def, rv, g, window.WS); } catch (e2) { m.refData = null; } }
        m.xc = null; if (m.data && m.def.a && m.def.b) { var A = F.proc(m.def.a), B = F.proc(m.def.b); if (A && B) { var xc = IDS.crossCorr(A, B, Math.min(Math.round(5 / g.dt), 200)); m.xc = { r0: xc.r0, r: xc.r, lagS: xc.lag * g.dt }; } }
        m.unit = m.def.type === 'formula' ? IDSF.outUnit(IDSF.preset(m.def.key), m.def) : IDS.mathUnit(m.def, unitsMap());
      });
    };
    F.pidSeries = function (id) { var s = cur(), p = pidOf(s, id); if (!p || !F.ch[id]) return null; return { data: F.proc(id), unit: uf(p).unit }; }; // 2.5.1 engine presets: processed PID + its display unit
    F.uf = function (p) { return uf(p); };
    function unitsMap() { var s = cur(), o = {}; if (s) s.pids.forEach(function (p) { o[p.id] = uf(p).unit; }); return o; }

    /* ---------- math UI ---------- */
    F.addMath = function (name, def, label) {
      var s = cur(); if (!s) return null; name = IDS.safeId(name || ('M' + (F.maths.length + 1)), {});
      var taken = {}; s.pids.forEach(function (p) { taken[p.id] = 1; }); F.maths.forEach(function (m) { taken[m.id] = 1; }); var base = name, k = 2; while (taken[name]) name = base + '_' + (k++);
      var m = { id: name, label: label || '', def: def, on: true, color: PAL5[(F.maths.length + 6) % PAL5.length] };
      F.maths.push(m); F.computeMaths(); if (m.err) { F.maths.pop(); $('f_mErr').textContent = m.err; $('f_mErr').classList.remove('hide'); return null; }
      $('f_mErr').classList.add('hide'); F.renderMath(); F.render(); return m;
    };
    F.renderMathCtl = function () {
      var s = cur(); if (!s) return; var ids = s.pids.map(function (p) { return p.id; }); F.mb.refresh();
      var opts = s.pids.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.id) + '</option>'; }).join('');
      var a = $('f_mA').value, b = $('f_mB').value; $('f_mA').innerHTML = opts; $('f_mB').innerHTML = opts;
      if (ids.indexOf(a) >= 0) $('f_mA').value = a; else $('f_mA').value = IDS.resolveId(ids, 'SHRTFT1|SFT1') || ids[0];
      if (ids.indexOf(b) >= 0) $('f_mB').value = b; else $('f_mB').value = IDS.resolveId(ids, 'SHRTFT2|SFT2') || ids[0];
      $('f_preset').innerHTML = '<option value="">— math preset —</option>' + IDS.MATH_PRESETS.map(function (p, i) { var ok = !!IDS.resolvePreset(p, ids); return '<option value="' + i + '"' + (ok ? '' : ' disabled') + '>' + esc(p.label) + (ok ? '' : ' (PIDs not in this recording)') + '</option>'; }).join('');
    };
    F.addPreset = function (name) { var p = IDS.MATH_PRESETS.filter(function (q) { return q.name === name; })[0], d = p && IDS.resolvePreset(p, cur().pids.map(function (q) { return q.id; })); return d ? F.addMath(p.name, d, p.label) : null; };
    $('f_preset').onchange = function () { var i = this.value; this.value = ''; if (i !== '') F.addPreset(IDS.MATH_PRESETS[+i].name); };
    /* (Add / Add formula are handled by the unified builder above → F.addMath) */
    F.renderMath = function () {
      $('f_mList').innerHTML = F.maths.map(function (m, i) {
        var st = m.xc ? 'r(A,B) = ' + f3(m.xc.r0) + ' · best |r| ' + f3(m.xc.r) + ' at lag ' + (m.xc.lagS >= 0 ? '+' : '') + m.xc.lagS.toFixed(2) + ' s (lag &gt; 0: B responds after A)' : '';
        return '<div class="cs-ch" style="margin-top:5px;border-left:3px solid ' + m.color + '"><div class="row"><input type="checkbox" data-mon="' + i + '"' + (m.on ? ' checked' : '') + '><input type="color" value="' + m.color + '" data-mcol="' + i + '" style="width:22px;height:18px;padding:0;border:0"><b>' + esc(m.id) + '</b><span class="hint">' + esc(m.unit || '') + '</span><span style="flex:1"></span><button data-mx="' + i + '" title="Remove">×</button></div><div class="hint">' + esc(m.label || '') + (m.err ? ' · <span class="flag">' + esc(m.err) + '</span>' : '') + (st ? '<br>' + st : '') + (ref() ? (m.refData ? ' · reference ✓' : ' · no reference') : '') + '</div></div>';
      }).join('');
    };
    $('f_mList').addEventListener('change', function (ev) { var t = ev.target, i; if ((i = t.getAttribute('data-mon')) !== null) { F.maths[+i].on = t.checked; F.render(); } else if ((i = t.getAttribute('data-mcol')) !== null) { F.maths[+i].color = t.value; F.laneIds = ''; F.renderMath(); F.render(); } });
    $('f_mList').addEventListener('click', function (ev) { var i = ev.target.getAttribute('data-mx'); if (i !== null) { F.maths.splice(+i, 1); F.computeMaths(); F.renderMath(); F.render(); } });

    /* ---------- channel cards ---------- */
    F.renderGroups = function () { $('f_groups').innerHTML = IDS.GROUPS.map(function (g) { return '<button data-grp="' + g.key + '" style="padding:2px 7px;font-size:12px">' + esc(g.label) + '</button>'; }).join('') + '<button data-grp="none" style="padding:2px 7px;font-size:12px">All off</button>'; };
    F.applyGroup = function (key) { var s = cur(); if (!s) return; var ids = s.pids.map(function (p) { return p.id; }); if (key === 'none') { ids.forEach(function (id) { F.ch[id].on = false; }); } else { var g = IDS.GROUPS.filter(function (x) { return x.key === key; })[0]; if (!g) return; ids.forEach(function (id) { if (!F.ch[id].pin) F.ch[id].on = false; }); IDS.groupIds(g, ids).forEach(function (id) { F.ch[id].on = true; }); } F.renderChList(); F.computeMaths(); F.render(); };
    $('f_groups').addEventListener('click', function (ev) { var k = ev.target.getAttribute('data-grp'); if (k) F.applyGroup(k); });
    $('f_search').oninput = function () { F.renderChList(); };
    $('f_onlyOn').onchange = function () { F.renderChList(); };
    function filtParams(id, f) {
      if (f.type === 'movavg' || f.type === 'savgol') return '<label>window</label><input type="number" step="0.05" min="0.05" value="' + f.win + '" data-fw="' + id + '" style="width:62px"><span class="hint">s</span>' + (f.type === 'savgol' ? '<label>order</label><select data-fo="' + id + '">' + [2, 3, 4].map(function (o) { return '<option' + (o === f.order ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select>' : '');
      if (f.type === 'butterlp' || f.type === 'butterhp') return '<label>f<sub>c</sub></label><input type="number" step="0.1" min="0.01" value="' + f.fc + '" data-ff="' + id + '" style="width:62px"><span class="hint">Hz (f<sub>s</sub> ' + (F.grid ? +(1 / F.grid.dt).toFixed(2) : '?') + ' Hz, zero-phase)</span>';
      if (f.type === 'ema') return '<label>τ</label><input type="number" step="0.05" min="0.01" value="' + f.tau + '" data-ft="' + id + '" style="width:62px"><span class="hint">s (causal, adds lag)</span>';
      return '';
    }
    function summ(c) { return 'filter ' + FILT.filter(function (f) { return f[0] === c.filt.type; })[0][1] + ' · shift ' + (c.shift * 1000).toFixed(0) + ' ms · ×' + c.gain + (c.off ? ' ' + (c.off > 0 ? '+' : '') + c.off : '') + (c.yMode === 'fix' ? ' · Y fixed' : ''); }
    F.renderChList = function () {
      var s = cur(); if (!s) { $('f_chList').innerHTML = ''; return; }
      var q = $('f_search').value.trim().toLowerCase(), only = $('f_onlyOn').checked, g = F.grid;
      var list = s.pids.filter(function (p) { var c = F.ch[p.id]; if (only && !c.on) return false; return !q || (p.id + ' ' + p.mnemonic + ' ' + p.longName + ' ' + p.name).toLowerCase().indexOf(q) >= 0; });
      list.sort(function (a, b) { var ca = F.ch[a.id], cb = F.ch[b.id]; return (cb.pin - ca.pin) || (cb.on - ca.on) || (a.idx - b.idx); });
      $('f_chCount').textContent = s.pids.filter(function (p) { return F.ch[p.id].on; }).length + ' of ' + s.pidCount + ' plotted';
      $('f_chList').innerHTML = list.map(function (p) {
        var c = F.ch[p.id], id = esc(p.id), u = uf(p).unit, rp = ref() ? pidOf(ref(), p.id) : null;
        var head = '<div class="row" style="margin:2px 0"><input type="checkbox" data-on="' + id + '"' + (c.on ? ' checked' : '') + ' title="plot"><input type="color" value="' + c.color + '" data-col="' + id + '" style="width:22px;height:18px;padding:0;border:0"><b title="' + esc(p.longName) + '">' + id + '</b><span class="hint">' + esc(u) + '</span><span style="flex:1"></span><span class="hint" title="raw samples · median raw poll rate → points on the common time base">' + p.n + ' @ ' + (isFinite(p.pollHz) ? p.pollHz.toFixed(1) : '?') + ' Hz → ' + (g ? g.n : '–') + '</span>' + (rp ? '<span class="tag ex" title="matched in the Normal Values reference">ref</span>' : '') + '<button data-pin="' + id + '" title="pin to top" style="padding:0 5px;font-size:12px' + (c.pin ? ';background:#fff4d6' : '') + '">' + (c.pin ? '★' : '☆') + '</button>' + (c.on ? '<button data-cx="' + id + '" title="Close this PID lane (tick the box to bring it back)" style="padding:0 6px;font-size:12px">×</button>' : '') + '</div>';
        var body = !c.on ? '' : '<details data-det="' + id + '"' + (c.open ? ' open' : '') + '><summary class="hint">' + summ(c) + '</summary>' +
          '<div class="row"><label>Filter</label><select data-ft0="' + id + '">' + FILT.map(function (f) { return '<option value="' + f[0] + '"' + (f[0] === c.filt.type ? ' selected' : '') + '>' + f[1] + '</option>'; }).join('') + '</select>' + filtParams(id, c.filt) + '</div>' +
          '<div class="row"><label>Phase / time shift</label><input type="range" min="-5" max="5" step="0.01" value="' + c.shift + '" data-sh="' + id + '"><input type="number" step="10" value="' + Math.round(c.shift * 1000) + '" data-shn="' + id + '" style="width:70px"><span class="hint">ms</span></div>' +
          '<div class="row"><label>Gain ×</label><input type="number" step="0.1" value="' + c.gain + '" data-g="' + id + '" style="width:62px"><label>offset</label><input type="number" step="0.1" value="' + c.off + '" data-o="' + id + '" style="width:62px"></div>' +
          '<div class="row"><label>Y scale</label><select data-ym="' + id + '"><option value="auto"' + (c.yMode === 'auto' ? ' selected' : '') + '>auto</option><option value="fix"' + (c.yMode === 'fix' ? ' selected' : '') + '>fixed</option></select>' + (c.yMode === 'fix' ? '<input type="number" step="any" value="' + c.yMin + '" data-y0="' + id + '" style="width:62px"><input type="number" step="any" value="' + c.yMax + '" data-y1="' + id + '" style="width:62px">' : '') + '</div>' +
          '<div class="hint">' + esc(p.longName) + ' · ' + esc(p.conversion) + ' = ' + esc(p.conv.note) + ' · ' + (p.dupTicks ? p.dupTicks + ' same-tick duplicates merged (' + (F.mode === 'zoh' ? 'last' : 'mean') + ')' : 'no duplicate ticks') + '</div></details>';
        return '<div class="cs-ch" style="margin-top:5px;' + (c.on ? 'border-left:3px solid ' + c.color : 'opacity:.8') + '" data-card="' + id + '">' + head + body + '</div>';
      }).join('');
    };
    function C(id) { return F.ch[id]; }
    var tmr = 0; function soon() { clearTimeout(tmr); tmr = setTimeout(function () { F.computeMaths(); F.renderMath(); F.render(); }, 60); }
    F.flush = function () { clearTimeout(tmr); F.computeMaths(); F.renderMath(); F.render(); };
    function upSum(id) { var d = document.querySelector('#f_chList [data-det="' + CSS.escape(id) + '"] summary'); if (d) d.textContent = summ(C(id)); }
    $('f_chList').addEventListener('input', function (ev) { var e = ev.target, id; if ((id = e.getAttribute('data-sh')) !== null) { C(id).shift = +e.value; e.parentNode.querySelector('[data-shn]').value = Math.round(C(id).shift * 1000); upSum(id); soon(); } });
    $('f_chList').addEventListener('change', function (ev) {
      var e = ev.target, id, re = false;
      if ((id = e.getAttribute('data-on')) !== null) { C(id).on = e.checked; re = true; }
      else if ((id = e.getAttribute('data-col')) !== null) { C(id).color = e.value; re = true; F.laneIds = ''; }
      else if ((id = e.getAttribute('data-ft0')) !== null) { C(id).filt.type = e.value; re = true; }
      else if ((id = e.getAttribute('data-fw')) !== null) C(id).filt.win = Math.max(0.01, +e.value || 0.5);
      else if ((id = e.getAttribute('data-fo')) !== null) C(id).filt.order = +e.value;
      else if ((id = e.getAttribute('data-ff')) !== null) C(id).filt.fc = Math.max(0.001, +e.value || 1);
      else if ((id = e.getAttribute('data-ft')) !== null) C(id).filt.tau = Math.max(0.001, +e.value || 0.3);
      else if ((id = e.getAttribute('data-shn')) !== null) { C(id).shift = Math.max(-60, Math.min(60, (+e.value || 0) / 1000)); e.parentNode.querySelector('[data-sh]').value = C(id).shift; }
      else if ((id = e.getAttribute('data-g')) !== null) C(id).gain = e.value !== '' && isFinite(+e.value) ? +e.value : 1;
      else if ((id = e.getAttribute('data-o')) !== null) C(id).off = +e.value || 0;
      else if ((id = e.getAttribute('data-ym')) !== null) { C(id).yMode = e.value; if (e.value === 'fix') { var st = IDS.stats(F.proc(id) || []); if (isFinite(st.min)) { C(id).yMin = +st.min.toPrecision(3); C(id).yMax = +st.max.toPrecision(3); } } re = true; }
      else if ((id = e.getAttribute('data-y0')) !== null) C(id).yMin = +e.value;
      else if ((id = e.getAttribute('data-y1')) !== null) C(id).yMax = +e.value;
      else return;
      if (re) F.renderChList(); else upSum(id);
      soon();
    });
    F.closeLane = function (id) { var m = F.maths.filter(function (x) { return x.id === id; })[0]; if (m) { m.on = false; F.renderMath(); } else if (F.ch[id]) { F.ch[id].on = false; F.ch[id].pin = false; F.renderChList(); } F.render(); };
    $('f_chList').addEventListener('click', function (ev) { var cx = ev.target.getAttribute('data-cx'); if (cx) { F.closeLane(cx); return; } });
    $('f_plots').addEventListener('click', function (ev) { var id = ev.target.getAttribute('data-lx'); if (id) F.closeLane(id); });
    $('f_chList').addEventListener('click', function (ev) { var id = ev.target.getAttribute('data-pin'); if (id) { C(id).pin = !C(id).pin; if (C(id).pin) C(id).on = true; F.renderChList(); soon(); } });
    $('f_chList').addEventListener('toggle', function (ev) { var id = ev.target.getAttribute && ev.target.getAttribute('data-det'); if (id && F.ch[id]) F.ch[id].open = ev.target.open; }, true);

    /* ---------- lanes / chart ---------- */
    $('f_rawDots').onchange = function () { F.rawDots = this.checked; F.render(); };
    $('f_laneH').onchange = function () { F.laneH = +this.value; F.laneIds = ''; F.ovSig = ''; F.render(); };
    /* 1 / 2 / 3-column PID chart layout */
    F.setCols = function (n) { n = Math.max(1, Math.min(3, +n || 1)); F.cols = n; $('f_cols').value = String(n); $('f_plots').classList.remove('cols2', 'cols3'); if (n > 1) $('f_plots').classList.add('cols' + n); F.laneIds = ''; F.render(); };
    $('f_cols').onchange = function () { F.setCols(this.value); };
    /* PID Overlay: 2+ PIDs / math channels combined on a NEW lane under the stacked lanes (the individual lanes stay) */
    function ovCands() { var s = cur(); if (!s) return []; var on = F.lanes().map(function (l) { return l.id; }); return on.concat(s.pids.map(function (p) { return p.id; }).filter(function (id) { return on.indexOf(id) < 0; })).concat(F.maths.filter(function (m) { return m.data && on.indexOf(m.id) < 0; }).map(function (m) { return m.id; })); }
    F.renderOvList = function () { var q = $('f_ovSearch').value.trim().toLowerCase(), sel = F._ovSel || (F._ovSel = {}); $('f_ovList').innerHTML = ovCands().filter(function (id) { return !q || id.toLowerCase().indexOf(q) >= 0; }).map(function (id) { return '<label class="chk"><input type="checkbox" data-ovc="' + esc(id) + '"' + (sel[id] ? ' checked' : '') + '>' + esc(id) + '</label>'; }).join(''); };
    $('f_ovBtn').onclick = function () { var p = $('f_ovPick'), on = p.classList.contains('hide'); p.classList.toggle('hide', !on); this.classList.toggle('on', on); this.setAttribute('aria-expanded', on ? 'true' : 'false'); if (on) F.renderOvList(); };
    $('f_ovSearch').oninput = function () { F.renderOvList(); };
    $('f_ovList').addEventListener('change', function (ev) { var id = ev.target.getAttribute('data-ovc'); if (id) { F._ovSel = F._ovSel || {}; if (ev.target.checked) F._ovSel[id] = 1; else delete F._ovSel[id]; } });
    F.addOverlay = function (ids, mode) {
      ids = (ids || []).filter(function (id, i, a) { return a.indexOf(id) === i; }); if (ids.length < 2) { $('f_ovErr').textContent = 'Pick at least 2 PIDs for an overlay lane.'; return null; }
      var o = { ids: ids, mode: mode === 'raw' ? 'raw' : 'norm', key: ids.join('+') }; F.overlays.push(o); $('f_ovErr').textContent = ''; F._ovSel = {}; F.renderOvList(); F.render(); return o;
    };
    $('f_ovAdd').onclick = function () { F.addOverlay(Object.keys(F._ovSel || {}), $('f_ovMode').value); };
    $('f_ovPlots').addEventListener('click', function (ev) { var k = ev.target.getAttribute('data-ovx'); if (k !== null) { F.overlays.splice(+k, 1); F.render(); } });
    function ovData(id) { var m = F.maths.filter(function (x) { return x.id === id; })[0]; if (m) return { d: m.data, color: m.color, unit: m.unit || '' }; var s = cur(), p = pidOf(s, id); if (!p || !F.ch[id]) return null; return { d: F.proc(id), color: F.ch[id].color, unit: uf(p).unit }; }
    F.ovSeries = function (o) {
      var g = F.grid, xs = new Float64Array(g.n); for (var i = 0; i < g.n; i++) xs[i] = g.t0 + i * g.dt;
      return o.ids.map(function (id) { var r = ovData(id); if (!r || !r.d) return null; var ys = r.d; if (o.mode === 'norm') { var st = IDS.stats(r.d), sp = (st.max - st.min) || 1; ys = new Float64Array(r.d.length); for (var k = 0; k < ys.length; k++) ys[k] = (r.d[k] - st.min) / sp * 100; } return { xs: xs, ys: ys, color: r.color, width: 1.4, id: id, unit: r.unit }; }).filter(Boolean);
    };
    F.renderOverlays = function (view) {
      var host = $('f_ovPlots'), s = cur(); if (!s || !F.grid) { host.innerHTML = ''; F.ovPlots = []; F.ovSig = ''; return; }
      var sig = F.overlays.map(function (o) { return o.key + ':' + o.mode; }).join(';') + '|' + F.laneH;
      if (sig !== F.ovSig) {
        host.innerHTML = ''; F.ovPlots = [];
        F.overlays.forEach(function (o, k) {
          var wrap = document.createElement('div'); wrap.className = 'f-lane f-ov'; wrap.setAttribute('data-ov', k); wrap.style.cssText = 'border-top:2px solid var(--line);margin-top:8px;padding-top:4px';
          wrap.innerHTML = '<div class="row f-ovtitle"><button class="f-lx" data-ovx="' + k + '" title="Close this overlay lane">×</button><b>Overlay ' + (k + 1) + '</b><span class="legend">' + o.ids.map(function (id) { var r = ovData(id); return '<span><i style="background:' + (r ? r.color : '#999') + '"></i>' + esc(id) + '</span>'; }).join('') + '</span><span class="hint">' + (o.mode === 'norm' ? 'normalized 0–100 % per PID' : 'raw values, shared Y') + '</span></div>';
          host.appendChild(wrap);
          F.ovPlots.push(new Plot(wrap, { height: F.laneH + 60, tip: function (x) { return F.ovTip(o, x); }, onView: function (v) { F.range = v; requestReadout(); } }));
        });
        F.ovSig = sig;
      }
      var g = F.grid;
      F.ovPlots.forEach(function (p, k) { var o = F.overlays[k]; p.data = { xMin: g.t0, xMax: g.t0 + (g.n - 1) * g.dt, series: F.ovSeries(o), markers: [{ x: 0, color: '#9a3412', dash: [2, 3] }], xLabel: 'time from IDS trigger (s)', yLabel: o.mode === 'norm' ? '% of own range' : '', keepView: true }; if (view) p.view = view.slice(); p.draw(); });
      var allP = F.plots.concat(F.ovPlots); allP.forEach(function (p) { p.links = allP.filter(function (q) { return q !== p; }); });
    };
    F.ovTip = function (o, x) { F.hoverX = x; requestReadout(); return ['t = ' + x.toFixed(3) + ' s'].concat(o.ids.map(function (id) { var r = ovData(id); return r ? id + ': ' + f3(valAt(r.d, x)) + ' ' + r.unit : id + ': –'; })).join('\n'); };
    F.lanes = function () {
      var s = cur(); if (!s) return [];
      var L = s.pids.filter(function (p) { return F.ch[p.id].on; }).sort(function (a, b) { return (F.ch[b.id].pin - F.ch[a.id].pin) || (a.idx - b.idx); }).map(function (p) { return { id: p.id, pid: p }; });
      F.maths.forEach(function (m) { if (m.on && m.data) L.push({ id: m.id, math: m }); });
      return L;
    };
    F.refFor = function (l) { if (!ref()) return null; return l.math ? l.math.refData : (pidOf(ref(), l.id) ? F.proc(l.id, true) : null); };
    function laneData(l, last) {
      var g = F.grid, xs = new Float64Array(g.n); for (var i = 0; i < g.n; i++) xs[i] = g.t0 + i * g.dt;
      var live = l.math ? l.math.data : F.proc(l.id), color = l.math ? l.math.color : F.ch[l.id].color, series = [], points = [];
      var rd = F.refOn ? F.refFor(l) : null;
      if (rd) series.push({ xs: xs, ys: rd, color: hexA(color, 0.5), width: 1.4, dash: [6, 4], ref: true });
      series.push({ xs: xs, ys: live, color: color, width: 1.3 });
      if (F.rawDots && l.pid) { var p = l.pid, c = F.ch[l.id], u = uf(p).f, v = F.range || [g.t0, g.t0 + g.n * g.dt]; for (var k = 0; k < p.n && points.length < 4000; k++) { var t = p.t[k] + c.shift; if (t < v[0] || t > v[1]) continue; points.push({ x: t, y: (u ? u(p.eng[k]) : p.eng[k]) * c.gain + c.off, r: 1.6, color: hexA(color, 0.75) }); } }
      var d = { xMin: g.t0, xMax: g.t0 + (g.n - 1) * g.dt, series: series, points: points, markers: [{ x: 0, color: '#9a3412', dash: [2, 3] }], noX: !last, xLabel: last ? 'time from IDS trigger (s)' : '', keepView: true };
      if (l.pid && F.ch[l.id].yMode === 'fix' && F.ch[l.id].yMax > F.ch[l.id].yMin) d.yFix = [F.ch[l.id].yMin, F.ch[l.id].yMax];
      return d;
    }
    F.render = function () {
      var s = cur(); $('f_empty').classList.toggle('hide', !!s); $('f_res').classList.toggle('hide', !s);
      ['f_tbCard', 'f_chCard', 'f_mathCard'].forEach(function (id) { $(id).classList.toggle('hide', !s); });
      $('f_btnCsv').disabled = !s; $('f_btnPrint').disabled = !s; $('f_btnClose').disabled = !F.sessions.length && !F.refs.length; $('f_btnInfo').classList.toggle('hide', !s); $('f_recSel').classList.toggle('hide', !F.sessions.length); if (!s) $('f_info').classList.add('hide');
      if (!s || !F.grid) { F.renderOverlays(null); return; }
      var multi = F.cols > 1, lanes = F.lanes(), sig = lanes.map(function (l) { return l.id; }).join(',') + '|' + F.laneH + '|' + F.cols, view = F.plots.length && F.plots[0].view ? F.plots[0].view.slice() : null;
      if (sig !== F.laneIds) {
        $('f_plots').innerHTML = ''; F.plots = [];
        lanes.forEach(function (l, i) {
          var wrap = document.createElement('div'); wrap.className = 'f-lane'; wrap.setAttribute('data-lane', l.id);
          var col = l.math ? l.math.color : F.ch[l.id].color, u = l.math ? (l.math.unit || '') : uf(l.pid).unit;
          var ttl = l.id + ' ' + u + (l.math ? ' · math: ' + (l.math.label || '') : ' · ' + l.pid.longName);
          wrap.innerHTML = '<div class="hint f-ltitle" title="' + esc(ttl) + '"><button class="f-lx" data-lx="' + esc(l.id) + '" title="Close this lane">×</button><b style="color:' + col + '">' + esc(l.id) + '</b> ' + esc(u) + (l.math ? ' · math: ' + esc(l.math.label || '') : ' · ' + esc(l.pid.longName)) + '</div>';
          $('f_plots').appendChild(wrap);
          F.plots.push(new Plot(wrap, { height: F.laneH + (multi || i === lanes.length - 1 ? 18 : 0), tip: function (x) { return F.tip(x); }, onView: function (v) { F.range = v; requestReadout(); } }));
        });
        F.plots.forEach(function (p) { p.links = F.plots.filter(function (q) { return q !== p; }); });
        F.laneIds = sig;
      }
      lanes.forEach(function (l, i) { var p = F.plots[i]; p.data = laneData(l, multi || i === lanes.length - 1); if (view) p.view = view.slice(); p.draw(); });
      F.renderOverlays(view);
      $('f_legend').innerHTML = ref() && F.refOn ? '<span><i style="background:#1f4e9c"></i>live / test (solid)</span><span><i style="background:repeating-linear-gradient(90deg,rgba(31,78,156,.5) 0 6px,transparent 6px 10px)"></i>Normal Values reference (dashed, offset ' + F.refOff.toFixed(2) + ' s)</span>' : '';
      F.renderReadout(); F.renderSummary();
    };
    function valAt(arr, x) { var g = F.grid; if (!arr) return NaN; var i = Math.round((x - g.t0) / g.dt); return i >= 0 && i < arr.length ? arr[i] : NaN; }
    F.valAt = valAt;
    function enumTxt(l, v) { var m = l.pid && l.pid.conv.enumMap; return m && isFinite(v) ? (m[Math.round(v)] || String(v)) : f3(v); }
    F.tip = function (x) {
      F.hoverX = x; requestReadout();
      var lines = ['t = ' + x.toFixed(3) + ' s'];
      F.lanes().forEach(function (l) {
        var live = l.math ? l.math.data : F.proc(l.id), rd = F.refOn ? F.refFor(l) : null, v = valAt(live, x), u = l.math ? (l.math.unit || '') : uf(l.pid).unit, line = l.id + ': ' + enumTxt(l, v) + ' ' + u;
        if (rd) { var r = valAt(rd, x); line += '   ref ' + enumTxt(l, r) + (F.refDelta ? '   Δ ' + f3(v - r) : ''); }
        lines.push(line);
      });
      return lines.join('\n');
    };
    var rq = 0; function requestReadout() { if (rq) return; rq = requestAnimationFrame(function () { rq = 0; F.renderReadout(); }); }
    F.renderReadout = function () {
      var g = F.grid; if (!g || !cur()) return; var v = F.range || [g.t0, g.t0 + (g.n - 1) * g.dt], i0 = Math.max(0, Math.floor((v[0] - g.t0) / g.dt)), i1 = Math.min(g.n, Math.ceil((v[1] - g.t0) / g.dt) + 1), x = F.hoverX, hasRef = !!ref() && F.refOn;
      var h = '<thead><tr><th>Channel</th><th>unit</th><th title="raw samples in the .ddl">raw n</th><th title="median raw poll rate">raw Hz</th><th title="points on the common time base">grid n</th><th>cursor</th>' + (hasRef ? '<th>ref</th>' + (F.refDelta ? '<th>Δ cursor</th>' : '') : '') + '<th>min</th><th>avg</th><th>max</th>' + (hasRef ? '<th>ref avg</th><th>Δ mean</th><th>Δ rms</th>' : '') + '</tr></thead><tbody>';
      F.lanes().forEach(function (l) {
        var live = l.math ? l.math.data : F.proc(l.id), rd = F.refFor(l), st = IDS.stats(live, i0, i1), col = l.math ? l.math.color : F.ch[l.id].color;
        var cv = x === null ? NaN : valAt(live, x), rv = x === null ? NaN : valAt(rd, x);
        h += '<tr data-row="' + esc(l.id) + '"><td><b style="color:' + col + '">' + esc(l.id) + '</b></td><td>' + esc(l.math ? (l.math.unit || '') : uf(l.pid).unit) + '</td><td>' + (l.pid ? l.pid.n : '–') + '</td><td>' + (l.pid && isFinite(l.pid.pollHz) ? l.pid.pollHz.toFixed(1) : '–') + '</td><td>' + g.n + '</td><td>' + enumTxt(l, cv) + '</td>';
        if (hasRef) h += '<td>' + (rd ? enumTxt(l, rv) : '–') + '</td>' + (F.refDelta ? '<td>' + (rd ? f3(cv - rv) : '–') + '</td>' : '');
        h += '<td>' + f3(st.min) + '</td><td>' + f3(st.avg) + '</td><td>' + f3(st.max) + '</td>';
        if (hasRef) { if (rd) { var rs = IDS.stats(rd, i0, i1), ds = IDS.deltaStats(live, rd, i0, i1); h += '<td>' + f3(rs.avg) + '</td><td>' + f3(ds.mean) + '</td><td>' + f3(ds.rms) + '</td>'; } else h += '<td>–</td><td>–</td><td>–</td>'; }
        h += '</tr>';
      });
      $('f_readTab').innerHTML = h + '</tbody>';
      $('f_curInfo').textContent = 'window ' + v[0].toFixed(2) + ' … ' + v[1].toFixed(2) + ' s' + (x !== null ? ' · cursor ' + x.toFixed(3) + ' s' : ' · hover the chart for cursor values');
    };
    F.renderSummary = function () {
      var s = cur(), g = F.grid, r = ref(); if (!s) return;
      function kv(a, b) { return '<div>' + a + '</div><div>' + b + '</div>'; }
      var dts = s.pids.map(function (p) { return p.dtMedian; }).filter(function (x) { return x > 0; }), dups = s.pids.reduce(function (a, p) { return a + p.dupTicks; }, 0), ns = s.pids.reduce(function (a, p) { return a + p.n; }, 0), md = IDS.median(dts);
      var h = '<div class="h">Live / test recording</div>' + kv('File', esc(s.fileName)) + kv('Module · type', esc(s.module) + ' · ' + (s.kind === 'generic' ? 'generic OBD-II (Mode 1)' : 'enhanced PCM datalogger')) + kv('Recording index', s.index) + kv('PIDs', s.pidCount + ' (' + ns.toLocaleString() + ' raw samples)') +
        kv('Span', s.tFirst.toFixed(2) + ' … ' + s.tLast.toFixed(2) + ' s (' + (s.tLast - s.tFirst).toFixed(1) + ' s; trigger window −' + (s.preMs / 1000) + ' / +' + (s.postMs / 1000) + ' s)') + kv('Raw poll interval (median of PIDs)', (md * 1000).toFixed(1) + ' ms (' + (1 / md).toFixed(2) + ' Hz per PID)') + kv('Same-tick duplicates', dups.toLocaleString() + ' (IDS tick ≈ 15.6 ms; merged before resampling)') +
        kv('Common time base', g ? g.n + ' points @ ' + (+(1 / g.dt).toFixed(3)) + ' Hz (dt ' + (+(g.dt * 1000).toFixed(1)) + ' ms), ' + (F.mode === 'zoh' ? 'zero-order hold' : 'linear') : '–') + kv('Parse', s.parseMs + ' ms · ' + (s.bytes / 1e6).toFixed(2) + ' MB' + (s.warnings.length ? ' · <span class="flag">' + esc(s.warnings.join('; ')) + '</span>' : ''));
      if (r) { var mt = IDS.matchSessions(s, r); h += '<div class="h">Normal Values reference</div>' + kv('File', esc(r.fileName)) + kv('Module', esc(r.module) + (r.kind !== s.kind ? ' <span class="flag">(different recording type)</span>' : '')) + kv('Matched PIDs (by mnemonic)', mt.matched.length + ' of ' + s.pidCount + (mt.liveOnly.length ? ' · live only: ' + esc(mt.liveOnly.slice(0, 8).join(', ')) + (mt.liveOnly.length > 8 ? '…' : '') : '') + (mt.refOnly.length ? ' · ref only: ' + esc(mt.refOnly.slice(0, 8).join(', ')) : '')) + kv('Reference offset', F.refOff.toFixed(2) + ' s (ref span ' + (r.tFirst + F.refOff).toFixed(1) + ' … ' + (r.tLast + F.refOff).toFixed(1) + ' s)'); $('f_refInfo').textContent = mt.matched.length + ' / ' + s.pidCount + ' PIDs matched by mnemonic. Reference uses each PID card\'s filter / shift / gain so traces compare like-for-like.'; }
      $('f_sum').innerHTML = h;
      $('f_perf').textContent = 'parse ' + s.parseMs + ' ms · resample + filter ' + (F._ms || 0) + ' ms';
      $('f_gridInfo').textContent = g ? g.n + ' points · dt ' + (+(g.dt * 1000).toFixed(1)) + ' ms · ' + g.t0.toFixed(2) + ' … ' + (g.t0 + (g.n - 1) * g.dt).toFixed(2) + ' s. Every PID is resampled onto this grid before filters, shifts and math.' : '';
    };
    F.renderPidTab = function () {
      var s = cur(); if (!s) return;
      var h = '<thead><tr><th>#</th><th>Mnemonic</th><th>Description</th><th>Conversion</th><th>Formula</th><th title="descriptor snapshot (raw → IDS value) recomputed with the formula">Check</th><th>unit</th><th>raw n</th><th>dup</th><th>poll Hz</th><th>first s</th><th>last s</th><th>status</th></tr></thead><tbody>';
      s.pids.forEach(function (p, i) { var v = p.conv.verified; h += '<tr><td>' + (i + 1) + '</td><td><b>' + esc(p.id) + '</b>' + (p.flagged ? ' #' : '') + '</td><td style="text-align:left">' + esc(p.longName) + '</td><td style="text-align:left">' + esc(p.conversion) + '</td><td style="text-align:left">' + esc(p.conv.note) + '</td><td>' + (v ? '✓' : v === null ? 'n/a' : '<span class="flag">✗</span>') + '</td><td>' + esc(uf(p).unit) + '</td><td>' + p.n + '</td><td>' + p.dupTicks + '</td><td>' + (isFinite(p.pollHz) ? p.pollHz.toFixed(1) : '–') + '</td><td>' + p.tFirst.toFixed(2) + '</td><td>' + p.tLast.toFixed(2) + '</td><td>' + esc(Object.keys(p.statusCounts).join('/')) + '</td></tr>'; });
      $('f_pidTab').innerHTML = h + '</tbody>';
    };
    F.rebuild = function (full) {
      var t0 = performance.now(); F.cache = {}; F.buildGrid(); if (full) { F.laneIds = ''; F.range = null; }
      if (cur()) { F.renderGroups(); F.renderMathCtl(); F.computeMaths(); }
      F.renderChList(); F.renderMath(); F.renderPidTab(); F._ms = Math.round(performance.now() - t0); F.render();
    };

    /* ---------- CSV export (common time base: live channels, math, reference) ---------- */
    F.csv = function () {
      var s = cur(), g = F.grid; if (!s || !g) return '';
      var cols = [], lanes = F.lanes();
      lanes.forEach(function (l) { cols.push({ name: l.id, unit: l.math ? (l.math.unit || '') : uf(l.pid).unit, data: l.math ? l.math.data : F.proc(l.id) }); });
      if (ref() && F.refOn) lanes.forEach(function (l) { var rd = F.refFor(l); if (rd) cols.push({ name: 'REF_' + l.id, unit: l.math ? (l.math.unit || '') : uf(l.pid).unit, data: rd }); });
      var meta = ['Diagnostic Tool Analyzer - Ford IDS', 'recording: ' + s.module + ' #' + s.index + ', ' + s.pidCount + ' PIDs', 'time base: ' + (+(1 / g.dt).toFixed(4)) + ' Hz, ' + F.mode + ', t = 0 at IDS trigger'];
      if (ref()) meta.push('reference: ' + ref().module + ' #' + ref().index + ', offset ' + F.refOff + ' s');
      return IDS.toCSV(g, cols, meta);
    };
    $('f_btnCsv').onclick = function () { var txt = F.csv(); if (!txt) return; var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv' })); a.download = 'ford-ids_' + cur().module.replace(/\W+/g, '') + '_' + cur().index + '_resampled.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
    F.render();
  })();

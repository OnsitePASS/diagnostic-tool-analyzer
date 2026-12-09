  /* ======================= TAB 5 · 2.5.1 Engine calculation presets (Math Channels card) =======================
     VE, Calculated Load, Load Percent, Absolute Load, Single Cylinder Fill, Fuel Flow Rate, Fuel per Cylinder.
     Formulas live in ids-formulas.js (window.IDSF). Each input is a PID from the recording or a manual constant with units.
     Results are ordinary Ford IDS math channels (def.type 'formula'), so they draw as lanes, export to CSV and save in packages. */
  (function () {
    var F = window.__F, X = window.IDSF; if (!F || !X || !document.getElementById('f_eng')) return;
    function $(id) { return document.getElementById(id); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    var E = F.eng = { key: '', inp: {}, peakMode: 'disp', fuel: 'gasoline', outs: { gs: true, lh: true, gph: false } };
    var host = $('f_eng');
    host.innerHTML = '<div class="cs-ch" id="f_engBox" style="margin:6px 0;border-left:3px solid #1f4e9c">' +
      '<div class="row"><b>Engine calculations</b><select id="f_engPreset"><option value="">\u2014 choose a preset \u2014</option>' + X.PRESETS.map(function (p) { return '<option value="' + p.key + '">' + esc(p.label) + '</option>'; }).join('') + '</select>' +
      '<button type="button" id="f_engQ" class="ig-q" title="Formula, units and sources" style="border-radius:50%;width:20px;height:20px;padding:0;font-weight:700">?</button></div>' +
      '<div id="f_engBody" class="hide"><div id="f_engWords" class="hint" style="margin-top:4px"></div><div id="f_engMath" class="mono" style="margin:3px 0;font-size:12px"></div>' +
      '<div class="row hide" id="f_engPeakRow"><label>Peak airflow</label><select id="f_engPeak"><option value="disp">Estimate from engine size: 1.184 g/L \u00d7 L \u00d7 RPM \u00f7 120 (100 % fill at standard air)</option><option value="fixed">One number (manual, or the highest MAF in this recording)</option></select></div>' +
      '<div class="row hide" id="f_engFuelRow"><label>Fuel</label><select id="f_engFuel">' + Object.keys(X.FUELS).map(function (k) { return '<option value="' + k + '">' + esc(X.FUELS[k].label) + ' (AFR ' + X.FUELS[k].afr + ':1, ' + X.FUELS[k].rho + ' kg/L)</option>'; }).join('') + '</select></div>' +
      '<div class="row hide" id="f_engOutRow"><label>Show as</label><label><input type="checkbox" data-eo="gs"> g/s</label><label><input type="checkbox" data-eo="lh"> L/h</label><label><input type="checkbox" data-eo="gph"> gal/h (US)</label></div>' +
      '<div id="f_engInputs"></div>' +
      '<div class="hint" id="f_engFixed" style="margin:4px 0">A <b>manual value</b> is a fixed number: it stays the same for the <b>whole recording</b>. Pick a PID when the value changes while you drive. Values marked <span class="flag">assumed</span> are defaults, not measured \u2014 change them if you know better.</div>' +
      '<div class="row"><label>Name</label><input id="f_engName" style="width:130px"><button type="button" id="f_engAdd">Add calculation lane</button></div></div></div>';
    var ids = function () { var s = F.sessions[F.active]; return s ? s.pids : []; };
    function pidUnit(p) { try { return F.uf(p).unit || ''; } catch (e) { return p.unit || ''; } }
    /* The unit a chosen PID is in. If the file's unit is one this input understands, it is used as is (the page already converts metric / US display units).
       Otherwise the user has to say what the PID is in: o.punit holds that, o.pidFit says which case we are in. */
    function pidByIdx(id) { var l = ids(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
    function pidUnitNote(o, meta) {
      var q = pidByIdx(o.pid); if (!q) return; var u = pidUnit(q); o.pidFit = X.canUse(meta.dim, u); o.fileUnit = u;
      if (o.pidFit) { if (o.punit && !X.canUse(meta.dim, o.punit)) o.punit = ''; if (!o.punit) o.punit = u; }
      else { o.punit = meta.unit; o.tag = (o.tag ? o.tag + ' \u2014 ' : '') + 'the file gives ' + (u ? '"' + u + '"' : 'no unit') + ' for this PID; assumed ' + (meta.unit || 'a plain number') + ' \u2014 change the unit if that is wrong'; }
    }
    function vehDisp() {
      var V = window.DTAVeh, r = V ? V.get(5) : {}, vh = V && V.veh ? V.veh(5) : {}, m;
      if (r && +r.dispL > 0) return { v: +r.dispL, tag: 'from the vehicle record' };
      if (vh && (m = /([\d.]+)\s*L/i.exec(vh.engine || ''))) return { v: +m[1], tag: 'from the VIN decode' };
      var s = F.sessions[F.active], d = s ? X.dispFromName(s.fileName) : null; if (d) return { v: d, tag: 'from the IDS file name (' + d + 'L)' };
      return null;
    }
    function vehCyl() { var V = window.DTAVeh, r = V ? V.get(5) : {}; return r && +r.cyl > 0 ? { v: +r.cyl, tag: 'from the vehicle record' } : null; }
    function seed(k) {
      var meta = X.INPUTS[k], sug = meta.manualOnly ? null : X.suggest(k, null, ids()), o = { mode: sug ? 'pid' : 'man', pid: sug || '', value: '', unit: meta.unit, tag: '' };
      if (sug) { o.tag = 'suggested from the PID name'; pidUnitNote(o, meta); }
      else if (k === 'DISP') { var d = vehDisp(); if (d) { o.value = d.v; o.tag = d.tag; } else o.tag = 'type the engine size'; }
      else if (k === 'CYL') { var c = vehCyl(); if (c) { o.value = c.v; o.tag = c.tag; } else o.tag = 'type the number of cylinders'; }
      else if (meta.fuelKey) { o.value = X.FUELS[E.fuel][meta.fuelKey]; o.tag = 'assumed: ' + X.FUELS[E.fuel].label.toLowerCase() + ' (change Fuel above)'; o.assumed = true; }
      else if (meta.def != null) { o.value = meta.def; o.tag = 'assumed: ' + meta.defNote; o.assumed = true; }
      else if (k === 'PEAK') o.tag = 'type it, or use the highest MAF in this recording';
      else if (!meta.manualOnly) o.tag = 'no PID in this recording looks like ' + meta.label.toLowerCase() + ' \u2014 pick any PID from the list, or type a value (to get this PID next time, add it to the IDS datalogger PID list)';
      return o;
    }
    function keysNow() { var p = X.preset(E.key); return p ? X.inputsOf(p, { peakMode: E.peakMode }) : []; }
    /* Every PID of the recording is offered for an input that can come from a PID: the likely ones first (by name), then the other PIDs whose unit fits,
       then the rest (their unit is not recognised, so the user says what it is). */
    function pidSelect(k, meta, o, pl) {
      var c = X.candidates(k, pl, pidUnit), good = c.filter(function (x) { return x.score > 0; }), fit = c.filter(function (x) { return x.score <= 0 && x.fits; }), rest = c.filter(function (x) { return x.score <= 0 && !x.fits; });
      function opt(x) { var nm = x.p.longName && x.p.longName !== x.p.id ? ' \u2014 ' + x.p.longName.slice(0, 44) : ''; return '<option value="' + esc(x.p.id) + '"' + (o.mode === 'pid' && o.pid === x.p.id ? ' selected' : '') + '>PID ' + esc(x.p.id) + ' (' + esc(x.unit || 'no unit') + ')' + esc(nm) + '</option>'; }
      function grp(label, a) { return a.length ? '<optgroup label="' + esc(label) + '">' + a.map(opt).join('') + '</optgroup>' : ''; }
      return '<select data-es="' + k + '" style="max-width:300px"><option value="">Manual value</option>' + grp('Suggested for ' + meta.label.toLowerCase(), good) + grp('Other PIDs with a matching unit', fit) + grp('All other PIDs (you say what unit it is in)', rest) + '</select>';
    }
    function render() {
      var p = X.preset(E.key); $('f_engBody').classList.toggle('hide', !p); if (!p) return;
      $('f_engWords').textContent = p.words; $('f_engMath').textContent = p.math;
      $('f_engPeakRow').classList.toggle('hide', !p.peakModes); $('f_engPeak').value = E.peakMode;
      $('f_engFuelRow').classList.toggle('hide', p.inputs.indexOf('AFR') < 0); $('f_engFuel').value = E.fuel;
      $('f_engOutRow').classList.toggle('hide', !p.outs); [].forEach.call(document.querySelectorAll('#f_engOutRow [data-eo]'), function (c) { c.checked = !!E.outs[c.getAttribute('data-eo')]; });
      if (!$('f_engName').value || $('f_engName').getAttribute('data-auto') === '1') { $('f_engName').value = p.name; $('f_engName').setAttribute('data-auto', '1'); }
      var pl = ids();
      $('f_engInputs').innerHTML = keysNow().map(function (k) {
        var meta = X.INPUTS[k], o = E.inp[k] || (E.inp[k] = seed(k));
        var src = meta.manualOnly ? '<span class="hint">manual value</span>' : pidSelect(k, meta, o, pl);
        var man = o.mode === 'man' ? '<input type="number" step="any" data-ev="' + k + '" value="' + esc(o.value) + '" style="width:80px">' + (meta.units.length > 1 ? '<select data-eu="' + k + '">' + meta.units.map(function (u) { return '<option' + (u === o.unit ? ' selected' : '') + '>' + esc(u) + '</option>'; }).join('') + '</select>' : '<span class="hint">' + esc(meta.units[0]) + '</span>') : (o.mode === 'pid' && o.pidFit === false ? '<label class="hint">PID values are in <select data-pu="' + k + '">' + meta.units.map(function (u) { return '<option value="' + esc(u) + '"' + (u === o.punit ? ' selected' : '') + '>' + esc(u || 'plain number') + '</option>'; }).join('') + '</select></label>' : '');
        var peakBtn = k === 'PEAK' && o.mode === 'man' ? '<button type="button" id="f_engMaxMaf" title="Fill in the highest MAF reading in this recording">Use highest MAF in recording</button>' : '';
        return '<div class="f-engin" data-ek="' + k + '" style="margin-top:6px"><div style="font-size:12px;font-weight:600">' + esc(meta.label) + '</div><div class="row" style="gap:4px">' + src + man + peakBtn + '</div><div class="hint ' + (o.assumed && o.mode === 'man' ? 'flag' : '') + '" data-et="' + k + '" style="font-size:11px">' + esc(o.mode === 'pid' ? (o.tag || 'from the recording') : o.tag) + '</div></div>';
      }).join('');
    }
    function reset() { E.inp = {}; $('f_engName').setAttribute('data-auto', '1'); render(); }
    $('f_engPreset').onchange = function () { E.key = this.value; E.inp = {}; E.peakMode = E.key === 'LOADP' ? 'fixed' : 'disp'; $('f_engName').value = ''; render(); };
    $('f_engPeak').onchange = function () { E.peakMode = this.value; render(); };
    $('f_engFuel').onchange = function () { E.fuel = this.value; ['AFR', 'RHOF'].forEach(function (k) { delete E.inp[k]; }); render(); };
    $('f_engOutRow').addEventListener('change', function (ev) { var k = ev.target.getAttribute('data-eo'); if (k) E.outs[k] = ev.target.checked; });
    $('f_engName').addEventListener('input', function () { this.setAttribute('data-auto', '0'); });
    $('f_engInputs').addEventListener('change', function (ev) {
      var t = ev.target, k;
      if ((k = t.getAttribute('data-es'))) { var o = E.inp[k]; if (t.value) { o.mode = 'pid'; o.pid = t.value; o.punit = ''; o.tag = 'from the recording (changes over time)'; pidUnitNote(o, X.INPUTS[k]); } else { var sd = seed(k); o.mode = 'man'; o.pid = ''; if (o.value === '' || o.value == null) { o.value = sd.mode === 'man' ? sd.value : ''; o.tag = sd.mode === 'man' ? sd.tag : ''; o.assumed = sd.assumed; } if (!o.tag) o.tag = 'typed value'; if (o.value === '' && X.INPUTS[k].def != null) { o.value = X.INPUTS[k].def; o.tag = 'assumed: ' + X.INPUTS[k].defNote; o.assumed = true; } } render(); }
      else if ((k = t.getAttribute('data-eu'))) { E.inp[k].unit = t.value; }
      else if ((k = t.getAttribute('data-pu'))) { E.inp[k].punit = t.value; }
    });
    $('f_engInputs').addEventListener('input', function (ev) { var k = ev.target.getAttribute('data-ev'); if (k) { var o = E.inp[k]; o.value = ev.target.value; o.assumed = false; o.tag = 'typed value (fixed for the whole recording)'; var tg = document.querySelector('[data-et="' + k + '"]'); if (tg) { tg.textContent = o.tag; tg.classList.remove('flag'); } } });
    $('f_engInputs').addEventListener('click', function (ev) {
      if (ev.target.id !== 'f_engMaxMaf') return; var maf = E.inp.MAF, s = F.sessions[F.active]; if (!maf || maf.mode !== 'pid') { alert('Pick the MAF PID first (the highest reading comes from it).'); return; }
      var a = F.pidSeries(maf.pid); if (!a) return; var list = s.pids.map(function (p) { return p.id; }), ld = ['LOAD', 'LOAD_PCT', 'CALC_LOAD', 'TP_REL', 'TP', 'ETC_ACT'].filter(function (x) { return list.indexOf(x) >= 0; })[0], lv = ld ? F.pidSeries(ld) : null;
      var mx = -Infinity, mxAll = -Infinity; for (var i = 0; i < a.data.length; i++) { var v = a.data[i]; if (!isFinite(v)) continue; if (v > mxAll) mxAll = v; if (lv && lv.data[i] >= 70 && v > mx) mx = v; }
      var hi = isFinite(mx), use = hi ? mx : mxAll; if (!isFinite(use)) return;
      var o = E.inp.PEAK; o.mode = 'man'; o.value = +use.toFixed(2); o.unit = (maf.pidFit === false && maf.punit) || a.unit; o.assumed = true;
      o.tag = hi ? 'highest ' + maf.pid + ' in this recording while ' + ld + ' \u2265 70 % \u2014 only true peak airflow if the engine reached wide-open throttle at high RPM' : 'highest ' + maf.pid + ' in this whole recording (no high-load reading found) \u2014 NOT a proven wide-open-throttle peak';
      render();
    });
    function buildDef(out) {
      var inputs = {}; keysNow().forEach(function (k) { var o = E.inp[k]; inputs[k] = o.mode === 'pid' ? (o.pidFit === false && o.punit ? { pid: o.pid, unit: o.punit } : { pid: o.pid }) : { value: o.value === '' ? '' : +o.value, unit: o.unit, note: o.tag || '' }; });
      var d = { type: 'formula', key: E.key, inputs: inputs }; var p = X.preset(E.key); if (p.peakModes) d.peakMode = E.peakMode; if (out) d.out = out; if (p.inputs.indexOf('AFR') >= 0) d.fuel = E.fuel; return d;
    }
    function describe(d) { return X.preset(d.key).label + ' \u00b7 ' + X.inputsOf(X.preset(d.key), d).map(function (k) { var i = d.inputs[k]; return k + '=' + (i.pid ? i.pid + (i.unit ? ' (' + i.unit + ')' : '') : i.value + (i.unit ? ' ' + i.unit : '') + ' (fixed)'); }).join(', '); }
    $('f_engAdd').onclick = function () {
      var p = X.preset(E.key); if (!p || !F.sessions[F.active]) return;
      var outs = p.outs ? p.outs.filter(function (o) { return E.outs[o[0]]; }) : [null]; if (!outs.length) { alert('Tick at least one unit under "Show as".'); return; }
      var base = $('f_engName').value || p.name, added = 0;
      outs.forEach(function (o, i) { var d = buildDef(o ? o[0] : null); var nm = o && outs.length > 1 ? base + (o[0] === 'gs' ? '' : '_' + o[0].toUpperCase()) : base; if (F.addMath(nm, d, describe(d))) added++; });
      if (added && window.DTAVeh) { var r = {}; if (E.inp.DISP && E.inp.DISP.mode === 'man' && +E.inp.DISP.value > 0 && /typed/.test(E.inp.DISP.tag || '')) r.dispL = X.toSI('volume', E.inp.DISP.unit, +E.inp.DISP.value) * 1000; if (E.inp.CYL && +E.inp.CYL.value > 0 && /typed/.test(E.inp.CYL.tag || '')) r.cyl = +E.inp.CYL.value; if (Object.keys(r).length && window.DTAVeh.key(5)) window.DTAVeh.set(r, 5); }
    };
    $('f_engQ').onclick = function () {
      var p = X.preset(E.key), list = p ? [p] : X.PRESETS;
      var h = list.map(function (q) { return '<h4 style="margin:8px 0 2px">' + esc(q.label) + ' <span class="hint">(' + esc(q.unit) + (q.outs ? ', ' + q.outs.map(function (o) { return o[1]; }).join(' / ') : '') + ')</span></h4><div>' + esc(q.words) + '</div><div class="mono" style="font-size:12px;margin:3px 0">' + esc(q.math) + '</div>' + (q.note ? '<div class="hint">' + esc(q.note) + '</div>' : '') + '<div class="hint"><b>Sources:</b><ul style="margin:2px 0 0 18px;padding:0">' + q.src.map(function (k) { return '<li>' + esc(X.SRC[k] || k) + '</li>'; }).join('') + '</ul></div>'; }).join('');
      h += '<p class="hint" style="margin-top:8px">Manual values are fixed for the whole recording. Air density uses \u03c1 = BARO \u00f7 (R \u00b7 T), R = 287.05 J/(kg\u00b7K). Results are calculated from the logged PIDs and the values you type; they are not read from the PCM.</p>';
      if (window.DTAModal) DTAModal(p ? p.label : 'Engine calculation presets', '<div style="max-height:60vh;overflow:auto">' + h + '</div>', [['Close', null]]);
    };
    var rmc = F.renderMathCtl; F.renderMathCtl = function () { rmc.apply(this, arguments); E.inp = {}; render(); };
    F.engRender = render; F.engReset = reset; F.engDef = buildDef;
  })();

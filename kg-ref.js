  /* ======================= KNOWN GOOD REFERENCE (CKP CMP Firing page only) =======================
     "Upload Known Good Waveform": VIN step -> reference step (the page's own CKP/CMP analysis engine) -> save in a local database keyed by VIN
     -> compare step (a vehicle-under-test capture against a saved reference, side by side, with flags and a plain-word verdict).
     Database: IndexedDB in the browser, a JSON file in the app's userData folder on the desktop (window.scopeDesktop.kgLoad / kgSave).
     Schema (version 1): { kind:'onsitepass-known-good-db', version:1, entries:{ <VIN>: { vin, vehicle:{year,make,model,trim,engine,source}, updatedAt,
        references:[ { id, savedAt, file, summary:{...}, wave:{ n, step, channels:[{name, role, y:[0..1]}] } } ] } } }
     The page keeps ONE reference per VIN (saving again asks before replacing); the schema allows several per VIN for later. Only a
     2880-point, one-cycle (0-720 deg) normalised waveform is stored, never the raw capture. */
  (function () {
    var WAVE_N = 2880, DB_KIND = 'onsitepass-known-good-db';
    var KG = window.__KG = { db: { entries: {} }, mode: 'memory', ref: null, test: null, last: null, tol: { camDeg: 1.5, fireDeg: 3 } };
    function wrap(d) { d = ((d % 720) + 720) % 720; return d > 360 ? d - 720 : d; } // signed difference within one 720-degree engine cycle
    function fx(v, d) { return isFinite(v) ? (+v).toFixed(d === undefined ? 1 : d) : '–'; }

    /* ---------- analysis (same engine as the page: roles guess -> analog-to-digital -> CKP.analyze) ---------- */
    KG.analyzeCap = function (cap, roles, types) {
      var g = roles ? null : guess(cap); roles = (roles || g.roles).slice();
      var cls = cap.channels.map(function (c) { return PS.classify(c.data); });
      var ty = cap.channels.map(function (c, i) { var t = types && types[i] || 'auto'; return t === 'auto' ? ((cls[i] && cls[i].type) || 'digital') : t; });
      var a = PS.analogToDigitalCap(cap, roles, ty, cls);
      var res = CKP.analyze(a.cap, roles, { polarity: 'auto', phase: undefined, cylinders: NaN, idleStart: NaN });
      return { cap: cap, roles: roles, res: res, conv: a.conv };
    };
    function repCycle(res) { var cs = res.cycles || []; for (var i = 0; i < cs.length; i++) if (cs[i].t0 >= res.idleT0) return cs[i]; return cs[cs.length - 1] || null; }
    KG.summarize = function (an, fileName) {
      var res = an.res, cap = an.cap; if (res.error) throw new Error(res.error);
      var wh = res.wheel, P = wh.pitch, cyc = repCycle(res), sum = {
        file: fileName || cap.fileName || '', wheel: { teeth: wh.teeth, missing: wh.missing, label: wh.label, polarity: wh.polarity, pitchDeg: P, gapRatio: wh.gapRatio },
        gap: { firstGapAtS: res.t0 + wh.edges[wh.gaps[0]] * res.dt, gapsInCapture: wh.gaps.length, note: 'Crank 0° = the first tooth after the missing-tooth gap.' },
        rpm: { idle: res.speed.idleMedian, min: res.speed.toothMin, max: res.speed.toothMax }, cylinders: res.cyl, phaseRule: res.phaseRule || '',
        roles: an.roles.map(function (r, i) { return { channel: cap.channels[i].name, role: r }; }), cams: [], firing: null
      };
      (res.cams || []).forEach(function (c) { sum.cams.push({ role: c.role, channel: c.name, edges: c.groups.map(function (g) { return { type: g.type, deg: +g.med.toFixed(2), teethFromGap: +(g.med / P).toFixed(3), label: CKP.toothLabel(g.med, P), n: g.n, stab: +g.stab.toFixed(2) }; }) }); });
      var fr = (res.firing || []).filter(function (f) { return cyc ? f.t >= cyc.t0 && f.t < cyc.t1 : true; });
      if (fr.length) { var sp = fr.map(function (f) { return f.spark; }).sort(function (a, b) { return a - b; }); sum.firing = { firstDeg: +sp[0].toFixed(2), teethFromGap: +(sp[0] / P).toFixed(3), label: CKP.toothLabel(sp[0], P), perCycle: fr.length, dwellMs: res.firingSummary ? +res.firingSummary.dwellIdle.toFixed(2) : NaN, note: 'Approximate cylinder 1 firing location = first firing / ignition / injector event after the gap in one cycle.' }; }
      var wave = { n: WAVE_N, step: 720 / WAVE_N, channels: [] };
      if (cyc) an.roles.forEach(function (r, i) {
        if (r === 'Unused') return; var d = cap.channels[i].data, s0 = cyc.s0, s1 = cyc.s1, y = new Array(WAVE_N), lo = Infinity, hi = -Infinity, j;
        for (j = 0; j < WAVE_N; j++) { var v = d[Math.max(0, Math.min(d.length - 1, Math.round(s0 + (s1 - s0) * (j + 0.5) / WAVE_N)))]; y[j] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
        var sp2 = hi - lo || 1; for (j = 0; j < WAVE_N; j++) y[j] = +((y[j] - lo) / sp2).toFixed(3); wave.channels.push({ name: cap.channels[i].name, role: r, y: y });
      });
      return { summary: sum, wave: wave };
    };

    /* ---------- database ---------- */
    var IDB = { db: null };
    function idbOpen() { return new Promise(function (res, rej) { try { var rq = indexedDB.open('onsitepass-scope-analyzer', 1); rq.onupgradeneeded = function () { rq.result.createObjectStore('kg', { keyPath: 'vin' }); }; rq.onsuccess = function () { res(rq.result); }; rq.onerror = function () { rej(rq.error); }; } catch (e) { rej(e); } }); }
    function idbAll() { return new Promise(function (res, rej) { var tx = IDB.db.transaction('kg', 'readonly'), rq = tx.objectStore('kg').getAll(); rq.onsuccess = function () { res(rq.result); }; rq.onerror = function () { rej(rq.error); }; }); }
    function idbPut(e) { return new Promise(function (res, rej) { var tx = IDB.db.transaction('kg', 'readwrite'); tx.objectStore('kg').put(e); tx.oncomplete = res; tx.onerror = function () { rej(tx.error); }; }); }
    function idbDel(v) { return new Promise(function (res, rej) { var tx = IDB.db.transaction('kg', 'readwrite'); tx.objectStore('kg').delete(v); tx.oncomplete = res; tx.onerror = function () { rej(tx.error); }; }); }
    function fileSave() { return window.scopeDesktop.kgSave(JSON.stringify({ kind: DB_KIND, version: 1, entries: KG.db.entries })); }
    KG.init = async function () {
      try {
        if (window.scopeDesktop && window.scopeDesktop.kgLoad) { var txt = await window.scopeDesktop.kgLoad(); if (txt) { var o = JSON.parse(txt); if (o && o.kind === DB_KIND) KG.db.entries = o.entries || {}; } KG.mode = 'file'; }
        else { IDB.db = await idbOpen(); (await idbAll()).forEach(function (e) { KG.db.entries[e.vin] = e; }); KG.mode = 'indexeddb'; }
      } catch (e) { console.warn('Known Good database:', e); KG.mode = 'memory'; }
      KG.renderList(); KG.renderCompareSel();
    };
    KG.persist = async function (vin) { if (KG.mode === 'indexeddb') { if (KG.db.entries[vin]) await idbPut(KG.db.entries[vin]); else await idbDel(vin); } else if (KG.mode === 'file') await fileSave(); };
    KG.where = function () { return KG.mode === 'file' ? 'a file in this app’s data folder' : KG.mode === 'indexeddb' ? 'this browser’s local storage (IndexedDB)' : 'memory only — storage is not available here, so export the database before closing'; };
    KG.save = async function (vin, vehicle, an, rec) {
      var old = KG.db.entries[vin], e = { vin: vin, vehicle: vehicle, updatedAt: new Date().toISOString(), references: [{ id: 'r' + Date.now().toString(36), savedAt: new Date().toISOString(), file: rec.summary.file, summary: rec.summary, wave: rec.wave }] };
      if (old && old.references && old.references.length) e.replaced = true; KG.db.entries[vin] = e; await KG.persist(vin); return e;
    };
    KG.remove = async function (vin) { delete KG.db.entries[vin]; await KG.persist(vin); };
    KG.exportJson = function () { return JSON.stringify({ kind: DB_KIND, version: 1, exportedAt: new Date().toISOString(), entries: KG.db.entries }, null, 1); };
    KG.importJson = async function (text, replaceAll) {
      var o; try { o = JSON.parse(text); } catch (e) { throw new Error('That file is not valid JSON.'); }
      if (!o || o.kind !== DB_KIND) throw new Error('This is not a Known Good database file (made with Export database).');
      if (!(o.version >= 1) || o.version > 1) throw new Error('This database was made by a newer version of the app (format ' + o.version + ').');
      var n = 0, keep = Object.keys(KG.db.entries); if (replaceAll) KG.db.entries = {};
      Object.keys(o.entries || {}).forEach(function (v) { var e = o.entries[v]; if (e && e.vin && Array.isArray(e.references)) { KG.db.entries[v] = e; n++; } });
      if (KG.mode === 'indexeddb') { keep.forEach(function (v) { if (!KG.db.entries[v]) idbDel(v); }); for (var v in KG.db.entries) await idbPut(KG.db.entries[v]); } else if (KG.mode === 'file') await fileSave();
      KG.renderList(); KG.renderCompareSel(); return n;
    };

    /* ---------- comparison ---------- */
    KG.migSum = function (s) { // v2.4 change 25: 2.3.0 role names -> new names (copy; the saved record is untouched)
      if (!s || !s.roles || !window.DTA) return s; var o = JSON.parse(JSON.stringify(s)), nr = DTA.migrateRoles(o.roles.map(function (r) { return r.role; }));
      var map = {}; o.roles.forEach(function (r, i) { map[r.role] = nr[i]; r.role = nr[i]; }); (o.cams || []).forEach(function (c) { if (map[c.role]) c.role = map[c.role]; else c.role = DTA.migrateRoles([c.role])[0]; }); return o;
    };
    KG.compare = function (ref, test, tol) {
      tol = tol || KG.tol; var rows = [], flags = [], notes = [], rs = KG.migSum(ref.summary || ref), ts = KG.migSum(test.summary || test);
      function row(item, a, b, diff, status) { rows.push({ item: item, ref: a, test: b, diff: diff, status: status }); }
      var sameWheel = rs.wheel.label === ts.wheel.label && rs.wheel.polarity === ts.wheel.polarity;
      row('Crank wheel', rs.wheel.label + ' (' + rs.wheel.teeth + ' tooth positions)', ts.wheel.label + ' (' + ts.wheel.teeth + ' tooth positions)', '', sameWheel ? 'ok' : 'flag');
      row('Crank polarity used', rs.wheel.polarity + ' edges', ts.wheel.polarity + ' edges', '', rs.wheel.polarity === ts.wheel.polarity ? 'ok' : 'info');
      row('RPM (idle median)', fx(rs.rpm.idle, 0), fx(ts.rpm.idle, 0), fx(ts.rpm.idle - rs.rpm.idle, 0), 'info');
      row('Cylinders (from speed ripple)', rs.cylinders || '–', ts.cylinders || '–', '', 'info');
      row('Channel roles', rs.roles.map(function (r) { return r.role; }).join(', '), ts.roles.map(function (r) { return r.role; }).join(', '), '', 'info');
      if (!sameWheel) { var m = 'The crank wheel differs (known good ' + rs.wheel.label + ', test ' + ts.wheel.label + '), so the angles below are not directly comparable.'; notes.push(m); flags.push({ kind: 'wheel', text: m }); }
      var P = rs.wheel.pitchDeg;
      rs.cams.forEach(function (rc) {
        var tc = ts.cams.filter(function (c) { return c.role === rc.role; })[0] || ts.cams[0];
        rc.edges.forEach(function (re) {
          var cand = tc ? tc.edges.filter(function (e) { return e.type === re.type; }) : [], best = null;
          cand.forEach(function (e) { var d = wrap(e.deg - re.deg); if (!best || Math.abs(d) < Math.abs(best.d)) best = { e: e, d: d }; });
          var nm = rc.role + ' ' + re.type + ' edge';
          if (!best) { row(nm + ' position', fx(re.deg) + '° (' + re.label + ')', 'not found', '', 'flag'); flags.push({ kind: 'cam', text: nm + ' was not found in the test capture.' }); return; }
          var st = Math.abs(best.d) > tol.camDeg ? 'flag' : 'ok';
          row(nm + ' position', fx(re.deg) + '° (' + re.label + ')', fx(best.e.deg) + '° (' + best.e.label + ')', (best.d >= 0 ? '+' : '') + fx(best.d, 2) + '° (' + fx(best.d / P, 2) + ' tooth)', st);
          if (st === 'flag') flags.push({ kind: 'cam', deg: best.d, text: 'Cam sync ' + fx(Math.abs(best.d), 1) + '° ' + (best.d > 0 ? 'late' : 'early') + ' versus known good (' + nm + ': ' + fx(best.e.deg) + '° vs ' + fx(re.deg) + '°, ' + fx(Math.abs(best.d) / P, 2) + ' tooth).' });
        });
      });
      if (!rs.cams.length && !ts.cams.length) row('Cam sync position', 'no cam channel', 'no cam channel', '', 'info');
      else if (rs.cams.length !== ts.cams.length) { var m2 = 'The known good has ' + rs.cams.length + ' cam channel(s) and the test has ' + ts.cams.length + '.'; notes.push(m2); }
      if (rs.firing && ts.firing) {
        var d = wrap(ts.firing.firstDeg - rs.firing.firstDeg), st2 = Math.abs(d) > tol.fireDeg ? 'flag' : 'ok';
        row('Cylinder 1 firing (approx.)', fx(rs.firing.firstDeg) + '° (' + rs.firing.label + ')', fx(ts.firing.firstDeg) + '° (' + ts.firing.label + ')', (d >= 0 ? '+' : '') + fx(d, 2) + '° (' + fx(d / P, 2) + ' tooth)', st2);
        if (st2 === 'flag') flags.push({ kind: 'fire', deg: d, text: 'Cylinder 1 firing ' + fx(Math.abs(d), 1) + '° ' + (d > 0 ? 'late' : 'early') + ' versus known good (' + fx(ts.firing.firstDeg) + '° vs ' + fx(rs.firing.firstDeg) + '°).' });
      } else row('Cylinder 1 firing (approx.)', rs.firing ? fx(rs.firing.firstDeg) + '° (' + rs.firing.label + ')' : 'no firing event in capture', ts.firing ? fx(ts.firing.firstDeg) + '° (' + ts.firing.label + ')' : 'no firing event in capture', '', rs.firing || ts.firing ? 'info' : 'info');
      var verdict = flags.length ? '⚠ ' + flags.map(function (f) { return f.text; }).join(' ') : '✓ Cam sync and cylinder 1 firing match the known good within tolerance (cam ±' + tol.camDeg + '°, firing ±' + tol.fireDeg + '°).';
      return { rows: rows, flags: flags, notes: notes, verdict: verdict, ok: !flags.length };
    };

    /* ---------- UI ---------- */
    var host = document.createElement('div'); host.id = 'kgw_panel'; host.className = 'card hide noprint';
    host.innerHTML =
      '<h2>Known Good Reference <span class="sp"></span><span class="tag">Local database</span><button type="button" id="kgw_close" title="Close this panel">Close</button></h2>' +
      '<div class="hint">A reference is a known-good capture of the same engine. It is saved on this computer, keyed by VIN. <b>Decode</b> is the only button that goes online (NHTSA vPIC); everything else stays here.</div>' +
      '<div class="kg-step"><h3>1 · Vehicle (VIN)</h3><div class="row"><input id="kgw_vin" maxlength="17" placeholder="17-character VIN" style="width:200px;font-family:ui-monospace,Menlo,monospace;text-transform:uppercase;padding:5px 8px;border:1px solid var(--line);border-radius:6px"><button type="button" id="kgw_dec">Decode</button><span id="kgw_vs" class="hint"></span></div>' +
      '<div class="row"><label>Year <input id="kgw_y" size="5"></label><label>Make <input id="kgw_mk" size="12"></label><label>Model <input id="kgw_md" size="16"></label><label>Trim <input id="kgw_tr" size="12"></label><label>Engine <input id="kgw_en" size="10"></label></div>' +
      '<div class="hint" id="kgw_src"></div></div>' +
      '<div class="kg-step"><h3>2 · Reference waveform</h3><div class="row"><button type="button" id="kgw_up" class="pri">Upload known-good waveform…</button><input type="file" id="kgw_file" accept=".mat,.csv,.txt" class="hide"><button type="button" id="kgw_usecur" title="Analyze the capture that is selected in the capture bar">Use the selected capture</button></div><div id="kgw_result"></div><div class="row"><button type="button" id="kgw_save" disabled>Save reference for this VIN</button><span id="kgw_saveMsg" class="hint"></span></div></div>' +
      '<div class="kg-step"><h3>3 · Saved references <span class="hint" id="kgw_where" style="text-transform:none"></span></h3><div class="row"><input id="kgw_search" placeholder="search VIN or vehicle…" style="flex:1;min-width:0;padding:4px 6px;border:1px solid var(--line);border-radius:6px"><button type="button" id="kgw_exp">Export database</button><button type="button" id="kgw_imp">Import database</button><input type="file" id="kgw_impFile" accept=".json,application/json" class="hide"></div><div class="tablewrap" id="kgw_list"></div><div class="hint" id="kgw_listMsg"></div></div>' +
      '<div class="kg-step"><h3>4 · Compare a vehicle under test</h3><div class="row"><label>Saved reference <select id="kgw_refSel"></select></label><label>Test capture <select id="kgw_testSel"></select></label><button type="button" id="kgw_upTest">Upload test waveform…</button><input type="file" id="kgw_testFile" accept=".mat,.csv,.txt" class="hide"></div>' +
      '<div class="row"><label>Cam sync tolerance <input type="number" id="kgw_tolCam" step="0.1" min="0" value="1.5" style="width:64px">°</label><span class="hint" id="kgw_tolCamT"></span><label>Cylinder 1 firing tolerance <input type="number" id="kgw_tolFire" step="0.1" min="0" value="3" style="width:64px">°</label><span class="hint" id="kgw_tolFireT"></span><button type="button" id="kgw_run" class="pri">Compare</button></div>' +
      '<div id="kgw_cmp"></div></div>';
    var sec = document.querySelector('#tab2 > section'); sec.insertBefore(host, sec.firstChild);
    var b = document.createElement('button'); b.id = 'kgw_open'; b.type = 'button'; b.textContent = 'Upload Known Good Waveform'; b.title = 'Save a known-good capture by VIN, or compare a vehicle under test against a saved one';
    $('k_btnOpen').insertAdjacentElement('afterend', b);
    b.onclick = function () { host.classList.remove('hide'); KG.syncVin(); KG.renderList(); KG.renderCompareSel(); host.scrollIntoView({ block: 'nearest' }); };
    $('kgw_close').onclick = function () { host.classList.add('hide'); };
    var css = document.createElement('style'); css.textContent = '#kgw_panel .kg-step{border-top:1px solid var(--line);margin-top:10px;padding-top:6px}#kgw_panel h3{font-size:13px;margin:4px 0 6px}#kgw_panel .row label{display:flex;gap:4px;align-items:center;font-size:12px;color:var(--mut)}#kgw_panel input,#kgw_panel select{padding:4px 6px;border:1px solid var(--line);border-radius:6px;font-size:13px}#kgw_panel table{border-collapse:collapse;width:100%;font-size:12px}#kgw_panel td,#kgw_panel th{border-bottom:1px solid var(--line);padding:4px 6px;text-align:left}#kgw_panel tr.flag td{background:#fff3e6}#kgw_panel tr.ok td:last-child{color:var(--ok)}#kgw_panel .kg-verdict{margin:8px 0;padding:8px 10px;border-radius:8px;font-weight:600}#kgw_panel .kg-verdict.ok{background:#e8f6ee;color:var(--ok)}#kgw_panel .kg-verdict.bad{background:#fff3e6;color:var(--warn)}'; document.head.appendChild(css);

    /* VIN mirror: the panel edits the same per-page VIN record the capture bar shows */
    var VF = { y: 'year', mk: 'make', md: 'model', tr: 'trim', en: 'engine' };
    KG.syncVin = function () {
      var v = CapBar.vinOf(2), val = VIN.validate(v.vin); if (document.activeElement !== $('kgw_vin')) $('kgw_vin').value = v.vin;
      Object.keys(VF).forEach(function (k) { if (document.activeElement !== $('kgw_' + k)) $('kgw_' + k).value = v.vehicle[VF[k]] || ''; });
      $('kgw_vs').textContent = !v.vin ? '' : val.errors.length ? val.errors[0] : val.warnings.length ? '⚠ ' + val.warnings[0] : '✓ valid VIN (17 characters, check digit OK)'; $('kgw_dec').disabled = !val.ok;
      $('kgw_src').textContent = v.source ? 'Decoded by: ' + (v.source === 'vpic' ? 'NHTSA vPIC (online lookup)' : 'this computer only (no internet): year from the 10th character, make from the first 3 — type the model and engine') + '. The fields stay editable and are saved with the reference.' : '';
      $('kgw_where').textContent = '(stored in ' + KG.where() + ')'; KG.updSave();
    };
    document.addEventListener('capbar-vin', function () { KG.syncVin(); });
    $('kgw_vin').addEventListener('input', function () { var c = VIN.validate(this.value), v = CapBar.vinOf(2); this.value = c.vin; if (c.vin !== v.vin) { v.vin = c.vin; v.source = ''; v.message = ''; } if (CapBar.cur === 2) CapBar.renderVin(); KG.syncVin(); });
    Object.keys(VF).forEach(function (k) { $('kgw_' + k).addEventListener('input', function () { CapBar.vinOf(2).vehicle[VF[k]] = this.value; if (CapBar.cur === 2) CapBar.renderVin(); KG.updSave(); }); });
    $('kgw_dec').onclick = function () { CapBar.decodeVin(2).then(function () { KG.syncVin(); }); };

    /* reference analysis */
    function show(an, rec, fileName) {
      var s = rec.summary, h = '<div class="kv">';
      function kv(a, b) { h += '<div>' + a + '</div><div>' + b + '</div>'; }
      kv('File', esc(fileName)); kv('Crank wheel', esc(s.wheel.label) + ' · ' + s.wheel.polarity + ' edges · pitch ' + fx(s.wheel.pitchDeg, 1) + '°');
      kv('Missing-tooth gap', 'first gap at ' + fx(s.gap.firstGapAtS, 3) + ' s · ' + s.gap.gapsInCapture + ' gaps in the capture · crank 0° = first tooth after the gap');
      kv('RPM', fx(s.rpm.idle, 0) + ' idle median (' + fx(s.rpm.min, 0) + '–' + fx(s.rpm.max, 0) + ')'); kv('Cylinders (from speed ripple)', s.cylinders || '–');
      kv('Channel roles', s.roles.map(function (r) { return esc(r.channel) + ' = ' + esc(r.role); }).join(' · '));
      if (s.cams.length) s.cams.forEach(function (c) { kv('Cam sync · ' + esc(c.role), c.edges.map(function (e) { return e.type + ' ' + fx(e.deg) + '° (' + esc(e.label) + ', ' + fx(e.teethFromGap, 2) + ' teeth from gap)'; }).join(' · ')); }); else kv('Cam sync', 'no cam channel in capture');
      kv('Cylinder 1 firing (approx.)', s.firing ? fx(s.firing.firstDeg) + '° (' + esc(s.firing.label) + ', ' + fx(s.firing.teethFromGap, 2) + ' teeth from gap) · ' + s.firing.perCycle + ' event(s) per cycle' : 'no firing event in capture');
      $('kgw_result').innerHTML = h + '</div>' + (s.firing ? '<div class="hint">' + esc(s.firing.note) + '</div>' : '') + (s.phaseRule ? '<div class="hint">Angle note: ' + esc(s.phaseRule) + '.</div>' : '');
      KG.ref = { an: an, rec: rec, fileName: fileName }; KG.updSave();
    }
    KG.analyzeFile = async function (file) {
      busy(true); await tick(); try { var cap = await readCapture(file), an = KG.analyzeCap(cap); var rec = KG.summarize(an, file.name); return { an: an, rec: rec, name: file.name }; } finally { busy(false); }
    };
    KG.analyzeEntry = function (e) { // a capture already loaded on this page (uses its roles / signal types)
      var an = KG.analyzeCap(e.cap, e.roles, e.types); return { an: an, rec: KG.summarize(an, e.name), name: e.name };
    };
    $('kgw_up').onclick = function () { $('kgw_file').click(); };
    $('kgw_file').onchange = async function () { var f = this.files[0]; this.value = ''; if (!f) return; $('kgw_saveMsg').textContent = ''; try { var r = await KG.analyzeFile(f); show(r.an, r.rec, r.name); } catch (e) { KG.ref = null; $('kgw_result').innerHTML = '<div class="banner err">' + esc(f.name) + ': ' + esc(e.message || e) + '</div>'; KG.updSave(); } };
    $('kgw_usecur').onclick = function () { var e = K.files[K.activeIdx]; if (!e) { $('kgw_result').innerHTML = '<div class="banner err">No capture is selected on this page yet.</div>'; return; } try { var r = KG.analyzeEntry(e); show(r.an, r.rec, r.name); } catch (ex) { KG.ref = null; $('kgw_result').innerHTML = '<div class="banner err">' + esc(ex.message || ex) + '</div>'; KG.updSave(); } };
    KG.updSave = function () { var v = CapBar.vinOf(2), val = VIN.validate(v.vin); $('kgw_save').disabled = !(KG.ref && val.ok && val.checkDigitOk !== false); $('kgw_save').title = !KG.ref ? 'Analyze a reference waveform first' : !val.ok ? 'Enter a valid 17-character VIN first' : val.checkDigitOk === false ? 'The VIN check digit does not match — fix the VIN' : ''; };
    $('kgw_save').onclick = async function () {
      var v = CapBar.vinOf(2), vin = v.vin, ex = KG.db.entries[vin], msg = $('kgw_saveMsg');
      if (ex && !KG._confirmReplace) { KG._confirmReplace = true; msg.innerHTML = 'A reference for this VIN already exists (saved ' + esc((ex.updatedAt || '').slice(0, 10)) + '). Press <b>Save</b> again to replace it.'; return; }
      KG._confirmReplace = false;
      var veh = Object.assign({}, v.vehicle, { source: v.source || 'manual' }), e = await KG.save(vin, veh, KG.ref.an, KG.ref.rec);
      msg.textContent = (e.replaced ? 'Replaced and saved' : 'Saved') + ' reference for ' + vin + '.'; KG.renderList(); KG.renderCompareSel();
    };
    $('kgw_vin').addEventListener('input', function () { KG._confirmReplace = false; });

    /* saved list */
    KG.renderList = function () {
      var q = ($('kgw_search').value || '').toLowerCase(), es = Object.keys(KG.db.entries).sort().map(function (k) { return KG.db.entries[k]; }).filter(function (e) { return !q || (e.vin + ' ' + [e.vehicle.year, e.vehicle.make, e.vehicle.model, e.vehicle.engine].join(' ')).toLowerCase().indexOf(q) >= 0; });
      var h = '<table><tr><th>VIN</th><th>Vehicle</th><th>Wheel</th><th>RPM</th><th>Saved</th><th></th></tr>';
      es.forEach(function (e) { var s = e.references[0].summary, car = [e.vehicle.year, e.vehicle.make, e.vehicle.model, e.vehicle.engine].filter(Boolean).join(' '); var del = KG._del === e.vin ? 'Delete? <button type="button" data-kgdel2="' + esc(e.vin) + '">Yes, delete</button> <button type="button" data-kgdel0="1">No</button>' : '<button type="button" data-kguse="' + esc(e.vin) + '">Compare</button> <button type="button" data-kgdel="' + esc(e.vin) + '">Delete</button>'; h += '<tr data-vin="' + esc(e.vin) + '"><td><code>' + esc(e.vin) + '</code></td><td>' + esc(car) + '</td><td>' + esc(s.wheel.label) + '</td><td>' + fx(s.rpm.idle, 0) + '</td><td>' + esc((e.references[0].savedAt || '').slice(0, 10)) + '</td><td>' + del + '</td></tr>'; });
      $('kgw_list').innerHTML = h + '</table>'; $('kgw_listMsg').textContent = es.length ? Object.keys(KG.db.entries).length + ' saved reference' + (Object.keys(KG.db.entries).length > 1 ? 's' : '') + '.' : (Object.keys(KG.db.entries).length ? 'No match.' : 'No saved references yet.'); $('kgw_where').textContent = '(stored in ' + KG.where() + ')';
    };
    $('kgw_search').oninput = function () { KG.renderList(); };
    $('kgw_list').addEventListener('click', async function (ev) {
      var t = ev.target, v;
      if ((v = t.getAttribute('data-kgdel')) !== null) { KG._del = v; KG.renderList(); } else if (t.getAttribute('data-kgdel0') !== null) { KG._del = null; KG.renderList(); }
      else if ((v = t.getAttribute('data-kgdel2')) !== null) { KG._del = null; await KG.remove(v); KG.renderList(); KG.renderCompareSel(); }
      else if ((v = t.getAttribute('data-kguse')) !== null) { $('kgw_refSel').value = v; $('kgw_cmp').scrollIntoView({ block: 'nearest' }); }
    });
    $('kgw_exp').onclick = function () { download(KG.exportJson(), 'DTA_known-good-references_' + new Date().toISOString().slice(0, 10) + '.json'); };
    $('kgw_imp').onclick = function () { $('kgw_impFile').click(); };
    $('kgw_impFile').onchange = async function () { var f = this.files[0]; this.value = ''; if (!f) return; try { var n = await KG.importJson(await f.text(), false); $('kgw_listMsg').textContent = 'Imported ' + n + ' reference(s).'; } catch (e) { $('kgw_listMsg').textContent = e.message || String(e); } };

    /* compare */
    KG.renderCompareSel = function () {
      var rs = $('kgw_refSel'), keep = rs.value, vins = Object.keys(KG.db.entries).sort(), cv = CapBar.vinOf(2).vin;
      rs.innerHTML = vins.length ? vins.map(function (v) { var e = KG.db.entries[v]; return '<option value="' + esc(v) + '">' + esc(v + ' · ' + [e.vehicle.year, e.vehicle.make, e.vehicle.model].filter(Boolean).join(' ')) + '</option>'; }).join('') : '<option value="">(no saved references)</option>';
      rs.value = keep && KG.db.entries[keep] ? keep : (KG.db.entries[cv] ? cv : (vins[0] || ''));
      var ts = $('kgw_testSel'), kt = ts.value; ts.innerHTML = K.files.length ? K.files.map(function (e, i) { return '<option value="' + i + '">' + (i + 1) + '. ' + esc(CapBar.label({ ref: e }) || e.name) + '</option>'; }).join('') : '<option value="">(no captures on this page yet)</option>'; ts.value = kt !== '' && K.files[+kt] ? kt : (K.activeIdx >= 0 ? String(K.activeIdx) : '');
      KG.tolText();
    };
    document.addEventListener('capbar-labels', function () { if (!host.classList.contains('hide')) KG.renderCompareSel(); });
    KG.tolText = function () { var P = (KG.last && KG.last.pitch) || 6; $('kgw_tolCamT').textContent = '= ' + fx(+$('kgw_tolCam').value / P, 2) + ' tooth at 6° per tooth'; $('kgw_tolFireT').textContent = '= ' + fx(+$('kgw_tolFire').value / P, 2) + ' tooth'; };
    ['kgw_tolCam', 'kgw_tolFire'].forEach(function (id) { $(id).oninput = function () { KG.tol.camDeg = Math.max(0, +$('kgw_tolCam').value || 0); KG.tol.fireDeg = Math.max(0, +$('kgw_tolFire').value || 0); KG.tolText(); if (KG.last) KG.runCompare(); }; });
    $('kgw_upTest').onclick = function () { $('kgw_testFile').click(); };
    $('kgw_testFile').onchange = async function () { var f = this.files[0]; this.value = ''; if (!f) return; await K.addFiles([f]); KG.renderCompareSel(); $('kgw_testSel').value = String(K.activeIdx); KG.runCompare(); };
    $('kgw_run').onclick = function () { KG.runCompare(); };
    KG.runCompare = function () {
      var rv = $('kgw_refSel').value, ti = $('kgw_testSel').value, out = $('kgw_cmp'); if (!rv || !KG.db.entries[rv]) { out.innerHTML = '<div class="banner err">Save a reference first, then pick it here.</div>'; return null; }
      if (ti === '' || !K.files[+ti]) { out.innerHTML = '<div class="banner err">Pick a test capture, or upload one.</div>'; return null; }
      var ref = KG.db.entries[rv].references[0], t;
      try { t = KG.analyzeEntry(K.files[+ti]); } catch (e) { out.innerHTML = '<div class="banner err">The test capture could not be analyzed: ' + esc(e.message || e) + '</div>'; return null; }
      var c = KG.compare(ref, t.rec, KG.tol); KG.last = { cmp: c, ref: ref, test: t.rec, pitch: ref.summary.wheel.pitchDeg, vin: rv }; KG.tolText();
      var h = '<div class="kg-verdict ' + (c.ok ? 'ok' : 'bad') + '" id="kgw_verdict">' + esc(c.verdict) + '</div>' + c.notes.map(function (n) { return '<div class="hint">' + esc(n) + '</div>'; }).join('');
      h += '<div class="tablewrap"><table id="kgw_table"><tr><th>Item</th><th>KNOWN GOOD (' + esc(rv) + ')</th><th>WORKING VEHICLE (' + esc(t.name) + ')</th><th>Difference</th><th></th></tr>' + c.rows.map(function (r) { return '<tr class="' + r.status + '"><td>' + esc(r.item) + '</td><td>' + esc(r.ref) + '</td><td>' + esc(r.test) + '</td><td>' + esc(r.diff) + '</td><td>' + (r.status === 'flag' ? '⚠ differs' : r.status === 'ok' ? '✓ OK' : '') + '</td></tr>'; }).join('') + '</table></div>';
      h += '<div class="hint" style="margin-top:6px">Both captures are lined up on the missing-tooth gap (crank 0° = the first tooth after the gap) and drawn over one 720° engine cycle. Each channel is scaled 0–1. Orange lines mark cam edges and firing.</div><div id="kgw_plots"></div>';
      out.innerHTML = h; KG.drawPlots(ref, t.rec); return c;
    };
    KG.plots = [];
    KG.drawPlots = function (ref, test) {
      var host2 = $('kgw_plots'); host2.innerHTML = ''; KG.plots = [];
      var CC = { CKP: '#1f4e9c', 'Intake CMP': '#2a8c3a', 'Exhaust CMP': '#7a3db8', 'Single CMP': '#2a8c3a', 'Bank 1 Intake CMP': '#2a8c3a', 'Bank 1 Exhaust CMP': '#7a3db8', 'Bank 2 Intake CMP': '#0e7490', 'Bank 2 Exhaust CMP': '#b45309', 'Firing Sync': '#c0392b', 'CKP-O': '#1f4e9c', 'CMP-O': '#2a8c3a' };
      [['KNOWN GOOD · ' + ref.summary.file + ' (dashed, lighter)', ref.wave, ref.summary, '#b7791f'], ['WORKING VEHICLE · ' + test.summary.file + ' (solid)', test.wave, test.summary, '#0b5cad']].forEach(function (it, k) {
        var w = document.createElement('div'); w.innerHTML = '<div class="hint" style="margin:6px 0 -2px"><b style="color:' + it[3] + '">' + esc(it[0]) + '</b></div>'; host2.appendChild(w);
        var p = new Plot(w, { height: 40 + 70 * Math.max(1, it[1].channels.length), tip: function (x) { return fx(x, 1) + '° of 720° cycle (tooth ' + fx(x / ref.summary.wheel.pitchDeg + 1, 1) + ')'; } }), step = it[1].step, xs = new Float64Array(it[1].n); for (var i = 0; i < xs.length; i++) xs[i] = (i + 0.5) * step;
        var mk = []; it[2].cams.forEach(function (c) { c.edges.forEach(function (e) { mk.push({ x: e.deg, color: '#d0621b', label: c.role.replace(' CMP', '') + ' ' + e.type }); }); }); if (it[2].firing) mk.push({ x: it[2].firing.firstDeg, color: '#c0392b', label: 'cyl 1 firing' });
        p.data = { xMin: 0, xMax: 720, xTicks: [0, 90, 180, 270, 360, 450, 540, 630, 720], series: it[1].channels.map(function (ch, j) { var ys = new Float64Array(ch.y.length); for (var q = 0; q < ys.length; q++) ys[q] = ch.y[q] + (it[1].channels.length - 1 - j) * 1.25; return { xs: xs, ys: ys, color: k === 0 ? 'rgba(183,121,31,.8)' : (CC[ch.role] || it[3]), width: 1.2, dash: k === 0 ? [6, 4] : undefined }; }), traceLabels: it[1].channels.map(function (ch, j) { return { y: 0.5 + (it[1].channels.length - 1 - j) * 1.25, label: ch.role + ' · ' + ch.name }; }), markers: mk, yFix: [-0.1, it[1].channels.length * 1.25], xLabel: 'crank angle after the gap (°)', keepView: true };
        p.draw(); KG.plots.push(p);
      });
      KG.plots.forEach(function (p) { p.links = KG.plots.filter(function (o) { return o !== p; }); });
    };
    window.addEventListener('beforeprint', function () { KG.plots.forEach(function (p) { p.draw(); }); });
    KG.init(); KG.syncVin();
  })();

  /* ======================= TAB 4: FORD POWER STROKE® DIESEL ANALYZER ======================= */
  var T4 = window.__T4 = { cap: null, roles: [], types: [], auto: null, res: null, k: 0, eng: '6.0', plots: {}, injCh: -1, adVis: {}, adOff: {}, adDragMode: false, playing: null };
  (function () {
    var ROLES = ['CKP', 'CMP', 'CKP-O', 'CMP-O', 'Unused'], ROLE_LBL = { 'CKP': 'CKP', 'CMP': 'CMP', 'CKP-O': 'CKP-O (Digital)', 'CMP-O': 'CMP-O (Digital)', 'Unused': 'Unused' };
    var COL = { 'CKP': '#2a8c3a', 'CMP': '#d08a00', 'CKP-O': '#1f4e9c', 'CMP-O': '#c0392b' };
    $('p_eng').innerHTML = PS.ENGINES.map(function (e) { return '<option value="' + e.id + '"' + (e.id === '6.0' ? ' selected' : '') + '>' + e.name + (e.active ? '' : ' — documentation pending') + '</option>'; }).join('');
    function pp(id, o) { return new Plot($(id), o); }
    T4.plots.tim = pp('p_pTiming', { height: 300, tip: function (x) { return T4.tipX(x); } });
    T4.plots.ad = pp('p_pAd', { height: 300, tip: function (x) { return T4.tipX(x); } });
    T4.plots.rot = pp('p_pRot', { height: 240 }); T4.plots.trend = pp('p_pTrend', { height: 240 });
    T4.plots.rpm = pp('p_pRpm', { height: 240, tip: function (x) { return T4.tipRpm(x); } });
    T4.plots.inj = pp('p_pInj', { height: 260, tip: function (x) { return T4.tipInj(x); } });
    T4.plots.tim.links = [T4.plots.ad]; T4.plots.ad.links = [T4.plots.tim];
    /* v2.1 Item 29: A -> D trace drag (only while "Move traces" is on, so Box Zoom is untouched otherwise) */
    RawScope.enableDrag(T4.plots.ad, { active: function () { return T4.adDragMode; }, traces: function () { var d = T4.plots.ad.data; return d && d.series ? d.series.filter(function (s) { return s.lbl; }).map(function (s) { return { key: s.lbl, s: s }; }) : []; },
      move: function (lbl, nb) { T4.adOff[lbl] = nb; var tl = (T4.plots.ad.data.traceLabels || []).filter(function (l) { return l.lbl === lbl; })[0]; if (tl) tl.y = nb + 0.85; } });
    $('p_adDrag').onclick = function () { T4.adDragMode = !T4.adDragMode; this.classList.toggle('on', T4.adDragMode); T4.plots.ad.c.style.cursor = T4.adDragMode ? 'ns-resize' : ''; };
    $('p_adReset').onclick = function () { T4.adOff = {}; T4.renderAd(true); };
    $('p_adToggles').addEventListener('change', function (ev) { var l = ev.target.getAttribute('data-adlbl'); if (l === null) return; T4.adVis[l] = ev.target.checked; T4.renderAd(true); });
    $('p_injCh').onchange = function () { T4.injCh = +this.value; T4.run(); };
    /* 2.5.1 item 12: Crank / Cam signal pickers for the CMP-to-CKP timing (override roles + auto-detect; saved with the capture and the page) */
    T4.tPick = { crank: -1, crankType: 'auto', cam: -1, camType: 'auto' };
    [['p_tCk', 'crank'], ['p_tCkT', 'crankType'], ['p_tCm', 'cam'], ['p_tCmT', 'camType']].forEach(function (q) { $(q[0]).onchange = function () { T4.tPick[q[1]] = /Type$/.test(q[1]) ? this.value : +this.value; T4.run(); }; });
    T4.pickOptions = function () {
      var c = T4.cap, opts = '<option value="-1">Auto (channel roles)</option>' + (c ? c.channels.map(function (ch, i) { var rl = T4.roles[i] && T4.roles[i] !== 'Unused' ? ' · ' + T4.roles[i] : '', ty = T4.types[i] ? ' · ' + T4.types[i] : ''; return '<option value="' + i + '">' + String.fromCharCode(65 + i) + ' — ' + esc(ch.name || '') + rl + ty + '</option>'; }).join('') : '');
      var tp = T4.tPick, n = c ? c.channels.length : 0; if (tp.crank >= n) tp.crank = -1; if (tp.cam >= n) tp.cam = -1;
      $('p_tCk').innerHTML = opts; $('p_tCm').innerHTML = opts; $('p_tCk').value = String(tp.crank); $('p_tCm').value = String(tp.cam); $('p_tCkT').value = tp.crankType; $('p_tCmT').value = tp.camType;
    };
    $('p_btnOpen').onclick = function () { $('p_fileIn').click(); };
    $('p_drop').onclick = function () { $('p_fileIn').click(); };
    $('p_fileIn').onchange = function () { if (this.files.length) T4.addFiles(Array.from(this.files)); this.value = ''; };
    $('p_btnPrint').onclick = function () { window.print(); };
    $('p_eng').onchange = function () { T4.eng = this.value; T4.run(); };
    ['p_mode', 'p_gap', 'p_cmpInv', 'p_cmpStyle'].forEach(function (id) { $(id).onchange = function () { T4.run(); }; });
    $('p_ref').onchange = function () { T4.renderTiming(); };
    $('p_rotAlign').onchange = function () { T4.renderRot(); };
    /* v2.1 Items 25 + 26: stepping keeps the current zoom / pan (keepView); Play auto-steps every 0.5 s */
    T4.step = function () { $('p_rSel').value = T4.k; T4.renderTiming(true); T4.renderAd(true); T4.renderInj(true); };
    T4.stopPlay = function () { if (T4.playing) { clearInterval(T4.playing); T4.playing = null; } var b = $('p_rPlay'); b.textContent = '▶ Play'; b.classList.remove('on'); b.title = 'Play through CMP events (0.5 s each)'; };
    T4.play = function () {
      if (T4.playing) { T4.stopPlay(); return; } var r = T4.res; if (!r || r.error || !r.readings || r.readings.length < 2) return;
      if (T4.k >= r.readings.length - 1) { T4.k = 0; T4.step(); }
      var b = $('p_rPlay'); b.textContent = '⏸ Pause'; b.classList.add('on'); b.title = 'Pause';
      T4.playing = setInterval(function () { var rr = T4.res; if (!rr || rr.error || T4.k >= rr.readings.length - 1) { T4.stopPlay(); return; } T4.k++; T4.step(); if (T4.k >= rr.readings.length - 1) T4.stopPlay(); }, 500);
    };
    $('p_rPlay').onclick = function () { T4.play(); };
    $('p_rSel').onchange = function () { T4.stopPlay(); T4.k = +this.value; T4.step(); };
    $('p_rPrev').onclick = function () { T4.stopPlay(); if (T4.k > 0) { T4.k--; T4.step(); } };
    $('p_rNext').onclick = function () { T4.stopPlay(); if (T4.res && T4.k < T4.res.readings.length - 1) { T4.k++; T4.step(); } };
    $('cs4').addEventListener('change', function (ev) { var e = ev.target, i; if ((i = e.getAttribute('data-role')) !== null) T4.roles[+i] = e.value; else if ((i = e.getAttribute('data-type')) !== null) T4.types[+i] = e.value; else return; T4.run(); });
    /* v2.3: several captures per page. T4.files = [{ file, name, cap, auto, roles, types, k, injCh, adOff }]; T4.cap / T4.roles / T4.types always point at the selected one. */
    T4.files = []; T4.activeIdx = -1;
    T4.stash = function () { var e = T4.files[T4.activeIdx]; if (e) { e.auto = T4.auto; e.roles = T4.roles; e.types = T4.types; e.k = T4.k; e.injCh = T4.injCh; e.adOff = T4.adOff; e.tPick = Object.assign({}, T4.tPick); } };
    T4.useEntry = function (e) { if (T4.stopPlay) T4.stopPlay(); T4.res = null; T4.ovCache = null; T4.cap = e.cap; T4.auto = e.auto; T4.roles = e.roles; T4.types = e.types; T4.k = e.k || 0; T4.injCh = e.injCh === undefined ? -1 : e.injCh; T4.adOff = e.adOff || {}; T4.tPick = e.tPick ? Object.assign({}, e.tPick) : { crank: -1, crankType: 'auto', cam: -1, camType: 'auto' }; };
    T4.addFiles = async function (list) {
      busy(true); await tick(); var errs = [], added = false;
      for (var i = 0; i < list.length; i++) {
        var file = list[i];
        try {
          var cap = await readCapture(file), auto = PS.autoRoles(cap);
          T4.stash(); var e = { file: file, name: file.name, cap: cap, auto: auto, roles: auto.roles.slice(), types: auto.types.slice(), k: 0, injCh: -1, adOff: {} };
          T4.files.push(e); T4.activeIdx = T4.files.length - 1; T4.useEntry(e); added = true;
        } catch (err) { console.warn(err); errs.push(banner('<b>' + esc(file.name) + '</b>: ' + esc(err.message || err), 'err')); }
      }
      try { T4.run(); } catch (err) { console.warn(err); errs.push(banner(esc(err.message || err), 'err')); }
      if (errs.length) $('p_banners').innerHTML = errs.join('') + $('p_banners').innerHTML;
      busy(false); CapBar.refresh(4);
    };
    T4.load = function (file) { return T4.addFiles([file]); };
    T4.select = async function (i) {
      if (!T4.files[i]) return; T4.stash(); T4.activeIdx = i; T4.useEntry(T4.files[i]); busy(true); await tick();
      try { T4.run(); } catch (err) { console.warn(err); $('p_banners').innerHTML = banner(esc(err.message || err), 'err'); }
      busy(false); CapBar.refresh(4);
    };
    T4.remove = function (i) {
      if (!T4.files[i]) return; var wasActive = i === T4.activeIdx; T4.files.splice(i, 1);
      if (!T4.files.length) { T4.activeIdx = -1; if (T4.stopPlay) T4.stopPlay(); T4.cap = null; T4.res = null; T4.ovCache = null; T4.roles = []; T4.types = []; T4.injCh = -1; T4.adOff = {}; T4.run(); CapBar.refresh(4); return; }
      if (wasActive) { T4.activeIdx = -1; T4.select(Math.min(i, T4.files.length - 1)); } else { if (i < T4.activeIdx) T4.activeIdx--; CapBar.refresh(4); }
    };
    CapBar.register(4, { noun: 'capture',
      items: function () { return T4.files.map(function (e) { return { ref: e, name: e.name, sub: e.cap.channels.length + ' ch' }; }); },
      active: function () { return T4.activeIdx; }, add: function () { $('p_fileIn').click(); },
      select: function (i) { T4.select(i); }, remove: function (i) { T4.remove(i); } });
    T4.cfg = function () { var g = $('p_gap').value, ci = $('p_cmpInv').value, m = $('p_mode').value; return { timingPick: T4.tPick || null, engine: T4.eng, roles: T4.roles, types: T4.types, mode: m === 'auto' ? undefined : m, ckpOGap: g, cmpOInvert: ci === 'auto' ? undefined : ci === 'on', cmpOStyle: $('p_cmpStyle').value, injSyncCh: T4.injCh }; };
    T4.run = function () {
      if (T4.stopPlay) T4.stopPlay(); if (T4.raw) T4.raw.refresh(); T4.injOptions(); T4.pickOptions();
      var e = PS.engine(T4.eng); $('p_engInfo').innerHTML = e.active ? e.cyl + ' cyl · firing ' + e.firing.join('-') + ' · TDC every ' + e.tdcStep + '° · 60-2 CKP, single-peg CMP · KG crossing: tooth ' + e.nominal + ' ±' + e.tol : 'Engine-family logic coming soon.';
      $('p_pending').classList.toggle('hide', e.active); if (!e.active) $('p_pending').innerHTML = '<b>' + e.name + '</b> — Documentation pending — engine-family logic coming soon.<div class="hint" style="font-weight:400;margin-top:4px">Active logic today: 6.0L, 6.4L and 4.5L Power Stroke®. You can still use the Channels &amp; Math cards in the left pane, or the generic tools on the CKP CMP Firing page.</div>';
      $('p_empty').classList.toggle('hide', !!T4.cap || !e.active);
      ['p_chCard', 'p_setCard'].forEach(function (id) { $(id).classList.toggle('hide', !T4.cap); });
      $('p_btnPrint').disabled = !T4.cap;
      if (T4.cap) T4.renderCh();
      if (!T4.cap || !e.active) { $('p_results').classList.add('hide'); $('p_evBar').classList.add('hide'); $('p_banners').innerHTML = ''; T4.strip.refresh(); return; }
      var t0 = performance.now(); T4.res = PS.analyze(T4.cap, T4.cfg()); T4.res.ms = performance.now() - t0; T4.ovCache = null;
      var r = T4.res, nts = T4.cap.meta.notices || [];
      var b = nts.length ? banner('<b>File note:</b> ' + nts.map(esc).join(' '), 'info') : '';
      if (r.error) { $('p_banners').innerHTML = b + banner(esc(r.error) + (r.hint ? '<div class="hint" style="font-weight:400;margin-top:4px">' + esc(r.hint.text) + (r.hint.differs ? ' <button id="p_useAuto" type="button">Use auto-detected channel roles</button>' : '') + ' You can change any channel\'s role and signal type under Channels.</div>' : ''), 'err'); if ($('p_useAuto')) $('p_useAuto').onclick = function () { T4.roles = r.hint.auto.roles.slice(); T4.types = r.hint.auto.types.slice(); T4.run(); }; if (T4.tPick.crank >= 0 || T4.tPick.cam >= 0) { $('p_banners').insertAdjacentHTML('beforeend', banner('The CMP-to-CKP timing uses your Crank / Cam signal picks. <button type="button" id="p_tReset">Set both back to Auto (channel roles)</button>', 'info')); $('p_tReset').onclick = function () { T4.tPick = { crank: -1, crankType: 'auto', cam: -1, camType: 'auto' }; T4.run(); }; } $('p_results').classList.add('hide'); $('p_evBar').classList.add('hide'); T4.strip.refresh(); return; }
      $('p_banners').innerHTML = b; $('p_results').classList.remove('hide'); $('p_evBar').classList.remove('hide');
      if (T4.k >= r.readings.length) T4.k = 0;
      $('p_rSel').innerHTML = r.readings.map(function (x, i) { return '<option value="' + i + '"' + (i === T4.k ? ' selected' : '') + '>CMP event ' + (i + 1) + ' · tooth ' + x.R.toFixed(2) + '</option>'; }).join('');
      var L4 = function (i) { return i >= 0 ? String.fromCharCode(65 + i) + ' (' + esc(T4.cap.channels[i].name || '') + ', ' + ((i === r.src.ckp ? r.ck && r.ck.digital : r.cm && r.cm.digital) ? 'digital' : 'analog') + ')' : '—'; };
      var ckm = r.crank; $('p_modeWhy').innerHTML = ckm ? 'CKP read as <b>' + ckm.mode.toUpperCase() + '</b> (' + (ckm.how === 'auto' ? 'auto' : 'your choice') + '): ' + esc(ckm.reason) + (ckm.warn ? '<br><span class="flag">' + esc(ckm.warn) + '</span>' : '') : 'Mode also sets how the analog CKP is read (digital CKP-O is not affected).';
      $('p_tUsed').innerHTML = 'Timing used: crank = <b>' + L4(r.src.ckp) + '</b> (' + (r.src.ckpHow === 'picked' ? 'your pick' : 'from the channel roles') + ') · cam = <b>' + L4(r.src.cmp) + '</b> (' + (r.src.cmpHow === 'picked' ? 'your pick' : 'from the channel roles') + ')';
      T4.renderVerdict(); T4.renderTiming(); T4.renderAd(); T4.renderInj(); T4.renderRot(); T4.renderBal(); T4.strip.refresh();
    };
    /* v2.1 Item 27: injector / pulse sync source list (None + every capture channel; a channel named like an injector is picked once by default) */
    T4.injOptions = function () {
      var c = T4.cap, sel = $('p_injCh'); if (!c) { sel.innerHTML = '<option value="-1">None (CMP peg default)</option>'; T4.injCh = -1; return; }
      if (T4._injCap !== c) { T4._injCap = c; T4.injCh = -1; c.channels.forEach(function (ch, i) { if (T4.injCh < 0 && /inj|injector|fuel/i.test(ch.name || '')) T4.injCh = i; }); }
      if (T4.injCh >= c.channels.length) T4.injCh = -1;
      sel.innerHTML = '<option value="-1">None (CMP peg default)</option>' + c.channels.map(function (ch, i) { var rl = T4.roles[i] && T4.roles[i] !== 'Unused' ? ' · ' + T4.roles[i] : ''; return '<option value="' + i + '"' + (i === T4.injCh ? ' selected' : '') + '>' + esc(ch.name) + rl + '</option>'; }).join('');
      sel.value = String(T4.injCh);
    };
    /* channel cards (left pane, stacked, one per channel): Role + Signal type live inside each card together with the
       HP / LP / phase display controls of the shared channel strip — no table, no sideways scrolling */
    T4.cardTag = function (i) { var r = T4.roles[i] || 'Unused'; return (ROLE_LBL[r] || r).replace(' (Digital)', '') + ' · ' + (T4.types[i] === 'analog' ? 'Analog VR' : 'Digital'); };
    T4.cardExtra = function (i) {
      var a = T4.auto || { types: [], roles: [] };
      return '<div class="row"><label>Role</label><select data-role="' + i + '">' + ROLES.map(function (x) { return '<option value="' + x + '"' + (x === T4.roles[i] ? ' selected' : '') + '>' + ROLE_LBL[x] + '</option>'; }).join('') + '</select></div>' +
        '<div class="row"><label>Signal</label><select data-type="' + i + '"><option value="analog"' + (T4.types[i] === 'analog' ? ' selected' : '') + '>Analog VR</option><option value="digital"' + (T4.types[i] !== 'analog' ? ' selected' : '') + '>Digital Square</option></select></div>' +
        '<div class="hint" style="margin:-2px 0 4px">' + (a.types[i] === 'flat' ? 'auto-detect: flat' : 'auto-detect: ' + (a.types[i] === 'analog' ? 'Analog VR' : 'Digital') + ' · ' + esc(a.roles[i] || '')) + '</div>';
    };
    T4.renderCh = function () {
      var c = T4.cap; if (T4.strip) T4.strip.rerender();
      $('p_capInfo').textContent = c.fileName + ' · ' + (1 / c.dt / 1e3).toFixed(1) + ' kS/s · ' + (c.n * c.dt).toFixed(3) + ' s' + (c.meta.lowRam ? ' · Low-RAM envelope' : '') + (T4.res && T4.res.ms ? ' · analysis ' + T4.res.ms.toFixed(0) + ' ms' : '');
    };
    T4.renderVerdict = function () {
      var r = T4.res, e = r.engine, rd = r.reading, v = $('p_verdict'), allPass = r.readings.every(function (x) { return x.pass; });
      var failCnt = r.readings.filter(function (x) { return !x.pass; }).length;
      v.className = 'verdict ' + (rd.pass && allPass ? 'pass' : 'fault');
      v.innerHTML = (rd.pass && allPass ? '✔ PASS' : rd.pass && failCnt > 0 ? '✖ FAULT (' + failCnt + ' of ' + r.readings.length + ' events out of spec)' : '✖ FAULT') + ' — ' + e.name + ': CMP falling crossing at <b>tooth ' + rd.R.toFixed(2) + '</b> (spec ' + e.nominal + ' ± ' + e.tol + ', ' + (rd.devDeg >= 0 ? '+' : '') + rd.devDeg.toFixed(1) + '° crank)' + '<div style="font-weight:400;font-size:13px;margin-top:4px">' + esc(rd.verdict) + ' · median of ' + r.readings.length + ' CMP events · ' + r.rpm.toFixed(0) + ' RPM (' + r.mode + ')</div>';
      var lv = { err: '✖', warn: '⚠', info: 'ℹ', ok: '✔' }, items = r.notices.slice();
      if (!items.some(function (n) { return n.level === 'err' || n.level === 'warn'; })) items.push({ level: 'ok', text: 'No signal traps detected (polarity, DC coupling, bias, teeth, gap amplitude, drift).' });
      var cnt = { err: 0, warn: 0, info: 0 }; r.notices.forEach(function (n) { if (cnt[n.level] !== undefined) cnt[n.level]++; });
      var parts = []; if (cnt.err) parts.push('✖ ' + cnt.err + ' error' + (cnt.err > 1 ? 's' : '')); if (cnt.warn) parts.push('⚠ ' + cnt.warn + ' warning' + (cnt.warn > 1 ? 's' : '')); if (cnt.info) parts.push('ℹ ' + cnt.info + ' note' + (cnt.info > 1 ? 's' : ''));
      $('p_trapsSum').textContent = 'Signal checks — ' + (cnt.err || cnt.warn ? parts.join(' · ') : '✔ All clear' + (cnt.info ? ' · ' + parts.join(' · ') : ''));
      $('p_trapsCard').className = 'card chkbar' + (cnt.err ? ' chk-err' : cnt.warn ? ' chk-warn' : ' chk-ok');
      $('p_traps').innerHTML = items.map(function (n) { return '<div class="banner ' + (n.level === 'err' ? 'err' : n.level === 'info' || n.level === 'ok' ? 'info' : '') + '" style="margin-bottom:6px">' + (lv[n.level] || '') + ' ' + esc(n.text) + '</div>'; }).join('');
    };
    function biasOf(i) { var r = T4.res; if (i === r.src.ckpA) return r.bias.ckp; if (i === r.src.cmpA) return r.bias.cmp; return 0; }
    function sliceCh(i, from, to, step, norm, off, rd) { var r = T4.res, d = T4.cap.channels[i].data, b = biasOf(i); if (!isFinite(b)) b = 0; var s = PS.overlaySlices(r.ck, r.nc, r.model, d, b, [rd], from, to, step, 'gap').slices[0].y; if (norm) { var mx = 0; for (var k = 0; k < s.length; k++) if (isFinite(s[k]) && Math.abs(s[k]) > mx) mx = Math.abs(s[k]); var mn = Infinity, hi = -Infinity; for (k = 0; k < s.length; k++) if (isFinite(s[k])) { mn = Math.min(mn, s[k]); hi = Math.max(hi, s[k]); } for (k = 0; k < s.length; k++) s[k] = norm === 'pp' ? (s[k] - mn) / ((hi - mn) || 1) * 0.8 + off : s[k] / (mx || 1) + off; } return s; }
    /* tooth label for the 720° axis: teeth numbered right-to-left from the gap; after the gap the next revolution's teeth (58, 57, …) */
    function toothFmt(t) { var n = Math.round(1 - t / 6); while (n < -1) n += 60; while (n > 60) n -= 60; return 'T' + n; }
    /* v2.1 Item 24: slices cover a full 720° (-360…+360) so you can zoom out; the first view is still the tooth-11 window */
    T4.renderTiming = function (keepView) {
      var r = T4.res; if (!r || r.error) return; var e = r.engine, rd = r.readings[T4.k], P = 6, from = -360, to = 360, defFrom = -(e.nominal + 12) * P, defTo = 6 * P, st = 0.1, ser = [], ref = PS.reference(e, from, to, 0.1);
      var iCk = r.src.ckp, iCm = r.src.cmp, xc = -(rd.R - 1) * P;
      if ($('p_ref').checked) { var rx = Array.from(ref.xs); ser.push({ xs: rx, ys: Array.from(ref.ckp, function (v) { return v * 0.9 + 1.2; }), color: 'rgba(120,130,140,.55)', width: 1 }); ser.push({ xs: rx, ys: Array.from(ref.cmp, function (v) { return v * 0.9 - 1.2; }), color: 'rgba(120,130,140,.55)', width: 1 }); }
      ser.push({ y: sliceCh(iCk, from, to, st, r.ck.digital ? 'pp' : 'abs', r.ck.digital ? 0.8 : 1.2, rd), x0: from, dx: st, color: COL[T4.roles[iCk]] || '#2a8c3a', width: 1.4 });
      ser.push({ y: sliceCh(iCm, from, to, st, r.cm.digital ? 'pp' : 'abs', r.cm.digital ? -1.6 : -1.2, rd), x0: from, dx: st, color: COL[T4.roles[iCm]] || '#d08a00', width: 1.6 });
      var marks = ref.marks.filter(function (m) { return m.n <= e.nominal + 10 && !m.next && !m.prev; }).map(function (m) { return { x: m.x, label: String(m.n), color: m.n === e.nominal ? '#0f7b3f' : '#9aa4ae', row: 0 }; });
      marks.push({ x: xc, label: 'CMP crossing · tooth ' + rd.R.toFixed(2), color: rd.pass ? '#0f7b3f' : '#b42318', row: 1 });
      T4.plots.tim.set({ xMin: from, xMax: to, keepView: !!keepView, series: ser, regions: [{ x0: ref.win[0], x1: ref.win[1], color: 'rgba(15,123,63,.16)', label: '±1 tooth window' }, { x0: ref.gap[0], x1: ref.gap[1], color: 'rgba(20,33,46,.06)', label: '60-2 gap' }], markers: marks, xTicks: ref.marks.filter(function (m) { return m.n % 5 === 0 || m.n === 1; }).map(function (m) { return m.x; }), xFmt: toothFmt, xLabel: 'CKP teeth, numbered right-to-left from the gap (1 tooth = 6° crank) · upper = CKP, lower = CMP (bias removed, normalised) · zoom out to 720°', yLabel: 'Signal' });
      if (!keepView) T4.plots.tim.setView(defFrom, defTo, false);
      T4.xc = xc; $('p_timKv').innerHTML = kv('This event', 'tooth ' + rd.R.toFixed(3) + ' · ' + (rd.devDeg >= 0 ? '+' : '') + rd.devDeg.toFixed(2) + '° · ' + (rd.pass ? 'PASS' : '<span class="flag">FAULT</span>')) + kv('Time', rd.t.toFixed(4) + ' s') + kv('CKP polarity', r.ck.digital ? 'digital (CKP-O)' : r.ck.pol > 0 ? 'normal' : '<span class="flag">reversed</span>') + kv('CMP polarity', r.cm.digital ? 'digital (CMP-O)' + (r.cmA ? ' · analog CMP ' + (r.cmA.pol > 0 ? 'normal' : '<span class="flag">reversed</span>') + ' (diagnostic)' : '') : r.cm.pol > 0 ? 'normal' : '<span class="flag">reversed</span>') + kv('Bias removed', (isFinite(r.bias.ckp) ? 'CKP ' + r.bias.ckp.toFixed(2) + ' V' : 'CKP digital') + ' · ' + (isFinite(r.bias.cmp) ? 'CMP ' + r.bias.cmp.toFixed(2) + ' V' : 'CMP digital'));
    };
    T4.tipX = function (x) { var R = 1 - x / 6; return 'tooth ' + R.toFixed(2) + ' (' + x.toFixed(1) + '° from tooth 1)'; };
    T4.renderAd = function (keepView) {
      var r = T4.res; if (!r || r.error) return; var e = r.engine, rd = r.readings[T4.k], from = -360, to = 360, defFrom = -(e.nominal + 10) * 6, defTo = 30, st = 0.1, ser = [], rows = '<tr><th>Signal</th><th>Edge compared</th><th>Matched</th><th>Median |Δ|</th><th>Max |Δ|</th></tr>';
      var lay = [], add = function (i, data, col, lbl, digital) { if (i < 0 && !data) return; lay.push({ i: i, data: data, col: col, lbl: lbl, digital: digital }); };
      add(r.src.ckpA, null, COL.CKP, 'CKP analog'); if (r.ckpO) add(-1, r.ckpO.data, '#5aa0ff', 'CKP-O synth', true); add(r.src.ckpO, null, COL['CKP-O'], 'CKP-O real', true);
      add(r.src.cmpA, null, COL.CMP, 'CMP analog'); if (r.cmpO) add(-1, r.cmpO.data, '#ff7b6b', 'CMP-O synth', true); add(r.src.cmpO, null, COL['CMP-O'], 'CMP-O real', true);
      /* v2.1 Item 29: one coloured checkbox per available trace (all on by default) */
      $('p_adToggles').innerHTML = lay.map(function (L) { if (T4.adVis[L.lbl] === undefined) T4.adVis[L.lbl] = true; return '<label><input type="checkbox" data-adlbl="' + esc(L.lbl) + '"' + (T4.adVis[L.lbl] ? ' checked' : '') + '><span class="rs-sw" style="background:' + L.col + '"></span>' + esc(L.lbl) + '</label>'; }).join('');
      var vis = lay.filter(function (L) { return T4.adVis[L.lbl] !== false; }), n = vis.length, tls = [];
      vis.forEach(function (L, k) {
        var off = T4.adOff[L.lbl] !== undefined ? T4.adOff[L.lbl] : (n - 1 - k) * 1.1, y;
        if (L.data) { var s = PS.overlaySlices(r.ck, r.nc, r.model, L.data, 0, [rd], from, to, st, 'gap').slices[0].y; var mn = Infinity, mx = -Infinity; for (var q = 0; q < s.length; q++) if (isFinite(s[q])) { mn = Math.min(mn, s[q]); mx = Math.max(mx, s[q]); } y = Array.prototype.map.call(s, function (v) { return (v - mn) / ((mx - mn) || 1) * 0.8; }); }
        else y = sliceCh(L.i, from, to, st, 'pp', 0, rd);
        ser.push({ y: Float32Array.from(y), x0: from, dx: st, color: L.col, width: 1.2, b: off, lbl: L.lbl }); tls.push({ y: off + 0.85, label: L.lbl, color: L.col, lbl: L.lbl });
      });
      T4.plots.ad.set({ xMin: from, xMax: to, keepView: !!keepView, series: ser, traceLabels: tls, markers: [{ x: T4.xc, color: '#b42318', label: 'CMP crossing', row: 0 }], xTicks: PS.reference(e, from, to, 1).marks.filter(function (m) { return m.n % 5 === 0 || m.n === 1; }).map(function (m) { return m.x; }), xFmt: toothFmt, xLabel: 'Same tooth axis as above · top → bottom: ' + vis.map(function (l) { return l.lbl; }).join(' · ') + (n < lay.length ? ' · ' + (lay.length - n) + ' hidden' : ''), yLabel: '', yFmt: function () { return ''; } });
      if (!keepView) T4.plots.ad.setView(defFrom, defTo, false);
      [['CKP-O', r.ckpOCompare, r.ckpO, r.src.ckpO >= 0], ['CMP-O', r.cmpOCompare, r.cmpO, r.src.cmpO >= 0]].forEach(function (x) { if (!x[2]) return; var cc = x[1]; rows += '<tr><td>' + x[0] + ' synth' + (x[0] === 'CKP-O' ? ' (gap ' + String(x[2].gapLevel).toUpperCase() + ')' : ' (' + x[2].style + ')') + '</td>' + (cc && cc.n ? '<td>' + esc(cc.edge || '') + '</td><td>' + cc.n + (cc.of ? '/' + cc.of : '') + '</td><td>' + fd(cc.us, 2) + ' µs · ' + fd(cc.deg, 4) + '°</td><td>' + fd(cc.maxUs, 2) + ' µs · ' + fd(cc.maxDeg, 4) + '°</td>' : '<td colspan="4">' + (x[3] ? '0 matched edges (check analog ' + (x[0] === 'CKP-O' ? 'CKP' : 'CMP') + ' threshold/polarity)' : 'no real ' + x[0] + ' channel to compare') + '</td>') + '</tr>'; });
      if (!r.ckpO && !r.cmpO) rows += '<tr><td colspan="5">Analog CKP / CMP not present — nothing to synthesize (digital-only capture analysed directly).</td></tr>';
      $('p_adTab').innerHTML = rows;
    };
    /* v2.1 Item 27: separate 720° view locked to the chosen injector / pulse channel (CMP-to-CKP timing card untouched) */
    T4.renderInj = function (keepView) {
      var r = T4.res, ps = r && !r.error ? r.injSync : null, has = !!(ps && !ps.empty && ps.pulses && ps.pulses.length);
      $('p_pInj').classList.toggle('hide', !has);
      if (!r || r.error) { $('p_injKv').innerHTML = ''; return; }
      if (!ps) { $('p_injKv').innerHTML = kv('Sync source', 'None — 720° phase comes from the CMP peg (pick an injector / pulse channel above to add an injector-locked view)'); return; }
      if (!has) { $('p_injKv').innerHTML = kv('Sync source', esc(ps.name || ('channel ' + ps.chIdx))) + kv('Status', '<span class="flag">' + esc(ps.reason || 'No pulses') + '</span>'); return; }
      var rd = r.readings[T4.k], P = ps.pulses, j = 0; for (var q = 0; q < P.length; q++) if (P[q].s0 >= rd.s) { j = q; break; } else j = q;
      var pu = P[j], from = -360, to = 360, st = 0.5, ser = [], c = T4.cap, iCk = r.src.ckp, iCm = r.src.cmp, m = r.model;
      function lane(i, off, col, w) { var d = c.channels[i].data, b = biasOf(i); if (!isFinite(b)) b = 0; var sl = PS.sliceAround(m, d, b, pu.s0, from, to, st).y, mn = Infinity, mx = -Infinity; for (var k = 0; k < sl.length; k++) if (isFinite(sl[k])) { mn = Math.min(mn, sl[k]); mx = Math.max(mx, sl[k]); } ser.push({ y: Float32Array.from(sl, function (v) { return (v - mn) / ((mx - mn) || 1) * 0.8; }), x0: from, dx: st, color: col, width: w || 1.2, b: off }); }
      lane(iCk, 2.2, COL[T4.roles[iCk]] || '#2a8c3a', 1); lane(iCm, 1.1, COL[T4.roles[iCm]] || '#d08a00', 1.4); lane(ps.chIdx, 0, '#7c3aed', 1.5);
      var mk = [{ x: 0, color: '#7c3aed', label: 'Injector pulse start (sync)', row: 0 }];
      if (isFinite(pu.cmpOffset)) { var xc = -pu.cmpOffset; if (xc >= from) mk.push({ x: xc, color: '#b42318', label: 'CMP crossing (−' + pu.cmpOffset.toFixed(1) + '°)', row: 2 }); if (xc + 720 <= to) mk.push({ x: xc + 720, color: '#b42318', label: 'next CMP crossing', row: 1 }); }
      T4.plots.inj.set({ xMin: from, xMax: to, keepView: !!keepView, series: ser, markers: mk, traceLabels: [{ y: 3.05, label: 'CKP', color: COL[T4.roles[iCk]] || '#2a8c3a' }, { y: 1.95, label: 'CMP', color: COL[T4.roles[iCm]] || '#d08a00' }, { y: 0.85, label: ps.name || 'Pulse', color: '#7c3aed' }], xLabel: 'Crank ° from the injector pulse start · 720° cam-crank cycle (−360…+360) · pulse #' + (j + 1) + ' of ' + P.length, yLabel: '', yFmt: function () { return ''; } });
      $('p_injKv').innerHTML = kv('Sync source', esc(ps.name) + (ps.invert ? ' (active-low pulses)' : ' (active-high pulses)')) + kv('Pulse count', ps.n + ' firing events' + (ps.grouped ? ' (' + ps.grouped + ' extra pulse(s) grouped by the 180° lockout)' : '')) + kv('Median pulse angle', fd(ps.medAngle, 1) + '° in the 720° cycle (0° = CMP crossing)') + kv('Median pulse width', fd(ps.medWidthMs, 3) + ' ms') + kv('CMP-to-injector offset', fd(ps.cmpOffset, 1) + '° crank (this pulse ' + fd(pu.cmpOffset, 1) + '°)');
    };
    T4.tipInj = function (x) { return x.toFixed(1) + '° crank from injector pulse start'; };
    T4.renderRot = function () {
      var r = T4.res; if (!r || r.error) return; var al = $('p_rotAlign').value, e = r.engine, iCk = r.src.ckp, iCm = r.src.cmp, from = al === 'gap' ? -(e.nominal + 6) * 6 : -30, to = al === 'gap' ? -(e.nominal - 6) * 6 + 6 : 30, ser = [];
      var src = al === 'gap' ? iCm : iCk, b = biasOf(src); if (!isFinite(b)) b = 0;
      var ov = PS.overlaySlices(r.ck, r.nc, r.model, T4.cap.channels[src].data, b, r.readings, al === 'gap' ? from : from, al === 'gap' ? to : to, 0.25, al === 'gap' ? 'gap' : 'cmp'), N = ov.slices.length;
      ov.slices.forEach(function (s, k) { ser.push({ y: s.y, x0: ov.x0, dx: ov.dx, color: 'hsl(' + Math.round(220 * k / Math.max(1, N - 1)) + ',70%,42%)', width: 1 }); });
      var ref = PS.reference(e, from, to, 1);
      T4.plots.rot.set({ xMin: from, xMax: to, series: ser, regions: al === 'gap' ? [{ x0: ref.win[0], x1: ref.win[1], color: 'rgba(15,123,63,.14)' }] : [], xTicks: al === 'gap' ? ref.marks.filter(function (m) { return m.n % 2 === 1; }).map(function (m) { return m.x; }) : undefined, xFmt: al === 'gap' ? function (t) { return 'T' + Math.round(1 - t / 6); } : function (t) { return t + '°'; }, xLabel: al === 'gap' ? 'Every rotation aligned on the CKP gap — CMP per rotation (colour = rotation #)' : 'Every rotation aligned on the CMP crossing — CKP teeth per rotation (crank ° from crossing)', yLabel: al === 'gap' ? 'CMP' : 'CKP' });
      var d = r.drift, xs = r.readings.map(function (_, i) { return i + 1; });
      T4.plots.trend.set({ xMin: 0.5, xMax: Math.max(1.5, xs.length + 0.5), series: [{ xs: xs, ys: r.readings.map(function (x) { return x.R; }), color: '#c0392b', width: 1.6 }], hlines: [{ y: e.nominal, color: '#0f7b3f', label: 'spec ' + e.nominal }, { y: e.nominal + e.tol, color: 'rgba(15,123,63,.5)' }, { y: e.nominal - e.tol, color: 'rgba(15,123,63,.5)' }], points: r.readings.map(function (x, i) { return { x: i + 1, y: x.R, color: x.pass ? '#0f7b3f' : '#b42318' }; }), xLabel: 'Rotation (CMP event) #', yLabel: 'CMP crossing (tooth) — 1 tooth = 6°' });
      $('p_driftKv').innerHTML = d ? kv('Rotations', d.n) + kv('Range', d.range.toFixed(2) + ' teeth (' + d.rangeDeg.toFixed(1) + '°)') + kv('Std', d.std.toFixed(3) + ' teeth') + kv('Direction changes', d.signChanges) + kv('Verdict', d.shifting ? '<span class="flag">Sync drifts rotation-to-rotation — shifting / loose reluctor wheel suspected</span>' : 'Stable — reluctor wheel not shifting') : '';
    };
    T4.renderBal = function () {
      var r = T4.res, st = r.stats, m = r.model, running = r.mode === 'running';
      $('p_balTitle').firstChild.textContent = (running ? 'Power balance (running)' : 'Relative compression (cranking)') + ' ';
      $('p_guard').innerHTML = (r.guard && r.guard.text ? banner(esc(r.guard.text), r.guard.level === 'err' ? 'err' : r.guard.level === 'ok' ? 'info' : '') : '') + '<div class="hint">Median ' + r.rpm.toFixed(0) + ' RPM · mode ' + (running ? 'Running — Power Balance (% of mean)' : 'Cranking — Relative Compression (% of strongest)') + ' · ' + r.tdc.length + ' TDC events</div>';
      var mx = Math.max.apply(null, st.perCyl.map(function (p) { return p.pct; }).concat([100]));
      $('p_bars').innerHTML = st.perCyl.map(function (p) { var w = st.weak.indexOf(p.cyl) >= 0; return '<div class="br"><b>#' + p.cyl + '</b><div><div class="bt' + (w ? ' weak' : '') + '" style="width:' + Math.max(1, p.pct / mx * 100).toFixed(1) + '%"></div></div><span>' + p.pct.toFixed(0) + ' %</span></div>'; }).join('');
      $('p_balTab').innerHTML = '<tr><th>Cylinder</th><th>' + (running ? 'Speed gain (RPM)' : 'Speed dip (RPM)') + '</th><th>%</th><th>Events</th><th>Flag</th></tr>' + st.perCyl.map(function (p) { return '<tr><td>#' + p.cyl + '</td><td>' + fd(p.value, 1) + '</td><td>' + p.pct.toFixed(1) + '</td><td>' + p.n + '</td><td>' + (st.weak.indexOf(p.cyl) >= 0 ? '<span class="flag">weak</span>' : '') + '</td></tr>'; }).join('');
      var xs = [], ys = []; for (var i = 0; i < m.rpm.length; i++) { if (!isFinite(m.rpm[i])) continue; xs.push(T4.cap.tStart + (m.T[i] + m.T[i + 1]) / 2 * r.dt); ys.push(m.rpm[i]); }
      var ev = r.tdc, cyc = r.engine.cyl;
      T4.plots.rpm.set({ xMin: xs[0], xMax: xs[xs.length - 1], series: [{ xs: xs, ys: ys, color: '#0b5cad', width: 1.3 }], markers: ev.map(function (e, j) { return { x: e.t, label: '#' + e.cyl, color: st.weak.indexOf(e.cyl) >= 0 ? '#d9472b' : e.cyl === 1 ? '#14212e' : '#9aa4ae', row: j % 2 }; }), xLabel: 'Time (s) · gap-filled CKP RPM · markers = TDC (Calculated; #1 in black)', yLabel: 'RPM' });
      if (ev.length > 2 * cyc) T4.plots.rpm.setView(ev[0].t - 0.01, ev[Math.min(ev.length - 1, 2 * cyc)].t);
    };
    T4.tipRpm = function (x) { var r = T4.res; if (!r || !r.tdc) return ''; var e = r.tdc.reduce(function (b, v) { return !b || Math.abs(v.t - x) < Math.abs(b.t - x) ? v : b; }, null); return 't = ' + x.toFixed(4) + ' s' + (e ? '\nnearest TDC #' + e.cyl : ''); };
    T4.strip = CS.create('cs4', { plotHost: 'cs4plot', cardTag: function (i) { return T4.cardTag(i); }, cardExtra: function (i) { return T4.cardExtra(i); }, getCap: function () { return T4.cap; }, getRpm: function () { return T4.res && isFinite(T4.res.rpm) ? T4.res.rpm : NaN; }, getRoles: function () { return T4.roles; }, warn: '<b>Display / math only.</b> An HP filter shifts the CMP zero crossing, so the tooth-11 / tooth-21 timing, A→D and power-balance math above always use the <b>raw, unfiltered</b> CKP / CMP (bias removed only). Use HP/LP here just to view or build math channels.' });
    T4.raw = RawScope.attach({ btn: 'p_btnRaw', section: '#tab4 > section', id: 'rs4', getCap: function () { return T4.cap; } }); // v2.1 Item 30
    T4.run();
  })();

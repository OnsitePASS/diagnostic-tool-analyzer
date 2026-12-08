  /* ======================= TAB 2 extras: analog/digital types, A→D, rotation overlay, power balance, strip ======================= */
  (function () {
    var TYPES = [['auto', 'Auto'], ['analog', 'Analog (VR)'], ['digital', 'Digital (Hall)']];
    K.types = []; K.cls = [];
    K.effType = function (i) { var t = K.types[i] || 'auto'; return t === 'auto' ? ((K.cls[i] && K.cls[i].type) || 'digital') : t; };
    var isCmpRole = function (r) { return /CMP/.test(r); };
    // analysis capture: analog VR CKP / CMP are converted to PCM-style digital (same rules as the Power Stroke tab) before CKP.analyze
    K.anaCap = function () {
      var cap = K.cap, key = K.roles.join('|') + '#' + K.cap.channels.map(function (c, i) { return K.effType(i); }).join('|');
      if (K._ana && K._ana.cap0 === cap && K._ana.key === key) return K._ana.cap;
      var a = PS.analogToDigitalCap(cap, K.roles, cap.channels.map(function (c, i) { return K.effType(i); }), K.cls); K._ana = { cap0: cap, key: key, cap: a.cap, conv: a.conv }; return a.cap;
    };
    var run0 = K.run;
    K.run = async function () {
      var t0 = performance.now(), o = K.opt, ac = K.anaCap();
      K.res = CKP.analyze(ac, K.roles, { polarity: o.polarity, phase: o.phase === 'auto' ? undefined : +o.phase, cylinders: o.cyl === 'auto' ? NaN : +o.cyl, idleStart: o.idle });
      K.res.ms = performance.now() - t0;
      if (K.cycle < 0 || !K.res.cycles || K.cycle >= K.res.cycles.length) K.cycle = K.res.cycles ? K.res.cycles.reduce(function (b, c, i) { return c.t0 > K.res.idleT0 && b < 0 ? i : b; }, -1) : 0;
      if (K.cycle < 0) K.cycle = 0; if (K.kg) K.alignKg();
      if (!K.res.error && K.res.cylinders && !K._pbInit) { K._pbInit = true; $('k_pbCyl').value = String(K.res.cylinders); $('k_pbOrder').value = (PS.ORDERS[K.res.cylinders] || []).join('-'); }
      if (!K.res.error && !K._syncInit) { K._syncInit = true; var nd0 = K.res.firingSummary && K.res.firingSummary.nextDip; $('k_pbSync').value = typeof nd0 === 'number' && isFinite(nd0) ? 'fire' : (K.res.cams && K.res.cams.length ? 'cam' : 'manual'); pbSyncUi(); }
      K.renderAll();
    };
    void run0;
    var use0 = K.useEntry;
    K.useEntry = function (e) { // each capture keeps its own signal types; release caches from the previous one
      K._ana = null; K._pbInit = false; K._syncInit = false; K.types = e.types || (e.types = []); K.cls = e.cls || (e.cls = e.cap.channels.map(function (ch) { return PS.classify(ch.data); })); K.adCache = null; use0.call(K, e);
    };
    var renderSource0 = K.renderSource;
    K.renderSource = function () {
      renderSource0();
      var c = K.cap; if (!c) return; if (K.cls.length !== c.channels.length) K.cls = c.channels.map(function (ch) { return PS.classify(ch.data); });
      var rows = $('k_roles').querySelectorAll('select[data-ch]');
      Array.prototype.forEach.call(rows, function (sel) {
        var i = +sel.getAttribute('data-ch'), det = K.cls[i] && K.cls[i].type, s2 = document.createElement('select'); s2.setAttribute('data-ty', i); s2.title = 'Signal type'; s2.style.marginLeft = '4px';
        s2.innerHTML = TYPES.map(function (t) { return '<option value="' + t[0] + '"' + ((K.types[i] || 'auto') === t[0] ? ' selected' : '') + '>' + (t[0] === 'auto' ? 'Auto: ' + (det === 'analog' ? 'Analog (VR)' : det === 'flat' ? 'flat' : 'Digital (Hall)') : t[1]) + '</option>'; }).join('');
        sel.parentNode.appendChild(s2);
      });
      if (K._ana && K._ana.conv.length) { var d = document.createElement('div'); d.className = 'hint'; d.style.gridColumn = '1/-1'; d.textContent = 'Analog VR converted for analysis: ' + K._ana.conv.join(' · '); $('k_roles').appendChild(d); }
    };
    $('k_roles').addEventListener('change', function (ev) { var i = ev.target.getAttribute('data-ty'); if (i === null) return; K.types[+i] = ev.target.value; ev.stopPropagation(); rerun(); }, true);
    // when guessing roles on an analog capture, use the VR-aware auto roles
    var guess0 = guess;
    guess = function (cap) {
      var g = guess0(cap), cls = cap.channels.map(function (ch) { return PS.classify(ch.data); });
      if (cls.some(function (c) { return c.type === 'analog'; })) { var ar = PS.autoRoles(cap); g.roles = ar.roles.map(function (r) { return r === 'CKP' ? 'CKP' : r === 'CMP' ? 'Single CMP' : 'Unused'; }); }
      K.cls = cls; return g;
    };
    /* ---------- power balance / relative compression ---------- */
    function pbSyncUi() { var v = $('k_pbSync').value; ['k_pbCam', 'k_pbOff', 'k_pbOffL', 'k_pbOffU'].forEach(function (id) { $(id).classList.toggle('hide', v !== 'cam'); }); $('k_pbMan').classList.toggle('hide', v !== 'manual'); }
    $('k_pbSync').onchange = function () { pbSyncUi(); K.renderPb(); };
    ['k_pbMode', 'k_pbCam', 'k_pbOff', 'k_pbMan', 'k_pbOrder'].forEach(function (id) { $(id).onchange = function () { K.renderPb(); }; });
    $('k_pbCyl').onchange = function () { $('k_pbOrder').value = (PS.ORDERS[+this.value] || []).join('-'); K.renderPb(); };
    K.plots.pb = kp('k_pPbRpm', { height: 230, tip: function (x) { return K.pbTip(x); } });
    function camGroups() { var g = []; (K.res.cams || []).forEach(function (c, ci) { c.groups.forEach(function (gr, gi) { g.push({ key: ci + ':' + gi, label: c.role + ' ' + gr.type + ' @ ' + gr.med.toFixed(1) + '°', g: gr, role: c.role }); }); }); return g; }
    K.pbTheta1 = function () {
      var r = K.res, v = $('k_pbSync').value;
      if (v === 'manual') return { th: +$('k_pbMan').value, src: 'manual' };
      if (v === 'cam') { var gs = camGroups(), k = $('k_pbCam').value, gg = gs.find(function (x) { return x.key === k; }) || gs[0]; if (!gg) return { th: NaN, src: 'no cam edge' }; return { th: CKP.mod(gg.g.med + (+$('k_pbOff').value || 0), 720), src: gg.label + ' + ' + (+$('k_pbOff').value || 0) + '°' }; }
      var nd = r.firingSummary && r.firingSummary.nextDip; if (typeof nd !== 'number') nd = NaN; return { th: nd, src: 'firing-sync next speed dip' + (isFinite(nd) ? ' @ ' + nd.toFixed(1) + '°' : ' (no firing-sync channel — pick cam edge or manual)') };
    };
    K.renderPb = function () {
      var r = K.res; if (!r || r.error) return; var gs = camGroups(), keep = $('k_pbCam').value;
      $('k_pbCam').innerHTML = gs.map(function (x) { return '<option value="' + x.key + '"' + (x.key === keep ? ' selected' : '') + '>' + esc(x.label) + '</option>'; }).join('');
      var cyl = +$('k_pbCyl').value, order = PS.parseOrder($('k_pbOrder').value, cyl), T1 = K.pbTheta1(), md = $('k_pbMode').value;
      if (!isFinite(T1.th)) { $('k_pbGuard').innerHTML = banner('Cylinder #1 sync: ' + esc(T1.src), 'warn'); $('k_pbBars').innerHTML = ''; $('k_pbTab').innerHTML = ''; K.plots.pb.set({ xMin: 0, xMax: 1, series: [] }); return; }
      if (order.length !== cyl) { $('k_pbGuard').innerHTML = banner('Firing order has ' + order.length + ' cylinders but ' + cyl + ' selected.', 'warn'); return; }
      var pb = PS.genericBalance(r, { cyl: cyl, order: order, theta1: T1.th, mode: md === 'auto' ? undefined : md, window: [r.idleT0, Infinity] }); K.pb = pb;
      if (pb.error) { $('k_pbGuard').innerHTML = banner(esc(pb.error), 'warn'); return; }
      var gtxt = pb.guard.text ? banner(esc(pb.guard.text), pb.guard.level === 'err' ? 'err' : pb.guard.level === 'warn' ? 'warn' : 'info') : '';
      $('k_pbGuard').innerHTML = gtxt + '<div class="hint">Mode: <b>' + (pb.mode === 'running' ? 'Running — Power Balance' : 'Cranking — Relative Compression') + '</b> · median ' + pb.rpm.toFixed(0) + ' RPM · #1 sync: ' + esc(T1.src) + ' · order ' + order.join('-') + ' · ' + pb.events.length + ' TDC events</div>';
      var st = pb.stats, mx = Math.max.apply(null, st.perCyl.map(function (p) { return p.pct; }).concat([100]));
      $('k_pbBars').innerHTML = st.perCyl.map(function (p) { var w = st.weak.indexOf(p.cyl) >= 0; return '<div class="br"><b>#' + p.cyl + '</b><div><div class="bt' + (w ? ' weak' : '') + '" style="width:' + Math.max(1, p.pct / mx * 100).toFixed(1) + '%"></div></div><span>' + p.pct.toFixed(0) + ' %</span></div>'; }).join('');
      $('k_pbTab').innerHTML = '<tr><th>Cylinder</th><th>' + (pb.mode === 'running' ? 'Speed gain (RPM)' : 'Speed dip (RPM)') + '</th><th>% ' + (pb.mode === 'running' ? 'of mean' : 'of strongest') + '</th><th>Events</th><th>Flag</th></tr>' + st.perCyl.map(function (p) { return '<tr><td>#' + p.cyl + '</td><td>' + fd(p.value, 1) + '</td><td>' + p.pct.toFixed(1) + '</td><td>' + p.n + '</td><td>' + (st.weak.indexOf(p.cyl) >= 0 ? '<span class="flag">weak</span>' : '') + '</td></tr>'; }).join('');
      var m = pb.model, xs = [], ys = []; for (var i = 0; i < m.rpm.length; i++) { xs.push(r.t0 + (m.T[i] + m.T[i + 1]) / 2 * r.dt); ys.push(m.rpm[i]); }
      var t0 = pb.events.length ? pb.events[0].t : xs[0], t1 = pb.events.length ? Math.min(xs[xs.length - 1], t0 + (pb.events[Math.min(pb.events.length - 1, 3 * cyl)].t - t0)) : xs[xs.length - 1];
      K.plots.pb.set({ xMin: xs[0], xMax: xs[xs.length - 1], series: [{ xs: xs, ys: ys, color: '#0b5cad', width: 1.3 }], markers: pb.events.map(function (e, j) { return { x: e.t, label: '#' + e.cyl, color: st.weak.indexOf(e.cyl) >= 0 ? '#d9472b' : '#5d6b78', row: j % 2 }; }), xLabel: 'Time (s) · markers = TDC events (Calculated)', yLabel: 'Gap-filled RPM' });
      if (isFinite(t0) && t1 > t0) K.plots.pb.setView(t0 - 0.02 * (t1 - t0), t1);
    };
    K.pbTip = function (x) { var pb = K.pb; if (!pb) return ''; var e = pb.events.reduce(function (b, v) { return !b || Math.abs(v.t - x) < Math.abs(b.t - x) ? v : b; }, null); return 't = ' + x.toFixed(4) + ' s' + (e ? '\nnearest TDC #' + e.cyl + ' @ ' + e.t.toFixed(4) + ' s' : ''); };
    /* ---------- A → D ---------- */
    K.plots.ad = kp('k_pAd', { height: 230 });
    ['k_adGap', 'k_adInv', 'k_adDck', 'k_adDcm'].forEach(function (id) { $(id).onchange = function () { K.adCache = null; K.renderAd(); }; });
    K.renderAd = function () {
      var c = K.cap, r = K.res; if (!c || !r || r.error) return;
      var ckI = K.roles.indexOf('CKP'), cmI = K.roles.findIndex(isCmpRole), aCk = ckI >= 0 && K.effType(ckI) === 'analog' ? ckI : -1, aCm = cmI >= 0 && K.effType(cmI) === 'analog' ? cmI : -1;
      var digs = c.channels.map(function (ch, i) { return i; }).filter(function (i) { return K.effType(i) === 'digital' && i !== ckI && i !== cmI; });
      var opt = function (id, guessIdx) { var cur = $(id).value; $(id).innerHTML = '<option value="-1">none</option>' + digs.map(function (i) { return '<option value="' + i + '"' + ((cur === '' ? guessIdx === i : +cur === i) ? ' selected' : '') + '>' + esc(c.channels[i].name) + '</option>'; }).join(''); };
      var rates = digs.map(function (i) { return { i: i, r: PS.edgeRate(c.channels[i].data, c.dt, K.cls[i]) }; }).sort(function (a, b) { return b.r - a.r; });
      if (!$('k_adDck').options.length || K._adFile !== c) { $('k_adDck').value = ''; $('k_adDcm').value = ''; K._adFile = c; opt('k_adDck', rates.length ? rates[0].i : -1); opt('k_adDcm', rates.length > 1 ? rates[rates.length - 1].i : -1); } else { opt('k_adDck'); opt('k_adDcm'); }
      if (aCk < 0 && aCm < 0) { $('k_adTab').innerHTML = ''; K.plots.ad.set({ xMin: 0, xMax: 1, series: [] }); $('k_adNote').innerHTML = 'CKP and CMP are digital (Hall / PCM output) — no analog → digital conversion needed. Set a channel\'s type to <b>Analog (VR)</b> to synthesize CKP-O / CMP-O.'; return; }
      var inv = $('k_adInv').value, ad = K.adCache || (K.adCache = PS.genericAtoD(c, { ckp: aCk, cmp: aCm, digCkp: +$('k_adDck').value, digCmp: +$('k_adDcm').value, teeth: r.wheel.teeth, missing: r.wheel.missing, ckpOGap: $('k_adGap').value, cmpOInvert: inv === 'auto' ? undefined : inv === 'on' }));
      var rows = '<tr><th>Signal</th><th>Edge compared</th><th>Matched</th><th>Median |Δ|</th><th>Max |Δ|</th></tr>';
      [['CKP-O', ad.ckpOCompare, ad.ckpO], ['CMP-O', ad.cmpOCompare, ad.cmpO]].forEach(function (x) { var cc = x[1]; if (!x[2]) return; rows += '<tr><td>' + x[0] + ' (synth' + (x[0] === 'CKP-O' && x[2].gapLevel ? ', gap ' + x[2].gapLevel.toUpperCase() : '') + ')</td>' + (cc ? '<td>' + esc(cc.edge || '') + '</td><td>' + cc.n + (cc.of ? '/' + cc.of : '') + '</td><td>' + fd(cc.us, 2) + ' µs · ' + fd(cc.deg, 4) + '°</td><td>' + fd(cc.maxUs, 2) + ' µs · ' + fd(cc.maxDeg, 4) + '°</td>' : '<td colspan="4">no real digital channel selected</td>') + '</tr>'; });
      $('k_adTab').innerHTML = rows; $('k_adNote').textContent = 'Synthesized from the analog VR: CKP-O edge at each tooth falling zero crossing; CMP-O HIGH → LOW at the cam falling zero crossing. Δ = synthesized vs real PCM digital edge (Calculated).';
      // short window around the first gap
      var ck = ad.ck, g = ck && ck.gaps && ck.gaps[1] !== undefined ? ck.gaps[1] : -1, s0 = g >= 0 ? Math.max(0, Math.floor(ck.centers[Math.max(0, g - 6)])) : 0, s1 = g >= 0 ? Math.min(c.n - 1, Math.ceil(ck.centers[Math.min(ck.centers.length - 1, g + 6)])) : Math.min(c.n - 1, 20000);
      var sl = function (d, k, b) { var o = new Float32Array(s1 - s0); var mn = Infinity, mx = -Infinity; for (var i = s0; i < s1; i++) { if (d[i] < mn) mn = d[i]; if (d[i] > mx) mx = d[i]; } for (i = s0; i < s1; i++) o[i - s0] = (d[i] - mn) / ((mx - mn) || 1) + b; return o; };
      var series = [], x0 = c.tStart + s0 * c.dt;
      if (aCk >= 0) series.push({ y: sl(c.channels[aCk].data, 1, 3), x0: x0, dx: c.dt, color: '#2a8c3a', width: 1.1 });
      if (ad.ckpO) series.push({ y: sl(ad.ckpO.data, 1, 1.6), x0: x0, dx: c.dt, color: '#1f4e9c', width: 1.2 });
      if (+$('k_adDck').value >= 0) series.push({ y: sl(c.channels[+$('k_adDck').value].data, 1, 0.3), x0: x0, dx: c.dt, color: '#7a3db8', width: 1 });
      K.plots.ad.set({ xMin: x0, xMax: x0 + (s1 - s0) * c.dt, series: series, xLabel: 'Time (s) — green analog CKP · blue synthesized CKP-O · purple real CKP-O (normalised)', yLabel: '' });
    };
    /* ---------- rotation overlay & drift ---------- */
    K.plots.rot = kp('k_pRot', { height: 230 }); K.plots.rotT = kp('k_pRotTrend', { height: 230 });
    ['k_rotGrp', 'k_rotAlign'].forEach(function (id) { $(id).onchange = function () { K.renderRot(); }; });
    K.renderRot = function () {
      var r = K.res; if (!r || r.error) return; var gs = camGroups(), keep = $('k_rotGrp').value;
      $('k_rotGrp').innerHTML = gs.map(function (x) { return '<option value="' + x.key + '"' + (x.key === keep ? ' selected' : '') + '>' + esc(x.label) + '</option>'; }).join('');
      var gg = gs.find(function (x) { return x.key === $('k_rotGrp').value; }) || gs[0]; if (!gg) { $('k_rotKv').innerHTML = kv('Cam edges', 'none found'); return; }
      var d = PS.genericDrift(gg.g, r.wheel.pitch), ci = K.roles.indexOf(gg.role), ch = ci >= 0 ? (K.anaCap().channels[ci].analogSrc || K.cap.channels[ci].data) : null, ckI = K.roles.indexOf('CKP');
      var alignCam = $('k_rotAlign').value === 'cam', series = [], anchors = gg.g.items.map(function (e) { return e.a !== undefined ? e.a : NaN; });
      if (anchors.some(function (a) { return !isFinite(a); })) anchors = r.cycles.map(function (c) { return c.a0 + gg.g.med; });
      var src = alignCam ? (ckI >= 0 ? (K.anaCap().channels[ckI].analogSrc || K.cap.channels[ckI].data) : null) : ch;
      var anc = alignCam ? gg.g.items.map(function (e, k) { return isFinite(anchors[k]) ? anchors[k] : NaN; }) : r.cycles.map(function (c) { return c.a0 + gg.g.med; });
      if (src) { var sl = PS.sliceByAngle(src, r.fill.ang, r.fill.edges, anc.filter(isFinite), -4 * r.wheel.pitch, 4 * r.wheel.pitch, r.wheel.pitch / 40, 0), N = sl.slices.length; sl.slices.forEach(function (y, k) { var h = Math.round(220 * k / Math.max(1, N - 1)); series.push({ y: y, x0: sl.x0, dx: sl.dx, color: 'hsl(' + h + ',70%,42%)', width: 1 }); }); }
      K.plots.rot.set({ xMin: -4 * r.wheel.pitch, xMax: 4 * r.wheel.pitch, series: series, xLabel: alignCam ? 'Crank ° around each cam edge — CKP teeth per rotation (colour = rotation #)' : 'Crank ° around the expected cam edge — cam signal per rotation', yLabel: alignCam ? 'CKP' : 'CMP' });
      var dv = d ? d.degs.map(function (v) { return v - PS.median(d.degs); }) : [];
      K.plots.rotT.set({ xMin: 0.5, xMax: Math.max(1.5, dv.length + 0.5), series: [{ xs: dv.map(function (_, i) { return i + 1; }), ys: dv, color: '#c0392b', width: 1.5, dots: true }], hlines: [{ y: 0, color: '#9aa4ae' }], xLabel: 'Rotation (720° cycle) #', yLabel: 'Cam edge drift (°)' });
      $('k_rotKv').innerHTML = d ? kv('Cycles', d.n) + kv('Range', fd(d.rangeDeg, 2) + '° (' + fd(d.range, 2) + ' teeth)') + kv('Std', fd(d.stdDeg, 3) + '°') + kv('Verdict', d.shifting ? '<span class="flag">Sync drifts rotation-to-rotation — possible shifting / loose reluctor wheel or phaser movement</span>' : 'Stable — no shifting wheel detected') : kv('Drift', 'not enough cycles');
    };
    /* ---------- hook into Tab 2 render ---------- */
    var renderAll0 = K.renderAll;
    K.renderAll = function () { renderAll0(); var r = K.res; if (K.cap && r && !r.error) { try { K.renderPb(); } catch (e) { console.warn(e); } try { K.renderAd(); } catch (e) { console.warn(e); } try { K.renderRot(); } catch (e) { console.warn(e); } } K.strip.refresh(); if (K.raw) K.raw.refresh(); };
    K.strip = CS.create('cs2', { plotHost: 'cs2plot', getCap: function () { return K.cap; }, getRpm: function () { return K.res && K.res.speed ? K.res.speed.idleMedian : NaN; }, getRoles: function () { return K.roles; }, warn: '<b>Display / math only.</b> HP/LP filters and phase shifts here never touch the CKP/CMP timing analysis above — cam / crank edge timing is always measured on the raw (unfiltered) signals, because a high-pass filter shifts CMP zero crossings.' });
    K.raw = RawScope.attach({ btn: 'k_btnRaw', section: '#tab2 > section', id: 'rs2', getCap: function () { return K.cap; } }); // v2.1 Item 30
    pbSyncUi();
  })();

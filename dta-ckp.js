  /* ======================= DTA 2.4.0 · CKP CMP Firing page (changes 25 27 28 29 30 32 35 36 38) + Power Stroke balance (19 20 38) =======================
     Vehicle record (per VIN, localStorage 'dta.vehicles.v1', also saved in packages) = single source of truth for sync cylinder,
     cylinder count, firing order, VVT, Cylinder #1 sync choice, channel roles and rotation pairs. */
  (function () {
    var LT = function (i) { return String.fromCharCode(65 + i); };
    var COLR = { 'CKP': '#1f4e9c', 'Single CMP': '#2a8c3a', 'Bank 1 Intake CMP': '#2a8c3a', 'Bank 1 Exhaust CMP': '#7a3db8', 'Bank 2 Intake CMP': '#0e7490', 'Bank 2 Exhaust CMP': '#b45309', 'Firing Sync': '#c0392b', 'Unused': '#8795a1' };
    var css = document.createElement('style'); css.id = 'dtaCkpCss';
    css.textContent = [
      '#k_roles.dta-rhost{display:block!important}',
      '.dta-rstat{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;font-size:13px;background:#f3f7fb;border:1px solid #d6dde4;border-radius:8px;padding:7px 10px;margin-bottom:10px}',
      '.dta-rstat .ok{color:#0f7b3f;font-weight:600}.dta-rstat .bad{color:#b42318;font-weight:600}.dta-rstat .note{flex:1 1 100%;color:#5d6b78;font-weight:400}',
      '.dta-roles{display:flex;flex-direction:column;gap:10px}',
      '.dta-rrow{border:1px solid #d6dde4;border-radius:10px;padding:8px 10px;background:#fff}',
      '.dta-rhead{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:13px}',
      '.dta-ltr{display:inline-flex;width:20px;height:20px;border-radius:50%;background:#14212e;color:#fff;align-items:center;justify-content:center;font-size:11px;font-weight:700}',
      '.dta-badge{color:#fff;border-radius:5px;padding:1px 7px;font-size:12px;font-weight:600}',
      '.dta-tbadge{border:1px solid #c3ccd5;border-radius:5px;padding:0 6px;font-size:11px;color:#3b4a58}',
      '.dta-thumb{display:block;width:100%;max-width:330px;height:38px;margin:6px 0;background:#f7f9fb;border-radius:4px}',
      '.dta-rbtns{display:flex;flex-wrap:wrap;gap:5px}',
      '.dta-rbtns button{padding:6px 9px;font-size:12px;border-radius:7px;min-height:32px}',
      '.dta-rbtns button.on{color:#fff;font-weight:700}',
      '.dta-sugg{font-size:12px;color:#3b4a58;margin-top:6px}.dta-sugg button{padding:1px 8px;font-size:11px}',
      '.dta-conf{border-radius:4px;padding:0 5px;font-size:11px}.dta-conf.c-high{background:#dcf5e5;color:#0f7b3f}.dta-conf.c-medium{background:#fff3d6;color:#8a5a00}.dta-conf.c-low{background:#fde4e2;color:#b42318}',
      '.dta-rdet{margin-top:4px;font-size:12px}.dta-rdet summary{cursor:pointer;color:#5d6b78}',
      '.dta-hsel{display:none}',
      '#dtaDlg{position:fixed;inset:0;z-index:96;background:rgba(10,18,26,.45);display:flex;align-items:center;justify-content:center}#dtaDlg.hide{display:none}',
      '#dtaDlg .box{background:#fff;border-radius:12px;padding:16px 18px;width:min(520px,94vw);max-height:90vh;overflow:auto;box-shadow:0 10px 30px rgba(0,0,0,.3)}#dtaDlg h3{margin:0 0 8px}',
      '#dtaDlg .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}#dtaDlg .btns{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}',
      '#dtaDlgErr{color:#b42318;font-size:12px;min-height:14px}',
      '.dta-vchip{display:inline-block;background:#e6f0fb;color:#0b5cad;border-radius:5px;padding:1px 7px;font-size:11px;font-weight:600}',
      '.dta-pbrow{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:flex-end;margin-bottom:8px}',
      '.dta-pbf{display:flex;flex-direction:column;gap:2px}.dta-pbf>label{font-size:12px;font-weight:600;color:#17202a}.dta-pbf .hint{font-size:11px;margin:0}',
      '.dta-pbf.hide{display:none}',
      '.dta-empty-hl{outline:2px solid #f0a020;background:#fff8e6!important}',
      '.bars .bt.gray{background:repeating-linear-gradient(45deg,#c9d0d6,#c9d0d6 6px,#dde2e6 6px,#dde2e6 12px)}',
      '.bars .br.nod span{color:#8795a1}',
      'td.dta-nodc{white-space:normal!important;color:#5d6b78}td.dta-nodc button{padding:1px 8px;font-size:11px;margin-left:6px}',
      '.dta-nod{font-size:12px;color:#3b4a58;margin:-2px 0 4px 50px;line-height:1.35}.dta-nod button{padding:1px 8px;font-size:11px;margin-left:4px}',
      'td.dta-nodc{color:#3b4a58;font-size:12px;background:#f3f5f7}',
      '.dta-steady{font-size:12px}',
      '.dta-pickon{background:#f0a020!important;border-color:#f0a020!important;color:#14212e!important;font-weight:700}',
      '.dta-camctl{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin-bottom:8px;font-size:12px}',
      '.dta-stat{display:inline-block;border-radius:5px;padding:1px 7px;font-weight:600;font-size:12px}.dta-stat.steady,.dta-stat.locked{background:#dcf5e5;color:#0f7b3f}.dta-stat.moving,.dta-stat.flag,.dta-stat.drift{background:#fde4e2;color:#b42318}.dta-stat.vvt{background:#e6f0fb;color:#0b5cad}.dta-stat.few,.dta-stat.none{background:#eef1f4;color:#5d6b78}',
      '.dta-q{width:24px;height:24px;border-radius:50%;padding:0;font-weight:700}',
      '.dta-vrmsg{display:flex;gap:12px;align-items:center;background:#f3f7fb;border:1px dashed #9fb2c4;border-radius:10px;padding:12px}'
    ].join('\n');
    document.head.appendChild(css);

    /* ---------- small modal (one at a time) ---------- */
    var dlg = document.createElement('div'); dlg.id = 'dtaDlg'; dlg.className = 'hide'; dlg.innerHTML = '<div class="box" role="dialog" aria-modal="true"><h3 id="dtaDlgT"></h3><div id="dtaDlgM"></div><div id="dtaDlgErr"></div><div class="btns" id="dtaDlgB"></div></div>'; document.body.appendChild(dlg);
    var KEEP = {};
    function modal(title, html, buttons, onOpen) {
      return new Promise(function (res) {
        $('dtaDlgT').textContent = title; $('dtaDlgM').innerHTML = html; $('dtaDlgErr').textContent = ''; var bb = $('dtaDlgB'); bb.innerHTML = '';
        buttons.forEach(function (b) { var x = document.createElement('button'); x.type = 'button'; x.textContent = b[0]; if (b[2]) x.className = b[2]; x.onclick = function () { var v = typeof b[1] === 'function' ? b[1]() : b[1]; if (v === KEEP) return; dlg.classList.add('hide'); res(v); }; bb.appendChild(x); });
        dlg.classList.remove('hide'); if (onOpen) onOpen();
      });
    }
    window.DTAModal = modal; window.DTAModal.KEEP = KEEP;

    /* ---------- vehicle record ---------- */
    var VKEY = 'dta.vehicles.v1', VR = window.DTAVeh = { all: {}, tmp: {} };
    try { VR.all = JSON.parse(localStorage.getItem(VKEY) || '{}') || {}; } catch (e) { VR.all = {}; }
    /* 2.5.0-pre: one vehicle record shared by every page. key(page) reads that page's VIN / vehicle first, then CKP CMP Firing's (page 2,
       so the CKP page behaves exactly as in 2.4.0 when it has a VIN), then the page whose VIN was edited last, then any page that has one.
       get(page) / set(patch, page) take the same optional page; with no page they act for CKP CMP Firing (page 2), as before. */
    VR.lastVinPage = 0;
    document.addEventListener('capbar-vin', function (ev) { var p = ev && ev.detail && ev.detail.page; if (p) VR.lastVinPage = p; });
    function keyOf(p) { var v = CapBar.vinOf(p) || {}; if (v.vin && v.vin.length === 17) return v.vin; var vh = v.vehicle || {}; var e = [vh.year, vh.make, vh.model, vh.engine].filter(Boolean).join(' ').trim(); return e ? 'veh:' + e : ''; }
    function vehOrder(page) { var o = [page || 2, 2, VR.lastVinPage], n = window.PAGE_NAMES ? Object.keys(PAGE_NAMES).length : 9; for (var q = 1; q <= n; q++) o.push(q); return o.filter(Boolean); }
    VR.keyOf = keyOf;
    VR.pageOf = function (page) { var o = vehOrder(page); for (var i = 0; i < o.length; i++) if (keyOf(o[i])) return o[i]; return 0; };
    VR.key = function (page) { var p = VR.pageOf(page); return p ? keyOf(p) : ''; };
    VR.get = function (page) { var k = VR.key(page); return k ? (VR.all[k] || (VR.all[k] = {})) : VR.tmp; };
    VR.set = function (p, page) { var r = VR.get(page); Object.assign(r, p); r.updatedAt = new Date().toISOString(); VR.save(); return r; };
    VR.veh = function (page) { var p = VR.pageOf(page) || 2; return (CapBar.vinOf(p) || {}).vehicle || {}; };
    VR.save = function () { try { localStorage.setItem(VKEY, JSON.stringify(VR.all)); } catch (e) { } };
    VR.isFord = function () { return /ford|lincoln|mercury|international|navistar/i.test(VR.veh().make || ''); };
    function curE() { return K.files && K.files[K.activeIdx]; }

    /* ---------- change 25: channel roles ---------- */
    var use1 = K.useEntry;
    K.useEntry = function (e) {
      if (e.roles) e.roles = DTA.migrateRoles(e.roles);
      if (!e.sugg) e.sugg = e.roles.slice();
      if (!e._dtaMem) { e._dtaMem = true; var rec = VR.get(), names = e.cap.channels.map(function (c) { return c.name; }); if (rec.roles && names.every(function (n) { return rec.roles[n]; })) { e.roles = DTA.migrateRoles(names.map(function (n) { return rec.roles[n]; })); e.remembered = true; } }
      use1.call(K, e);
      K.roles = e.roles; K._syncInit = true; var rec2 = VR.get(); $('k_pbSync').value = rec2.pbSync || 'fire'; K.opt.idleEnd = NaN;
    };
    function reason(i) {
      var f = K.feats[i] || {}, e = curE() || {}, sg = (e.sugg || [])[i], an = K.effType(i) === 'analog', cams = (e.sugg || []).filter(function (r) { return /CMP/.test(r); }).length;
      if (!sg) return null;
      if (sg === 'CKP') return { t: 'most edges (' + fd(f.edgesPerSec, 0) + ' per second) — a toothed crank wheel', c: K.res && !K.res.error && K.res.wheel ? 'high' : 'medium' };
      if (sg === 'Firing Sync') return { t: 'short pulses (on ' + fd((f.highFrac < 0.5 ? f.highFrac : 1 - f.highFrac) * 100, 0) + ' % of the time) — looks like a coil or injector', c: 'medium' };
      if (/CMP/.test(sg)) return { t: 'few edges per crank turn (' + fd(f.edgesPerSec, 0) + ' per second) — a cam sensor' + (an ? ' (analog VR)' : '') + (cams > 1 ? '. Which bank / intake or exhaust can\u2019t be told from the signal — check the wiring' : ''), c: cams > 1 ? 'low' : 'medium' };
      return { t: f.flat ? 'flat — no signal on this channel' : 'too few edges to use', c: f.flat ? 'high' : 'medium' };
    }
    function drawThumb(cv, data, col, eps, dt) {
      try {
        var g = cv.getContext('2d'), W = cv.width, H = cv.height, n = data.length; g.clearRect(0, 0, W, H);
        var span = Math.min(n, Math.max(64, Math.round(Math.min(0.5, Math.max(0.002, 8 / (eps || 50))) / dt))), s0 = Math.max(0, Math.floor(n / 2 - span / 2)), mn = Infinity, mx = -Infinity, i;
        for (i = s0; i < s0 + span; i++) { var v = data[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
        var rg = (mx - mn) || 1; g.strokeStyle = col; g.lineWidth = 1.2; g.beginPath();
        for (var x = 0; x < W; x++) { var a = s0 + Math.floor(x * span / W), b = s0 + Math.floor((x + 1) * span / W), lo = Infinity, hi = -Infinity; for (i = a; i < Math.max(a + 1, b); i++) { if (data[i] < lo) lo = data[i]; if (data[i] > hi) hi = data[i]; } var y1 = H - 3 - (lo - mn) / rg * (H - 6), y2 = H - 3 - (hi - mn) / rg * (H - 6); if (x === 0) g.moveTo(x, y1); g.lineTo(x, y1); g.lineTo(x, y2); }
        g.stroke(); g.fillStyle = '#5d6b78'; g.font = '10px sans-serif'; g.fillText((span * dt * 1000).toFixed(span * dt < 0.01 ? 1 : 0) + ' ms', W - 44, 11);
      } catch (e) { }
    }
    function statusHtml() {
      var items = DTA.roleStatus(K.roles, K.res), e = curE() || {}, diff = (e.sugg || []).some(function (r, i) { return r !== K.roles[i]; });
      return items.map(function (it) { return '<span class="' + (it.ok ? 'ok' : 'bad') + '">' + esc(it.k) + (it.txt && it.ok ? ': ' + esc(it.txt) : '') + ' ' + (it.ok ? '\u2713' : '\u2717') + '</span>' + (it.ok || !it.fix ? '' : ' <button type="button" data-fix="' + esc(it.k) + '">' + esc(it.fix) + '</button>'); }).join(' <span style="color:#9aa4ae">\u00b7</span> ') +
        (diff ? ' <button type="button" id="dtaUseSug">Use suggestions</button>' : '') +
        (K._roleNote ? '<span class="note">' + esc(K._roleNote) + '</span>' : e.remembered ? '<span class="note">Roles from the last capture of this vehicle (same channel names).</span>' : '');
    }
    K.renderRoleStatus = function () { var s = document.querySelector('#k_roles .dta-rstat'); if (s) s.innerHTML = statusHtml(); };
    var rs1 = K.renderSource;
    K.renderSource = function () {
      rs1(); var host = $('k_roles'), c = K.cap; if (!c) return;
      var e = curE() || {}, sugg = e.sugg || [], oldSel = host.querySelectorAll('select[data-ch]'), oldTy = host.querySelectorAll('select[data-ty]'), conv = host.querySelector(':scope > .hint'), featTxt = [];
      Array.prototype.forEach.call(host.querySelectorAll('div.f'), function (d, i) { featTxt[i] = d.innerHTML; });
      var wrap = document.createElement('div'); wrap.className = 'dta-roles';
      c.channels.forEach(function (ch, i) {
        var role = K.roles[i] || 'Unused', eff = K.effType(i), sg = sugg[i], rz = reason(i), row = document.createElement('div'); row.className = 'dta-rrow'; row.setAttribute('data-row', i);
        row.innerHTML = '<div class="dta-rhead"><span class="dta-ltr">' + LT(i) + '</span><b>' + esc(ch.name) + '</b><span class="dta-badge" style="background:' + COLR[role] + '">' + esc(role === 'Unused' ? 'Not used' : role) + '</span><span class="dta-tbadge" title="Detected from the signal shape; change it under Signal type">' + (eff === 'analog' ? 'Analog (VR)' : 'Digital (Hall)') + ((K.types[i] || 'auto') === 'auto' ? ' \u00b7 auto' : ' \u00b7 set by you') + '</span></div>' +
          '<canvas class="dta-thumb" width="330" height="38"></canvas>' +
          '<div class="dta-rbtns">' + DTA.ROLES.map(function (r, k) { var on = r === role; return '<button type="button" data-role="' + esc(r) + '"' + (on ? ' class="on" style="background:' + COLR[r] + ';border-color:' + COLR[r] + '"' : '') + ' title="' + esc(DTA.ROLE_LABEL[r] || r) + '">' + (r === 'Unused' ? 'Not used' : (k + 1) + ' \u00b7 ' + esc(r)) + '</button>'; }).join('') + '</div>' +
          (rz ? '<div class="dta-sugg">Suggested: <b>' + esc(sg === 'Unused' ? 'Not used' : sg) + '</b> \u2014 ' + esc(rz.t) + ' <span class="dta-conf c-' + rz.c + '">' + rz.c + ' confidence</span>' + (sg === role ? ' \u2713' : ' <button type="button" data-usesug="' + i + '">Use</button>') + '</div>' : '') +
          '<details class="dta-rdet"><summary>Signal type &amp; stats</summary><div class="dta-tyhost" style="margin:4px 0">Signal type: </div><div class="hint">' + (featTxt[i] || '') + '</div></details>';
        if (oldTy[i]) row.querySelector('.dta-tyhost').appendChild(oldTy[i]);
        var hs = oldSel[i]; if (hs) { hs.innerHTML = DTA.ROLES.map(function (r) { return '<option' + (r === role ? ' selected' : '') + '>' + r + '</option>'; }).join(''); hs.classList.add('dta-hsel'); row.appendChild(hs); }
        wrap.appendChild(row); drawThumb(row.querySelector('canvas'), ch.data, COLR[role], (K.feats[i] || {}).edgesPerSec, c.dt);
      });
      var st = document.createElement('div'); st.className = 'dta-rstat'; st.innerHTML = statusHtml();
      host.innerHTML = ''; host.classList.add('dta-rhost'); host.appendChild(st); host.appendChild(wrap); if (conv) host.appendChild(conv);
      var h2 = document.querySelector('#k_srcCard h2'); if (h2 && !h2.getAttribute('data-dta')) { h2.setAttribute('data-dta', 1); var tg = h2.querySelector('.tag'); if (tg) tg.textContent = 'Pick one role per channel'; }
    };
    function remember() { if (!VR.key() || !K.cap) return; var m = {}; K.cap.channels.forEach(function (c, i) { m[c.name] = K.roles[i]; }); VR.set({ roles: m }); }
    function setRoles(rs, note) { var e = curE(); K.roles = rs; if (e) e.roles = rs; K._roleNote = note || ''; K.adCache = null; remember(); return rerun(); }
    K.setRole = async function (i, role) {
      var r = DTA.assignRole(K.roles, i, role), note = r.movedFrom >= 0 ? role + ' moved from ' + LT(r.movedFrom) + ' to ' + LT(i) + ' \u2014 only one channel can be ' + role + '.' : '';
      if (role === 'Firing Sync') { var ok = await K.firingDialog(); if (!ok) return; }
      await setRoles(r.roles, note);
    };
    K.useSuggestions = function () { var e = curE(); if (e && e.sugg) return setRoles(e.sugg.slice(), 'Suggested roles applied.'); };
    $('k_roles').addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return; var row = b.closest('[data-row]');
      if (b.hasAttribute('data-role') && row) K.setRole(+row.getAttribute('data-row'), b.getAttribute('data-role'));
      else if (b.hasAttribute('data-usesug')) { var i = +b.getAttribute('data-usesug'), e = curE(); if (e && e.sugg) K.setRole(i, e.sugg[i]); }
      else if (b.id === 'dtaUseSug') K.useSuggestions();
      else if (b.hasAttribute('data-fix')) { var k = b.getAttribute('data-fix'), e2 = curE() || {}, sg = e2.sugg || []; if (k === 'Crank' && sg.indexOf('CKP') >= 0) K.setRole(sg.indexOf('CKP'), 'CKP'); else if (k === 'Cam' && sg.findIndex(function (r) { return /CMP/.test(r); }) >= 0) { var j = sg.findIndex(function (r) { return /CMP/.test(r); }); K.setRole(j, sg[j]); } else $('k_srcCard').scrollIntoView({ block: 'start' }); }
    });
    K.firingDialog = async function (editOnly) {
      var rec = VR.get(), veh = VR.veh(), fo = DTA.firingOrderFor(veh), has = !!(rec.cyl && rec.order && rec.order.length);
      var cyl = has ? rec.cyl : fo ? fo.cyl : (K.res && K.res.cylinders) || +$('k_pbCyl').value || 4, order = has ? rec.order : fo ? fo.order : null;
      var src = has ? 'saved for this vehicle' : fo ? fo.why + ' (from the VIN)' : '';
      var html = '<p style="margin:0 0 8px">Which cylinder is the Firing Sync clamp (coil or injector) on? The app uses it to find cylinder #1 for Power Balance and Relative Compression.</p>' +
        '<div class="row"><label for="dtaFsCyl"><b>Sync cylinder #</b></label><input id="dtaFsCyl" type="number" min="1" max="12" step="1" value="' + (rec.syncCyl || 1) + '" style="width:70px"></div>' +
        (has && !editOnly ? '<div class="row">Engine: <b>' + cyl + ' cylinders</b>, firing order <b>' + order.join('-') + '</b> <span class="hint">(' + esc(src) + ')</span> <button type="button" id="dtaFsEdit">Edit</button></div><div id="dtaFsEd" class="hide">' : '<div id="dtaFsEd">') +
        '<div class="row"><label for="dtaFsN"><b>Number of cylinders</b></label><select id="dtaFsN">' + [3, 4, 5, 6, 8, 10, 12].map(function (n) { return '<option' + (n === cyl ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div>' +
        '<div class="row"><label for="dtaFsO"><b>Firing order</b> (cylinder numbers, dashes between)</label><input id="dtaFsO" value="' + (order ? order.join('-') : '') + '" placeholder="e.g. 1-2-7-3-4-5-6-8" style="width:200px"></div>' +
        (order ? (src && !has ? '<div class="hint">' + esc(src) + '</div>' : '') : '<div class="banner warn">' + (VR.isFord() ? 'This Ford engine isn\u2019t in the built-in list \u2014 enter the firing order from the service info (the app never guesses a GM order for a Ford).' : 'Enter the firing order from the service info.') + '</div>') + '</div>' +
        '<div class="hint">' + (VR.key() ? 'Saved for this vehicle (' + esc(VR.key().replace(/^veh:/, '')) + ').' : 'Enter the VIN in the banner to remember this per vehicle.') + '</div>';
      var v = await modal('Firing Sync', html, [['Cancel', null], ['Save', function () {
        var n = +$('dtaFsN').value, txt = $('dtaFsO').value.trim(), o = txt ? txt.split(/[^0-9]+/).filter(Boolean).map(Number) : [], s = Math.round(+$('dtaFsCyl').value);
        if (!o.length) { $('dtaFsEd').classList.remove('hide'); $('dtaDlgErr').textContent = 'Enter the firing order.'; return KEEP; }
        if (o.length !== n) { $('dtaFsEd').classList.remove('hide'); $('dtaDlgErr').textContent = 'The firing order lists ' + o.length + ' cylinders but Number of cylinders is ' + n + '.'; return KEEP; }
        if (o.indexOf(s) < 0) { $('dtaDlgErr').textContent = 'Cylinder #' + s + ' is not in the firing order.'; return KEEP; }
        return { syncCyl: s, cyl: n, order: o };
      }, 'dta-pri']], function () { var b = $('dtaFsEdit'); if (b) b.onclick = function () { $('dtaFsEd').classList.remove('hide'); b.remove(); }; });
      if (!v) return false; VR.set(v); K.applyVehicle(true); return true;
    };

    /* ---------- vehicle record -> Power Balance fields (change 25 / 32 / 35) ---------- */
    K.applyVehicle = function (force) {
      var rec = VR.get(), fo = DTA.firingOrderFor(VR.veh()), e = curE() || {}, src = '';
      if (rec.cyl && rec.order && rec.order.length) { $('k_pbCyl').value = String(rec.cyl); $('k_pbOrder').value = rec.order.join('-'); src = 'from vehicle'; }
      else if (fo && (force || !e._foApplied)) { e._foApplied = true; $('k_pbCyl').value = String(fo.cyl); $('k_pbOrder').value = fo.order.join('-'); src = 'from VIN'; }
      else if (VR.isFord() && !fo && (force || !e._foApplied)) { e._foApplied = true; $('k_pbOrder').value = ''; }
      var ch = $('dtaPbSrc'); if (ch) { ch.textContent = src; ch.classList.toggle('hide', !src); ch.title = src === 'from vehicle' ? 'Cylinder count and firing order come from the saved vehicle record; edits here write back to it.' : src ? (fo && fo.why) || '' : ''; }
    };
    function writeBack() { if (!VR.key()) return; var n = +$('k_pbCyl').value, txt = $('k_pbOrder').value.trim(), o = txt ? txt.split(/[^0-9]+/).filter(Boolean).map(Number) : []; if (o.length === n) VR.set({ cyl: n, order: o }); }
    document.addEventListener('capbar-vin', function () { if (CapBar.models && state.tab === 2 && K.res) { K.applyVehicle(true); try { K.renderPb(); } catch (e) { } } });

    /* ---------- change 35: Power Balance layout + labels ---------- */
    (function layout() {
      var card = $('k_pbCard'), row = card.querySelector('.row.noprint'); if (!row) return;
      var md = $('k_pbMode'); md.options[0].text = 'Auto (by RPM)'; md.options[1].text = 'Running (power balance)'; md.options[2].text = 'Cranking (relative compression)';
      var sy = $('k_pbSync'); sy.options[0].text = 'Firing Sync channel (ignition/injector) \u2014 Recommended'; sy.options[1].text = 'Cam edge + offset'; sy.options[2].text = 'Manual TDC #1 angle';
      function fld(label, hint, nodes, id) { var d = document.createElement('div'); d.className = 'dta-pbf'; if (id) d.id = id; var l = document.createElement('label'); l.textContent = label; d.appendChild(l); var w = document.createElement('div'); w.style.cssText = 'display:flex;gap:6px;align-items:center'; nodes.forEach(function (n) { if (n) w.appendChild(n); }); d.appendChild(w); if (hint) { var h = document.createElement('div'); h.className = 'hint'; h.innerHTML = hint; d.appendChild(h); } return d; }
      var met = document.createElement('select'); met.id = 'k_pbMetric'; met.innerHTML = '<option value="speed">Speed (original)</option><option value="accel">Acceleration</option><option value="compare">Compare both</option>';
      var chip = document.createElement('span'); chip.id = 'dtaPbSrc'; chip.className = 'dta-vchip hide';
      var how = document.createElement('button'); how.type = 'button'; how.id = 'k_pbHow'; how.textContent = 'How this works'; how.title = 'Short animation of how the selected Cylinder #1 sync finds cylinder 1';
      how.onclick = function () { var v = $('k_pbSync').value; if (window.DTAAnim) DTAAnim.open(v === 'cam' ? 'camoffset' : v === 'manual' ? 'manual' : 'firesync'); };
      var r1 = document.createElement('div'); r1.className = 'dta-pbrow noprint';
      r1.appendChild(fld('Mode: Auto / Cranking (relative compression) / Running (power balance)', 'Relative compression only works while cranking.', [md]));
      r1.appendChild(fld('Number of cylinders', '', [$('k_pbCyl')]));
      r1.appendChild(fld('Firing order (cylinder numbers, dashes between)', 'Example: 1-2-7-3-4-5-6-8 (Ford 6.0L / 6.4L)', [$('k_pbOrder'), chip]));
      r1.appendChild(fld('Measure', 'Speed = 2.3.0 method. Acceleration = how hard the crank speeds up after each TDC.', [met]));
      var r2 = document.createElement('div'); r2.className = 'dta-pbrow noprint';
      r2.appendChild(fld('Cylinder #1 sync: how the app finds cylinder 1', '', [sy, how]));
      r2.appendChild(fld('Cam edge to use', '', [$('k_pbCam')], 'dtaPbCamF'));
      r2.appendChild(fld('Degrees from cam edge to cylinder #1 TDC', '', [$('k_pbOff')], 'dtaPbOffF'));
      r2.appendChild(fld('Cylinder #1 TDC angle (degrees in the 720\u00b0 cycle)', '', [$('k_pbMan')], 'dtaPbManF'));
      var fsF = document.createElement('div'); fsF.id = 'dtaPbFsNote'; fsF.className = 'dta-pbf hide'; r2.appendChild(fsF);
      [$('k_pbOffL'), $('k_pbOffU')].forEach(function (x) { if (x) { x.style.display = 'none'; x.setAttribute('data-dta-moved', '1'); r2.appendChild(x); } }); // keep: tab2x pbSyncUi() toggles them
      row.parentNode.insertBefore(r1, row); row.parentNode.insertBefore(r2, row); row.remove();
      $('k_pbOrder').style.width = '170px'; $('k_pbOrder').placeholder = 'e.g. 1-2-7-3-4-5-6-8';
      met.onchange = function () { K.renderPb(); };
      $('k_pbOrder').addEventListener('change', writeBack); $('k_pbCyl').addEventListener('change', function () { var fo = DTA.firingOrderFor(VR.veh()); if (fo && fo.cyl === +$('k_pbCyl').value) $('k_pbOrder').value = fo.order.join('-'); else if (VR.isFord() && !fo) $('k_pbOrder').value = ''; writeBack(); K.renderPb(); });
      sy.addEventListener('change', function () { if (VR.key()) VR.set({ pbSync: sy.value }); syncUi(); });
      $('k_pbMan').addEventListener('input', syncUi);
    })();
    function syncUi() {
      var v = $('k_pbSync').value; $('dtaPbCamF').classList.toggle('hide', v !== 'cam'); $('dtaPbOffF').classList.toggle('hide', v !== 'cam'); $('dtaPbManF').classList.toggle('hide', v !== 'manual');
      ['k_pbCam', 'k_pbOff', 'k_pbMan'].forEach(function (id) { $(id).classList.remove('hide'); });
      $('k_pbMan').classList.toggle('dta-empty-hl', v === 'manual' && $('k_pbMan').value === '');
      var fsN = $('dtaPbFsNote'), noFs = v === 'fire' && K.roles && K.roles.indexOf('Firing Sync') < 0;
      fsN.classList.toggle('hide', !noFs); if (noFs) fsN.innerHTML = '<label>&nbsp;</label><div><span class="flag">No Firing Sync channel</span> <button type="button" id="dtaAssignFs" class="dta-pri">Assign a Firing Sync channel</button></div>';
      var b = $('dtaAssignFs'); if (b) b.onclick = K.pickFiringChannel;
    }
    K.pbSyncUi = syncUi;
    K.pickFiringChannel = async function () {
      if (!K.cap) return; var html = '<p style="margin:0 0 8px">Which channel is clamped on a coil or injector?</p><div class="row">' + K.cap.channels.map(function (c, i) { return '<button type="button" data-fsch="' + i + '">' + LT(i) + ' \u00b7 ' + esc(c.name) + (K.roles[i] !== 'Unused' ? ' (' + esc(K.roles[i]) + ')' : '') + '</button>'; }).join('') + '</div>';
      var pick = -1; var p = modal('Assign a Firing Sync channel', html, [['Cancel', null]], function () { Array.prototype.forEach.call(document.querySelectorAll('[data-fsch]'), function (b) { b.onclick = function () { pick = +b.getAttribute('data-fsch'); $('dtaDlgB').firstChild.click(); }; }); });
      await p; if (pick >= 0) await K.setRole(pick, 'Firing Sync');
    };

    /* ---------- change 32: sync cylinder from the vehicle record ---------- */
    var th0 = K.pbTheta1;
    K.pbTheta1 = function () {
      var v = $('k_pbSync').value; if (v !== 'fire') return th0();
      if (K.roles.indexOf('Firing Sync') < 0) return { th: NaN, src: 'no Firing Sync channel assigned', noFs: true };
      var r = th0(); if (!isFinite(r.th)) return r; var sc = VR.get().syncCyl || 1; if (sc === 1) return r;
      var cyl = +$('k_pbCyl').value, order = orderOf(cyl), p = order.indexOf(sc); if (p < 0) return { th: NaN, src: 'sync cylinder #' + sc + ' is not in the firing order', badOrder: true };
      return { th: CKP.mod(r.th - p * 720 / cyl, 720), src: r.src + ' (on cylinder #' + sc + ', ' + p + ' firing' + (p === 1 ? '' : 's') + ' after #1)' };
    };
    function orderOf(cyl) { var t = $('k_pbOrder').value.trim(); return t ? t.split(/[^0-9]+/).filter(Boolean).map(Number) : []; }

    /* ---------- change 38: shared bar / table renderer with gray "No data" bars ---------- */
    function fixBtn(f) { return f ? ' <button type="button" data-pbfix="' + esc(f.act) + '">' + esc(f.label) + '</button>' : ''; }
    window.DTABars = function (barsEl, tabEl, st, o) {
      o = o || {}; var rs = o.reasons || {}, weak = st.weak || [], unit = o.unit || '', mx = Math.max.apply(null, st.perCyl.map(function (p) { return p.pct; }).filter(isFinite).concat([100]));
      function rz(p) { return rs[p.cyl] || (!isFinite(p.value) ? { text: 'No data: no reading for cylinder ' + p.cyl + '. It comes from the crank speed around its TDC.', fix: null } : null); }
      barsEl.innerHTML = (st.unreliable ? '<div class="banner warn">' + esc(st.unreliableText) + '</div>' : '') + st.perCyl.map(function (p) {
        var R = rz(p), w = weak.indexOf(p.cyl) >= 0;
        if (!isFinite(p.value) || !isFinite(p.pct)) return '<div class="br nod" data-cyl="' + p.cyl + '"><b>#' + p.cyl + '</b><div><div class="bt gray" style="width:100%"></div></div><span>no data</span></div><div class="dta-nod">' + esc(R.text) + fixBtn(R.fix) + '</div>';
        return '<div class="br' + (R ? ' nod' : '') + '" data-cyl="' + p.cyl + '"><b>#' + p.cyl + '</b><div><div class="bt' + (R ? ' gray' : w ? ' weak' : '') + '" style="width:' + Math.max(1, p.pct / mx * 100).toFixed(1) + '%"></div></div><span>' + p.pct.toFixed(0) + ' %</span></div>' + (R ? '<div class="dta-nod">' + esc(R.text.replace(/^No data: /, 'Low confidence: ')) + fixBtn(R.fix) + '</div>' : '');
      }).join('');
      if (!tabEl) return;
      var cols = o.cols || [{ h: o.valHead || 'Value', f: function (p) { return fd(p.value, 1); } }];
      tabEl.innerHTML = '<tr><th>Cylinder</th>' + cols.map(function (c) { return '<th' + (c.title ? ' title="' + esc(c.title) + '"' : '') + '>' + c.h + '</th>'; }).join('') + '<th>% ' + (o.pctHead || '') + '</th><th>sd</th><th>Events</th><th>Flag</th></tr>' + st.perCyl.map(function (p) {
        var R = rz(p); if (!isFinite(p.value) || !isFinite(p.pct)) return '<tr><td>#' + p.cyl + '</td><td class="dta-nodc" colspan="' + (cols.length + 4) + '" title="' + esc(R.text) + '">No data' + (R.why ? ' \u2014 ' + esc(R.why) : '') + ' (see the bar above)' + fixBtn(R.fix) + '</td></tr>';
        return '<tr><td>#' + p.cyl + '</td>' + cols.map(function (c) { return '<td>' + c.f(p) + '</td>'; }).join('') + '<td>' + p.pct.toFixed(1) + '</td><td>' + fd(p.sd, 1) + '</td><td>' + p.n + '</td><td>' + (weak.indexOf(p.cyl) >= 0 ? '<span class="flag">weak</span>' : R ? '<span class="hint">' + esc(R.why || 'low confidence') + '</span>' : '') + '</td></tr>';
      }).join('');
    };
    function emptyStats(order) { return { perCyl: order.map(function (c) { return { cyl: c, value: NaN, pct: NaN, n: 0, sd: NaN }; }), weak: [] }; }

    /* ---------- Power Balance render (page 2) ---------- */
    var renderPb0 = K.renderPb;
    K.renderPb = function () {
      var r = K.res; if (!r || r.error) return; K.applyVehicle(false); syncUi();
      var gs = []; (r.cams || []).forEach(function (c, ci) { c.groups.forEach(function (gr, gi) { if (gr.n >= 3) gs.push({ key: ci + ':' + gi, label: (DTA.SHORT[c.role] || c.role) + ' ' + (gr.type === 'fall' ? 'falling' : 'rising') + ' edge @ ' + gr.med.toFixed(1) + '\u00b0' }); }); });
      var keep = $('k_pbCam').value; $('k_pbCam').innerHTML = gs.map(function (x) { return '<option value="' + x.key + '"' + (x.key === keep ? ' selected' : '') + '>' + esc(x.label) + '</option>'; }).join('');
      var cyl = +$('k_pbCyl').value, order = orderOf(cyl), T1 = K.pbTheta1(), md = $('k_pbMode').value, met = $('k_pbMetric').value, sv = $('k_pbSync').value;
      var ctx = { anchorOk: isFinite(T1.th), syncMode: sv, cyl: cyl, order: order, teeth: r.wheel.teeth, window: r.steady, mode: md };
      function nodata(reasons, msg) { K.pb = null; $('k_pbGuard').innerHTML = msg ? banner(msg, 'warn') : ''; window.DTABars($('k_pbBars'), $('k_pbTab'), emptyStats(order.length ? order : Array.from({ length: cyl }, function (_, i) { return i + 1; })), { reasons: reasons, valHead: 'Value' }); K.plots.pb.set({ xMin: 0, xMax: 1, series: [] }); }
      if (!order.length) { var all0 = Array.from({ length: cyl }, function (_, i) { return i + 1; }), rs0 = {}; all0.forEach(function (c) { rs0[c] = { text: 'No data: the firing order is empty. The cylinder numbers come from the firing order, so enter it (cylinder numbers with dashes).', fix: { label: 'Edit firing order', act: 'firing-order' }, why: 'no firing order' }; }); return nodata(rs0, VR.isFord() ? 'Enter the firing order for this Ford engine (it is not in the built-in list).' : ''); }
      if (!isFinite(T1.th)) { var rs1 = DTA.pbReasons(ctx); if (T1.noFs) order.forEach(function (c) { rs1[c] = { text: 'No data: the app doesn\u2019t know where cylinder 1 is yet. It needs a Firing Sync channel, a cam edge, or a TDC angle.', fix: { label: 'Assign a Firing Sync channel', act: 'firing-sync' }, why: 'no cylinder 1 anchor' }; }); return nodata(rs1, 'Cylinder #1 sync: ' + esc(T1.src)); }
      if (order.length !== cyl) return nodata(DTA.pbReasons(ctx), '');
      if (r.steady && r.steady.none) return nodata(DTA.pbReasons(ctx), esc(r.steady.note));
      var pb = PS.genericBalance(r, { cyl: cyl, order: order, theta1: T1.th, mode: md === 'auto' ? undefined : md, window: [r.idleT0, isFinite(r.idleT1) ? r.idleT1 : Infinity] }); K.pb = pb;
      if (pb.error) return nodata({}, esc(pb.error));
      var stS = pb.stats, stA = pb.statsAcc || pb.stats, run = pb.mode === 'running', st = met === 'accel' ? stA : stS;
      ctx.events = pb.events; ctx.stats = st; ctx.model = st.model || pb.model; ctx.rejectedTeeth = st.model && st.model.rejected ? st.model.rejected : []; var reasons = DTA.pbReasons(ctx);
      var gtxt = pb.guard.text ? banner(esc(pb.guard.text), pb.guard.level === 'err' ? 'err' : pb.guard.level === 'warn' ? 'warn' : 'info') : '';
      $('k_pbGuard').innerHTML = gtxt + '<div class="hint">Mode: <b>' + (run ? 'Running \u2014 Power Balance' : 'Cranking \u2014 Relative Compression') + '</b> \u00b7 measure: <b>' + (met === 'accel' ? 'Acceleration' : met === 'compare' ? 'Compare both' : 'Speed') + '</b> \u00b7 median ' + pb.rpm.toFixed(0) + ' RPM \u00b7 #1 sync: ' + esc(T1.src) + ' \u00b7 order ' + order.join('-') + ' \u00b7 ' + pb.events.length + ' TDC events \u00b7 window ' + fd(r.idleT0, 2) + '\u2013' + fd(isFinite(r.idleT1) ? r.idleT1 : r.tEnd, 2) + ' s' + (st.rejected ? ' \u00b7 ' + st.rejected + ' bad teeth cleaned' : '') + '</div>';
      var cols = met === 'compare' ? [{ h: run ? 'Speed gain (RPM)' : 'Speed dip (RPM)', f: function (p) { var q = stS.perCyl.find(function (x) { return x.cyl === p.cyl; }); return fd(q && q.value, 1) + ' <span class="hint">(' + (q && isFinite(q.pct) ? q.pct.toFixed(0) : '\u2013') + ' %)</span>'; } }, { h: 'Acceleration (RPM/s)', title: '1 RPM/s = 0.1047 rad/s\u00b2', f: function (p) { var q = stA.perCyl.find(function (x) { return x.cyl === p.cyl; }); return fd(q && q.value, 0); } }]
        : met === 'accel' ? [{ h: 'Acceleration (RPM/s)', title: (run ? 'Mean positive acceleration TDC \u2192 TDC+90\u00b0' : 'Mean deceleration in the 90\u00b0 before TDC') + ' \u00b7 1 RPM/s = 0.1047 rad/s\u00b2', f: function (p) { return '<span title="' + fd(p.value * Math.PI / 30, 1) + ' rad/s\u00b2">' + fd(p.value, 0) + '</span>'; } }, { h: 'Peak (RPM/s)', f: function (p) { return fd(p.peak, 0); } }]
          : [{ h: run ? 'Speed gain (RPM)' : 'Speed dip (RPM)', f: function (p) { return fd(p.value, 1); } }];
      window.DTABars($('k_pbBars'), $('k_pbTab'), st, { reasons: reasons, cols: cols, pctHead: run ? 'of mean' : 'of strongest' });
      if (met === 'compare') $('k_pbBars').insertAdjacentHTML('beforeend', '<div class="hint">Compare: bars use Acceleration' + (stA.weak.join() !== stS.weak.join() ? '; <b>the two methods disagree</b> on which cylinder is weak \u2014 trust Acceleration on a running engine, and confirm with a cylinder cut-out test' : '; both methods agree') + '.</div>');
      var m = pb.model, xs = [], ys = []; for (var i = 0; i < m.rpm.length; i++) { xs.push(r.t0 + (m.T[i] + m.T[i + 1]) / 2 * r.dt); ys.push(m.rpm[i]); }
      if (st.model && st.model.rpm && st.model.rpm.length === m.rpm.length) { ys = Array.from(st.model.rpm); }
      var t0 = pb.events.length ? pb.events[0].t : xs[0], t1 = pb.events.length ? Math.min(xs[xs.length - 1], t0 + (pb.events[Math.min(pb.events.length - 1, 3 * cyl)].t - t0)) : xs[xs.length - 1];
      K.plots.pb.set({ xMin: xs[0], xMax: xs[xs.length - 1], series: [{ xs: xs, ys: ys, color: '#0b5cad', width: 1.3 }], markers: pb.events.map(function (e, j) { return { x: e.t, label: '#' + e.cyl, color: st.weak.indexOf(e.cyl) >= 0 ? '#d9472b' : '#5d6b78', row: j % 2 }; }), xLabel: 'Time (s) \u00b7 markers = TDC events (Calculated)', yLabel: 'Gap-filled RPM (cleaned)' });
      if (isFinite(t0) && t1 > t0) K.plots.pb.setView(t0 - 0.02 * (t1 - t0), t1);
    };
    void renderPb0;
    function pbFix(act, page) {
      if (act === 'firing-sync') { if (page === 4) { $('p_chCard').scrollIntoView({ block: 'start' }); return; } if (K.roles.indexOf('Firing Sync') >= 0) K.firingDialog(true).then(function (ok) { if (ok) K.renderPb(); }); else K.pickFiringChannel(); }
      else if (act === 'cam-edge') { $('k_pbSync').value = 'cam'; $('k_pbSync').dispatchEvent(new Event('change')); $('k_pbCam').focus(); }
      else if (act === 'manual-tdc') { $('k_pbSync').value = 'manual'; $('k_pbSync').dispatchEvent(new Event('change')); $('k_pbMan').focus(); }
      else if (act === 'firing-order') { $('k_pbOrder').focus(); $('k_pbOrder').select(); }
      else if (act === 'steady') { if (page === 4) return; K.steadyPick(true); }
    }
    $('k_pbCard').addEventListener('click', function (ev) { var b = ev.target.closest('[data-pbfix]'); if (b) pbFix(b.getAttribute('data-pbfix'), 2); });
    window.DTAPbFix = pbFix;

    /* ---------- change 27: steady window note, end time, drag-select ---------- */
    (function () {
      var idle = $('k_idle'), row = idle.parentNode; row.querySelector('label').textContent = 'Steady window start';
      var end = document.createElement('input'); end.type = 'number'; end.id = 'k_idleEnd'; end.step = '0.1'; end.placeholder = 'end (blank = auto)'; end.style.width = '110px';
      row.insertBefore(document.createTextNode(' to '), row.querySelector('.hint')); row.insertBefore(end, row.querySelector('.hint'));
      end.onchange = function () { K.opt.idleEnd = this.value === '' ? NaN : +this.value; rerun(); };
      var h2 = document.querySelector('#k_pRpm').parentNode.querySelector('h2'), b = document.createElement('button'); b.type = 'button'; b.id = 'k_steadyPick'; b.className = 'noprint'; b.textContent = 'Pick steady window'; b.title = 'Drag across the crank speed chart to set the steady window (manual wins over auto)';
      var ab = document.createElement('button'); ab.type = 'button'; ab.id = 'k_steadyAuto'; ab.className = 'noprint'; ab.textContent = 'Auto window'; ab.title = 'Go back to the automatic steady window';
      h2.insertBefore(ab, h2.querySelector('.sp').nextSibling); h2.insertBefore(b, ab);
      b.onclick = function () { K.steadyPick(!K._pick); };
      ab.onclick = function () { K.opt.idle = NaN; K.opt.idleEnd = NaN; $('k_idle').value = ''; end.value = ''; rerun(); };
    })();
    var sv0 = K.plots.rpm.setView.bind(K.plots.rpm);
    K.plots.rpm.setView = function (a, b, prop) {
      if (K._pick && a !== null && a !== undefined && isFinite(a) && isFinite(b) && b > a) { K.steadyPick(false); K.opt.idle = +a.toFixed(3); K.opt.idleEnd = +b.toFixed(3); $('k_idle').value = a.toFixed(2); $('k_idleEnd').value = b.toFixed(2); rerun(); return; }
      return sv0(a, b, prop);
    };
    K.steadyPick = function (on) { K._pick = !!on; var b = $('k_steadyPick'); b.classList.toggle('dta-pickon', K._pick); b.textContent = K._pick ? 'Drag across the chart\u2026 (click to cancel)' : 'Pick steady window'; if (on) $('k_pRpm').scrollIntoView({ block: 'center' }); };
    // K.run (tab2x) passes idleStart only; add the end time
    var an0 = CKP.analyze;
    K.run = (function (run1) { return async function () { var o = K.opt; CKP.analyze = function (cap, roles, opt) { if (opt && !('idleEnd' in opt)) opt.idleEnd = o.idleEnd; return an0(cap, roles, opt); }; try { return await run1(); } finally { CKP.analyze = an0; } }; })(K.run);
    function steadyBanner() {
      var r = K.res; if (!r || r.error || !r.steady) return ''; var s = r.steady;
      if (s.none) return banner('<b>No steady running found.</b> ' + esc(s.note.replace(/^No steady running found\.?\s*/, '')) + ' <button type="button" class="dta-steadyset">Pick steady window</button>', 'warn');
      if (s.source === 'auto') return banner(esc(s.note) + ' <button type="button" class="dta-steadyset">Pick a different window</button>', 'info');
      if (s.source === 'manual') return '<div class="hint dta-steady">Steady window set by you: ' + fd(s.t0, 2) + '\u2013' + fd(s.t1, 2) + ' s' + (s.valid ? '' : ' \u2014 <span class="flag">fewer than 2 full cycles or not running</span>') + '.</div>';
      return '';
    }
    $('k_banners').addEventListener('click', function (ev) { if (ev.target.closest('.dta-steadyset')) K.steadyPick(true); });
    var ra1 = K.renderAll;
    K.renderAll = function () {
      ra1(); var r = K.res; if (!K.cap || !r || r.error) return;
      var old = $('k_banners').querySelector('.dta-stb'); if (old) old.remove(); var h = steadyBanner(); if (h) { var d = document.createElement('div'); d.className = 'dta-stb'; d.innerHTML = h; $('k_banners').appendChild(d); }
      if (r.steady && r.steady.none) $('k_idle').value = ''; else $('k_idle').value = r.idleT0.toFixed(2);
      if (!isFinite(K.opt.idleEnd)) $('k_idleEnd').value = '';
      K.renderRoleStatus(); syncUi();
    };
    window.DTASteadyBanner = steadyBanner;

    /* ---------- Power Stroke Diesel: change 19 title + 20 modes + 38 gray bars ---------- */
    (function () {
      var t = $('p_balTitle'); if (!t) return; var sp = t.querySelector('.sp');
      while (t.firstChild && t.firstChild !== sp) t.removeChild(t.firstChild);
      var tt = document.createElement('span'); tt.id = 'p_balTitleTxt'; tt.className = 'dta-title'; tt.textContent = 'Power Balance'; t.insertBefore(tt, sp);
      var g = $('p_guard'), row = document.createElement('div'); row.className = 'dta-pbrow noprint'; row.innerHTML = '<div class="dta-pbf"><label for="p_pbMetric">Measure</label><div><select id="p_pbMetric"><option value="accel">Acceleration (default)</option><option value="speed">Speed (original)</option><option value="compare">Compare both</option></select></div><div class="hint" id="p_pbMetricHint"></div></div>';
      g.parentNode.insertBefore(row, g);
      $('p_pbMetric').onchange = function () { if (T4.res && !T4.res.error) T4.renderBal(); };
      var pm = document.createElement('div'); pm.className = 'printonly hint'; pm.id = 'p_pbMetricPrint'; g.parentNode.insertBefore(pm, g);
      $('p_bars').parentNode.parentNode.parentNode.addEventListener('click', function (ev) { var b = ev.target.closest('[data-pbfix]'); if (b) pbFix(b.getAttribute('data-pbfix'), 4); });
    })();
    var HINT = { accel: 'Acceleration: how hard the crank speeds up in the 90\u00b0 after each TDC (running) or slows in the 90\u00b0 before it (cranking). Default \u2014 least affected by the other cylinders.', speed: 'Speed: the 2.3.0 method (speed gain after TDC / dip into TDC).', compare: 'Compare both: Acceleration bars, both numbers in the table, and a note when they disagree.' };
    T4.renderBal = function () {
      var r = T4.res, m = r.model, running = r.mode === 'running', met = $('p_pbMetric').value, stS = r.stats, stA = r.statsAcc || r.stats, st = met === 'speed' ? stS : stA;
      $('p_balTitleTxt').textContent = running ? 'Power Balance \u00b7 Running' : 'Relative Compression \u00b7 Cranking';
      $('p_pbMetricHint').textContent = HINT[met]; $('p_pbMetricPrint').textContent = 'Measure: ' + (met === 'accel' ? 'Acceleration (RPM/s)' : met === 'speed' ? 'Speed (original)' : 'Compare both');
      $('p_guard').innerHTML = (r.guard && r.guard.text ? banner(esc(r.guard.text), r.guard.level === 'err' ? 'err' : r.guard.level === 'ok' ? 'info' : '') : '') + '<div class="hint">Median ' + r.rpm.toFixed(0) + ' RPM \u00b7 mode ' + (running ? 'Running \u2014 Power Balance (% of mean)' : 'Cranking \u2014 Relative Compression (% of strongest)') + ' \u00b7 ' + r.tdc.length + ' TDC events' + (st.rejected ? ' \u00b7 ' + st.rejected + ' bad teeth cleaned (' + fd(st.rejectPct, 1) + ' %)' : '') + '</div>';
      var anchorOk = !!(r.tdc && r.tdc.length), ctx = { anchorOk: anchorOk, syncMode: 'cam', cyl: r.engine.cyl, order: st.perCyl.map(function (p) { return p.cyl; }), events: r.tdc, stats: st, model: st.model || m, rejectedTeeth: st.model && st.model.rejected ? st.model.rejected : [], teeth: 60, mode: r.mode };
      var reasons = DTA.pbReasons(ctx); if (!anchorOk) Object.keys(reasons).forEach(function (c) { reasons[c] = { text: 'No data: the app doesn\u2019t know where cylinder 1 is yet. On the Power Stroke page it comes from the CMP crossing \u2014 check that a channel is set to CMP or CMP-O.', fix: { label: 'Check channel roles', act: 'firing-sync' }, why: 'no cylinder 1 anchor' }; });
      var cols = met === 'compare' ? [{ h: running ? 'Speed gain (RPM)' : 'Speed dip (RPM)', f: function (p) { var q = stS.perCyl.find(function (x) { return x.cyl === p.cyl; }); return fd(q && q.value, 1) + ' <span class="hint">(' + (q && isFinite(q.pct) ? q.pct.toFixed(0) : '\u2013') + ' %)</span>'; } }, { h: 'Acceleration (RPM/s)', title: '1 RPM/s = 0.1047 rad/s\u00b2', f: function (p) { return '<span title="' + fd(p.value * Math.PI / 30, 1) + ' rad/s\u00b2">' + fd(p.value, 0) + '</span>'; } }]
        : met === 'accel' ? [{ h: 'Acceleration (RPM/s)', title: (running ? 'Mean positive acceleration TDC \u2192 TDC+90\u00b0' : 'Mean deceleration in the 90\u00b0 before TDC') + ' \u00b7 1 RPM/s = 0.1047 rad/s\u00b2', f: function (p) { return '<span title="' + fd(p.value * Math.PI / 30, 1) + ' rad/s\u00b2">' + fd(p.value, 0) + '</span>'; } }, { h: 'Peak (RPM/s)', f: function (p) { return fd(p.peak, 0); } }]
          : [{ h: running ? 'Speed gain (RPM)' : 'Speed dip (RPM)', f: function (p) { return fd(p.value, 1); } }];
      window.DTABars($('p_bars'), $('p_balTab'), st, { reasons: reasons, cols: cols, pctHead: running ? 'of mean' : 'of strongest' });
      if (met === 'compare') $('p_bars').insertAdjacentHTML('beforeend', '<div class="hint">Compare: bars use Acceleration' + (stA.weak.join() !== stS.weak.join() ? '; <b>the two methods disagree</b> on which cylinder is weak \u2014 trust Acceleration on a running engine and confirm with a cut-out test' : '; both methods agree') + '.</div>');
      var mm = st.model && st.model.rpm ? st.model : m, xs = [], ys = []; for (var i = 0; i < mm.rpm.length; i++) { if (!isFinite(mm.rpm[i])) continue; xs.push(T4.cap.tStart + (mm.T[i] + mm.T[i + 1]) / 2 * r.dt); ys.push(mm.rpm[i]); }
      var ev = r.tdc, cyc = r.engine.cyl;
      T4.plots.rpm.set({ xMin: xs[0], xMax: xs[xs.length - 1], series: [{ xs: xs, ys: ys, color: '#0b5cad', width: 1.3 }], markers: ev.map(function (e, j) { return { x: e.t, label: '#' + e.cyl, color: st.weak.indexOf(e.cyl) >= 0 ? '#d9472b' : e.cyl === 1 ? '#14212e' : '#9aa4ae', row: j % 2 }; }), xLabel: 'Time (s) \u00b7 cleaned gap-filled CKP RPM (same series as the numbers) \u00b7 markers = TDC (Calculated; #1 in black)', yLabel: 'RPM' });
      if (ev.length > 2 * cyc) T4.plots.rpm.setView(ev[0].t - 0.01, ev[Math.min(ev.length - 1, 2 * cyc)].t);
    };
    // change 20: injector / pulse sync defaults to None; warn when the picked channel already has a CKP / CMP role
    var io0 = T4.injOptions;
    T4.injOptions = function () {
      var c = T4.cap; if (c && T4._injCap !== c) { T4._injCap = c; T4.injCh = -1; }
      io0(); var hint = $('p_injHint'), w = $('p_injWarn'); if (!w) { w = document.createElement('div'); w.id = 'p_injWarn'; hint.parentNode.insertBefore(w, hint); }
      var rl = T4.injCh >= 0 ? T4.roles[T4.injCh] || '' : ''; w.innerHTML = /^(CKP|CMP)/.test(rl) ? banner('This channel is the <b>' + esc(rl) + '</b> signal, not an injector. Pick the injector (or pulse) channel, or choose None.', 'warn') : '';
    };
  })();
  /* ======================= DTA 2.4.0 · Cam-to-Crank (28 29 30), Analog → Digital (36), Rotation Overlay & Sync Drift (37) ======================= */
  (function () {
    var LT = function (i) { return String.fromCharCode(65 + i); }, VR = window.DTAVeh, isCam = function (r) { return /CMP/.test(r || ''); };
    var PAL = ['#2a8c3a', '#7a3db8', '#0b5cad', '#d0621b', '#0891b2', '#9a3412', '#64748b', '#be185d'];
    function vvt() { var v = VR.get().vvt || {}; return { on: !!v.on, range: isFinite(v.lo) && isFinite(v.hi) && v.hi > v.lo ? [v.lo, v.hi] : null, lo: v.lo, hi: v.hi }; }
    function freeCamRole() { var used = K.roles.filter(isCam); return DTA.ROLES.filter(function (r) { return isCam(r) && used.indexOf(r) < 0 && !(r === 'Single CMP' && used.length); })[0] || 'Bank 2 Exhaust CMP'; }
    function chanOpts(sel, filter, cur, extra) { sel.innerHTML = (extra || '') + K.cap.channels.map(function (c, i) { return filter(i) ? '<option value="' + i + '"' + (i === cur ? ' selected' : '') + '>' + LT(i) + ' \u00b7 ' + esc(c.name) + (K.roles[i] && K.roles[i] !== 'Unused' ? ' (' + esc(K.roles[i]) + ')' : '') + '</option>' : ''; }).join(''); }

    /* ---------- change 28 / 30 controls on the Cam-to-crank card ---------- */
    var camCard = $('k_camTab').closest('.card'), ctl = document.createElement('div'); ctl.className = 'dta-camctl noprint'; ctl.id = 'k_camCtl';
    ctl.innerHTML = '<label>Cam <select id="k_camPick"></select></label><label>Crank <select id="k_ckPick"></select></label>' +
      '<label>View <select id="k_camView"><option value="drift">Drift over time</option><option value="cycle">Edge angle per cycle</option><option value="rf">Rising vs falling</option></select></label>' +
      '<label class="chk"><input type="checkbox" id="k_vvt"> Engine has VVT (cam phasers)</label><span id="k_vvtRange" class="hide">Phaser range <input id="k_vvtLo" type="number" step="0.5" style="width:62px" placeholder="observed"> to <input id="k_vvtHi" type="number" step="0.5" style="width:62px" placeholder="observed"> crank \u00b0</span>' +
      '<button type="button" class="dta-q" id="k_camHow" title="How cam-to-crank timing works (animation)">?</button>';
    camCard.insertBefore(ctl, camCard.querySelector('.tablewrap'));
    var camH = camCard.querySelector('h2'); if (camH && camH.firstChild.nodeType === 3) camH.firstChild.textContent = 'Cam-to-Crank correlation ';
    $('k_camHow').onclick = function () { if (window.DTAAnim) DTAAnim.open('cam'); };
    $('k_camPick').onchange = function () { var v = this.value; if (v === 'all') { K._camSel = 'all'; K.renderCam(); return; } var i = +v; K._camSel = i; if (!isCam(K.roles[i])) K.setRole(i, freeCamRole()); else K.renderCam(); };
    $('k_ckPick').onchange = function () { var i = +this.value; if (K.roles[i] !== 'CKP') K.setRole(i, 'CKP'); };
    $('k_camView').onchange = function () { K.renderCam(); };
    function vvtUi() { var v = vvt(); $('k_vvt').checked = v.on; $('k_vvtRange').classList.toggle('hide', !v.on); $('k_vvtLo').value = isFinite(v.lo) ? v.lo : ''; $('k_vvtHi').value = isFinite(v.hi) ? v.hi : ''; var s = $('k_vvtSet'); if (s) s.checked = v.on; }
    function setVvt(p) { var cur = VR.get().vvt || {}; VR.set({ vvt: Object.assign({}, cur, p) }); vvtUi(); K.renderCam(); try { K.renderRot(); } catch (e) { console.warn(e); } }
    $('k_vvt').onchange = function () { setVvt({ on: this.checked }); };
    $('k_vvtLo').onchange = $('k_vvtHi').onchange = function () { setVvt({ lo: $('k_vvtLo').value === '' ? NaN : +$('k_vvtLo').value, hi: $('k_vvtHi').value === '' ? NaN : +$('k_vvtHi').value }); };
    // the same VVT toggle in the page settings (change 30)
    (function () { var sc = $('k_setCard'); if (!sc) return; var d = document.createElement('div'); d.className = 'row'; d.innerHTML = '<label class="chk"><input type="checkbox" id="k_vvtSet"> Engine has VVT (cam phasers)</label><span class="hint">saved for this vehicle</span>'; sc.appendChild(d); $('k_vvtSet').onchange = function () { setVvt({ on: this.checked }); }; })();

    K.renderCam = function () {
      var r = K.res, P0 = r.wheel.pitch, kgOn = !!K.kg, v = vvt(), camIdx = K.roles.map(function (x, i) { return isCam(x) ? i : -1; }).filter(function (i) { return i >= 0; });
      vvtUi();
      var sel = K._camSel === undefined || K._camSel === 'all' || camIdx.indexOf(K._camSel) < 0 ? 'all' : K._camSel;
      chanOpts($('k_camPick'), function (i) { return true; }, sel === 'all' ? -1 : sel, camIdx.length > 1 ? '<option value="all"' + (sel === 'all' ? ' selected' : '') + '>All cams</option>' : '');
      if (sel === 'all' && camIdx.length === 1) $('k_camPick').value = String(camIdx[0]);
      chanOpts($('k_ckPick'), function () { return true; }, K.roles.indexOf('CKP'));
      var cams = r.cams.filter(function (c) { return sel === 'all' || c.ch === sel; }), hiddenAll = [], h = '<thead><tr><th>Channel</th><th>Edge</th><th>Seen</th><th>Median \u00b0</th><th>Tooth</th><th>Status</th><th>Min \u00b0</th><th>Max \u00b0</th><th>Early \u00b0</th><th>Steady \u00b0</th><th>Drift \u00b0</th><th>Slope \u00b0/s</th>' + (kgOn ? '<th>KG \u00b0</th><th>\u0394 vs KG</th>' : '') + '</tr></thead><tbody>';
      var sums = [];
      cams.forEach(function (c) {
        var s = DTA.camSummary(c.groups, v, { idleEnd: true }); sums.push({ c: c, s: s }); s.hidden.forEach(function (g) { hiddenAll.push({ c: c, g: g }); });
        s.shown.forEach(function (g) { var m = kgOn ? kgMatch(c.role, g.type, g.med) : null; h += '<tr><td>' + LT(c.ch) + ' \u00b7 ' + esc(c.name) + ' \u00b7 ' + esc(c.role) + '</td><td>' + (g.type === 'fall' ? '\u2193 falling' : '\u2191 rising') + '</td><td>' + g.n + '</td><td><b>' + fd(g.med, 1) + '</b></td><td>' + CKP.toothLabel(g.med, P0) + '</td><td><span class="dta-stat ' + g.status + '">' + esc(g.statusText) + '</span></td><td>' + fd(CKP.mod(g.min, 720), 1) + '</td><td>' + fd(CKP.mod(g.max, 720), 1) + '</td><td>' + fd(CKP.mod(g.early, 720), 1) + '</td><td>' + fd(CKP.mod(g.late, 720), 1) + '</td><td>' + fd(g.drift, 2) + '</td><td>' + fd(g.slope, 3) + '</td>' + (kgOn ? '<td>' + (m ? fd(m.kg, 1) : '\u2013') + '</td><td' + (m && Math.abs(m.d) > 1.5 ? ' class="flag"' : '') + '>' + (m ? (m.d > 0 ? '+' : '') + fd(m.d, 2) : '\u2013') + '</td>' : '') + '</tr>'; });
      });
      $('k_camTab').innerHTML = h + '</tbody>';
      var strayHost = $('k_camStray'); if (!strayHost) { strayHost = document.createElement('div'); strayHost.id = 'k_camStray'; $('k_camTab').parentNode.parentNode.insertBefore(strayHost, $('k_camTab').parentNode.nextSibling); }
      strayHost.innerHTML = hiddenAll.length ? '<details class="dta-rdet"><summary>' + hiddenAll.length + ' stray edge' + (hiddenAll.length > 1 ? 's' : '') + ' hidden (seen fewer than 3 times \u2014 noise or a partial edge)</summary><table>' + hiddenAll.map(function (x) { return '<tr><td>' + esc(x.c.name) + '</td><td>' + (x.g.type === 'fall' ? '\u2193 falling' : '\u2191 rising') + '</td><td>seen ' + x.g.n + '\u00d7</td><td>' + fd(x.g.med, 1) + '\u00b0</td></tr>'; }).join('') + '</table></details>' : '';
      var o = r.camOffset, kvs = '';
      sums.forEach(function (x) { var c = x.c, f = x.s.shown.filter(function (g) { return g.type === 'fall'; }).map(function (g) { return g.med; }).sort(function (a, b) { return a - b; }), sp = f.slice(1).map(function (q, i) { return q - f[i]; }); kvs += kv(esc(c.name) + ' (' + esc(c.role) + ')', f.length + ' falling edge' + (f.length === 1 ? '' : 's') + ' / 720\u00b0' + (sp.length ? ' \u00b7 spacing ' + sp.map(function (q) { return fd(q, 1); }).join(', ') + '\u00b0' : '')); });
      if (o && r.cams.length >= 2 && sel === 'all') kvs += kv(esc(r.cams[0].name) + ' \u2212 ' + esc(r.cams[1].name) + ' (falling)', fd(o.fall.median, 2) + '\u00b0 median (p5 ' + fd(o.fall.p5, 2) + ', p95 ' + fd(o.fall.p95, 2) + ')');
      var all = [].concat.apply([], sums.map(function (x) { return x.s.shown; }));
      if (all.length) {
        var flags = all.filter(function (g) { return g.status === 'moving' || g.status === 'flag'; }), mx = Math.max.apply(null, all.map(function (g) { return g.jitter; }));
        kvs += kv('Cam timing verdict', v.on ? (flags.length ? '<span class="flag">' + esc(flags[0].statusText) + '</span>' : 'VVT moving ' + fd(Math.max.apply(null, all.map(function (g) { return g.spread; })), 1) + '\u00b0, normal' + (v.range ? ' (inside the ' + fd(v.range[1] - v.range[0], 1) + '\u00b0 range)' : ' (observed range)')) : (flags.length ? '<span class="flag">Moving \u00b1' + fd(mx, 1) + '\u00b0 \u2014 VVT is off, so movement over 2\u00b0 points to a mechanical problem (chain / belt stretch, sensor, reluctor)</span>' : 'Steady (jitter \u00b1' + fd(mx, 1) + '\u00b0)'));
      }
      $('k_camKv').innerHTML = kvs || kv('No CMP channel assigned', '<button type="button" onclick="document.getElementById(\'k_srcCard\').scrollIntoView()">Pick a cam channel</button>');
      // drift plot by view mode
      var view = $('k_camView').value, series = [], k = 0, ymn = -1, ymx = 1, xs0 = r.t0, xs1 = r.tEnd, xl = '', yl = '', bands = [];
      sums.forEach(function (x) { x.s.shown.forEach(function (g) {
        if (view !== 'rf' && g.type !== 'fall') return; var md = DTA.median(g.degs), col = PAL[k++ % PAL.length];
        if (view === 'cycle') { var ys = g.degs.map(function (q) { return CKP.mod(q, 720); }); series.push({ xs: ys.map(function (_, i) { return i + 1; }), ys: ys, color: col, width: 1.2, dots: true }); ys.forEach(function (q) { ymn = Math.min(ymn, q); ymx = Math.max(ymx, q); }); }
        else { var ys2 = g.degs.map(function (q) { return q - md; }); series.push({ xs: g.items.map(function (e) { return e.t; }), ys: ys2, color: view === 'rf' ? (g.type === 'fall' ? '#0b5cad' : '#d0621b') : col, width: 1.2, dash: view === 'rf' && g.type === 'rise' ? [4, 3] : undefined }); ys2.forEach(function (q) { ymn = Math.min(ymn, q); ymx = Math.max(ymx, q); }); }
      }); });
      if (view === 'cycle') { xs0 = 0.5; xs1 = Math.max(1.5, Math.max.apply(null, series.map(function (s) { return s.xs.length; }).concat([1])) + 0.5); xl = 'Cycle # (720\u00b0) \u2014 falling cam edge angle'; yl = 'Cam edge (\u00b0 of 720)'; var pad = Math.max(1, (ymx - ymn) * 0.1); ymn -= pad; ymx += pad; }
      else { xl = view === 'rf' ? 'Time (s) \u2014 blue = falling edges, orange dashed = rising edges, each relative to its median' : 'Time (s) \u2014 falling cam edges, each relative to its median'; yl = '\u0394 cam edge (\u00b0)'; ymn = Math.min(-1, ymn - 0.3); ymx = Math.max(1, ymx + 0.3);
        if (v.on && all.length) { var g0 = all.filter(function (g) { return g.type === 'fall'; })[0] || all[0], lo = Math.min.apply(null, g0.degs) - DTA.median(g0.degs), w = v.range ? v.range[1] - v.range[0] : g0.spread; bands.push({ lo: [lo, lo], hi: [lo + w, lo + w], x0: r.t0, dx: r.tEnd - r.t0, color: 'rgba(47,143,255,.13)' }); ymx = Math.max(ymx, lo + w + 0.3); } }
      K.plots.drift.set({ xMin: xs0, xMax: xs1, series: series, bands: bands, yMin: ymn, yMax: ymx, xLabel: xl + (v.on && view !== 'cycle' ? ' \u00b7 blue band = VVT range' : ''), yLabel: yl });
      var hint = camCard.querySelector('.hint'); if (hint) hint.textContent = view === 'cycle' ? 'Each dot = one 720\u00b0 cycle. A flat line = the cam edge lands in the same place every cycle.' : 'Each cam edge relative to its own median, over the capture. ' + (v.on ? 'VVT on: movement inside the blue band is normal phaser action.' : 'VVT off: any movement over ~2\u00b0 is mechanical.');
    };

    /* ---------- change 36: Analog → Digital card ---------- */
    (function () {
      var c = $('k_adCard'), h = c.querySelector('h2'); if (h && h.firstChild.nodeType === 3) h.firstChild.textContent = 'Analog to Digital (VR sensors) ';
      var row = c.querySelector('.row.noprint'); row.id = 'k_adCtl';
      ['k_adDck', 'k_adDcm'].forEach(function (id) { var s = $(id), l = s.previousElementSibling; if (l && l.tagName === 'LABEL') l.remove(); s.classList.add('hide'); s.innerHTML = '<option value="-1">none</option>'; s.value = '-1'; });
      var l1 = $('k_adGap').previousElementSibling; if (l1) l1.textContent = 'Gap (missing teeth) shows as';
      var l2 = $('k_adInv').previousElementSibling; if (l2) l2.textContent = 'Cam output direction';
      $('k_adGap').options[0].text = 'Auto'; $('k_adGap').options[1].text = 'LOW during the gap'; $('k_adGap').options[2].text = 'HIGH during the gap (Vol. 1)';
      $('k_adInv').options[0].text = 'Auto'; $('k_adInv').options[1].text = 'Normal (goes LOW at the cam edge)'; $('k_adInv').options[2].text = 'Inverted (goes HIGH at the cam edge)';
      var pk = document.createElement('span'); pk.innerHTML = '<label>Analog crank</label> <select id="k_adCk"></select> <label>Analog cam</label> <select id="k_adCm"></select>'; row.insertBefore(pk, row.firstChild);
      var q = document.createElement('button'); q.type = 'button'; q.className = 'dta-q'; q.id = 'k_adQ'; q.textContent = '?'; q.title = 'What is a VR sensor?'; row.appendChild(q);
      var msg = document.createElement('div'); msg.id = 'k_adNoVr'; msg.className = 'dta-vrmsg hide'; msg.innerHTML = '<svg width="120" height="44" viewBox="0 0 120 44" aria-hidden="true"><path d="M2 22 C10 2,18 2,26 22 S42 42,50 22" fill="none" stroke="#2a8c3a" stroke-width="2"/><path d="M58 22h6" stroke="#5d6b78" stroke-width="2" marker-end="url(#a)"/><defs><marker id="a" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6z" fill="#5d6b78"/></marker></defs><path d="M72 8h12v28h12V8h12v28h10" fill="none" stroke="#1f4e9c" stroke-width="2"/></svg><div><b>This card only works with VR (analog) sensors.</b> <button type="button" class="dta-q" id="k_adQ2">?</button><div class="hint">The crank and cam channels on this capture are digital already, so there is nothing to convert.</div></div>';
      c.insertBefore(msg, row);
      function pop() { modal('VR (variable reluctance) sensors', '<p>A VR sensor is a magnet and a coil. Each tooth passing makes a small AC wave: the voltage swings positive as the tooth comes in and negative as it leaves. The middle of that swing (the zero crossing) is exactly where the tooth is.</p><p>The engine computer (PCM) turns that wave into a clean square wave \u2014 one edge per tooth. This card does the same thing so you can see what the PCM sees: the green wave is the raw sensor, the blue square is the converted signal.</p><p>Hall-effect and PCM output signals are already square, so they don\u2019t need converting.</p>', [['OK', true, 'dta-pri']]); }
      var modal = window.DTAModal; q.onclick = pop; $('k_adQ2').onclick = pop;
      $('k_adCk').onchange = $('k_adCm').onchange = function () { K.adCache = null; K.renderAd(); };
    })();
    K.renderAd = function () {
      var c = K.cap, r = K.res; if (!c || !r || r.error) return;
      var an = c.channels.map(function (ch, i) { return i; }).filter(function (i) { return K.effType(i) === 'analog'; }), ckR = K.roles.indexOf('CKP'), cmR = K.roles.findIndex(isCam);
      var noVr = !an.length; $('k_adNoVr').classList.toggle('hide', !noVr); ['k_adCtl', 'k_pAd'].forEach(function (id) { $(id).classList.toggle('hide', noVr); }); $('k_adTab').parentNode.classList.toggle('hide', noVr); $('k_adNote').classList.toggle('hide', noVr);
      if (noVr) { $('k_adTab').innerHTML = ''; return; }
      var opt = function (id, def) { var s = $(id), cur = s.value === '' ? def : +s.value; s.innerHTML = '<option value="-1">none</option>' + an.map(function (i) { return '<option value="' + i + '"' + (i === cur ? ' selected' : '') + '>' + LT(i) + ' \u00b7 ' + esc(c.channels[i].name) + '</option>'; }).join(''); if (an.indexOf(cur) < 0) s.value = '-1'; };
      if (K._adFile2 !== c) { K._adFile2 = c; $('k_adCk').value = ''; $('k_adCm').value = ''; }
      opt('k_adCk', an.indexOf(ckR) >= 0 ? ckR : -1); opt('k_adCm', an.indexOf(cmR) >= 0 ? cmR : an.filter(function (i) { return i !== ckR; })[0] === undefined ? -1 : an.filter(function (i) { return i !== ckR; })[0]);
      var aCk = +$('k_adCk').value, aCm = +$('k_adCm').value, inv = $('k_adInv').value;
      if (aCk < 0 && aCm < 0) { $('k_adTab').innerHTML = ''; K.plots.ad.set({ xMin: 0, xMax: 1, series: [] }); $('k_adNote').textContent = 'Pick the analog crank and/or cam channel above.'; return; }
      var ad = K.adCache || (K.adCache = PS.genericAtoD(c, { ckp: aCk, cmp: aCm, digCkp: -1, digCmp: -1, teeth: r.wheel.teeth, missing: r.wheel.missing, ckpOGap: $('k_adGap').value, cmpOInvert: inv === 'auto' ? undefined : inv === 'on' }));
      var notes = [], ck = ad.ck;
      if (aCk >= 0) { if (!ck || ck.error) notes.push('Crank: ' + esc((ck && ck.error) || 'could not convert')); else { var ps = Array.prototype.slice.call(ck.pitchS || []), bad = []; for (var i = 2; i < ps.length - 2; i++) { var loc = [ps[i - 2], ps[i - 1], ps[i + 1], ps[i + 2]].sort(function (a, b) { return a - b; }), m = (loc[1] + loc[2]) / 2; if (ps[i] > 1.6 * m) continue; if (Math.abs(ps[i] - m) > 0.25 * m) bad.push(i); } notes.push('Crank: ' + ck.centers.length + ' teeth converted' + (bad.length ? ' \u2014 <span class="flag">' + bad.length + ' teeth didn\u2019t trigger cleanly</span> (first at ' + fd(c.tStart + ck.centers[bad[0]] * c.dt, 3) + ' s; weak signal, noise or a damaged tooth)' : ' cleanly')); } }
      if (aCm >= 0) notes.push('Cam: ' + (ad.cm && ad.cm.events ? ad.cm.events.length + ' cam edges converted' : 'no cam lobes found'));
      $('k_adTab').innerHTML = '<tr><th>Signal</th><th>Result</th></tr>' + notes.map(function (n) { var p = n.split(': '); return '<tr><td>' + p[0] + '</td><td>' + p.slice(1).join(': ') + '</td></tr>'; }).join('');
      $('k_adNote').textContent = 'Green = raw VR sensor; blue = converted square wave (crank: one edge per tooth at the falling zero crossing; cam: goes LOW at the cam falling zero crossing). Calculated from the capture.';
      var g = -1; if (ck && ck.gaps && ck.gaps.length) { g = ck.gaps[Math.min(1, ck.gaps.length - 1)]; for (var gi = 0; gi < ck.gaps.length; gi++) { if (ck.gaps[gi] >= 6 && c.tStart + ck.centers[ck.gaps[gi]] * c.dt >= r.idleT0) { g = ck.gaps[gi]; break; } } } var s0 = g >= 0 ? Math.max(0, Math.floor(ck.centers[Math.max(0, g - 6)])) : 0, s1 = g >= 0 ? Math.min(c.n - 1, Math.ceil(ck.centers[Math.min(ck.centers.length - 1, g + 6)])) : Math.min(c.n - 1, 20000);
      if (aCk < 0 && ad.cm && ad.cm.events && ad.cm.events.length) { var e0 = ad.cm.events[Math.min(1, ad.cm.events.length - 1)], cs = e0.s !== undefined ? e0.s : e0.cross !== undefined ? e0.cross : e0; if (isFinite(cs)) { s0 = Math.max(0, Math.floor(cs - 0.02 / c.dt)); s1 = Math.min(c.n - 1, Math.ceil(cs + 0.02 / c.dt)); } }
      var sl = function (d, b) { var o = new Float32Array(Math.max(1, s1 - s0)), mn = Infinity, mx = -Infinity, i; for (i = s0; i < s1; i++) { if (d[i] < mn) mn = d[i]; if (d[i] > mx) mx = d[i]; } for (i = s0; i < s1; i++) o[i - s0] = (d[i] - mn) / ((mx - mn) || 1) + b; return o; };
      var series = [], x0 = c.tStart + s0 * c.dt;
      if (aCk >= 0) { series.push({ y: sl(c.channels[aCk].data, 3), x0: x0, dx: c.dt, color: '#2a8c3a', width: 1.1 }); if (ad.ckpO) series.push({ y: sl(ad.ckpO.data, 1.8), x0: x0, dx: c.dt, color: '#1f4e9c', width: 1.2 }); }
      if (aCm >= 0) { series.push({ y: sl(c.channels[aCm].data, 0.6), x0: x0, dx: c.dt, color: '#7a3db8', width: 1.1 }); if (ad.cmpO) series.push({ y: sl(ad.cmpO.data, -0.6), x0: x0, dx: c.dt, color: '#0b5cad', width: 1.2 }); }
      K.plots.ad.set({ xMin: x0, xMax: x0 + (s1 - s0) * c.dt, series: series, xLabel: 'Time (s) \u2014 green raw crank VR \u00b7 blue converted crank \u00b7 purple raw cam VR \u00b7 dark blue converted cam (normalised)', yLabel: '' });
    };
  })();
  /* ======================= DTA 2.4.0 · change 37: Rotation Overlay & Sync Drift (whole capture, pairs, timing-light stack + dot timeline) ======================= */
  (function () {
    var LT = function (i) { return String.fromCharCode(65 + i); }, VR = window.DTAVeh, isCam = function (r) { return /CMP/.test(r || ''); };
    var card = $('k_rotCard'), h2 = card.querySelector('h2'); if (h2 && h2.firstChild.nodeType === 3) h2.firstChild.textContent = 'Rotation Overlay & Sync Drift ';
    var oldRow = card.querySelector('.row.noprint'); oldRow.classList.add('hide');
    var ctl = document.createElement('div'); ctl.id = 'k_rotCtl'; ctl.className = 'noprint';
    ctl.innerHTML = '<div class="dta-camctl"><b style="font-size:14px">Compare:</b><span id="k_rotPairs" style="display:inline-flex;flex-wrap:wrap;gap:6px"></span><button type="button" id="k_rotAdd">+ Add pair</button>' +
      '<label class="chk"><input type="checkbox" id="k_rotSbs"> Side-by-side</label><label class="chk"><input type="checkbox" id="k_rotStray"> Show stray edges</label>' +
      '<span style="flex:1"></span><button type="button" class="dta-q" id="k_rotHow" title="How this works (animation)">?</button><label class="chk"><input type="checkbox" id="k_rotTeach"> Teaching mode</label></div>' +
      '<div class="dta-camctl" style="margin-top:-2px"><label>Crank <select id="k_rotCk"></select></label><label>Cam <select id="k_rotCm"></select></label><span class="hint">Same as the channel roles \u2014 changing these changes the roles.</span></div>';
    card.insertBefore(ctl, oldRow);
    var css = document.createElement('style'); css.textContent = ['.dta-pairb{display:inline-flex;align-items:center;gap:6px;border-radius:16px!important;padding:4px 12px!important}', '.dta-pairb.on{background:#14212e!important;color:#fff!important;border-color:#14212e!important}', '.dta-dot{width:10px;height:10px;border-radius:50%;display:inline-block}', '.dta-rothead{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:4px 0 8px}', '.dta-rothead .dta-stat{font-size:14px;padding:3px 10px}', '.dta-rotq{font-weight:700;font-size:13px;margin:0 0 2px}', '.dta-rotleg{font-size:12px;color:#3b4a58;margin-top:2px}', '.dta-rotleg i{display:inline-block;width:18px;height:3px;vertical-align:middle;margin:0 4px 0 8px}', '#k_rotCard.dta-teach .dta-rotq{font-size:16px}#k_rotCard.dta-teach .dta-rotmean{display:block}', '.dta-rotmean{display:none;background:#fff8e6;border-left:4px solid #f0a020;padding:6px 10px;font-size:13px;margin:6px 0}', '.dta-sbs{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:10px}'].join('\n'); document.head.appendChild(css);
    var host = card.querySelector('.grid2'); host.id = 'k_rotMain';
    var head = document.createElement('div'); head.id = 'k_rotHead'; head.className = 'dta-rothead'; card.insertBefore(head, host);
    var mean = document.createElement('div'); mean.className = 'dta-rotmean'; mean.id = 'k_rotMean'; card.insertBefore(mean, host);
    var qL = document.createElement('div'); qL.className = 'dta-rotq'; qL.textContent = 'Do the crank teeth line up every time the cam comes around?'; $('k_pRot').parentNode.insertBefore(qL, $('k_pRot'));
    var lgL = document.createElement('div'); lgL.className = 'dta-rotleg'; lgL.id = 'k_rotLegL'; $('k_pRot').parentNode.insertBefore(lgL, $('k_pRot').nextSibling);
    var qR = document.createElement('div'); qR.className = 'dta-rotq'; qR.textContent = 'How far off each cycle was'; $('k_pRotTrend').parentNode.insertBefore(qR, $('k_pRotTrend'));
    var lgR = document.createElement('div'); lgR.className = 'dta-rotleg'; lgR.id = 'k_rotLegR'; $('k_pRotTrend').parentNode.insertBefore(lgR, $('k_pRotTrend').nextSibling);
    // the two chart hosts sit in their own wrappers now (question + plot + legend)
    [['k_pRot', qL, lgL], ['k_pRotTrend', qR, lgR]].forEach(function (x) { var p = $(x[0]), w = document.createElement('div'); p.parentNode.insertBefore(w, x[1]); w.appendChild(x[1]); w.appendChild(p); w.appendChild(x[2]); });
    var vrNote = document.createElement('div'); vrNote.className = 'hint hide'; vrNote.id = 'k_rotVr'; vrNote.textContent = 'Note: VR (magnetic) sensor timing can shift slightly at higher RPM \u2014 a small, smooth change during a snap is normal; a jump at idle is not.'; card.appendChild(vrNote);
    var det = document.createElement('details'); det.className = 'dta-rdet'; det.id = 'k_rotDet'; det.innerHTML = '<summary>Details (raw numbers)</summary>'; card.appendChild(det); det.appendChild($('k_rotKv'));
    var sbs = document.createElement('div'); sbs.id = 'k_rotSbsHost'; sbs.className = 'dta-sbs hide'; card.insertBefore(sbs, vrNote);
    K.plots.rot.opt.height = 260; K.plots.rotT.opt.height = 260; K.plots.rotT.opt.onClick = function (x) { var R = K._rotLast; if (!R || !R.rotations.length) return; var b = R.rotations.reduce(function (a, q) { return !a || Math.abs(q.t - x) < Math.abs(a.t - x) ? q : a; }, null); K._rotHi = K._rotHi === b.i ? null : b.i; K.renderRot(); };
    $('k_rotHow').onclick = function () { if (window.DTAAnim) DTAAnim.open('rot'); };
    $('k_rotTeach').onchange = function () { card.classList.toggle('dta-teach', this.checked); K.renderRot(); };
    $('k_rotSbs').onchange = $('k_rotStray').onchange = function () { K.renderRot(); };
    $('k_rotCk').onchange = function () { var i = +this.value; if (K.roles[i] !== 'CKP') K.setRole(i, 'CKP'); };
    $('k_rotCm').onchange = function () { var i = +this.value; if (!isCam(K.roles[i])) { var used = K.roles.filter(isCam); K.setRole(i, used.length ? DTA.ROLES.filter(function (r) { return isCam(r) && r !== 'Single CMP' && used.indexOf(r) < 0; })[0] : 'Single CMP'); } else { var ps = pairs(), p = ps.filter(function (q) { return q.b === i && q.kind === 'crank-cam'; })[0]; if (p) { VR.set({ rotPair: p.a + '-' + p.b }); K.renderRot(); } } };
    $('k_rotAdd').onclick = async function () {
      var cams = K.roles.map(function (r, i) { return isCam(r) ? i : -1; }).filter(function (i) { return i >= 0; }), ck = K.roles.indexOf('CKP'), opts = [];
      cams.forEach(function (b) { if (ck >= 0) opts.push([ck, b]); cams.forEach(function (c) { if (c !== b) opts.push([b, c]); }); });
      var have = pairs().map(function (p) { return p.a + '-' + p.b; }); opts = opts.filter(function (o) { return have.indexOf(o[0] + '-' + o[1]) < 0; });
      if (!opts.length) { await DTAModal('Add pair', '<p>All the pairs these channel roles allow are already shown. Assign another cam role in Channels &amp; roles to compare more.</p>', [['OK', true]]); return; }
      var pick = null; await DTAModal('Add pair', '<p>Pick two signals to compare:</p><div class="row">' + opts.map(function (o, k) { return '<button type="button" data-po="' + k + '">' + esc(nm(o[0])) + ' \u2192 ' + esc(nm(o[1])) + '</button>'; }).join('') + '</div>', [['Cancel', null]], function () { Array.prototype.forEach.call(document.querySelectorAll('[data-po]'), function (b) { b.onclick = function () { pick = opts[+b.getAttribute('data-po')]; $('dtaDlgB').firstChild.click(); }; }); });
      if (!pick) return; var ex = (VR.get().rotPairs || []).concat([{ a: pick[0], b: pick[1] }]).slice(-4); VR.set({ rotPairs: ex, rotPair: pick[0] + '-' + pick[1] }); K.renderRot();
    };
    function nm(i) { var r = K.roles[i]; return r === 'CKP' ? 'Crank' : (DTA.SHORT[r] || r) + (K.roles.filter(isCam).length > 1 || r !== 'Single CMP' ? '' : ''); }
    function pairs() {
      var base = DTA.buildPairs(K.roles), ex = (VR.get().rotPairs || []).filter(function (p) { return p.a < K.roles.length && p.b < K.roles.length && isCam(K.roles[p.b]) && (K.roles[p.a] === 'CKP' || isCam(K.roles[p.a])); });
      ex.forEach(function (p) { if (!base.some(function (q) { return q.a === p.a && q.b === p.b; })) base.push({ a: p.a, b: p.b, label: nm(p.a) + ' \u2192 ' + nm(p.b), kind: K.roles[p.a] === 'CKP' ? 'crank-cam' : 'cam-cam' }); });
      base.forEach(function (p) { p.key = p.a + '-' + p.b; p.label = nm(p.a) + ' \u2192 ' + nm(p.b); }); return base.slice(0, 4);
    }
    function camOf(ch) { return (K.res.cams || []).filter(function (c) { return c.ch === ch; })[0] || null; }
    function realGroup(cam) { return cam ? cam.groups.slice().sort(function (a, b) { return b.n - a.n; })[0] : null; }
    function analyzePair(p) {
      var r = K.res, P = r.wheel.pitch, v = (function () { var q = VR.get().vvt || {}; return { on: !!q.on, range: isFinite(q.lo) && isFinite(q.hi) && q.hi > q.lo ? [q.lo, q.hi] : null }; })(), sp = DTA.speedSeries(r);
      if (p.kind === 'crank-cam') { var cam = camOf(p.b); if (!cam) return { status: 'none', statusText: 'No cam edges found on ' + nm(p.b), rotations: [], p: p }; var R = DTA.rotAnalyze(cam.groups, P, v, sp); R.p = p; R.anchors = R.real ? R.real.items.slice().sort(function (a, b) { return a.t - b.t; }).map(function (e) { return e.a; }) : []; R.src = sig(K.roles.indexOf('CKP') === p.a ? p.a : p.a); return R; }
      var ca = realGroup(camOf(p.a)), cb = realGroup(camOf(p.b)); if (!ca || !cb) return { status: 'none', statusText: 'Both cams need edges for this pair', rotations: [], p: p };
      var A = ca.items.slice().sort(function (a, b) { return a.t - b.t; }), B = cb.items.slice().sort(function (a, b) { return a.t - b.t; }), items = [];
      A.forEach(function (e) { var best = null; B.forEach(function (f) { var d = f.a - e.a; if (d >= -360 && d < 360 && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, f: f }; }); if (best) items.push({ t: e.t, c: best.d, a: e.a }); });
      var R2 = DTA.rotAnalyze([{ type: 'fall', n: items.length, items: items }], P, v, sp); R2.p = p; R2.anchors = items.map(function (e) { return e.a; }); R2.src = sig(p.b); R2.camcam = true; return R2;
    }
    function sig(i) { var a = K.anaCap().channels[i]; return a && a.analogSrc ? a.analogSrc : K.cap.channels[i].data; }
    function drawPair(R, plL, plR, legL, legR, teach) {
      var r = K.res, P = r.wheel.pitch, good = P / 2, hi = K._rotHi, series = [], N = R.rotations.length, moved = R.rotations.filter(function (q) { return q.moved; });
      var span = R.camcam ? Math.max(6 * P, Math.ceil((R.swing || 0) + 4 * P)) : 4 * P, ctr = R.camcam && R.real ? DTA.median(R.rotations.map(function (q) { return q.deg; })) : 0;
      if (R.src && R.anchors && R.anchors.length && r.fill) {
        var anc = R.camcam ? R.anchors.map(function (a) { return a + ctr; }) : R.anchors, sl = PS.sliceByAngle(R.src, r.fill.ang, r.fill.edges, anc, -span, span, P / 40, 0), avg = null, cnt = null;
        sl.slices.forEach(function (y, k) { var q = R.rotations[k], isM = q && q.moved, isH = q && hi === q.i; series.push({ y: y, x0: sl.x0, dx: sl.dx, color: isH ? '#f97316' : isM ? 'rgba(217,71,43,.75)' : 'rgba(31,78,156,.18)', width: isH ? 2.4 : isM ? 1.3 : 1 }); if (!avg) { avg = new Float32Array(y.length); cnt = new Float32Array(y.length); } for (var j = 0; j < y.length; j++) if (isFinite(y[j])) { avg[j] += y[j]; cnt[j]++; } });
        if (avg) { for (var j = 0; j < avg.length; j++) avg[j] = cnt[j] ? avg[j] / cnt[j] : NaN; series.push({ y: avg, x0: sl.x0, dx: sl.dx, color: '#14212e', width: 2.4 }); }
      }
      plL.set({ xMin: -span, xMax: span, series: series, regions: [{ x0: -good, x1: good, color: 'rgba(15,123,63,.13)', label: teach ? 'good zone (\u00b1\u00bd tooth)' : '' }], markers: [{ x: 0, color: '#7a3db8', dash: [5, 4], label: R.camcam ? nm(R.p.a) + ' edge (+' + ctr.toFixed(0) + '\u00b0)' : 'cam edge', row: 0 }], xLabel: 'Crank position before / after the cam edge (degrees)', yLabel: R.camcam ? 'Second cam signal' : 'Crank sensor teeth (on/off)' });
      legL.innerHTML = '<i style="background:rgba(31,78,156,.35)"></i>each rotation (' + N + ')<i style="background:#14212e"></i>average<i style="background:rgba(15,123,63,.35);height:8px"></i>good zone \u00b1\u00bd tooth (\u00b1' + good.toFixed(1) + '\u00b0)<i style="background:#7a3db8"></i>cam edge' + (moved.length ? '<i style="background:#d9472b"></i><b style="color:#b42318">moved: ' + moved.slice(0, 8).map(function (q) { return '#' + q.i; }).join(', ') + (moved.length > 8 ? ' +' + (moved.length - 8) : '') + '</b>' : '') + (hi ? '<i style="background:#f97316"></i>rotation #' + hi + ' (clicked)' : '');
      var rg = R.rotations, pts = rg.map(function (q) { return { x: q.t, y: q.dev, color: q.i === hi ? '#f97316' : q.moved ? '#d9472b' : '#0f7b3f', r: q.i === hi ? 6 : 4 }; });
      var big = rg.filter(function (q) { return q.moved; }).sort(function (a, b) { return Math.abs(b.dev) - Math.abs(a.dev); }).slice(0, 3); big.forEach(function (q) { pts.push({ x: q.t, y: q.dev, color: 'rgba(0,0,0,0)', r: 1, label: '#' + q.i + ' ' + (q.dev > 0 ? '+' : '') + q.dev.toFixed(1) + '\u00b0' }); });
      var vv = VR.get().vvt || {}, wid = vv.on && isFinite(vv.lo) && isFinite(vv.hi) && vv.hi > vv.lo ? vv.hi - vv.lo : 0, hl = [{ y: 0, color: '#5d6b78', label: vv.on ? 'park' : 'typical' }, { y: -good, color: '#0f7b3f' }, { y: (vv.on ? wid : 0) + good, color: '#0f7b3f' }];
      var COL = { cranking: 'rgba(240,160,32,.12)', idle: 'rgba(47,143,255,.06)', snap: 'rgba(217,71,43,.10)', rev: 'rgba(122,61,184,.08)', stopped: 'rgba(100,116,139,.12)' };
      var segs0 = DTA.condSegments(DTA.speedSeries(r)), segs = []; segs0.forEach(function (s) { var l = segs[segs.length - 1]; if (l && l.cond === s.cond) l.t1 = s.t1; else segs.push({ t0: s.t0, t1: s.t1, cond: s.cond }); }); var regs = segs.map(function (s) { return { x0: s.t0, x1: s.t1, color: COL[s.cond] || 'rgba(0,0,0,0)', label: s.cond }; });
      var dv = rg.map(function (q) { return q.dev; }), ymn = Math.min.apply(null, dv.concat([-good * 1.6])), ymx = Math.max.apply(null, dv.concat([(vv.on ? wid : 0) + good * 1.6]));
      plR.set({ xMin: r.t0, xMax: r.tEnd, series: [], points: pts, hlines: hl, regions: regs, yMin: ymn - 0.5, yMax: ymx + 0.5, xLabel: 'Time (s) \u2014 one dot per cam rotation \u00b7 shading = engine condition (cranking / idle / snap / rev)', yLabel: 'How far off (crank \u00b0)' });
      legR.innerHTML = '<span class="dta-dot" style="background:#0f7b3f"></span> in the good zone <span class="dta-dot" style="background:#d9472b;margin-left:8px"></span> moved \u00b7 green lines = \u00b1\u00bd tooth' + (vv.on ? ' (+ VVT range ' + wid.toFixed(0) + '\u00b0)' : '') + ' \u00b7 click a dot to highlight that rotation on the left';
    }
    var plots2 = [];
    K.renderRot = function () {
      var r = K.res; if (!r || r.error) return; var P = r.wheel.pitch;
      var ck = K.roles.indexOf('CKP'), cams = K.roles.map(function (x, i) { return isCam(x) ? i : -1; }).filter(function (i) { return i >= 0; });
      $('k_rotCk').innerHTML = K.cap.channels.map(function (c, i) { return '<option value="' + i + '"' + (i === ck ? ' selected' : '') + '>' + LT(i) + ' \u00b7 ' + esc(c.name) + '</option>'; }).join('');
      var ps = pairs(), want = VR.get().rotPair, act = ps.filter(function (p) { return p.key === (K._rotPair || want); })[0] || ps[0];
      $('k_rotCm').innerHTML = K.cap.channels.map(function (c, i) { return '<option value="' + i + '"' + (act && act.kind === 'crank-cam' && i === act.b ? ' selected' : '') + '>' + LT(i) + ' \u00b7 ' + esc(c.name) + (isCam(K.roles[i]) ? ' (' + esc(K.roles[i]) + ')' : '') + '</option>'; }).join('');
      if (!act) { $('k_rotPairs').innerHTML = '<span class="hint">Assign a crank and a cam channel to compare.</span>'; $('k_rotHead').innerHTML = '<span class="dta-stat none">No pair to compare</span>'; K.plots.rot.set({ xMin: 0, xMax: 1, series: [] }); K.plots.rotT.set({ xMin: 0, xMax: 1, series: [] }); $('k_rotKv').innerHTML = ''; return; }
      var res = ps.map(analyzePair), A = res[ps.indexOf(act)]; K._rotLast = A; K.rotRes = res;
      $('k_rotPairs').innerHTML = ps.map(function (p, k) { var q = res[k], col = q.status === 'locked' || q.status === 'vvt' ? '#0f7b3f' : q.status === 'drift' ? '#d9472b' : '#9aa4ae'; return '<button type="button" class="dta-pairb' + (p === act ? ' on' : '') + '" data-pair="' + p.key + '" title="' + esc(q.statusText || '') + '"><span class="dta-dot" style="background:' + col + '"></span>' + esc(p.label) + '</button>'; }).join('');
      Array.prototype.forEach.call($('k_rotPairs').querySelectorAll('[data-pair]'), function (b) { b.onclick = function () { K._rotPair = b.getAttribute('data-pair'); K._rotHi = null; VR.set({ rotPair: K._rotPair }); K.renderRot(); }; });
      var teach = $('k_rotTeach').checked;
      $('k_rotHead').innerHTML = '<span class="dta-stat ' + A.status + '">' + esc(A.statusText || '') + '</span>' + (A.n >= 3 ? '<span>Swing <b>' + fd(A.swing, 1) + '\u00b0</b> (' + fd(A.swingTeeth, 2) + ' tooth) over ' + A.n + ' rotations \u00b7 whole capture, every cam edge</span>' : '') + (A.strayText && !$('k_rotStray').checked ? '<span class="hint">' + esc(A.strayText) + '</span>' : '');
      $('k_rotMean').textContent = A.status === 'locked' ? 'Meaning: the cam and crank stay in step \u2014 the wheel and timing are mechanically solid.' : A.status === 'drift' ? 'Meaning: the cam edge landed in a different crank position on some turns \u2014 look for a loose / shifting reluctor wheel, a stretched chain or belt, or a sensor problem (VVT off, so it shouldn\u2019t move).' : A.status === 'vvt' ? 'Meaning: the cam is moving, but within the VVT range \u2014 that is the phaser doing its job.' : 'Meaning: not enough cam rotations in this capture to judge \u2014 capture at least 3.';
      drawPair(A, K.plots.rot, K.plots.rotT, $('k_rotLegL'), $('k_rotLegR'), teach);
      // side-by-side (off by default)
      var sb = $('k_rotSbsHost'), on = $('k_rotSbs').checked && ps.length > 1; sb.classList.toggle('hide', !on); sb.innerHTML = ''; plots2 = [];
      if (on) ps.forEach(function (p, k) { if (p === act) return; var w = document.createElement('div'); w.innerHTML = '<div class="dta-rothead"><b>' + esc(p.label) + '</b> <span class="dta-stat ' + res[k].status + '">' + esc(res[k].statusText || '') + '</span></div><div class="plot"></div><div class="dta-rotleg"></div><div class="plot"></div><div class="dta-rotleg"></div>'; sb.appendChild(w); var d = w.querySelectorAll('.plot'), lg = w.querySelectorAll('.dta-rotleg'), a = new Plot(d[0], { height: 200 }), b = new Plot(d[1], { height: 160 }); plots2.push(a, b); drawPair(res[k], a, b, lg[0], lg[1], teach); });
      // details: raw stats
      var cm = act.kind === 'crank-cam' ? camOf(act.b) : null, strays = A.strays || [];
      $('k_rotKv').innerHTML = kv('Pair', esc(act.label)) + kv('Rotations used', A.n || 0) + kv('Swing (max \u2212 min)', fd(A.swing, 2) + '\u00b0 (' + fd(A.swingTeeth, 3) + ' tooth)') + kv('Largest miss', fd(A.maxDev, 2) + '\u00b0') + kv('Typical wobble (median |\u0394|)', fd(A.wobble, 3) + '\u00b0') + kv('Good zone', '\u00b1' + fd(P / 2, 2) + '\u00b0 (\u00bd tooth of ' + fd(P, 1) + '\u00b0)') +
        kv('Reference', (VR.get().vvt || {}).on && (VR.get().vvt || {}).hi > (VR.get().vvt || {}).lo ? 'park (most retarded edge)' : 'typical (median) edge position') + (A.real ? kv('Cam edge used', (A.real.type === 'fall' ? 'falling' : 'rising') + (isFinite(A.real.med) ? ' @ ' + fd(A.real.med, 1) + '\u00b0' : '') + ', seen ' + A.real.n + '\u00d7 (the most-seen edge)') : '') + kv('Stray edges', strays.length ? strays.map(function (g) { return (g.type === 'fall' ? '\u2193' : '\u2191') + ' ' + fd(g.med, 1) + '\u00b0 (' + g.n + '\u00d7)'; }).join(', ') : 'none') +
        ($('k_rotStray').checked && strays.length ? kv('Stray edges shown', 'listed above (seen fewer than 3 times, never used for the verdict)') : '') +
        '<div class="tablewrap" style="grid-column:1/-1;margin-top:6px"><table><tr><th>#</th><th>Time (s)</th><th>Edge \u00b0</th><th>\u0394 \u00b0</th><th>Condition</th><th>In zone</th></tr>' + (A.rotations || []).map(function (q) { return '<tr' + (q.moved ? ' style="color:#b42318"' : '') + '><td>' + q.i + '</td><td>' + fd(q.t, 3) + '</td><td>' + fd(q.deg, 2) + '</td><td>' + (q.dev > 0 ? '+' : '') + fd(q.dev, 2) + '</td><td>' + esc(q.cond || '') + '</td><td>' + (q.inRange ? '\u2713' : '\u2717') + '</td></tr>'; }).join('') + '</table></div>';
      var an = [act.a, act.b].some(function (i) { return K.effType(i) === 'analog'; }); $('k_rotVr').classList.toggle('hide', !an);
      void cm;
    };
  })();

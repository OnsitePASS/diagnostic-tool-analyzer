  /* ======================= DTA 2.4.0 · Phase A: banner, Settings, Export / Import, Close, Raw toggle, KG entry, memory monitor ======================= */
  (function () {
    var DESKTOP = !!window.scopeDesktop;
    var PN = window.PAGE_NAMES, hdr = document.querySelector('header');
    /* ---- change 39: ONE config constant for the desktop download links. Stable URLs on the web host (never Drive file ids);
       the host 302-redirects them to the current release (see _redirects). Used by Settings and by the memory-monitor prompt. ---- */
    var DTA_DOWNLOADS = window.DTA_DOWNLOADS = window.DTA_DOWNLOADS || {
      mac: 'https://onsitepass-tools.netlify.app/scope/download/mac', win: 'https://onsitepass-tools.netlify.app/scope/download/windows',
      macLabel: 'Mac \u2014 Diagnostic Tool Analyzer (Apple silicon)', winLabel: 'Windows \u2014 Diagnostic Tool Analyzer (portable)'
    };
    var ICO = {
      gear: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.5 7.5 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.5 7.5 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.5 7.5 0 0 0 1.7 1l.3 2.6h4l.4-2.6a7.5 7.5 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>',
      down: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg>',
      up: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M12 16V5m-5 5 5-5 5 5M5 20h14"/></svg>',
      x: '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/></svg>',
      kg: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M3 15h4l2-6 3 10 3-8 2 4h4"/></svg>'
    };
    var css = document.createElement('style'); css.id = 'dtaShellCss';
    css.textContent = [
      'header{display:block;position:sticky;top:0;z-index:60;padding:6px 14px 6px;box-shadow:0 2px 6px rgba(0,0,0,.18)}',
      'header .dta-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
      'header .dta-row+.dta-row{margin-top:6px}',
      'header h1{font-size:17px;margin:0 10px 0 0;white-space:nowrap}',
      'header h1 .dta-short{display:inline-block;margin-left:6px;font-size:11px;font-weight:700;letter-spacing:.06em;background:#2f8fff;color:#fff;border-radius:4px;padding:1px 5px;vertical-align:2px}',
      'header .dta-tb .sp{flex:1}',
      'header .dta-ico{display:inline-flex;align-items:center;gap:6px}',
      'header .dta-ico svg{flex:none}',
      'header #dtaClose{background:#8a1f17;border-color:#b42318;font-weight:600}',
      'header #dtaClose:hover{background:#a3271d}',
      'header #dtaKg{background:#2d4760}',
      /* capture chips + VIN in the banner (change 6) */
      'header .dta-row3{align-items:flex-start;gap:10px}',
      'header #capBar{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;flex:1;min-width:0;background:transparent;border:0;padding:0;margin:0;color:#dfe7ee}',
      'header #capBar .cb-row{margin:0;padding:0;border:0;background:transparent}',
      'header #capBar .cb-row:first-child{flex:1 1 420px;min-width:0}',
      'header #capBar .cb-chips{max-height:58px;overflow:auto;flex-wrap:wrap}',
      'header #capBar .cb-title{color:#a9b8c6}',
      'header #capBar #cbAdd{display:none!important}',
      'header #capBar .cb-vinrow{flex:0 1 auto}',
      'header #capBar .cb-veh{flex:1 1 100%;font-size:12px}',
      'header #capBar .cb-veh input{padding:2px 5px}',
      'header #capBar .cb-vl,header #capBar label{color:#a9b8c6}',
      'header #capBar input{background:#fff;color:#17202a}',
      'header #capBar #cbVinDec{background:#e8eef4;color:#17202a;border:1px solid #9fb0c0}header #capBar #cbVinDec:disabled{opacity:.6}',
      'header #capBar .hint,header #capBar .cb-vsrc,header #capBar .cb-vs{color:#a9b8c6}',
      /* memory meter (web only) */
      '#dtaMem{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#cfd9e2;background:#22374b;border:1px solid #3b536a;border-radius:6px;padding:3px 8px;cursor:default}',
      '#dtaMem .bar{width:70px;height:7px;border-radius:4px;background:#3b536a;overflow:hidden}',
      '#dtaMem .bar i{display:block;height:100%;width:0;background:#2fbf71;transition:width .4s}',
      '#dtaMem.near .bar i{background:#f0a020}#dtaMem.over .bar i{background:#e5484d}#dtaMem.over{border-color:#e5484d;color:#fff}',
      '#dtaMemPrompt,#dtaLag{position:fixed;right:16px;z-index:80;max-width:440px;background:#fff;color:#17202a;border:1px solid #d6dde4;border-left:5px solid #e5484d;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.25);padding:12px 14px;font-size:14px}',
      '#dtaLag{border-left-color:#f0a020}',
      '#dtaMemPrompt h3,#dtaLag h3{margin:0 0 6px;font-size:15px}',
      '#dtaMemPrompt .row,#dtaLag .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}',
      '#dtaMemPrompt .dl,#dtaLag .dl{display:flex;flex-direction:column;gap:4px;margin-top:8px}',
      '#dtaMemPrompt a,#dtaLag a{color:#0b5cad}',
      'button.dta-pri{background:#2f8fff;color:#fff;border-color:#2f8fff}',
      /* settings dialog */
      '#dtaSet{position:fixed;inset:0;z-index:90;background:rgba(10,18,26,.45);display:flex;justify-content:flex-end}',
      '#dtaSet.hide{display:none}',
      '#dtaSet .pnl{width:min(760px,96vw);height:100%;background:#f3f5f7;display:grid;grid-template-columns:190px 1fr;box-shadow:-6px 0 24px rgba(0,0,0,.25)}',
      '#dtaSet nav{background:#14212e;color:#fff;padding:12px 8px;display:flex;flex-direction:column;gap:4px}',
      '#dtaSet nav h3{font-size:14px;margin:4px 6px 10px;display:flex;gap:6px;align-items:center}',
      '#dtaSet nav button{background:transparent;color:#cfd9e2;border:0;text-align:left;padding:7px 10px;border-radius:6px}',
      '#dtaSet nav button.on{background:#2f8fff;color:#fff}',
      '#dtaSet .body{overflow:auto;padding:14px 16px}',
      '#dtaSet .body h2{font-size:16px;margin:0 0 10px;display:flex;align-items:center;gap:8px}',
      '#dtaSet .body details.dsk-adv{display:block!important;margin:0}',
      '#dtaSet .body details.dsk-adv>summary{display:none}',
      '#dtaSet .sec{background:#fff;border:1px solid #d6dde4;border-radius:10px;padding:10px 12px;margin-bottom:12px}',
      '#dtaSet .sec h3{font-size:13px;margin:0 0 6px;text-transform:uppercase;letter-spacing:.04em;color:#5d6b78}',
      /* raw toggle (change 9) */
      'header button.rs-tg.on{background:#f0a020!important;border-color:#f0a020!important;color:#14212e!important;font-weight:700}',
      /* close confirm */
      '#dtaAsk{position:fixed;inset:0;z-index:95;background:rgba(10,18,26,.45);display:flex;align-items:center;justify-content:center}',
      '#dtaAsk.hide{display:none}#dtaAsk .box{background:#fff;border-radius:10px;padding:16px 18px;max-width:460px;box-shadow:0 10px 30px rgba(0,0,0,.3)}#dtaAsk .row{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}',
      'main .card,main details{scroll-margin-top:var(--dta-hh,150px)}',
      '@media print{header{display:none!important}#dtaMemPrompt,#dtaLag,#dtaSet{display:none!important}}'
    ].join('\n');
    document.head.appendChild(css);

    /* ---- change 4 + 5: product name, no subtitle ---- */
    var h1 = hdr.querySelector('h1'); h1.innerHTML = 'Diagnostic Tool Analyzer<span class="dta-short" title="Diagnostic Tool Analyzer">DTA</span>';
    /* ---- change 3: no resolution dropdown / badge ---- */
    ['largeMode', 'ramBadge'].forEach(function (id) { var el = $(id); if (el) { var g = el.closest('.hgrp'); if (g && g.querySelectorAll('select,button,input').length <= 1) g.remove(); else el.remove(); } });
    /* ---- banner rows ---- */
    var bExp = $('pkgExport'), bImp = $('pkgLoad'), pIn = $('pkgIn');
    var nav = $('tabs'), row1 = document.createElement('div'), row2 = document.createElement('div'), row3 = document.createElement('div');
    row1.className = 'dta-row dta-row1'; row2.className = 'dta-row dta-tb'; row2.id = 'dtaToolbar'; row3.className = 'dta-row dta-row3';
    row1.appendChild(h1); row1.appendChild(nav); var sp1 = document.createElement('span'); sp1.className = 'sp'; sp1.style.flex = '1'; row1.appendChild(sp1);
    var acts = [].slice.call(hdr.querySelectorAll(':scope > span.hgrp[id$="Actions"]'));
    acts.forEach(function (a) { row2.appendChild(a); });
    var sp2 = document.createElement('span'); sp2.className = 'sp'; row2.appendChild(sp2);
    var right = document.createElement('span'); right.className = 'hgrp noprint'; right.id = 'dtaRight'; row2.appendChild(right);
    var cc = $('ccBar'); if (cc) row2.appendChild(cc);
    [].slice.call(hdr.children).forEach(function (el) { if (el !== row1 && el !== row2 && el !== row3) { if (el.id === 'pkgBar' || el.classList.contains('sp')) el.remove(); else row2.insertBefore(el, sp2); } });
    hdr.appendChild(row1); hdr.appendChild(row2); hdr.appendChild(row3);
    var cb = $('capBar'); if (cb) row3.appendChild(cb);
    function btn(id, html, title, cls) { var b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = 'dta-ico' + (cls ? ' ' + cls : ''); b.innerHTML = html; b.title = title; return b; }
    var bKg = btn('dtaKg', ICO.kg + '<span>Upload Known Good Waveform</span>', 'Load a known-good reference for this page and compare it with the working vehicle');
    var bSet = btn('dtaSettings', ICO.gear + '<span>Settings</span>', 'All settings for every page: this page\u2019s analysis options, presets, units');
    if (bExp) { bExp.className = 'dta-ico'; bExp.innerHTML = ICO.down + '<span>Export</span>'; }
    if (bImp) { bImp.className = 'dta-ico'; bImp.innerHTML = ICO.up + '<span>Import</span>'; }
    var bClose = btn('dtaClose', ICO.x + '<span>Close</span>', 'Close every capture on this page and clear this page\u2019s analysis (back to the empty page)');
    // 2.5.1: Export / Import moved from the banner into Settings (section built below); ids kept so the desktop menu and tests still find them
    [bKg, bSet, bClose].forEach(function (b) { if (b) right.appendChild(b); });
    // old per-page entry points that the shared buttons replace
    ['kgw_open', 'f_btnRef', 'f_btnClose', 'c_btnClose'].forEach(function (id) { var el = $(id); if (el) { el.classList.add('hide'); el.setAttribute('data-dta-moved', '1'); } });
    var kgRow = $('k_btnKg') && $('k_btnKg').closest('.row'); if (kgRow) kgRow.classList.add('hide'); if ($('k_kgInfo')) $('k_kgInfo').classList.add('hide');
    function hh() { document.documentElement.style.setProperty('--dta-hh', (hdr.offsetHeight + 10) + 'px'); }
    window.addEventListener('resize', hh); setTimeout(hh, 50); new MutationObserver(hh).observe(hdr, { childList: true, subtree: true });

    /* ---- changes 2 / 8 / 22: one Settings button → every page's settings in one place ---- */
    var ADV = { 1: 'adv1', 2: 'adv2', 3: 'adv3', 4: 'adv4', 5: 'adv5', 6: 'c_advCard', 7: 'adv7', 8: 'ig_adv', 9: 'e_adv' };
    var dlg = document.createElement('div'); dlg.id = 'dtaSet'; dlg.className = 'hide noprint'; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-label', 'Settings');
    dlg.innerHTML = '<div class="pnl"><nav><h3>' + ICO.gear + ' Settings</h3>' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (p) { return '<button type="button" data-sp="' + p + '">' + esc(PN[p]) + '</button>'; }).join('') + '<button type="button" data-sp="app">App &amp; units</button><span style="flex:1"></span><button type="button" id="dtaSetClose" style="background:#22374b;color:#fff;text-align:center">Done</button></nav><div class="body" id="dtaSetBody"></div></div>';
    document.body.appendChild(dlg);
    // change 39: "Download Desktop App" section, shown under every page's settings
    var dls = document.createElement('div'); dls.id = 'dtaSetDl'; dls.className = 'sec';
    dls.innerHTML = '<h3>Download Desktop App</h3><div>The desktop app has more processing power for very large captures and works offline. Current version: <b id="dtaSetVer">' + esc(window.APP_VERSION || '') + '</b>' + (DESKTOP ? ' (you are using the desktop app)' : '') + '.</div><div class="dl" style="display:flex;flex-direction:column;gap:4px;margin-top:6px"><a id="dtaSetDlMac" href="' + esc(DTA_DOWNLOADS.mac) + '" target="_blank" rel="noopener noreferrer">\u2B07 ' + esc(DTA_DOWNLOADS.macLabel) + ' ' + esc(window.APP_VERSION || '') + '</a><a id="dtaSetDlWin" href="' + esc(DTA_DOWNLOADS.win) + '" target="_blank" rel="noopener noreferrer">\u2B07 ' + esc(DTA_DOWNLOADS.winLabel) + ' ' + esc(window.APP_VERSION || '') + '</a></div>';
    // 2.5.1: Export / Import package, shown under every page's settings (one package covers every page)
    var pks = document.createElement('div'); pks.id = 'dtaSetPkg'; pks.className = 'sec';
    pks.innerHTML = '<h3>Export / Import package</h3><div class="row" id="dtaSetPkgBtns"></div>' +
      '<div class="hint" id="dtaSetPkgHelp" style="margin-top:6px;line-height:1.45"><b>Export</b> saves <b>one .scopepkg file</b> (a zip) with everything on <b>every page</b>: the original capture / recording files you loaded (unchanged), VINs and vehicle details, capture labels, channel roles, math channels, page settings and setup, known-good references, collapsed cards and the page you are on. ' +
      (DESKTOP ? 'The desktop app asks where to save it.' : 'The browser saves it to your Downloads folder as <span class="mono">DTA-Package_&lt;VIN&gt;_&lt;date&gt;.scopepkg</span>.') +
      '<br><b>Import</b> opens a .scopepkg made by Export (no other file type) and replaces what is loaded now; it asks first if something is open. Use it to pick up a job later or send the whole job to another computer. Nothing is uploaded anywhere.</div>';
    if (bExp) { bExp.className = ''; bExp.innerHTML = ICO.down + ' Export package\u2026'; pks.querySelector('#dtaSetPkgBtns').appendChild(bExp); }
    if (bImp) { bImp.className = ''; bImp.innerHTML = ICO.up + ' Import package\u2026'; pks.querySelector('#dtaSetPkgBtns').appendChild(bImp); }
    if (pIn) { pIn.style.display = 'none'; pks.appendChild(pIn); } // keep the Import file input alive (pkgBar is removed)
    $('dtaSetBody').appendChild(pks);
    $('dtaSetBody').appendChild(dls);
    var store = document.createElement('div'); store.id = 'dtaSetStore'; store.className = 'hide'; document.body.appendChild(store);
    Object.keys(ADV).forEach(function (p) {
      var el = $(ADV[p]); if (!el) return; var w = document.createElement('div'); w.id = 'dtaSetPage' + p; w.className = 'dta-setpage';
      w.innerHTML = '<h2>' + ICO.gear + ' ' + esc(PN[p]) + ' settings</h2>'; el.open = true; el.classList.remove('card'); w.appendChild(el); store.appendChild(w);
    });
    var app = document.createElement('div'); app.id = 'dtaSetPageapp'; app.className = 'dta-setpage';
    app.innerHTML = '<h2>' + ICO.gear + ' App &amp; units</h2>' +
      '<div class="sec"><h3>Resolution</h3><div>Every capture is always analyzed at <b>full resolution</b>. There is no decimation option.</div></div>' +
      '<div class="sec"><h3>Units</h3><div class="row"><label>In-Cylinder Pressure</label><select id="dtaUnitP"></select><label>Ford IDS</label><select id="dtaUnitF"><option value="metric">Metric</option><option value="us">US (°F, psi, mph, lb/min)</option></select></div><div class="hint">Same as the unit switches on those pages.</div></div>' +
      '<div class="sec"><h3>Presets</h3><div class="row adv-preset"><button type="button" data-preset="save">Save Preset…</button><button type="button" data-preset="load">Load Preset…</button></div><div class="hint">Saves / loads every setting on every page as a small .json file.</div></div>' +
      '<div class="sec"><h3>About</h3><div><b>Diagnostic Tool Analyzer</b> (DTA) ' + esc(window.APP_VERSION || '') + ' · ' + (DESKTOP ? 'desktop app' : 'web version') + '. Everything runs on this computer; only the VIN Decode button goes online.</div></div>';
    store.appendChild(app);
    var curSet = null;
    function showSet(p) {
      p = String(p); var body = $('dtaSetBody'); if (curSet) store.appendChild(curSet); curSet = $('dtaSetPage' + p); if (curSet) body.insertBefore(curSet, $('dtaSetPkg'));
      [].forEach.call(dlg.querySelectorAll('nav [data-sp]'), function (b) { b.classList.toggle('on', b.getAttribute('data-sp') === p); });
      if (p === 'app') syncUnits(); body.scrollTop = 0;
    }
    function syncUnits() { var sw = $('unitSw'), sel = $('dtaUnitP'); if (sw && sel) { sel.innerHTML = [].map.call(sw.querySelectorAll('[data-u]'), function (s) { return '<option' + (s.classList.contains('on') ? ' selected' : '') + '>' + esc(s.getAttribute('data-u')) + '</option>'; }).join(''); } if ($('f_units')) $('dtaUnitF').value = $('f_units').value; }
    dlg.addEventListener('change', function (ev) {
      if (ev.target.id === 'dtaUnitP') { var s = $('unitSw').querySelector('[data-u="' + ev.target.value + '"]'); if (s) s.click(); }
      if (ev.target.id === 'dtaUnitF' && $('f_units')) { $('f_units').value = ev.target.value; $('f_units').dispatchEvent(new Event('change', { bubbles: true })); }
    });
    dlg.addEventListener('click', function (ev) { var b = ev.target.closest('[data-sp]'); if (b) showSet(b.getAttribute('data-sp')); if (ev.target === dlg || ev.target.closest('#dtaSetClose')) closeSet(); });
    function openSet(p) { showSet(p || state.tab); dlg.classList.remove('hide'); }
    function closeSet() { dlg.classList.add('hide'); if (curSet) { store.appendChild(curSet); curSet = null; } try { window.dispatchEvent(new Event('resize')); } catch (e) { } }
    bSet.onclick = function () { openSet(state.tab); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !dlg.classList.contains('hide')) closeSet(); });
    window.DTASettings = { open: openSet, close: closeSet, show: showSet };

    /* ---- change 9: Raw Scope toggle shows the page name while on, restores the previous view when off ---- */
    [['btnRaw', 1], ['k_btnRaw', 2], ['p_btnRaw', 4]].forEach(function (x) {
      var b = $(x[0]); if (!b) return; var orig = b.textContent, origT = b.title, scrollY0 = 0, was = false;
      new MutationObserver(function () {
        var on = b.classList.contains('on'); if (on === was) return; was = on;
        if (on) { scrollY0 = window.scrollY; b.textContent = PN[x[1]]; b.title = 'Raw Scope is on. Click to go back to ' + PN[x[1]] + '.'; }
        else { b.textContent = orig; b.title = origT; var y = scrollY0; requestAnimationFrame(function () { window.scrollTo(0, y); }); }
      }).observe(b, { attributes: true, attributeFilter: ['class'] });
    });

    /* ---- change 10: Close (same spot on every page) ---- */
    var ask = document.createElement('div'); ask.id = 'dtaAsk'; ask.className = 'hide noprint'; ask.innerHTML = '<div class="box"><h3 id="dtaAskT" style="margin:0 0 6px"></h3><div id="dtaAskM"></div><div class="row" id="dtaAskB"></div></div>'; document.body.appendChild(ask);
    function confirmBox(t, m, okText) { return new Promise(function (res) { $('dtaAskT').textContent = t; $('dtaAskM').innerHTML = m; var bb = $('dtaAskB'); bb.innerHTML = ''; [['Cancel', false], [okText || 'OK', true]].forEach(function (x) { var e = document.createElement('button'); e.type = 'button'; e.textContent = x[0]; if (x[1]) e.className = 'dta-pri'; e.setAttribute('data-ask', x[1] ? 'ok' : 'cancel'); e.onclick = function () { ask.classList.add('hide'); res(x[1]); }; bb.appendChild(e); }); ask.classList.remove('hide'); }); }
    window.DTAConfirm = confirmBox;
    function unsaved(p) {
      var n = [], sm = function (s) { return s && s.S && s.S.maths ? s.S.maths.length : 0; };
      var mathN = p === 1 ? sm(window.__T1S) : p === 2 ? sm(K.strip) : p === 4 ? sm(window.__T4 && window.__T4.strip) : p === 3 ? (window.__W ? window.__W.maths.length : 0) : p === 5 ? (window.__F ? window.__F.maths.length : 0) : p === 6 ? (window.__C6 ? window.__C6.maths.length : 0) : p === 7 && window.__V ? window.__V.files.reduce(function (a, f) { return a + (f.derived || []).length; }, 0) : 0;
      if (mathN) n.push(mathN + ' math channel' + (mathN > 1 ? 's' : ''));
      if (window.DTAKG && window.DTAKG.has(p)) n.push('a known-good reference');
      // 2.5.1: Ford IDS no longer loads a normal-values reference (F.refs stays empty)
      return n;
    }
    function closePage(p) {
      var m = CapBar.models[p];
      if (p === 5 && window.__F) window.__F.closeSession();
      else if (p === 6 && window.__C6) window.__C6.close();
      else if (m) { var guard = 500; while (guard-- > 0) { var it = m.items(); if (!it.length) break; m.remove(it.length - 1); } }
      if (p === 3 && window.__W) window.__W.solo = -1;
      var st = p === 1 ? window.__T1S : p === 2 ? K.strip : p === 4 ? window.__T4 && window.__T4.strip : null; if (st && st.S) { st.S.maths.length = 0; if (st.rerender) st.rerender(); }
      if (p === 2) { K.kg = null; if ($('kgw_panel')) $('kgw_panel').classList.add('hide'); }
      if (window.DTAKG) window.DTAKG.clear(p);
      if (window.DTAMath) window.DTAMath.clear(p);
      CapBar.refresh(p); window.scrollTo(0, 0);
    }
    bClose.onclick = async function () {
      var p = state.tab, m = CapBar.models[p], has = m && m.items().length, u = unsaved(p);
      if (!has && !u.length) { closePage(p); return; }
      if (u.length && !(await confirmBox('Close ' + PN[p] + '?', 'This page has ' + esc(u.join(' and ')) + ' that are not saved in a package. Closing clears every capture and the analysis on this page.<br><br>Use <b>Export</b> first if you want to keep them.', 'Close page'))) return;
      closePage(p);
    };
    window.DTAClose = closePage;

    /* ---- change 24: one "Upload Known Good Waveform" entry per page (Phase F supplies window.DTAKG.open) ---- */
    bKg.onclick = function () { if (window.DTAKG) window.DTAKG.open(state.tab); };

    /* ---- per-page hooks on page change ---- */
    var setPage0 = CapBar.setPage;
    CapBar.setPage = function (p) { setPage0.call(CapBar, p); bKg.classList.toggle('hide', p === 5); /* 2.5.1: Ford IDS has no known-good upload */ document.title = PN[p] + ' \u00b7 Diagnostic Tool Analyzer'; if (window.DTAKG && window.DTAKG.label) window.DTAKG.label(p); hh(); };

    /* ======================= memory monitor + lag warning (web only; change 1) ======================= */
    if (DESKTOP) return;
    var MEMCFG = DTA.MEM, SKEY = 'dta.memPrompt.v1', LKEY = 'dta.lagShown.v1';
    var mst = { prompted: false, ignored: false }; try { var sv = sessionStorage.getItem(SKEY); if (sv === 'ignored') mst.ignored = true; else if (sv === 'shown') mst.prompted = true; } catch (e) { }
    var meter = document.createElement('span'); meter.id = 'dtaMem'; meter.className = 'noprint'; meter.innerHTML = '<span id="dtaMemTxt">Memory \u2014</span><span class="bar"><i></i></span>'; row1.appendChild(meter);
    var GB = 1073741824, exact = { v: NaN, method: '', at: 0 }, est = { v: 0, at: 0 };
    function estimate() { // bytes of every typed array reachable from the page states (captures + derived arrays), each buffer once
      var seen = new Set(), bufs = new Set(), total = 0, roots = [state, K, window.__T4, window.__W, window.__F, window.__C6, window.__V, window.__T1S, window.__KG, window.__P, window.IgnUI && window.IgnUI.state, window.ElecUI && window.ElecUI.state, window.DTA25 && window.DTA25.mem];
      function walk(o, d) {
        if (!o || typeof o !== 'object' || d > 6) return; if (ArrayBuffer.isView(o)) { if (!bufs.has(o.buffer)) { bufs.add(o.buffer); total += o.buffer.byteLength; } return; }
        if (o instanceof ArrayBuffer) { if (!bufs.has(o)) { bufs.add(o); total += o.byteLength; } return; }
        if (seen.has(o) || o.nodeType || o === window || typeof o.then === 'function') return; seen.add(o);
        if (Array.isArray(o)) { if (o.length > 5000 && typeof o[0] === 'number') { total += o.length * 8; return; } for (var i = 0; i < o.length && i < 5000; i++) walk(o[i], d + 1); return; }
        if (o instanceof Map || o instanceof Set) { o.forEach(function (v) { walk(v, d + 1); }); return; }
        for (var k in o) { if (!Object.prototype.hasOwnProperty.call(o, k)) continue; var v; try { v = o[k]; } catch (e) { continue; } if (v && typeof v === 'object') walk(v, d + 1); }
      }
      roots.forEach(function (r) { try { walk(r, 0); } catch (e) { } });
      return total;
    }
    async function measureExact() {
      if (window.crossOriginIsolated && performance.measureUserAgentSpecificMemory) { try { var r = await performance.measureUserAgentSpecificMemory(); return { v: r.bytes, method: 'measureUserAgentSpecificMemory (exact, whole page)' }; } catch (e) { } }
      if (performance.memory && performance.memory.usedJSHeapSize) return { v: performance.memory.usedJSHeapSize, method: 'performance.memory (JS heap, Chromium)' };
      return { v: NaN, method: '' };
    }
    var MON = window.DTAMemMon = { cfg: MEMCFG, state: mst, last: null, test: null, downloads: DTA_DOWNLOADS }; MON.estimate = estimate; // 2.5: exposed for tests
    async function tick() {
      var now = Date.now();
      if (now - est.at > 2500) { est.v = estimate(); est.at = now; }
      if (now - exact.at > (exact.method && /measureUser/.test(exact.method) ? 10000 : 1500)) { var x = await measureExact(); exact.v = x.v; exact.method = x.method; exact.at = now; }
      var bytes, approx, how;
      if (MON.test) { bytes = MON.test.gb * GB; approx = !!MON.test.approx; how = 'test value'; }
      else if (isFinite(exact.v) && exact.v >= est.v) { bytes = exact.v; approx = !/measureUser/.test(exact.method); how = exact.method; }
      else { bytes = Math.max(est.v, isFinite(exact.v) ? exact.v : 0); approx = true; how = 'estimate from loaded capture + derived arrays' + (isFinite(exact.v) ? ' (larger than the JS heap reading, which leaves out sample buffers)' : ''); }
      var gb = bytes / GB, dec = DTA.memDecide(mst, gb), pct = Math.min(100, gb / MEMCFG.LIMIT_GB * 100);
      meter.className = 'noprint ' + (dec.level === 'over' ? 'over' : dec.level === 'near' ? 'near' : '');
      $('dtaMemTxt').textContent = 'Memory ' + (approx ? '\u2248' : '') + gb.toFixed(gb < 1 ? 2 : 1) + ' / ' + MEMCFG.LIMIT_GB + ' GB'; meter.querySelector('.bar i').style.width = pct.toFixed(0) + '%';
      meter.title = (approx ? 'Estimated (\u2248): this browser does not report exact page memory, so this is ' + how + '.' : 'Measured with ' + how + '.') + '\nAt ' + MEMCFG.LIMIT_GB + ' GB the app suggests the desktop version. Nothing is ever blocked.';
      MON.last = { gb: gb, approx: approx, method: how, level: dec.level };
      if (dec.prompt) showPrompt(gb);
    }
    function dlLinks() { return '<div class="dl"><a href="' + esc(DTA_DOWNLOADS.mac) + '" target="_blank" rel="noopener noreferrer" id="dtaDlMac">\u2B07 ' + esc(DTA_DOWNLOADS.macLabel) + '</a><a href="' + esc(DTA_DOWNLOADS.win) + '" target="_blank" rel="noopener noreferrer" id="dtaDlWin">\u2B07 ' + esc(DTA_DOWNLOADS.winLabel) + '</a></div>'; }
    function place(el) { el.style.top = (hdr.getBoundingClientRect().bottom + 10) + 'px'; }
    function showPrompt(gb) {
      mst.prompted = true; try { sessionStorage.setItem(SKEY, 'shown'); } catch (e) { }
      var p = $('dtaMemPrompt'); if (p) p.remove(); p = document.createElement('div'); p.id = 'dtaMemPrompt'; p.className = 'noprint'; p.setAttribute('role', 'status');
      p.innerHTML = '<h3>Switch to the desktop version?</h3><div>This browser page is using about <b>' + gb.toFixed(1) + ' GB</b> of memory. Big captures run faster and more reliably in the desktop app.</div><div class="hint" style="margin-top:4px">The browser version keeps working either way \u2014 nothing is closed or blocked.</div>' +
        '<div class="row"><button type="button" class="dta-pri" id="dtaMemDl">Download the desktop app</button><button type="button" id="dtaMemIgnore">Ignore and keep using browser version</button></div><div id="dtaMemLinks" class="hide">' + dlLinks() + '</div>';
      document.body.appendChild(p); place(p);
      $('dtaMemDl').onclick = function () { $('dtaMemLinks').classList.toggle('hide'); };
      $('dtaMemIgnore').onclick = function () { mst.ignored = true; try { sessionStorage.setItem(SKEY, 'ignored'); } catch (e) { } p.remove(); };
    }
    MON.tick = tick; MON.showPrompt = showPrompt;
    setInterval(function () { tick().catch(function () { }); }, 1500); setTimeout(function () { tick().catch(function () { }); }, 300);
    /* change 1: lag (long tasks / slow parse) → brief non-blocking tip, once per session */
    var longT = [];
    function lag(reason) {
      try { if (sessionStorage.getItem(LKEY)) return; sessionStorage.setItem(LKEY, '1'); } catch (e) { }
      var d = document.createElement('div'); d.id = 'dtaLag'; d.className = 'noprint'; d.setAttribute('role', 'status');
      d.innerHTML = '<h3>This capture is heavy for a browser window</h3><div>' + esc(reason) + ' The desktop (offline) version has more processing power for big captures.</div><div class="row"><button type="button" class="dta-pri" id="dtaLagDl">Download the desktop app</button><button type="button" id="dtaLagX">Dismiss</button></div><div id="dtaLagLinks" class="hide">' + dlLinks() + '</div>';
      document.body.appendChild(d); place(d); if ($('dtaMemPrompt')) d.style.top = ($('dtaMemPrompt').getBoundingClientRect().bottom + 10) + 'px';
      $('dtaLagDl').onclick = function () { $('dtaLagLinks').classList.toggle('hide'); }; $('dtaLagX').onclick = function () { d.remove(); };
    }
    MON.lag = lag;
    try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { if (e.duration > 1000) { var t = Date.now(); longT.push(t); longT = longT.filter(function (x) { return t - x < 30000; }); if (longT.length >= 3 && MON.last && MON.last.gb >= MEMCFG.LIMIT_GB * 0.5) lag('The page froze several times while processing.'); /* 2.5.1 item 14: only with real memory pressure — a long analysis on a normal capture (e.g. Ignition) is not a reason to switch */ } }); }).observe({ entryTypes: ['longtask'] }); } catch (e) { }
    MON.noteParse = function (ms, name) { if (ms > 20000) lag('Opening ' + (name || 'that capture') + ' took ' + Math.round(ms / 1000) + ' s.'); };
  })();

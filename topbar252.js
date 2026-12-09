  /* ======================= DTA 2.5.2 · compact top bar =======================
     1 CSV exports → Settings   2 In-Cylinder unit menu (3-bar)   3 print icon beside the tabs   4 tab "×" clears a page (DTARelease)
     5 "?" for the empty-captures note   6 "Other Tools ▾" holds CAN / CSV Viewer / Ignition / Electronics   7 CKP Tooth table CSV → Settings
     Everything is moved (never copied), so ids, handlers and disabled states stay the same. */
  (function () {
    var PN = window.PAGE_NAMES, hdr = document.querySelector('header'), DESKTOP = !!window.scopeDesktop;
    var SVG = {
      print: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M7 8V3h10v5M7 17H4V8h16v9h-3"/><rect x="7" y="14" width="10" height="7" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
      bars: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 6h16M4 12h16M4 18h16"/></svg>',
      help: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path fill="currentColor" d="M9.3 9.2a2.8 2.8 0 0 1 5.4.9c0 1.8-2.6 2.1-2.6 3.8h-1.6c0-2.3 2.5-2.5 2.5-3.8a1.2 1.2 0 0 0-2.4-.3z"/><circle cx="11.9" cy="17" r="1.1"/></svg>',
      x: '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/></svg>'
    };
    var css = document.createElement('style'); css.id = 'dta252Css';
    css.textContent = [
      /* one row */
      'header{padding:4px 8px!important}',
      'header .dta-one{display:flex;flex-wrap:nowrap;gap:5px;align-items:center;min-width:0}',
      'header .dta-one>*{flex:none}',
      'header h1{font-size:15px;margin:0 2px 0 0;white-space:nowrap}',
      'header h1 .dta-full{}',
      'nav.tabs{padding:2px;align-items:center}',
      'nav.tabs button{padding:5px 6px;font-size:13px;white-space:nowrap;position:relative}',
      'header .dta-one button,header .dta-one select{padding:4px 7px;font-size:13px;white-space:nowrap}',
      'header .dta-one .hgrp{flex-wrap:nowrap;gap:5px}',
      'header button:focus-visible,header select:focus-visible,header [tabindex]:focus-visible,.dta-pop button:focus-visible{outline:2px solid #ffb020;outline-offset:1px}',
      'header h1 .dta-short{margin-left:0}header h1 .dta-full{display:none}',
      '@media (min-width:1600px){header h1 .dta-full{display:inline}header h1 .dta-short{margin-left:6px}}',
      'nav.tabs button{padding:5px 5px;font-size:12.5px}',
      'nav.tabs .dta-ot>button{padding:5px 6px}',
      '.dta-tabx{position:absolute;top:-5px;right:-4px;width:15px;height:15px;margin:0;box-shadow:0 0 0 1.5px #0d1721;z-index:2}',
      '#dtaMem .bar{width:26px}',
      '#dtaMem{gap:4px}',
      'header #t4Res,header #c_studyRes{width:104px;text-overflow:ellipsis}',
      'header #f_units{width:92px}',
      'header #capBar{flex:1 1 0!important;min-width:0!important;justify-content:flex-end}',
      'header #capBar>.cb-row:first-child{flex:1 1 0!important;min-width:0}',
      'header #capBar .cb-chips{overflow:hidden!important}',
      'header #capBar .cb-chip{flex:0 1 auto;min-width:0}',
      'header #capBar .cb-chip .cb-sel{max-width:120px;overflow:hidden;text-overflow:ellipsis}',
      'header #capBar .cb-chip button{padding:3px 5px}',
      'header .dta-one .sp{display:none}',
      '@media (max-width:1599px){header #dtaKg span,header #dtaSettings span{display:none}header #dtaKg,header #dtaSettings{padding:5px 7px!important}}',
      /* print icon */
      '#dtaPrint{padding:4px 6px!important;display:inline-flex;align-items:center}',
      /* memory meter compact */
      '#dtaMem{font-size:12px;padding:3px 6px;white-space:nowrap}#dtaMem .bar{width:34px}',
      /* Other Tools dropdown */
      '.dta-ot{position:relative;display:inline-flex;align-items:center}',
      'nav.tabs .dta-ot>button{padding:5px 7px}',
      'nav.tabs .dta-ot.active>button{background:#f3f5f7;color:#14212e;font-weight:650}',
      '.dta-pop{position:absolute;top:calc(100% + 5px);z-index:75;background:#14212e;border:1px solid #3b536a;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.35);padding:4px;display:flex;flex-direction:column;gap:2px;min-width:190px}',
      '.dta-pop.hide{display:none}',
      '.dta-pop.light{background:#fff;border-color:#d6dde4;color:#17202a}',
      '#dtaOtherMenu{left:0}#dtaOtherMenu button{background:transparent;border:0;color:#cfd9e2;text-align:left;padding:7px 10px;border-radius:6px;display:flex;align-items:center;gap:6px}',
      '#dtaOtherMenu button:hover{background:#2d4760;color:#fff}#dtaOtherMenu button.on{background:#2f8fff;color:#fff}',
      /* tab X */
      '.dta-tabx{display:none;align-items:center;justify-content:center;width:16px;height:16px;margin-left:5px;border-radius:50%;background:rgba(180,35,24,.9);color:#fff;vertical-align:-2px;cursor:pointer}',
      '.dta-tabx.on{display:inline-flex}.dta-tabx:hover{background:#e5484d}',
      'nav.tabs button.on .dta-tabx{background:#b42318}',
      '.dta-ot>.dta-tabx{right:-4px}',
      /* capture bar inside the row */
      'header #capBar{display:flex!important;flex-wrap:nowrap!important;gap:5px!important;align-items:center!important;flex:0 1 auto!important;min-width:0}',
      'header #capBar>.cb-row{display:flex;flex-wrap:nowrap;align-items:center;gap:4px;min-width:0}',
      'header #capBar .cb-chips{flex-wrap:nowrap!important;overflow-x:auto;overflow-y:hidden;max-height:none!important;min-width:0}',
      'header #capBar .cb-chip .cb-sel{max-width:150px}',
      'header #capBar .cb-title{display:none}',
      'header #capBar>.cb-veh{position:absolute;right:8px;top:100%;background:#14212e;border:1px solid #3b536a;border-top:0;border-radius:0 0 8px 8px;padding:6px 10px;z-index:70;flex-wrap:wrap;max-width:95vw}',
      'header{position:sticky}',
      '#dtaHelpBtn{padding:3px 4px!important;display:inline-flex;align-items:center;background:transparent!important;border-color:transparent!important;color:#a9b8c6!important}',
      '#dtaHelpPop{max-width:320px;white-space:normal;font-size:12.5px;line-height:1.4;padding:8px 10px;color:#17202a}',
      /* VIN compact + popover */
      '#dtaVinBtn{font-size:12.5px!important}',
      '#dtaVinPop{right:0;left:auto;padding:8px 10px;min-width:330px;color:#dfe7ee}',
      '#dtaVinPop .cb-vinrow{display:flex;flex-wrap:wrap;gap:6px;align-items:center}',
      '#dtaVinPop .cb-vin{width:190px}',
      /* In-Cylinder unit menu */
      '#dtaUnitPop2{position:relative;display:inline-flex;align-items:center;gap:3px}',
      '#dtaUnitCur{font-size:12.5px;color:#cfd9e2;min-width:24px;text-align:center}',
      '#dtaUnitBtn{padding:4px 6px!important;display:inline-flex;align-items:center}',
      '#dtaUnitMenu{left:0;min-width:110px}#dtaUnitMenu button{background:transparent;border:0;color:#cfd9e2;text-align:left;padding:6px 10px;border-radius:6px}',
      '#dtaUnitMenu button:hover{background:#2d4760}#dtaUnitMenu button.on{background:#2f8fff;color:#fff;font-weight:650}',
      /* settings export section */
      '#dtaSet .sec .row.dta-exp button{margin-right:6px}',
      '@media (max-width:1399px){header h1 .dta-full{display:none}header h1 .dta-short{margin-left:0;font-size:13px}}',
      '@media print{#dtaPrint,.dta-tabx,#dtaHelpBtn,#dtaVinBtn,.dta-ot{display:none!important}}'
    ].join('\n');
    document.head.appendChild(css);

    function mk(tag, id, cls, html) { var e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
    var row1 = hdr.querySelector('.dta-row1'), tb = $('dtaToolbar'), row3 = hdr.querySelector('.dta-row3'), nav = $('tabs'), right = $('dtaRight');
    row1.classList.add('dta-one');
    var h1 = hdr.querySelector('h1'); h1.title = 'Diagnostic Tool Analyzer (DTA) ' + (window.APP_VERSION || ''); h1.innerHTML = '<span class="dta-full">Diagnostic Tool Analyzer</span><span class="dta-short">DTA</span>';

    /* ---------- 6: Other Tools ▾ ---------- */
    var ot = mk('span', 'dtaOther', 'dta-ot');
    var otBtn = mk('button', 'dtaOtherBtn', '', 'Other Tools <span aria-hidden="true">▾</span>'); otBtn.type = 'button';
    otBtn.setAttribute('aria-haspopup', 'menu'); otBtn.setAttribute('aria-expanded', 'false'); otBtn.title = 'Other tools: CAN Analysis, CSV Viewer, Ignition Analysis, Electronics Analysis';
    var otMenu = mk('div', 'dtaOtherMenu', 'dta-pop hide'); otMenu.setAttribute('role', 'menu'); otMenu.setAttribute('aria-label', 'Other tools');
    var otX = mk('span', 'dtaTabXo', 'dta-tabx', SVG.x); otX.setAttribute('role', 'button'); otX.setAttribute('tabindex', '0');
    ot.appendChild(otBtn); ot.appendChild(otX); ot.appendChild(otMenu); nav.appendChild(ot);
    [6, 7, 8, 9].forEach(function (t) { var b = nav.querySelector(':scope > button[data-tab="' + t + '"]'); if (b) { b.setAttribute('role', 'menuitem'); otMenu.appendChild(b); } });
    function popOpen(pop, btn, on) { if (on === undefined) on = pop.classList.contains('hide'); pop.classList.toggle('hide', !on); btn.setAttribute('aria-expanded', on ? 'true' : 'false'); return on; }
    function closePops(except) { [[otMenu, otBtn], [$('dtaUnitMenu'), $('dtaUnitBtn')], [$('dtaVinPop'), $('dtaVinBtn')], [$('dtaHelpPop'), $('dtaHelpBtn')]].forEach(function (x) { if (x[0] && x[0] !== except) popOpen(x[0], x[1], false); }); }
    function menuKeys(menu, btn) {
      menu.addEventListener('keydown', function (e) {
        var items = [].filter.call(menu.querySelectorAll('button,[tabindex="0"]'), function (b) { return b.getBoundingClientRect().width > 0; });
        var i = items.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
        else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
        else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
        else if (e.key === 'Escape') { e.preventDefault(); popOpen(menu, btn, false); btn.focus(); }
        else if (e.key === 'Tab') { popOpen(menu, btn, false); }
      });
    }
    otBtn.onclick = function (e) { e.stopPropagation(); var on = otMenu.classList.contains('hide'); closePops(otMenu); if (popOpen(otMenu, otBtn, on)) { var f = otMenu.querySelector('button.on') || otMenu.querySelector('button'); if (f) f.focus(); } };
    otBtn.onkeydown = function (e) { if (e.key === 'ArrowDown' && otMenu.classList.contains('hide')) { e.preventDefault(); otBtn.click(); } };
    menuKeys(otMenu, otBtn);
    otMenu.addEventListener('click', function (e) { if (e.target.closest('button[data-tab]')) popOpen(otMenu, otBtn, false); });
    document.addEventListener('click', function (e) { if (!e.target.closest('.dta-ot,#dtaUnitPop2,#dtaVinWrap,#dtaHelpWrap')) closePops(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePops(); });

    /* ---------- 3: print icon beside the last tab ---------- */
    var PRINT = { 1: 'btnPrint', 2: 'k_btnPrint', 3: 'w_btnPrint', 4: 'p_btnPrint', 5: 'f_btnPrint', 6: 'c_btnPrint', 7: 'v_btnPrint', 8: 'g_btnPrint', 9: 'e_btnPrint' };
    var pr = mk('button', 'dtaPrint', 'noprint', SVG.print); pr.type = 'button';
    var prTitle = 'Print / PDF report — print this page or save it as a PDF';
    pr.title = prTitle; pr.setAttribute('aria-label', 'Print / PDF report');
    nav.insertAdjacentElement('afterend', pr);
    function syncPrint() { var b = $(PRINT[state.tab]); pr.disabled = !b || b.disabled; pr.title = pr.disabled ? 'Print / PDF report — add a capture first' : prTitle; }
    pr.onclick = function () { var b = $(PRINT[state.tab]); if (b && !b.disabled) b.click(); };
    Object.keys(PRINT).forEach(function (p) { var b = $(PRINT[p]); if (!b) return; b.classList.add('dta252-moved'); new MutationObserver(syncPrint).observe(b, { attributes: true, attributeFilter: ['disabled'] }); });

    /* ---------- memory meter onto the one row ---------- */
    var meter = $('dtaMem'); if (meter) { pr.insertAdjacentElement('afterend', meter); meter.title = 'Memory used by this browser page (limit ' + (window.DTA && DTA.MEM ? DTA.MEM.LIMIT_GB : 4) + ' GB)'; }

    /* ---------- page buttons, Known Good, Settings onto the one row ---------- */
    var sp = mk('span', '', 'sp'); sp.style.flex = '1 1 auto'; sp.style.minWidth = '4px'; row1.appendChild(sp);
    [].slice.call(tb.children).forEach(function (c) { if (c.id === 'ccBar' || c.classList.contains('sp') || c === right) return; row1.appendChild(c); });
    if (right) row1.appendChild(right);
    var cb = $('capBar'); if (cb) row1.appendChild(cb);
    tb.classList.add('hide'); if (row3) row3.classList.add('hide');

    /* ---------- 1 + 7: CSV export buttons → Settings (per page) ---------- */
    var CSVB = { 1: ['btnCsv'], 2: ['k_btnTeeth', 'k_btnCsv'], 5: ['f_btnCsv'], 6: ['c_btnCsv'], 7: ['v_btnCsv'], 8: ['g_btnCsv'], 9: ['e_btnCsv'] };
    Object.keys(CSVB).forEach(function (p) {
      var host = $('dtaSetPage' + p); if (!host) return;
      var sec = mk('div', 'dtaSetExp' + p, 'sec'); sec.innerHTML = '<h3>Export CSV</h3><div class="row dta-exp"></div><div class="hint">Saves this page\u2019s results as a CSV file' + (DESKTOP ? ' (the desktop app asks where to save it).' : ' to your Downloads folder.') + '</div>';
      CSVB[p].forEach(function (id) { var b = $(id); if (b) { b.classList.remove('dta252-moved'); sec.querySelector('.row').appendChild(b); } });
      host.insertBefore(sec, host.children[1] || null);
    });
    // print buttons + old Close: kept in the DOM (ids, handlers, disabled state) but not shown
    Object.keys(PRINT).forEach(function (p) { var b = $(PRINT[p]); if (b) b.classList.add('dta252-moved'); });
    if ($('dtaClose')) $('dtaClose').classList.add('dta252-moved');
    var hid = document.createElement('style'); hid.textContent = '.dta252-moved{display:none!important}'; document.head.appendChild(hid);

    /* ---------- Collapse all / Expand all → Settings > App & units ---------- */
    var cc = $('ccBar'); if (cc) { var ccs = mk('div', 'dtaSetCards', 'sec'); ccs.innerHTML = '<h3>Cards on the page</h3><div class="row"></div><div class="hint">Collapse or expand every card on the page you are on.</div>'; ccs.querySelector('.row').appendChild(cc); var app = $('dtaSetPageapp'); if (app) app.insertBefore(ccs, app.children[1] || null); }

    /* ---------- 2: In-Cylinder Pressure unit menu (3-bar) ---------- */
    var us = $('unitSw');
    if (us) {
      var uw = mk('span', 'dtaUnitPop2', 'noprint');
      var ub = mk('button', 'dtaUnitBtn', '', SVG.bars); ub.type = 'button'; ub.title = 'Pressure display unit (psi, bar, kPa, inHg)'; ub.setAttribute('aria-label', 'Pressure display unit'); ub.setAttribute('aria-haspopup', 'menu'); ub.setAttribute('aria-expanded', 'false');
      var uc = mk('span', 'dtaUnitCur', '', '');
      var um = mk('div', 'dtaUnitMenu', 'dta-pop hide'); um.setAttribute('role', 'menu'); um.setAttribute('aria-label', 'Pressure display unit');
      uw.appendChild(ub); uw.appendChild(uc); uw.appendChild(um);
      us.insertAdjacentElement('afterend', uw); us.classList.add('dta252-moved');
      function syncUnits2() { var on = us.querySelector('span.on'); uc.textContent = on ? on.getAttribute('data-u') : ''; um.innerHTML = [].map.call(us.querySelectorAll('[data-u]'), function (s) { var u = s.getAttribute('data-u'); return '<button type="button" role="menuitemradio" aria-checked="' + (s.classList.contains('on')) + '" data-unit="' + esc(u) + '"' + (s.classList.contains('on') ? ' class="on"' : '') + '>' + esc(u) + '</button>'; }).join(''); }
      syncUnits2(); new MutationObserver(syncUnits2).observe(us, { childList: true, subtree: true, attributes: true });
      ub.onclick = function (e) { e.stopPropagation(); var on = um.classList.contains('hide'); closePops(um); if (popOpen(um, ub, on)) { var f = um.querySelector('button.on') || um.querySelector('button'); if (f) f.focus(); } };
      menuKeys(um, ub);
      um.addEventListener('click', function (e) { var b = e.target.closest('[data-unit]'); if (!b) return; var s = us.querySelector('[data-u="' + b.getAttribute('data-unit') + '"]'); if (s) s.click(); popOpen(um, ub, false); ub.focus(); });
    }

    /* ---------- 5: "?" for the empty captures note ---------- */
    var chipsRow = cb && cb.querySelector('.cb-row');
    var hw = mk('span', '', 'noprint'); hw.id = 'dtaHelpWrap'; hw.style.position = 'relative'; hw.style.display = 'inline-flex';
    var hb = mk('button', 'dtaHelpBtn', '', SVG.help); hb.type = 'button'; hb.setAttribute('aria-label', 'About captures on this page'); hb.setAttribute('aria-expanded', 'false');
    var hp = mk('div', 'dtaHelpPop', 'dta-pop light hide'); hp.setAttribute('role', 'tooltip');
    hw.appendChild(hb); hw.appendChild(hp);
    if (chipsRow) chipsRow.insertBefore(hw, chipsRow.firstChild);
    hb.onclick = function (e) { e.stopPropagation(); var on = hp.classList.contains('hide'); closePops(hp); popOpen(hp, hb, on); };
    function nounOf(p) { var m = CapBar.models[p]; return (m && m.noun) || 'capture'; }
    function syncHelp() {
      var p = state.tab, m = CapBar.models[p], n = 0; try { n = m ? m.items().length : 0; } catch (e) { }
      var none = $('cbChips') && $('cbChips').querySelector('.cb-none');
      hw.classList.toggle('hide', !!n);
      var txt = 'No ' + nounOf(p) + ' loaded yet. Use the Add button to add one (you can add several, one at a time).';
      if (none) { none.classList.add('dta252-moved'); }
      if (hp.textContent !== txt) hp.textContent = txt; if (hb.title !== txt) hb.title = txt; /* guard: hp lives inside #capBar, which this observer watches */
    }

    /* ---------- VIN + Decode → compact "VIN ▾" button with a popover (same field, ids kept) ---------- */
    var vinRow = cb && cb.querySelector('.cb-vinrow');
    var vw = mk('span', 'noprint'); vw.id = 'dtaVinWrap'; vw.style.position = 'relative'; vw.style.display = 'inline-flex';
    var vb = mk('button', 'dtaVinBtn', '', 'VIN <span aria-hidden="true">▾</span>'); vb.type = 'button'; vb.setAttribute('aria-haspopup', 'dialog'); vb.setAttribute('aria-expanded', 'false'); vb.title = 'VIN for this page, and Decode (NHTSA vPIC)';
    var vp = mk('div', 'dtaVinPop', 'dta-pop hide'); vp.setAttribute('role', 'dialog'); vp.setAttribute('aria-label', 'VIN');
    vw.appendChild(vb); vw.appendChild(vp);
    if (vinRow) { vp.appendChild(vinRow); }
    if (cb) cb.appendChild(vw);
    vb.onclick = function (e) { e.stopPropagation(); var on = vp.classList.contains('hide'); closePops(vp); if (popOpen(vp, vb, on)) { var i = $('cbVin'); if (i) i.focus(); } };
    vp.addEventListener('keydown', function (e) { if (e.key === 'Escape') { popOpen(vp, vb, false); vb.focus(); } });
    function syncVinBtn() { var v = CapBar.vinOf ? CapBar.vinOf(state.tab) : null; var vin = v && v.vin ? v.vin : ''; vb.innerHTML = (vin ? 'VIN ' + esc(vin.length === 17 ? '…' + vin.slice(-6) : vin) : 'VIN') + ' <span aria-hidden="true">▾</span>'; vb.title = (vin ? 'VIN ' + vin + ' — ' : '') + 'VIN for this page, and Decode (NHTSA vPIC)'; }
    if ($('cbVin')) $('cbVin').addEventListener('input', function () { setTimeout(syncVinBtn, 0); });

    /* ---------- 4: "×" on the tab of every page that has data ---------- */
    function pageHas(p) { var m = CapBar.models[p]; try { return !!(m && m.items().length); } catch (e) { return false; } }
    var xs = {};
    for (var t = 1; t <= 9; t++) {
      var b = nav.querySelector('button[data-tab="' + t + '"]'); if (!b) continue;
      var x = mk('span', 'dtaTabX' + t, 'dta-tabx', SVG.x); x.setAttribute('role', 'button'); x.setAttribute('tabindex', '0');
      x.setAttribute('aria-label', 'Clear ' + PN[t] + ' (removes its data from memory)'); x.title = 'Clear ' + PN[t] + ': removes its captures and analysis from memory';
      b.appendChild(x); xs[t] = x;
    }
    function syncX() {
      var other = 0;
      for (var t = 1; t <= 9; t++) { var has = pageHas(t); if (xs[t]) xs[t].classList.toggle('on', has); if (t >= 6 && has) other++; }
      var act = state.tab >= 6; otX.classList.toggle('on', act && pageHas(state.tab)); otX.setAttribute('aria-label', 'Clear ' + PN[state.tab] + ' (removes its data from memory)'); otX.title = 'Clear ' + PN[state.tab] + ': removes its captures and analysis from memory';
      ot.classList.toggle('active', act);
      otBtn.innerHTML = (act ? esc(PN[state.tab]) : 'Other Tools') + ' <span aria-hidden="true">▾</span>';
    }
    async function clearPage(p) {
      var n = 0; try { n = CapBar.models[p] ? CapBar.models[p].items().length : 0; } catch (e) { }
      if (!n) return;
      var msg = 'This removes ' + (n === 1 ? 'the loaded ' : 'all ' + n + ' loaded ') + esc(nounOf(p)) + (n === 1 ? '' : 's') + ' and the analysis on <b>' + esc(PN[p]) + '</b> from memory.<br><br>Use <b>Settings → Export package</b> first if you want to keep them.';
      if (!(await window.DTAConfirm('Clear ' + PN[p] + '?', msg, 'Clear page'))) return;
      window.DTAClose(p);
      setTimeout(function () { try { if (window.DTARelease) window.DTARelease.release(p); } catch (e) { } syncAll(); }, 0);
    }
    nav.addEventListener('click', function (e) { var x = e.target.closest('.dta-tabx'); if (!x) return; e.stopPropagation(); e.preventDefault(); clearPage(x.id === 'dtaTabXo' ? state.tab : +x.id.replace('dtaTabX', '')); }, true);
    nav.addEventListener('keydown', function (e) { var x = e.target.closest && e.target.closest('.dta-tabx'); if (!x) return; if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); clearPage(x.id === 'dtaTabXo' ? state.tab : +x.id.replace('dtaTabX', '')); } }, true);

    /* ---------- keep the new pieces in sync ---------- */
    function syncAll() { syncX(); syncHelp(); syncVinBtn(); syncPrint(); }
    var r0 = CapBar.refresh; CapBar.refresh = function () { var r = r0.apply(this, arguments); setTimeout(syncAll, 0); return r; };
    var s0 = CapBar.setPage; CapBar.setPage = function () { var r = s0.apply(this, arguments); setTimeout(syncAll, 0); return r; };
    if ($('cbChips')) new MutationObserver(function () { syncHelp(); }).observe($('cbChips'), { childList: true });
    syncAll();
    window.DTA252 = { sync: syncAll, clearPage: clearPage };
  })();

/* OnsitePASS Scope Analyzer — shared capture bar + VIN field (every page).
 * One bar under the header, re-rendered for the page being shown. Each page registers a model:
 *   CapBar.register(page, { noun, items(): [{ref, name, sub}], active(): index (-1 = none), add(), select(i), remove(i),
 *                           all: { label, title, on(): bool, set() }  (optional "show all overlaid" button) })
 * Every page keeps its OWN list of captures (pages never share files). Chips show the file name (or a short label the
 * user types with the pencil button). "+ Add another" stays visible after files are loaded.
 * The VIN field is per page: CapBar.vins[page] = { vin, vehicle:{year,make,model,trim,engine}, source, message }.
 * Decode (VIN.decode) is the only network call in the app. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var CB = window.CapBar = { models: {}, vins: {}, cur: 1, labels: new WeakMap(), editing: -1 };
  var PAGES = window.PAGE_NAMES;
  function vinOf(p) { return CB.vins[p] || (CB.vins[p] = { vin: '', vehicle: { year: '', make: '', model: '', trim: '', engine: '' }, source: '', message: '' }); }
  CB.vinOf = vinOf;
  CB.register = function (page, model) { CB.models[page] = model; if (page === CB.cur) CB.render(); };
  CB.refresh = function (page) { if (page === CB.cur && CB.editing < 0) CB.render(); };
  CB.label = function (item) { return item && item.ref && typeof item.ref === 'object' ? CB.labels.get(item.ref) || '' : ''; };
  CB.setLabel = function (ref, text) { if (ref && typeof ref === 'object') { text = String(text || '').trim().slice(0, 40); if (text) CB.labels.set(ref, text); else CB.labels.delete(ref); } };
  CB.setPage = function (p) { CB.cur = p; CB.editing = -1; CB.render(); CB.renderVin(); };

  var host = $('capBar');
  host.innerHTML = '<div class="cb-row"><span class="cb-title" id="cbTitle">Captures</span><div class="cb-chips" id="cbChips"></div>' +
    '<button type="button" class="cb-add" id="cbAdd" title="Pick another capture file to add to this page. Each page keeps its own list.">+ Add another capture</button></div>' +
    '<div class="cb-row cb-vinrow"><label class="cb-vl" for="cbVin">VIN</label><input id="cbVin" class="cb-vin" maxlength="17" spellcheck="false" autocomplete="off" placeholder="17-character VIN" title="Stored with the captures and references on this page and printed on reports.">' +
    '<span class="cb-vs" id="cbVinStatus"></span><button type="button" id="cbVinDec" title="Look the VIN up on NHTSA vPIC (free, online). This is the only button in the app that connects to the internet; without a connection the year and make are decoded on this computer.">Decode</button>' +
    '<span class="cb-vsrc" id="cbVinSrc"></span></div>' +
    '<div class="cb-row cb-veh hide" id="cbVeh"><label>Year <input id="cbVYear" size="5" maxlength="4"></label><label>Make <input id="cbVMake" size="12"></label><label>Model <input id="cbVModel" size="16"></label><label>Trim <input id="cbVTrim" size="14"></label><label>Engine <input id="cbVEng" size="10"></label>' +
    '<span class="hint" id="cbVinNote">Fields are editable and are saved with this page’s captures and references. Decode is the only action that connects to the internet (NHTSA vPIC); everything else stays on this computer.</span></div>';

  CB.render = function () {
    var p = CB.cur, m = CB.models[p], ch = $('cbChips'), add = $('cbAdd');
    $('cbTitle').textContent = (PAGES && PAGES[p] ? '' : '') + (m && m.noun ? m.noun.charAt(0).toUpperCase() + m.noun.slice(1) + 's' : 'Captures');
    if (!m) { ch.innerHTML = ''; add.disabled = true; return; }
    add.disabled = false; var items = m.items() || [], act = m.active(), h = '';
    if (!items.length) h = '<span class="cb-none">No ' + esc(m.noun || 'capture') + ' loaded yet — use the button to add one (you can add several, one at a time).</span>';
    items.forEach(function (it, i) {
      var lab = CB.label(it), shown = lab || it.name || ('' + (i + 1)), on = i === act;
      h += '<div class="cb-chip' + (on ? ' on' : '') + '" data-cbi="' + i + '">' +
        (CB.editing === i ? '<input class="cb-edit" data-cbedit="' + i + '" value="' + esc(lab || '') + '" placeholder="' + esc(it.name || '') + '" maxlength="40">'
          : '<button type="button" class="cb-sel" data-cbsel="' + i + '" title="' + esc((it.full || it.name) + (it.sub ? ' · ' + it.sub : '') + (lab ? ' (label: ' + lab + ')' : '')) + '" aria-pressed="' + on + '"><b>' + (i + 1) + '</b> ' + esc(shown) + (lab && it.name ? ' <span class="cb-fn">' + esc(it.name) + '</span>' : '') + '</button>') +
        '<button type="button" class="cb-ren" data-cbren="' + i + '" title="Give this capture a short label (optional)">✎</button>' +
        '<button type="button" class="cb-x" data-cbx="' + i + '" title="Remove this capture from this page">×</button></div>';
    });
    if (m.all && items.length > 1) h += '<button type="button" class="cb-all' + (m.all.on() ? ' on' : '') + '" data-cball="1" title="' + esc(m.all.title || '') + '">' + esc(m.all.label) + '</button>';
    ch.innerHTML = h;
    add.textContent = items.length ? '+ Add another ' + (m.noun || 'capture') : '+ Add ' + (m.noun || 'capture');
    var e = ch.querySelector('.cb-edit'); if (e) { e.focus(); e.select(); }
    var pv = $('printVeh'); if (pv) pv.textContent = CB.printLine(p);
  };
  CB.printLine = function (p) {
    var v = vinOf(p || CB.cur), car = [v.vehicle.year, v.vehicle.make, v.vehicle.model, v.vehicle.trim, v.vehicle.engine].filter(Boolean).join(' ');
    return v.vin ? 'VIN ' + v.vin + (car ? ' — ' + car : '') : '';
  };
  host.addEventListener('click', function (ev) {
    var t = ev.target, m = CB.models[CB.cur], x;
    if (t.id === 'cbAdd') { if (m) m.add(); return; }
    if (t.id === 'cbVinDec') { CB.decodeVin(); return; }
    if (!m) return;
    if ((x = t.closest('[data-cbsel]'))) { var i = +x.getAttribute('data-cbsel'); if (i !== m.active()) m.select(i); return; }
    if ((x = t.closest('[data-cbx]'))) { m.remove(+x.getAttribute('data-cbx')); return; }
    if ((x = t.closest('[data-cbren]'))) { CB.editing = +x.getAttribute('data-cbren'); CB.render(); return; }
    if (t.closest('[data-cball]')) { m.all.set(); CB.render(); }
  });
  function endEdit(inp, commit) { var i = +inp.getAttribute('data-cbedit'), m = CB.models[CB.cur], it = m && m.items()[i]; if (commit && it) CB.setLabel(it.ref, inp.value); CB.editing = -1; CB.render(); document.dispatchEvent(new CustomEvent('capbar-labels', { detail: { page: CB.cur } })); }
  host.addEventListener('keydown', function (ev) { if (ev.target.classList && ev.target.classList.contains('cb-edit')) { if (ev.key === 'Enter') endEdit(ev.target, true); else if (ev.key === 'Escape') endEdit(ev.target, false); } });
  host.addEventListener('focusout', function (ev) { if (ev.target.classList && ev.target.classList.contains('cb-edit') && CB.editing >= 0) endEdit(ev.target, true); });

  /* ---------------- VIN ---------------- */
  var fields = { year: 'cbVYear', make: 'cbVMake', model: 'cbVModel', trim: 'cbVTrim', engine: 'cbVEng' };
  CB.renderVin = function () {
    var v = vinOf(CB.cur), vin = $('cbVin'); if (document.activeElement !== vin) vin.value = v.vin;
    Object.keys(fields).forEach(function (k) { if (document.activeElement !== $(fields[k])) $(fields[k]).value = v.vehicle[k] || ''; });
    var val = window.VIN ? VIN.validate(v.vin) : { ok: true, errors: [], warnings: [] }, st = $('cbVinStatus');
    var txt = !v.vin ? '' : val.errors.length ? val.errors[0] : val.warnings.length ? '⚠ check digit does not match' : '✓ valid VIN';
    st.textContent = txt; st.className = 'cb-vs' + (!v.vin ? '' : val.errors.length || val.warnings.length ? ' bad' : ' ok'); st.title = val.errors.concat(val.warnings).join(' ');
    $('cbVinDec').disabled = !val.ok;
    $('cbVinSrc').textContent = v.source ? (v.source === 'vpic' ? 'Source: NHTSA vPIC (online)' : v.source === 'manual' ? 'Source: typed by hand' : 'Source: local decode (no internet)') : '';
    $('cbVinSrc').title = v.message || '';
    $('cbVeh').classList.toggle('hide', !(v.source || Object.keys(fields).some(function (k) { return v.vehicle[k]; })));
    var pv = $('printVeh'); if (pv) pv.textContent = CB.printLine(CB.cur);
  };
  function fire() { document.dispatchEvent(new CustomEvent('capbar-vin', { detail: { page: CB.cur } })); }
  $('cbVin').addEventListener('input', function () { var v = vinOf(CB.cur), c = window.VIN ? VIN.validate(this.value) : { vin: this.value.toUpperCase() }; var pos = this.selectionStart; this.value = c.vin; try { this.setSelectionRange(pos, pos); } catch (e) { } if (c.vin !== v.vin) { v.vin = c.vin; v.source = ''; v.message = ''; } CB.renderVin(); fire(); });
  Object.keys(fields).forEach(function (k) { $(fields[k]).addEventListener('input', function () { var v = vinOf(CB.cur); v.vehicle[k] = this.value; if (v.source === 'vpic' || v.source === 'local') v.source = v.source; CB.renderVin(); fire(); }); });
  CB.decodeVin = function (page) {
    page = page || CB.cur; var v = vinOf(page); if (!window.VIN) return Promise.resolve(null);
    $('cbVinSrc').textContent = 'Looking up…'; $('cbVinDec').disabled = true;
    return VIN.decode(v.vin, typeof fetch === 'function' ? function (u, o) { return fetch(u, o); } : null).then(function (r) {
      v.vehicle = VIN.toApp(r.vehicle); v.source = r.source; v.message = r.message; CB.renderVin(); fire(); return r;
    }, function (e) { v.message = e.message || String(e); CB.renderVin(); $('cbVinSrc').textContent = v.message; return null; });
  };
  /* programmatic set (used by Load Package / tests) */
  CB.setVin = function (page, data) { var v = vinOf(page); v.vin = data.vin || ''; v.vehicle = Object.assign({ year: '', make: '', model: '', trim: '', engine: '' }, data.vehicle || {}); v.source = data.source || ''; v.message = data.message || ''; if (page === CB.cur) CB.renderVin(); };
  CB.getVin = function (page) { var v = vinOf(page); return { vin: v.vin, vehicle: Object.assign({}, v.vehicle), source: v.source, message: v.message }; };
  CB.renderVin();
})();

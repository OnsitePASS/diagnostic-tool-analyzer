(function () {
  'use strict';
  /* Collapsible cards on every tab. Cards = div.card with an <h2> header, plus native <details> cards (Channels & Math,
     Advanced Settings, Signal/Bus checks, Processed channel view, Session inventory). A chevron button is added to each
     header; clicking the title toggles too. State is remembered per tab (localStorage). Header buttons: Collapse all / Expand all. */
  var STORE = 'onsitepass.cardState.v1', mem = null;
  function load() { if (mem) return mem; try { mem = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { mem = {}; } return mem; }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(mem || {})); } catch (e) { } }
  function tabsOf() { return [].slice.call(document.querySelectorAll('main[id^="tab"]')); }
  function tabOf(el) { var m = el.closest && el.closest('main[id^="tab"]'); return m ? m.id : null; }
  function isDivCard(el) { return el.classList.contains('card') && el.tagName === 'DIV' && el.firstElementChild && el.firstElementChild.tagName === 'H2'; }
  function isDetCard(el) { return el.tagName === 'DETAILS' && (el.classList.contains('card') || el.classList.contains('cstrip')) && el.firstElementChild && el.firstElementChild.tagName === 'SUMMARY'; }
  function cards(root) { return [].slice.call((root || document).querySelectorAll('div.card, details.card, details.cstrip')).filter(function (el) { return isDivCard(el) || isDetCard(el); }); }
  function titleOf(el) {
    var h = el.firstElementChild, t = '', i, n;
    for (i = 0; i < h.childNodes.length; i++) { n = h.childNodes[i]; if (n.nodeType === 3 && n.nodeValue.trim()) { t = n.nodeValue.trim(); break; } if (n.nodeType === 1 && /^(B|STRONG|SPAN)$/.test(n.tagName) && !/\b(tag|sp|cc-btn)\b/.test(n.className) && n.textContent.trim()) { t = n.textContent.trim(); break; } }
    return (t || h.textContent.trim()).replace(/\s+/g, ' ').slice(0, 48);
  }
  function keyOf(el) {
    if (el._ccKey) return el._ccKey; if (el.id) return (el._ccKey = el.id);
    var tab = el.closest('main[id^="tab"]'), t = titleOf(el), side = el.closest('aside') ? 'L' : 'R', same = tab ? cards(tab).filter(function (c) { return !c.id && (c.closest('aside') ? 'L' : 'R') === side && titleOf(c) === t; }) : [el], i = same.indexOf(el);
    return (el._ccKey = side + ':' + t + (i > 0 ? '#' + i : ''));
  }
  function redraw() {
    requestAnimationFrame(function () { try { window.dispatchEvent(new Event('resize')); } catch (e) { } try { (window.CS ? window.CS.all : []).forEach(function (x) { if (x.draw) x.draw(); }); } catch (e) { } });
  }
  function isOpen(el) { return el.tagName === 'DETAILS' ? el.open : !el.classList.contains('cc-collapsed'); }
  function paint(el) {
    var b = el.firstElementChild && el.firstElementChild.querySelector(':scope > .cc-btn'), open = isOpen(el);
    el.classList.toggle('cc-closed', !open);
    if (b) { b.setAttribute('aria-expanded', open ? 'true' : 'false'); b.title = (open ? 'Collapse ' : 'Expand ') + titleOf(el); b.setAttribute('aria-label', b.title); }
  }
  function remember(el, open) { var tab = tabOf(el), m = load(), k; if (!tab) return; k = keyOf(el); m[tab] = m[tab] || {}; if (el.tagName === 'DETAILS') m[tab][k] = open ? 1 : 0; else if (open) delete m[tab][k]; else m[tab][k] = 1; save(); }
  function set(el, open, persist) {
    if (el.tagName === 'DETAILS') el.open = open; else el.classList.toggle('cc-collapsed', !open);
    paint(el); if (persist !== false) remember(el, open); if (open) redraw();
  }
  function decorate() {
    var m = load();
    cards().forEach(function (el) {
      var h = el.firstElementChild, tab = tabOf(el), saved;
      if (!el._ccInit) { // first sight of this element: apply the remembered state
        el._ccInit = true; var key = keyOf(el); saved = tab && m[tab] ? m[tab][key] : undefined;
        if (saved !== undefined) { if (el.tagName === 'DETAILS') el.open = !!saved; else el.classList.toggle('cc-collapsed', !!saved); }
      }
      if (el.tagName === 'DIV') {
        if (!h.querySelector(':scope > .cc-btn')) { var b = document.createElement('button'); b.type = 'button'; b.className = 'cc-btn noprint'; h.insertBefore(b, h.firstChild); h.classList.add('cc-h'); }
        if (!h._ccBound) { h._ccBound = true; }
      }
      paint(el);
    });
    if (window.__CC) window.__CC.count = cards().length;
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target; if (!t || !t.closest) return;
    var btn = t.closest('.cc-btn'), h = t.closest('h2.cc-h'), card, sm;
    if (btn || (h && !t.closest('button,select,input,label,a,textarea,[contenteditable],.mb-keys') )) {
      card = (btn || h).closest('div.card'); if (!card || !isDivCard(card)) return; ev.preventDefault();
      set(card, !isOpen(card)); return;
    }
    sm = t.closest('summary'); // native <details> cards: remember the user's choice after the browser toggles it
    if (sm && sm.parentElement && isDetCard(sm.parentElement) && sm.parentElement.firstElementChild === sm) { var d = sm.parentElement; setTimeout(function () { paint(d); remember(d, d.open); if (d.open) redraw(); }, 0); }
  }, false);
  function activeTab() { return document.querySelector('main[id^="tab"]:not(.hide)') || tabsOf()[0]; }
  function all(open) { var tab = activeTab(); if (!tab) return 0; decorate(); var cs = cards(tab); cs.forEach(function (el) { set(el, open, true); }); return cs.length; }
  var bar = document.getElementById('ccBar');
  if (bar) { document.getElementById('ccCollapseAll').addEventListener('click', function () { all(false); }); document.getElementById('ccExpandAll').addEventListener('click', function () { all(true); }); }
  function setState(st) { mem = JSON.parse(JSON.stringify(st || {})); save(); cards().forEach(function (el) { var tab = tabOf(el), saved = tab && mem[tab] ? mem[tab][keyOf(el)] : undefined; if (saved !== undefined) { if (el.tagName === 'DETAILS') el.open = !!saved; else el.classList.toggle('cc-collapsed', !!saved); } else if (el.tagName === 'DIV') el.classList.remove('cc-collapsed'); el._ccInit = true; paint(el); }); redraw(); }
  window.__CC = { setState: setState, decorate: decorate, collapseAll: function () { return all(false); }, expandAll: function () { return all(true); }, keyOf: keyOf, cards: cards, state: function () { return JSON.parse(JSON.stringify(load())); }, reset: function () { mem = {}; save(); }, count: 0 };
  var pending = null, obs = new MutationObserver(function (muts) {
    if (muts.every(function (r) { return r.target.closest && r.target.closest('canvas,.cc-btn'); })) return;
    if (pending) return; pending = setTimeout(function () { pending = null; decorate(); }, 60);
  });
  decorate(); obs.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', function (ev) { if (ev.target.closest && ev.target.closest('#tabs button')) setTimeout(decorate, 30); }, true);
})();

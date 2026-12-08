  /* ======================= 2.5.1 item 14: memory hard reset =======================
     When a page has no captures left (Close, or the last capture removed) every capture, result, cache, chart buffer and
     per-analysis click handler that page still held is dropped, so the browser can return the memory. When no page has a
     capture the shared Spectrum worker is stopped too. Leaving a page drops only caches that are rebuilt on demand. */
  (function () {
    var PAGES = 9;
    function roots(p) { return p === 1 ? [window.__P, window.__T1S] : p === 2 ? [K, K.strip] : p === 3 ? [window.__W] : p === 4 ? [window.__T4, window.__T4 && window.__T4.strip] : p === 5 ? [window.__F] : p === 6 ? [window.__C6] : p === 7 ? [window.__V] : p === 8 ? [window.IgnUI && window.IgnUI.state] : p === 9 ? [window.ElecUI && window.ElecUI.state] : []; }
    function isPlot(o) { return o && typeof o === 'object' && typeof o.draw === 'function' && o.host && o.host.nodeType === 1 && 'data' in o; }
    function dropPlots(o, d, seen) { // clear the data every chart object on this page holds (charts redraw empty)
      if (!o || typeof o !== 'object' || d > 4 || seen.has(o) || o.nodeType || o === window || ArrayBuffer.isView(o)) return 0; seen.add(o); var n = 0;
      if (isPlot(o)) { o.data = null; if ('_f' in o) o._f = null; Object.keys(o).forEach(function (k) { if (ArrayBuffer.isView(o[k])) o[k] = null; }); try { o.draw(); } catch (e) { } n++; (o.links || []).forEach(function (l) { n += dropPlots(l, d + 1, seen); }); return n; }
      if (Array.isArray(o)) { for (var i = 0; i < o.length && i < 64; i++) n += dropPlots(o[i], d + 1, seen); return n; }
      for (var k in o) { if (!Object.prototype.hasOwnProperty.call(o, k)) continue; var v; try { v = o[k]; } catch (e) { continue; } if (v && typeof v === 'object') n += dropPlots(v, d + 1, seen); }
      return n;
    }
    function pageEl(p) { return document.getElementById(p === 8 ? 'tab8' : p === 9 ? 'tab9' : 'tab' + p); }
    function items(p) { var m = CapBar.models[p]; try { return m ? m.items().length : 0; } catch (e) { return 0; } }
    function softRelease(p) { // caches that are rebuilt on demand: safe even while captures stay loaded
      if (p === 2) K.adCache = null;
      if (p === 4 && window.__T4) { window.__T4.ovCache = null; window.__T4._injCap = null; }
      if (window.DTA25 && window.DTA25.clearXY) window.DTA25.clearXY(p);
    }
    function release(p) {
      softRelease(p); var n = 0, seen = new Set();
      roots(p).forEach(function (r) { n += dropPlots(r, 0, seen); });
      if (p === 2) { /* 2.5.2: the per-cycle stack charts and side-by-side rotation charts are rebuilt per analysis; their tooltip closures hold the whole result, so remove them (Plot.sweep below drops the disconnected plots) */ (K.stack || []).forEach(function (pl) { try { pl.opt.tip = null; pl.opt.onView = null; pl.data = null; pl._f = null; } catch (e) {} }); K.stack = []; ['k_stack', 'k_rotSbsHost'].forEach(function (id) { var h = document.getElementById(id); if (h) h.innerHTML = ''; }); }
      if (p === 2) { K._ana = null; K._adFile2 = null; K._rotLast = null; K.rotRes = null; K.cap = null; K.res = null; K.feats = null; K.kg = null; }
      if (p === 4 && window.__T4) { var T4 = window.__T4; T4.cap = null; T4.res = null; }
      if (p === 8 && window.IgnUI && window.IgnUI.state && !items(8)) { var S8 = window.IgnUI.state; ['cap', 'res', 'feats', 'sugg'].forEach(function (k) { S8[k] = null; }); S8.pinned = []; }
      if (p === 8 && window.DTA25) { var IG = window.DTA25.pages[8]; if (IG) IG.pending = null; ['ig_status', 'ig_record', 'ig_modalBody', 'ig_coils'].forEach(function (id) { var el = document.getElementById(id); if (el) { el.onclick = null; el.onchange = null; } }); }
      /* 2.5.2: the channel strip keeps S.ch (every channel's raw samples) until it next refreshes with no capture; its tooltip closure then held the result */
      var st = p === 1 ? window.__T1S : p === 2 ? K.strip : p === 4 ? window.__T4 && window.__T4.strip : null; if (st && st.refresh && !items(p)) { try { st.refresh(); } catch (e) { } if (st.S) { st.S.ch = []; st.S.capRef = null; } }
      var rsv = p === 1 ? (typeof T1R !== 'undefined' ? T1R : null) : p === 2 ? K.raw : p === 4 ? window.__T4 && window.__T4.raw : null; if (rsv && rsv.drop && !items(p)) { try { rsv.drop(); } catch (e) { } }
      var root = pageEl(p); if (root) Array.prototype.forEach.call(root.querySelectorAll('canvas'), function (c) { if (c._tr) c._tr = null; if (c._f) c._f = null; });
      if (typeof Plot !== 'undefined' && Plot.sweep) Plot.sweep();
      var any = false; for (var q = 1; q <= PAGES; q++) if (items(q)) { any = true; break; }
      if (!any && window.SPEC && window.SPEC.reset) window.SPEC.reset();
      R.last = { page: p, plots: n, at: Date.now() };
      return n;
    }
    var R = window.DTARelease = { release: release, softRelease: softRelease, last: null };
    var refresh0 = CapBar.refresh; CapBar.refresh = function (p) { var r = refresh0.apply(this, arguments); try { if (!items(p)) release(p); } catch (e) { } return r; };
    var setPage0 = CapBar.setPage, prev = null; CapBar.setPage = function (p) { var old = prev; prev = p; var r = setPage0.apply(this, arguments); try { if (old != null && old !== p) { if (items(old)) softRelease(old); else release(old); } } catch (e) { } return r; };
  })();

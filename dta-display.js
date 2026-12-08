  /* ======================= DTA 2.4.0 · Phase B display helpers: per-card play (13), phase Reset to zero (15), per-card vertical zoom
     state in packages (16), Math Channels naming (17); window.DTAPkg (2.4 extras in .scopepkg), window.DTAMath ======================= */
  (function () {
    // change 15: Reset to zero beside every phase control (channel strips on every page)
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-a="ph0"]'); if (!b) return; var row = b.parentNode, n = row.querySelector('[data-a="phn"]'); if (!n) return;
      n.value = '0'; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // change 13: per-card Play / Pause on the stacked sync-locked cycle cards (◀ / picker / ▶ already exist)
    function addPlay(prevId, nextId, selId, id, canNext) {
      var nx = $(nextId); if (!nx || $(id)) return; var b = document.createElement('button'); b.type = 'button'; b.id = id; b.textContent = '\u25b6 Play'; b.title = 'Step through the cycles in this card (0.6 s each)';
      nx.parentNode.insertBefore(b, nx.nextSibling); nx.parentNode.insertBefore(document.createTextNode(' '), b);
      var tm = null; function stop() { if (tm) clearInterval(tm); tm = null; b.textContent = '\u25b6 Play'; b.classList.remove('on'); }
      b.onclick = function () { if (tm) { stop(); return; } b.textContent = '\u275a\u275a Pause'; b.classList.add('on'); tm = setInterval(function () { if (!canNext()) { stop(); return; } nx.click(); }, 600); };
      document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); }); return stop;
    }
    addPlay('k_cPrev', 'k_cNext', 'k_cycSel', 'k_cPlay', function () { return state.tab === 2 && K.res && K.cycle < K.res.cycles.length - 1; });
    addPlay('cPrev', 'cNext', 'cycSel', 'cPlay', function () { var e = state.files[state.active]; return state.tab === 1 && e && e.res && state.cycle < e.res.cycles.length - 1; });
    // change 17: empty state of the Math Channels display card
    window.DTAMath = { clear: function () { } };
    // 2.4 extras saved inside .scopepkg (session.dta) — roles per CKP CMP Firing capture, vehicle record, card zoom, KG tolerances
    window.DTAPkg = {
      collect: function () {
        var vk = window.DTAVeh ? DTAVeh.key() : '', veh = {}; if (vk && DTAVeh.all[vk]) veh[vk] = DTAVeh.all[vk];
        var tol = {}; try { tol = JSON.parse(localStorage.getItem('dta.kgTol.v1') || '{}'); } catch (e) { }
        return { v: 1, app: window.APP_VERSION, roles2: (K.files || []).map(function (e) { return e.roles ? e.roles.slice() : null; }), vehicles: veh, zoom: Plot.zoomState(), kgTol: tol, vol1: !!(window.DTAKG && DTAKG.vol1), vol1Eng: window.DTAKG ? DTAKG.vol1Eng || '' : '', pbMetric2: ($('k_pbMetric') || {}).value || '', pbMetric4: ($('p_pbMetric') || {}).value || '' };
      },
      restore: async function (d) {
        if (!d) { // 2.3.0 package: roles were re-guessed on load; just migrate old names
          (K.files || []).forEach(function (e) { if (e.roles) e.roles = DTA.migrateRoles(e.roles); }); return;
        }
        if (d.vehicles && window.DTAVeh) { Object.keys(d.vehicles).forEach(function (k) { DTAVeh.all[k] = Object.assign({}, d.vehicles[k], DTAVeh.all[k] || {}); }); DTAVeh.save(); }
        if (d.kgTol) { try { var cur = JSON.parse(localStorage.getItem('dta.kgTol.v1') || '{}'); localStorage.setItem('dta.kgTol.v1', JSON.stringify(Object.assign(cur, d.kgTol))); } catch (e) { } }
        if (d.pbMetric2 && $('k_pbMetric')) $('k_pbMetric').value = d.pbMetric2; if (d.pbMetric4 && $('p_pbMetric')) $('p_pbMetric').value = d.pbMetric4;
        var changed = false; (d.roles2 || []).forEach(function (r, i) { var e = (K.files || [])[i]; if (e && r && r.length === e.cap.channels.length) { e.roles = DTA.migrateRoles(r); e._dtaMem = true; changed = true; } });
        if (changed && K.files[K.activeIdx]) { K.roles = K.files[K.activeIdx].roles; try { await K.run(); } catch (e) { console.warn(e); } }
        if (window.DTAKG && d.vol1) { DTAKG.vol1 = true; DTAKG.vol1Eng = d.vol1Eng; }
        if (d.zoom) setTimeout(function () { Plot.zoomApply(d.zoom); }, 80);
      }
    };
  })();

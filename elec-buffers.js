  /* ======================= 2.5.1 item 15: PicoScope buffer set + buffer browser (Electronics page) =======================
     One PicoScope multi-buffer save = one file per buffer. The set is one capture-bar entry; only the buffer on screen is read
     into memory. Buffers are separate recordings (no time between them), so they are never spliced. Buffer navigation has its
     own bar and never touches zoom/pan or event navigation. "Check all buffers" analyzes each buffer in turn (one in memory at a
     time) and shows a per-buffer trend table. */
  (function () {
    var D25 = window.DTA25, EL = D25 && D25.pages[9]; if (!EL || !document.getElementById('e_bufFiles')) return;
    function $(id) { return document.getElementById(id); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    var NAT = function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }); };
    function setName(files) { var a = files[0].name.replace(/\.[^.]+$/, ''), b = files[files.length - 1].name.replace(/\.[^.]+$/, ''), k = 0; while (k < a.length && a[k] === b[k]) k++; var n = a.slice(0, k).replace(/[\s_\-.]*\d*$/, ''); return n || a; }
    function trimNaN(cap) { // PicoScope pads the end of a buffer with NaN samples; drop them (all channels together)
      var chs = cap.channels, n = Math.min.apply(null, chs.map(function (c) { return c.data.length; })), end = n;
      while (end > 0 && chs.some(function (c) { var v = c.data[end - 1]; return v !== v; })) end--;
      var cut = n - end; if (cut > 0) chs.forEach(function (c) { c.data = c.data.slice(0, end); }); cap.nanTrimmed = cut; return cut;
    }
    var BUF = window.DTABuffers = { set: null, readCap: function (f) { return D25.readCap(f).then(function (c) { trimNaN(c); return c; }); }, trimNaN: trimNaN, rows: null };
    function itemIdx() { return BUF.set ? EL.items.indexOf(BUF.set.item) : -1; }
    function bar() {
      var S = BUF.set, on = !!S && EL.active === itemIdx() && EL.active >= 0; $('e_bufBar').classList.toggle('hide', !on); if (!on) return;
      var n = S.files.length; $('e_bufPrev').disabled = S.busy || S.idx <= 0; $('e_bufNext').disabled = S.busy || S.idx >= n - 1; $('e_bufAll').disabled = !!S.busy; $('e_bufSel').disabled = !!S.busy;
      var sel = $('e_bufSel'); if (sel.options.length !== n) sel.innerHTML = S.files.map(function (f, i) { return '<option value="' + i + '" title="' + esc(f.name) + '">' + (i + 1) + ' of ' + n + '</option>'; }).join('');
      sel.value = String(S.idx); var c = S.item.cap;
      $('e_bufInfo').textContent = S.busy ? S.busy : (c ? (c.channels[0].data.length * c.dt * 1e3).toFixed(1) + ' ms at ' + (1 / c.dt / 1e6).toFixed(c.dt < 1e-7 ? 0 : 2) + ' MS/s' + (c.nanTrimmed ? ' · ' + c.nanTrimmed + ' empty (NaN) samples at the end dropped' : '') : '');
      if (BUF.rows) Array.prototype.forEach.call($('e_bufTrend').querySelectorAll('tr[data-b]'), function (tr) { tr.classList.toggle('cur', +tr.dataset.b === S.idx); });
    }
    BUF.show = async function (i) {
      var S = BUF.set; if (!S || i < 0 || i >= S.files.length || S.busy) return; var st = ElecUI.state, keep = st.cap ? ElecUI.collect() : null, hadRes = !!(st.res && !st.res.error);
      S.busy = 'Loading buffer ' + (i + 1) + '…'; bar();
      try {
        var it = S.item; it.cap = { channels: [], dt: 1 }; it.base = []; st.cap = null; st.res = null; // let the previous buffer go before reading the next
        var cap = await BUF.readCap(S.files[i]); cap.fileName = S.files[i].name; it.cap = cap; it.base = cap.channels.slice(); it.file = S.files[i]; S.idx = i;
        it.name = S.name + ' · buffer ' + (i + 1) + ' of ' + S.files.length;
        EL.activate(itemIdx()); if (keep) ElecUI.apply(keep); if (hadRes || S.autoRun) ElecUI.run();
      } catch (e) { var er = $('e_err'); er.textContent = 'Could not read ' + S.files[i].name + ': ' + (e.message || e); er.classList.remove('hide'); }
      S.busy = null; bar(); CapBar.refresh(9);
    };
    BUF.openSet = async function (list) {
      var files = Array.prototype.slice.call(list || []).sort(NAT); if (!files.length) return;
      if (files.length === 1) return EL.addFile(files[0]);
      if (BUF.set) { var old = itemIdx(); if (old >= 0) EL.remove(old); }
      var S = BUF.set = { files: files, idx: -1, name: setName(files), busy: null, autoRun: false };
      S.item = { file: files[0], cap: null, base: [], name: S.name, bufSet: S }; BUF.rows = null; $('e_bufTrend').classList.add('hide'); $('e_bufTrend').innerHTML = ''; $('e_bufSel').innerHTML = '';
      S.item.cap = { channels: [], dt: 1 }; EL.items.push(S.item); // placeholder until buffer 1 is read
      await BUF.show(0);
    };
    var COLS = { can: [['bitrate', 'kbit/s', 1e-3, 0], ['frames', '', 1, 0], ['crcOk', '', 1, -1], ['busLoad', '%', 1, 1], ['domPct', '%', 1, 1], ['domH', 'V', 1, 2], ['domL', 'V', 1, 2], ['domDiff', 'V', 1, 2], ['recH', 'V', 1, 2], ['recL', 'V', 1, 2], ['noiseD', 'mV', 1e3, 0], ['ringMin', 'V', 1, 2], ['ringMax', 'V', 1, 2], ['ringReb', '%', 1, 1], ['riseOv', 'V', 1, 2]] };
    BUF.checkAll = async function () {
      var S = BUF.set; if (!S || S.busy) return; var setup = ElecUI.collect(), rows = [];
      for (var i = 0; i < S.files.length; i++) {
        S.busy = 'Checking buffer ' + (i + 1) + ' of ' + S.files.length + '…'; bar(); await new Promise(function (r) { setTimeout(r, 0); });
        var row = { b: i, name: S.files[i].name };
        try { var cap = i === S.idx && S.item.cap ? S.item.cap : await BUF.readCap(S.files[i]); var r = ELEC.analyze(cap, setup); cap = null;
          if (r.error) row.err = r.error; else { row.sum = {}; r.summary.forEach(function (m) { row.sum[m.key] = m; }); row.warn = r.flags.filter(function (f) { return f.level === 'warn' || f.level === 'bad'; }).map(function (f) { return f.text; }); }
        } catch (e) { row.err = e.message || String(e); }
        rows.push(row);
      }
      S.busy = null; BUF.rows = rows; BUF.mode = setup.mode; renderTrend(); bar();
    };
    function renderTrend() {
      var rows = BUF.rows, box = $('e_bufTrend'); if (!rows) return; var mode = BUF.mode, cols = COLS[mode];
      if (!cols) { var first = rows.filter(function (r) { return r.sum; })[0]; cols = first ? Object.keys(first.sum).filter(function (k) { return typeof first.sum[k].value === 'number'; }).slice(0, 10).map(function (k) { return [k, first.sum[k].unit, 1, 3]; }) : []; }
      var med = {}; cols.forEach(function (c) { var v = rows.map(function (r) { return r.sum && r.sum[c[0]] ? r.sum[c[0]].value : null; }).filter(function (x) { return typeof x === 'number' && isFinite(x); }).sort(function (a, b) { return a - b; }); med[c[0]] = v.length ? v[v.length >> 1] : null; });
      var lab = function (c) { var m = rows.map(function (r) { return r.sum && r.sum[c[0]]; }).filter(Boolean)[0]; return esc((m && m.label) || c[0]) + (c[1] ? ' (' + esc(c[1]) + ')' : ''); };
      var h = '<table class="e-tab e-trend"><thead><tr><th>Buffer</th>' + cols.map(function (c) { return '<th>' + lab(c) + '</th>'; }).join('') + '<th>Warnings</th></tr></thead><tbody>';
      rows.forEach(function (r) {
        h += '<tr data-b="' + r.b + '"' + (r.b === (BUF.set && BUF.set.idx) ? ' class="cur"' : '') + ' title="' + esc(r.name) + ' — click to open this buffer"><td>' + (r.b + 1) + '</td>';
        if (r.err) { h += '<td colspan="' + (cols.length + 1) + '" class="flag">' + esc(r.err) + '</td></tr>'; return; }
        cols.forEach(function (c) { var m = r.sum[c[0]], v = m ? m.value : null, txt, dev = false;
          if (typeof v === 'number' && isFinite(v)) { txt = c[3] < 0 ? String(v) : (v * c[2]).toFixed(c[3]); var md = med[c[0]]; dev = md != null && Math.abs(v - md) > Math.max(Math.abs(md) * 0.1, c[1] === 'V' ? 0.1 : c[1] === '%' ? 3 : 0); } else txt = v == null ? '—' : esc(v);
          h += '<td class="num' + (dev ? ' dev' : '') + '"' + (dev ? ' title="more than 10 % away from the median of all buffers"' : '') + '>' + txt + '</td>'; });
        h += '<td>' + (r.warn.length ? esc(r.warn.length + ': ' + r.warn[0].slice(0, 90)) : 'none') + '</td></tr>';
      });
      h += '</tbody></table><div class="hint">Shaded cells are more than 10 % away from the median of all buffers (and beyond 0.1 V or 3 points for volts and percentages). Click a row to open that buffer.</div>';
      box.innerHTML = h; box.classList.remove('hide');
    }
    $('e_bufFiles').addEventListener('change', function () { var fs = Array.prototype.slice.call(this.files); this.value = ''; BUF.openSet(fs); });
    $('e_bufPrev').onclick = function () { if (BUF.set) BUF.show(BUF.set.idx - 1); };
    $('e_bufNext').onclick = function () { if (BUF.set) BUF.show(BUF.set.idx + 1); };
    $('e_bufSel').onchange = function () { if (BUF.set) BUF.show(+this.value); };
    $('e_bufAll').onclick = function () { BUF.checkAll(); };
    $('e_bufTrend').onclick = function (ev) { var tr = ev.target.closest('tr[data-b]'); if (tr && BUF.set) BUF.show(+tr.dataset.b); };
    // keep the bar in step with the capture bar: switching to another capture hides it; removing the set forgets it
    var act0 = EL.activate; EL.activate = function (i) { var r = act0.apply(this, arguments); bar(); return r; };
    var rem0 = EL.remove; EL.remove = function (i) { var it = EL.items[i]; if (it && BUF.set && it === BUF.set.item) { BUF.set = null; BUF.rows = null; $('e_bufTrend').innerHTML = ''; } var r = rem0.apply(this, arguments); bar(); return r; };
    BUF.bar = bar;
  })();

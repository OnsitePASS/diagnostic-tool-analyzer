/* ===== DTA 2.5 · spectrum-ui.js — reusable Spectrum card + Order Spectrum card =====
   SpectrumCard.mount(el, { getChannels: () => [{key,name,data,fs,t0}], getWindow: () => [tA,tB] | null, windowLabel, bands:[{lo,hi,label}], rpm: () => number })
     → { refresh(), run() }       FFT magnitude (dB / linear), spectrogram, labelled peak list, window choice shown; Welch; Web Worker.
   OrderSpectrumCard.mount(el, { getCkpResult: () => CKP.analyze() result, getCylinders: () => n })
     → { refresh() }              crank-speed order spectrum (0.5, 1, 1.5 … orders), half-order imbalance flag (cross-check Power Balance).
   Needs DSP + SPEC. Styling follows the app (.card/.row/.hint/.note/table). */
(function () {
  'use strict';
  function el(tag, attrs, html) { var e = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fin(x) { return typeof x === 'number' && isFinite(x); }
  function fmtHz(f) { return f >= 1e6 ? (f / 1e6).toFixed(3) + ' MHz' : f >= 1e3 ? (f / 1e3).toFixed(f >= 1e5 ? 1 : 2) + ' kHz' : f.toFixed(f < 10 ? 2 : 1) + ' Hz'; }
  function canvasCtx(cv) { var r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = Math.max(240, Math.round(r.width || cv.parentNode.clientWidth || 600)), h = +cv.getAttribute('height') || 200; cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + 'px'; var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g: g, w: w, h: h }; }
  function ticks(a, b, n) { var s = b - a, st = Math.pow(10, Math.floor(Math.log10(s / n))), e = s / n / st; st *= e > 5 ? 10 : e > 2 ? 5 : e > 1 ? 2 : 1; var o = []; for (var v = Math.ceil(a / st) * st; v <= b + 1e-9 * s; v += st) o.push(+v.toPrecision(10)); return o; }
  var css = '.sc-wrap .row select,.sc-wrap .row input{padding:3px 6px;border:1px solid var(--line,#d6dde4);border-radius:6px;background:#fff}.sc-wrap canvas{display:block;width:100%}.sc-seg{display:inline-flex;border:1px solid #b9c4ce;border-radius:6px;overflow:hidden}.sc-seg span{padding:3px 9px;font-size:12px;cursor:pointer}.sc-seg span.on{background:var(--acc2,#2f8fff);color:#fff}.sc-bar{fill:#2f8fff}.sc-flag{color:#a15c00}';
  function addCss() { if (!document.getElementById('scCss')) { var s = el('style', { id: 'scCss' }); s.textContent = css; document.head.appendChild(s); } }
  function lineChart(cv, f, y, o) {
    var c = canvasCtx(cv), g = c.g, W = c.w, H = c.h, L = 52, R = 10, T = 8, B = 24, fmin = o.fmin, fmax = o.fmax, logx = o.logx;
    var X = function (v) { return logx ? L + (Math.log10(Math.max(v, fmin)) - Math.log10(fmin)) / (Math.log10(fmax) - Math.log10(fmin)) * (W - L - R) : L + (v - fmin) / (fmax - fmin) * (W - L - R); };
    var mn = Infinity, mx = -Infinity; for (var i = 0; i < f.length; i++) if (f[i] >= fmin && f[i] <= fmax && fin(y[i])) { if (y[i] < mn) mn = y[i]; if (y[i] > mx) mx = y[i]; }
    if (o.db) { mn = Math.max(mn, mx - (o.range || 100)); } else mn = 0; var pad = (mx - mn) * 0.05 || 1; mx += pad; if (o.db) mn -= pad;
    var Y = function (v) { return T + (1 - (v - mn) / (mx - mn)) * (H - T - B); };
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.font = '10.5px sans-serif'; g.fillStyle = '#5d6b78'; g.strokeStyle = '#eef1f4';
    var xt = logx ? [1, 2, 5].reduce(function (a, m) { for (var d = Math.floor(Math.log10(fmin)); d <= Math.ceil(Math.log10(fmax)); d++) { var v = m * Math.pow(10, d); if (v >= fmin && v <= fmax) a.push(v); } return a; }, []).sort(function (a, b) { return a - b; }) : ticks(fmin, fmax, Math.floor((W - L - R) / 80));
    xt.forEach(function (v) { var p = X(v); g.beginPath(); g.moveTo(p, T); g.lineTo(p, H - B); g.stroke(); g.textAlign = 'center'; g.fillText(fmtHz(v).replace(/\.0+ /, ' '), p, H - B + 13); });
    ticks(mn, mx, 5).forEach(function (v) { var p = Y(v); g.beginPath(); g.moveTo(L, p); g.lineTo(W - R, p); g.stroke(); g.textAlign = 'right'; g.fillText(+v.toPrecision(4) + '', L - 4, p + 3); });
    g.save(); g.translate(11, T + (H - T - B) / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText(o.db ? 'dB (re 1 unit)' : 'amplitude', 0, 0); g.restore();
    (o.bands || []).forEach(function (b) { if (b.hi < fmin || b.lo > fmax) return; g.fillStyle = 'rgba(122,61,184,.07)'; g.fillRect(X(Math.max(b.lo, fmin)), T, X(Math.min(b.hi, fmax)) - X(Math.max(b.lo, fmin)), H - T - B); });
    g.save(); g.beginPath(); g.rect(L, T, W - L - R, H - T - B); g.clip(); g.strokeStyle = '#0b5cad'; g.lineWidth = 1.2; g.beginPath();
    var lastPx = -1, cmin = Infinity, cmax = -Infinity, started = false;
    for (i = 0; i < f.length; i++) { if (f[i] < fmin || f[i] > fmax || !fin(y[i])) continue; var px = Math.round(X(f[i])); if (px !== lastPx && lastPx >= 0) { if (!started) { g.moveTo(lastPx, Y(cmax)); started = true; } g.lineTo(lastPx, Y(cmax)); g.lineTo(lastPx, Y(cmin)); cmin = Infinity; cmax = -Infinity; } lastPx = px; cmin = Math.min(cmin, y[i]); cmax = Math.max(cmax, y[i]); }
    g.stroke();
    var boxes = []; (o.peaks || []).forEach(function (p, k) { var v = o.db ? p.db : p.mag; if (p.f < fmin || p.f > fmax) return; g.fillStyle = '#b42318'; g.beginPath(); g.arc(X(p.f), Y(v), 3, 0, 7); g.fill(); var lab = String(k + 1), lx = X(p.f) + 4, ly = Y(v) - 5; if (k < 6) lab += ': ' + fmtHz(p.f); var lw = g.measureText(lab).width; var hit = boxes.some(function (b) { return lx < b[0] + b[2] && lx + lw > b[0] && Math.abs(ly - b[1]) < 12; }); if (hit) { lab = String(k + 1); lw = g.measureText(lab).width; hit = boxes.some(function (b) { return lx < b[0] + b[2] && lx + lw > b[0] && Math.abs(ly - b[1]) < 12; }); } if (!hit) { boxes.push([lx, ly, lw + 3]); g.fillStyle = '#17202a'; g.textAlign = 'left'; g.fillText(lab, lx, ly); } });
    g.restore(); g.strokeStyle = '#c9d2db'; g.strokeRect(L, T, W - L - R, H - T - B);
  }
  function heat(cv, sg, fmax, t0) {
    var c = canvasCtx(cv), g = c.g, W = c.w, H = c.h, L = 52, R = 10, T = 8, B = 24, nf = sg.nf, kmax = Math.min(nf, Math.ceil(fmax / (sg.f[1] || 1)) + 1), mx = -Infinity;
    for (var i = 0; i < sg.data.length; i++) if (sg.data[i] > mx) mx = sg.data[i];
    var mn = mx - 80, img = g.createImageData(W - L - R, H - T - B), iw = img.width, ih = img.height;
    for (var x = 0; x < iw; x++) { var j = Math.min(sg.nt - 1, Math.floor(x / iw * sg.nt)); for (var y = 0; y < ih; y++) { var k = Math.min(kmax - 1, Math.floor((1 - y / ih) * kmax)), v = (sg.data[j * nf + k] - mn) / (mx - mn); v = Math.max(0, Math.min(1, v)); var p = (y * iw + x) * 4; img.data[p] = Math.round(255 * Math.min(1, v * 1.8)); img.data[p + 1] = Math.round(255 * Math.max(0, v * 1.6 - 0.6)); img.data[p + 2] = Math.round(120 * (1 - v) + 40); img.data[p + 3] = 255; } }
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.putImageData(img, L * (window.devicePixelRatio || 1) / (window.devicePixelRatio || 1), T); 
    g.font = '10.5px sans-serif'; g.fillStyle = '#5d6b78'; g.textAlign = 'right'; ticks(0, fmax, 4).forEach(function (v) { var py = T + (1 - v / fmax) * ih; g.fillText(fmtHz(v).replace(/\.0+ /, ' '), L - 3, py + 3); });
    g.textAlign = 'center'; var tE = sg.t[sg.nt - 1]; ticks(0, tE, 6).forEach(function (v) { g.fillText(((t0 + v) * 1e3).toFixed(1), L + v / tE * iw, H - B + 13); }); g.textAlign = 'right'; g.fillText('ms', W - R, H - 2);
    g.strokeStyle = '#c9d2db'; g.strokeRect(L, T, iw, ih);
  }

  /* ---------------- Spectrum card ---------------- */
  window.SpectrumCard = { mount: function (host, opts) {
    addCss(); opts = opts || {}; host.classList.add('sc-wrap');
    host.innerHTML = '<div class="row"><label>Channel <select class="sc-ch"></select></label><label>Window <select class="sc-win"><option value="sel">' + esc(opts.windowLabel || 'Selected window') + '</option><option value="all">Whole capture</option><option value="custom">From / to (ms)</option></select></label><span class="sc-cust" style="display:none"><input class="sc-a" type="number" step="0.1" style="width:80px"> – <input class="sc-b" type="number" step="0.1" style="width:80px"> ms</span></div>' +
      '<div class="row"><label>Window shape <select class="sc-wf"><option value="hann">Hann (general)</option><option value="flattop">Flat-top (accurate amplitude)</option><option value="rect">Rectangular (short event)</option></select></label><label><input type="checkbox" class="sc-welch" checked> Average segments (Welch)</label><label>Segment <select class="sc-nfft"><option value="0">auto</option><option>1024</option><option>4096</option><option>16384</option><option>65536</option></select></label>' +
      '<span class="sc-seg sc-scale"><span data-v="db" class="on">dB</span><span data-v="lin">Linear</span></span><label>Max freq <input class="sc-fmax" type="number" style="width:90px" placeholder="auto"> Hz</label><label><input type="checkbox" class="sc-log"> log axis</label><button class="sc-run">Compute</button></div>' +
      '<div class="note sc-info">Pick a channel and press Compute.</div><canvas class="sc-plot" height="230"></canvas><div class="hint" style="margin:6px 0 2px">Spectrogram (frequency over time)</div><canvas class="sc-sg" height="160"></canvas><div class="tablewrap" style="max-height:220px;margin-top:8px"><table class="sc-peaks"></table></div>';
    var q = function (c) { return host.querySelector(c); }, last = null, scale = 'db';
    q('.sc-win').onchange = function () { q('.sc-cust').style.display = this.value === 'custom' ? '' : 'none'; };
    q('.sc-scale').onclick = function (e) { var s = e.target.closest('span[data-v]'); if (!s) return; Array.prototype.forEach.call(this.children, function (c) { c.classList.toggle('on', c === s); }); scale = s.dataset.v; draw(); };
    q('.sc-log').onchange = draw; q('.sc-fmax').onchange = draw; q('.sc-run').onclick = run;
    function refresh() { var chs = opts.getChannels(), sel = q('.sc-ch'), cur = sel.value; sel.innerHTML = chs.map(function (c) { return '<option value="' + esc(c.key) + '">' + esc(c.name || c.key) + '</option>'; }).join(''); if (chs.some(function (c) { return c.key === cur; })) sel.value = cur; else if (opts.defaultKey) sel.value = opts.defaultKey(); }
    function run() {
      var chs = opts.getChannels(), ch = chs.find(function (c) { return c.key === q('.sc-ch').value; }) || chs[0]; if (!ch) return;
      var w = q('.sc-win').value, a = 0, b = ch.data.length, t0 = ch.t0 || 0;
      if (w === 'sel' && opts.getWindow && opts.getWindow()) { var ww = opts.getWindow(); a = Math.max(0, Math.floor((ww[0] - t0) * ch.fs)); b = Math.min(ch.data.length, Math.ceil((ww[1] - t0) * ch.fs)); }
      if (w === 'custom') { var ca = parseFloat(q('.sc-a').value), cb = parseFloat(q('.sc-b').value); if (fin(ca) && fin(cb) && cb > ca) { a = Math.max(0, Math.floor((ca / 1e3 - t0) * ch.fs)); b = Math.min(ch.data.length, Math.ceil((cb / 1e3 - t0) * ch.fs)); } }
      if (b - a < 64) { q('.sc-info').textContent = 'Window too short (needs at least 64 samples).'; return; }
      var x = ch.data.subarray ? ch.data.subarray(a, b) : ch.data.slice(a, b), nf = +q('.sc-nfft').value, welch = q('.sc-welch').checked;
      q('.sc-info').textContent = 'Computing ' + (b - a).toLocaleString() + ' samples…';
      var o = { window: q('.sc-wf').value, average: welch ? 'welch' : 'none', bands: opts.bands, rpm: opts.rpm ? opts.rpm() : null };
      if (nf) o.nfft = nf;
      SPEC.run(x, ch.fs, o).then(function (r) { last = { r: r, ch: ch, a: a, b: b, t0: t0 + a / ch.fs }; draw(); }).catch(function (e) { q('.sc-info').textContent = 'Spectrum failed: ' + e.message; });
    }
    function draw() {
      if (!last) return; var r = last.r, fmaxIn = parseFloat(q('.sc-fmax').value), fmax = fin(fmaxIn) && fmaxIn > 0 ? Math.min(fmaxIn, r.fs / 2) : r.fs / 2, logx = q('.sc-log').checked, fmin = logx ? Math.max(r.df, 1) : 0;
      var WN = { hann: 'Hann', flattop: 'Flat-top', rect: 'Rectangular' };
      q('.sc-info').innerHTML = '<b>' + esc(last.ch.name || last.ch.key) + '</b> · ' + ((last.b - last.a) / last.ch.fs * 1e3).toFixed(2) + ' ms window (' + (last.b - last.a).toLocaleString() + ' samples) · window shape <b>' + (WN[r.window] || r.window) + '</b> · ' + (r.nseg > 1 ? 'Welch average of ' + r.nseg + ' segments of ' + r.seg.toLocaleString() : 'single FFT') + ' · bin ' + fmtHz(r.df) + ', resolution ≈ ' + fmtHz(r.resolutionHz) + ' · ' + (r.worker ? 'computed in a background worker' : 'computed inline') + ' (' + r.ms + ' ms)' + (r.interference ? ' · <span class="sc-flag">repeating interference at ' + fmtHz(r.interference.f) + '</span>' : '') + (r.note.length ? '<br>' + esc(r.note.join(' ')) : '');
      lineChart(q('.sc-plot'), r.f, scale === 'db' ? r.db : r.mag, { fmin: fmin, fmax: fmax, db: scale === 'db', logx: logx, peaks: r.peaks, bands: opts.bands });
      if (r.sg) heat(q('.sc-sg'), r.sg, fmax, last.t0);
      q('.sc-peaks').innerHTML = '<thead><tr><th>#</th><th>frequency</th><th>level dB</th><th>amplitude</th><th style="text-align:left">label</th></tr></thead><tbody>' + r.peaks.map(function (p, k) { return '<tr><td>' + (k + 1) + '</td><td>' + fmtHz(p.f) + '</td><td>' + p.db.toFixed(1) + '</td><td>' + (+p.mag.toPrecision(3)) + '</td><td style="text-align:left">' + esc(p.label || '') + '</td></tr>'; }).join('') + '</tbody>';
    }
    refresh();
    return { refresh: refresh, run: run, last: function () { return last; } };
  } };

  /* ---------------- Order Spectrum card (CKP CMP Firing) ---------------- */
  window.OrderSpectrumCard = { mount: function (host, opts) {
    addCss(); opts = opts || {}; host.classList.add('sc-wrap');
    host.innerHTML = '<div class="row"><label>Window <select class="os-win"><option value="steady">Steady window (same as Power Balance)</option><option value="all">Whole capture</option></select></label><label>Cylinders <input class="os-cyl" type="number" min="1" max="16" style="width:60px"></label><button class="os-run">Compute</button><span class="hint">Crank speed resampled every few crank degrees, FFT over whole 720° cycles.</span></div><div class="note os-info"></div><canvas class="os-plot" height="240"></canvas><div class="tablewrap" style="max-height:200px;margin-top:8px"><table class="os-tab"></table></div>';
    var q = function (c) { return host.querySelector(c); };
    q('.os-run').onclick = refresh;
    function refresh() {
      var res = opts.getCkpResult && opts.getCkpResult(), cyl = +q('.os-cyl').value || (opts.getCylinders && opts.getCylinders()) || (res && res.cyl) || 0; if (!q('.os-cyl').value && cyl) q('.os-cyl').value = cyl;
      var o = SPEC.orderFromCkp(res, { window: q('.os-win').value, cylinders: cyl });
      if (!o.ok) { q('.os-info').className = 'note warn os-info'; q('.os-info').textContent = o.text; return o; }
      q('.os-info').className = 'note os-info' + (o.flag ? ' warn' : '');
      q('.os-info').innerHTML = '<b>' + esc(o.text) + '</b><br>' + o.cycles + ' engine cycles · ' + o.teeth + ' teeth · ' + esc(o.window) + ' · mean ' + (o.meanRpm || 0).toFixed(0) + ' RPM · speed drift removed (' + o.detrend + ').' + (o.order1Note ? '<br>' + esc(o.order1Note) : '') + '<br><span class="hint">On a 4-stroke engine each cylinder fires once per 720°, so a single weak or strong cylinder adds speed ripple at half-orders (0.5, 1.5, 2.5…). Even cylinders put the energy at the firing order (cylinders ÷ 2). Use it to cross-check the Power Balance bars.</span>';
      var c = canvasCtx(q('.os-plot')), g = c.g, W = c.w, H = c.h, L = 52, R = 10, T = 10, B = 26, maxO = o.orders[o.orders.length - 1], mx = Math.max.apply(null, o.mag) * 1.12 || 1;
      var X = function (v) { return L + v / (maxO + 0.25) * (W - L - R); }, Y = function (v) { return T + (1 - v / mx) * (H - T - B); };
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.font = '10.5px sans-serif'; g.fillStyle = '#5d6b78'; g.strokeStyle = '#eef1f4';
      ticks(0, mx, 5).forEach(function (v) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke(); g.textAlign = 'right'; g.fillText(+v.toPrecision(3) + '', L - 4, Y(v) + 3); });
      g.save(); g.translate(11, T + (H - T - B) / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText('RPM ripple amplitude', 0, 0); g.restore();
      g.strokeStyle = '#c3ccd6'; g.lineWidth = 1; g.beginPath(); o.orders.forEach(function (or, k) { var px = X(or); g.moveTo(px, Y(0)); g.lineTo(px, Y(o.mag[k])); }); g.stroke();
      var bw = Math.max(4, (W - L - R) / (maxO * 2 + 1) * 0.5);
      o.halfOrders.concat(o.fullOrders).forEach(function (p) { if (!fin(p.mag)) return; var half = Math.abs(p.order - Math.round(p.order)) > 0.1, fire = p.order === o.firingOrder; g.fillStyle = fire ? '#0f7b3f' : half ? (o.strongHalf.some(function (s) { return s.order === p.order; }) ? '#d97706' : '#f3c27a') : '#2f8fff'; g.fillRect(X(p.order) - bw / 2, Y(p.mag), bw, Y(0) - Y(p.mag)); g.textAlign = 'center'; g.fillStyle = '#5d6b78'; g.fillText(String(p.order), X(p.order), H - B + 13); });
      if (o.floor) { g.strokeStyle = '#b42318'; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(L, Y(o.floor * 4)); g.lineTo(W - R, Y(o.floor * 4)); g.stroke(); g.setLineDash([]); g.fillStyle = '#b42318'; g.textAlign = 'right'; g.fillText('4× noise floor', W - R - 2, Y(o.floor * 4) - 3); }
      g.textAlign = 'right'; g.fillStyle = '#5d6b78'; g.fillText('engine order (per crank revolution)', W - R, H - 2);
      g.textAlign = 'left'; [['#0f7b3f', 'firing order'], ['#2f8fff', 'whole orders'], ['#d97706', 'strong half-order'], ['#f3c27a', 'half-order']].forEach(function (lg, k) { g.fillStyle = lg[0]; g.fillRect(L + 8 + k * 120, T + 2, 10, 10); g.fillStyle = '#17202a'; g.fillText(lg[1], L + 22 + k * 120, T + 11); });
      g.strokeStyle = '#c9d2db'; g.strokeRect(L, T, W - L - R, H - T - B);
      q('.os-tab').innerHTML = '<thead><tr><th>order</th><th>RPM ripple</th><th>% of firing order</th><th style="text-align:left">meaning</th></tr></thead><tbody>' + o.halfOrders.concat(o.fullOrders).sort(function (a, b) { return a.order - b.order; }).filter(function (p) { return p.order <= Math.max(cyl, 4); }).map(function (p) { var half = Math.abs(p.order - Math.round(p.order)) > 0.1; return '<tr><td>' + p.order + '</td><td>' + (fin(p.mag) ? p.mag.toFixed(2) : '—') + '</td><td>' + (o.firingMag ? Math.round(p.mag / o.firingMag * 100) + '%' : '—') + '</td><td style="text-align:left">' + (p.order === o.firingOrder ? 'firing pulses (normal)' : half ? 'once per 720° — one cylinder different from the rest' : p.order === 1 ? 'once per revolution' : '') + '</td></tr>'; }).join('') + '</tbody>';
      return o;
    }
    return { refresh: refresh };
  } };
})();

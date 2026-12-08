  /* ======================= DTA 2.4.0 · Phase E: teaching animations (26, 31, 33, 34, 37-9) =======================
     One canvas player: play / pause / speed / Explain. Uses the loaded capture's wheel and RPM when it is valid, otherwise a
     clearly labeled DEMO (illustration only, not your data). */
  (function () {
    var css = document.createElement('style'); css.textContent = '#dtaAnim{position:fixed;inset:0;z-index:97;background:rgba(10,18,26,.55);display:flex;align-items:center;justify-content:center}#dtaAnim.hide{display:none}#dtaAnim .box{background:#fff;border-radius:12px;padding:14px 16px;width:min(860px,96vw);box-shadow:0 10px 30px rgba(0,0,0,.35)}#dtaAnim canvas{width:100%;height:auto;background:#f7f9fb;border-radius:8px;display:block}#dtaAnim .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px}#dtaAnim .src{font-size:12px;font-weight:700;padding:2px 8px;border-radius:5px}#dtaAnim .src.demo{background:#fff3d6;color:#8a5a00}#dtaAnim .src.real{background:#dcf5e5;color:#0f7b3f}#dtaAnimEx{font-size:13px;line-height:1.45;background:#f3f7fb;border-radius:8px;padding:8px 10px;margin-top:8px}';
    document.head.appendChild(css);
    var el = document.createElement('div'); el.id = 'dtaAnim'; el.className = 'hide noprint';
    el.innerHTML = '<div class="box" role="dialog" aria-modal="true"><div style="display:flex;align-items:center;gap:8px"><h3 id="dtaAnimT" style="margin:0;flex:1"></h3><span id="dtaAnimSrc" class="src"></span></div><canvas id="dtaAnimC" width="1640" height="720"></canvas>' +
      '<div class="row"><button type="button" id="dtaAnimPlay" class="dta-pri">\u275a\u275a Pause</button><label>Speed <select id="dtaAnimSp"><option value="0.25">\u00bc\u00d7</option><option value="0.5" selected>\u00bd\u00d7</option><option value="1">1\u00d7</option><option value="2">2\u00d7</option></select></label><span id="dtaAnimExtra"></span><span style="flex:1"></span><button type="button" id="dtaAnimExp">Explain</button><button type="button" id="dtaAnimX">Close</button></div><div id="dtaAnimEx" class="hide"></div></div>';
    document.body.appendChild(el);
    var A = window.DTAAnim = { kind: null, playing: true, t: 0, raf: 0, last: 0 };
    var TXT = {
      tooth: ['Per-tooth RPM & acceleration across 720\u00b0', 'The crank wheel spins past the sensor. Each tooth that passes lights up; the time between two teeth gives that tooth\u2019s RPM (popping up next to the sensor). When a tooth takes longer than the one before, the crank is slowing (red arrow \u2014 a cylinder is compressing). When it takes less time, the crank is speeding up (green arrow \u2014 a cylinder fired). The cursor on the chart walks over the 720\u00b0 cycle: turn 1 and turn 2 of the crank make one full engine cycle.'],
      cam: ['Cam-to-Crank correlation', 'The cam turns at half crank speed, so it goes around once every two crank turns (720\u00b0). Each time the cam lobe edge passes its sensor, the app notes where the crank is at that instant and drops a marker on the 720\u00b0 chart. If the markers land in the same place every cycle, cam and crank are in step. With VVT on, the blue band shows where the phaser is allowed to move the cam.'],
      camoffset: ['Cylinder #1 sync: Cam edge + offset', 'The cam falling edge lights up. From that point the app sweeps the offset (the purple arc) forward around the crank to TDC #1. On a 6.0L the CMP crossing is TDC #7, so the offset to TDC #1 is about 540\u00b0. Note: the falling edge of a digital CMP-O and the zero crossing of an analog CMP are not always the same point \u2014 use the same kind of edge the offset was measured on.'],
      manual: ['Cylinder #1 sync: Manual TDC #1 angle', 'The crank wheel turns through the 720\u00b0 cycle. The TDC #1 mark sits at the angle in the number box \u2014 change the number and the mark moves live. Use this when you know the TDC #1 position from service info or another tool.'],
      firesync: ['Cylinder #1 sync: Firing Sync channel', 'A clamp on cylinder 1\u2019s coil or injector gives one pulse per engine cycle. Right after that pulse the crank speed dips as cylinder 1 compresses \u2014 that next speed dip is TDC #1. Recommended: it needs no offsets.'],
      rot: ['Rotation Overlay & Sync Drift', 'Like a timing light: every time the cam edge comes around, the app takes a picture of the crank teeth right around it and stacks the pictures. If the wheel and cam are locked together the teeth line up every time (one sharp stack). If a reluctor wheel shifts or a chain jumps, that rotation\u2019s teeth land somewhere else and show up red; the dot timeline on the right shows how far off each cycle was.']
    };
    function src() { var r = typeof K !== 'undefined' && K.res; if (state.tab === 2 && r && !r.error && r.wheel && isFinite(r.speed && r.speed.idleMedian)) return { real: true, teeth: r.wheel.teeth, missing: r.wheel.missing, rpm: r.speed.idleMedian, label: 'From your capture: ' + r.wheel.label + ' at ' + Math.round(r.speed.idleMedian) + ' RPM (slowed down; the ripple shape is an illustration)' }; return { real: false, teeth: 60, missing: 2, rpm: 750, label: 'DEMO \u2014 illustration, not your data' }; }
    A.open = function (kind) {
      A.kind = kind; A.t = 0; A.playing = true; A.s = src(); $('dtaAnimT').textContent = TXT[kind][0]; $('dtaAnimEx').textContent = TXT[kind][1]; $('dtaAnimEx').classList.add('hide');
      $('dtaAnimSrc').textContent = A.s.label; $('dtaAnimSrc').className = 'src ' + (A.s.real ? 'real' : 'demo'); $('dtaAnimPlay').textContent = '\u275a\u275a Pause';
      $('dtaAnimExtra').innerHTML = kind === 'manual' ? '<label>TDC #1 at <input id="dtaAnimTdc" type="number" step="5" value="' + ((+$('k_pbMan').value) || 90) + '" style="width:70px">\u00b0</label>' : kind === 'camoffset' ? '<label>Offset <input id="dtaAnimOff" type="number" step="5" value="' + ((+$('k_pbOff').value) || 540) + '" style="width:70px">\u00b0</label>' : '';
      el.classList.remove('hide'); cancelAnimationFrame(A.raf); A.last = performance.now(); A.raf = requestAnimationFrame(loop);
    };
    A.close = function () { el.classList.add('hide'); cancelAnimationFrame(A.raf); };
    $('dtaAnimX').onclick = A.close; el.addEventListener('click', function (ev) { if (ev.target === el) A.close(); });
    $('dtaAnimPlay').onclick = function () { A.playing = !A.playing; this.textContent = A.playing ? '\u275a\u275a Pause' : '\u25b6 Play'; };
    $('dtaAnimExp').onclick = function () { $('dtaAnimEx').classList.toggle('hide'); };
    function loop(now) { var dt = Math.min(0.1, (now - A.last) / 1000); A.last = now; if (A.playing) A.t += dt * (+$('dtaAnimSp').value); draw(); if (!el.classList.contains('hide')) A.raf = requestAnimationFrame(loop); }
    // engine model for the picture: crank angle over time with a small per-cylinder speed ripple (illustration)
    function ang(t) { return (t * 120) % 720; } // degrees of crank, slowed to 1/3 rev per second
    function rpmAt(a, cyl) { var ph = (a % (720 / cyl)) / (720 / cyl); return A.s.rpm * (1 + 0.03 * Math.sin(2 * Math.PI * ph - 0.6)); }
    function wheel(g, cx, cy, R, a, teeth, miss, hiTooth) {
      var P = 360 / teeth; g.save(); g.translate(cx, cy); g.rotate(-a * Math.PI / 180);
      for (var i = 0; i < teeth - miss; i++) { var th = i * P * Math.PI / 180; g.save(); g.rotate(th); g.fillStyle = i === hiTooth ? '#f0a020' : '#5d6b78'; g.fillRect(R - 2, -R * Math.PI / teeth * 0.45, 16, R * Math.PI / teeth * 0.9); g.restore(); }
      g.beginPath(); g.arc(0, 0, R, 0, 7); g.fillStyle = '#d6dde4'; g.fill(); g.strokeStyle = '#8795a1'; g.stroke(); g.fillStyle = '#14212e'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.fillText('crank', 0, 8); g.restore();
    }
    function draw() {
      var c = $('dtaAnimC'), g = c.getContext('2d'), W = c.width, H = c.height, k = A.kind, a = ang(A.t), teeth = A.s.teeth, miss = A.s.missing, P = 360 / teeth, cyl = 8;
      g.clearRect(0, 0, W, H); g.font = '22px sans-serif'; g.textAlign = 'left';
      var cx = 300, cy = 330, R = 190, rev = a % 360, tooth = Math.floor(((rev + 270) % 360) / P); wheel(g, cx, cy, R, rev, teeth, miss, tooth < teeth - miss ? tooth : -1);
      g.fillStyle = '#c0392b'; g.fillRect(cx - 14, cy - R - 58, 28, 40); g.fillStyle = '#14212e'; g.fillText('sensor', cx + 22, cy - R - 32);
      // chart area (720°)
      var x0 = 620, x1 = W - 40, y0 = 80, y1 = 560, X = function (d) { return x0 + (x1 - x0) * d / 720; };
      g.strokeStyle = '#c3ccd5'; g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.fillStyle = '#5d6b78'; [0, 180, 360, 540, 720].forEach(function (d) { g.fillText(d + '\u00b0', X(d) - 16, y1 + 28); }); g.fillText('turn 1', X(150), y0 - 14); g.fillText('turn 2', X(510), y0 - 14); g.beginPath(); g.moveTo(X(360), y0); g.lineTo(X(360), y1); g.stroke();
      if (k === 'tooth' || k === 'firesync') {
        var mn = A.s.rpm * 0.96, mx = A.s.rpm * 1.04, Y = function (r) { return y1 - (r - mn) / (mx - mn) * (y1 - y0); };
        g.strokeStyle = '#0b5cad'; g.lineWidth = 3; g.beginPath(); for (var d = 0; d <= a; d += P) { var yy = Y(rpmAt(d, cyl)); if (!d) g.moveTo(X(d), yy); else g.lineTo(X(d), yy); } g.stroke(); g.lineWidth = 1;
        var r0 = rpmAt(a, cyl), r1 = rpmAt(a + P, cyl), up = r1 > r0; g.fillStyle = '#14212e'; g.font = 'bold 30px sans-serif'; g.fillText(Math.round(r0) + ' RPM', cx + 40, cy - R - 70); g.font = '22px sans-serif';
        g.fillStyle = up ? '#0f7b3f' : '#d9472b'; g.beginPath(); var ax = cx + 230, ay = cy - 120; g.moveTo(ax, ay + (up ? -30 : 30)); g.lineTo(ax - 20, ay); g.lineTo(ax + 20, ay); g.fill(); g.fillText(up ? 'speeding up (power)' : 'slowing (compression)', ax - 90, ay + (up ? 64 : -44));
        g.strokeStyle = '#f0a020'; g.lineWidth = 3; g.beginPath(); g.moveTo(X(a), y0); g.lineTo(X(a), y1); g.stroke(); g.lineWidth = 1;
        if (k === 'firesync') { g.fillStyle = '#c0392b'; g.fillRect(X(20), y0 + 10, 8, 60); g.fillText('cyl 1 pulse', X(20) + 12, y0 + 40); var dip = 720 / cyl * 0.85; g.strokeStyle = '#14212e'; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(X(dip), y0); g.lineTo(X(dip), y1); g.stroke(); g.setLineDash([]); g.fillStyle = '#14212e'; g.fillText('next speed dip = TDC #1', X(dip) + 8, y1 - 20); }
        g.fillStyle = '#5d6b78'; g.fillText('per-tooth RPM across the 720\u00b0 cycle', x0 + 10, y0 + 28);
      } else {
        // cam lobe at half speed
        var ca = a / 2, ccx = 300, ccy = 120 + 0; g.save(); g.translate(ccx + 200, 600); g.rotate(-ca * Math.PI / 180); g.beginPath(); g.ellipse(0, 0, 70, 52, 0, 0, 7); g.fillStyle = '#e3dcf5'; g.fill(); g.strokeStyle = '#7a3db8'; g.stroke(); g.fillStyle = '#7a3db8'; g.fillRect(52, -10, 30, 20); g.restore(); g.fillStyle = '#7a3db8'; g.fillText('cam (half speed)', ccx + 120, 700);
        var edge = 85, lit = Math.abs(((a - edge + 720) % 720)) < 12; g.fillStyle = lit ? '#f0a020' : '#7a3db8'; g.fillRect(ccx + 290, 585, 24, 30);
        var cyc = Math.floor(A.t * 120 / 720); for (var q = 0; q <= Math.min(cyc, 8); q++) { var jitter = k === 'rot' && q === 5 ? 18 : Math.sin(q * 2.1) * 1.5; var yq = y0 + 40 + q * 50; if (q === cyc && a < edge) break; g.fillStyle = jitter > 10 ? '#d9472b' : '#0f7b3f'; g.beginPath(); g.arc(X(edge + jitter), yq, 9, 0, 7); g.fill(); g.fillStyle = '#5d6b78'; g.fillText('cycle ' + (q + 1), x0 + 8, yq + 7); }
        g.strokeStyle = '#7a3db8'; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(X(edge), y0); g.lineTo(X(edge), y1); g.stroke(); g.setLineDash([]);
        if (k === 'cam' && window.DTAVeh && (DTAVeh.get().vvt || {}).on) { g.fillStyle = 'rgba(47,143,255,.15)'; g.fillRect(X(edge), y0, X(edge + 30) - X(edge), y1 - y0); g.fillStyle = '#0b5cad'; g.fillText('VVT range', X(edge) + 4, y1 - 10); }
        if (k === 'camoffset') { var off = +(($('dtaAnimOff') || {}).value) || 540, sweep = Math.min(off, Math.max(0, (a - edge + 720) % 720)); g.strokeStyle = '#7a3db8'; g.lineWidth = 6; g.beginPath(); g.moveTo(X(edge), y1 - 30); g.lineTo(X(Math.min(720, edge + sweep)), y1 - 30); g.stroke(); g.lineWidth = 1; var td = (edge + off) % 720; g.fillStyle = '#14212e'; g.fillRect(X(td) - 2, y0, 4, y1 - y0); g.fillText('TDC #1 = cam edge + ' + off + '\u00b0 = ' + td + '\u00b0', X(Math.min(td, 560)) - 60, y1 - 44); }
        if (k === 'manual') { var tdc = +(($('dtaAnimTdc') || {}).value) || 0; tdc = ((tdc % 720) + 720) % 720; g.fillStyle = '#14212e'; g.fillRect(X(tdc) - 2, y0, 4, y1 - y0); g.fillText('TDC #1 at ' + tdc + '\u00b0', X(Math.min(tdc, 600)) + 6, y0 + 30); }
        g.strokeStyle = '#f0a020'; g.lineWidth = 3; g.beginPath(); g.moveTo(X(a), y0); g.lineTo(X(a), y1); g.stroke(); g.lineWidth = 1;
        g.fillStyle = '#5d6b78'; g.fillText(k === 'rot' ? 'where the cam edge landed each cycle (red = moved)' : 'cam edge position in the 720\u00b0 cycle', x0 + 10, y0 + 28 - 40 + 40 - 30);
      }
      if (!A.s.real) { g.fillStyle = 'rgba(138,90,0,.85)'; g.font = 'bold 26px sans-serif'; g.fillText('DEMO \u2014 illustration, not your data', 30, 36); }
    }
    // "?" button on the Per-tooth RPM & acceleration card (change 26)
    var h2 = document.querySelector('#k_pProf') && document.querySelector('#k_pProf').parentNode.querySelector('h2');
    if (h2) { var b = document.createElement('button'); b.type = 'button'; b.className = 'dta-q noprint'; b.id = 'k_profHow'; b.textContent = '?'; b.title = 'How per-tooth RPM works (animation)'; b.onclick = function () { A.open('tooth'); }; h2.insertBefore(b, h2.querySelector('.sp').nextSibling); }
  })();

/* ===== DTA 2.5 · Ignition Analysis page UI (ignition-ui.js) =====
   Mount: IgnUI.mount(document.getElementById('ig_root'), { readCaptureFile: ICP.readCaptureFile, vehicle: adapter? })
   Needs DSP (dsp.js), IGN (ignition-engine.js), SPEC + SpectrumCard (spectrum.js / spectrum-ui.js), ICP (engine.js reader).
   Vehicle record: uses window.DTAVeh (2.4.0 change 25) when present, else a localStorage adapter on the same key ('dta.vehicles.v1'). */
(function () {
  'use strict';
  var U = window.IgnUI = {};
  var COIL_COLORS = ['#1f6feb', '#d97706', '#0f9d58', '#b42318', '#7a3db8', '#0e7490', '#c026d3', '#4d7c0f'];
  var css = [
    '.ig-main{max-width:1500px;margin:0 auto;padding:14px;display:grid;grid-template-columns:minmax(300px,350px) minmax(0,1fr);gap:14px}',
    '@media (max-width:1000px){.ig-main{grid-template-columns:1fr}}',
    '.ig-drop{border:2px dashed #9fb2c4;border-radius:10px;padding:16px 10px;text-align:center;color:var(--mut);background:#fafcfe;cursor:pointer}.ig-drop.over{border-color:var(--acc2);background:#eaf3ff}',
    '.ig-q{border-radius:50%;width:19px;height:19px;padding:0;font-size:11px;line-height:17px;font-weight:700;color:var(--acc);border-color:#9fc0e6;background:#f2f7fd;text-transform:none;letter-spacing:0}',
    '.ig-status{font-size:12.5px;margin-top:8px;background:#f3f7fb;border:1px solid var(--line);border-radius:8px;padding:7px 9px}.ig-status .ok{color:var(--ok);font-weight:600}.ig-status .bad{color:var(--err);font-weight:600}',
    '.ig-status button{font-size:12px;padding:2px 7px;margin:4px 4px 0 0}',
    '.ig-list div{font-size:12.5px;padding:4px 0 4px 18px;position:relative;border-bottom:1px solid #eef1f4}.ig-list div:before{content:"";position:absolute;left:3px;top:9px;width:9px;height:9px;border-radius:50%;background:#9fb2c4}',
    '.ig-list .warn:before{background:#e0a100}.ig-list .err:before{background:var(--err)}.ig-list .ok:before{background:var(--ok)}.ig-list .info:before{background:#7aa7d9}',
    '.ig-seg{display:inline-flex;border:1px solid #b9c4ce;border-radius:6px;overflow:hidden;text-transform:none;letter-spacing:0;font-weight:500}.ig-seg span{padding:3px 9px;font-size:12px;cursor:pointer;color:var(--ink);background:#fff}.ig-seg span.on{background:var(--acc2);color:#fff}',
    '.ig .card h2 select,.ig .card h2 label{text-transform:none;letter-spacing:0;font-weight:500}',
    '.ig-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:4px;vertical-align:middle}.ig-dot.ok{background:var(--ok)}.ig-dot.watch{background:#e0a100}.ig-dot.info{background:#7aa7d9}.ig-dot.bad{background:var(--err)}',
    '.ig-record{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:6px 18px;margin-top:10px}.ig-record .sec{grid-column:1/-1;font-weight:650;border-bottom:1px solid var(--line);margin-top:6px;font-size:13px}',
    '.ig-record .r{display:flex;gap:6px;font-size:12.5px;align-items:baseline;border-bottom:1px dotted #e6eaee;padding:2px 0}.ig-record .r .k{color:var(--mut);flex:1}.ig-record .r .v{font-weight:600;font-variant-numeric:tabular-nums;text-align:right}',
    '.ig-tagm{font-size:10px;padding:0 4px;border-radius:3px;margin-left:3px;font-weight:600;text-transform:uppercase}.ig-tagm.measured{background:#e5f4ea;color:#0f7b3f}.ig-tagm.derived{background:#e8f0fb;color:#0b5cad}.ig-tagm.assumed{background:#fff4d6;color:#8a5a00}.ig-tagm.estimated{background:#f3e8ff;color:#6b21a8}.ig-tagm.cleaned{background:#e0f2fe;color:#075985}.ig-tagm.raw{background:#eef1f4;color:#4b5563}',
    '.ig-coils{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}.ig-coil{border:1px solid var(--line);border-radius:10px;padding:10px}.ig-coil h3{margin:0 0 6px;font-size:14px;display:flex;align-items:center;gap:8px}.ig-coil h3 input{font:inherit;font-weight:650;border:1px solid transparent;border-radius:4px;padding:1px 4px;width:150px}.ig-coil h3 input:hover{border-color:var(--line)}',
    '.ig-health{font-size:11px;font-weight:700;padding:2px 8px;border-radius:10px;margin-left:auto}.ig-health.Good{background:#e5f4ea;color:#0f7b3f}.ig-health.Watch{background:#fff4d6;color:#8a5a00}.ig-health.Replace{background:#fde8e8;color:#b42318}',
    '.ig-coil ul{margin:6px 0 0;padding-left:18px;font-size:12px}.ig-coil li.info{color:var(--mut)}',
    '.ig-evwrap{position:relative;height:320px;min-height:170px;min-width:320px;max-width:100%;padding:0 8px 8px 0;box-sizing:border-box;overflow:hidden}.ig-evwrap .ig-plot{position:relative}.ig-evgrip{position:absolute;z-index:4}.ig-evgrip.b{left:0;right:14px;bottom:0;height:8px;cursor:ns-resize}.ig-evgrip.r{top:0;bottom:14px;right:0;width:8px;cursor:ew-resize}.ig-evgrip.c{right:0;bottom:0;width:14px;height:14px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,#9fb2c4 50%,#9fb2c4 60%,transparent 60%,transparent 75%,#9fb2c4 75%,#9fb2c4 85%,transparent 85%)}.ig-evwrap:hover .ig-evgrip.b,.ig-evwrap:hover .ig-evgrip.r{background:rgba(31,111,235,.12)}.ig-cur{position:absolute;top:0;bottom:24px;width:1px;background:#b42318;pointer-events:none}.ig-cur.hide{display:none}',
    '.ig-modal{position:fixed;inset:0;background:rgba(15,25,35,.45);z-index:85;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:30px 10px}.ig-modal.hide{display:none}',
    '.ig-dlg{background:#fff;border-radius:12px;max-width:980px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.3)}.ig-dlgh{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--line)}.ig-dlgb{padding:14px 16px}',
    '.ig-f{display:grid;grid-template-columns:220px 1fr;gap:6px 14px;align-items:center;margin-bottom:10px}.ig-f>label{font-weight:600;font-size:13px}.ig-f .hint{grid-column:2}',
    '.ig-btns{display:flex;flex-wrap:wrap;gap:6px}.ig-btns button.on{background:var(--acc2);color:#fff;border-color:var(--acc2)}.ig-pic{display:flex;flex-direction:column;align-items:center;gap:3px;width:130px;font-size:12px}.ig-pic svg{width:110px;height:60px}',
    '.ig-chrow{display:grid;grid-template-columns:40px 130px 190px 120px 1fr;gap:8px;align-items:center;border-bottom:1px solid #eef1f4;padding:5px 0;font-size:12.5px}.ig-chrow canvas{width:130px;height:34px}',
    '.ig-empty{padding:40px 20px;text-align:center;color:var(--mut)}',
    '.ig table td.l,.ig table th.l{text-align:left}.ig table td.reason{text-align:left;white-space:normal;color:var(--mut);font-size:12px;min-width:220px}'
  ].join('\n');
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fin(x) { return typeof x === 'number' && isFinite(x); }
  function f(v, d, unit) { return fin(v) ? (+v).toFixed(d == null ? 2 : d) + (unit ? ' ' + unit : '') : '—'; }
  function tag(t) { return '<span class="ig-tagm ' + t + '">' + t + '</span>'; }

  /* ---------------- canvas plot helper ---------------- */
  function fitCanvas(cv) { var r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = Math.max(200, Math.round(r.width || cv.parentNode.clientWidth || 600)), h = +cv.getAttribute('height') || 200; if (cv.width !== w * dpr) { cv.width = w * dpr; cv.style.height = h + 'px'; } cv.height = h * dpr; var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g: g, w: w, h: h }; }
  function niceTicks(a, b, n) { var span = b - a; if (!(span > 0)) return [a]; var step = Math.pow(10, Math.floor(Math.log10(span / n))), e = span / n / step; step *= e > 5 ? 10 : e > 2 ? 5 : e > 1 ? 2 : 1; var out = []; for (var v = Math.ceil(a / step) * step; v <= b + 1e-9 * span; v += step) out.push(+v.toPrecision(12)); return out; }
  function plot(cv, cfg) {
    var c = fitCanvas(cv), g = c.g, W = c.w, H = c.h, L = cfg.padL || 48, R = (cfg.axes && cfg.axes.length > 1) ? 50 : 12, T = cfg.padT || (cfg.title ? 19 : 8), B = cfg.padB || 24; // 2.5.1: a title gets its own band above the plot
    g.clearRect(0, 0, W, H); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    var x0 = cfg.x0, x1 = cfg.x1, X = function (t) { return L + (t - x0) / (x1 - x0) * (W - L - R); };
    var axes = (cfg.axes || [{}]).map(function (a, k) { var mn = a.min, mx = a.max; if (!fin(mn) || !fin(mx)) { mn = Infinity; mx = -Infinity; (cfg.series || []).forEach(function (s) { if ((s.axis || 0) !== k || s.noScale) return; var i0 = Math.max(0, Math.floor((x0 - s.t0) / s.dt)), i1 = Math.min(s.y.length, Math.ceil((x1 - s.t0) / s.dt) + 1); for (var i = i0; i < i1; i++) { var v = s.y[i]; if (fin(v)) { if (v < mn) mn = v; if (v > mx) mx = v; } } }); if (!fin(mn)) { mn = 0; mx = 1; } var pad = (mx - mn) * 0.06 || 1; mn -= pad; mx += pad; } return { min: mn, max: mx, label: a.label || '', color: a.color || '#5d6b78', scale: a.scale || 1 }; });
    var Y = function (k, v) { var a = axes[k || 0]; return T + (1 - (v - a.min) / (a.max - a.min)) * (H - T - B); };
    // spans
    var spRow = [], spEnd = []; (cfg.spans || []).forEach(function (s) { g.fillStyle = s.color; g.fillRect(X(s.x0), T, Math.max(1, X(s.x1) - X(s.x0)), H - T - B); if (s.label) { g.font = '10.5px sans-serif'; var lx = X(s.x0) + 3, lw = g.measureText(s.label).width, rw = 0; while (spEnd[rw] != null && spEnd[rw] > lx) rw++; spEnd[rw] = lx + lw + 6; g.fillStyle = s.text || '#5d6b78'; g.fillText(s.label, lx, H - B - 5 - rw * 12); } });
    // grid + axes
    g.strokeStyle = '#eef1f4'; g.lineWidth = 1; g.font = '10.5px sans-serif'; g.fillStyle = '#5d6b78';
    var xt = niceTicks(x0, x1, Math.max(3, Math.floor((W - L - R) / 90))), xs = cfg.xScale || 1;
    xt.forEach(function (t) { var px = X(t); g.beginPath(); g.moveTo(px, T); g.lineTo(px, H - B); g.stroke(); g.textAlign = 'center'; g.fillText(+(t * xs).toPrecision(6) + '', px, H - B + 13); });
    if (cfg.xLabel) { g.textAlign = 'right'; g.fillText(cfg.xLabel, W - R, H - 2); }
    axes.forEach(function (a, k) { var yt = niceTicks(a.min, a.max, Math.max(2, Math.floor((H - T - B) / 40))); g.fillStyle = a.color; g.textAlign = k ? 'left' : 'right'; yt.forEach(function (v) { var py = Y(k, v); if (!k) { g.strokeStyle = '#eef1f4'; g.beginPath(); g.moveTo(L, py); g.lineTo(W - R, py); g.stroke(); } g.fillText(+(v * a.scale).toPrecision(4) + '', k ? W - R + 4 : L - 4, py + 3); }); g.save(); g.translate(k ? W - 8 : 10, T + (H - T - B) / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText(a.label, 0, 0); g.restore(); });
    g.save(); g.beginPath(); g.rect(L, T, W - L - R, H - T - B); g.clip();
    (cfg.series || []).forEach(function (s) {
      var k = s.axis || 0, i0 = Math.max(0, Math.floor((x0 - s.t0) / s.dt)), i1 = Math.min(s.y.length - 1, Math.ceil((x1 - s.t0) / s.dt)); if (i1 <= i0) return;
      g.strokeStyle = s.color || '#1f6feb'; g.globalAlpha = s.alpha == null ? 1 : s.alpha; g.lineWidth = s.width || 1.2; g.setLineDash(s.dash || []); g.beginPath();
      var npx = X(s.t0 + i1 * s.dt) - X(s.t0 + i0 * s.dt), per = (i1 - i0) / Math.max(1, npx);
      if (per > 3) { var cols = Math.ceil(npx); for (var cI = 0; cI < cols; cI++) { var a0 = Math.floor(i0 + cI * per), a1 = Math.min(i1, Math.floor(i0 + (cI + 1) * per)), mn = Infinity, mx = -Infinity; for (var i = a0; i <= a1; i++) { var v = s.y[i]; if (!fin(v)) continue; if (v < mn) mn = v; if (v > mx) mx = v; } if (!fin(mn)) continue; var px = X(s.t0 + a0 * s.dt); g.moveTo(px, Y(k, mn)); g.lineTo(px + 0.01, Y(k, mx)); } }
      else { var started = false; for (var j = i0; j <= i1; j++) { var vv = s.y[j]; if (!fin(vv)) { started = false; continue; } var pxx = X(s.t0 + j * s.dt), py = Y(k, vv); if (!started) { g.moveTo(pxx, py); started = true; } else g.lineTo(pxx, py); } }
      g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    });
    (cfg.lines || []).forEach(function (l) { g.strokeStyle = l.color || '#111'; g.lineWidth = l.width || 1.5; g.setLineDash(l.dash || []); g.beginPath(); g.moveTo(X(l.xa), Y(l.axis || 0, l.ya)); g.lineTo(X(l.xb), Y(l.axis || 0, l.yb)); g.stroke(); g.setLineDash([]); if (l.label) { g.fillStyle = l.color || '#111'; g.font = '11px sans-serif'; g.textAlign = 'left'; g.fillText(l.label, X(l.xb) + 4, Y(l.axis || 0, l.yb) - 3); } });
    (cfg.vlines || []).forEach(function (v) { g.strokeStyle = v.color || '#888'; g.lineWidth = v.width || 1; g.setLineDash(v.dash || [4, 3]); g.beginPath(); g.moveTo(X(v.x), T); g.lineTo(X(v.x), H - B); g.stroke(); g.setLineDash([]); if (v.label) { g.fillStyle = v.color || '#555'; g.font = '10.5px sans-serif'; g.textAlign = 'left'; g.fillText(v.label, X(v.x) + 3, T + 11 + (v.row || 0) * 12); } });
    (cfg.points || []).forEach(function (p) { g.fillStyle = p.color || '#111'; g.beginPath(); g.arc(X(p.x), Y(p.axis || 0, p.y), p.r || 3.5, 0, 7); g.fill(); if (p.label) { g.font = '11px sans-serif'; g.textAlign = p.align || 'left'; g.fillText(p.label, X(p.x) + (p.align === 'right' ? -6 : 6), Y(p.axis || 0, p.y) + (p.dy || -5)); } });
    g.restore();
    g.strokeStyle = '#c9d2db'; g.strokeRect(L, T, W - L - R, H - T - B);
    if (cfg.title) { g.fillStyle = '#17202a'; g.font = '600 11.5px sans-serif'; g.textAlign = 'left'; var tt = cfg.title, mw = W - L - R; while (tt.length > 3 && g.measureText(tt).width > mw) tt = tt.slice(0, -2); if (tt !== cfg.title) tt = tt.slice(0, -1) + '\u2026'; g.fillText(tt, L, T - 6); }
    var tr = { X: X, Y: Y, invX: function (px) { return x0 + (px - L) / (W - L - R) * (x1 - x0); }, L: L, R: R, W: W, H: H, T: T, B: B }; cv._tr = tr; return tr;
  }
  U.plot = plot;

  /* ---------------- help texts (own words) ---------------- */
  var HELP = {
    battery: ['Battery voltage', 'Inductance comes from how fast the coil current rises: L = voltage ÷ (rise rate). So the app needs the voltage at the coil. It picks the best source it has, in this order: what you typed in Setup → the primary voltage while the coil is off (a steady 9–16 V flat spot just before each charge) → a battery/feed channel → 13.5 V assumed. Each event shows which source it used.'],
    setupcheck: ['Setup check', 'Looks at the capture itself and says what to change next time: sample rate, clipped channels, a backwards clamp, a primary channel that is not reading real volts, missing channels.'],
    vref: ['Voltage reference', 'Which voltage channel the firing numbers (kV, spark line, burn time) come from. Secondary is the default. Primary is used only if it passes the quality check (rests at battery voltage, flies back to hundreds of volts, fast enough edges).'],
    ringOn: ['Turn-on ring', 'When the driver switches the coil on, the coil’s own winding capacitance and leakage inductance ring for a few cycles. A ring that is present and similar on every coil is normal. A coil whose current rises with no ring at all while the others ring can point to a shorted secondary. The app fits a decaying sine (frequency f, how many cycles, and Q = how slowly it dies out). “Not detected” is information, not a fault.'],
    ringOff: ['Switch-off rings', 'Right after the current is switched off, the current trace can show a slow ring (about 25–80 kHz) and a fast ring (about 100–450 kHz). The fast ring depends mostly on how fast the driver shuts the current off; slower shut-offs barely ring. “Not measurable on this channel” means the channel’s bandwidth or sample rate cannot see that band.'],
    health: ['Coil health', 'Each coil is compared with the other coils on the same capture first (the most reliable reference), then with soft typical ranges. Good = nothing stands out. Watch = something differs and is worth a second look. Replace suspect = a strong sign like lower inductance than the others or a missing turn-on ring. The card always lists which numbers drove the call. All limits are starting suggestions to tune on known-good captures.'],
    cleanup: ['Noise cleanup', 'Finds a repeating interference pattern that is not tied to engine speed, learns its exact shape by averaging many clean cycles, and subtracts it. The strength of the pickup changes with what the coil is doing (full at rest, about half while that coil charges, almost none right after the spark), so the app estimates a separate strength for each state instead of assuming one. Under the firing itself it can’t be separated from the real signal, so those samples are flagged, not guessed. Raw data is never changed; every number says whether it came from raw or cleaned data.'],
    teach: ['How a coil fires', '1) Charging: the driver connects the coil primary to the battery and current ramps up, storing energy in the magnetic field. 2) Switch-off: the driver opens, the field collapses and the secondary voltage shoots up until the plug gap breaks down (firing line). 3) Burn: the spark carries current at a much lower, fairly flat voltage (spark line) until the stored energy runs low. 4) Ringing: whatever energy is left sloshes between the coil’s inductance and capacitance and dies away.'],
    spectrum: ['Spectrum (FFT)', 'Shows which frequencies are in a channel. Pick a channel and a time window. Resolution = 1 ÷ window length; averaging several segments (Welch) gives a steadier floor. Hann is a good default, Flat-top reads amplitudes most accurately, Rectangular suits a short event that fits in the window. Peaks are labelled when they match the interference, mains, or a known ring band.'],
    L: ['Inductance', 'L = (supply voltage − driver drop) ÷ (current rise rate). The app skips the first 0.3 ms (turn-on ring), fits a straight line until the slope starts to rise by more than 10 % (or to 60 % of peak), and shades that fit window on the waveform. When the ramp is curved, an RL curve fit is shown too.'],
    R: ['Resistance', 'A current ramp alone gives only the total primary resistance (coil + wiring + driver), and only when the ramp has time to bend over (dwell close to the time constant). Coil-only resistance and driver drop need a primary voltage on the coil negative plus the feed voltage. Each value is tagged measured, derived or assumed, and missing inputs are named.'],
    energy: ['Stored energy', '½·L·I² at switch-off. Very high readings usually mean the clamp scale (mV/A) or the assumed voltage is off.'],
    burn: ['Burn time', 'From the breakdown to the drop at the end of the spark line. Spark line kV is the median of the middle 60 % of the burn.']
  };
  U.HELP = HELP;
  function modal(title, html, onOpen) { $('ig_modalTitle').textContent = title; $('ig_modalBody').innerHTML = html; $('ig_modal').classList.remove('hide'); if (onOpen) onOpen(); }
  function closeModal() { $('ig_modal').classList.add('hide'); if (U._onClose) { var fn = U._onClose; U._onClose = null; fn(); } }

  /* ---------------- vehicle record adapter ---------------- */
  var VKEY = 'dta.vehicles.v1';
  var localVeh = { all: null, label: '', vin: '',
    load: function () { if (!this.all) { try { this.all = JSON.parse(localStorage.getItem(VKEY) || '{}') || {}; } catch (e) { this.all = {}; } } },
    key: function () { if (this.vin && this.vin.length === 17) return this.vin; return this.label ? 'veh:' + this.label : ''; },
    get: function () { this.load(); var k = this.key(); return k ? (this.all[k] || (this.all[k] = {})) : (this._tmp || (this._tmp = {})); },
    set: function (p) { var r = this.get(); Object.assign(r, p); r.updatedAt = new Date().toISOString(); try { localStorage.setItem(VKEY, JSON.stringify(this.all)); } catch (e) { } return r; } };
  function veh() { return U.vehicle || (window.DTAVeh && window.DTAVeh.get ? window.DTAVeh : localVeh); }
  U.localVehicle = localVeh;

  /* ---------------- state ---------------- */
  var S = U.state = { cap: null, res: null, setup: null, sel: 0, pinned: [], rawClean: 'clean', viewMode: 'parade', clMode: 'both', session: { probeCyl: null, setupShown: false }, files: [] };

  U.mount = function (root, opts) {
    opts = opts || {}; U.opts = opts; if (!document.getElementById('igCss')) { var st = document.createElement('style'); st.id = 'igCss'; st.textContent = css; document.head.appendChild(st); }
    var drop = $('ig_drop'), fileIn = $('ig_file');
    drop.onclick = function () { fileIn.click(); }; fileIn.onchange = function () { if (fileIn.files[0]) U.loadFile(fileIn.files[0]); fileIn.value = ''; };
    drop.ondragover = function (e) { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = function () { drop.classList.remove('over'); };
    drop.ondrop = function (e) { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) U.loadFile(e.dataTransfer.files[0]); };
    $('ig_modalX').onclick = closeModal; $('ig_modal').onclick = function (e) { if (e.target.id === 'ig_modal') closeModal(); };
    root.addEventListener('click', function (e) { var q = e.target.closest('[data-help]'); if (q) { var h = HELP[q.getAttribute('data-help')]; if (q.getAttribute('data-help') === 'battery') return batteryHelp(); if (h) modal(h[0], '<p>' + esc(h[1]) + '</p>'); } });
    $('ig_openSetup').onclick = function () { if (S.cap) openSetup(); };
    $('ig_vref').onchange = function () { S.setup.voltRef = this.value; reanalyze(); };
    seg('ig_rawClean', function (v) { S.rawClean = v; renderOverview(); renderDetail(); });
    seg('ig_viewMode', function (v) { S.viewMode = v; renderViews(); }); $('ig_viewSig').onchange = renderViews;
    seg('ig_clMode', function (v) { S.clMode = v; renderCleanup(); }); $('ig_clCh').onchange = renderCleanup;
    $('ig_flat').onchange = function () { S.setup.clean.flatten = this.value; reanalyze(); };
    ['ig_fCoil', 'ig_fStat', 'ig_sort'].forEach(function (id) { $(id).onchange = function () { if (S.res) renderTable(); }; });
    $('ig_prev').onclick = function () { step(-1); }; $('ig_next').onclick = function () { step(1); };
    $('ig_play').onclick = togglePlay; $('ig_pin').onclick = pin; $('ig_unpin').onclick = function () { S.pinned = []; renderPins(); };
    document.addEventListener('keydown', function (e) { if (!S.res || !root.offsetParent || /INPUT|SELECT|TEXTAREA/.test((e.target.tagName || '')) || !$('ig_modal').classList.contains('hide')) return; if (e.key === 'ArrowRight') { step(1); e.preventDefault(); } if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); } });
    $('ig_over').onclick = function (e) { var tr = this._tr; if (!tr || !S.res) return; var t = tr.invX(e.offsetX), best = 0, bd = Infinity; S.res.events.forEach(function (ev, i) { var d = Math.abs(ev.tOff - t); if (d < bd) { bd = d; best = i; } }); S.sel = best; renderTable(); renderDetail(); $('ig_detailCard').scrollIntoView({ block: 'nearest' }); };
    $('ig_csvEv').onclick = function () { if (S.res) download((S.cap.fileName || 'capture') + '-ignition-events.csv', IGN.eventsCsv(S.res)); };
    $('ig_csvSum').onclick = function () { if (S.res) download((S.cap.fileName || 'capture') + '-ignition-summary.csv', IGN.summaryCsv(S.res)); };
    $('ig_kgSave').onclick = saveKnownGood;
    $('ig_tPlay').onclick = teachPlay; $('ig_tCur').oninput = function () { teachRender(+this.value / 1000); };
    window.addEventListener('resize', function () { if (S.res) renderAll(); });
    if (window.SpectrumCard) U.spec = SpectrumCard.mount($('ig_spec'), { getChannels: function () { return S.cap ? S.cap.channels.map(function (c) { return { key: c.key, name: c.key + ' · ' + ((S.res && S.res.roles[c.key]) || ''), data: c.data, fs: 1 / S.cap.dt, t0: S.cap.tStart }; }) : []; }, getWindow: function () { var e = S.res && S.res.events[S.sel]; return e ? [e.tOn - 0.5e-3, (e.firing && e.firing.iBurnEnd ? S.cap.tStart + e.firing.iBurnEnd * S.cap.dt : e.tOff) + 1.5e-3] : null; }, windowLabel: 'Selected event', bands: [{ lo: 5e3, hi: 80e3, label: 'turn-on / slow ring band' }, { lo: 120e3, hi: 450e3, label: 'fast switch-off ring band' }] });
    teachRender(0);
  };
  function seg(id, fn) { var el = $(id); el.onclick = function (e) { var s = e.target.closest('span[data-v]'); if (!s) return; Array.prototype.forEach.call(el.children, function (c) { c.classList.toggle('on', c === s); }); fn(s.getAttribute('data-v')); }; }
  function download(name, text) { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

  U.loadFile = function (file) {
    $('ig_capinfo').textContent = 'Reading ' + file.name + '…';
    var rd = (U.opts && U.opts.readCaptureFile) || (window.ICP && ICP.readCaptureFile);
    return rd(file, { mode: 'full' }).then(function (cap) { cap.fileName = cap.fileName || file.name; return U.loadCapture(cap); }).catch(function (e) { $('ig_capinfo').innerHTML = '<span style="color:var(--err)">Could not read the file: ' + esc(e.message) + '</span>'; });
  };
  U.loadCapture = function (cap, opts) {
    opts = opts || {}; S.cap = cap; S.files = [cap.fileName];
    $('ig_files').innerHTML = '<div class="file on"><span class="nm">' + esc(cap.fileName || 'capture') + '</span><span class="hint">' + (1 / cap.dt / 1e6).toFixed(cap.dt < 1e-6 ? 0 : 2) + ' MS/s · ' + (cap.n * cap.dt * 1e3).toFixed(0) + ' ms</span></div>';
    $('ig_capinfo').textContent = 'Finding coil events…';
    return new Promise(function (resolve) { setTimeout(function () {
      S.feats = IGN.chanFeatures(cap); S.sugg = IGN.suggestRoles(cap, S.feats);
      S.setup = buildSetup(cap); S.sel = 0; S.pinned = [];
      reanalyze(true);
      $('ig_capinfo').textContent = cap.channels.length + ' channels · ' + cap.n.toLocaleString() + ' samples · analysis ' + (S.res.ms / 1000).toFixed(1) + ' s';
      if (!S.session.setupShown && opts.openSetup !== false) { S.session.setupShown = true; openSetup(); }
      resolve(S.res);
    }, 30); });
  };
  function buildSetup(cap) {
    var s = IGN.defaultSetup(), rec = veh().get() || {}, ig = rec.ignition || {};
    s.vehicle = { label: (localVeh.label || ''), vin: localVeh.vin || '' };
    if (rec.cyl) s.cylinders = rec.cyl; if (rec.order && rec.order.length) s.firingOrder = rec.order.slice();
    ['ignType', 'clamp', 'battery', 'distProbe', 'driverDrop', 'voltRef', 'syncCyl', 'groupNames'].forEach(function (k) { if (ig[k] != null) s[k] = JSON.parse(JSON.stringify(ig[k])); });
    var names = cap.channels.map(function (c) { return c.name; });
    if (ig.roles && names.every(function (n) { return ig.roles[n]; })) { s.roles = {}; cap.channels.forEach(function (c) { s.roles[c.key] = ig.roles[c.name]; }); s.rolesFrom = 'remembered for this vehicle'; }
    else { s.roles = Object.assign({}, S.sugg.roles); s.rolesFrom = 'suggested'; }
    if (ig.roleCoil) s.roleCoil = Object.assign({}, ig.roleCoil);
    if (S.session.probeCyl) s.probeCyl = Object.assign({}, S.session.probeCyl);
    if (!s.ignType) { s.ignType = null; }
    return s;
  }
  function saveSetup() {
    var s = S.setup, rec = {}, names = {}; S.cap.channels.forEach(function (c) { names[c.name] = s.roles[c.key]; });
    if (s.cylinders) rec.cyl = +s.cylinders; var o = IGN.parseOrder(s.firingOrder); if (o && o.length) rec.order = o;
    rec.ignition = { ignType: s.ignType, clamp: s.clamp, battery: s.battery, distProbe: s.distProbe, driverDrop: s.driverDrop, voltRef: s.voltRef, syncCyl: s.syncCyl, roles: names, roleCoil: s.roleCoil, groupNames: s.groupNames };
    veh().set(rec);
  }
  function reanalyze(first) {
    var t0 = Date.now(); var setup = Object.assign({}, S.setup); if (!setup.ignType && S.res && S.res.coilType) setup.ignType = S.res.coilType.type;
    S.res = IGN.analyze(S.cap, setup, { features: S.feats }); S.res.ms = Date.now() - t0;
    if (first && !S.setup.ignType && S.res.coilType && S.res.coilType.type) { S.setup.ignType = S.res.coilType.type; S.setup.ignTypeAuto = true; if (!S.setup.cylinders && S.res.coilType.cylGuess) S.setup.cylGuess = S.res.coilType.cylGuess; S.res = IGN.analyze(S.cap, S.setup, { features: S.feats }); S.res.ms = Date.now() - t0; }
    if (S.sel >= S.res.events.length) S.sel = 0;
    if (first) { var k = S.res.events.findIndex(function (e) { return e.kind === 'ramp' && e.firing && e.firing.pair === 'strong'; }); if (k >= 0) S.sel = k; }
    $('ig_vref').value = S.setup.voltRef || 'secondary'; $('ig_flat').value = (S.setup.clean && S.setup.clean.flatten) || 'off';
    renderAll();
  }
  U.reanalyze = reanalyze;

  /* ---------------- Setup card ---------------- */
  var CLAMP_SVG = {
    feed1: '<svg viewBox="0 0 110 60"><rect x="6" y="20" width="22" height="22" rx="3" fill="#dbe7f5" stroke="#5d6b78"/><text x="17" y="35" font-size="9" text-anchor="middle">12V</text><path d="M28 31 H70" stroke="#c0392b" stroke-width="3"/><rect x="70" y="18" width="30" height="26" rx="4" fill="#fff" stroke="#5d6b78"/><text x="85" y="34" font-size="8" text-anchor="middle">coil</text><ellipse cx="48" cy="31" rx="7" ry="11" fill="none" stroke="#1f6feb" stroke-width="3"/></svg>',
    gnd1: '<svg viewBox="0 0 110 60"><rect x="6" y="18" width="30" height="26" rx="4" fill="#fff" stroke="#5d6b78"/><text x="21" y="34" font-size="8" text-anchor="middle">coil</text><path d="M36 31 H76" stroke="#333" stroke-width="3"/><rect x="76" y="20" width="26" height="22" rx="3" fill="#eee" stroke="#5d6b78"/><text x="89" y="34" font-size="7" text-anchor="middle">PCM</text><ellipse cx="56" cy="31" rx="7" ry="11" fill="none" stroke="#1f6feb" stroke-width="3"/></svg>',
    shared: '<svg viewBox="0 0 110 60"><rect x="4" y="22" width="20" height="18" rx="3" fill="#dbe7f5" stroke="#5d6b78"/><text x="14" y="34" font-size="8" text-anchor="middle">12V</text><path d="M24 31 H52 M52 31 V10 H80 M52 31 H80 M52 31 V52 H80" stroke="#c0392b" stroke-width="2.5" fill="none"/><rect x="80" y="3" width="24" height="14" rx="3" fill="#fff" stroke="#5d6b78"/><rect x="80" y="24" width="24" height="14" rx="3" fill="#fff" stroke="#5d6b78"/><rect x="80" y="45" width="24" height="14" rx="3" fill="#fff" stroke="#5d6b78"/><ellipse cx="38" cy="31" rx="6" ry="10" fill="none" stroke="#1f6feb" stroke-width="3"/></svg>',
    other: '<svg viewBox="0 0 110 60"><circle cx="55" cy="30" r="18" fill="#f3f5f7" stroke="#5d6b78"/><text x="55" y="36" font-size="18" text-anchor="middle" fill="#5d6b78">?</text></svg>' };
  var TYPE_HINT = { cop: 'One coil on each plug; the PCM switches each coil directly.', copd: 'One coil on each plug with the driver inside the coil (3–4 wires: feed, ground, trigger).', waste: 'One coil fires two plugs at once (companion cylinders).', dist: 'One coil; a distributor sends the spark to each cylinder.' };
  function openSetup() {
    var s = S.setup, cap = S.cap, sugg = S.sugg, order = IGN.parseOrder(s.firingOrder);
    var chRows = cap.channels.map(function (c) {
      var r = s.roles[c.key] || 'Not used', rs = IGN.ROLES.map(function (x) { return '<option' + (x === r ? ' selected' : '') + '>' + x + '</option>'; }).join('');
      var coilPick = /Primary current|Primary voltage|Secondary voltage|Coil trigger/.test(r) ? '<select data-coil="' + c.key + '"><option value="">which coil/cylinder?</option><option value="all"' + (s.roleCoil[c.key] === 'all' ? ' selected' : '') + '>all coils (shared)</option>' + cylOptions(s, s.roleCoil[c.key]) + '</select>' : '<span class="hint">—</span>';
      return '<div class="ig-chrow"><b>' + esc(c.key) + '</b><canvas data-thumb="' + c.key + '" width="260" height="68"></canvas><select data-role="' + c.key + '">' + rs + '</select>' + coilPick + '<span class="hint">' + esc(sugg.reasons[c.key] || '') + (sugg.roles[c.key] && sugg.roles[c.key] !== r ? ' <i>(suggested: ' + esc(sugg.roles[c.key]) + ')</i>' : '') + '</span></div>';
    }).join('');
    var probes = cap.channels.filter(function (c) { return /Secondary voltage|Primary voltage/.test(s.roles[c.key]); });
    var probeHtml = !order ? '<span class="hint">Enter the cylinder count and firing order first.</span>' : probes.length ? probes.map(function (c) { return '<div class="row"><span style="width:70px"><b>' + c.key + '</b> (' + esc(s.roles[c.key].replace(' voltage', '')) + ')</span><div class="ig-btns">' + order.map(function (n) { var on = +((s.probeCyl || {})[c.key]) === n; var comp = s.ignType === 'waste' ? order[(order.indexOf(n) + order.length / 2) % order.length] : null; return '<button data-probe="' + c.key + '" data-cyl="' + n + '" class="' + (on ? 'on' : '') + '">' + n + (comp ? '<span class="hint" style="color:inherit"> /' + comp + '</span>' : '') + '</button>'; }).join('') + '</div></div>'; }).join('') + (s.ignType === 'waste' ? '<div class="hint">Waste spark: the companion cylinder (fires at the same time) is shown after the slash.</div>' : '') : '<span class="hint">No voltage probe assigned.</span>';
    var hasSync = Object.keys(s.roles).some(function (k) { return s.roles[k] === 'Ignition sync' || s.roles[k] === 'Firing Sync'; });
    var caps = IGN.capabilities(s, cap);
    var html = '<div class="note">Nothing here is required — the analysis already ran with the suggested setup. Changes re-run it.</div>' +
      fld('Vehicle', '<input id="igs_veh" style="width:100%" placeholder="e.g. 2008 Dodge Grand Caravan 3.8L" value="' + esc(s.vehicle.label || '') + '"> <input id="igs_vin" style="width:200px;margin-top:4px" placeholder="VIN (optional)" maxlength="17" value="' + esc(s.vehicle.vin || '') + '">', 'From the decoded VIN when the app has one; you can edit it. The setup is saved for this vehicle.') +
      fld('Number of cylinders', '<input id="igs_cyl" type="number" min="1" max="16" style="width:80px" value="' + esc(s.cylinders || '') + '" placeholder="' + esc(s.cylGuess || '') + '">' + (s.cylGuess && !s.cylinders ? ' <span class="hint">suggested ' + s.cylGuess + ' (' + esc(S.res.coilType.reason) + ')</span>' : ''), 'Used to number firings and check spacing.') +
      fld('Firing order', '<input id="igs_order" style="width:220px" placeholder="example: 1-2-3-4-5-6" value="' + esc(order ? order.join('-') : '') + '">', 'Cylinder numbers with dashes between, e.g. 1-8-4-3-6-5-7-2. Shared with the CKP CMP Firing page for this vehicle.') +
      fld('Battery voltage', '<input id="igs_batt" type="number" step="0.1" style="width:90px" value="' + esc(s.battery && s.battery.known ? s.battery.value : '') + '" placeholder="e.g. 13.8"> V <label class="hint"><input type="checkbox" id="igs_battDk"' + (!(s.battery && s.battery.known) ? ' checked' : '') + '> Don’t know</label> <button class="ig-q" data-help="battery">?</button>', 'Leave “Don’t know” ticked and the app reads it from the capture if it can, else uses 13.5 V (assumed).') +
      fld('Current clamp location', '<div class="ig-btns">' + Object.keys(IGN.CLAMPS).map(function (k) { return '<button class="ig-pic' + (s.clamp === k ? ' on' : '') + '" data-clamp="' + k + '">' + CLAMP_SVG[k] + IGN.CLAMPS[k] + '</button>'; }).join('') + '</div>', 'Shared feed sees every coil (one clamp, all ramps). One feed or one driver wire sees a single coil.') +
      '<div class="ig-f"><label>Channel roles</label><div><button id="igs_sugg" class="pri">Use suggested setup</button> <span class="hint">One role per channel; pick which coil each probe is on.</span></div></div><div>' + chRows + '</div>' +
      '<div class="ig-status" id="igs_status">' + statusHtml(caps) + '</div>' +
      fld('Ignition type', '<div class="ig-btns">' + Object.keys(IGN.IGN_TYPES).map(function (k) { return '<button data-type="' + k + '" class="' + (s.ignType === k ? 'on' : '') + '" title="' + esc(TYPE_HINT[k]) + '">' + IGN.IGN_TYPES[k] + '</button>'; }).join('') + '</div>', s.ignTypeAuto && S.res.coilType ? 'Prefilled by auto-detect: ' + S.res.coilType.reason : TYPE_HINT[s.ignType] || '') +
      (s.ignType === 'dist' ? fld('Distributor probe', '<div class="ig-btns"><button data-dist="coil" class="' + (s.distProbe !== 'plug' ? 'on' : '') + '">Probe on the coil wire (all cylinders)</button><button data-dist="plug" class="' + (s.distProbe === 'plug' ? 'on' : '') + '">On one plug wire</button></div>', 'Coil numbers are averaged (one coil); firing numbers are compared cylinder by cylinder (cap, rotor, wire, plug, cylinder).') : '') +
      fld('Which cylinder are your probes on?', probeHtml, 'Asked once per capture session; later captures reuse it.') +
      (hasSync ? fld('Which cylinder was the sync taken from?', '<input id="igs_sync" type="number" min="1" max="16" style="width:70px" value="' + esc(s.syncCyl || 1) + '">', 'All firings are numbered in firing order from it, re-locked on every sync pulse; mismatches are flagged.') : '') +
      fld('Driver voltage drop', '<input id="igs_drop" type="number" step="0.1" style="width:80px" value="' + esc(s.driverDrop || 0) + '"> V', 'Subtracted from the supply voltage for inductance. 0 when the voltage comes from the primary at rest; a typical driver drop is about 2 V.') +
      '<div class="row" style="justify-content:flex-end"><button id="igs_done" class="pri">Analyze</button></div>';
    modal('Setup — ' + (cap.fileName || ''), html, function () {
      cap.channels.forEach(function (c) { var cv = document.querySelector('[data-thumb="' + c.key + '"]'); if (cv) thumb(cv, c.data); });
      var body = $('ig_modalBody');
      body.onclick = function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.dataset.clamp) { S.setup.clamp = b.dataset.clamp; rerender(); }
        else if (b.dataset.type) { S.setup.ignType = b.dataset.type; S.setup.ignTypeAuto = false; rerender(); }
        else if (b.dataset.dist) { S.setup.distProbe = b.dataset.dist; rerender(); }
        else if (b.dataset.probe) { S.setup.probeCyl = Object.assign({}, S.setup.probeCyl); S.setup.probeCyl[b.dataset.probe] = +b.dataset.cyl; S.session.probeCyl = Object.assign({}, S.setup.probeCyl); rerender(); }
        else if (b.id === 'igs_sugg') { S.setup.roles = Object.assign({}, S.sugg.roles); rerender(); }
        else if (b.id === 'igs_done') { collect(); closeModal(); }
        else if (b.dataset.fix) { var a = b.dataset.fix; if (a === 'suggest') { S.setup.roles = Object.assign({}, S.sugg.roles); rerender(); } else if (a === 'focus:cyl') $('igs_cyl').focus(); }
      };
      body.onchange = function (e) {
        var t = e.target; if (t.dataset.role) { var k = t.dataset.role, role = t.value; if (/Primary current|Ignition sync|Firing Sync|Battery\/feed V/.test(role) && role !== 'Not used') Object.keys(S.setup.roles).forEach(function (o) { if (o !== k && S.setup.roles[o] === role && (role !== 'Primary current' || !S.setup.roleCoil[o] || S.setup.roleCoil[o] === S.setup.roleCoil[k])) S.setup.roles[o] = 'Not used'; }); S.setup.roles[k] = role; rerender(); }
        else if (t.dataset.coil) { S.setup.roleCoil[t.dataset.coil] = t.value; $('igs_status').innerHTML = statusHtml(IGN.capabilities(S.setup, S.cap)); }
        else if (t.id === 'igs_cyl' || t.id === 'igs_order' || t.id === 'igs_veh' || t.id === 'igs_vin') { collect(true); rerender(); }
      };
      U._onClose = function () { collect(); };
    });
    function rerender() { collect(true); openSetup(); }
  }
  function collect(noRun) {
    var s = S.setup, v = function (id) { var el = $(id); return el ? el.value : null; };
    if ($('igs_veh')) { s.vehicle = { label: v('igs_veh').trim(), vin: (v('igs_vin') || '').trim().toUpperCase() }; localVeh.label = s.vehicle.label; localVeh.vin = s.vehicle.vin; }
    if ($('igs_cyl')) s.cylinders = +v('igs_cyl') || null;
    if ($('igs_order')) { var o = IGN.parseOrder(v('igs_order')); s.firingOrder = o; if (o && !s.cylinders) s.cylinders = o.length; }
    if ($('igs_batt')) { var dk = $('igs_battDk').checked, bv = parseFloat(v('igs_batt')); s.battery = { known: !dk && fin(bv), value: fin(bv) ? bv : null }; }
    if ($('igs_sync')) s.syncCyl = +v('igs_sync') || 1;
    if ($('igs_drop')) s.driverDrop = parseFloat(v('igs_drop')) || 0;
    if (!noRun) { U._onClose = null; saveSetup(); reanalyze(); }
  }
  function fld(label, ctl, hint) { return '<div class="ig-f"><label>' + label + '</label><div>' + ctl + '</div>' + (hint ? '<div class="hint">' + esc(hint) + '</div>' : '') + '</div>'; }
  function cylOptions(s, cur) { var o = IGN.parseOrder(s.firingOrder) || []; return o.map(function (n) { return '<option value="' + n + '"' + (String(cur) === String(n) ? ' selected' : '') + '>cylinder ' + n + '</option>'; }).join(''); }
  function statusHtml(caps) { return '<b>What the analysis can do:</b> ' + (caps.can.length ? '<span class="ok">✓ ' + esc(caps.can.join(' · ')) + '</span>' : '') + (caps.cannot.length ? '<br><span class="bad">✗ ' + esc(caps.cannot.join(' · ')) + '</span>' : '') + (caps.fixes.length ? '<br>' + caps.fixes.map(function (x) { return '<button data-fix="' + esc(x.action) + '">' + esc(x.label) + '</button>'; }).join('') : ''); }
  function thumb(cv, data) { var g = cv.getContext('2d'), W = cv.width, H = cv.height, d = DSP.decimateMinMax(data, W), mn = Infinity, mx = -Infinity; for (var i = 0; i < W; i++) { mn = Math.min(mn, d.min[i]); mx = Math.max(mx, d.max[i]); } g.fillStyle = '#f7f9fb'; g.fillRect(0, 0, W, H); g.strokeStyle = '#1f6feb'; g.beginPath(); for (i = 0; i < W; i++) { g.moveTo(i, H - 2 - (d.min[i] - mn) / (mx - mn || 1) * (H - 4)); g.lineTo(i, H - 2 - (d.max[i] - mn) / (mx - mn || 1) * (H - 4)); } g.stroke(); }

  /* ---------------- rendering ---------------- */
  function renderAll() {
    var r = S.res; $('ig_empty').style.display = r ? 'none' : ''; $('ig_body').style.display = r ? '' : 'none'; if (!r) return;
    renderSummary(); renderCheck(); renderBattery(); renderCoilType(); renderOverview(); renderFilters(); renderTable(); renderDetail(); renderPins(); renderCoils(); renderCompare(); renderViews(); renderCleanupSel(); renderCleanup(); teachRender(+$('ig_tCur').value / 1000); renderKg();
    if (U.spec && U.spec.refresh) U.spec.refresh();
  }
  U.renderAll = renderAll;
  function coilName(g) { return g == null ? '—' : S.res.groupNames[g]; }
  function renderSummary() {
    var s = S.setup, r = S.res, o = IGN.parseOrder(s.firingOrder);
    $('ig_setupSum').innerHTML = '<div class="kv">' + [['Vehicle', s.vehicle.label || '—'], ['Cylinders / order', (s.cylinders || '—') + (o ? ' · ' + o.join('-') : '')], ['Ignition type', IGN.IGN_TYPES[s.ignType] || '—'], ['Clamp', IGN.CLAMPS[s.clamp]], ['Roles', Object.keys(r.roles).map(function (k) { return k + ' ' + r.roles[k]; }).join(', ') + ' (' + (s.rolesFrom || 'suggested') + ')'], ['Coils found', r.groups + ' (' + r.events.filter(function (e) { return e.kind !== 'firing-only'; }).length + ' ramps)'], ['Numbering', r.labels.text]].map(function (p) { return '<div>' + p[0] + '</div><div style="white-space:normal">' + esc(p[1]) + '</div>'; }).join('') + '</div>';
    $('ig_status').innerHTML = statusHtml(r.caps); $('ig_status').onclick = function (e) { var b = e.target.closest('[data-fix]'); if (b) { if (b.dataset.fix === 'suggest') { S.setup.roles = Object.assign({}, S.sugg.roles); reanalyze(); } else openSetup(); } };
    var notes = r.notes.slice(); if (r.primaryCheck && !r.primaryCheck.ok) notes.push(r.primaryCheck.text);
    $('ig_notes').innerHTML = notes.map(function (n) { return '<div class="note warn">' + esc(n) + '</div>'; }).join('');
  }
  function renderCheck() { $('ig_check').innerHTML = S.res.check.map(function (c) { return '<div class="' + c.sev + '">' + esc(c.text) + '</div>'; }).join(''); }
  function renderCoilType() { var c = S.res.coilType; $('ig_ctype').innerHTML = c ? '<b>' + esc(IGN.IGN_TYPES[c.type] || '') + '</b><br>' + esc(c.reason) + '<br>' + esc(c.limit) : ''; }
  function renderBattery() {
    var ev = S.res.events.filter(function (e) { return e.battery; }), srcs = {}; ev.forEach(function (e) { srcs[e.battery.source] = (srcs[e.battery.source] || 0) + 1; });
    var why = (ev[0] && ev[0].battery.why) || [];
    $('ig_batt').innerHTML = '<div class="kv"><div>Used</div><div>' + f(DSP.median(ev.map(function (e) { return e.battery.v; })), 2, 'V') + '</div><div>Source</div><div style="white-space:normal">' + esc(Object.keys(srcs).map(function (k) { return k + ' (' + srcs[k] + ' events)'; }).join('; ')) + '</div></div>' + (why.length ? '<div class="note warn">Not used: ' + esc(why[0]) + '</div>' : '');
    var cv = $('ig_battPlot'), ys = ev.map(function (e) { return e.battery.v; });
    plot(cv, { x0: 0.5, x1: ev.length + 0.5, axes: [{ min: Math.min.apply(null, ys) - 0.5, max: Math.max.apply(null, ys) + 0.5, label: 'V' }], series: [{ y: ys, t0: 1, dt: 1, color: '#0b5cad', width: 1.5 }], points: ys.map(function (y, i) { return { x: i + 1, y: y, r: 2.5, color: /assumed/.test(ev[i].battery.source) ? '#a15c00' : '#0f7b3f' }; }), xLabel: 'event', padB: 20 });
  }
  function batteryHelp() {
    var r = S.res, ev = r && r.events.find(function (e) { return e.kind !== 'firing-only' && e.battery && e.battery.iA != null; }), pk = r && r.priKey, real = !!ev;
    modal('Battery voltage', '<p>' + esc(HELP.battery[1]) + '</p><div class="ig-plot"><canvas id="ig_bhPlot" height="230"></canvas></div><div id="ig_bhTxt" class="note"></div>', function () {
      var cv = $('ig_bhPlot');
      if (real) { var cap = S.cap, x = cap.channels.find(function (c) { return c.key === (ev.battery.source.match(/\((\w)\)/) || [])[1]; }) || cap.channels.find(function (c) { return c.key === pk; }); var t0 = cap.tStart; plot(cv, { x0: ev.tOn - 1.5e-3, x1: ev.tOff + 1e-3, xScale: 1e3, xLabel: 'ms', axes: [{ label: 'V' }], series: [{ y: x.data, t0: t0, dt: cap.dt, color: '#0b5cad' }], spans: [{ x0: t0 + ev.battery.iA * cap.dt, x1: t0 + ev.battery.iB * cap.dt, color: 'rgba(15,123,63,.18)', label: 'Reads supply voltage here (coil off)', text: '#0f7b3f' }, { x0: ev.tOn, x1: ev.tOff, color: 'rgba(31,111,235,.07)', label: 'Coil charging' }], vlines: [{ x: ev.tOff, color: '#b42318', label: 'Coil fires' }] }); $('ig_bhTxt').innerHTML = 'Your capture, event ' + ev.n + ': reads <b>' + f(ev.battery.v, 2, 'V') + '</b> from ' + esc(ev.battery.source) + '.'; }
      else { var n = 600, y = new Float64Array(n); for (var i = 0; i < n; i++) { var t = i / n * 8; y[i] = t < 2 ? 13.6 : t < 6.5 ? 1.2 + 0.3 * (t - 2) : t < 6.6 ? 300 : t < 8 ? 40 * Math.exp(-(t - 6.6) * 3) + 13.6 : 13.6; } plot(cv, { x0: 0, x1: 8, xLabel: 'ms (example)', axes: [{ min: -5, max: 60, label: 'V' }], series: [{ y: y, t0: 0, dt: 8 / n, color: '#7a3db8' }], spans: [{ x0: 0.6, x1: 1.9, color: 'rgba(15,123,63,.18)', label: 'Reads supply voltage here (coil off)', text: '#0f7b3f' }, { x0: 2, x1: 6.5, color: 'rgba(31,111,235,.07)', label: 'Coil charging' }], vlines: [{ x: 6.5, color: '#b42318', label: 'Coil fires (spike goes off the top)' }], title: 'EXAMPLE — not your capture' });
        var ev0 = r && r.events.find(function (e) { return e.battery; }); $('ig_bhTxt').innerHTML = '<b>Labeled example</b> (a primary-voltage waveform drawn for teaching). ' + (ev0 && ev0.battery.why.length ? 'Your capture can’t be used: ' + esc(ev0.battery.why.join('; ')) + '. Using ' + esc(ev0.battery.source) + '.' : 'No primary or feed voltage channel in this capture, so 13.5 V is assumed.'); }
    });
  }
  function voltSeries(key, clean) { var cap = S.cap, c = cap.channels.find(function (x) { return x.key === key; }); if (!c) return null; var cl = S.res.cleanup[key]; var y = clean && cl && cl.display ? cl.display : c.data; return { y: y, raw: c.data, t0: cap.tStart, dt: cap.dt, scale: S.res.roles[key] === 'Secondary voltage' ? 1e-3 : 1, unit: S.res.roles[key] === 'Secondary voltage' ? 'kV' : 'V' }; }
  function renderOverview() {
    var r = S.res, cap = S.cap, cur = cap.channels.find(function (c) { return c.key === r.currentKey; }), t0 = cap.tStart, t1 = t0 + cap.n * cap.dt;
    var vk = r.refKey, vs = vk ? voltSeries(vk, S.rawClean === 'clean') : null, series = [], spans = [];
    if (cur) series.push({ y: cur.data, t0: t0, dt: cap.dt, color: '#1f6feb', axis: 0 });
    if (vs) series.push({ y: vs.y, t0: t0, dt: cap.dt, color: '#7a3db8', axis: 1, alpha: 0.85 });
    r.events.forEach(function (e) { if (e.kind !== 'firing-only') spans.push({ x0: e.tOn, x1: e.tOff, color: hexA(COIL_COLORS[(e.group || 0) % 8], e.group == null ? 0.05 : 0.16) }); });
    var pts = r.events.filter(function (e) { return e.firing && e.firing.seen; }).map(function (e) { return { x: t0 + e.firing.iFire * cap.dt, y: (e.firing.polarity === '+' ? 1 : -1) * e.firing.kV * 1e3 + (e.firing.vBase || 0), axis: 1, r: 2.5, color: '#7a3db8', label: e.firing.pair === 'strong' ? f(e.firing.kV, 1) + ' kV' : '' }; });
    var se = r.events[S.sel];
    plot($('ig_over'), { x0: t0, x1: t1, xScale: 1e3, xLabel: 'ms', axes: [{ label: 'A', color: '#1f6feb' }].concat(vs ? [{ label: vs.unit + ' (' + vk + ')', color: '#7a3db8', scale: vs.scale }] : []), series: series, spans: spans, points: pts, vlines: se ? [{ x: se.tOff, color: '#111', label: '#' + se.n, dash: [2, 2] }] : [] });
    $('ig_overLeg').innerHTML = '<span><i style="background:#1f6feb"></i>current (' + r.currentKey + ')</span>' + (vs ? '<span><i style="background:#7a3db8"></i>' + esc(r.roles[vk]) + ' (' + vk + ', ' + (S.rawClean === 'clean' && r.cleanup[vk] && r.cleanup[vk].display ? 'cleaned' : 'raw') + ')</span>' : '') + Object.keys(r.groupNames).map(function (g) { return '<span><i style="background:' + COIL_COLORS[g % 8] + ';height:8px;opacity:.5"></i>' + esc(r.groupNames[g]) + '</span>'; }).join('');
  }
  function hexA(h, a) { var n = parseInt(h.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function renderFilters() { var sel = $('ig_fCoil'), cur = sel.value; sel.innerHTML = '<option value="">All</option>' + Object.keys(S.res.groupNames).map(function (g) { return '<option value="' + g + '">' + esc(S.res.groupNames[g]) + '</option>'; }).join(''); sel.value = cur; }
  function filtered() {
    var g = $('ig_fCoil').value, st = $('ig_fStat').value, so = $('ig_sort').value, list = S.res.events.map(function (e, i) { return { e: e, i: i }; });
    if (g !== '') list = list.filter(function (x) { return String(x.e.group) === g; });
    if (st) list = list.filter(function (x) { return statusOf(x.e) === st || (st === 'flagged' && x.e.flags && x.e.flags.length); }); // 2.5.1 item 7: combines with the Coil filter
    var key = function (e) { return so === 'kV' ? (e.firing && e.firing.kV) : so === 'burn' ? (e.firing && e.firing.burnMs) : so === 'n' ? e.n : e[so]; };
    if (so !== 'n') list.sort(function (a, b) { var x = key(a.e), y = key(b.e); return (fin(y) ? y : -1e9) - (fin(x) ? x : -1e9); });
    return list;
  }
  function statusOf(e) { return e.kind === 'ramp' ? 'ramp' : e.kind === 'ramp-only' ? 'ramp-only' : e.kind === 'firing-only' ? 'firing-only' : ''; }
  U.statusOf = statusOf;
  function renderTable() {
    var list = filtered(); $('ig_evCount').textContent = list.length + ' of ' + S.res.events.length + ' shown';
    $('ig_evTable').innerHTML = '<thead><tr><th class="l">#</th><th>time ms</th><th class="l">coil / cyl</th><th>peak A</th><th>dwell ms</th><th>L mH</th><th>kV</th><th>burn ms</th><th class="l">status</th></tr></thead><tbody>' + list.map(function (x) { var e = x.e, fr = e.firing; return '<tr data-i="' + x.i + '" class="' + (x.i === S.sel ? 'sel' : '') + '"><td class="l">' + e.n + '</td><td>' + f(e.t * 1e3, 2) + '</td><td class="l"><span class="ig-dot" style="background:' + (e.group == null ? '#ccc' : COIL_COLORS[e.group % 8]) + '"></span>' + esc(coilName(e.group)) + (e.cylLabel ? ' · ' + esc(e.cylLabel) : '') + '</td><td>' + f(e.peakA, 2) + '</td><td>' + f(e.dwellMs, 2) + '</td><td>' + f(e.LmH, 2) + '</td><td>' + (fr && fr.seen ? f(fr.kV, 1) : '—') + '</td><td>' + (fr && fr.burnMs ? f(fr.burnMs, 2) : '—') + '</td><td class="l"><span class="ig-dot ' + e.status + '"></span>' + esc(e.kind === 'ramp' ? (e.flags.length ? e.flags[0] : 'ramp + firing') : e.kind === 'ramp-only' ? (e.flags.length ? e.flags[0] : 'ramp only (no firing on the voltage probe)') : 'firing only') + '</td></tr>'; }).join('') + '</tbody>';
    $('ig_evTable').onclick = function (ev) { var tr = ev.target.closest('tr[data-i]'); if (!tr) return; S.sel = +tr.dataset.i; renderTable(); renderDetail(); renderOverview(); };
  }
  function step(d) { var r = S.res; if (!r) return; var same = $('ig_sameCoil').checked, g = r.events[S.sel].group, i = S.sel; do { i = (i + d + r.events.length) % r.events.length; } while (same && r.events[i].group !== g && i !== S.sel); S.sel = i; renderTable(); renderDetail(); renderOverview(); var row = document.querySelector('#ig_evTable tr.sel'); if (row) row.scrollIntoView({ block: 'nearest' }); }
  var playT = null; function togglePlay() { if (playT) { clearInterval(playT); playT = null; $('ig_play').textContent = '▶ Play'; return; } $('ig_play').textContent = '❚❚ Pause'; playT = setInterval(function () { step(1); }, 900); }
  function pin() { if (S.pinned.indexOf(S.sel) < 0) { S.pinned.push(S.sel); if (S.pinned.length > 2) S.pinned.shift(); } renderPins(); }
  function evWindow(e) { var cap = S.cap; if (e.kind === 'firing-only') return [e.tOff - 1e-3, e.tOff + 3e-3]; var end = e.firing && e.firing.iBurnEnd ? cap.tStart + e.firing.iBurnEnd * cap.dt + 1.2e-3 : e.tOff + 2.5e-3; return [e.tOn - 0.6e-3, end]; }
  function eventPlot(cv, e, opts) {
    opts = opts || {}; var r = S.res, cap = S.cap, t0 = cap.tStart, dt = cap.dt, w = evWindow(e), cur = cap.channels.find(function (c) { return c.key === r.currentKey; }), series = [], spans = [], vlines = [], lines = [], pts = [];
    var vkeys = r.setup.voltRef === 'both' ? [r.secKey, r.priKey].filter(Boolean) : [r.refKey].filter(Boolean), axes = [{ label: 'A', color: '#1f6feb' }];
    if (cur) series.push({ y: r.currentInverted ? cur.data.map(function (v) { return -v; }) : cur.data, t0: t0, dt: dt, color: '#1f6feb', width: 1.4 });
    vkeys.forEach(function (vk, j) { var vs = voltSeries(vk, S.rawClean === 'clean'); if (!vs) return; if (S.rawClean === 'clean' && r.cleanup[vk] && r.cleanup[vk].display) series.push({ y: vs.raw, t0: t0, dt: dt, color: '#bbb', axis: 1 + j, width: 1, noScale: true }); var faint = !(e.firing && e.firing.seen); series.push({ y: vs.y, t0: t0, dt: dt, color: faint ? (j ? 'rgba(14,116,144,.35)' : 'rgba(122,61,184,.35)') : (j ? '#0e7490' : '#7a3db8'), axis: 1 + j, width: faint ? 0.8 : 1.3 }); axes.push({ label: vs.unit + ' (' + vk + ')', color: j ? '#0e7490' : '#7a3db8', scale: vs.scale }); });
    if (axes.length > 2) axes = axes.slice(0, 2);
    if (e.kind !== 'firing-only') {
      spans.push({ x0: t0 + e.fit.iA * dt, x1: t0 + e.fit.iB * dt, color: 'rgba(15,123,63,.12)', label: 'fit window', text: '#0f7b3f' });
      if (e.iOff2 > 0) spans.push({ x0: e.tOff, x1: t0 + e.iOff2 * dt, color: 'rgba(180,35,24,.12)' });
      vlines.push({ x: e.tOn, color: '#0f7b3f', label: 'turn-on' });
      lines.push({ xa: t0 + e.fit.iA * dt, ya: e.fit.slopeAs * (e.fit.iA * dt) + e.fit.intercept, xb: t0 + e.fit.iB * dt, yb: e.fit.slopeAs * (e.fit.iB * dt) + e.fit.intercept, color: '#0f7b3f', width: 2.5, label: 'slope ' + f(e.fit.slopeAs / 1e3, 3) + ' A/ms → L ' + f(e.LmH, 2) + ' mH' });
      pts.push({ x: t0 + e.iPk * dt, y: e.peakA, color: '#1f6feb', label: 'peak ' + f(e.peakA, 2) + ' A', align: 'right' });
      vlines.push({ x: e.tOff, color: '#b42318', label: 'turn-off ' + f(e.turnOffUs, 1) + ' µs', row: 1 });
    }
    var fr = e.firing; if (fr && fr.seen && axes.length > 1) { var sc = r.roles[r.refKey] === 'Secondary voltage' ? 1 : 1, sg = fr.polarity === '+' ? 1 : -1;
      vlines.push({ x: t0 + fr.iFire * dt, color: '#7a3db8', label: 'firing ' + f(fr.kV, 2) + ' kV', row: 2 });
      if (fr.iBurnEnd) { var lv = fr.sparkLineKV != null ? fr.sparkLineKV * 1e3 : fr.lineMeanV; lines.push({ axis: 1, xa: t0 + fr.iBreak * dt, ya: (fr.vBase || 0) + sg * lv, xb: t0 + fr.iBurnEnd * dt, yb: (fr.vBase || 0) + sg * lv, color: '#c2410c', width: 2.5, dash: [6, 3], label: 'burn ' + f(fr.burnMs, 2) + ' ms · line ' + f(fr.sparkLineKV, 2) + ' kV' }); vlines.push({ x: t0 + fr.iBurnEnd * dt, color: '#c2410c', label: 'spark ends', row: 3 }); }
    }
    // reconstructed local model (dotted) on the cleaned voltage
    var cl = r.refKey && r.cleanup[r.refKey]; if (S.rawClean === 'clean' && cl && cl.models) cl.models.forEach(function (m) { if (m.ev === e.n && axes.length > 1) series.push({ y: m.y, t0: t0 + m.i0 * dt, dt: dt, color: '#c026d3', axis: 1, dash: [2, 3], width: 1.6 }); });
    if (opts.only === 'i') { series = series.filter(function (q) { return !q.axis; }); lines = lines.filter(function (q) { return !q.axis; }); axes = axes.slice(0, 1); }
    else if (opts.only === 'v') { if (axes.length < 2) { series = []; axes = [{ label: 'no voltage channel' }]; lines = []; } else { series = series.filter(function (q) { return q.axis; }).map(function (q) { return Object.assign({}, q, { axis: q.axis - 1 }); }); lines = lines.filter(function (q) { return q.axis; }).map(function (q) { return Object.assign({}, q, { axis: q.axis - 1 }); }); axes = axes.slice(1); } pts = []; }
    var tr = plot(cv, { x0: w[0], x1: w[1], xScale: 1e3, xLabel: 'ms', axes: axes, series: series, spans: spans, vlines: opts.compact ? vlines.slice(0, 2) : vlines, lines: opts.compact ? lines.slice(0, 1) : lines, points: pts, title: opts.title, padL: opts.only ? 56 : undefined });
    return tr;
  }
  /* 2.5.1 items 9 + 10: Overlay / Stacked event view in a resizable window */
  var EVSZ = { S: 220, M: 320, L: 480 }, EK = 'dta.ign.evView.v1';
  S.evView = (function () { try { var o = JSON.parse(localStorage.getItem(EK) || '{}'); return { mode: o.mode === 'stacked' ? 'stacked' : 'overlay', h: +o.h > 0 ? +o.h : 320, w: +o.w > 0 ? +o.w : 0 }; } catch (e) { return { mode: 'overlay', h: 320, w: 0 }; } })();
  function saveEv() { try { localStorage.setItem(EK, JSON.stringify(S.evView)); } catch (e) { } }
  function drawEvent(e) {
    var v = S.evView, wrap = $('ig_evWrap'); if (!wrap) return eventPlot($('ig_evPlot'), e);
    wrap.style.height = v.h + 'px'; wrap.style.width = v.w ? v.w + 'px' : '';
    var st = v.mode === 'stacked', H = v.h - 10; $('ig_evP2').classList.toggle('hide', !st);
    [].forEach.call(document.querySelectorAll('#ig_evMode [data-v]'), function (x) { x.classList.toggle('on', x.dataset.v === v.mode); });
    [].forEach.call(document.querySelectorAll('#ig_evSize [data-v]'), function (x) { x.classList.toggle('on', EVSZ[x.dataset.v] === v.h && !v.w); });
    $('ig_evSizeTxt').textContent = ' ' + Math.round(v.h) + ' px' + (v.w ? ' × ' + Math.round(v.w) + ' px' : '');
    if (st) { var h1 = Math.max(80, Math.floor(H / 2)); $('ig_evPlot').setAttribute('height', h1); $('ig_evPlotV').setAttribute('height', Math.max(80, H - h1)); eventPlot($('ig_evPlot'), e, { only: 'i' }); eventPlot($('ig_evPlotV'), e, { only: 'v' }); }
    else { $('ig_evPlot').setAttribute('height', Math.max(120, H)); eventPlot($('ig_evPlot'), e); }
  }
  U.drawEvent = drawEvent;
  function wireEvView() {
    var wrap = $('ig_evWrap'); if (!wrap || wrap._wired) return; wrap._wired = 1;
    $('ig_evMode').onclick = function (ev) { var t = ev.target.closest('[data-v]'); if (!t) return; S.evView.mode = t.dataset.v; saveEv(); if (S.res) drawEvent(S.res.events[S.sel]); };
    $('ig_evSize').onclick = function (ev) { var t = ev.target.closest('[data-v]'); if (!t) return; S.evView.h = EVSZ[t.dataset.v]; S.evView.w = 0; saveEv(); if (S.res) drawEvent(S.res.events[S.sel]); };
    var drag = null, raf = 0;
    wrap.addEventListener('pointerdown', function (ev) { var g = ev.target.dataset && ev.target.dataset.grip; if (!g) return; ev.preventDefault(); var r = wrap.getBoundingClientRect(); drag = { g: g, x: ev.clientX, y: ev.clientY, w: r.width, h: r.height, max: wrap.parentNode.clientWidth }; try { ev.target.setPointerCapture(ev.pointerId); } catch (e) { } });
    wrap.addEventListener('pointermove', function (ev) {
      if (drag) { var v = S.evView; if (drag.g !== 'r') v.h = Math.max(170, Math.min(1400, drag.h + ev.clientY - drag.y)); if (drag.g !== 'b') { var w = Math.max(320, Math.min(drag.max, drag.w + ev.clientX - drag.x)); v.w = w >= drag.max - 2 ? 0 : w; }
        if (!raf) raf = requestAnimationFrame(function () { raf = 0; if (S.res) drawEvent(S.res.events[S.sel]); }); return; }
      var cv = ev.target.tagName === 'CANVAS' ? ev.target : null; if (!cv || !cv._tr) return; var b = cv.getBoundingClientRect(), t = cv._tr.invX(ev.clientX - b.left);
      [$('ig_evPlot'), $('ig_evPlotV')].forEach(function (c) { var cur = c.parentNode.querySelector('.ig-cur'); if (!c._tr || c.parentNode.classList.contains('hide')) { cur.classList.add('hide'); return; } var x = c._tr.X(t); cur.classList.toggle('hide', x < c._tr.L || x > c._tr.W - c._tr.R); cur.style.left = x + 'px'; });
    });
    wrap.addEventListener('pointerup', function () { if (drag) { drag = null; saveEv(); } });
    wrap.addEventListener('pointerleave', function () { if (!drag) [].forEach.call(wrap.querySelectorAll('.ig-cur'), function (c) { c.classList.add('hide'); }); });
    if (window.ResizeObserver) { var lastW = 0; new ResizeObserver(function () { var w = wrap.clientWidth; if (Math.abs(w - lastW) > 2 && S.res && !drag) { lastW = w; drawEvent(S.res.events[S.sel]); } }).observe(wrap); }
  }
  U.wireEvView = wireEvView;
  function renderDetail() { wireEvView();
    var r = S.res, e = r.events[S.sel]; if (!e) return; var cap = S.cap;
    $('ig_evTitle').textContent = '#' + e.n + ' · ' + coilName(e.group) + (e.cylLabel ? ' · cylinder ' + e.cylLabel : '') + ' · ' + f(e.t * 1e3, 2) + ' ms';
    drawEvent(e);
    $('ig_evLeg').innerHTML = '<span><i style="background:#1f6feb"></i>current</span><span><i style="background:#7a3db8"></i>' + esc(r.refKey ? r.roles[r.refKey] + ' (' + r.refKey + ')' : 'no voltage channel') + (e.firing && e.firing.seen ? '' : ' — faded: no firing from this coil on that probe') + '</span>' + (S.rawClean === 'clean' && r.refKey && r.cleanup[r.refKey] && r.cleanup[r.refKey].display ? '<span><i style="background:#bbb"></i>raw (ghost)</span><span><i style="background:#c026d3"></i>local model (estimate, dotted)</span>' : '') + '<span><i style="background:rgba(15,123,63,.4);height:8px"></i>inductance fit window</span><span><i style="background:rgba(180,35,24,.4);height:8px"></i>turn-off span</span>';
    ringPlots(e); $('ig_record').innerHTML = recordHtml(e);
    $('ig_record').onchange = function (ev) { var t = ev.target; if (t.id === 'ig_moveCoil') { S.setup.groupOverride = Object.assign({}, S.setup.groupOverride); S.setup.groupOverride[e.n] = +t.value; reanalyze(); } };
  }
  function ringPlots(e) {
    var r = S.res, cap = S.cap, t0 = cap.tStart, dt = cap.dt, cur = cap.channels.find(function (c) { return c.key === r.currentKey; }); if (!cur || e.kind === 'firing-only') { plot($('ig_ringOn'), { x0: 0, x1: 1, series: [] }); plot($('ig_ringOff'), { x0: 0, x1: 1, series: [] }); return; }
    var y = r.currentInverted ? cur.data.map(function (v) { return -v; }) : cur.data, ro = e.ringOn, a = e.tOn - 20e-6, b = e.tOn + 600e-6;
    var ser = [{ y: y, t0: t0, dt: dt, color: '#1f6feb' }];
    if (ro && ro.evaluate && ro.status !== 'not measurable') { var dec = ro.dec || 1, n = Math.floor((ro.i1 - ro.i0) / dec), tq = []; for (var k = 0; k < n; k++) tq.push(k * dec * dt); var yy = ro.evaluate(tq); ser.push({ y: yy, t0: t0 + ro.i0 * dt, dt: dec * dt, color: '#d97706', width: 1.6, dash: [4, 2] }); }
    plot($('ig_ringOn'), { x0: a, x1: b, xScale: 1e3, xLabel: 'ms', axes: [{ label: 'A' }], series: ser, title: ro ? (ro.status + (ro.f ? ' · ' + f(ro.f / 1e3, 1) + ' kHz · Q ' + f(ro.Q, 1) : '')) : '', padL: 40 });
    var rf = e.ringFast, rs = e.ringSlow, a2 = e.tOff - 10e-6, b2 = e.tOff + 300e-6, s2 = [{ y: y, t0: t0, dt: dt, color: '#1f6feb' }];
    if (rs && rs.evaluate) { var d2 = rs.dec || 1, n2 = Math.floor((rs.i1 - rs.i0) / d2), tq2 = []; for (k = 0; k < n2; k++) tq2.push(k * d2 * dt); s2.push({ y: rs.evaluate(tq2), t0: t0 + rs.i0 * dt, dt: d2 * dt, color: '#d97706', width: 1.5, dash: [4, 2] }); }
    plot($('ig_ringOff'), { x0: a2, x1: b2, xScale: 1e3, xLabel: 'ms', axes: [{ label: 'A', min: -0.6, max: Math.min(e.peakA * 0.25, 2.5) }], series: s2, spans: rf && rf.i0 ? [{ x0: t0 + rf.i0 * dt, x1: t0 + rf.i1 * dt, color: 'rgba(192,38,211,.10)' }] : [], title: 'slow ring: ' + (rs ? rs.status + (rs.f && rs.status !== 'not detected' ? ' ' + f(rs.f / 1e3, 1) + ' kHz, Q ' + f(rs.Q, 1) : '') : '—') + (rf ? ' · fast ring (shaded): ' + rf.status + (rf.status === 'detected' ? ' ' + f(rf.f / 1e3, 0) + ' kHz' : '') : ''), padL: 40 });
  }
  function row(k, v, t, help) { return '<div class="r"><span class="k">' + k + (help ? ' <button class="ig-q" data-help="' + help + '">?</button>' : '') + '</span><span class="v">' + v + '</span>' + (t ? tag(t) : '') + '</div>'; }
  function ringTxt(o) { if (!o) return '—'; if (o.status === 'not measurable') return 'not measurable on this channel'; if (o.status === 'not detected') return 'not detected'; return o.status + ' · ' + f(o.f / 1e3, 1) + ' kHz' + (o.Q ? ' · Q ' + f(o.Q, 1) + ' · δ ' + f(o.delta, 2) : '') + (o.cycles ? ' · ' + f(o.cycles, 1) + ' cycles' : '') + (o.A ? ' · ' + f(o.A, 3) + ' A' : ''); }
  function recordHtml(e) {
    var r = S.res, h = '', vt = /assumed/.test((e.battery || {}).source || '') ? 'assumed' : 'measured', cl = r.refKey && r.cleanup[r.refKey] && r.cleanup[r.refKey].display && S.rawClean === 'clean' ? 'cleaned' : 'raw';
    if (e.flags && e.flags.length) h += '<div class="sec">Flags</div>' + e.flags.map(function (x) { return '<div class="r"><span class="k">' + esc(x) + '</span></div>'; }).join('');
    if (e.kind !== 'firing-only') {
      h += '<div class="sec">Coil current</div>' + row('Dwell', f(e.dwellMs, 3, 'ms'), 'measured') + row('Peak current', f(e.peakA, 2, 'A'), 'measured') + row('Time to 90 % of peak', f(e.timeTo90Ms, 3, 'ms'), 'measured') + row('Ramp rate (peak ÷ dwell)', f(e.rampRateAms, 2, 'A/ms'), 'derived') + row('Ramp shape', esc(e.shape)) + row('How the charge ends', e.endType === 'current limit' ? 'current limit (flat top ' + f(e.limitMs, 2) + ' ms)' : 'time cutoff (still rising)') + row('Saturation onset', esc(e.satNote) + (fin(e.satRisePct) ? ' · late/early slope ' + IGN.fmtPct(e.satRisePct) : '')) + row('Turn-on step', f(e.initialStepA, 2, 'A'), 'measured') + row('Turn-off (peak → turn-on level)', f(e.turnOffUs, 1, 'µs'), 'measured') + row('Turn-off fall 90 → 10 %', f(e.fall9010Us, 1, 'µs'), 'measured');
      h += '<div class="sec">Inductance, resistance, energy</div>' + row('Supply voltage used', f(e.Vused, 2, 'V') + ' (' + esc(e.battery.source) + (S.setup.driverDrop ? ', minus ' + S.setup.driverDrop + ' V driver drop' : '') + ')', vt, 'battery') + row('Inductance (straight-line fit)', f(e.LmH, 2, 'mH') + ' · fit r² ' + f(e.fit.r2, 4), 'derived', 'L') + row('Fit window', esc(e.fit.how)) + row('RL curve fit', e.rlL ? f(e.rlL, 2, 'mH') + ' · τ ' + f(e.rl.tau * 1e3, 2, 'ms') + ' · quality ' + f(e.rl.quality, 2) : '—', 'derived') + row('Total primary resistance', e.resistance.total != null ? f(e.resistance.total, 2, 'Ω') + ' — ' + esc(e.resistance.tags.total) : '—', e.resistance.total != null ? 'derived' : null, 'R') + row('Steady V/I check', esc(e.resistance.steady)) + row('Coil-only R / driver drop / wiring', e.resistance.coil != null ? f(e.resistance.coil, 2, 'Ω') + ' / ' + f(e.resistance.driver, 2, 'Ω') + ' / ' + f(e.resistance.wiring, 2, 'Ω') : 'needs ' + esc(e.resistance.missing.filter(function (m) { return !/secondary current/.test(m); }).join(' and ')), e.resistance.coil != null ? 'derived' : null) + row('Secondary resistance', e.resistance.secondaryIndex != null ? 'index ' + f(e.resistance.secondaryIndex, 2) + ' (relative only)' : 'needs secondary current', e.resistance.secondaryIndex != null ? 'derived' : null) + row('Stored energy ½LI²', f(e.energyMJ, 0, 'mJ') + (e.energyMJ > IGN.SUGGEST.energyHi ? ' — reads high: check the clamp scale (mV/A) and the coil voltage' : ''), vt === 'assumed' ? 'assumed' : 'derived', 'energy');
      h += '<div class="sec">Coil oscillations (current channel ' + r.currentKey + ')</div>' + row('Turn-on ring', ringTxt(e.ringOn), 'measured', 'ringOn') + row('Switch-off slow ring (25–80 kHz)', ringTxt(e.ringSlow), 'measured', 'ringOff') + row('Switch-off fast ring (100–450 kHz)', ringTxt(e.ringFast), 'measured', 'ringOff') + row('Ratios to turn-on', 'slow ×' + f(e.ratioSlowOn, 2) + ' · fast ×' + f(e.ratioFastOn, 1));
    }
    var fr = e.firing;
    h += '<div class="sec">Firing (' + esc(r.refKey ? r.roles[r.refKey] + ' ' + r.refKey : 'no voltage channel') + ')</div>';
    if (!fr || !fr.seen) { h += row('Firing', 'none on this probe' + (e.kind === 'ramp-only' ? ' (the probe is on another coil/plug)' : '')); if (fr && fr.rejected) h += row('Ignored spike', esc(fr.rejected.why)); }
    else h += row('Firing kV', f(fr.kV, 2, 'kV') + ' (' + fr.polarity + ' polarity, ' + f(fr.lagUs, 1, 'µs') + ' after the current break; sample peak = lower bound)', cl) + row('Pairing', esc(fr.pair)) + row('Spark line', f(fr.sparkLineKV, 2, 'kV') + ' (median of the middle 60 %)', cl, 'burn') + row('Burn time', fr.burnMs ? f(fr.burnMs, 3, 'ms') + ' (from breakdown; ' + f(fr.burnFromSpikeMs, 3) + ' ms from the spike peak)' : esc(fr.note || '—'), cl, 'burn') + row('Spark-line slope', fin(fr.slopeVms) ? f(fr.slopeVms, 0, 'V/ms') + ' (' + IGN.fmtPct(fr.slopePct) + ' over the burn)' : '—', cl) + row('Hash (turbulence)', fin(fr.hashVrms) ? f(fr.hashVrms, 0, 'V rms') + ' · ' + f(fr.hashNorm * 100, 0) + '% of line' : '—', cl) + row('End of burn', esc(fr.endTransition || '—')) + row('Ringing after the burn', fr.post ? (fr.post.fit && fr.post.fit.status === 'detected' ? ringTxt(fr.post.fit) : 'not detected (' + fr.post.count + ' swings above noise)') : '—', cl);
    if (e.kind !== 'firing-only') h += '<div class="sec">Grouping</div>' + row('Coil', '<select id="ig_moveCoil">' + Object.keys(r.groupNames).map(function (g) { return '<option value="' + g + '"' + (+g === e.group ? ' selected' : '') + '>' + esc(r.groupNames[g]) + '</option>'; }).join('') + '</select>') + row('Cylinder', esc(e.cylLabel || '—'));
    return h;
  }
  function renderPins() {
    var r = S.res; $('ig_pinCard').style.display = S.pinned.length ? '' : 'none'; ['A', 'B'].forEach(function (s, j) { var i = S.pinned[j], cv = $('ig_pin' + s); if (i == null || !r.events[i]) { plot(cv, { x0: 0, x1: 1, series: [] }); $('ig_pin' + s + 't').textContent = j ? 'Pin a second event to compare.' : ''; return; } var e = r.events[i]; eventPlot(cv, e, { compact: true, title: '#' + e.n + ' ' + coilName(e.group) }); $('ig_pin' + s + 't').textContent = 'peak ' + f(e.peakA, 2) + ' A · dwell ' + f(e.dwellMs, 2) + ' ms · L ' + f(e.LmH, 2) + ' mH' + (e.firing && e.firing.seen ? ' · ' + f(e.firing.kV, 1) + ' kV · burn ' + f(e.firing.burnMs, 2) + ' ms' : ''); });
  }
  function renderCoils() {
    var r = S.res, cap = S.cap, cur = cap.channels.find(function (c) { return c.key === r.currentKey; });
    $('ig_coils').innerHTML = r.coils.map(function (c) { var hc = c.health.split(' ')[0]; return '<div class="ig-coil"><h3><span class="ig-dot" style="background:' + COIL_COLORS[c.group % 8] + '"></span><input data-gname="' + c.group + '" value="' + esc(c.name) + '" title="Rename this coil"><span class="ig-health ' + hc + '">' + esc(c.health) + '</span></h3><canvas data-cr="' + c.group + '" height="110"></canvas><canvas data-cf="' + c.group + '" height="90"></canvas><div class="kv"><div>Events</div><div>' + c.n + '</div><div>Dwell / peak</div><div>' + f(c.dwellMs, 2) + ' ms / ' + f(c.peakA, 2) + ' A</div><div>Inductance</div><div>' + f(c.LmH, 2) + ' mH</div><div>Turn-on ring</div><div>' + (fin(c.ringOnF) ? f(c.ringOnF / 1e3, 1) + ' kHz, Q ' + f(c.ringOnQ, 1) : 'not detected') + '</div><div>Firings on probe</div><div>' + c.firings + (c.firings ? ' · ' + f(c.kV, 1) + ' kV · burn ' + f(c.burnMs, 2) + ' ms' : '') + '</div></div><ul>' + c.drivers.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + c.info.map(function (d) { return '<li class="info">' + esc(d.text) + '</li>'; }).join('') + '</ul></div>'; }).join('');
    r.coils.forEach(function (c) {
      var evs = r.events.filter(function (e) { return e.group === c.group && e.kind !== 'firing-only'; }), cv = document.querySelector('[data-cr="' + c.group + '"]'), maxD = Math.max.apply(null, evs.map(function (e) { return e.dwellMs; })) * 1e-3 + 0.3e-3;
      var ser = evs.map(function (e) { var a = e.iOn - Math.round(0.2e-3 / cap.dt), n = Math.round((maxD + 0.2e-3) / cap.dt), y = new Float64Array(n); for (var k = 0; k < n; k++) y[k] = (r.currentInverted ? -1 : 1) * cur.data[a + k]; return { y: y, t0: -0.2e-3, dt: cap.dt, color: COIL_COLORS[c.group % 8], alpha: 0.6 }; });
      plot(cv, { x0: -0.2e-3, x1: maxD, xScale: 1e3, xLabel: 'ms from turn-on', axes: [{ label: 'A' }], series: ser, title: 'stacked ramps', padL: 36 });
      var cf = document.querySelector('[data-cf="' + c.group + '"]'), vk = r.refKey, vs = vk && voltSeries(vk, S.rawClean === 'clean'), fe = evs.filter(function (e) { return e.firing && e.firing.seen; });
      if (vs && fe.length) plot(cf, { x0: -0.1e-3, x1: 2.4e-3, xScale: 1e3, xLabel: 'ms from switch-off', axes: [{ label: vs.unit, scale: vs.scale }], series: fe.map(function (e) { var a = e.iOff - Math.round(0.1e-3 / cap.dt), n = Math.round(2.5e-3 / cap.dt), y = new Float64Array(n); for (var k = 0; k < n; k++) y[k] = vs.y[a + k]; return { y: y, t0: -0.1e-3, dt: cap.dt, color: '#7a3db8', alpha: 0.6 }; }), title: 'stacked firings (' + vk + ')', padL: 36 });
      else { plot(cf, { x0: 0, x1: 1, series: [], title: 'no firings on the voltage probe for this coil', padL: 36 }); cf.setAttribute('aria-label', 'no firings on the voltage probe for this coil'); }
    });
    $('ig_coils').onchange = function (ev) { var t = ev.target; if (t.dataset.gname != null) { S.setup.groupNames = Object.assign({}, S.setup.groupNames); S.setup.groupNames[t.dataset.gname] = t.value; saveSetup(); reanalyze(); } };
  }
  function renderCompare() {
    var r = S.res, kg = loadKg(), rows = [['Dwell (ms)', 'dwellMs', 2, 'dwell'], ['Peak current (A)', 'peakA', 2, 'peak'], ['Time to 90 % (ms)', 'timeTo90Ms', 2], ['Early ramp slope (A/ms)', 'earlySlope', 3, 'slope'], ['Inductance (mH)', 'LmH', 2, 'L'], ['Total R, RL fit (Ω)', 'rlR', 2], ['Stored energy (mJ)', 'energyMJ', 0], ['Fall 90→10 % (µs)', 'fall9010Us', 1], ['Turn-on ring (kHz)', 'ringOnF', 1, null, 1e-3], ['Turn-on ring Q', 'ringOnQ', 1], ['Slow switch-off ring (kHz)', 'ringSlowF', 1, null, 1e-3], ['Fast ring present', 'ringFastFrac', 0, null, 100], ['Firing kV (probe)', 'kV', 1], ['Burn (ms)', 'burnMs', 2]];
    var h = '<thead><tr><th class="l">measure</th>' + r.coils.map(function (c) { return '<th>' + esc(c.name) + '</th>'; }).join('') + '<th class="l">what stands out</th></tr></thead><tbody>';
    rows.forEach(function (q) { var vals = r.coils.map(function (c) { return c[q[1]] * (q[4] || 1); }), m = DSP.median(vals.filter(fin)); var reason = q[3] ? r.coils.map(function (c) { var d = c.dev[q[3]]; return fin(d) && Math.abs(d) > (q[3] === 'dwell' ? 15 : q[3] === 'L' || q[3] === 'slope' ? 8 : 10) ? c.name + ' ' + IGN.fmtPct(d) : ''; }).filter(Boolean).join('; ') : ''; if (q[3] === 'peak' && reason) reason += ' — follows the PCM\u2019s dwell where the slope matches'; h += '<tr><td class="l">' + q[0] + '</td>' + vals.map(function (v, j) { var d = fin(v) && fin(m) && m ? (v / m - 1) * 100 : NaN; var kgc = kg && kg.coils[j]; return '<td title="' + (fin(d) ? IGN.fmtPct(d) + ' vs median' : '') + '">' + (q[1] === 'ringFastFrac' ? f(v, 0) + '%' : f(v, q[2])) + (kgc && fin(kgc[q[1]]) ? '<div class="hint">KG ' + f(kgc[q[1]] * (q[4] || 1), q[2]) + '</div>' : '') + '</td>'; }).join('') + '<td class="reason">' + esc(reason) + '</td></tr>'; });
    h += '<tr><td class="l"><b>Health</b></td>' + r.coils.map(function (c) { return '<td><span class="ig-health ' + c.health.split(' ')[0] + '">' + esc(c.health) + '</span></td>'; }).join('') + '<td class="reason">' + esc(r.coils.map(function (c) { return c.name + ': ' + c.drivers[0]; }).join(' · ')) + '</td></tr></tbody>';
    $('ig_cmp').innerHTML = h;
  }
  function renderViews() {
    var r = S.res, cap = S.cap, mode = S.viewMode, sig = $('ig_viewSig').value, cur = cap.channels.find(function (c) { return c.key === r.currentKey; }), vs = r.refKey && voltSeries(r.refKey, S.rawClean === 'clean');
    var evs = r.events.filter(function (e) { return e.kind !== 'firing-only' && !e.truncated; }); if (sig === 'v' && !vs) sig = 'i';
    var src = sig === 'v' ? vs.y : cur.data, unitScale = sig === 'v' ? vs.scale : 1, pre = sig === 'v' ? 0.3e-3 : 6e-3, post = sig === 'v' ? 2.6e-3 : 0.4e-3, n = Math.round((pre + post) / cap.dt);
    if (mode === 'parade') { var o = IGN.parseOrder(S.setup.firingOrder); evs = evs.slice().sort(function (a, b) { var ka = o && a.cyl ? o.indexOf(a.cyl) : a.group, kb = o && b.cyl ? o.indexOf(b.cyl) : b.group; return ka - kb || a.n - b.n; }); }
    var rowsN = mode === 'super' ? 1 : evs.length, amp = 0; evs.forEach(function (e) { for (var k = 0; k < n; k += 7) { var v = Math.abs(src[e.iOff - Math.round(pre / cap.dt) + k] || 0); if (v > amp) amp = v; } });
    var gap = mode === 'raster' ? amp * 0.35 : amp * 1.1, series = [], pts = [];
    evs.forEach(function (e, j) { var a = e.iOff - Math.round(pre / cap.dt), y = new Float64Array(n), off = mode === 'super' ? 0 : -j * gap; for (var k = 0; k < n; k++) y[k] = (src[a + k] || 0) * (sig === 'i' && r.currentInverted ? -1 : 1) + off; series.push({ y: y, t0: -pre, dt: cap.dt, color: COIL_COLORS[(e.group || 0) % 8], alpha: mode === 'super' ? 0.55 : 0.9 }); if (mode !== 'super') pts.push({ x: -pre, y: off, r: 0.1, label: '#' + e.n + ' ' + (e.cylLabel ? 'cyl ' + e.cylLabel : coilName(e.group)), color: '#333', dy: -4 }); });
    var cv = $('ig_view'); cv.setAttribute('height', mode === 'super' ? 300 : Math.min(900, Math.max(300, rowsN * (mode === 'raster' ? 22 : 40))));
    plot(cv, { x0: -pre, x1: post, xScale: 1e3, xLabel: 'ms from switch-off', axes: [{ label: sig === 'v' ? vs.unit : 'A', scale: unitScale, min: mode === 'super' ? undefined : -(rowsN - 1) * gap - amp * 1.05, max: amp * 1.1 }], series: series, points: pts, padL: 120 });
    var sp = r.spacing; $('ig_spacing').innerHTML = sp && sp.devDeg ? 'Firing spacing (expected ' + f(sp.expectedDeg, 0) + '° between firings): deviations ' + sp.devDeg.map(function (d) { return (d >= 0 ? '+' : '') + d.toFixed(1) + '°'; }).join(', ') : (r.groups > 1 ? 'Parade order: ' + (IGN.parseOrder(S.setup.firingOrder) ? 'firing order' : 'coil position') + '. Each row is one firing, aligned at switch-off.' : '');
  }
  function renderCleanupSel() { var sel = $('ig_clCh'), keys = Object.keys(S.res.cleanup), cur = sel.value; sel.innerHTML = keys.map(function (k) { return '<option value="' + k + '">' + k + ' · ' + esc(S.res.roles[k]) + '</option>'; }).join(''); var best = keys.find(function (k) { return S.res.cleanup[k].ts; }); sel.value = keys.indexOf(cur) >= 0 ? cur : (best || keys[0] || ''); }
  function renderCleanup() {
    var r = S.res, k = $('ig_clCh').value, cl = r.cleanup[k], cap = S.cap; if (!cl) { $('ig_clText').textContent = 'No voltage channel to clean.'; plot($('ig_clPlot'), { x0: 0, x1: 1, series: [] }); return; }
    $('ig_clText').innerHTML = '<b>' + esc(cl.ts ? cl.text.replace(/\.$/, '') + ' on ' + k + '.' : cl.text) + '</b>' + (cl.ts ? ' · between-event noise ' + f(cl.rmsBefore, 3) + ' → ' + f(cl.rmsAfter, 3) + ' (' + f(cl.improvement, 1) + '× lower) · learned from ' + cl.ts.cleanCycles + ' clean cycles with a per-cycle timing correction' + (cl.unexpected && cl.unexpected.length ? ' · <span style="color:#a15c00">' + cl.unexpected.length + ' unexpected event(s) between firings (kept, not erased)</span>' : '') : '');
    var c = cap.channels.find(function (x) { return x.key === k; }), e = r.events.find(function (q) { return q.group === r.groupsByChannel[k] && q.kind !== 'firing-only'; }) || r.events[S.sel], w = e ? [e.tOn - 4e-3, e.tOff + 6e-3] : [cap.tStart, cap.tStart + 0.02];
    var series = [], spans = [];
    if (cl.ts && cl.states) { var st = cl.states, a = Math.max(0, Math.floor((w[0] - cap.tStart) / cap.dt)), b = Math.min(cap.n, Math.ceil((w[1] - cap.tStart) / cap.dt)), cur = st[a], s0 = a; for (var i = a; i <= b; i++) { if (i === b || st[i] !== cur) { if (cur !== 0) spans.push({ x0: cap.tStart + s0 * cap.dt, x1: cap.tStart + i * cap.dt, color: cur === 1 ? 'rgba(31,111,235,.08)' : cur === 2 ? 'rgba(15,123,63,.08)' : 'rgba(224,161,0,.16)', label: cur === 1 ? 'own dwell (gain ' + f(cl.ts.gains[1], 2) + ')' : cur === 2 ? 'after burn (gain ' + f(cl.ts.gains[2], 2) + ')' : 'firing: not separable (flagged)', text: '#5d6b78' }); cur = st[i]; s0 = i; } } }
    if (S.clMode === 'removed' && cl.ts) series.push({ y: cl.ts.removed, t0: cap.tStart, dt: cap.dt, color: '#b42318' });
    else { series.push({ y: c.data, t0: cap.tStart, dt: cap.dt, color: '#9aa5b1', width: 1 }); if (cl.display) series.push({ y: cl.display, t0: cap.tStart, dt: cap.dt, color: '#0b5cad', width: 1.3 }); if (cl.models) cl.models.forEach(function (m) { series.push({ y: m.y, t0: cap.tStart + m.i0 * cap.dt, dt: cap.dt, color: '#c026d3', dash: [2, 3], width: 1.6 }); }); }
    var pts = []; if (cl.ts && S.clMode !== 'removed') { var un = cl.ts.unreliable, a2 = Math.max(0, Math.floor((w[0] - cap.tStart) / cap.dt)), b2 = Math.min(cap.n, Math.ceil((w[1] - cap.tStart) / cap.dt)), stp = Math.max(1, Math.floor((b2 - a2) / 1500)); for (i = a2; i < b2; i += stp) if (un[i] && cl.states[i] !== -1) pts.push({ x: cap.tStart + i * cap.dt, y: cl.display[i], r: 1.5, color: '#e0a100' }); }
    (cl.unexpected || []).forEach(function (u) { var t = cap.tStart + u.t; if (t >= w[0] && t <= w[1]) pts.push({ x: t, y: cl.display ? cl.display[u.i] : c.data[u.i], r: 4, color: '#a15c00', label: 'unexpected' }); });
    plot($('ig_clPlot'), { x0: w[0], x1: w[1], xScale: 1e3, xLabel: 'ms', axes: [{ label: k + ' (' + (r.roles[k] === 'Secondary voltage' ? 'V' : 'V') + ')' }], series: series, spans: spans, points: pts, title: e ? 'Around event #' + e.n + ' (' + coilName(e.group) + ')' : '' });
    $('ig_clLeg').innerHTML = S.clMode === 'removed' ? '<span><i style="background:#b42318"></i>removed interference (template × state gain)</span>' : '<span><i style="background:#9aa5b1"></i>raw (never changed)</span>' + (cl.display ? '<span><i style="background:#0b5cad"></i>cleaned</span><span><i style="background:#c026d3"></i>local model under the firing (estimate, dotted)</span><span><i style="background:#e0a100;height:6px;width:6px;border-radius:50%"></i>flagged unreliable samples</span>' : '');
    $('ig_clGains').innerHTML = cl.ts ? '<table style="margin-top:8px;max-width:620px"><thead><tr><th class="l">circuit state</th><th>estimated gain</th><th>samples</th></tr></thead><tbody>' + [['At rest / other coils', 0], ['This coil charging (own dwell)', 1], ['Right after the spark (2 ms)', 2]].map(function (q) { var gi = cl.ts.gainInfo[q[1]]; return '<tr><td class="l">' + q[0] + '</td><td>' + f(cl.ts.gains[q[1]], 2) + '</td><td>' + (gi ? gi.samples.toLocaleString() : '—') + '</td></tr>'; }).join('') + '<tr><td class="l">Switch-off + burn</td><td colspan="2" class="reason">not separable from the real signal: left as raw, flagged, local model drawn dotted</td></tr></tbody></table>' : '';
  }

  /* ---------------- known good (hook; integrates with 2.4.0 Upload Known Good later) ---------------- */
  var KGK = 'dta.ignKG.v1';
  function kgKey() { return veh().key ? veh().key() || 'default' : 'default'; }
  function loadKg() { try { return (JSON.parse(localStorage.getItem(KGK) || '{}') || {})[kgKey()] || null; } catch (e) { return null; } }
  function saveKnownGood(res0, name0) { var res = res0 && res0.coils ? res0 : S.res; if (!res) return; var all = {}; try { all = JSON.parse(localStorage.getItem(KGK) || '{}') || {}; } catch (e) { } all[kgKey()] = { file: (res0 && res0.coils ? name0 : S.cap.fileName) || 'capture', savedAt: new Date().toISOString(), coils: res.coils.map(function (c) { var o = {}; ['name', 'dwellMs', 'peakA', 'timeTo90Ms', 'earlySlope', 'LmH', 'rlR', 'energyMJ', 'fall9010Us', 'ringOnF', 'ringOnQ', 'ringSlowF', 'ringFastFrac', 'kV', 'burnMs'].forEach(function (k) { o[k] = c[k]; }); return o; }) }; try { localStorage.setItem(KGK, JSON.stringify(all)); } catch (e) { } renderKg(); renderCompare(); }
  function renderKg() { var kg = loadKg(); $('ig_kgInfo').textContent = kg ? 'Known good: ' + kg.file + ' (saved ' + kg.savedAt.slice(0, 10) + ') — shown as KG in the comparison table.' : 'No known-good reference saved for this vehicle yet.'; }
  function clearKg() { var all = {}; try { all = JSON.parse(localStorage.getItem(KGK) || '{}') || {}; } catch (e) { } delete all[kgKey()]; try { localStorage.setItem(KGK, JSON.stringify(all)); } catch (e) { } renderKg(); if (S.res) renderCompare(); }
  U.knownGood = { load: loadKg, save: saveKnownGood, saveFrom: function (res, name) { saveKnownGood(res, name); }, clear: clearKg, key: kgKey };

  /* ---------------- teaching animation, synced to a cursor on the real waveform ---------------- */
  var tPlayT = null;
  function teachPlay() { if (tPlayT) { cancelAnimationFrame(tPlayT); tPlayT = null; $('ig_tPlay').textContent = '▶ Play'; return; } $('ig_tPlay').textContent = '❚❚ Pause'; var t0 = performance.now(), v0 = +$('ig_tCur').value; (function fr(now) { var v = (v0 + (now - t0) / 6) % 1000; $('ig_tCur').value = v; teachRender(v / 1000); tPlayT = requestAnimationFrame(fr); })(t0); }
  function teachRender(u) {
    var r = S.res, e = r && r.events[S.sel] && r.events[S.sel].kind !== 'firing-only' ? r.events[S.sel] : null, demo = !e, phase, t, wv = $('ig_tWave'); if (!wv) return;
    var w0, w1, tc, tOn, tOff, tEnd;
    if (!demo) { var cap = S.cap, wnd = evWindow(e); w0 = wnd[0]; w1 = wnd[1]; tOn = e.tOn; tOff = e.tOff; tEnd = e.firing && e.firing.iBurnEnd ? cap.tStart + e.firing.iBurnEnd * cap.dt : tOff + 1.6e-3; }
    else { w0 = -0.5; w1 = 7.5; tOn = 0; tOff = 4.5; tEnd = 6.1; }
    tc = w0 + u * (w1 - w0); phase = tc < tOn ? 'rest' : tc < tOff ? 'charge' : tc < tOff + (demo ? 0.08 : 15e-6) ? 'break' : tc < tEnd ? 'burn' : tc < tEnd + (demo ? 0.8 : 0.6e-3) ? 'ring' : 'rest';
    if (!demo) { eventPlot(wv, e, { compact: true }); var tr = wv._tr, g = wv.getContext('2d'); g.strokeStyle = '#111'; g.lineWidth = 2; g.beginPath(); g.moveTo(tr.X(tc), tr.T); g.lineTo(tr.X(tc), tr.H - tr.B); g.stroke(); }
    else { var n = 800, yi = new Float64Array(n), yv = new Float64Array(n); for (var k = 0; k < n; k++) { var tt = w0 + k / n * (w1 - w0); yi[k] = tt < 0 ? 0 : tt < 4.5 ? tt * 1.6 + 0.15 * Math.exp(-tt * 6) * Math.sin(tt * 115) : tt < 4.55 ? 7.2 * (1 - (tt - 4.5) / 0.05) : 0; yv[k] = tt < 4.5 ? 0 : tt < 4.53 ? 9 : tt < 6.1 ? 1.1 - 0.1 * (tt - 4.5) : tt < 7 ? 1.4 * Math.exp(-(tt - 6.1) * 5) * Math.sin((tt - 6.1) * 40) : 0; }
      plot(wv, { x0: w0, x1: w1, xLabel: 'ms (demo)', axes: [{ label: 'A', min: -1, max: 9 }, { label: 'kV', min: -2, max: 10 }], series: [{ y: yi, t0: w0, dt: (w1 - w0) / n, color: '#1f6feb' }, { y: yv, t0: w0, dt: (w1 - w0) / n, color: '#7a3db8', axis: 1 }], vlines: [{ x: tc, color: '#111', dash: [] }], title: 'DEMO — load a capture to sync with a real event' }); }
    var TXT = { rest: 'At rest: the driver is off, no current flows, the coil holds no energy.', charge: 'Charging: the driver connects the primary to the battery. Current ramps up and the magnetic field grows (energy ½·L·I²). The small wiggle at the start is the turn-on ring.', break: 'Switch-off: the driver opens. The field collapses and the secondary voltage shoots up until the plug gap breaks down — the firing line.', burn: 'Burn: the spark now conducts at a much lower, fairly flat voltage (spark line) while the stored energy drains into the gap.', ring: 'Ringing: the spark goes out; leftover energy sloshes between the coil’s inductance and capacitance and dies away.' };
    $('ig_tText').innerHTML = (demo ? '<b>Demo</b> (labeled example waveform). ' : '<b>Event #' + e.n + '</b> — ') + esc(TXT[phase]);
    drawCoil($('ig_tAnim'), phase, u);
  }
  function drawCoil(cv, phase, u) {
    var c = fitCanvas(cv), g = c.g, W = c.w, H = c.h; g.clearRect(0, 0, W, H); g.fillStyle = '#fbfcfd'; g.fillRect(0, 0, W, H);
    var cx = W * 0.45, cy = H * 0.5, on = phase === 'charge', fieldA = phase === 'charge' ? Math.min(1, 0.25 + u * 1.5) : phase === 'break' ? 0.8 : phase === 'burn' ? 0.35 : phase === 'ring' ? 0.12 : 0;
    // battery
    g.fillStyle = '#dbe7f5'; g.strokeStyle = '#5d6b78'; g.fillRect(16, cy - 26, 40, 52); g.strokeRect(16, cy - 26, 40, 52); g.fillStyle = '#17202a'; g.font = '12px sans-serif'; g.textAlign = 'center'; g.fillText('12 V', 36, cy + 4);
    // field lines
    for (var k = 1; k <= 4; k++) { g.strokeStyle = 'rgba(31,111,235,' + (fieldA * (1 - k * 0.18)).toFixed(2) + ')'; g.lineWidth = 2; g.beginPath(); g.ellipse(cx, cy, 34 + k * 14 * fieldA + 4, 20 + k * 9 * fieldA + 3, 0, 0, 7); g.stroke(); }
    // core + windings
    g.fillStyle = '#9aa5b1'; g.fillRect(cx - 40, cy - 8, 80, 16); g.strokeStyle = '#b45309'; g.lineWidth = 3; for (var i = 0; i < 6; i++) { g.beginPath(); g.ellipse(cx - 30 + i * 12, cy, 4, 14, 0, 0, 7); g.stroke(); }
    g.strokeStyle = '#7a3db8'; g.lineWidth = 1.2; for (i = 0; i < 14; i++) { g.beginPath(); g.ellipse(cx - 36 + i * 5.5, cy, 3, 19, 0, 0, 7); g.stroke(); }
    // primary circuit wires (current glow when charging)
    g.strokeStyle = on ? '#1f6feb' : '#9aa5b1'; g.lineWidth = on ? 3.5 : 2; g.beginPath(); g.moveTo(56, cy - 14); g.lineTo(cx - 36, cy - 14); g.moveTo(56, cy + 14); g.lineTo(cx - 60, cy + 14); g.stroke();
    // driver switch
    g.strokeStyle = '#17202a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx - 60, cy + 14); g.lineTo(cx - 60 + 18, cy + 14 - (on ? 0 : 12)); g.stroke(); g.fillStyle = '#17202a'; g.font = '11px sans-serif'; g.fillText(on ? 'driver ON' : 'driver OFF', cx - 52, cy + 40);
    // plug + spark
    var px = W * 0.83; g.strokeStyle = '#7a3db8'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx + 40, cy); g.lineTo(px, cy); g.lineTo(px, cy + 30); g.stroke(); g.fillStyle = '#ddd'; g.fillRect(px - 10, cy + 30, 20, 26); g.fillStyle = '#5d6b78'; g.fillRect(px - 2, cy + 56, 4, 10); g.fillRect(px - 8, cy + 76, 16, 4);
    if (phase === 'break' || phase === 'burn') { g.strokeStyle = phase === 'break' ? '#f59e0b' : '#fb923c'; g.lineWidth = phase === 'break' ? 4 : 2.5; g.beginPath(); g.moveTo(px, cy + 66); for (var z = 0; z < 4; z++) g.lineTo(px + (z % 2 ? 5 : -5), cy + 68 + z * 2); g.lineTo(px, cy + 76); g.stroke(); }
    g.fillStyle = '#17202a'; g.font = '600 13px sans-serif'; g.textAlign = 'left'; g.fillText({ rest: 'At rest', charge: 'Charging', break: 'Switch-off → firing', burn: 'Spark burning', ring: 'Ringing' }[phase], 14, 20);
  }
  U._internal = { teachRender: teachRender, renderAll: renderAll, openSetup: openSetup, eventPlot: eventPlot, batteryHelp: batteryHelp };
})();

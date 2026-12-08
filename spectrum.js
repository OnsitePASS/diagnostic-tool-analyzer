/* ===== DTA 2.5 · spectrum.js — Spectrum + Order Spectrum compute layer (no DOM) =====
   SPEC.compute(x, fs, opts)        one-shot FFT / Welch / spectrogram / labelled peak list (pure; runs in a Worker or inline)
   SPEC.run(x, fs, opts)            Promise; computes in a Web Worker built from DSP.factorySource() (falls back inline)
   SPEC.orderFromCkp(res, opts)     Order Spectrum from a CKP.analyze() result (per-tooth RPM vs crank angle)
   SPEC.labelPeak(f, ctx)           plain-word label for a spectral peak
   Depends on DSP (dsp.js). */
(function (root, factory) {
  var D = (typeof module === 'object' && module.exports) ? require('./dsp.js') : root.DSP;
  var api = factory(D, root, factory.toString());
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SPEC = api;
})(typeof self !== 'undefined' ? self : this, function (D, root, factorySrc) {
  'use strict';
  var MAX_SAMPLES = 4194304;   // 4 M samples per analysis window (memory guard for huge captures)
  function labelPeak(f, ctx) {
    ctx = ctx || {}; var L = [];
    if (ctx.interference && ctx.interference.f) { var k = Math.round(f / ctx.interference.f); if (k >= 1 && k <= 20 && Math.abs(f - k * ctx.interference.f) < Math.max(2, 0.005 * f)) L.push(k === 1 ? 'repeating interference' : 'interference ×' + k); }
    [50, 60].forEach(function (m) { var k = Math.round(f / m); if (k >= 1 && k <= 9 && Math.abs(f - k * m) < 0.6 && !L.length) L.push(m + ' Hz mains' + (k > 1 ? ' ×' + k : '')); });
    if (ctx.rpm) { var ord = f / (ctx.rpm / 60); var o2 = Math.round(ord * 2) / 2; if (o2 >= 0.5 && o2 <= 16 && Math.abs(ord - o2) < 0.06) L.push('engine order ' + o2); }
    if (ctx.bands) ctx.bands.forEach(function (b) { if (f >= b.lo && f <= b.hi) L.push(b.label); });
    if (ctx.fs && f > 0.45 * ctx.fs) L.push('near the sample-rate limit (may be aliased)');
    return L.join(', ');
  }
  function compute(x, fs, opts) {
    opts = opts || {}; var t0 = Date.now(), n = x.length, note = [];
    var dec = 1; if (n > MAX_SAMPLES) { dec = Math.ceil(n / MAX_SAMPLES); note.push('Window had ' + n.toLocaleString() + ' samples; averaged every ' + dec + ' samples (new rate ' + (fs / dec / 1e3).toFixed(1) + ' kS/s) to stay inside memory.'); }
    var y = dec > 1 ? D.blockMean(x, dec) : (x instanceof Float64Array ? x : Float64Array.from(x)), fsd = fs / dec;
    var welch = opts.average !== 'none', nfft = opts.nfft || (welch ? Math.min(D.nextPow2(y.length) / 2 || 2, 65536) : Math.min(D.nextPow2(y.length), 1 << 22));
    if (welch && nfft > y.length) nfft = Math.max(16, D.nextPow2(y.length) / 2);
    var sp = D.spectrum(y, fsd, { window: opts.window || 'hann', average: welch ? 'welch' : 'none', nfft: nfft, overlap: 0.5 });
    var fmax = Math.min(opts.fmax || fsd / 2, fsd / 2), pk = D.peaks(sp, { n: opts.nPeaks || 12, fmin: opts.fmin || sp.df * 2, fmax: fmax, minProminenceDb: 6, minSpacingHz: sp.df * 3 });
    var interf = opts.interference || null; if (!interf && opts.findInterference !== false && y.length > 4096) { var di = D.detectPeriodicInterference(y, fsd, { fmax: Math.min(20000, fsd / 2.5) }); if (di.found) interf = { f: di.f, harmonics: di.harmonics.length }; }
    pk.forEach(function (p) { p.label = labelPeak(p.f, { interference: interf, rpm: opts.rpm, bands: opts.bands, fs: fsd }); });
    var out = { f: sp.f, mag: sp.mag, db: sp.db, df: sp.df, window: sp.window, nseg: sp.nseg, nfft: sp.nfft, seg: sp.seg, resolutionHz: sp.resolutionHz, fs: fsd, decimated: dec, peaks: pk, interference: interf, note: note, samples: y.length };
    if (opts.spectrogram !== false) { var sn = opts.sgNfft || Math.min(4096, Math.max(256, D.nextPow2(Math.floor(y.length / 64)))); out.sg = D.spectrogram(y, fsd, { nfft: sn, window: opts.window || 'hann', maxFrames: 400 }); }
    out.ms = Date.now() - t0;
    return out;
  }
  var worker = null, seq = 0, pending = {}, workerUrl = null;
  function makeWorker() {
    if (worker !== null) return worker; worker = false;
    try {
      if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || !D.factorySource) return false;
      var src = 'var DSP = ' + D.factorySource() + ';\nvar SPEC = (' + factorySrc + ')(DSP, self);\nself.onmessage = function (ev) { var m = ev.data; try { var r = SPEC.compute(m.x, m.fs, m.opts); var tr = [r.f.buffer, r.mag.buffer, r.db.buffer]; if (r.sg) tr.push(r.sg.data.buffer); self.postMessage({ id: m.id, ok: true, r: r }, tr); } catch (e) { self.postMessage({ id: m.id, ok: false, err: String(e && e.message || e) }); } };';
      var url = workerUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = function (ev) { var p = pending[ev.data.id]; if (!p) return; delete pending[ev.data.id]; ev.data.ok ? p.res(ev.data.r) : p.rej(new Error(ev.data.err)); };
      worker.onerror = function () { worker = false; Object.keys(pending).forEach(function (k) { pending[k].fallback(); delete pending[k]; }); };
    } catch (e) { worker = false; }
    return worker;
  }
  function run(x, fs, opts) {
    var w = makeWorker();
    return new Promise(function (res, rej) {
      var inline = function () { try { var r = compute(x, fs, opts); r.inline = true; res(r); } catch (e) { rej(e); } };
      if (!w) return setTimeout(inline, 0);
      var id = ++seq, copy = x instanceof Float64Array ? new Float64Array(x) : Float64Array.from(x);
      pending[id] = { res: function (r) { r.worker = true; res(r); }, rej: rej, fallback: inline };
      w.postMessage({ id: id, x: copy, fs: fs, opts: opts }, [copy.buffer]);
    });
  }
  /* Order Spectrum from CKP.analyze(): res.fill.ang (continuous crank °) + res.rpmF (per tooth), steady window by default */
  function orderFromCkp(res, opts) {
    opts = opts || {}; if (!res || res.error || !res.fill || !res.rpmF) return { ok: false, text: res && res.error ? res.error : 'Run the CKP CMP Firing analysis first (needs a CKP channel).' };
    var useAll = opts.window === 'all', t0 = opts.t0 != null ? opts.t0 : res.idleT0, t1 = opts.t1 != null ? opts.t1 : res.idleT1, ang = [], rpm = [];
    for (var i = 1; i < res.rpmF.length; i++) { var t = res.tF[i]; if (!useAll && !(t > t0 && t <= t1)) continue; if (res.fill.isSyn && res.fill.isSyn[i] && opts.skipSynthetic) continue; ang.push(res.fill.ang[i]); rpm.push(res.rpmF[i]); }
    var cyl = opts.cylinders || res.cyl || 0, step = Math.max(1, (res.wheel && res.wheel.pitch ? res.wheel.pitch / 2 : 3));
    var o = D.orderSpectrum(ang, rpm, { cylinders: cyl, stepDeg: step, maxOrder: opts.maxOrder || Math.max(cyl || 4, 6) + 2 });
    o.window = useAll ? 'whole capture' : 'steady window ' + (t0 != null ? t0.toFixed(2) : '?') + '–' + (t1 != null ? t1.toFixed(2) : '?') + ' s'; o.cylinders = cyl; o.teeth = ang.length;
    if (o.ok) { var one = o.fullOrders.find(function (p) { return p.order === 1; }); o.order1Note = one && o.firingMag && one.mag > 0.5 * o.firingMag ? 'Strong 1st order: once-per-revolution speed change (flywheel/reluctor runout, a pair of cylinders, or a misread tooth).' : ''; }
    return o;
  }
  /* 2.5.1 item 14: release the worker (its own heap) when nothing is loaded; a later run() makes a fresh one */
  function reset() { var w = worker; worker = null; Object.keys(pending).forEach(function (k) { try { pending[k].fallback(); } catch (e) { } delete pending[k]; }); if (w) { try { w.terminate(); } catch (e) { } } if (workerUrl) { try { URL.revokeObjectURL(workerUrl); } catch (e) { } workerUrl = null; } return !!w; }
  var api = { reset: reset, compute: compute, run: run, orderFromCkp: orderFromCkp, labelPeak: labelPeak, MAX_SAMPLES: MAX_SAMPLES, makeWorker: makeWorker };
  return api;
});

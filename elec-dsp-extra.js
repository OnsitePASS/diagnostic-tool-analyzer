/* ===== elec-dsp-extra.js — Electronics Analysis DSP helpers (DTA 2.5) =====
 * Owner: Electronics Analysis build.  Pure functions, no DOM.
 *
 * 1) DSPX.get(name): returns the shared dsp.js function (window.DSP / require('./dsp.js')) when it exists,
 *    otherwise a LOCAL STUB with the same signature as documented in DSP-API.md.  Stubs are marked
 *    "STUB" below; once dsp.js ships, the shared version is used automatically (resolved at call time).
 * 2) Extra functions that DSP-API.md does not have (marked "EXTRA").  These are candidates for merging
 *    into dsp.js by its owner: lstsq, deriv, cumtrapz, rms, phasorAt, expFit, foldScore, crossings,
 *    activeRegions, autocorr, refinePeakFreq, robustRange, movingMedianDev.
 */
(function (root) {
  'use strict';
  var SHARED = null;
  function shared() {
    if (SHARED) return SHARED;
    if (root.DSP && typeof root.DSP === 'object') return (SHARED = root.DSP);
    if (typeof process !== 'undefined' && process.env && process.env.ELEC_LOCAL_DSP) return null; // test switch: force local stubs
    if (typeof module !== 'undefined' && typeof require === 'function') {
      try { var p = require('path').join(__dirname, 'dsp.js'); if (require('fs').existsSync(p)) SHARED = require(p); } catch (e) { SHARED = null; }
    }
    return SHARED;
  }
  var L = {};   // local stubs + extras

  /* ---------- utilities (STUB) ---------- */
  L.nextPow2 = function (n) { var p = 1; while (p < n) p <<= 1; return p; };
  L.median = function (a) { var b = Array.prototype.slice.call(a).filter(function (x) { return x === x; }).sort(function (x, y) { return x - y; }); if (!b.length) return NaN; var m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  L.percentile = function (a, p) { var b = Array.prototype.slice.call(a).filter(function (x) { return x === x; }).sort(function (x, y) { return x - y; }); if (!b.length) return NaN; var k = (b.length - 1) * p / 100, f = Math.floor(k), c = Math.min(b.length - 1, f + 1); return b[f] + (b[c] - b[f]) * (k - f); };
  L.movingAverage = function (x, n) {
    n = Math.max(1, Math.round(n)); var N = x.length, out = new Float64Array(N), h = n >> 1, s = 0, i, cs = new Float64Array(N + 1);
    for (i = 0; i < N; i++) { s += x[i]; cs[i + 1] = s; }
    for (i = 0; i < N; i++) { var a = Math.max(0, i - h), b = Math.min(N, i - h + n); if (b <= a) b = a + 1; out[i] = (cs[b] - cs[a]) / (b - a); }
    return out;
  };
  L.madNoise = function (x, opts) {
    var y = x; if (opts && opts.diff) { y = new Float64Array(x.length - 1); for (var i = 1; i < x.length; i++) y[i - 1] = (x[i] - x[i - 1]) / Math.SQRT2; }
    var step = Math.max(1, Math.floor(y.length / 200000)), s = []; for (var j = 0; j < y.length; j += step) s.push(y[j]);
    var m = L.median(s); return 1.4826 * L.median(s.map(function (v) { return Math.abs(v - m); }));
  };
  L.decimateMinMax = function (x, n) {
    var N = x.length; if (N <= 2 * n) return { min: Float64Array.from(x), max: Float64Array.from(x), step: 1 };
    var step = N / n, mn = new Float64Array(n), mx = new Float64Array(n);
    for (var k = 0; k < n; k++) { var a = Math.floor(k * step), b = Math.min(N, Math.floor((k + 1) * step)), lo = Infinity, hi = -Infinity; for (var i = a; i < b; i++) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; } mn[k] = lo; mx[k] = hi; }
    return { min: mn, max: mx, step: step };
  };

  /* ---------- transforms (STUB: radix-2 only; non-power-of-two lengths use a direct DFT) ---------- */
  L.fft = function (re, im) {
    var n = re.length, i, j, k;
    if (n & (n - 1)) { // direct DFT fallback (small N only)
      var r2 = new Float64Array(n), i2 = new Float64Array(n);
      for (k = 0; k < n; k++) { var sr = 0, si = 0; for (j = 0; j < n; j++) { var a = -2 * Math.PI * k * j / n; sr += re[j] * Math.cos(a) - im[j] * Math.sin(a); si += re[j] * Math.sin(a) + im[j] * Math.cos(a); } r2[k] = sr; i2[k] = si; }
      re.set(r2); im.set(i2); return { re: re, im: im };
    }
    for (i = 1, j = 0; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (var len = 2; len <= n; len <<= 1) {
      var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (i = 0; i < n; i += len) { var cr = 1, ci = 0; for (k = 0; k < len / 2; k++) { var ar = re[i + k], ai = im[i + k], br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr; re[i + k] = ar + br; im[i + k] = ai + bi; re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi; var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } }
    }
    return { re: re, im: im };
  };
  L.windowFn = function (name, N) {
    var w = new Float64Array(N), i, x;
    for (i = 0; i < N; i++) {
      x = 2 * Math.PI * i / (N - 1 || 1);
      if (name === 'rect') w[i] = 1;
      else if (name === 'hamming') w[i] = 0.54 - 0.46 * Math.cos(x);
      else if (name === 'blackman') w[i] = 0.42 - 0.5 * Math.cos(x) + 0.08 * Math.cos(2 * x);
      else if (name === 'flattop') w[i] = 0.21557895 - 0.41663158 * Math.cos(x) + 0.277263158 * Math.cos(2 * x) - 0.083578947 * Math.cos(3 * x) + 0.006947368 * Math.cos(4 * x);
      else w[i] = 0.5 - 0.5 * Math.cos(x);
    }
    var s = 0, s2 = 0; for (i = 0; i < N; i++) { s += w[i]; s2 += w[i] * w[i]; }
    w.cg = s / N; w.enbw = N * s2 / (s * s); return w;
  };
  L.spectrum = function (x, fs, opts) {
    opts = opts || {}; var win = opts.window || 'hann', N = x.length;
    var nfft = opts.nfft || Math.min(L.nextPow2(N) > N ? L.nextPow2(N) / 2 : N, 65536); nfft = Math.max(16, nfft);
    if (nfft & (nfft - 1)) nfft = L.nextPow2(nfft);
    var welch = (opts.average || 'welch') === 'welch' && N > nfft, hop = Math.max(1, Math.floor(nfft * (1 - (opts.overlap == null ? 0.5 : opts.overlap))));
    var w = L.windowFn(win, nfft), nb = nfft / 2 + 1, acc = new Float64Array(nb), nseg = 0, re = new Float64Array(nfft), im = new Float64Array(nfft);
    var starts = []; if (welch) { for (var s0 = 0; s0 + nfft <= N; s0 += hop) starts.push(s0); } else starts.push(0);
    starts.forEach(function (s0) {
      var len = Math.min(nfft, N - s0), mean = 0, i; if ((opts.detrend || 'mean') === 'mean') { for (i = 0; i < len; i++) mean += x[s0 + i]; mean /= len || 1; }
      re.fill(0); im.fill(0); for (i = 0; i < len; i++) re[i] = (x[s0 + i] - mean) * w[i];
      L.fft(re, im); for (i = 0; i < nb; i++) acc[i] += re[i] * re[i] + im[i] * im[i]; nseg++;
    });
    var f = new Float64Array(nb), mag = new Float64Array(nb), db = new Float64Array(nb), df = fs / nfft, cg = w.cg * nfft;
    for (var k = 0; k < nb; k++) { f[k] = k * df; var a = Math.sqrt(acc[k] / nseg) / cg * (k && k < nfft / 2 ? 2 : 1); mag[k] = a; db[k] = 20 * Math.log10(a + 1e-30); }
    return { f: f, mag: mag, db: db, df: df, window: win, nseg: nseg, nfft: nfft, fs: fs };
  };
  L.peaks = function (spec, opts) {
    opts = opts || {}; var n = opts.n || 10, out = [], m = spec.mag, f = spec.f, fmin = opts.fmin || 0, fmax = opts.fmax == null ? Infinity : opts.fmax, minProm = opts.minProminenceDb == null ? 6 : opts.minProminenceDb;
    for (var k = 1; k < m.length - 1; k++) {
      if (f[k] < fmin || f[k] > fmax) continue;
      if (!(m[k] > m[k - 1] && m[k] >= m[k + 1])) continue;
      var db = 20 * Math.log10(m[k] + 1e-30); if (opts.minDb != null && db < opts.minDb) continue;
      var lo = m[k], hi = m[k], j; for (j = k - 1; j >= Math.max(0, k - 40); j--) { if (m[j] > m[k]) break; lo = Math.min(lo, m[j]); } var lo2 = m[k]; for (j = k + 1; j < Math.min(m.length, k + 41); j++) { if (m[j] > m[k]) break; lo2 = Math.min(lo2, m[j]); }
      var prom = 20 * Math.log10(m[k] / (Math.max(lo, lo2) + 1e-30)); if (prom < minProm) continue;
      var a = Math.log(m[k - 1] + 1e-30), b = Math.log(m[k] + 1e-30), c = Math.log(m[k + 1] + 1e-30), d = (a - 2 * b + c) ? 0.5 * (a - c) / (a - 2 * b + c) : 0;
      out.push({ f: (k + d) * spec.df, mag: m[k], db: db, bin: k, prominenceDb: prom });
    }
    out.sort(function (p, q) { return q.mag - p.mag; });
    if (opts.minSpacingHz) { var kept = []; out.forEach(function (p) { if (kept.every(function (q) { return Math.abs(q.f - p.f) >= opts.minSpacingHz; })) kept.push(p); }); out = kept; }
    return out.slice(0, n);
  };

  /* ---------- fits (STUB) ---------- */
  L.linFit = function (x, y) {
    var n = Math.min(x.length, y.length), sx = 0, sy = 0, sxx = 0, sxy = 0, i;
    for (i = 0; i < n; i++) { sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; sxy += x[i] * y[i]; }
    var d = n * sxx - sx * sx, slope = d ? (n * sxy - sx * sy) / d : 0, ic = (sy - slope * sx) / (n || 1), ss = 0, st = 0, my = sy / (n || 1);
    for (i = 0; i < n; i++) { var r = y[i] - (slope * x[i] + ic); ss += r * r; st += (y[i] - my) * (y[i] - my); }
    return { slope: slope, intercept: ic, r2: st ? 1 - ss / st : 1, rmse: Math.sqrt(ss / (n || 1)), n: n };
  };
  // EXTRA: generic y = a + b*exp(-t/tau); grid + golden search on tau, linear LS for a, b
  L.expFit = function (t, y, opts) {
    opts = opts || {}; var n = t.length; if (n < 5) return null; var t0 = t[0], span = t[n - 1] - t0 || 1e-9;
    function solve(tau) { var sx = 0, sy = 0, sxx = 0, sxy = 0, i, e; for (i = 0; i < n; i++) { e = Math.exp(-(t[i] - t0) / tau); sx += e; sy += y[i]; sxx += e * e; sxy += e * y[i]; } var d = n * sxx - sx * sx; if (!d) return null; var b = (n * sxy - sx * sy) / d, a = (sy - b * sx) / n, ss = 0; for (i = 0; i < n; i++) { var r = y[i] - a - b * Math.exp(-(t[i] - t0) / tau); ss += r * r; } return { a: a, b: b, ss: ss, tau: tau }; }
    var lo = Math.log(opts.tauMin || span / 200), hi = Math.log(opts.tauMax || span * 200), best = null, K = 60, k;
    for (k = 0; k <= K; k++) { var r = solve(Math.exp(lo + (hi - lo) * k / K)); if (r && (!best || r.ss < best.ss)) best = r; }
    if (!best) return null;
    var a1 = Math.log(best.tau) - (hi - lo) / K, b1 = Math.log(best.tau) + (hi - lo) / K;
    for (k = 0; k < 40; k++) { var m1 = a1 + (b1 - a1) * 0.382, m2 = a1 + (b1 - a1) * 0.618, r1 = solve(Math.exp(m1)), r2 = solve(Math.exp(m2)); if (r1.ss < r2.ss) b1 = m2; else a1 = m1; }
    best = solve(Math.exp((a1 + b1) / 2));
    var my = 0, st = 0; for (k = 0; k < n; k++) my += y[k]; my /= n; for (k = 0; k < n; k++) st += (y[k] - my) * (y[k] - my);
    best.r2 = st ? 1 - best.ss / st : 1; best.rmse = Math.sqrt(best.ss / n); best.atEdge = best.tau > Math.exp(hi) * 0.9 || best.tau < Math.exp(lo) * 1.1; best.span = span;
    return best;
  };
  L.rlFit = function (t, i, V, opts) {
    var f = L.expFit(t, i, { tauMin: (t[1] - t[0]) * 3, tauMax: (t[t.length - 1] - t[0]) * 100 }); if (!f) return null;
    var iInf = -f.b, i0 = f.a + f.b, R = V / iInf, Lh = R * f.tau, span = f.span;
    var low = f.tau > 5 * span || !(iInf > 0);
    return { L: Lh, R: R, tau: f.tau, iInf: iInf, i0: i0, quality: Math.max(0, Math.min(1, f.r2)) * (low ? 0.5 : 1), r2: f.r2, rmse: f.rmse, method: 'stub-grid', lowConfidence: low };
  };
  L.dampedSineFit = function (t, y, opts) {
    opts = opts || {}; var n = t.length; if (n < 12) return { ok: false, quality: 0 };
    var dt = t[1] - t[0], t0 = t[0], fs = 1 / dt, mean = 0, k; for (k = 0; k < n; k++) mean += y[k]; mean /= n;
    var fg = opts.fGuess;
    if (!fg) { var sp = L.spectrum(Array.prototype.map.call(y, function (v) { return v - mean; }), fs, { average: 'none', nfft: Math.max(1024, L.nextPow2(n) * 4), window: 'hann' }); var pk = L.peaks(sp, { n: 1, fmin: opts.fmin || 2 * fs / n, fmax: opts.fmax || fs / 2.5, minProminenceDb: 0 }); fg = pk.length ? pk[0].f : fs / 10; }
    function solve(f, tau) { // y = e^{-t/tau}(a cos + b sin) + c
      var S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0], i, w = 2 * Math.PI * f;
      for (i = 0; i < n; i++) { var tt = t[i] - t0, e = Math.exp(-tt / tau), r = [e * Math.cos(w * tt), e * Math.sin(w * tt), 1]; for (var p = 0; p < 3; p++) { B[p] += r[p] * y[i]; for (var q = 0; q < 3; q++) S[p][q] += r[p] * r[q]; } }
      var c = L.lstsqSolve(S, B); if (!c) return null; var ss = 0; for (i = 0; i < n; i++) { var tt2 = t[i] - t0, e2 = Math.exp(-tt2 / tau), r2 = y[i] - (e2 * (c[0] * Math.cos(w * tt2) + c[1] * Math.sin(w * tt2)) + c[2]); ss += r2 * r2; } return { f: f, tau: tau, c: c, ss: ss };
    }
    var span = t[n - 1] - t0, best = null, fi, ti;
    for (fi = -12; fi <= 12; fi++) for (ti = 0; ti <= 24; ti++) { var r = solve(fg * (1 + fi * 0.02), span * Math.pow(10, -2 + ti * 0.125)); if (r && (!best || r.ss < best.ss)) best = r; }
    if (!best) return { ok: false, quality: 0 };
    var df = fg * 0.02, dl = 0.125 * Math.LN10; // refine
    for (var it = 0; it < 30; it++) { var improved = false;[[df, 0], [-df, 0], [0, dl], [0, -dl]].forEach(function (s) { var r2 = solve(best.f + s[0], best.tau * Math.exp(s[1])); if (r2 && r2.ss < best.ss) { best = r2; improved = true; } }); if (!improved) { df /= 2; dl /= 2; } }
    var st = 0; for (k = 0; k < n; k++) st += (y[k] - mean) * (y[k] - mean);
    var A = Math.hypot(best.c[0], best.c[1]), r2v = st ? 1 - best.ss / st : 0, noise = opts.noise != null ? opts.noise : Math.sqrt(best.ss / n);
    var cycles = best.f * Math.min(span, 3 * best.tau), Q = Math.PI * best.f * best.tau;
    var ok = A >= 4 * noise && r2v >= 0.5 && cycles >= 2.5;
    return { f: best.f, A: A, tau: best.tau, phase: Math.atan2(-best.c[1], best.c[0]), offset: best.c[2], delta: 1 / (best.f * best.tau), Q: Q, cycles: cycles, quality: Math.max(0, r2v), r2: r2v, snr: A / (noise || 1e-30), ok: ok };
  };

  /* ---------- EXTRA functions ---------- */
  // small dense solve (Gaussian elimination, partial pivot); S k×k, B k
  L.lstsqSolve = function (S, B) {
    var k = B.length, M = S.map(function (r, i) { return r.slice().concat([B[i]]); }), i, j, c;
    for (i = 0; i < k; i++) { var p = i; for (j = i + 1; j < k; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; if (Math.abs(M[p][i]) < 1e-300) return null; var tmp = M[i]; M[i] = M[p]; M[p] = tmp; for (j = i + 1; j < k; j++) { var f = M[j][i] / M[i][i]; for (c = i; c <= k; c++) M[j][c] -= f * M[i][c]; } }
    var x = new Array(k); for (i = k - 1; i >= 0; i--) { var s = M[i][k]; for (j = i + 1; j < k; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; } return x;
  };
  // EXTRA: multiple linear regression y ≈ Σ beta_j X_j ; returns {beta, se, t, r2, rmse}
  L.lstsq = function (cols, y) {
    var k = cols.length, n = y.length, S = [], B = [], i, j, r;
    for (i = 0; i < k; i++) { S.push(new Array(k).fill(0)); B.push(0); }
    for (r = 0; r < n; r++) for (i = 0; i < k; i++) { var xi = cols[i][r]; B[i] += xi * y[r]; for (j = i; j < k; j++) S[i][j] += xi * cols[j][r]; }
    for (i = 0; i < k; i++) for (j = 0; j < i; j++) S[i][j] = S[j][i];
    var beta = L.lstsqSolve(S, B); if (!beta) return null;
    var ss = 0, my = 0, st = 0; for (r = 0; r < n; r++) my += y[r]; my /= n;
    for (r = 0; r < n; r++) { var p = 0; for (i = 0; i < k; i++) p += beta[i] * cols[i][r]; ss += (y[r] - p) * (y[r] - p); st += (y[r] - my) * (y[r] - my); }
    var s2 = ss / Math.max(1, n - k), se = [];
    for (i = 0; i < k; i++) { var e = new Array(k).fill(0); e[i] = 1; var col = L.lstsqSolve(S, e); se.push(col ? Math.sqrt(Math.abs(col[i] * s2)) : NaN); }
    return { beta: beta, se: se, t: beta.map(function (b, i2) { return b / (se[i2] || 1e-300); }), r2: st ? 1 - ss / st : 1, rmse: Math.sqrt(ss / n), ss: ss, n: n };
  };
  // EXTRA: derivative (central difference) of x sampled at fs, optional pre-smoothing over `smooth` samples
  L.deriv = function (x, fs, smooth) { var y = smooth > 1 ? L.movingAverage(x, smooth) : x, N = y.length, d = new Float64Array(N); for (var i = 1; i < N - 1; i++) d[i] = (y[i + 1] - y[i - 1]) * fs / 2; if (N > 1) { d[0] = (y[1] - y[0]) * fs; d[N - 1] = (y[N - 1] - y[N - 2]) * fs; } return d; };
  // EXTRA: cumulative trapezoid integral
  L.cumtrapz = function (x, dt) { var N = x.length, o = new Float64Array(N); for (var i = 1; i < N; i++) o[i] = o[i - 1] + 0.5 * (x[i] + x[i - 1]) * dt; return o; };
  L.rms = function (x, a, b) { a = a || 0; b = b == null ? x.length : b; var s = 0; for (var i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
  L.mean = function (x, a, b) { a = a || 0; b = b == null ? x.length : b; var s = 0; for (var i = a; i < b; i++) s += x[i]; return s / Math.max(1, b - a); };
  // EXTRA: least-squares phasor of x at known frequency f (Hz): x ≈ c + A cos(2πft + φ). Returns {A, phi (rad), re, im, offset, r2}
  L.phasorAt = function (x, fs, f, a, b, harmonicsK) {
    a = a || 0; b = b == null ? x.length : b; var w = 2 * Math.PI * f / fs, S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0], i;
    for (i = a; i < b; i++) { var r = [Math.cos(w * i), -Math.sin(w * i), 1]; for (var p = 0; p < 3; p++) { B[p] += r[p] * x[i]; for (var q = 0; q < 3; q++) S[p][q] += r[p] * r[q]; } }
    var c = L.lstsqSolve(S, B); if (!c) return null; return { re: c[0], im: c[1], A: Math.hypot(c[0], c[1]), phi: Math.atan2(c[1], c[0]), offset: c[2] };
  };
  // EXTRA: fold a sequence by period k; score = between-phase variance / total variance (0..1)
  L.foldScore = function (seq, k) {
    var n = seq.length; if (n < 2 * k) return { score: 0, means: [] }; var sums = new Array(k).fill(0), cnt = new Array(k).fill(0), m = 0, i;
    for (i = 0; i < n; i++) { sums[i % k] += seq[i]; cnt[i % k]++; m += seq[i]; } m /= n; var means = sums.map(function (s, j) { return s / cnt[j]; });
    var tot = 0, bet = 0; for (i = 0; i < n; i++) { tot += (seq[i] - m) * (seq[i] - m); bet += (means[i % k] - m) * (means[i % k] - m); }
    // correct for chance: expected between-variance of noise ≈ (k-1)/(n-1) of total
    var raw = tot ? bet / tot : 0, chance = (k - 1) / Math.max(1, n - 1);
    return { score: Math.max(0, (raw - chance) / (1 - chance)), raw: raw, means: means };
  };
  // EXTRA: threshold crossings with hysteresis -> array of {i, dir:+1|-1}
  L.crossings = function (x, hi, lo, a, b) { a = a || 0; b = b == null ? x.length : b; var st = x[a] > (hi + lo) / 2 ? 1 : 0, out = []; for (var i = a + 1; i < b; i++) { if (!st && x[i] > hi) { st = 1; out.push({ i: i, dir: 1 }); } else if (st && x[i] < lo) { st = 0; out.push({ i: i, dir: -1 }); } } return out; };
  // EXTRA: regions where mask(x) true, merging gaps shorter than mergeN and dropping shorter than minN
  L.activeRegions = function (x, thr, mergeN, minN) { var out = [], N = x.length, s = -1; for (var i = 0; i <= N; i++) { var on = i < N && x[i] > thr; if (on && s < 0) s = i; if (!on && s >= 0) { if (out.length && s - out[out.length - 1][1] <= mergeN) out[out.length - 1][1] = i; else out.push([s, i]); s = -1; } } return out.filter(function (r) { return r[1] - r[0] >= (minN || 1); }); };
  L.autocorr = function (x, maxLag) { var n = x.length, m = L.mean(x), r = new Float64Array(maxLag + 1), v = 0, i; for (i = 0; i < n; i++) v += (x[i] - m) * (x[i] - m); for (var k = 0; k <= maxLag; k++) { var s = 0; for (i = 0; i + k < n; i++) s += (x[i] - m) * (x[i + k] - m); r[k] = v ? s / v : 0; } return r; };
  // EXTRA: robust signal range (p1..p99) on a decimated view
  L.robustRange = function (x, plo, phi) { var step = Math.max(1, Math.floor(x.length / 100000)), s = []; for (var i = 0; i < x.length; i += step) s.push(x[i]); return [L.percentile(s, plo == null ? 1 : plo), L.percentile(s, phi == null ? 99 : phi)]; };
  // EXTRA: refine a single tone frequency by maximising the phasor amplitude around f0 (golden search ±rel)
  L.refinePeakFreq = function (x, fs, f0, rel) { rel = rel || 0.05; var a = f0 * (1 - rel), b = f0 * (1 + rel); for (var k = 0; k < 40; k++) { var m1 = a + (b - a) * 0.382, m2 = a + (b - a) * 0.618; if (L.phasorAt(x, fs, m1).A > L.phasorAt(x, fs, m2).A) b = m2; else a = m1; } return (a + b) / 2; };

  var SHARED_NAMES = ['lstsqSolve', 'lstsq', 'expFit', 'deriv', 'cumtrapz', 'rms', 'mean', 'phasorAt', 'foldScore', 'crossings', 'activeRegions', 'autocorr', 'robustRange', 'refinePeakFreq', 'fft', 'windowFn', 'spectrum', 'peaks', 'linFit', 'rlFit', 'dampedSineFit', 'madNoise', 'median', 'percentile', 'movingAverage', 'decimateMinMax', 'nextPow2'];
  var DSPX = {
    get: function (name) { var s = shared(); if (SHARED_NAMES.indexOf(name) >= 0 && s && typeof s[name] === 'function') return s[name]; return L[name]; },
    usingShared: function () { var s = shared(); return !!(s && typeof s.spectrum === 'function'); },
    local: L
  };
  // convenience proxies: DSPX.spectrum(...) etc. resolve to shared-or-stub at call time
  Object.keys(L).forEach(function (k) { if (!DSPX[k]) DSPX[k] = function () { return DSPX.get(k).apply(null, arguments); }; });
  root.DSPX = DSPX;
  if (typeof module !== 'undefined') module.exports = DSPX;
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));

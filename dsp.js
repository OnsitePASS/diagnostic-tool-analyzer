/* ===== DTA 2.5 · dsp.js — shared signal processing (owned by Ignition Analysis; other pages import READ-ONLY) =====
   API: see DSP-API.md. Pure functions, no DOM. Works as <script> (window.DSP), in a Worker (self.DSP) and in Node (module.exports).
   DSP.factorySource() returns the source text so a Worker can be built from a Blob in the single-file app. */
(function (root, factory) {
  var api = factory();
  api.factorySource = function () { return '(' + factory.toString() + ')()'; };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.DSP = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var PI2 = 2 * Math.PI;
  function nextPow2(n) { var p = 1; while (p < n) p <<= 1; return p; }
  function isPow2(n) { return n > 0 && (n & (n - 1)) === 0; }
  function toF64(x) { return x instanceof Float64Array ? x : Float64Array.from(x); }

  /* ---------------- FFT ---------------- */
  var twCache = {};
  function fftPow2(re, im, inverse) {
    var n = re.length, i, j, k, len, half, t;
    for (i = 1, j = 0; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    var tw = twCache[n]; if (!tw) { tw = twCache[n] = { c: new Float64Array(n / 2), s: new Float64Array(n / 2) }; for (i = 0; i < n / 2; i++) { tw.c[i] = Math.cos(PI2 * i / n); tw.s[i] = Math.sin(PI2 * i / n); } }
    var sg = inverse ? 1 : -1;
    for (len = 2; len <= n; len <<= 1) {
      half = len >> 1; var step = n / len;
      for (i = 0; i < n; i += len) for (k = 0; k < half; k++) {
        var wr = tw.c[k * step], wi = sg * tw.s[k * step], a = i + k, b = a + half;
        var xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
    return { re: re, im: im };
  }
  function bluestein(re, im, inverse) {
    var n = re.length, m = nextPow2(2 * n - 1), sg = inverse ? 1 : -1, i;
    var cr = new Float64Array(n), ci = new Float64Array(n);
    for (i = 0; i < n; i++) { var a = Math.PI * ((i * i) % (2 * n)) / n; cr[i] = Math.cos(a); ci[i] = sg * Math.sin(a); }
    var ar = new Float64Array(m), ai = new Float64Array(m), br = new Float64Array(m), bi = new Float64Array(m);
    for (i = 0; i < n; i++) { ar[i] = re[i] * cr[i] - im[i] * ci[i]; ai[i] = re[i] * ci[i] + im[i] * cr[i]; }
    br[0] = cr[0]; bi[0] = -ci[0];
    for (i = 1; i < n; i++) { br[i] = br[m - i] = cr[i]; bi[i] = bi[m - i] = -ci[i]; }
    fftPow2(ar, ai, false); fftPow2(br, bi, false);
    for (i = 0; i < m; i++) { var r = ar[i] * br[i] - ai[i] * bi[i], q = ar[i] * bi[i] + ai[i] * br[i]; ar[i] = r; ai[i] = q; }
    fftPow2(ar, ai, true);
    for (i = 0; i < n; i++) { var xr = ar[i] / m, xi = ai[i] / m; re[i] = xr * cr[i] - xi * ci[i]; im[i] = xr * ci[i] + xi * cr[i]; }
    return { re: re, im: im };
  }
  function fft(re, im) { if (!im) im = new Float64Array(re.length); return isPow2(re.length) ? fftPow2(re, im, false) : bluestein(re, im, false); }
  function ifft(re, im) { var n = re.length, o = isPow2(n) ? fftPow2(re, im, true) : bluestein(re, im, true); for (var i = 0; i < n; i++) { re[i] /= n; im[i] /= n; } return o; }

  /* ---------------- windows ---------------- */
  function windowFn(name, N) {
    var w = new Float64Array(N), i, x;
    for (i = 0; i < N; i++) {
      x = N > 1 ? i / (N - 1) : 0;
      switch (name) {
        case 'rect': w[i] = 1; break;
        case 'hamming': w[i] = 0.54 - 0.46 * Math.cos(PI2 * x); break;
        case 'blackman': w[i] = 0.42 - 0.5 * Math.cos(PI2 * x) + 0.08 * Math.cos(2 * PI2 * x); break;
        case 'flattop': w[i] = 0.21557895 - 0.41663158 * Math.cos(PI2 * x) + 0.277263158 * Math.cos(2 * PI2 * x) - 0.083578947 * Math.cos(3 * PI2 * x) + 0.006947368 * Math.cos(4 * PI2 * x); break;
        default: w[i] = 0.5 - 0.5 * Math.cos(PI2 * x);
      }
    }
    var s = 0, s2 = 0; for (i = 0; i < N; i++) { s += w[i]; s2 += w[i] * w[i]; }
    w.cg = s / N; w.enbw = N * s2 / (s * s); w.sum = s; w.sum2 = s2; w.name = name || 'hann';
    return w;
  }

  /* ---------------- statistics ---------------- */
  function median(a) { var n = a.length; if (!n) return NaN; var b = Float64Array.from(a).sort(); return n % 2 ? b[(n - 1) / 2] : 0.5 * (b[n / 2 - 1] + b[n / 2]); }
  function percentile(a, p) { var n = a.length; if (!n) return NaN; var b = Float64Array.from(a).sort(), r = Math.min(n - 1, Math.max(0, p / 100 * (n - 1))), lo = Math.floor(r), hi = Math.ceil(r); return b[lo] + (b[hi] - b[lo]) * (r - lo); }
  function madNoise(x, opts) {
    opts = opts || {}; var a = x;
    if (opts.diff) { a = new Float64Array(x.length - 1); for (var i = 1; i < x.length; i++) a[i - 1] = (x[i] - x[i - 1]) / Math.SQRT2; }
    var m = median(a), d = new Float64Array(a.length); for (var j = 0; j < a.length; j++) d[j] = Math.abs(a[j] - m);
    return 1.4826 * median(d);
  }
  function movingAverage(x, n) {   // centered, same length (matches prototype mavg)
    n = Math.max(1, Math.round(n)); var L = x.length, out = new Float64Array(L); if (n === 1) { for (var q = 0; q < L; q++) out[q] = x[q]; return out; }
    var c = new Float64Array(L + 1); for (var i = 0; i < L; i++) c[i + 1] = c[i] + x[i];
    var h = n >> 1; for (i = 0; i < L; i++) { var lo = Math.min(L, Math.max(0, i - h)), hi = Math.min(L, Math.max(0, i - h + n)); out[i] = (c[hi] - c[lo]) / Math.max(hi - lo, 1); }
    return out;
  }
  function movingMedian(x, n) {   // simple windowed median (n small)
    n = Math.max(1, Math.round(n)); var L = x.length, out = new Float64Array(L), h = n >> 1, buf = [];
    for (var i = 0; i < L; i++) { var lo = Math.max(0, i - h), hi = Math.min(L - 1, i - h + n - 1); buf.length = 0; for (var k = lo; k <= hi; k++) buf.push(x[k]); buf.sort(function (a, b) { return a - b; }); out[i] = buf[buf.length >> 1]; }
    return out;
  }
  function decimateMinMax(x, n, i0, i1) {   // -> {min, max} arrays of length n over x[i0:i1]
    i0 = i0 || 0; i1 = i1 == null ? x.length : i1; var mn = new Float32Array(n), mx = new Float32Array(n), span = (i1 - i0) / n;
    for (var k = 0; k < n; k++) { var a = Math.floor(i0 + k * span), b = Math.max(a + 1, Math.floor(i0 + (k + 1) * span)), lo = Infinity, hi = -Infinity; for (var j = a; j < b && j < i1; j++) { var v = x[j]; if (v < lo) lo = v; if (v > hi) hi = v; } mn[k] = lo; mx[k] = hi; }
    return { min: mn, max: mx };
  }
  function resampleUniform(xs, ys, step, x0, x1) {
    x0 = x0 == null ? xs[0] : x0; x1 = x1 == null ? xs[xs.length - 1] : x1; var n = Math.floor((x1 - x0) / step) + 1, out = new Float64Array(n), j = 0;
    for (var k = 0; k < n; k++) { var x = x0 + k * step; while (j < xs.length - 2 && xs[j + 1] < x) j++; var a = xs[j], b = xs[j + 1], t = b > a ? (x - a) / (b - a) : 0; out[k] = ys[j] + (ys[j + 1] - ys[j]) * Math.min(1, Math.max(0, t)); }
    return { x0: x0, step: step, y: out };
  }

  /* Savitzky-Golay smoothing (odd window, polynomial order) — used as a high-pass: x − savgol(x) */
  var sgCache = {};
  function savgol(x, win, order) {
    win = win | 1; var h = win >> 1, key = win + ':' + order, c = sgCache[key];
    if (!c) { var cols = []; for (var p = 0; p <= order; p++) { var col = new Float64Array(win); for (var j = -h; j <= h; j++) col[j + h] = Math.pow(j, p); cols.push(col); }
      c = new Float64Array(win); for (var k = 0; k < win; k++) { var e = new Float64Array(win); e[k] = 1; c[k] = solveLS(cols, e).coef[0]; } sgCache[key] = c; }
    var n = x.length, out = new Float64Array(n);
    for (var i = 0; i < n; i++) { if (i < h || i >= n - h) { out[i] = x[i]; continue; } var s = 0; for (var q = -h; q <= h; q++) s += c[q + h] * x[i + q]; out[i] = s; }
    return out;
  }

  /* ---------------- spectrum / Welch ---------------- */
  function spectrum(x, fs, opts) {
    opts = opts || {}; var N = x.length, wname = opts.window || 'hann';
    var nfft = opts.nfft || Math.min(nextPow2(N) > N ? nextPow2(N) / 2 : N, 65536); if (nfft > N) nfft = N;
    if (!isPow2(nfft) && opts.average !== 'none') nfft = Math.max(8, nextPow2(nfft) / 2);
    var welch = opts.average !== 'none', ov = opts.overlap == null ? 0.5 : opts.overlap, hop = welch ? Math.max(1, Math.round(nfft * (1 - ov))) : N;
    var seg = welch ? nfft : N, padTo = welch ? nfft : (opts.nfft && opts.nfft >= N ? opts.nfft : nextPow2(N));
    var w = windowFn(wname, seg), nb = (padTo >> 1) + 1, acc = new Float64Array(nb), nseg = 0;
    var re = new Float64Array(padTo), im = new Float64Array(padTo);
    for (var s = 0; s + seg <= N; s += hop) {
      var m = 0, i; if (opts.detrend !== 'none') { for (i = 0; i < seg; i++) m += x[s + i]; m /= seg; }
      re.fill(0); im.fill(0); for (i = 0; i < seg; i++) re[i] = (x[s + i] - m) * w[i];
      fft(re, im);
      for (i = 0; i < nb; i++) acc[i] += re[i] * re[i] + im[i] * im[i];
      nseg++; if (!welch) break;
    }
    var psd = opts.scale === 'psd', mag = new Float64Array(nb), db = new Float64Array(nb), f = new Float64Array(nb), df = fs / padTo;
    for (var k = 0; k < nb; k++) {
      var p = acc[k] / Math.max(nseg, 1), edge = (k === 0 || (k === nb - 1 && padTo % 2 === 0)) ? 1 : 2;
      if (psd) { mag[k] = edge * p / (fs * w.sum2); db[k] = 10 * Math.log10(mag[k] + 1e-300); }
      else { mag[k] = (edge === 2 ? 2 : 1) * Math.sqrt(p) / w.sum; db[k] = 20 * Math.log10(mag[k] + 1e-300); }
      f[k] = k * df;
    }
    return { f: f, mag: mag, db: db, df: df, window: w.name, enbw: w.enbw, nseg: nseg, nfft: padTo, seg: seg, fs: fs, scale: psd ? 'psd' : 'amplitude', resolutionHz: fs / seg * w.enbw };
  }
  function spectrogram(x, fs, opts) {
    opts = opts || {}; var nfft = opts.nfft || 1024, N = x.length, hop = opts.hop || nfft >> 2, maxF = opts.maxFrames || 600;
    if ((N - nfft) / hop > maxF) hop = Math.ceil((N - nfft) / maxF);
    var w = windowFn(opts.window || 'hann', nfft), nf = (nfft >> 1) + 1, nt = Math.max(1, Math.floor((N - nfft) / hop) + 1), data = new Float32Array(nt * nf), t = new Float64Array(nt), f = new Float64Array(nf);
    var re = new Float64Array(nfft), im = new Float64Array(nfft);
    for (var k = 0; k < nf; k++) f[k] = k * fs / nfft;
    for (var j = 0; j < nt; j++) {
      var s = j * hop, m = 0, i; for (i = 0; i < nfft; i++) m += x[s + i] || 0; m /= nfft;
      im.fill(0); for (i = 0; i < nfft; i++) re[i] = ((x[s + i] || 0) - m) * w[i];
      fft(re, im);
      for (k = 0; k < nf; k++) data[j * nf + k] = 20 * Math.log10(2 * Math.sqrt(re[k] * re[k] + im[k] * im[k]) / w.sum + 1e-300);
      t[j] = (s + nfft / 2) / fs;
    }
    return { t: t, f: f, data: data, nt: nt, nf: nf, hop: hop, nfft: nfft, window: w.name };
  }
  function peaks(spec, opts) {
    opts = opts || {}; var n = opts.n || 10, mag = spec.mag, db = spec.db, df = spec.df, out = [], fmin = opts.fmin || 0, fmax = opts.fmax == null ? Infinity : opts.fmax;
    var minProm = opts.minProminenceDb == null ? 6 : opts.minProminenceDb, minDb = opts.minDb == null ? -Infinity : opts.minDb, nb = mag.length;
    var halfW = Math.max(3, Math.round((opts.prominenceHz || 0) / df) || 8);
    for (var k = 1; k < nb - 1; k++) {
      if (!(mag[k] >= mag[k - 1] && mag[k] > mag[k + 1])) continue;
      var f = k * df; if (f < fmin || f > fmax || db[k] < minDb) continue;
      var lo = Infinity, hi = Infinity, j;
      for (j = k - 1; j >= Math.max(0, k - halfW * 4); j--) { if (db[j] > db[k]) break; lo = Math.min(lo, db[j]); }
      for (j = k + 1; j < Math.min(nb, k + halfW * 4); j++) { if (db[j] > db[k]) break; hi = Math.min(hi, db[j]); }
      var prom = db[k] - Math.max(isFinite(lo) ? lo : db[k], isFinite(hi) ? hi : db[k]); if (prom < minProm) continue;
      var a = db[k - 1], b = db[k], c = db[k + 1], den = a - 2 * b + c, d = den ? 0.5 * (a - c) / den : 0; d = Math.max(-0.5, Math.min(0.5, d));
      var pdb = b - 0.25 * (a - c) * d;
      out.push({ f: (k + d) * df, bin: k, db: pdb, mag: spec.scale === 'psd' ? Math.pow(10, pdb / 10) : Math.pow(10, pdb / 20), prominenceDb: prom });
    }
    out.sort(function (p, q) { return q.mag - p.mag; });
    if (opts.minSpacingHz) { var kept = []; out.forEach(function (p) { if (kept.every(function (q) { return Math.abs(q.f - p.f) >= opts.minSpacingHz; })) kept.push(p); }); out = kept; }
    return out.slice(0, n);
  }
  function harmonics(pk, opts) {
    opts = opts || {}; var tol = opts.tolerance || 0.02, fams = [];
    var sorted = pk.slice().sort(function (a, b) { return a.f - b.f; });
    sorted.forEach(function (p0) {
      if (fams.some(function (fm) { return fm.members.some(function (m) { return m.f === p0.f; }); })) return;
      var mem = [{ k: 1, f: p0.f, mag: p0.mag }];
      sorted.forEach(function (p) { if (p.f <= p0.f * 1.5) return; var k = Math.round(p.f / p0.f); if (k >= 2 && Math.abs(p.f / p0.f - k) < tol * k) mem.push({ k: k, f: p.f, mag: p.mag }); });
      if (mem.length >= 2) fams.push({ f0: p0.f, members: mem });
    });
    fams.sort(function (a, b) { return b.members.length - a.members.length; });
    return fams;
  }

  /* ---------------- linear algebra helpers ---------------- */
  function solveLS(cols, y, w) {   // least squares for y ≈ Σ c_j cols[j]; returns {coef, sse}
    var m = cols.length, n = y.length, A = [], b = new Float64Array(m), i, j, k;
    for (i = 0; i < m; i++) { A.push(new Float64Array(m)); }
    for (k = 0; k < n; k++) { var wk = w ? w[k] : 1; for (i = 0; i < m; i++) { var ci = cols[i][k] * wk; b[i] += ci * y[k]; for (j = i; j < m; j++) A[i][j] += ci * cols[j][k]; } }
    for (i = 0; i < m; i++) for (j = 0; j < i; j++) A[i][j] = A[j][i];
    for (i = 0; i < m; i++) A[i][i] += 1e-12 * (A[i][i] || 1);
    // Gaussian elimination with partial pivot
    var M = A.map(function (r, ii) { var q = Array.from(r); q.push(b[ii]); return q; });
    for (i = 0; i < m; i++) {
      var p = i; for (j = i + 1; j < m; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
      var t = M[i]; M[i] = M[p]; M[p] = t; var d = M[i][i]; if (!d) continue;
      for (j = i + 1; j < m; j++) { var f = M[j][i] / d; if (!f) continue; for (k = i; k <= m; k++) M[j][k] -= f * M[i][k]; }
    }
    var coef = new Float64Array(m); for (i = m - 1; i >= 0; i--) { var s = M[i][m]; for (j = i + 1; j < m; j++) s -= M[i][j] * coef[j]; coef[i] = M[i][i] ? s / M[i][i] : 0; }
    var sse = 0; for (k = 0; k < n; k++) { var e = y[k]; for (i = 0; i < m; i++) e -= coef[i] * cols[i][k]; sse += (w ? w[k] : 1) * e * e; }
    return { coef: coef, sse: sse };
  }
  function nelderMead(f, x0, steps, opts) {
    opts = opts || {}; var n = x0.length, maxIt = opts.maxIter || 200, tol = opts.tol || 1e-9, S = [x0.slice()], F = [f(x0)], i, j;
    for (i = 0; i < n; i++) { var p = x0.slice(); p[i] += steps[i]; S.push(p); F.push(f(p)); }
    for (var it = 0; it < maxIt; it++) {
      var idx = F.map(function (v, k) { return k; }).sort(function (a, b) { return F[a] - F[b]; }); S = idx.map(function (k) { return S[k]; }); F = idx.map(function (k) { return F[k]; });
      if (Math.abs(F[n] - F[0]) <= tol * (Math.abs(F[0]) + 1e-30)) break;
      var c = new Array(n).fill(0); for (i = 0; i < n; i++) for (j = 0; j < n; j++) c[j] += S[i][j] / n;
      var xr = c.map(function (v, k) { return v + (v - S[n][k]); }), fr = f(xr);
      if (fr < F[0]) { var xe = c.map(function (v, k) { return v + 2 * (v - S[n][k]); }), fe = f(xe); if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; } }
      else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
      else { var xc = c.map(function (v, k) { return v + 0.5 * (S[n][k] - v); }), fc = f(xc); if (fc < F[n]) { S[n] = xc; F[n] = fc; } else { for (i = 1; i <= n; i++) { S[i] = S[i].map(function (v, k) { return S[0][k] + 0.5 * (v - S[0][k]); }); F[i] = f(S[i]); } } }
    }
    var b = 0; for (i = 1; i <= n; i++) if (F[i] < F[b]) b = i; return { x: S[b], fx: F[b] };
  }

  /* ---------------- fits ---------------- */
  function linFit(x, y) {
    var n = Math.min(x.length, y.length), sx = 0, sy = 0, sxx = 0, sxy = 0, i;
    for (i = 0; i < n; i++) { sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; sxy += x[i] * y[i]; }
    var d = n * sxx - sx * sx, slope = d ? (n * sxy - sx * sy) / d : NaN, ic = (sy - slope * sx) / n, my = sy / n, sst = 0, sse = 0;
    for (i = 0; i < n; i++) { var e = y[i] - (slope * x[i] + ic); sse += e * e; sst += (y[i] - my) * (y[i] - my); }
    return { slope: slope, intercept: ic, r2: sst ? 1 - sse / sst : 1, rmse: Math.sqrt(sse / Math.max(n, 1)), n: n };
  }
  /* RL charging fit: i(t) = i0 + Iinf·(1 − e^(−t/τ)); with V given: R = V/Iinf, L = R·τ.
     opts.offset=false forces i0 = 0 (prototype convention: t and i measured from the ramp start / base). */
  function rlFit(t, i, V, opts) {
    opts = opts || {}; var n = Math.min(t.length, i.length); if (n < 8) return { ok: false, quality: 0, method: 'too few samples' };
    var T = t[n - 1] - t[0], tt = new Float64Array(n), yy = toF64(i).subarray(0, n), useOff = opts.offset !== false;
    for (var k = 0; k < n; k++) tt[k] = t[k] - t[0];
    function inner(tau) {
      var e = new Float64Array(n); for (var k = 0; k < n; k++) e[k] = 1 - Math.exp(-tt[k] / tau);
      var cols = useOff ? [e, new Float64Array(n).fill(1)] : [e], r = solveLS(cols, yy); return { Iinf: r.coef[0], i0: useOff ? r.coef[1] : 0, sse: r.sse };
    }
    var best = null, lt;   // log grid over tau then golden refine
    for (lt = Math.log(T * 0.05); lt <= Math.log(T * 400); lt += 0.08) { var r = inner(Math.exp(lt)); if (r.Iinf > 0 && (!best || r.sse < best.sse)) { best = r; best.lt = lt; } }
    if (!best) return { ok: false, quality: 0, method: 'no rising exponential fits' };
    var a = best.lt - 0.08, b = best.lt + 0.08, g = 0.6180339887;
    for (var it = 0; it < 40; it++) { var c = b - g * (b - a), d = a + g * (b - a); if (inner(Math.exp(c)).sse < inner(Math.exp(d)).sse) b = d; else a = c; }
    var tau = Math.exp((a + b) / 2), fin = inner(tau), mean = 0, sst = 0; for (k = 0; k < n; k++) mean += yy[k]; mean /= n; for (k = 0; k < n; k++) sst += (yy[k] - mean) * (yy[k] - mean);
    var r2 = sst ? 1 - fin.sse / sst : 0, rmse = Math.sqrt(fin.sse / n), lin = linFit(tt, yy), ratio = T / tau;
    // 2.5.0 fix: the model is i(t) = i0 + Iinf(1 - e^(-t/tau)) with t measured from the FIRST SAMPLE OF THE WINDOW. When the window starts after
    // the current has already begun rising, i0 > 0 and the current the coil settles at is i0 + Iinf, so R = V / (i0 + Iinf) (was V / Iinf: R too high, L too high).
    var iFinal = fin.i0 + fin.Iinf;
    var out = { ok: true, tau: tau, iInf: fin.Iinf, i0: fin.i0, iFinal: iFinal, r2: r2, rmse: rmse, dwellOverTau: ratio, linearRmse: lin.rmse, method: 'RL exponential (variable projection)' };
    if (V != null && isFinite(V)) { out.R = V / iFinal; out.L = out.R * tau; }
    out.lowConfidence = ratio < 1 || tau > T * 300;
    out.atBound = tau > T * 300 || tau < T * 0.06;
    out.quality = Math.max(0, Math.min(1, r2)) * (out.lowConfidence ? 0.5 : 1) * (out.atBound ? 0.5 : 1);
    out.confidence = out.atBound ? 'low (fit hit bound)' : ratio < 1 ? 'low (dwell < 1 τ: R and L not separable)' : ratio < 2 ? 'medium' : 'high';
    return out;
  }
  /* Damped sine: y = A·e^(−t/τ)·cos(2πft + φ) + baseline(poly). Variable projection over (f, τ). */
  function dampedSineFit(t, y, opts) {
    opts = opts || {}; var n = Math.min(t.length, y.length); if (n < 12) return { ok: false, quality: 0, reason: 'window too short' };
    var tt = new Float64Array(n), yy = toF64(y).subarray(0, n), dt = (t[n - 1] - t[0]) / (n - 1), poly = opts.poly == null ? 1 : opts.poly;
    for (var k = 0; k < n; k++) tt[k] = t[k] - t[0];
    var fs = 1 / dt, fmin = opts.fmin || 3 / (n * dt), fmax = Math.min(opts.fmax || fs * 0.45, fs * 0.45);
    var base = []; for (var p = 0; p <= poly; p++) { var c = new Float64Array(n); for (k = 0; k < n; k++) c[k] = Math.pow(tt[k] / (n * dt), p); base.push(c); }
    var flat = solveLS(base, yy);
    var fg = opts.fGuess;
    if (!fg) {   // FFT seed on the baseline-removed residual, zero-padded ×8
      var res = new Float64Array(n); for (k = 0; k < n; k++) { var e = yy[k]; for (p = 0; p <= poly; p++) e -= flat.coef[p] * base[p][k]; res[k] = e; }
      var sp = spectrum(res, fs, { window: 'hann', average: 'none', nfft: nextPow2(n) * 8, detrend: 'none' }), bi = -1, bm = -1;
      for (k = 0; k < sp.f.length; k++) if (sp.f[k] >= fmin && sp.f[k] <= fmax && sp.mag[k] > bm) { bm = sp.mag[k]; bi = k; }
      fg = bi > 0 ? sp.f[bi] : (fmin + fmax) / 2;
    }
    if (opts.seedSpan) { fmin = Math.max(fmin, fg * (1 - opts.seedSpan)); fmax = Math.min(fmax, fg * (1 + opts.seedSpan)); }
    var bandLo = opts.fmin || 0, bandHi = Math.min(opts.fmax || fs * 0.45, fs * 0.45);
    function model(f, tau) {
      var ec = new Float64Array(n), es = new Float64Array(n); for (var k = 0; k < n; k++) { var env = Math.exp(-tt[k] / tau), ph = PI2 * f * tt[k]; ec[k] = env * Math.cos(ph); es[k] = env * Math.sin(ph); }
      var r = solveLS([ec, es].concat(base), yy); r.ec = ec; r.es = es; return r;
    }
    var span = n * dt, best = null;
    var starts = opts.thorough ? [span * 0.05, span * 0.2, span * 0.6, span * 2] : [span * 0.12, span * 0.8];
    if (opts.minTauCycles) starts = starts.map(function (s0) { return Math.max(s0, 1.5 * opts.minTauCycles / fg); });
    [fg].concat(opts.thorough ? [fg * 0.97, fg * 1.03] : []).forEach(function (f0) {
      starts.forEach(function (tau0) {
        var o = nelderMead(function (x) { var f = x[0], tau = Math.exp(x[1]); if (f < fmin || f > fmax || (opts.minTauCycles && tau * f < opts.minTauCycles)) return 1e300; return model(f, tau).sse; }, [f0, Math.log(tau0)], [f0 * 0.01, 0.5], { maxIter: 90, tol: 1e-7 });
        if (!best || o.fx < best.fx) best = o;
      });
    });
    var f = best.x[0], tau = Math.exp(best.x[1]), m = model(f, tau), cA = m.coef[0], cB = m.coef[1], A = Math.sqrt(cA * cA + cB * cB), phase = Math.atan2(-cB, cA);
    var noise = opts.noise != null ? opts.noise : Math.sqrt(m.sse / n);
    var sseRatio = flat.sse ? m.sse / flat.sse : 1, delta = 1 / (f * tau), Q = Math.PI * f * tau, thr = opts.noise != null ? 4 * opts.noise : 0;
    var cycles = thr > 0 && A > thr ? f * tau * Math.log(A / thr) : (thr > 0 ? 0 : Math.min(f * span, f * tau * 3));
    var atEdge = (bandLo > 0 && f <= bandLo * 1.02) || f >= bandHi * 0.98;
    var amplOk = thr > 0 ? A >= thr : true, fitOk = sseRatio <= 0.6 && tau >= 0.4 / f, cycOk = cycles >= 2.5;
    var out = { f: f, A: A, tau: tau, phase: phase, offset: m.coef[2], delta: delta, Q: Q, zeta: delta / Math.sqrt(4 * Math.PI * Math.PI + delta * delta), cycles: cycles, sseRatio: sseRatio, r2: 1 - sseRatio, snr: noise ? A / noise : Infinity, atBandEdge: atEdge, fGuess: fg,
      checks: { amplitude: amplOk, fit: fitOk, cycles: cycOk, band: !atEdge } };
    out.ok = amplOk && fitOk && cycOk && !atEdge;
    out.weak = !out.ok && amplOk && (cycOk || fitOk) && !atEdge;
    out.quality = Math.max(0, Math.min(1, 1 - sseRatio));
    out.evaluate = function (tq) { var r = []; for (var k = 0; k < tq.length; k++) { var x = tq[k] - t[0], v = A * Math.exp(-x / tau) * Math.cos(PI2 * f * x + phase); for (var q = 0; q <= poly; q++) v += m.coef[2 + q] * Math.pow(x / (n * dt), q); r.push(v); } return r; };
    return out;
  }

  /* ---------------- ignition: ramp finder (port of prototype_ramps.detect_ramps) ---------------- */
  function findRamps(cur, fs, opts) {
    opts = opts || {}; var dt = 1 / fs, n = cur.length, minDur = opts.minDur || 200e-6, mergeGap = opts.mergeGap || 150e-6;
    var base = opts.base != null ? opts.base : median(cur), s = movingAverage(cur, Math.round((opts.smoothS || 5e-6) / dt));
    var absd = new Float64Array(n), i; for (i = 0; i < n; i++) absd[i] = Math.abs(s[i] - base);
    var q60 = percentile(absd, 60), quiet = []; for (i = 0; i < n; i++) if (absd[i] < q60) quiet.push(s[i]);
    var sig = madNoise(quiet) || 1e-6, top = percentile(s, 99.9) - base, thr = base + Math.max(10 * sig, 0.05 * top);
    var segs = [], st = -1;
    for (i = 0; i < n; i++) { var on = s[i] > thr; if (on && st < 0) st = i; if (!on && st >= 0) { segs.push([st, i]); st = -1; } }
    if (st >= 0) segs.push([st, n - 1]);
    var merged = []; segs.forEach(function (sg) { if (merged.length && (sg[0] - merged[merged.length - 1][1]) * dt < mergeGap) merged[merged.length - 1][1] = sg[1]; else merged.push(sg.slice()); });
    var ramps = [];
    merged.forEach(function (sg) {
      var a = sg[0], b = sg[1]; if ((b - a) * dt < minDur) return;
      var p = a; for (var k = a; k <= Math.min(b, n - 1); k++) if (s[k] > s[p]) p = k;
      var ipk = s[p]; if (ipk - base < 0.2 * top) return;
      var f0 = p; while (f0 + 1 < n && s[f0 + 1] >= base + 0.95 * (ipk - base) && (f0 - p) * dt < 200e-6) f0++;
      var j = a; while (j > 0 && s[j - 1] > base + 4 * sig && (a - j) * dt < 2e-3) j--;
      ramps.push({ iOn: j, iPk: p, iOff: f0, start: j * dt, peak: p * dt, cutoff: f0 * dt, dwell: (f0 - j) * dt, peakA: ipk, base: base });
    });
    ramps.meta = { base: base, sig: sig, top: top, thr: thr, smoothed: s };
    return ramps;
  }

  /* ---------------- periodic interference ---------------- */
  function blockMean(x, k) { var n = Math.floor(x.length / k), o = new Float64Array(n); for (var i = 0; i < n; i++) { var s = 0; for (var j = 0; j < k; j++) s += x[i * k + j]; o[i] = s / k; } return o; }
  function detectPeriodicInterference(x, fs, opts) {
    opts = opts || {}; var fmax = opts.fmax || 20000, k = Math.max(1, Math.floor(fs / (fmax * 2.5))), y = k > 1 ? blockMean(x, k) : toF64(x), fs2 = fs / k;
    var nfft = Math.min(nextPow2(y.length) / 2, 1 << 16); if (nfft < 256) return { found: false, text: 'capture too short' };
    var sp = spectrum(y, fs2, { window: 'hann', average: 'welch', nfft: nfft, overlap: 0.5 });
    var floor = median(sp.db), pk = peaks(sp, { n: 40, fmin: opts.fmin || 40, fmax: fmax, minProminenceDb: 8 });
    var excl = opts.excludeFreqs || [], best = null;
    pk.slice(0, 15).forEach(function (p) {
      for (var div = 1; div <= 3; div++) {
        var f0 = p.f / div; if (f0 < (opts.fmin || 40)) continue;
        if (excl.some(function (fe) { var r = f0 / fe; return Math.abs(r - Math.round(r)) < 0.02 && Math.round(r) >= 1 && Math.round(r) <= 50; })) continue;
        var hits = 0, score = 0, list = [];
        for (var h = 1; h <= 10; h++) { var fh = f0 * h; if (fh > fmax) break; var b = Math.round(fh / sp.df), m = -Infinity, mb = b; for (var q = b - 2; q <= b + 2; q++) if (q > 0 && q < sp.db.length && sp.db[q] > m) { m = sp.db[q]; mb = q; } if (m - floor > 12) { hits++; score += m - floor; list.push({ k: h, f: mb * sp.df, db: m }); } }
        if (hits >= 3 && (!best || score > best.score)) best = { f0: f0, hits: hits, score: score, list: list };
      }
    });
    if (!best) return { found: false, spectrum: sp, text: 'No repeating interference found' };
    var hi = best.list[best.list.length - 1], f = hi.f / hi.k;   // refine on highest strong harmonic
    var bb = Math.round(hi.f / sp.df); if (bb > 0 && bb < sp.db.length - 1) { var a = sp.db[bb - 1], b2 = sp.db[bb], c = sp.db[bb + 1], den = a - 2 * b2 + c; if (den) f = (bb + 0.5 * (a - c) / den) * sp.df / hi.k; }
    return { found: true, f: f, period: 1 / f, harmonics: best.list, snrDb: best.list[0].db - floor, floorDb: floor, spectrum: sp };
  }
  function interp(x, p) { var i = Math.floor(p), f = p - i; if (i < 0) return x[0]; if (i >= x.length - 1) return x[x.length - 1]; return x[i] + (x[i + 1] - x[i]) * f; }
  /* Synchronous-average template with per-cycle lag, subtracted with a per-state gain. */
  function templateSubtract(x, fs, period, opts) {
    opts = opts || {}; var n = x.length, P = period * fs, M = Math.ceil(P), nc = Math.floor((n - 1) / P), excl = opts.exclude, maxLag = Math.round((opts.maxLagS || 25e-6) * fs);
    var hpw = Math.round(P);  // remove slow signal (one-period moving average) before learning
    var slow = movingAverage(x, hpw), hp = new Float64Array(n), i, c, j;
    for (i = 0; i < n; i++) hp[i] = x[i] - slow[i];
    var clean = new Uint8Array(nc);
    for (c = 0; c < nc; c++) { var a = Math.floor(c * P), b = Math.min(n, Math.ceil((c + 1) * P) + maxLag), ok = a - maxLag >= 0 && b < n; if (ok && excl) for (j = a - maxLag; j < b; j++) if (excl[j]) { ok = false; break; } clean[c] = ok ? 1 : 0; }
    var lags = new Float64Array(nc), tpl = new Float64Array(M);
    function build() { tpl.fill(0); var cnt = 0; for (var c = 0; c < nc; c++) { if (!clean[c]) continue; cnt++; for (var j = 0; j < M; j++) tpl[j] += interp(hp, c * P + lags[c] + j); } for (j = 0; j < M; j++) tpl[j] /= Math.max(cnt, 1); var m = 0; for (j = 0; j < M; j++) m += tpl[j]; m /= M; for (j = 0; j < M; j++) tpl[j] -= m; return cnt; }
    var ncl = build();
    if (!ncl) return { ok: false, reason: 'no clean cycles to learn from', cleaned: toF64(x) };
    for (var pass = 0; pass < 2; pass++) {
      for (c = 0; c < nc; c++) {
        if (!clean[c]) continue; var bestL = 0, bestE = Infinity, E = [];
        for (var L = -maxLag; L <= maxLag; L++) { var e = 0; for (j = 0; j < M; j += 2) { var d = hp[Math.floor(c * P) + L + j] - tpl[j]; e += d * d; } E.push(e); if (e < bestE) { bestE = e; bestL = L; } }
        var k0 = bestL + maxLag, frac = 0; if (k0 > 0 && k0 < E.length - 1) { var den = E[k0 - 1] - 2 * E[k0] + E[k0 + 1]; if (den > 0) frac = 0.5 * (E[k0 - 1] - E[k0 + 1]) / den; }
        lags[c] = bestL + Math.max(-0.5, Math.min(0.5, frac)) - (c * P - Math.floor(c * P));
      }
      // fill lags of unclean cycles by interpolating neighbours
      var lastC = -1; for (c = 0; c < nc; c++) { if (clean[c]) { if (lastC >= 0) for (var q = lastC + 1; q < c; q++) lags[q] = lags[lastC] + (lags[c] - lags[lastC]) * (q - lastC) / (c - lastC); else for (q = 0; q < c; q++) lags[q] = lags[c]; lastC = c; } }
      for (q = lastC + 1; q < nc; q++) lags[q] = lastC >= 0 ? lags[lastC] : 0;
      build();
    }
    // replica over the whole trace
    var rep = new Float64Array(n), slope = new Float64Array(n);
    for (i = 0; i < n; i++) { c = Math.min(nc - 1, Math.max(0, Math.floor(i / P))); var ph = i - (c * P + lags[c]); if (ph < 0 && c > 0) { c--; ph = i - (c * P + lags[c]); } if (ph >= M) ph = M - 1; if (ph < 0) ph = 0; rep[i] = interp(tpl, ph); slope[i] = (interp(tpl, Math.min(M - 1, ph + 1)) - interp(tpl, Math.max(0, ph - 1))) / 2; }
    // gains per state
    var states = opts.states, gains = { 0: 1, 1: 1, 2: 1 }, gainInfo = {};
    if (states) {
      var want = opts.gains || 'auto', repHp = new Float64Array(n), rs = movingAverage(rep, hpw); for (i = 0; i < n; i++) repHp[i] = rep[i] - rs[i];
      var num = {}, den2 = {}, cnt = {};
      for (i = 0; i < n; i++) { var s = states[i]; if (s < 0) continue; num[s] = (num[s] || 0) + hp[i] * repHp[i]; den2[s] = (den2[s] || 0) + repHp[i] * repHp[i]; cnt[s] = (cnt[s] || 0) + 1; }
      Object.keys(cnt).forEach(function (s) { var g = den2[s] ? num[s] / den2[s] : 1; gainInfo[s] = { estimated: g, samples: cnt[s] }; });
      if (want === 'auto') Object.keys(gainInfo).forEach(function (s) { gains[s] = Math.max(0, Math.min(1.2, gainInfo[s].estimated)); });
      else gains = Object.assign(gains, want);
    }
    var removed = new Float64Array(n), cleaned = new Float64Array(n), gain = new Float32Array(n), unrel = new Uint8Array(n);
    var tplPP = 0, mn = Infinity, mx = -Infinity; for (j = 0; j < M; j++) { mn = Math.min(mn, tpl[j]); mx = Math.max(mx, tpl[j]); } tplPP = mx - mn;
    var lagU = opts.lagUncertaintySamples || 4, slopeLim = opts.slopeLimit || 0.03 * tplPP / 1.9, dxLim = opts.edgeLimit || 0.03 * tplPP / 1.9 * 2, xmax = -Infinity; for (i = 0; i < n; i++) if (x[i] > xmax) xmax = x[i];
    for (i = 0; i < n; i++) {
      var st = states ? states[i] : 0, g = st < 0 ? 0 : (gains[st] != null ? gains[st] : 1); gain[i] = g; removed[i] = g * rep[i]; cleaned[i] = x[i] - removed[i];
      var dx = i > 0 ? Math.abs(x[i] - x[i - 1]) : 0;
      if (st < 0 || Math.abs(slope[i]) * lagU * g > slopeLim || dx > dxLim || x[i] >= xmax * 0.995) unrel[i] = 1;
    }
    return { ok: true, cleaned: cleaned, removed: removed, template: tpl, replica: rep, gain: gain, gains: gains, gainInfo: gainInfo, unreliable: unrel, lags: lags, period: period, cycles: nc, cleanCycles: ncl, templatePP: tplPP };
  }

  /* ---------------- order spectrum (crank speed vs crank angle) ---------------- */
  function orderSpectrum(angleDeg, rpm, opts) {
    opts = opts || {}; var step = opts.stepDeg || 1, cyl = opts.cylinders || 0, maxOrder = opts.maxOrder || Math.max(6, cyl ? cyl : 6);
    var xs = [], ys = []; for (var i = 0; i < angleDeg.length; i++) if (isFinite(angleDeg[i]) && isFinite(rpm[i])) { if (xs.length && angleDeg[i] <= xs[xs.length - 1]) continue; xs.push(angleDeg[i]); ys.push(rpm[i]); }
    if (xs.length < 16) return { ok: false, text: 'Not enough crank teeth for an order spectrum.' };
    var span = xs[xs.length - 1] - xs[0], ncyc = Math.floor(span / 720);
    if (ncyc < 2) return { ok: false, text: 'Needs at least 2 full engine cycles (1440° of crank) in the window; this has ' + (span / 360).toFixed(1) + ' crank revolutions.' };
    var r = resampleUniform(xs, ys, step, xs[0], xs[0] + ncyc * 720 - step), y = r.y, N = y.length, k, mean0 = 0; for (k = 0; k < N; k++) mean0 += y[k] / N;
    var deg = opts.detrend === 'linear' ? 1 : opts.detrend === 'none' ? -1 : 2;   // default: remove a slow quadratic speed drift
    if (deg >= 0) { var cols = []; for (var p0 = 0; p0 <= deg; p0++) { var col = new Float64Array(N); for (k = 0; k < N; k++) col[k] = Math.pow(k / N, p0); cols.push(col); } var sol = solveLS(cols, y); for (k = 0; k < N; k++) { var v = 0; for (p0 = 0; p0 <= deg; p0++) v += sol.coef[p0] * cols[p0][k]; y[k] -= v; } }
    var re = Float64Array.from(y), im = new Float64Array(N); fft(re, im);   // integer cycles -> rectangular window, orders on exact bins
    var orders = [], mag = [], dOrd = 360 / (N * step);
    for (k = 1; k < N / 2; k++) { var o = k * dOrd; if (o > maxOrder + 1e-9) break; orders.push(o); mag.push(2 * Math.sqrt(re[k] * re[k] + im[k] * im[k]) / N); }
    var at = function (o) { var q = Math.round(o / dOrd) - 1; return q >= 0 && q < mag.length ? mag[q] : NaN; };
    var halfOrders = [], fullOrders = []; for (var h = 0.5; h <= maxOrder; h += 0.5) (Math.abs(h - Math.round(h)) > 0.1 ? halfOrders : fullOrders).push({ order: h, mag: at(h) });
    var fireOrder = cyl ? cyl / 2 : NaN, fireMag = isFinite(fireOrder) ? at(fireOrder) : NaN;
    var nonOrd = []; for (k = 0; k < orders.length; k++) { var oo = orders[k]; if (Math.abs(oo * 2 - Math.round(oo * 2)) > 0.1) nonOrd.push(mag[k]); }
    var floor = nonOrd.length ? median(nonOrd) : 0, lowHalf = halfOrders.filter(function (p) { return !isFinite(fireOrder) || p.order < fireOrder; });
    var hmax = lowHalf.reduce(function (m, p) { return Math.max(m, p.mag || 0); }, 0), halfIdx = isFinite(fireMag) && fireMag > 0 ? hmax / fireMag : NaN;
    var strong = lowHalf.filter(function (p) { return p.mag > Math.max(4 * floor, isFinite(fireMag) ? 0.25 * fireMag : 0); });
    var flag = strong.length >= 1 && (isFinite(halfIdx) ? halfIdx >= 0.35 : true);
    return { ok: true, orders: orders, mag: mag, dOrder: dOrd, cycles: ncyc, meanRpm: mean0, detrend: deg === 2 ? 'quadratic' : deg === 1 ? 'linear' : 'none', halfOrders: halfOrders, fullOrders: fullOrders, firingOrder: fireOrder, firingMag: fireMag, floor: floor, halfOrderIndex: halfIdx, strongHalf: strong, flag: flag,
      text: flag ? 'Strong half-order pattern (largest ' + lowHalf.reduce(function (b, p) { return p.mag > (b ? b.mag : -1) ? p : b; }, null).order + ' order, ' + (isFinite(halfIdx) ? Math.round(halfIdx * 100) + '% of the firing order' : 'well above the floor') + '): possible cylinder imbalance — cross-check Power Balance.' : 'No strong half-order pattern: crank speed looks even from cylinder to cylinder at this level.' };
  }


  /* ===== merged in 2.5.0 from elec-dsp-extra.js (Electronics Analysis): EXTRA helpers, unchanged behaviour =====
     lstsqSolve, lstsq, expFit, deriv, cumtrapz, rms, mean, phasorAt, foldScore, crossings, activeRegions, autocorr, robustRange, refinePeakFreq.
     They keep their own NaN-skipping median / percentile so results match the Electronics tests exactly. */
  var L = {};
  L.median = function (a) { var b = Array.prototype.slice.call(a).filter(function (x) { return x === x; }).sort(function (x, y) { return x - y; }); if (!b.length) return NaN; var m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  L.percentile = function (a, p) { var b = Array.prototype.slice.call(a).filter(function (x) { return x === x; }).sort(function (x, y) { return x - y; }); if (!b.length) return NaN; var k = (b.length - 1) * p / 100, f = Math.floor(k), c = Math.min(b.length - 1, f + 1); return b[f] + (b[c] - b[f]) * (k - f); };
  L.movingAverage = function (x, n) {
    n = Math.max(1, Math.round(n)); var N = x.length, out = new Float64Array(N), h = n >> 1, s = 0, i, cs = new Float64Array(N + 1);
    for (i = 0; i < N; i++) { s += x[i]; cs[i + 1] = s; }
    for (i = 0; i < N; i++) { var a = Math.max(0, i - h), b = Math.min(N, i - h + n); if (b <= a) b = a + 1; out[i] = (cs[b] - cs[a]) / (b - a); }
    return out;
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
  return { fft: fft, ifft: ifft, windowFn: windowFn, spectrum: spectrum, spectrogram: spectrogram, peaks: peaks, harmonics: harmonics, linFit: linFit, rlFit: rlFit, dampedSineFit: dampedSineFit,
    findRamps: findRamps, templateSubtract: templateSubtract, madNoise: madNoise, detectPeriodicInterference: detectPeriodicInterference, median: median, percentile: percentile,
    savgol: savgol, movingAverage: movingAverage, movingMedian: movingMedian, decimateMinMax: decimateMinMax, resampleUniform: resampleUniform, nextPow2: nextPow2, solveLS: solveLS, nelderMead: nelderMead, interp: interp, blockMean: blockMean,
    orderSpectrum: orderSpectrum,
    lstsqSolve: L.lstsqSolve, lstsq: L.lstsq, expFit: L.expFit, deriv: L.deriv, cumtrapz: L.cumtrapz, rms: L.rms, mean: L.mean, phasorAt: L.phasorAt, foldScore: L.foldScore, crossings: L.crossings, activeRegions: L.activeRegions, autocorr: L.autocorr, robustRange: L.robustRange, refinePeakFreq: L.refinePeakFreq,
    nanMedian: L.median, nanPercentile: L.percentile, VERSION: '2.5.0' };
});

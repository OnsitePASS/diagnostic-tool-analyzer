/* ===== Scope & Math Workstation engine: pure functions, no DOM, no eval. Shared verbatim by the page and the Node verification test. ===== */
(function (root) {
  'use strict';
  var D2R = Math.PI / 180;
  function lowerBound(a, v) { var lo = 0, hi = a.length; while (lo < hi) { var m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; }
  function mod(a, m) { return ((a % m) + m) % m; }

  /* ---------- min/max pyramid for fast envelope drawing ---------- */
  function Pyramid(d) {
    this.d = d; this.levels = []; var src = d, f = 1, F = 16, lo0 = d, hi0 = d;
    while (src.length > 2048) {
      var n = Math.ceil(lo0.length / F), lo = new Float32Array(n), hi = new Float32Array(n);
      for (var b = 0; b < n; b++) { var a = b * F, e = Math.min(lo0.length, a + F), l = Infinity, h = -Infinity; for (var i = a; i < e; i++) { var vl = lo0[i], vh = hi0[i]; if (vl < l) l = vl; if (vh > h) h = vh; } lo[b] = l; hi[b] = h; }
      f *= F; this.levels.push({ f: f, lo: lo, hi: hi }); lo0 = lo; hi0 = hi; src = lo;
    }
  }
  Pyramid.prototype.range = function (i0, i1) { // min/max over [i0, i1)
    var d = this.d; i0 = Math.max(0, i0 | 0); i1 = Math.min(d.length, Math.ceil(i1)); var l = Infinity, h = -Infinity, i;
    if (i1 <= i0) return [NaN, NaN];
    var L = null; for (var k = this.levels.length - 1; k >= 0; k--) if (this.levels[k].f * 2 <= i1 - i0) { L = this.levels[k]; break; }
    if (!L) { for (i = i0; i < i1; i++) { var v = d[i]; if (v < l) l = v; if (v > h) h = v; } return [l, h]; }
    var b0 = Math.ceil(i0 / L.f), b1 = Math.floor(i1 / L.f);
    var head = this.range(i0, b0 * L.f), tail = this.range(b1 * L.f, i1);
    for (var b = b0; b < b1; b++) { if (L.lo[b] < l) l = L.lo[b]; if (L.hi[b] > h) h = L.hi[b]; }
    if (head[0] < l) l = head[0]; if (head[1] > h) h = head[1]; if (tail[0] < l) l = tail[0]; if (tail[1] > h) h = tail[1];
    return [l, h];
  };

  /* ---------- zero-phase 2nd-order Butterworth (bilinear, pre-warped) ---------- */
  function butter2(fc, fs, type) {
    var K = Math.tan(Math.PI * Math.min(fc, fs * 0.499) / fs), q = Math.SQRT2, n = 1 / (1 + q * K + K * K), b;
    if (type === 'low') b = [K * K * n, 2 * K * K * n, K * K * n]; else b = [n, -2 * n, n];
    return { b: b, a: [1, 2 * (K * K - 1) * n, (1 - q * K + K * K) * n] };
  }
  function lfilter(c, x, x0) { // direct-form II transposed, steady-state initial conditions for input level x0
    var b0 = c.b[0], b1 = c.b[1], b2 = c.b[2], a1 = c.a[1], a2 = c.a[2], G = (b0 + b1 + b2) / (1 + a1 + a2);
    var z2 = (b2 - a2 * G) * x0, z1 = (b1 - a1 * G) * x0 + z2, n = x.length, y = new Float64Array(n);
    for (var i = 0; i < n; i++) { var xi = x[i], yi = b0 * xi + z1; z1 = b1 * xi - a1 * yi + z2; z2 = b2 * xi - a2 * yi; y[i] = yi; }
    return y;
  }
  /* filtfilt with odd (reflected) edge padding: forward pass, reverse, forward pass, reverse -> zero phase, |H|^2 magnitude */
  function filtfilt(c, x, padlen) {
    var n = x.length; if (n < 4) return Float32Array.from(x);
    var p = Math.max(1, Math.min(n - 1, padlen === undefined ? 9 : padlen)), m = n + 2 * p, ext = new Float64Array(m), i;
    for (i = 0; i < p; i++) ext[i] = 2 * x[0] - x[p - i];
    for (i = 0; i < n; i++) ext[p + i] = x[i];
    for (i = 0; i < p; i++) ext[p + n + i] = 2 * x[n - 1] - x[n - 2 - i];
    var y = lfilter(c, ext, ext[0]); y.reverse(); y = lfilter(c, y, y[0]); y.reverse();
    var out = new Float32Array(n); for (i = 0; i < n; i++) out[i] = y[p + i];
    return out;
  }
  function applyFilters(x, fs, hp, lp) {
    var y = x;
    if (hp && hp.on && hp.f > 0) y = filtfilt(butter2(hp.f, fs, 'high'), y, Math.min(x.length - 1, Math.max(9, Math.round(3 * fs / hp.f))));
    if (lp && lp.on && lp.f > 0 && lp.f < fs / 2) y = filtfilt(butter2(lp.f, fs, 'low'), y, Math.min(x.length - 1, Math.max(9, Math.round(3 * fs / lp.f))));
    return y;
  }
  function butterMag2(f, fc, fs) { var r = Math.tan(Math.PI * f / fs) / Math.tan(Math.PI * fc / fs); return 1 / (1 + Math.pow(r, 4)); } // |H|^2 = filtfilt gain (LP)

  /* ---------- crank-angle maps (knots: sample position <-> continuous degrees) ---------- */
  function interpExt(x, xs, ys) { var n = xs.length; if (n < 2) return NaN; var i = lowerBound(xs, x); if (i <= 0) i = 1; if (i >= n) i = n - 1; return ys[i - 1] + (x - xs[i - 1]) * (ys[i] - ys[i - 1]) / (xs[i] - xs[i - 1]); }
  function makeMap(S, Dg, label) {
    var m = { S: S, D: Dg, label: label, cycles: [] };
    var a = Math.ceil(Dg[0] / 720) * 720; for (; a + 720 <= Dg[Dg.length - 1]; a += 720) m.cycles.push({ a0: a, s0: interpExt(a, Dg, S), s1: interpExt(a + 720, Dg, S) });
    m.degToSample = function (d) { return interpExt(d, Dg, S); };
    m.sampleToDeg = function (s) { return interpExt(s, S, Dg); };
    return m;
  }
  function mapFromCkp(res) { var f = res.fill, S = Float64Array.from(f.edges), Dg = new Float64Array(f.ang.length); for (var i = 0; i < Dg.length; i++) Dg[i] = f.ang[i] + res.phase; return makeMap(S, Dg, 'CKP ' + res.wheel.label); }
  function mapFromPeaks(peaks) { var S = Float64Array.from(peaks), Dg = new Float64Array(peaks.length); for (var i = 0; i < Dg.length; i++) Dg[i] = 720 * i; return makeMap(S, Dg, 'compression peaks'); }
  function mapManual(rpm, dt, n, s0) { var spd = rpm * 6 * dt; s0 = s0 || 0; return makeMap(Float64Array.from([s0, s0 + 720 / spd]), Float64Array.from([0, 720]), 'manual ' + rpm + ' RPM'); }
  function mapRpm(m, dt) { var c = m.cycles; if (!c.length) return NaN; var t = c.map(function (x) { return (x.s1 - x.s0) * dt; }).sort(function (a, b) { return a - b; }); return 120 / t[t.length >> 1]; }
  function thetaArray(m, n, xf) { // per-sample cycle degrees (0..720), NaN outside the mapped span (manual map extrapolates)
    var out = new Float32Array(n), S = m.S, Dg = m.D, lin = S.length === 2, j = 1;
    for (var i = 0; i < n; i++) {
      var s = xf ? xf.a * i + xf.b : i;
      if (lin) { out[i] = mod(Dg[0] + (s - S[0]) * (Dg[1] - Dg[0]) / (S[1] - S[0]), 720); continue; }
      if (s < S[0] || s > S[S.length - 1]) { out[i] = NaN; continue; }
      while (j < S.length - 1 && S[j] < s) j++;
      out[i] = mod(Dg[j - 1] + (s - S[j - 1]) * (Dg[j] - Dg[j - 1]) / (S[j] - S[j - 1]), 720);
    }
    return out;
  }
  /* Bin a trace onto the 720 axis for one cycle. a0 = cycle start (continuous deg), phase shifts the trace right by +phase deg.
     xf maps primary-capture sample positions to this trace's sample positions (for overlaid captures). */
  function binDeg(d, m, a0, phase, nb, xf) {
    var lo = new Float32Array(nb), hi = new Float32Array(nb), step = 720 / nb, prev = NaN, n = d.length;
    function pos(deg) { var s = m.degToSample(a0 + deg - (phase || 0)); return xf ? xf.a * s + xf.b : s; }
    var sA = pos(0);
    for (var b = 0; b < nb; b++) {
      var sB = pos((b + 1) * step), i0 = Math.ceil(Math.min(sA, sB)), i1 = Math.floor(Math.max(sA, sB)), l = Infinity, h = -Infinity;
      for (var i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) { var v = d[i]; if (v < l) l = v; if (v > h) h = v; }
      if (l === Infinity) { var sm = (sA + sB) / 2, k = Math.floor(sm); if (k >= 0 && k + 1 < n) { l = h = d[k] + (sm - k) * (d[k + 1] - d[k]); } else l = h = NaN; }
      lo[b] = l; hi[b] = h; sA = sB;
    }
    return { lo: lo, hi: hi, step: step };
  }

  /* ---------- piston kinematics (exact slider-crank) ---------- */
  // theta in deg from TDC; bore/stroke/rod in mm; rpm for time derivatives. x = distance below TDC (mm), v (m/s), a (m/s^2)
  function piston(thDeg, g, rpm) {
    var r = g.stroke / 2, L = g.rod, th = thDeg * D2R, s = Math.sin(th), c = Math.cos(th), q = Math.sqrt(L * L - r * r * s * s);
    var x = r + L - (r * c + q), dx = r * s + r * r * s * c / q, ddx = r * c + r * r * (c * c - s * s) / q + Math.pow(r, 4) * s * s * c * c / (q * q * q);
    var w = (rpm || 0) * 2 * Math.PI / 60;
    return { x: x, dxdth: dx, d2xdth2: ddx, v: dx * w / 1000, a: ddx * w * w / 1000, vPerDeg: dx * D2R, volume: g.bore ? (Math.PI / 4 * g.bore * g.bore * x) / 1000 : NaN };
  }
  function peakVelocityAngle(g) { // maximise dx/dtheta on (0,180) by golden section
    var a = 1e-6, b = 180 - 1e-6, gr = (Math.sqrt(5) - 1) / 2, c = b - gr * (b - a), d = a + gr * (b - a), f = function (t) { return -piston(t, g, 0).dxdth; };
    for (var i = 0; i < 200; i++) { if (f(c) < f(d)) b = d; else a = c; c = b - gr * (b - a); d = a + gr * (b - a); }
    return (a + b) / 2;
  }
  function cylVolume(thDeg, g) { var Ap = Math.PI / 4 * g.bore * g.bore, Vd = Ap * g.stroke, Vc = Vd / (g.cr - 1); return (Vc + Ap * piston(thDeg, g, 0).x) / 1000; } // cm^3

  /* ---------- camshaft valve events (0 deg = firing TDC; power 0-180, exhaust 180-360, intake 360-540, compression 540-720) ---------- */
  function valveEvents(s) {
    var ex = { open: 180 - s.evo, close: 360 + s.evc, dur: s.evo + 180 + s.evc, lift: s.liftE }, ik = { open: 360 - s.ivo, close: 540 + s.ivc, dur: s.ivo + 180 + s.ivc, lift: s.liftI };
    ex.cl = (ex.open + ex.close) / 2; ik.cl = (ik.open + ik.close) / 2; ex.peakAt = ex.cl; ik.peakAt = ik.cl;
    var icl = ik.cl - 360, ecl = 360 - ex.cl; // intake centreline ATDC (gas-exchange TDC), exhaust centreline BTDC
    var ovS = Math.max(ik.open, ex.open), ovE = Math.min(ik.close, ex.close);
    return { intake: ik, exhaust: ex, icl: icl, ecl: ecl, lsa: (icl + ecl) / 2, advance: (icl + ecl) / 2 - icl, overlap: { start: ovS, end: ovE, dur: Math.max(0, ovE - ovS) } };
  }
  function lift(thDeg, ev) { var t = thDeg; if (t < ev.open) t += 720; if (t > ev.close + 1e-9 && t - 720 >= ev.open) t -= 720; if (t < ev.open || t > ev.close) return 0; return ev.lift * 0.5 * (1 - Math.cos(2 * Math.PI * (t - ev.open) / ev.dur)); }

  /* ---------- numeric helpers on arrays ---------- */
  function movavg(x, w) { w = Math.max(1, Math.round(w)); var n = x.length, out = new Float32Array(n), h = w >> 1, acc = 0, cnt = 0, i; for (i = 0; i < Math.min(n, h); i++) { acc += x[i]; cnt++; } for (i = 0; i < n; i++) { var ad = i + h, rm = i - h - 1; if (ad < n) { acc += x[ad]; cnt++; } if (rm >= 0) { acc -= x[rm]; cnt--; } out[i] = acc / cnt; } return out; }
  /* rolling Pearson r over a centred window of w samples (NaN-aware, O(n)) and z-score — used by the unified Math builder ("r", "z−z") */
  function rollCorr(a, b, w) { var n = a.length, o = new Float32Array(n), h = Math.max(1, w >> 1), sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, c = 0;
    function put(i, sg) { var x = a[i], y = b[i]; if (!isFinite(x) || !isFinite(y)) return; sx += sg * x; sy += sg * y; sxx += sg * x * x; syy += sg * y * y; sxy += sg * x * y; c += sg; }
    for (var i = 0; i < Math.min(n, h); i++) put(i, 1);
    for (i = 0; i < n; i++) { if (i + h < n) put(i + h, 1); if (i - h - 1 >= 0) put(i - h - 1, -1); if (c < 3) { o[i] = NaN; continue; } var vx = sxx - sx * sx / c, vy = syy - sy * sy / c, cv = sxy - sx * sy / c; o[i] = vx > 1e-12 && vy > 1e-12 ? Math.max(-1, Math.min(1, cv / Math.sqrt(vx * vy))) : NaN; }
    return o; }
  function zscore(x) { var n = x.length, s = 0, ss = 0, c = 0, i; for (i = 0; i < n; i++) if (isFinite(x[i])) { s += x[i]; ss += x[i] * x[i]; c++; } var m = c ? s / c : 0, sd = c > 1 ? Math.sqrt(Math.max(0, ss / c - m * m)) : 0, o = new Float32Array(n); for (i = 0; i < n; i++) o[i] = sd > 0 ? (x[i] - m) / sd : NaN; return o; }
  function movmedian(x, w) { // centred sliding median of the finite values in a (2h+1)-sample window (edges use a shorter window)
    w = Math.max(1, Math.round(w)); var n = x.length, out = new Float32Array(n), h = w >> 1, s = new Float64Array(Math.min(n, 2 * h + 1) + 1), c = 0, i;
    function ins(v) { if (!isFinite(v)) return; var lo = 0, hi = c; while (lo < hi) { var m = (lo + hi) >> 1; if (s[m] < v) lo = m + 1; else hi = m; } s.copyWithin(lo + 1, lo, c); s[lo] = v; c++; }
    function del(v) { if (!isFinite(v)) return; var lo = 0, hi = c; while (lo < hi) { var m = (lo + hi) >> 1; if (s[m] < v) lo = m + 1; else hi = m; } s.copyWithin(lo, lo + 1, c); c--; }
    for (i = 0; i < Math.min(n, h); i++) ins(x[i]);
    for (i = 0; i < n; i++) { if (i + h < n) ins(x[i + h]); if (i - h - 1 >= 0) del(x[i - h - 1]); out[i] = c ? (c & 1 ? s[c >> 1] : 0.5 * (s[(c >> 1) - 1] + s[c >> 1])) : NaN; }
    return out;
  }
  function movext(x, w, max, centred) { // sliding max (or min) via monotonic deque; centred = zero lag, else trailing (peak hold)
    w = Math.max(1, Math.round(w)); var n = x.length, out = new Float32Array(n), q = new Int32Array(n), a = 0, b = 0, h = centred ? w >> 1 : 0, nxt = 0, i;
    for (i = 0; i < n; i++) {
      var hi = centred ? Math.min(n - 1, i + h) : i, lo = centred ? i - h : i - w + 1;
      for (; nxt <= hi; nxt++) { var v = x[nxt]; if (!isFinite(v)) continue; while (b > a && (max ? x[q[b - 1]] <= v : x[q[b - 1]] >= v)) b--; q[b++] = nxt; }
      while (b > a && q[a] < lo) a++;
      out[i] = b > a ? x[q[a]] : NaN;
    }
    return out;
  }
  function movrms(x, w) { var sq = new Float32Array(x.length); for (var i = 0; i < x.length; i++) sq[i] = x[i] * x[i]; var m = movavg(sq, w); for (i = 0; i < m.length; i++) m[i] = Math.sqrt(Math.max(0, m[i])); return m; }
  function deriv(x, h) { var n = x.length, o = new Float32Array(n); if (n < 2) return o; o[0] = (x[1] - x[0]) / h; o[n - 1] = (x[n - 1] - x[n - 2]) / h; for (var i = 1; i < n - 1; i++) o[i] = (x[i + 1] - x[i - 1]) / (2 * h); return o; }
  function deriv2(x, h) { var n = x.length, o = new Float32Array(n); for (var i = 1; i < n - 1; i++) o[i] = (x[i + 1] - 2 * x[i] + x[i - 1]) / (h * h); if (n > 2) { o[0] = o[1]; o[n - 1] = o[n - 2]; } return o; }
  function derivBy(x, u) { var n = x.length, o = new Float32Array(n); for (var i = 0; i < n; i++) { var a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), du = u[b] - u[a]; o[i] = du ? (x[b] - x[a]) / du : NaN; } return o; }
  function cumtrapz(x, h) { var n = x.length, o = new Float32Array(n), acc = 0; for (var i = 1; i < n; i++) { acc += (x[i] + x[i - 1]) * h / 2; o[i] = acc; } return o; }
  function cumtrapzBy(y, u) { var n = y.length, o = new Float32Array(n), acc = 0; for (var i = 1; i < n; i++) { var du = u[i] - u[i - 1]; if (isFinite(du) && isFinite(y[i]) && isFinite(y[i - 1])) acc += (y[i] + y[i - 1]) * du / 2; o[i] = acc; } return o; }
  function unwrap720(th) { var n = th.length, o = new Float32Array(n), off = 0; o[0] = th[0]; for (var i = 1; i < n; i++) { var d = th[i] - th[i - 1]; if (d < -360) off += 720; else if (d > 360) off -= 720; o[i] = th[i] + off; } return o; }
  function crossings(x, level) { var r = [], f = [], st = x[0] > level; for (var i = 1; i < x.length; i++) { var s = x[i] > level; if (s !== st) { var fr = (level - x[i - 1]) / (x[i] - x[i - 1]); (s ? r : f).push(i - 1 + fr); st = s; } } return { r: r, f: f }; }
  function autoLevel(x) { var lo = Infinity, hi = -Infinity, st = Math.max(1, Math.floor(x.length / 100000)); for (var i = 0; i < x.length; i += st) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; } return (lo + hi) / 2; }
  function holdSeries(n, pos, vals) { var o = new Float32Array(n).fill(NaN), k = 0; for (var i = 0; i < n; i++) { while (k + 1 < pos.length && pos[k + 1] <= i) k++; if (pos.length && i >= pos[0]) o[i] = vals[k]; } return o; }
  // RPM from edges-per-revolution: spans the last ppr rising edges (exactly one rev, so a 60-2 wheel with ppr=58 has no gap ripple)
  function rpmOf(x, h, ppr, level) { ppr = Math.max(1, Math.round(ppr)); var r = crossings(x, isFinite(level) ? level : autoLevel(x)).r, p = [], v = []; for (var i = 1; i < r.length; i++) { var k = Math.min(i, ppr); p.push(r[i]); v.push(60 * k / (ppr * (r[i] - r[i - k]) * h)); } return holdSeries(x.length, p, v); }
  function freqOf(x, h, level) { var c = crossings(x, isFinite(level) ? level : autoLevel(x)), r = c.r, p = [], v = []; for (var i = 1; i < r.length; i++) { p.push(r[i]); v.push(1 / ((r[i] - r[i - 1]) * h)); } return holdSeries(x.length, p, v); }
  function dutyOf(x, h, level) { var c = crossings(x, isFinite(level) ? level : autoLevel(x)), r = c.r, f = c.f, p = [], v = []; for (var i = 1; i < r.length; i++) { var k = lowerBound(f, r[i - 1]); if (k < f.length && f[k] < r[i]) { p.push(r[i]); v.push(100 * (f[k] - r[i - 1]) / (r[i] - r[i - 1])); } } return holdSeries(x.length, p, v); }
  function pwOf(x, h, level) { var c = crossings(x, isFinite(level) ? level : autoLevel(x)), r = c.r, f = c.f, p = [], v = []; for (var i = 0; i < r.length; i++) { var k = lowerBound(f, r[i]); if (k < f.length) { p.push(f[k]); v.push((f[k] - r[i]) * h * 1000); } } return holdSeries(x.length, p, v); }

  /* ---------- ODE solvers (RK4) ---------- */
  // u: Float32Array input on step h; f(t, y[], u) -> dy[]; returns array of state component 0
  function rk4(f, y0, u, h, maxSteps) {
    var n = u.length, stride = Math.max(1, Math.ceil(n / (maxSteps || 400000))), H = h * stride, m = Math.floor((n - 1) / stride) + 1, y = y0.slice(), dim = y.length, out = new Float32Array(n), ys = new Float64Array(m);
    function U(t) { var s = t / h, k = Math.floor(s); if (k >= n - 1) return u[n - 1]; if (k < 0) return u[0]; return u[k] + (s - k) * (u[k + 1] - u[k]); }
    ys[0] = y[0];
    for (var j = 1; j < m; j++) {
      var t = (j - 1) * H, k1 = f(t, y, U(t)), y2 = [], y3 = [], y4 = [], d;
      for (d = 0; d < dim; d++) y2[d] = y[d] + H / 2 * k1[d]; var k2 = f(t + H / 2, y2, U(t + H / 2));
      for (d = 0; d < dim; d++) y3[d] = y[d] + H / 2 * k2[d]; var k3 = f(t + H / 2, y3, U(t + H / 2));
      for (d = 0; d < dim; d++) y4[d] = y[d] + H * k3[d]; var k4 = f(t + H, y4, U(t + H));
      for (d = 0; d < dim; d++) y[d] += H / 6 * (k1[d] + 2 * k2[d] + 2 * k3[d] + k4[d]);
      ys[j] = y[0];
    }
    for (var i = 0; i < n; i++) { var s2 = i / stride, k = Math.floor(s2); out[i] = k >= m - 1 ? ys[m - 1] : ys[k] + (s2 - k) * (ys[k + 1] - ys[k]); }
    out.stride = stride; return out;
  }
  function lag1(u, h, tau, y0) { return rk4(function (t, y, uu) { return [(uu - y[0]) / tau]; }, [isFinite(y0) ? y0 : 0], u, h); }
  function ode2(u, h, zeta, wn, k, y0) { return rk4(function (t, y, uu) { return [y[1], k * uu - 2 * zeta * wn * y[1] - wn * wn * y[0]]; }, [y0 || 0, 0], u, h); }

  /* ---------- linear algebra ---------- */
  function solve(A, b) { // Gaussian elimination with partial pivoting
    var n = A.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); }), det = 1;
    for (var c = 0; c < n; c++) {
      var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-300) throw new Error('Matrix is singular');
      if (p !== c) { var tmp = M[p]; M[p] = M[c]; M[c] = tmp; det = -det; }
      det *= M[c][c];
      for (r = c + 1; r < n; r++) { var f = M[r][c] / M[c][c]; if (!f) continue; for (var k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    var x = new Array(n); for (var i = n - 1; i >= 0; i--) { var s = M[i][n]; for (var j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
    return { x: x, det: det };
  }
  function lu(A) { // Doolittle with partial pivoting: PA = LU
    var n = A.length, U = A.map(function (r) { return r.slice(); }), L = A.map(function (r, i) { return r.map(function (v, j) { return i === j ? 1 : 0; }); }), P = A.map(function (r, i) { return i; });
    for (var c = 0; c < n; c++) {
      var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(U[r][c]) > Math.abs(U[p][c])) p = r;
      if (p !== c) { var t = U[p]; U[p] = U[c]; U[c] = t; t = P[p]; P[p] = P[c]; P[c] = t; for (var k = 0; k < c; k++) { t = L[p][k]; L[p][k] = L[c][k]; L[c][k] = t; } }
      for (r = c + 1; r < n; r++) { var f = U[r][c] / U[c][c]; L[r][c] = f; for (k = c; k < n; k++) U[r][k] -= f * U[c][k]; }
    }
    return { L: L, U: U, P: P };
  }
  function luSolve(F, b) { var n = F.L.length, y = new Array(n), x = new Array(n), i, j, s; for (i = 0; i < n; i++) { s = b[F.P[i]]; for (j = 0; j < i; j++) s -= F.L[i][j] * y[j]; y[i] = s; } for (i = n - 1; i >= 0; i--) { s = y[i]; for (j = i + 1; j < n; j++) s -= F.U[i][j] * x[j]; x[i] = s / F.U[i][i]; } return x; }
  function transpose(A) { return A[0].map(function (_, j) { return A.map(function (r) { return r[j]; }); }); }
  function matmul(A, B) { return A.map(function (r) { return B[0].map(function (_, j) { var s = 0; for (var k = 0; k < r.length; k++) s += r[k] * B[k][j]; return s; }); }); }
  function matvec(A, x) { return A.map(function (r) { var s = 0; for (var k = 0; k < r.length; k++) s += r[k] * x[k]; return s; }); }
  function lstsq(X, y) { // normal equations with column scaling: min ||X b - y||
    var m = X.length, n = X[0].length, sc = new Array(n).fill(0), i, j, k;
    for (j = 0; j < n; j++) { for (i = 0; i < m; i++) sc[j] = Math.max(sc[j], Math.abs(X[i][j])); sc[j] = sc[j] || 1; }
    var A = [], b = new Array(n).fill(0); for (j = 0; j < n; j++) { A.push(new Array(n).fill(0)); }
    for (i = 0; i < m; i++) { var row = X[i]; for (j = 0; j < n; j++) { var xj = row[j] / sc[j]; b[j] += xj * y[i]; for (k = j; k < n; k++) A[j][k] += xj * row[k] / sc[k]; } }
    for (j = 0; j < n; j++) for (k = 0; k < j; k++) A[j][k] = A[k][j];
    var beta = solve(A, b).x.map(function (v, q) { return v / sc[q]; });
    var ssr = 0, sst = 0, my = 0; for (i = 0; i < m; i++) my += y[i]; my /= m;
    for (i = 0; i < m; i++) { var f = 0; for (j = 0; j < n; j++) f += X[i][j] * beta[j]; ssr += (y[i] - f) * (y[i] - f); sst += (y[i] - my) * (y[i] - my); }
    return { beta: beta, r2: sst ? 1 - ssr / sst : 1, rms: Math.sqrt(ssr / m) };
  }
  function polyfit(x, y, deg, maxPts) { // returns coefficients c0..cdeg in original x (fit done on centred/scaled x)
    var n = x.length, st = Math.max(1, Math.floor(n / (maxPts || 20000))), xs = [], ys = [], i;
    for (i = 0; i < n; i += st) if (isFinite(x[i]) && isFinite(y[i])) { xs.push(x[i]); ys.push(y[i]); }
    var mx = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length, sx = Math.max.apply(null, xs.map(function (v) { return Math.abs(v - mx); })) || 1;
    var X = xs.map(function (v) { var z = (v - mx) / sx, r = [1]; for (var k = 1; k <= deg; k++) r.push(r[k - 1] * z); return r; });
    var f = lstsq(X, ys), c = new Array(deg + 1).fill(0);
    // expand sum b_k ((x - mx)/sx)^k into powers of x
    for (var k = 0; k <= deg; k++) { var bk = f.beta[k] / Math.pow(sx, k); for (var j = 0; j <= k; j++) c[j] += bk * binom(k, j) * Math.pow(-mx, k - j); }
    return { coef: c, r2: f.r2, rms: f.rms, n: xs.length, evalAt: function (v) { var z = (v - mx) / sx, s = 0, p = 1; for (var q = 0; q <= deg; q++) { s += f.beta[q] * p; p *= z; } return s; } };
  }
  function binom(n, k) { var r = 1; for (var i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; }
  function polytropic(P, V) { // ln P = a - n ln V
    var X = [], y = []; for (var i = 0; i < P.length; i++) if (P[i] > 0 && V[i] > 0) { X.push([1, Math.log(V[i])]); y.push(Math.log(P[i])); }
    if (X.length < 3) throw new Error('Need at least 3 points with P > 0 and V > 0');
    var f = lstsq(X, y); return { n: -f.beta[1], a: f.beta[0], C: Math.exp(f.beta[0]), r2: f.r2, points: X.length };
  }

  /* ---------- FFT ---------- */
  function fft(re, im) { var n = re.length, i, j, k; for (i = 1, j = 0; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (var len = 2; len <= n; len <<= 1) { var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang); for (i = 0; i < n; i += len) { var cr = 1, ci = 0; for (k = 0; k < len / 2; k++) { var a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } } }
  function spectrum(x, h, start, nmax) {
    var avail = x.length - (start || 0), n = 1; while (n * 2 <= Math.min(avail, nmax || 1 << 20)) n *= 2; if (n < 16) throw new Error('Need at least 16 samples');
    var re = new Float64Array(n), im = new Float64Array(n), mean = 0, i; for (i = 0; i < n; i++) mean += x[start + i] || 0; mean /= n;
    for (i = 0; i < n; i++) { var w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); re[i] = ((x[start + i] || 0) - mean) * w; }
    fft(re, im); var half = n / 2, mag = new Float32Array(half), df = 1 / (n * h), pk = 2; // peak search skips bins 0–1 (DC / Hann leakage of slow drift)
    for (i = 0; i < half; i++) { mag[i] = 2 * Math.sqrt(re[i] * re[i] + im[i] * im[i]) / (n * 0.5); if (i > 2 && mag[i] > mag[pk]) pk = i; }
    var a = mag[pk - 1] || 0, b = mag[pk], c = mag[pk + 1] || 0, la = Math.log(a || 1e-30), lb = Math.log(b || 1e-30), lc = Math.log(c || 1e-30), del = (la - lc) / (2 * (la - 2 * lb + lc)) || 0; // Gaussian interpolation (exact for Gaussian, ~0.01 bin for Hann)
    return { mag: mag, df: df, n: n, peakHz: (pk + del) * df, peakAmp: b, peakBin: pk };
  }

  /* ---------- safe expression language (recursive-descent parser, no eval) ---------- */
  function tokenize(s) {
    var t = [], i = 0, m; s = String(s).replace(/∫/g, 'integ ').replace(/θ/g, 'theta').replace(/×/g, '*').replace(/−/g, '-');
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if ((m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i)))) { t.push({ k: 'n', v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)))) { t.push({ k: 'id', v: m[0] }); i += m[0].length; continue; }
      if ((m = /^(>=|<=|==|!=)/.exec(s.slice(i)))) { t.push({ k: m[0] }); i += 2; continue; }
      if (c === '>' || c === '<') { t.push({ k: c }); i++; continue; }
      if (c === '=') throw new Error('Use == to test whether two values are equal (a single = is not a formula operator)');
      if (c === '!') throw new Error('Use != for "not equal" or not(x) to flip a 0/1 signal');
      if ('+-*/^(),'.indexOf(c) >= 0) { t.push({ k: c }); i++; continue; }
      throw new Error('Unexpected character "' + c + '" at ' + (i + 1));
    }
    return t;
  }
  function parse(src) {
    var t = tokenize(src), p = 0;
    function peek(k) { return t[p] && t[p].k === k; }
    function eat(k) { if (!peek(k)) throw new Error('Expected "' + k + '"' + (t[p] ? ' near token ' + (p + 1) : ' at end')); return t[p++]; }
    function cmp() { var n = expr(); while (peek('>') || peek('<') || peek('>=') || peek('<=') || peek('==') || peek('!=')) { var op = t[p++].k; n = { op: op, a: n, b: expr() }; } return n; }
    function expr() { var n = term(); while (peek('+') || peek('-')) { var op = t[p++].k; n = { op: op, a: n, b: term() }; } return n; }
    function term() { var n = unary(); while (peek('*') || peek('/')) { var op = t[p++].k; n = { op: op, a: n, b: unary() }; } return n; }
    function unary() { if (peek('-')) { p++; return { op: 'neg', a: unary() }; } if (peek('+')) { p++; return unary(); } return power(); }
    function power() { var b = atom(); if (peek('^')) { p++; return { op: '^', a: b, b: unary() }; } return b; }
    function atom() {
      if (peek('n')) return { num: t[p++].v };
      if (peek('(')) { p++; var e = cmp(); eat(')'); return e; }
      if (peek('id')) { var id = t[p++].v; if (peek('(')) { p++; var args = []; if (!peek(')')) { args.push(cmp()); while (peek(',')) { p++; args.push(cmp()); } } eat(')'); return { fn: id.toLowerCase(), args: args }; } return { id: id }; }
      throw new Error('Unexpected ' + (t[p] ? '"' + (t[p].v || t[p].k) + '"' : 'end of expression'));
    }
    var ast = cmp(); if (p < t.length) throw new Error('Unexpected "' + (t[p].v || t[p].k) + '"'); return ast;
  }
  function idents(ast, out) { out = out || {}; if (!ast) return out; if (ast.id) out[ast.id] = 1; if (ast.a) idents(ast.a, out); if (ast.b) idents(ast.b, out); (ast.args || []).forEach(function (x) { idents(x, out); }); return out; }
  function isArr(v) { return v && typeof v === 'object' && v.length !== undefined; }
  function map1(v, f) { if (!isArr(v)) return f(v); var o = new Float32Array(v.length); for (var i = 0; i < v.length; i++) o[i] = f(v[i]); return o; }
  function map2(a, b, f) { var A = isArr(a), B = isArr(b); if (!A && !B) return f(a, b); var n = A ? a.length : b.length, o = new Float32Array(n); for (var i = 0; i < n; i++) o[i] = f(A ? a[i] : a, B ? b[i] : b); return o; }
  function toArr(v, n) { if (isArr(v)) return v; var o = new Float32Array(n); o.fill(v); return o; }
  var EW = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, abs: Math.abs, sqrt: Math.sqrt, log: Math.log10, log10: Math.log10, ln: Math.log, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign };
  var FN_HELP = 'sin cos tan asin acos atan abs sqrt log(=log10) log10 ln exp floor ceil round sign min max pow clamp(x,lo,hi) if(c,a,b) and(a,b) or(a,b) not(x) gain(x,k) offset(x,k) | comparisons > < >= <= == != give 0/1 | rms(x,ms) median(x,ms) movavg(x,ms) movmax(x,ms) movmin(x,ms) peakhold(x,ms) envelope(x[,ms]) lowpass(x,Hz) highpass(x,Hz) period(x[,lvl]) ddt(x[,ms]) d2dt(x[,ms]) ddtheta(x[,deg]) integ(x) defint(x,t1,t2) pdv(P) freq(x[,lvl]) rpm(x,edgesPerRev[,lvl]) duty(x[,lvl]) pw(x[,lvl]) shift(x,ms) lag1(u,tau_ms) ode2(u,zeta,fn_Hz,gain) corr(a,b,ms) zscore(x)';
  /* plain-English function table: [min args, max args, signature, what it does, example, sentence template ({0} {1} {2} = the arguments)] — drives the builder's tooltips, live explanation and argument-count errors */
  var FNS = {
    abs: [1, 1, 'abs(x)', 'Absolute value: makes every negative sample positive.', 'abs(A)', 'the absolute value of {0}'],
    sqrt: [1, 1, 'sqrt(x)', 'Square root.', 'sqrt(A^2 + B^2)', 'the square root of {0}'],
    log10: [1, 1, 'log10(x)', 'Base-10 logarithm (log(x) is the same thing).', 'log10(A)', 'the base-10 logarithm of {0}'],
    log: [1, 1, 'log(x)', 'Base-10 logarithm (same as log10).', 'log(A)', 'the base-10 logarithm of {0}'],
    ln: [1, 1, 'ln(x)', 'Natural logarithm.', 'ln(A)', 'the natural logarithm of {0}'],
    exp: [1, 1, 'exp(x)', 'e raised to the power x.', 'exp(A)', 'e to the power {0}'],
    sin: [1, 1, 'sin(x)', 'Sine (x in radians).', 'sin(2 * pi * 50 * t)', 'the sine of {0}'],
    cos: [1, 1, 'cos(x)', 'Cosine (x in radians).', 'cos(theta)', 'the cosine of {0}'],
    tan: [1, 1, 'tan(x)', 'Tangent (x in radians).', 'tan(A)', 'the tangent of {0}'],
    asin: [1, 1, 'asin(x)', 'Inverse sine.', 'asin(A)', 'the inverse sine of {0}'], acos: [1, 1, 'acos(x)', 'Inverse cosine.', 'acos(A)', 'the inverse cosine of {0}'], atan: [1, 1, 'atan(x)', 'Inverse tangent.', 'atan(A)', 'the inverse tangent of {0}'],
    floor: [1, 1, 'floor(x)', 'Round down to a whole number.', 'floor(A)', '{0} rounded down'], ceil: [1, 1, 'ceil(x)', 'Round up to a whole number.', 'ceil(A)', '{0} rounded up'], round: [1, 1, 'round(x)', 'Round to the nearest whole number.', 'round(A)', '{0} rounded'], sign: [1, 1, 'sign(x)', 'Gives -1, 0 or +1 depending on the sign of x.', 'sign(A)', 'the sign (-1/0/+1) of {0}'],
    min: [2, 99, 'min(a, b)', 'The smaller of two signals (sample by sample).', 'min(A, B)', 'the smaller of {0} and {1}'],
    max: [2, 99, 'max(a, b)', 'The larger of two signals (sample by sample).', 'max(A, B)', 'the larger of {0} and {1}'],
    pow: [2, 2, 'pow(x, y)', 'x raised to the power y (same as x^y).', 'pow(A, 2)', '{0} to the power {1}'],
    clamp: [3, 3, 'clamp(x, lo, hi)', 'Limit x so it never goes below lo or above hi.', 'clamp(A, 0, 5)', '{0} limited to between {1} and {2}'],
    if: [3, 3, 'if(cond, a, b)', 'Where cond is true (non-zero) use a, otherwise use b. Combine with a comparison such as A > 2.5.', 'if(A > 2.5, B, 0)', 'use {1} where {0}, otherwise {2}'],
    and: [2, 2, 'and(a, b)', 'Gives 1 only where both a and b are true (non-zero).', 'and(A > 1, B < 3)', '1 where both {0} and {1} are true'],
    or: [2, 2, 'or(a, b)', 'Gives 1 where either a or b is true (non-zero).', 'or(A > 4, B > 4)', '1 where {0} or {1} is true'],
    not: [1, 1, 'not(x)', 'Flips a 0/1 signal: 1 becomes 0 and 0 becomes 1.', 'not(A > 2.5)', 'the opposite (0/1 flip) of {0}'],
    gain: [2, 2, 'gain(x, k)', 'Multiply by a constant (scale): x × k.', 'gain(A, 25)', '{0} multiplied by {1}'],
    offset: [2, 2, 'offset(x, k)', 'Add a constant (shift up/down): x + k.', 'offset(A, -0.5)', '{0} plus {1}'],
    rms: [1, 2, 'rms(x, ms)', 'Moving RMS (effective value) over a sliding window of ms milliseconds.', 'rms(A, 10)', 'the moving RMS of {0} over {1} ms'],
    median: [2, 2, 'median(x, ms)', 'Moving median over ms milliseconds: removes spikes without blurring edges.', 'median(A, 2)', 'the moving median of {0} over {1} ms'],
    movavg: [1, 2, 'movavg(x, ms)', 'Moving average over ms milliseconds (smooths noise).', 'movavg(A, 5)', '{0} smoothed with a {1} ms moving average'],
    smooth: [1, 2, 'smooth(x, ms)', 'Same as movavg.', 'smooth(A, 5)', '{0} smoothed over {1} ms'],
    movmax: [2, 2, 'movmax(x, ms)', 'Highest value inside a sliding ms-millisecond window.', 'movmax(A, 20)', 'the running maximum of {0} over {1} ms'],
    movmin: [2, 2, 'movmin(x, ms)', 'Lowest value inside a sliding ms-millisecond window.', 'movmin(A, 20)', 'the running minimum of {0} over {1} ms'],
    peakhold: [2, 2, 'peakhold(x, ms)', 'Holds the highest recent value for ms milliseconds (peak-hold meter).', 'peakhold(A, 100)', 'the peak of {0} held for {1} ms'],
    envelope: [1, 2, 'envelope(x[, ms])', 'Outline of an oscillating signal (e.g. a VR sensor or ripple); ms = how far to look (default 10 ms).', 'envelope(A, 5)', 'the amplitude envelope of {0}'],
    lowpass: [2, 2, 'lowpass(x, Hz)', 'Zero-phase low-pass filter: keeps slow changes below Hz and removes fast noise.', 'lowpass(A, 500)', '{0} low-pass filtered at {1} Hz'],
    highpass: [2, 2, 'highpass(x, Hz)', 'Zero-phase high-pass filter: removes drift/DC below Hz and keeps fast changes.', 'highpass(A, 20)', '{0} high-pass filtered at {1} Hz'],
    ddt: [1, 2, 'ddt(x[, ms])', 'Rate of change per second (derivative). Optional ms smooths first.', 'ddt(A, 0.2)', 'the rate of change of {0}'],
    d2dt: [1, 2, 'd2dt(x[, ms])', 'Second derivative (how fast the rate of change itself changes).', 'd2dt(A, 0.5)', 'the second derivative of {0}'],
    ddtheta: [1, 2, 'ddtheta(x[, deg])', 'Change per crank degree (needs a crank-angle lock on the 8 Channel Scope page).', 'ddtheta(A, 2)', 'the change of {0} per crank degree'],
    integ: [1, 1, 'integ(x)', 'Running total (integral) over time.', 'integ(A)', 'the running integral of {0}'],
    defint: [3, 3, 'defint(x, t1, t2)', 'Single number: the integral of x between times t1 and t2 (seconds).', 'defint(A, 0, 1)', 'the integral of {0} from {1} s to {2} s'],
    pdv: [1, 1, 'pdv(P)', 'Running ∫P dV (needs a crank lock + geometry).', 'pdv(A)', 'the running ∫P dV of {0}'],
    freq: [1, 2, 'freq(x[, level])', 'Frequency in Hz of a repeating/edge signal, measured between rising crossings.', 'freq(A)', 'the frequency (Hz) of {0}'],
    rpm: [2, 3, 'rpm(x, edgesPerRev[, level])', 'RPM from an edge signal: pass the number of rising edges per revolution (60-2 CKP = 58).', 'rpm(A, 58)', 'the RPM of {0} ({1} edges per revolution)'],
    period: [1, 2, 'period(x[, level])', 'Time in seconds between rising crossings (1 ÷ frequency).', 'period(A)', 'the period (seconds) of {0}'],
    duty: [1, 2, 'duty(x[, level])', 'Duty cycle in % (how long the signal is high within each cycle).', 'duty(A)', 'the duty cycle (%) of {0}'],
    pw: [1, 2, 'pw(x[, level])', 'Pulse width in ms of each high pulse.', 'pw(A)', 'the pulse width (ms) of {0}'],
    shift: [2, 2, 'shift(x, ms)', 'Delay the signal by ms milliseconds (negative = move earlier).', 'shift(A, 2)', '{0} delayed by {1} ms'],
    lag1: [2, 2, 'lag1(u, tau_ms)', 'First-order lag (RC-style response) with time constant tau in ms.', 'lag1(A, 50)', '{0} through a first-order lag of {1} ms'],
    ode2: [4, 4, 'ode2(u, zeta, fn_Hz, gain)', 'Second-order system response.', 'ode2(A, 0.7, 100, 1)', '{0} through a second-order system'],
    corr: [2, 3, 'corr(a, b, ms)', 'Rolling correlation (−1…+1) of a and b over a ms window.', 'corr(A, B, 1000)', 'how closely {0} and {1} move together (rolling correlation)'],
    zscore: [1, 1, 'zscore(x)', 'Standardise: subtract the average and divide by the spread, so different signals compare on one scale.', 'zscore(A)', '{0} standardised (z-score)']
  };
  function evaluate(ast, ctx) {
    var n = ctx.n, h = ctx.dt;
    function ms2n(v) { return Math.max(1, Math.round(v / 1000 / h)); }
    function ev(a) {
      if (a.num !== undefined) return a.num;
      if (a.id !== undefined) { var v = ctx.vars[a.id]; if (v === undefined) { var l = a.id.toLowerCase(); if (l === 'pi') return Math.PI; if (l === 'e') return Math.E; v = ctx.vars[l]; } if (typeof v === 'function') v = v(); if (v === undefined) throw new Error('Unknown variable "' + a.id + '"'); return v; }
      if (a.op) {
        if (a.op === 'neg') return map1(ev(a.a), function (x) { return -x; });
        var L = ev(a.a), R = ev(a.b);
        switch (a.op) { case '+': return map2(L, R, function (x, y) { return x + y; }); case '-': return map2(L, R, function (x, y) { return x - y; }); case '*': return map2(L, R, function (x, y) { return x * y; }); case '/': return map2(L, R, function (x, y) { return x / y; }); case '^': return map2(L, R, Math.pow);
          case '>': return map2(L, R, function (x, y) { return x !== x || y !== y ? NaN : x > y ? 1 : 0; }); case '<': return map2(L, R, function (x, y) { return x !== x || y !== y ? NaN : x < y ? 1 : 0; });
          case '>=': return map2(L, R, function (x, y) { return x !== x || y !== y ? NaN : x >= y ? 1 : 0; }); case '<=': return map2(L, R, function (x, y) { return x !== x || y !== y ? NaN : x <= y ? 1 : 0; });
          case '==': return map2(L, R, function (x, y) { return x !== x || y !== y ? NaN : x === y ? 1 : 0; }); case '!=': return map2(L, R, function (x, y) { return x !== x || y !== y ? NaN : x !== y ? 1 : 0; }); }
      }
      var f = a.fn, args = a.args.map(ev), x = args[0];
      if (EW[f]) return map1(x, EW[f]);
      function sc(k, dflt) { var v = args[k]; if (v === undefined) return dflt; if (isArr(v)) throw new Error(f + '(): argument ' + (k + 1) + ' must be a number'); return v; }
      switch (f) {
        case 'min': case 'max': return args.reduce(function (p, q) { return map2(p, q, Math[f]); });
        case 'pow': return map2(args[0], args[1], Math.pow);
        case 'clamp': return map1(x, function (v) { return Math.min(sc(2), Math.max(sc(1), v)); });
        case 'if': { var cA = args[0], yA = args[1], zA = args[2], cN = isArr(cA), yN = isArr(yA), zN = isArr(zA); if (!cN && !yN && !zN) return cA > 0 ? yA : zA; var o3 = new Float32Array(n); for (var q3 = 0; q3 < n; q3++) { var cv = cN ? cA[q3] : cA; o3[q3] = cv !== cv ? NaN : cv > 0 ? (yN ? yA[q3] : yA) : (zN ? zA[q3] : zA); } return o3; }
        case 'and': return map2(args[0], args[1], function (p1, q1) { return p1 !== p1 || q1 !== q1 ? NaN : p1 > 0 && q1 > 0 ? 1 : 0; });
        case 'or': return map2(args[0], args[1], function (p1, q1) { return p1 !== p1 || q1 !== q1 ? NaN : p1 > 0 || q1 > 0 ? 1 : 0; });
        case 'not': return map1(x, function (v) { return v !== v ? NaN : v > 0 ? 0 : 1; });
        case 'gain': return map2(x, args[1], function (v, k) { return v * k; });
        case 'offset': return map2(x, args[1], function (v, k) { return v + k; });
        case 'median': return movmedian(toArr(x, n), ms2n(sc(1)));
        case 'movmax': return movext(toArr(x, n), ms2n(sc(1)), true, true);
        case 'movmin': return movext(toArr(x, n), ms2n(sc(1)), false, true);
        case 'peakhold': return movext(toArr(x, n), ms2n(sc(1)), true, false);
        case 'envelope': { var ew = ms2n(sc(1, 10)), XE = toArr(x, n), mu = movavg(XE, Math.max(ew * 4, 1)), ab = new Float32Array(n); for (var ie = 0; ie < n; ie++) ab[ie] = Math.abs(XE[ie] - mu[ie]); return movavg(movext(ab, ew, true, true), Math.max(1, ew >> 1)); }
        case 'lowpass': case 'highpass': { var fs = 1 / h, fc = sc(1); if (!(fc > 0 && fc < fs / 2)) throw new Error(f + '(): cutoff must be above 0 and below ' + +(fs / 2).toPrecision(5) + ' Hz (half this capture\'s sample rate of ' + +fs.toPrecision(5) + ' Hz)'); var XF = toArr(x, n); return filtfilt(butter2(fc, fs, f === 'lowpass' ? 'low' : 'high'), XF, Math.min(n - 1, Math.max(9, Math.round(3 * fs / fc)))); }
        case 'period': return map1(freqOf(toArr(x, n), h, sc(1, NaN)), function (v) { return 1 / v; });
        case 'corr': return rollCorr(toArr(x, n), toArr(args[1], n), ms2n(sc(2, 1000)));
        case 'zscore': return zscore(toArr(x, n));
        case 'rms': return movrms(toArr(x, n), ms2n(sc(1, 1)));
        case 'movavg': case 'smooth': return movavg(toArr(x, n), ms2n(sc(1, 1)));
        case 'ddt': { var w = args[1] !== undefined ? ms2n(sc(1)) : 1; return deriv(w > 1 ? movavg(toArr(x, n), w) : toArr(x, n), h); }
        case 'd2dt': { var w2 = args[1] !== undefined ? ms2n(sc(1)) : 1, y0 = w2 > 1 ? movavg(toArr(x, n), w2) : toArr(x, n); return deriv2(y0, h); }
        case 'ddtheta': { var th = ctx.vars.theta; if (typeof th === 'function') th = th(); if (!isArr(th)) throw new Error('ddtheta needs a crank-angle lock (theta)'); var u = unwrap720(th), sm = args[1] !== undefined ? Math.max(1, Math.round(sc(1) / Math.max(1e-9, Math.abs(u[Math.min(n - 1, 10)] - u[0]) / 10))) : 1; return derivBy(sm > 1 ? movavg(toArr(x, n), sm) : toArr(x, n), u); }
        case 'integ': return cumtrapz(toArr(x, n), h);
        case 'defint': { var t0 = ctx.t0 || 0, i0 = Math.max(0, Math.round((sc(1) - t0) / h)), i1 = Math.min(n - 1, Math.round((sc(2) - t0) / h)), s = 0, X = toArr(x, n); for (var i = i0 + 1; i <= i1; i++) s += (X[i] + X[i - 1]) * h / 2; return s; }
        case 'pdv': { var V = ctx.vars.V_cyl; if (typeof V === 'function') V = V(); if (!isArr(V)) throw new Error('pdv needs crank lock + geometry (V_cyl)'); return cumtrapzBy(toArr(x, n), V); }
        case 'freq': return freqOf(toArr(x, n), h, sc(1, NaN));
        case 'rpm': return rpmOf(toArr(x, n), h, sc(1, 1), sc(2, NaN));
        case 'duty': return dutyOf(toArr(x, n), h, sc(1, NaN));
        case 'pw': return pwOf(toArr(x, n), h, sc(1, NaN));
        case 'shift': { var k = Math.round(sc(1) / 1000 / h), X2 = toArr(x, n), o = new Float32Array(n).fill(NaN); for (var j = 0; j < n; j++) { var q = j - k; if (q >= 0 && q < n) o[j] = X2[q]; } return o; }
        case 'lag1': return lag1(toArr(x, n), h, sc(1) / 1000, isArr(x) ? x[0] : x);
        case 'ode2': { var wn2 = 2 * Math.PI * sc(2); return ode2(toArr(x, n), h, sc(1), wn2, sc(3, 1) * wn2 * wn2, 0); } // k = DC gain
      }
      throw new Error('Unknown function "' + f + '()". Available: ' + FN_HELP);
    }
    var r = ev(ast); return isArr(r) ? r : toArr(r, n);
  }
  // scalar evaluator for custom ODE right-hand side f(t, y, u)
  function scalarFn(ast) {
    function ev(a, e) {
      if (a.num !== undefined) return a.num;
      if (a.id !== undefined) { var k = a.id.toLowerCase(); if (k in e) return e[k]; if (k === 'pi') return Math.PI; if (k === 'e') return Math.E; throw new Error('Custom ODE may use t, y, u (and dy for 2nd order) only — got "' + a.id + '"'); }
      if (a.op === 'neg') return -ev(a.a, e);
      if (a.op) { var L = ev(a.a, e), R = ev(a.b, e); if (a.op === '>' || a.op === '<' || a.op === '>=' || a.op === '<=' || a.op === '==' || a.op === '!=') throw new Error('Comparisons are not allowed in a custom ODE'); return a.op === '+' ? L + R : a.op === '-' ? L - R : a.op === '*' ? L * R : a.op === '/' ? L / R : Math.pow(L, R); }
      var v = a.args.map(function (x) { return ev(x, e); });
      if (EW[a.fn]) return EW[a.fn](v[0]); if (a.fn === 'min' || a.fn === 'max') return Math[a.fn].apply(null, v); if (a.fn === 'pow') return Math.pow(v[0], v[1]);
      throw new Error('Function ' + a.fn + '() not allowed in custom ODE');
    }
    return function (env) { return ev(ast, env); };
  }
  function odeCustom(src, u, h, y0) { var f = scalarFn(parse(src)), env = { t: 0, y: 0, u: 0 }; return rk4(function (t, y, uu) { env.t = t; env.y = y[0]; env.u = uu; return [f(env)]; }, [y0 || 0], u, h, 200000); }
  function resample(d, src, dst) { // linear resample from src grid {t0,dt} onto dst grid {t0,dt,n}
    var o = new Float32Array(dst.n); for (var i = 0; i < dst.n; i++) { var s = (dst.t0 + i * dst.dt - src.t0) / src.dt, k = Math.floor(s); o[i] = k < 0 || k >= d.length - 1 ? (k === d.length - 1 ? d[k] : NaN) : d[k] + (s - k) * (d[k + 1] - d[k]); } return o; }

  root.WS = { Pyramid: Pyramid, butter2: butter2, lfilter: lfilter, filtfilt: filtfilt, applyFilters: applyFilters, butterMag2: butterMag2, makeMap: makeMap, mapFromCkp: mapFromCkp, mapFromPeaks: mapFromPeaks, mapManual: mapManual, mapRpm: mapRpm, thetaArray: thetaArray, binDeg: binDeg, piston: piston, peakVelocityAngle: peakVelocityAngle, cylVolume: cylVolume, valveEvents: valveEvents, lift: lift, movavg: movavg, movmedian: movmedian, movext: movext, movrms: movrms, deriv: deriv, deriv2: deriv2, cumtrapz: cumtrapz, cumtrapzBy: cumtrapzBy, freqOf: freqOf, rpmOf: rpmOf, dutyOf: dutyOf, pwOf: pwOf, rk4: rk4, lag1: lag1, ode2: ode2, odeCustom: odeCustom, solve: solve, lu: lu, luSolve: luSolve, transpose: transpose, matmul: matmul, matvec: matvec, lstsq: lstsq, polyfit: polyfit, polytropic: polytropic, fft: fft, spectrum: spectrum, tokenize: tokenize, parse: parse, idents: idents, evaluate: evaluate, scalarFn: scalarFn, resample: resample, FN_HELP: FN_HELP, FNS: FNS, rollCorr: rollCorr, zscore: zscore, mod: mod, lowerBound: lowerBound };
})(typeof window !== 'undefined' ? window : globalThis);
